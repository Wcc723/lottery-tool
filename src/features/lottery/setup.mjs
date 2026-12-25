// 首頁設定畫面的純函式（原型 views/main.js 第 42 到 298 行）：獎項摘要、欄位說明、同名提醒、號碼範圍、開始前的檢查、
// 排序、範例獎項的切換、手機開獎列的狀態、設定改過沒、得獎名單的狀態字。
// 桌機一打開時的範例得獎名單拿掉了（站長 2026-12-03「得獎名單的範例預設先移除」）：沒開獎前得獎名單是空的。
// 這裡不放顯示用的字：回傳結構（種類加數字），元件照種類選 messages/home 的 key（list、numbers、prizes、draw、results）。
// 不碰 Vue、DOM、localStorage；src/features/lottery/setup.test.mjs。
import { MAX_RANGE, excludeIn, nameColOf, toInt } from '../../lib/names.mjs'

export { newList } from '../../lib/names.mjs'
import * as draw from '../../lib/draw.mjs'
import { LIMITS } from './session.mjs'

/** @typedef {import('../../lib/names.mjs').ParseResult} ParseResult */
/** @typedef {import('../../lib/names.mjs').Person} Person */
/** @typedef {import('../../lib/draw.mjs').DrawEvent} DrawEvent */
/** @typedef {import('../../lib/draw.mjs').Prize} Prize */
/** @typedef {import('../../lib/draw.mjs').PrizeGroup} PrizeGroup */
/** @typedef {import('../../lib/draw.mjs').Progress} Progress */
/** @typedef {import('./session.mjs').SetupPrize} SetupPrize */
/** @typedef {import('./session.mjs').SetupState} SetupState */
/** @typedef {import('./session.mjs').HomeMode} HomeMode */
/** @typedef {import('./session.mjs').RangeInput} RangeInput */

/** 名額上限（跟保存的上限一樣） */
export const MAX_QUOTA = LIMITS.quota
/** 沒設獎項時每次最多抽幾位 */
export const MAX_PICK = LIMITS.quickCount
/** 得獎名單：抽完的獎用小方塊列幾位，進行中的獎用列表列幾位，多的收起來 */
export const CHIP_LIMIT = 6
export const ROW_LIMIT = 10
/** 號碼「會跳過」列幾個、同名提醒列幾組 */
export const SKIP_LIMIT = 12
export const DUP_LIMIT = 5

/** @param {unknown} v @param {number} lo @param {number} hi */
export function clampInt(v, lo, hi) {
  const n = Math.floor(Number(v))
  return Math.max(lo, Math.min(hi, Number.isFinite(n) ? n : lo))
}

/** 名額的合計（不合法的算 0） @param {readonly { quota: number | string | null }[]} prizes */
export const quotaTotal = (prizes) => prizes.reduce((s, p) => s + Math.max(0, Math.floor(Number(p.quota) || 0)), 0)

// ── 獎項摘要 ─────────────────────────────────────────────────────────

/**
 * @typedef {{ kind: 'none', pick: number }
 *   | { kind: 'repeat', n: number, total: number, pool: number }
 *   | { kind: 'left', n: number, total: number, pool: number, left: number }
 *   | { kind: 'over', n: number, total: number, pool: number, over: number }} PrizeSummary
 *   none：沒設獎項（單純抽 pick 位）；repeat：可以重複得獎；left：抽完還剩 left 位沒中；over：名額比名單多 over 位（warn）
 */

/**
 * 「共 5 項、30 名；名單 128 人，全部抽完還剩 98 人沒中。」的資料（MobileReady 設計稿）
 * @param {{ prizes: readonly { quota: number | string | null }[], pool: number, noRepeat: boolean, quickCount: number }} o
 * @returns {PrizeSummary}
 */
export function prizeSummary(o) {
  const pool = Math.max(0, Math.floor(Number(o.pool) || 0))
  const n = o.prizes.length
  if (!n) return { kind: 'none', pick: clampInt(o.quickCount || 1, 1, MAX_PICK) }
  const total = quotaTotal(o.prizes)
  if (o.noRepeat === false) return { kind: 'repeat', n, total, pool }
  const left = pool - total
  return left >= 0 ? { kind: 'left', n, total, pool, left } : { kind: 'over', n, total, pool, over: -left }
}

