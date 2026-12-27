// 首頁共用的抽獎狀態：純函式部分（原型 core/session.js 的預設值、範例資料、保存與還原、poolInfo、drawCount、people）。
// 會動的狀態、事件、保存在 use-session.ts；這裡不碰 Vue、不碰 localStorage。src/features/lottery/session.test.mjs。
//
// 兩塊狀態：
//   setup：設定畫面的東西（活動名稱、名單文字、號碼範圍、獎項、選項），使用者勾「這台裝置保存進度」才存
//   event：進行中或最後一場的開獎（lib/draw.mjs 的 DrawEvent），也一起存（撤銷紀錄只留 20 步）
// 首頁的模式（list、numbers、comments）看網址的 #hash（features/modes），不存。
// 貼上留言抽出來的帳號（commentsPeople）是別人的帳號，不存：要接著開獎靠 event 裡的名單快照。
//
// 範例資料一看就是假的（build-plan 第 9 節）：128 人，名字是 tool.sample.person（用戶 A…），部門 1 到 4，
// 用戶 C、用戶 F 各兩個（示範同名提醒）；獎項是參加獎 20、三獎 5、二獎 3、頭獎 1、特別獎 1；活動名稱「年終抽獎」。字都從訊息檔來。
import { MAX_RANGE, excludeIn, fromRange, parse, rangeCount, toInt } from '../../lib/names.mjs'
import { isEvent, pack, personKey, progress, unpack } from '../../lib/draw.mjs'
import { csvStringify } from '../../lib/csv.mjs'
import { isToneKey, nextTone } from '../../lib/palette.mjs'
import { sampleGroup, sampleNames } from '../../lib/sample.mjs'
import { isPrivateLabel } from '../../lib/private-column.mjs'
import { shownNames } from '../../lib/shown-name.mjs'

/** @typedef {import('../../lib/names.mjs').Person} Person */
/** @typedef {import('../../lib/names.mjs').ParseResult} ParseResult */
/** @typedef {import('../../lib/draw.mjs').DrawEvent} DrawEvent */
/** @typedef {import('../../lib/draw.mjs').CreateConfig} CreateConfig */
/** @typedef {import('../../lib/draw.mjs').Unit} Unit */
/** @typedef {'list' | 'numbers' | 'comments'} HomeMode */

/**
 * @typedef {object} SetupPrize 設定畫面的一個獎項
 * @property {string} id
 * @property {string} name
 * @property {number} quota 名額 1 到 LIMITS.quota
 * @property {string} color 色票的 key（lib/palette.mjs）
 */

/**
 * @typedef {object} ListOptions
 * @property {number | null} nameCol 名字在哪一欄；null 看表頭
 * @property {'auto' | boolean} header 第一列是不是表頭
 * @property {string | null} showCol 名字旁邊顯示哪一欄；null 是照預設（showLabelFor）、'' 是不顯示
 * @property {'auto' | 'all' | 'first'} [sides] 左右兩排的名冊收不收右邊那排（lib/names.mjs）；沒有就是 auto
 */

/**
 * @typedef {object} RangeInput 號碼 1 到 N（輸入框的值，數字或字串都收）
 * @property {number | string} from
 * @property {number | string} to
 * @property {string} excludeText 跳過的號碼，例如「7, 23」
 */

/**
 * @typedef {object} DrawOptions
 * @property {boolean} noRepeat 不重複得獎（預設開）
 * @property {boolean} absentExcluded 不在場的預設：false 放回名單（預設）、true 不放回
 * @property {'one' | 'all'} batch 每按一次抽 1 位，或這個獎剩下的名額一次抽完
 */

/**
 * @typedef {object} SetupState
 * @property {string} title 活動名稱（投影畫面上方）
 * @property {string} listText 名單輸入框的文字
 * @property {ListOptions} listOptions
 * @property {RangeInput} range
 * @property {SetupPrize[]} prizes 由小獎排到大獎，開獎照這個順序
 * @property {number} quickCount 沒設獎項時每按一次抽幾位（1 到 LIMITS.quickCount）
 * @property {DrawOptions} options
 */

/**
 * @typedef {object} SampleText 範例資料的字（訊息檔：tool.sample.person、tool.sample.group、home 的 session.sample.*）
 * @property {string} person 名字的樣式「用戶 {x}」
 * @property {string} group 分組欄的樣式「部門 {n}」
 * @property {string} nameHeader 「姓名」：要是 lib/names.mjs 認得的表頭字
 * @property {string} groupHeader 「部門」：同上
 * @property {string} title 「年終抽獎」
 * @property {string[]} prizes 五個獎項名稱，由小到大
 */

/**
 * @typedef {object} PoolInfo 現在的名單有多少可以抽
 * @property {number} count 可以抽的人數（號碼模式是號碼數；留言開了不重複得獎時是帳號數）
 * @property {number} entries 筆數（留言每則各算時比 count 多）
 * @property {Unit} unit 'person' 或 'number'
 * @property {boolean} valid false：號碼範圍不合法或超過 MAX_RANGE
 */

/** @typedef {{ setup: SetupState, event: DrawEvent | null, tabs?: 1 }} SavedSession localStorage 裡 data 的形狀（外面包 { v, savedAt }）；event 是 lib/draw.mjs 的 pack 存的；tabs 是會看另一個分頁的版本存的（mergeSaved） */

export const SESSION_VERSION = 1
export const HOME_MODES = /** @type {const} */ (['list', 'numbers', 'comments'])
export const SAMPLE_SIZE = 128
export const SAMPLE_QUOTAS = [20, 5, 3, 1, 1]
export const SAMPLE_COLORS = ['green', 'cyan', 'indigo', 'orange', 'pink']
/** 存檔時事件的撤銷紀錄只留幾步（localStorage 有容量上限） */
export const SAVED_UNDO_LIMIT = 20
/** 讀回來的資料的上限：超過就不收那個欄位 */
export const LIMITS = { title: 200, listText: 2_000_000, rangeField: 12, prizes: 1000, prizeName: 200, prizeId: 64, quota: 999, quickCount: 99 }

/** @param {unknown} m @returns {m is HomeMode} */
export const isHomeMode = (m) => HOME_MODES.includes(/** @type {HomeMode} */ (m))

/**
 * 範例名單的 CSV 文字：表頭「姓名,部門」，之後 count 列「用戶 A,部門 1」…
 * @param {SampleText} s
 * @param {number} [count]
 */
export function sampleList(s, count = SAMPLE_SIZE) {
  const rows = sampleNames(count, s.person).map((name, i) => [name, sampleGroup(i, s.group)])
  return csvStringify([[s.nameHeader, s.groupHeader], ...rows], { guard: false }).replace(/\r\n/g, '\n')
}

/**
 * 範例獎項：names 依序配 SAMPLE_QUOTAS 與 SAMPLE_COLORS
 * @param {readonly string[]} names
 * @returns {SetupPrize[]}
 */
export const samplePrizes = (names) => names.map((name, i) => ({
  id: `p${i + 1}`, name, quota: SAMPLE_QUOTAS[i] ?? 1, color: SAMPLE_COLORS[i] ?? nextTone(SAMPLE_COLORS.slice(0, i)),
}))

/**
 * 預設的設定（第一次打開、「全部重來」）
 * @param {SampleText} s
 * @returns {SetupState}
 */
export function defaults(s) {
  return {
    title: s.title,
    listText: sampleList(s),
    listOptions: { nameCol: null, header: 'auto', showCol: null, sides: 'auto' },
    range: { from: 1, to: 40, excludeText: '' },
    prizes: samplePrizes(s.prizes),
    quickCount: 1,
    options: { noRepeat: true, absentExcluded: false, batch: 'one' },
  }
}

// ── 名單 ─────────────────────────────────────────────────────────────

/**
 * 解析名單輸入框
 * @param {SetupState} setup
 * @param {(i: number) => string} defaultLabel 沒有表頭時第 i 欄的名稱（訊息檔 session.column）
 * @returns {ParseResult}
 */
export function parseList(setup, defaultLabel) {
  const o = setup.listOptions
  return parse(setup.listText, { nameCol: o.nameCol, header: o.header ?? 'auto', sides: o.sides ?? 'auto', defaultLabel })
}

/** 範圍裡要跳過的號碼；範圍不對或太大回 []（那時本來就不能抽） @param {SetupState} setup */
const excludeOf = (setup) => {
  const from = toInt(setup.range.from)
  const to = toInt(setup.range.to)
  return to - from + 1 <= MAX_RANGE ? excludeIn(setup.range.excludeText, from, to).inside : []
}

/**
 * 這個模式要抽的名單：名單的解析結果、號碼 from 到 to（範圍不合法或太大回 []）、留言抽出來的帳號
 * @param {HomeMode} mode
 * @param {SetupState} setup
 * @param {ParseResult} parsed
 * @param {readonly Person[]} commentsPeople
 * @returns {Person[]}
 */