// ── 名單：欄位說明、同名提醒 ─────────────────────────────────────────

/**
 * 「偵測到 2 欄：抽「姓名」，投影時加上「部門」」的資料。名單是空的、或一欄又沒有表頭時回 null
 * @param {ParseResult | null | undefined} parsed
 * @param {string | null} show 名字旁邊顯示的欄（session.showLabel）
 * @returns {null | { kind: 'header', name: string } | { kind: 'columns', cols: number, name: string, show: string | null }}
 */
export function columnNote(parsed, show) {
  if (!parsed || !parsed.count) return null
  const name = parsed.columns[parsed.nameCol] || ''
  if (parsed.columns.length < 2) return parsed.header ? { kind: 'header', name } : null
  return { kind: 'columns', cols: parsed.columns.length, name, show: show || null }
}

/** 名單第一位的字，太長的剪短：「抽出來會像「A1001」這樣」 @param {ParseResult} parsed */
export const sampleOf = (parsed) => { const c = [...(parsed.people[0]?.name ?? '')]; return c.length > 24 ? `${c.slice(0, 23).join('')}…` : c.join('') }

/**
 * 沒算進名單的列，要讓人看得到：萬一把人當成標題，主辦人才發現得了。
 *   - titles：表頭上面的「2026 尾牙抽獎名單」、下面又出現一次的表頭
 *   - header：有兩欄以上，但是當成標題的那一列看不出哪一欄是名字（「小組、部門」），可能其實是第一個人
 * @param {ParseResult | null | undefined} parsed
 * @returns {{ titles: { n: number, names: string[], more: boolean } | null, header: string | null }}
 */
export function skippedRows(parsed) {
  if (!parsed) return { titles: null, header: null }
  const p = preview(parsed.titles, 2)
  const h = parsed.header && parsed.columns.length > 1 && !parsed.joined && nameColOf(parsed.header, parsed.rows) < 0 ? parsed.header.find((c) => c !== '') : null
  return { titles: p.shown.length ? { n: parsed.titles.length, names: p.shown, more: p.more } : null, header: h ?? null }
}

/** 名單可以「調整欄位」：有名字、而且有兩欄以上或有表頭 @param {ParseResult | null | undefined} parsed */
export const canAdjustColumns = (parsed) => !!parsed && parsed.count > 0 && (parsed.columns.length > 1 || !!parsed.header)

/**
 * 前 limit 個，多的用 more 表示（介面接「等」或「…」）
 * @template T
 * @param {readonly T[]} list
 * @param {number} limit
 * @returns {{ shown: T[], more: boolean }}
 */
export const preview = (list, limit) => ({ shown: list.slice(0, limit), more: list.length > limit })

/**
 * 同名同姓提醒的資料（「有 2 組同名同姓（用戶 C、用戶 F），抽到時會一起顯示部門」）；沒有同名回 null
 * @param {readonly { name: string }[] | null | undefined} dups names.parse 的 duplicates
 * @param {string | null} show 名字旁邊顯示的欄；null 時介面建議加一欄
 * @returns {null | { count: number, names: string[], more: boolean, show: string | null }}
 */
export function sameName(dups, show) {
  if (!dups || !dups.length) return null
  const p = preview(dups.map((d) => d.name), DUP_LIMIT)
  return { count: dups.length, names: p.shown, more: p.more, show: show || null }
}

// ── 號碼 1 到 N ──────────────────────────────────────────────────────

/** @typedef {'missing' | 'order' | 'tooMany' | 'allSkipped'} RangeProblem 號碼範圍的錯誤（numbers.errors.<這個>） */

/**
 * @typedef {object} RangeInfo
 * @property {number} from 讀不到是 NaN
 * @property {number} to
 * @property {number} count 可以抽幾個號碼
 * @property {boolean} valid
 * @property {RangeProblem | null} error
 * @property {number[]} skipped 範圍裡會跳過的號碼
 * @property {number} outside 跳過清單裡不在範圍內、不算的個數
 * @property {string[]} unread 跳過清單裡看不懂、沒算進去的字
 * @property {number} max 號碼最多幾個（names.mjs 的 MAX_RANGE）
 */