export function peopleFor(mode, setup, parsed, commentsPeople) {
  if (mode === 'numbers') {
    try { return fromRange(setup.range.from, setup.range.to, excludeOf(setup)) } catch { return [] }
  }
  if (mode === 'comments') return commentsPeople.slice()
  return parsed.people
}

/**
 * 這個模式有多少可以抽
 * @param {HomeMode} mode
 * @param {SetupState} setup
 * @param {ParseResult} parsed
 * @param {readonly Person[]} commentsPeople
 * @returns {PoolInfo}
 */
export function poolInfo(mode, setup, parsed, commentsPeople) {
  if (mode === 'numbers') {
    const n = rangeCount(setup.range.from, setup.range.to, excludeOf(setup))
    const span = toInt(setup.range.to) - toInt(setup.range.from) + 1
    const count = Math.max(0, n)
    return { count, entries: count, unit: 'number', valid: n >= 0 && span <= MAX_RANGE }
  }
  if (mode === 'comments') {
    const keys = new Set(commentsPeople.map(personKey))
    return { count: setup.options.noRepeat ? keys.size : commentsPeople.length, entries: commentsPeople.length, unit: 'person', valid: true }
  }
  return { count: parsed.count, entries: parsed.count, unit: 'person', valid: true }
}

/**
 * 放在名字旁邊幫忙認人的欄：部門、班級、桌號、工號。要整個欄名就是這些字：「部門主管」「同組」是別人的名字，「加班」「薪資組」不是班也不是組
 * 只有「原本要放的是電話、改放別欄」時才看。薪資、眷屬、緊急聯絡人、看不出是什麼的都不放
 */
const BESIDE = /^(?:所屬|服務|任職)?(?:部門|單位|處室|處別|科室|科別|課別|組別|組|班級|班別|班|年級|學校|系所|科系|隊伍|隊名|公司|分公司|分店|門市|店別|店名|廠區|辦公室|職稱|職位|座位|桌次)$|^(?:員工|會員|學生|抽獎)?(?:編號|序號|[工學座桌]號)$|^員編$|^(?:department|dept\.?|division|team|group|class|branch|store|office|company|school|table|seat|job title|(?:employee|staff|student|member|badge|table|seat) (?:id|no\.?|number))$/i

/**
 * 名字旁邊顯示哪一欄（主持台、投影、結果）；只有名單模式有，沒有就是 null
 * @param {HomeMode} mode
 * @param {SetupState} setup
 * @param {ParseResult} parsed
 * @returns {string | null}
 */
export function showLabelFor(mode, setup, parsed) {
  if (mode !== 'list') return null
  const extras = parsed.columns.filter((_, i) => i !== parsed.nameCol)
  const want = setup.listOptions.showCol
  if (want === '') return null
  if (want && extras.includes(want)) return want
  if (!extras.length || !isPrivateLabel(extras[0], parsed.people)) return extras[0] ?? null
  // 電話、信箱、身分證字號、地址、生日預設不上大螢幕。改放別欄只放認得出是部門、編號的，不然薪資、眷屬會跟著上去；沒有就只顯示名字
  // 裡面有一格是電話、信箱也不放：編號欄有人填了手機
  const clean = (/** @type {string} */ c) => !shownNames(parsed.people.map((p) => p.extra?.[c] ?? ''), c).size
  return extras.find((c) => BESIDE.test(c.normalize('NFKC').trim()) && !isPrivateLabel(c, parsed.people) && clean(c)) ?? null
}

/**
 * 因為是個資，預設跳過沒有顯示的欄：畫面上寫一行，讓人知道要顯示得自己選。自己選過的不用寫
 * @param {HomeMode} mode
 * @param {SetupState} setup
 * @param {ParseResult} parsed
 * @returns {string[]}
 */
export function hiddenLabelsFor(mode, setup, parsed) {
  const want = setup.listOptions.showCol
  const extras = parsed.columns.filter((_, i) => i !== parsed.nameCol)
  if (mode !== 'list' || want === '' || (want && extras.includes(want))) return []
  const show = showLabelFor(mode, setup, parsed)
  return (show === null ? extras : extras.slice(0, extras.indexOf(show))).filter((c) => isPrivateLabel(c, parsed.people))
}