/**
 * 號碼面板的檢查（「號碼範圍不對：「到」要大於或等於「從」。」）
 * @param {Partial<RangeInput> | null | undefined} range
 * @returns {RangeInfo}
 */
export function rangeInfo(range) {
  const r = range ?? {}
  const from = toInt(r.from)
  const to = toInt(r.to)
  /** @type {RangeInfo} */
  const res = { from, to, count: 0, valid: false, error: null, skipped: [], outside: 0, unread: [], max: MAX_RANGE }
  if (Number.isNaN(from) || Number.isNaN(to)) return { ...res, error: 'missing' }
  if (from > to) return { ...res, error: 'order' }
  if (to - from + 1 > MAX_RANGE) return { ...res, error: 'tooMany' }
  const ex = excludeIn(r.excludeText, from, to)
  res.skipped = ex.inside
  res.outside = ex.outside
  res.unread = ex.unread
  res.count = to - from + 1 - res.skipped.length
  if (res.count <= 0) return { ...res, count: 0, error: 'allSkipped' }
  res.valid = true
  return res
}

// ── 開始抽獎前的檢查 ─────────────────────────────────────────────────

/**
 * @typedef {{ ok: true, quick: boolean }
 *   | { ok: false, field: 'range' | 'list' | 'comments' | 'prizes', key: string, prize?: number }} Validation
 *   key 是完整的訊息 key（numbers.errors.*、draw.errors.*）；prize 是名額不對的那個獎的索引
 */

/**
 * 「開始抽獎」要的東西都有了沒
 * @param {{ mode: HomeMode, count: number, rangeError: RangeProblem | null, prizes: readonly { quota: number | string | null }[] }} o
 * @returns {Validation}
 */
export function validate(o) {
  if (o.mode === 'numbers' && o.rangeError) return { ok: false, field: 'range', key: `numbers.errors.${o.rangeError}` }
  if (!o.count) {
    if (o.mode === 'comments') return { ok: false, field: 'comments', key: 'draw.errors.commentsEmpty' }
    if (o.mode === 'numbers') return { ok: false, field: 'range', key: 'draw.errors.numbersEmpty' }
    return { ok: false, field: 'list', key: 'draw.errors.listEmpty' }
  }
  const prizes = o.prizes ?? []
  if (!prizes.length) return { ok: true, quick: true }
  const bad = prizes.findIndex((p) => !(Math.floor(Number(p.quota)) >= 1))
  if (bad >= 0) return { ok: false, field: 'prizes', key: 'draw.errors.quota', prize: bad }
  return { ok: true, quick: false }
}

// ── 獎項排序 ─────────────────────────────────────────────────────────

/**
 * list[from] 移到 to（回新陣列）
 * @template T
 * @param {readonly T[]} list
 * @param {number} from
 * @param {number} to
 * @returns {T[]}
 */
export function reorder(list, from, to) {
  const a = list.slice()
  if (from < 0 || from >= a.length) return a
  const j = Math.max(0, Math.min(a.length - 1, to))
  const [item] = a.splice(from, 1)
  a.splice(j, 0, item)
  return a
}

/**
 * 拖曳放開時的位置：其他列的中線有幾條在 y 上面
 * @param {readonly number[]} mids 每一列中線的 y
 * @param {number} from 拖的是第幾列
 * @param {number} y 拖的那一列現在的中線
 */
export function dropIndex(mids, from, y) {
  let n = 0
  for (let i = 0; i < mids.length; i++) if (i !== from && mids[i] < y) n++
  return n
}

/**
 * 拖曳中其他列要移多少（往上 -1、往下 1、不動 0）
 * @param {number} i 這一列
 * @param {number} from 拖的那一列原本的位置
 * @param {number} to 拖到的位置
 * @returns {-1 | 0 | 1}
 */
export function shiftOf(i, from, to) {
  if (i === from) return 0
  if (from < to && i > from && i <= to) return -1
  if (from > to && i >= to && i < from) return 1
  return 0
}

// ── 範例獎項 ─────────────────────────────────────────────────────────

/**
 * 獎項還是範例的樣子（名稱、名額、顏色都沒改）
 * @param {readonly SetupPrize[] | null | undefined} prizes
 * @param {readonly SetupPrize[] | null | undefined} sample
 */
export function isSamplePrizes(prizes, sample) {
  if (!prizes || !sample || prizes.length !== sample.length) return false
  return prizes.every((a, i) => String(a.name) === sample[i].name && Number(a.quota) === sample[i].quota && a.color === sample[i].color)
}

/**
 * 留言抽獎頁的範例獎項（Comments 設計稿：得獎者 3、備取 2）；names 是訊息檔的兩個名稱。
 * 留言抽獎 2026-12-03 搬到自己的頁之後，這頁一開始就是這兩項（use-session.ts、home-ui.ts），不再跟首頁的範例互換
 * @param {readonly [string, string]} names
 * @returns {SetupPrize[]}
 */
export const commentsSamplePrizes = (names) => [
  { id: 'c1', name: names[0], quota: 3, color: 'green' },
  { id: 'c2', name: names[1], quota: 2, color: 'cyan' },
]

// ── 設定改過了沒（繼續開獎的提醒） ───────────────────────────────────

/**
 * 兩份名單是不是同一批人：人數、名字、其他欄位都一樣。只比人數不夠：換掉一位、人數沒變時沒有提醒，
 * 新來的抽不到，被換掉的還抽得到（2026-12-25）。id 是列號，上面多一列空白就會變，不比
 * @param {readonly Person[]} a
 * @param {readonly Person[]} b
 */
export function samePeople(a, b) {
  if (a.length !== b.length) return false
  return a.every((p, i) => {
    const q = b[i]
    if (p === q) return true
    if (String(p.name) !== String(q.name)) return false
    const x = p.extra ?? {}
    const y = q.extra ?? {}
    const keys = Object.keys(x)
    return keys.length === Object.keys(y).length && keys.every((k) => String(x[k]) === String(y[k]))
  })
}

/**
 * 這一場開始之後設定改過了（「改過的設定不會套用到這一場」）：不重複得獎、模式、獎項名稱與名額、名單上的人。
 * 活動名稱不算：接著開獎時直接換成新的（session.syncTitle），不用為了改名稱重開一場、清掉得獎名單（2026-12-25）
 * @param {DrawEvent | null | undefined} ev
 * @param {SetupState} setup
 * @param {HomeMode} mode
 * @param {readonly Person[]} people 現在的名單（session.people）
 */
export function setupStale(ev, setup, mode, people) {
  if (!ev) return false
  if (!!ev.options.noRepeat !== !!setup.options.noRepeat) return true
  if (ev.mode && ev.mode !== mode) return true
  const own = ev.prizes.filter((p) => !p.bonus && !p.implicit)
  const cur = setup.prizes
  if (own.length !== cur.length) return true
  for (let i = 0; i < cur.length; i++) {
    if (String(cur[i].name ?? '').trim() !== own[i].name || Math.floor(Number(cur[i].quota)) !== own[i].quota) return true
  }
  return !samePeople(ev.people, people)
}

/**
 * 設定改過之後，舊的那一場怎麼辦（按「投影模式」時）：
 *   - keep：接著開舊的。設定沒改過；或畫面上是範例、舊的是自己的名單（留言抽獎重新整理後框裡會換回範例，不能拿範例蓋掉自己的）
 *   - replace：照畫面上的設定重開。還沒抽出任何人，丟掉不會少東西。以前一律接舊的：先開投影看過範例、再換成自己的名單，
 *     投影照樣抽範例的人（2026-12-25）
 *   - ask：抽過人了，先問要不要清掉
 * @param {DrawEvent | null | undefined} ev
 * @param {boolean} stale setupStale 的結果
 * @param {boolean} sample 畫面上的名單是範例
 * @param {readonly Person[]} people 現在的名單
 * @returns {'keep' | 'replace' | 'ask'}
 */
export function oldEvent(ev, stale, sample, people) {
  if (!ev || !stale || (sample && !samePeople(ev.people, people))) return 'keep'
  return ev.records.length ? 'ask' : 'replace'
}