/**
 * 開始抽獎時給 draw.create 的設定（名單是當下的快照，之後改設定不影響這一場）
 * @param {HomeMode} mode
 * @param {SetupState} setup
 * @param {ParseResult} parsed
 * @param {readonly Person[]} commentsPeople
 * @returns {CreateConfig}
 */
export function eventConfig(mode, setup, parsed, commentsPeople) {
  const nameLabel = mode === 'list' && parsed.header && parsed.columns[parsed.nameCol] ? parsed.columns[parsed.nameCol] : null
  return {
    title: setup.title,
    people: peopleFor(mode, setup, parsed, commentsPeople),
    prizes: setup.prizes.map((p) => ({ id: p.id, name: p.name, quota: p.quota, color: p.color })),
    options: { noRepeat: setup.options.noRepeat, absentExcluded: setup.options.absentExcluded },
    unit: mode === 'numbers' ? 'number' : 'person',
    nameLabel,
    showLabel: showLabelFor(mode, setup, parsed),
    mode,
  }
}

/**
 * 按一次抽幾位（空白鍵、「抽下一位」、投影畫面都用）：沒設獎項時是 quickCount，batch 'all' 是這個獎剩下的名額，否則 1；都抽完了是 0
 * @param {DrawEvent | null} event
 * @param {SetupState} setup
 */
export function drawCount(event, setup) {
  if (!event) return 1
  const g = progress(event)
  if (g.done) return 0
  if (g.implicit) return Math.max(1, Math.floor(setup.quickCount) || 1)
  if (setup.options.batch === 'all') return Math.max(1, g.remainingQuota || 1)
  return 1
}

/**
 * 抽完之後是不是「名單不夠抽」（不只是這個獎滿了）
 * @param {DrawEvent} event
 * @param {number} requested 這次要抽幾位
 * @param {number} got 實際抽出幾位
 */
export function shortAfterDraw(event, requested, got) {
  const g = progress(event)
  return !g.done && !g.full && g.eligibleCount === 0 && got < Math.max(1, Math.floor(requested) || 1)
}

/**
 * 新的獎項（還沒加進去）：名稱重複時接「 2」「 3」，顏色是下一個沒用過的，id 不跟現有的重複
 * @param {readonly SetupPrize[]} prizes
 * @param {{ name: string, quota?: number }} cfg
 * @returns {SetupPrize}
 */
export function newPrize(prizes, cfg) {
  const names = prizes.map((p) => p.name)
  const base = String(cfg.name ?? '').trim()
  let name = base
  for (let k = 2; base && names.includes(name); k++) name = `${base} ${k}`
  const ids = new Set(prizes.map((p) => p.id))
  let n = prizes.length + 1
  while (ids.has(`p${n}`)) n++
  return { id: `p${n}`, name, quota: clampInt(cfg.quota ?? 1, 1, LIMITS.quota), color: nextTone(prizes.map((p) => p.color)) }
}

// ── 保存與還原 ───────────────────────────────────────────────────────

/**
 * 兩個分頁都改過時，另一個分頁的那一場要不要留：抽出過人，而且這裡沒有、還沒抽、同一場但抽得比較少，或那邊是後來才重開的
 * @param {DrawEvent | null | undefined} theirs
 * @param {DrawEvent | null | undefined} mine
 */
export function aheadOf(theirs, mine) {
  if (!theirs?.records.length) return false
  if (!mine?.records.length) return true
  return theirs.createdAt === mine.createdAt ? theirs.records.length > mine.records.length : theirs.createdAt > mine.createdAt
}

/** @param {unknown} a @param {unknown} b */
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b)
/**
 * 一格一格比：這裡改過的用這裡的，沒改過的用那邊的。物件（號碼範圍、選項）往裡面再比一層：一邊改上限、一邊改排除號碼，兩個都要留
 * @param {unknown} mine
 * @param {unknown} theirs
 * @param {unknown} base
 * @param {string[][]} [groups] 要一起拿的欄位
 * @returns {any}
 */