/**
 * 整份名單換成另一批人了，不是加幾個人、拿掉幾個人或改錯字：人比較少的那一份，有一半以上的名字在另一份找不到。
 * 按「繼續開獎」前用來決定要不要問（2026-12-25：手機換了整份名單再按「繼續開獎」，抽到的是舊名單的人）
 * @param {readonly { name: string }[]} before 這一場的名單
 * @param {readonly { name: string }[]} after 現在的名單
 */
export function listSwapped(before, after) {
  if (!before.length || !after.length) return false
  /** @type {Map<string, number>} */
  const left = new Map()
  for (const p of before) left.set(p.name, (left.get(p.name) ?? 0) + 1)
  let same = 0
  for (const p of after) {
    const n = left.get(p.name) ?? 0
    if (n) { same++; left.set(p.name, n - 1) }
  }
  return same * 2 < Math.min(before.length, after.length)
}

/** 事件還沒抽完 @param {DrawEvent | null | undefined} ev */
export const eventLive = (ev) => !!ev && !draw.progress(ev).done

// ── 手機的開獎列 ─────────────────────────────────────────────────────

/** @typedef {'list' | 'numbers' | 'comments'} PoolNoun 名單、號碼、帳號 */
/** @typedef {{ key: string, params?: Record<string, string | number> }} Text key 是 draw.bar. 底下的相對 key */

/**
 * @typedef {object} BarModel
 * @property {string | null} tone 色點的顏色（獎項的色票）；null 是藍色
 * @property {boolean} dashed 虛線空心點（沒設獎項）
 * @property {Text} name 第一行：目前或第一個獎項
 * @property {Text | null} sub 第二行
 * @property {{ key: 'left' | 'pool', unit: 'person' | 'number', n: number }} count 右邊的「還剩 128 人可抽」或「名單 0 人」
 * @property {Text} label 大按鈕的字
 * @property {'start' | 'continue' | 'draw' | 'next' | 'end'} action
 * @property {boolean} disabled 還不能開始（按了說原因）
 * @property {string | null} why 不能開始的原因（完整的訊息 key）
 * @property {boolean} stale 繼續開獎時設定改過了
 */

/**
 * 手機開獎列的內容（Mobile、MobileReady 設計稿；原型 bottomModel）
 * @param {object} c
 * @param {DrawEvent | null} c.event
 * @param {boolean} c.hostOpen
 * @param {readonly SetupPrize[]} c.prizes
 * @param {number} c.quickCount
 * @param {number} c.count 現在的名單可以抽幾位（session.pool.count）
 * @param {HomeMode} c.mode
 * @param {Validation} c.validation
 * @param {'one' | 'all'} c.batch
 * @param {boolean} c.stale
 * @param {(p: Prize | SetupPrize) => string} nameOf 獎項顯示的名稱（session.prizeName，或設定畫面的名稱）
 * @returns {BarModel}
 */
export function phoneBar(c, nameOf) {
  const quick = clampInt(c.quickCount, 1, MAX_PICK)
  const ev = c.event
  const g = ev ? draw.progress(ev) : null
  const unit = /** @type {'person' | 'number'} */ (ev ? ev.unit : c.mode === 'numbers' ? 'number' : 'person')
  /** @type {BarModel} */
  const m = {
    tone: null, dashed: false, name: { key: '' }, sub: null, count: { key: 'left', unit, n: c.count },
    label: { key: 'start' }, action: 'start', disabled: false, why: null, stale: false,
  }
  if (ev && g && c.hostOpen && g.done) {
    // 沒設獎項的一場：不提獎項（不寫「1 個獎項」）
    const done = g.onlyImplicit
      ? { name: { key: 'allDoneQuick' }, sub: { key: 'doneSubQuick', params: { n: g.totalWon } } }
      : { name: { key: 'allDone' }, sub: { key: 'doneSub', params: { prizes: g.prizeCount, n: g.totalWon } } }
    return { ...m, tone: 'green', ...done, count: { key: 'left', unit, n: g.eligibleCount }, label: { key: 'end' }, action: 'end' }
  }
  if (ev && g && !g.done && (c.hostOpen || ev.records.length > 0)) {
    const noun = /** @type {PoolNoun} */ (ev.mode === 'numbers' || ev.mode === 'comments' ? ev.mode : ev.unit === 'number' ? 'numbers' : 'list')
    const last = !draw.peekNext(ev)
    m.count = { key: 'left', unit, n: g.eligibleCount }
    if (g.implicit) {
      m.dashed = true
      m.name = { key: `quick.${unit}`, params: { n: quick } }
      m.sub = { key: 'wonSoFar', params: { n: g.won } }
    } else if (g.prize) {
      m.tone = g.prize.color
      m.name = { key: 'prizeLive', params: { prize: nameOf(g.prize), won: g.won, quota: g.quota ?? 0 } }
      m.sub = { key: 'current', params: { i: g.prizeIndex, n: g.prizeCount } }
    }
    if (!c.hostOpen) return { ...m, label: { key: 'continue' }, action: 'continue', stale: c.stale }
    if (g.full || (!g.implicit && g.eligibleCount === 0)) {
      return { ...m, sub: { key: g.full ? 'full' : `short.${noun}` }, label: { key: last ? 'end' : 'next' }, action: last ? 'end' : 'next' }
    }
    if (g.implicit && g.eligibleCount === 0) return { ...m, sub: { key: `used.${noun}` }, label: { key: 'end' }, action: 'end' }
    if (g.implicit) m.label = { key: `drawQuick.${unit}`, params: { n: quick } }
    else if (c.batch === 'all' && (g.remainingQuota ?? 0) > 1) m.label = { key: 'drawBatch', params: { n: g.remainingQuota ?? 0 } }
    else m.label = { key: 'drawOne' }
    return { ...m, action: 'draw' }
  }
  if (!c.prizes.length) {
    m.dashed = true
    m.name = { key: `quick.${unit}`, params: { n: quick } }
  } else {
    const p = c.prizes[0]
    m.tone = p.color
    m.name = { key: 'prizePlan', params: { prize: nameOf(p), quota: Math.max(0, Math.floor(Number(p.quota) || 0)) } }
    m.sub = { key: 'current', params: { i: 1, n: c.prizes.length } }
  }
  if (!c.count) m.count = { key: 'pool', unit, n: 0 }
  if (!c.validation.ok) return { ...m, disabled: true, why: c.validation.key }
  return m
}

// ── 得獎名單 ─────────────────────────────────────────────────────────

/**
 * 得獎名單標題旁的「已抽 22／30 名」
 * @param {Progress | null} g 事件的進度；沒有事件是 null
 * @param {readonly { quota: number | string | null }[]} prizes 設定畫面的獎項（沒有事件時用）
 * @returns {{ key: 'none' } | { key: 'quota', won: number, total: number } | { key: 'count', won: number }}
 */
export function resultMeta(g, prizes) {
  if (g) return g.totalQuota == null ? { key: 'count', won: g.totalWon } : { key: 'quota', won: g.totalWon, total: g.totalQuota }
  return prizes.length ? { key: 'quota', won: 0, total: quotaTotal(prizes) } : { key: 'none' }
}

/**
 * 一個獎的狀態字：implicit「已抽 N 名」、full「20／20 名，抽完了」、current「進行中，2／5 名」、short「3／5 名，沒抽滿」
 * @param {PrizeGroup} g
 * @param {boolean} done 整場抽完了
 * @returns {{ key: 'implicit' | 'full' | 'current' | 'short', won: number, quota: number, current: boolean }}
 */
export function tileStatus(g, done) {
  const current = g.state === 'current' && !done
  const base = { won: g.won, quota: g.quota ?? 0, current }
  if (g.prize.implicit) return { key: 'implicit', ...base }
  if (g.full) return { key: 'full', ...base }
  if (current) return { key: 'current', ...base }
  return { key: 'short', ...base }
}

/**
 * 有人得獎（或不在場）的獎，照開獎順序
 * @param {DrawEvent} ev
 * @returns {PrizeGroup[]}
 */
export const groupsWithRecords = (ev) => draw.winnersByPrize(ev).filter((g) => g.records.length > 0)