function mergeFields(mine, theirs, base, groups = []) {
  if (!isObj(mine) || !isObj(theirs) || !isObj(base)) return same(mine, base) ? theirs : mine
  /** @type {Record<string, unknown>} */
  const out = { ...theirs }
  for (const k of Object.keys(mine)) {
    const g = groups.find((x) => x.includes(k))
    if (!g) out[k] = mergeFields(mine[k], theirs[k], base[k])
    else out[k] = g.some((x) => !same(mine[x], base[x])) ? mine[k] : theirs[k]
  }
  return out
}
/** shown 拿掉，再放回最前面：順序不一樣，same() 會當成改過 @param {Record<string, unknown>} event */
const without = ({ shown: _, ...rest }) => rest
/**
 * 以前的版本開的場次（沒有 shown 記號）：電話是照預設放上大螢幕的，不是主辦人選的，接著抽就不再顯示；自己選的照舊。
 * 記號跟著場次走：這一版開的、看過一次的，之後改設定、換名單、退回舊版再升上來都不再動它
 * @param {{ setup?: any, event?: any }} data
 * @returns {any}
 */
function settled({ setup, event }) {
  if (!isObj(event) || !Array.isArray(event.people)) return event
  if (event.shown) return { shown: 1, ...without(event) }
  const label = typeof event.showLabel === 'string' ? event.showLabel : ''
  const hide = label && label !== setup?.listOptions?.showCol && isPrivateLabel(label, event.people)
  return { shown: 1, ...event, ...(hide ? { showLabel: null } : {}) }
}
/**
 * 名單換成另一批人：比較短的那一份，過半的行在另一份找不到。第一行一樣的是欄名，不看；只差一行的是在改字
 * @param {unknown} a @param {unknown} b
 */
export function otherList(a, b) {
  const rows = (/** @type {unknown} */ t) => String(t ?? '').split(/\r\n|\r|\n/).map((l) => l.trim()).filter(Boolean)
  const [short, long] = [rows(a), rows(b)].sort((x, y) => x.length - y.length), body = short.slice(short[0] === long[0] ? 1 : 0), has = new Set(long)
  const gone = body.filter((l) => !has.has(l)).length
  return gone > 1 && gone > body.length / 2
}
/**
 * 同一頁開兩個分頁，另一個分頁也存過時合成一份。base 是兩邊上次一樣的時候：只有一邊改過的，用改過的那一邊
 * （撤銷、不在場、加碼獎都算，不能只比得獎人多寡）；設定兩邊都改過用這裡的，這一場兩邊都改過看 aheadOf
 * @param {SavedSession & { extra?: unknown }} mine
 * @param {SavedSession & { extra?: unknown }} theirs
 * @param {SavedSession & { extra?: unknown }} base
 * @returns {SavedSession & { extra?: unknown }}
 */
export function mergeSaved(mine, theirs, base) {
  theirs = { ...theirs, event: settled(theirs) }
  base = { ...base, event: settled(base) }
  // 名單和「抽哪一欄」、關鍵字和它是不是範例填的：是一組，不能一邊拿一個。「投影時加上哪一欄」只是顯示，自己一格
  const flat = (/** @type {SetupState} */ s) => { const { showCol, ...listOptions } = s.listOptions ?? {}; return { ...s, listOptions, showCol } }
  const { showCol, ...setup } = mergeFields(flat(mine.setup), flat(theirs.setup), flat(base.setup), [['listText', 'listOptions']])
  // 選投影加哪一欄的那個分頁，名單已經被另一邊整份換掉：那是替上一份名單選的，新名單照預設（不然新的人電話會上大螢幕）
  const chose = same(mine.setup?.listOptions?.showCol, base.setup?.listOptions?.showCol) ? theirs : mine
  setup.listOptions = { ...setup.listOptions, showCol: showCol && otherList(chose.setup?.listText, setup.listText) ? null : showCol }
  // 換版前就開著的舊分頁（沒有 tabs）不會先看別人存了什麼，寫進來的一定是它自己的舊內容：得獎人比較少就不收
  const old = !theirs.tabs && aheadOf(mine.event, theirs.event)
  const mineOnly = !same(mine.event, base.event) && (same(theirs.event, base.event) || !aheadOf(theirs.event, mine.event))
  return {
    setup,
    event: old || mineOnly ? mine.event : theirs.event,
    tabs: 1,
    ...('extra' in mine ? { extra: mergeFields(mine.extra, theirs.extra, base.extra, [['keywords', 'keywordsAuto']]) } : {}),
  }
}

/**
 * localStorage 要存的東西（usePersist 外面會包 { v, savedAt }）
 * @param {SetupState} setup
 * @param {DrawEvent | null} event
 * @returns {SavedSession}
 */
export function toSaved(setup, event) {
  return {
    setup: JSON.parse(JSON.stringify(setup)),
    // shown 固定放最前面：same() 比的是整串字，讀回來再存順序變了，會被當成這個分頁改過，把另一邊撤銷的人寫回來
    event: event ? { shown: 1, ...pack(event, { undoLimit: SAVED_UNDO_LIMIT }) } : null,
    tabs: 1,
  }
}

/** @param {unknown} v @param {number} min @param {number} max @param {number} [fallback] */
function clampInt(v, min, max, fallback = min) {
  const n = Math.floor(Number(v))
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : fallback
}
/** @param {unknown} x @returns {x is Record<string, unknown>} */
const isObj = (x) => !!x && typeof x === 'object' && !Array.isArray(x)
/** @param {unknown} v @param {number} max */
const str = (v, max) => (typeof v === 'string' && v.length <= max ? v : null)

/**
 * 讀回來的東西（可能被改過、寫到一半、是別的版本）整理成能用的狀態。每個欄位各自驗，不合的用 base 的值；
 * 整份不是物件、或沒有 setup 就回 null（usePersist 會刪掉那個 key）。事件不合 lib/draw.mjs 的 isEvent 就丟掉
 * @param {unknown} data
 * @param {SetupState} base 預設值（defaults(...)）
 * @returns {SavedSession | null}
 */
export function fromSaved(data, base) {
  if (!isObj(data) || !isObj(data.setup)) return null
  const s = data.setup
  const b = base
  /** @type {SetupState} */
  const setup = {
    title: str(s.title, LIMITS.title) ?? b.title,
    listText: str(s.listText, LIMITS.listText) ?? b.listText,
    listOptions: { ...b.listOptions },
    range: { ...b.range },
    prizes: b.prizes.map((p) => ({ ...p })),
    quickCount: s.quickCount == null ? b.quickCount : clampInt(s.quickCount, 1, LIMITS.quickCount, b.quickCount),
    options: { ...b.options },
  }
  if (isObj(s.listOptions)) {
    const o = s.listOptions
    if (o.nameCol === null || (Number.isInteger(o.nameCol) && /** @type {number} */ (o.nameCol) >= 0 && /** @type {number} */ (o.nameCol) < 1000)) setup.listOptions.nameCol = /** @type {number | null} */ (o.nameCol)
    if (o.header === 'auto' || o.header === true || o.header === false) setup.listOptions.header = o.header
    if (o.sides === 'all' || o.sides === 'first') setup.listOptions.sides = o.sides
    if (o.showCol === null || str(o.showCol, LIMITS.prizeName) !== null) setup.listOptions.showCol = /** @type {string | null} */ (o.showCol)
  }
  if (isObj(s.range)) {
    for (const k of /** @type {const} */ (['from', 'to'])) {
      const v = s.range[k]
      if ((typeof v === 'number' && Number.isFinite(v)) || str(v, LIMITS.rangeField) !== null) setup.range[k] = /** @type {number | string} */ (v)
    }
    // 排除號碼不設長度上限：以前超過 1 萬字元就不收，重新整理後不聲不響變空白，被排除的又抽得到（2026-12-24）
    if (typeof s.range.excludeText === 'string') setup.range.excludeText = s.range.excludeText
  }
  if (Array.isArray(s.prizes)) {
    /** @type {SetupPrize[]} */
    const list = []
    const ids = new Set()
    // 太多就讀前面那些，不整份丟掉：以前超過 100 項的，重新整理會變回範例的獎項（2026-12-24 內容查核）
    for (const raw of s.prizes.slice(0, LIMITS.prizes)) {
      if (!isObj(raw)) continue
      if (typeof raw.name !== 'string') continue
      const name = raw.name.slice(0, LIMITS.prizeName)
      let id = str(raw.id, LIMITS.prizeId) || `p${list.length + 1}`
      while (ids.has(id)) id = `${id}-${list.length + 1}`
      ids.add(id)
      const color = isToneKey(raw.color) ? raw.color : nextTone(list.map((p) => p.color))
      list.push({ id, name, quota: clampInt(raw.quota, 1, LIMITS.quota, 1), color })
    }
    setup.prizes = list
  }
  if (isObj(s.options)) {
    const o = s.options
    if (typeof o.noRepeat === 'boolean') setup.options.noRepeat = o.noRepeat
    if (typeof o.absentExcluded === 'boolean') setup.options.absentExcluded = o.absentExcluded
    if (o.batch === 'one' || o.batch === 'all') setup.options.batch = o.batch
  }
  const event = isEvent(data.event) ? unpack(settled(data)) : null
  return { setup, event }
}
