// 轉盤的純邏輯（原型 views/wheel.js 第 11 到 545 行移植）：扇區角度、結果先決定再轉、庫存與紀錄、貼上清單、
// 保存的驗證、扇區上的字怎麼排。沒有 DOM，src/features/wheel/wheel.test.mjs。
//
// 跟原型不同的地方：
//   - 顯示用的字一律不在這裡：摘要、剩幾份、扇區的說明回傳結構化的資料，
//     畫面用 messages/wheel 的字組（itemsStats、logStats、resultMeta、describeWheel、chancePct）。CSV 的表頭也由呼叫端給
//   - 站長 2026-12-10「不要預設範例，也不需要預設清單」：一打開是空的轉盤（emptyState），原型的範例與預設清單
//     （吃什麼、真心話大冒險、數字 1 到 N、是非）都拿掉。12-10 以前存的 preset、numbersN、sample 欄位，sanitizeState 不讀
//   - 貼上清單只讀名稱，一律權重 1、不限份數（站長同日「項目可以直接貼上 CSV（單一權重）」）：權重、庫存點項目再改
//   - 保存的版本號由 composables/use-persist.ts 的外層 { v, savedAt, data } 管，sanitizeState 只驗 data
//
// 結果一律先決定：startSpin 用 lib/rng.mjs 的 pickWeighted 選好項目、算好停下的角度，畫面只負責把轉盤轉到那裡（finishSpin 才記錄）。
// 權重直接是扇區大小：權重 2 的扇區是權重 1 的兩倍寬，機率也是兩倍。庫存 null 是不限；轉到扣 1 份，0 份就離開轉盤。
//
// 用法（use-wheel.ts）：
//   const state = reactive(emptyState())
//   const secs = computed(() => sectors(wheelEntries(state)))
//   const plan = startSpin(state)        // null：轉盤上沒有項目
//   …動畫從 plan.from 轉到 plan.to，花 plan.duration 毫秒…
//   const entry = finishSpin(state, plan, new Date())
import { float, int, pickWeighted } from '../../lib/rng.mjs'
import { asksName, isQuestionList, parse as parseNames, toInt } from '../../lib/names.mjs'
import { PALETTE_ORDER, isToneKey } from '../../lib/palette.mjs'
import { fmtDateTime } from '../../lib/format.mjs'

/** @typedef {import('../../lib/palette.mjs').ToneKey} ToneKey */

/**
 * @typedef {object} WheelItem 轉盤上的一個項目
 * @property {string} id i1、i2…（state.seq 編號）
 * @property {string} name 使用者打的字，最多 MAX_NAME 個字元
 * @property {number} weight 1 到 MAX_WEIGHT，扇區大小
 * @property {number | null} stock 還剩幾份；null 是不限
 * @property {ToneKey} color
 * @property {boolean} out 拿掉了（抽中自動移除、拿掉再轉）：不在轉盤上，「全部放回」會回來
 */

/**
 * @typedef {object} LogEntry 轉出紀錄的一筆
 * @property {string} id l1、l2…
 * @property {string} at ISO 時間
 * @property {string} itemId
 * @property {string} name 轉到當下的名稱（之後改名不影響紀錄）
 * @property {ToneKey} color
 * @property {number | null} left 轉完剩幾份；null 是不限
 */

/**
 * @typedef {object} LastResult 這次轉到的結果
 * @property {string} itemId
 * @property {string} name
 * @property {ToneKey} color
 * @property {number | null} left
 * @property {string} at ISO 時間
 */

/** @typedef {{ autoRemove: boolean }} WheelOptions */

/**
 * @typedef {object} WheelState 整個轉盤的狀態（也是存進 localStorage 的 data）
 * @property {number} seq 編號用到哪裡
 * @property {WheelItem[]} items
 * @property {LogEntry[]} log 舊的在前
 * @property {LastResult | null} last
 * @property {number} rot 轉盤停著的角度（順時針，0 到 360）
 * @property {string | null} ghostId 剛轉到、已經離開轉盤（送完或拿掉）的項目：下次轉之前還畫成灰色扇區，指針停在它上面
 * @property {null | { right: BulkRow[], who: string[] }} ask 貼上的名單右邊還有一欄姓名，還沒說要不要算：右邊那些項目、有誰（不重複）。回答之前不能轉
 * @property {WheelOptions} options autoRemove 抽中自動移除（攤位模式一律要長按才能離開，不是選項；站長 2026-12-03 拿掉那個開關）
 */

/**
 * @typedef {object} Sector 一個扇區，角度從正上方順時針算
 * @property {number} index
 * @property {string} id
 * @property {string} name
 * @property {ToneKey} color
 * @property {number} weight
 * @property {boolean} spent 剛轉到、已經離開轉盤的灰色扇區
 * @property {number} start
 * @property {number} end
 * @property {number} sweep
 * @property {number} mid
 */

/**
 * @typedef {{ mode: 'none' }
 *   | { mode: 'stack', chars: string[], size: number, y: number, step: number }
 *   | { mode: 'tangent', text: string, size: number, y: number }
 *   | { mode: 'radial', text: string, size: number, x: number, truncated: boolean }} LabelLayout
 */

/** 超過這麼多扇區就不寫字，改在指針下方顯示指到哪一個 */
export const LABEL_LIMIT = 100
export const MAX_ITEMS = 1000
export const MAX_WEIGHT = 999
export const MAX_STOCK = 9999
export const MAX_NAME = 60
/** 讀回來的紀錄最多幾筆（保留最新的） */
export const MAX_LOG = 100000
/** 扇區半徑，在 380 × 394 的 viewBox 裡（圓心 190, 200） */
export const WHEEL_R = 172
/** 轉一次大約幾毫秒（另外加 0 到 700 的亂數） */
export const SPIN_MS = 4400


const CJK_RE = /[⺀-⿿　-〿぀-ヿ㄀-ㄯ㐀-䶿一-鿿가-힯豈-﫿！-｠]/

/** 0 到 360（不含 360），-0 也變 0 @param {unknown} a */
export function mod360(a) {
  let x = Number(a) % 360
  if (x < 0) x += 360
  if (!(x > 0) || x >= 360) x = 0
  return x
}

/** 整數夾在 lo 到 hi；不是整數回 dflt @template D @param {unknown} v @param {number} lo @param {number} hi @param {D} dflt @returns {number | D} */
export function clampInt(v, lo, hi, dflt) {
  const n = toInt(v == null ? '' : v)
  if (Number.isNaN(n)) return dflt
  return Math.max(lo, Math.min(hi, n))
}

/** @param {{ name?: unknown } | null | undefined} it */
export const nameOf = (it) => String(it && it.name != null ? it.name : '').trim()

/** 權重：1 到 MAX_WEIGHT 的整數，不合的算 1 @param {{ weight?: unknown } | null | undefined} it */
export function weightOf(it) {
  const w = Number(it && it.weight)
  return Number.isFinite(w) && w >= 1 ? Math.min(MAX_WEIGHT, Math.floor(w)) : 1
}

/** 在轉盤上：有名字、沒拿掉、還有庫存（null 是不限） @param {WheelItem | null | undefined} it */
export function isActive(it) {
  return !!it && nameOf(it) !== '' && !it.out && (it.stock == null || it.stock > 0)
}

/** @param {readonly WheelItem[] | null | undefined} items */
export const activeItems = (items) => (items ?? []).filter(isActive)

/**
 * 轉盤要畫的：在轉盤上的項目，加上剛轉到、已經離開轉盤的那個（送完或拿掉），讓指針在下次轉之前還停在它上面
 * @param {Pick<WheelState, 'items' | 'ghostId'>} state
 * @returns {{ item: WheelItem, spent: boolean }[]}
 */
export function wheelEntries(state) {
  /** @type {{ item: WheelItem, spent: boolean }[]} */
  const out = []
  for (const it of state.items ?? []) {
    if (isActive(it)) out.push({ item: it, spent: false })
    else if (state.ghostId && it.id === state.ghostId && nameOf(it)) out.push({ item: it, spent: true })
  }
  return out
}

/**
 * 扇區角度（度），從正上方順時針，大小照權重。收 wheelEntries() 的結果或項目陣列
 * @param {readonly ({ item: WheelItem, spent?: boolean } | WheelItem)[] | null | undefined} entries
 * @returns {Sector[]}
 */
export function sectors(entries) {
  const list = entries ?? []
  /** @param {{ item: WheelItem, spent?: boolean } | WheelItem} e @returns {WheelItem} */
  const itemOf = (e) => ('item' in e && e.item ? e.item : /** @type {WheelItem} */ (e))
  let total = 0
  for (const e of list) total += weightOf(itemOf(e))
  let acc = 0
  return list.map((e, i) => {
    const it = itemOf(e)
    const w = weightOf(it)
    const start = total ? acc / total * 360 : 0
    acc += w
    const end = i === list.length - 1 ? 360 : (total ? acc / total * 360 : 0)
    return {
      index: i, id: it.id, name: nameOf(it), color: it.color, weight: w, spent: 'item' in e ? !!e.spent : false,
      start, end, sweep: end - start, mid: (start + end) / 2,
    }
  })
}

/** 轉盤順時針轉了 rot 度之後，正上方指針指到的轉盤角度 @param {number} rot */
export const angleUnderPointer = (rot) => mod360(-rot)

/** angle 落在哪個扇區（二分搜尋）；沒有扇區回 -1 @param {readonly Sector[]} secs @param {number} angle */
export function sectorIndexAt(secs, angle) {
  if (!secs || !secs.length) return -1
  const a = mod360(angle)
  let lo = 0
  let hi = secs.length - 1
  while (lo < hi) {
    const m = (lo + hi + 1) >> 1
    if (secs[m].start <= a) lo = m
    else hi = m - 1
  }
  return lo
}

/** 轉了 rot 度時指針下的名稱 @param {readonly Sector[]} secs @param {number} rot */
export function readingAt(secs, rot) {
  const i = sectorIndexAt(secs, angleUnderPointer(rot))
  return i < 0 ? '' : secs[i].name
}

/**
 * 停下的角度（一律往前轉）：先轉 turns 整圈，指針停在扇區的 start + sweep × u
 * @param {number} currentRot
 * @param {Pick<Sector, 'start' | 'sweep'>} sec
 * @param {{ u?: number, turns?: number }} [opts]
 * @returns {{ rot: number, angle: number }}
 */
export function targetRotation(currentRot, sec, opts = {}) {
  const u = opts.u == null ? 0.5 : Math.max(0, Math.min(1, Number(opts.u)))
  const turns = Math.max(0, Math.floor(opts.turns || 0))
  const angle = sec.start + sec.sweep * u
  const cur = Number(currentRot) || 0
  const delta = mod360(mod360(-angle) - mod360(cur))
  return { rot: cur + delta + 360 * turns, angle }
}

/**
 * 決定結果：在轉盤上（還有庫存）的項目裡依權重選。index 是在 activeItems() 裡的位置，也就是沒有灰色扇區時的扇區編號
 * @param {readonly WheelItem[]} items
 * @returns {{ item: WheelItem, index: number } | null}
 */
export function pick(items) {
  const active = activeItems(items)
  if (!active.length) return null
  const i = pickWeighted(active.map(weightOf))
  return { item: active[i], index: i }
}

/**
 * 每個項目的機會（百分比）；不在轉盤上的是 0
 * @param {readonly WheelItem[]} items
 * @returns {Record<string, number>}
 */
export function chances(items) {
  const active = activeItems(items)
  let total = 0
  for (const it of active) total += weightOf(it)
  /** @type {Record<string, number>} */
  const out = {}
  for (const it of items ?? []) out[it.id] = isActive(it) && total ? weightOf(it) / total * 100 : 0
  return out
}

/**
 * 機會怎麼寫：0、不到 1%、四捨五入的整數百分比。字在訊息檔（items.pct、items.pctTiny）
 * @param {number} p
 * @returns {{ kind: 'zero' } | { kind: 'tiny' } | { kind: 'pct', n: number }}
 */
export function chancePct(p) {
  if (!(p > 0)) return { kind: 'zero' }
  if (p < 1) return { kind: 'tiny' }
  return { kind: 'pct', n: Math.round(p) }
}

/** @param {Pick<WheelState, 'seq'>} state @param {string} prefix */
export function nextId(state, prefix) {
  state.seq = (state.seq || 0) + 1
  return prefix + state.seq
}

/** @param {Pick<WheelState, 'items'>} state @param {string | null | undefined} id */
export const findItem = (state, id) => state.items.find((it) => it.id === id) ?? null

/**
 * 新項目（還沒加進 state.items）
 * @param {Pick<WheelState, 'seq'>} state
 * @param {unknown} name
 * @param {unknown} color
 * @param {unknown} [weight]
 * @param {unknown} [stock] null 或 '' 是不限
 * @returns {WheelItem}
 */
export function makeItem(state, name, color, weight, stock) {
  return {
    id: nextId(state, 'i'),
    name: String(name == null ? '' : name).slice(0, MAX_NAME),
    weight: clampInt(weight == null ? 1 : weight, 1, MAX_WEIGHT, 1),
    stock: stock == null || stock === '' ? null : clampInt(stock, 0, MAX_STOCK, null),
    color: isToneKey(color) ? color : 'green',
    out: false,
  }
}

/**
 * n 個顏色，照 PALETTE_ORDER（綠、青、靛…）；相鄰不同色，最後一個不跟第一個同色（轉盤是一圈）
 * @param {number} n
 * @param {number} [offset]
 * @returns {ToneKey[]}
 */
export function colorCycle(n, offset = 0) {
  const keys = PALETTE_ORDER
  /** @type {ToneKey[]} */
  const out = []
  for (let i = 0; i < n; i++) out.push(keys[(i + offset) % keys.length])
  if (n > 2 && out[n - 1] === out[0]) {
    for (const k of keys) {
      if (k !== out[0] && k !== out[n - 2]) { out[n - 1] = k; break }
    }
  }
  return out
}

/**
 * 加在最後面的項目用的顏色：跟最後一個不同，也跟第一個不同（轉一圈會碰到）
 * @param {readonly { color: ToneKey }[]} items
 * @returns {ToneKey}
 */
export function nextColor(items) {
  const keys = PALETTE_ORDER
  if (!items || !items.length) return keys[0]
  const last = items[items.length - 1].color
  const first = items[0].color
  const idx = keys.indexOf(last)
  for (let step = 1; step <= keys.length; step++) {
    const c = keys[(idx + step + keys.length) % keys.length]
    if (c !== last && (items.length < 2 || c !== first)) return c
  }
  return keys[0]
}

/** 空的轉盤 @returns {WheelState} */
export function emptyState() {
  return {
    seq: 0, items: [], log: [], last: null, rot: 0, ghostId: null, ask: null,
    options: { autoRemove: false },
  }
}

/** 第一個扇區轉到指針下 @param {WheelState} state */
export function centerFirst(state) {
  const secs = sectors(wheelEntries(state))
  state.rot = secs.length ? mod360(-secs[0].mid) : 0
}

/**
 * 記下一個先決定好的結果：庫存扣 1、加一筆紀錄、記成這次的結果；抽中自動移除時拿掉
 * @param {WheelState} state
 * @param {string} itemId
 * @param {Date | string | number} [at]
 * @returns {LogEntry | null}
 */
export function applyResult(state, itemId, at) {
  const it = findItem(state, itemId)
  if (!it) return null
  if (it.stock != null) it.stock = Math.max(0, it.stock - 1)
  const iso = (at instanceof Date ? at : new Date(at == null ? Date.now() : at)).toISOString()
  /** @type {LogEntry} */
  const entry = { id: nextId(state, 'l'), at: iso, itemId: it.id, name: nameOf(it), color: it.color, left: it.stock == null ? null : it.stock }
  state.log.push(entry)
  state.last = { itemId: it.id, name: entry.name, color: it.color, left: entry.left, at: iso }
  if (state.options && state.options.autoRemove) it.out = true
  state.ghostId = isActive(it) ? null : it.id
  return entry
}

/**
 * @typedef {object} SpinPlan 一次轉動：結果已經決定，動畫從 from 轉到 to
 * @property {string} itemId
 * @property {number} index 扇區編號
 * @property {number} from
 * @property {number} to
 * @property {number} duration 毫秒
 */

/**
 * 開始轉：先決定結果（lib/rng.mjs），算好停下的角度。removeLast（拿掉再轉）先把上一次轉到的拿掉。
 * 灰色扇區在這裡清掉，所以回傳的 index 就是 sectors(wheelEntries(state)) 的位置。轉盤上沒有項目回 null
 * @param {WheelState} state
 * @param {{ removeLast?: boolean }} [opts]
 * @returns {SpinPlan | null}
 */
export function startSpin(state, opts = {}) {
  if (opts.removeLast && state.last) {
    const prev = findItem(state, state.last.itemId)
    if (prev) prev.out = true
  }
  state.ghostId = null
  const chosen = pick(state.items)
  if (!chosen) return null
  const sec = sectors(wheelEntries(state))[chosen.index]
  const turns = 5 + int(3)
  const u = 0.12 + 0.76 * float()
  const from = Number(state.rot) || 0
  const target = targetRotation(from, sec, { turns, u })
  return { itemId: chosen.item.id, index: chosen.index, from, to: target.rot, duration: SPIN_MS + int(700) }
}

/**
 * 轉完：轉盤停在 plan.to，記下結果
 * @param {WheelState} state
 * @param {SpinPlan} plan
 * @param {Date | string | number} [at]
 */
export function finishSpin(state, plan, at) {
  state.rot = mod360(plan.to)
  return applyResult(state, plan.itemId, at)
}

/** 轉盤上還有可以轉的項目 @param {WheelState} state */
export const canSpin = (state) => activeItems(state.items).length > 0

/** 「拿掉再轉」：這次轉到的還在轉盤上，而且拿掉之後還有別的可以轉 @param {WheelState} state */
export function canSpinAgain(state) {
  const it = state.last ? findItem(state, state.last.itemId) : null
  return !!it && isActive(it) && activeItems(state.items).length > 1
}

/** 還剩幾份（有設庫存的加總）；都不限是 null @param {readonly WheelItem[]} items @returns {number | null} */
export function stockLeft(items) {
  let sum = 0
  let any = false
  for (const it of items ?? []) if (it.stock != null) { any = true; sum += it.stock }
  return any ? sum : null
}

/**
 * 項目的摘要（畫面組「5 個，獎品還剩 24 份，1 個送完，1 個已拿掉」）
 * @param {readonly WheelItem[]} items
 * @returns {{ count: number, left: number | null, sold: number, out: number }}
 */
export function itemsStats(items) {
  const list = items ?? []
  return {
    count: list.length,
    left: stockLeft(list),
    sold: list.filter((it) => it.stock != null && it.stock <= 0 && !it.out).length,
    out: list.filter((it) => it.out).length,
  }
}

/** 紀錄的摘要：轉了幾次、送出幾份獎品（有設庫存的） @param {readonly LogEntry[]} log */
export function logStats(log) {
  const list = log ?? []
  return { count: list.length, given: list.filter((e) => e.left != null).length }
}

/**
 * 結果卡右邊的小字：有庫存寫剩幾份，不限份數寫「不限」
 * @param {LastResult | null | undefined} last
 * @returns {{ kind: 'left', n: number } | { kind: 'unlimited' } | null}
 */
export function resultMeta(last) {
  if (!last) return null
  if (last.left != null) return { kind: 'left', n: last.left }
  return { kind: 'unlimited' }
}

/**
 * 對帳用的 CSV 列（csvStringify 組字）：第幾轉、時間、結果、剩幾份。表頭與「不限」由呼叫端給（訊息檔）
 * @param {readonly LogEntry[]} log
 * @param {{ header: readonly string[], unlimited: string }} strings
 * @returns {(string | number)[][]}
 */
export function csvRows(log, strings) {
  /** @type {(string | number)[][]} */
  const rows = [[...strings.header]]
  ;(log ?? []).forEach((e, i) => rows.push([i + 1, fmtDateTime(e.at), e.name, e.left == null ? strings.unlimited : e.left]))
  return rows
}

/**
 * 貼上的表頭（判斷規則，不是文案）：CSV 或 Excel 的第一列有一格剛好是名稱類的字，或每一格都是表頭字，才當表頭。
 * 不用 lib/names.mjs 的自動表頭：它在一行一個、頓號隔開時也會猜，「手機」「一年級」「業務部門」這種獎品或選項放第一個會被當成表頭吃掉
 */
const NAME_HEADER_RE = /^(姓名|名字|名稱|項目|品項|獎品|獎項|選項|暱稱|帳號|name|names|item|items|prize|prizes|option|options)$/i
const OTHER_HEADER_RE = /^(權重|比重|機率|庫存|份數|數量|座號|編號|序號|號碼|部門|單位|班級|組別|備註|weight|stock|qty|quantity|count|no\.?|id|#)$/i
/**
 * 金額的千分位逗號不是分隔：「現金 1,000 元」「$1,000」以前會切成「現金 1」和「000 元」（2026-12-25）。先換成別的字，切完再換回來。
 * 前面有 $ 這種貨幣符號，或後面有「元」「塊」才算；「101,102,103」照樣是三個。CSV 引號裡的不換：引號本來就會保住逗號
 * 不用往回看的寫法（?<!、?<=）：iOS 16.3 以前的 Safari 讀不進去，整站沒反應。前一個字連著抓進來，原樣放回去
 * 換成的字不能用造字區（U+E000 起）：Windows 造字就從那裡排，罕見姓名會變成逗號。U+FDD0 是 Unicode 保留不編字的，文字裡不會有
 */
const AMOUNT_COMMA = '\uFDD0'
const AMOUNT_RE = /(?:[$＄€£¥￥]\s?|\b(?:NTD?|TWD|USD)\s?)\d{1,3}(?:,\d{3})+(?!\d)|(^|\D)\d{1,3}(?:,\d{3})+(?=\s?(?:元|塊|圓|円|dollars\b|USD\b|NTD\b|TWD\b))/gi
/** @param {unknown} text */
const keepAmounts = (text) => String(text ?? '').split(/(^|[,\n\t])("(?:[^"]|"")*")/).map((s, i) => (i % 3 ? s : s.replace(AMOUNT_RE, (m, before = '') => before + m.slice(before.length).replaceAll(',', AMOUNT_COMMA)))).join('')
/** @param {string} c */
const isNumCell = (c) => /^[+-]?\d+(?:\.\d+)?$/.test(c)

/**
 * 貼上的清單 → [{ name, weight: 1, stock: null }]（站長 2026-12-10「項目可以直接貼上 CSV（單一權重）」：只讀名稱，一律權重 1、不限份數，
 * 權重、庫存點項目再改；以前的「名稱, 權重, 庫存」寫法不再讀數字）。怎麼切交給 lib/names.mjs（header: false），這裡決定哪些格是項目：
 *   - 一行一個、一行用 , ， 、 ; 隔開、多行裡用頓號或全形逗號隔開：每一格都是項目（多行時少數幾行有半形逗號，也照逗號切）
 *   - CSV（多數行有半形逗號）、Excel 複製的欄位（Tab）：第一列像表頭就拿掉，讀名稱那一欄（表頭是「姓名」「名稱」這類的那一欄，沒有就第一欄）。
 *     沒有表頭時，只有一欄是字、其他欄都是數字（「帆布袋, 2, 5」這種舊寫法、座號）就讀那一欄；
 *     CSV 每一行的欄數都一樣（「王小明,業務部」好幾行）是表格，只讀第一個字的欄：不然部門也會上轉盤、被抽中（2026-12-24 內容查核）；
 *     欄數不一樣、或逗號後面有空格（「牛肉麵, 水餃」）是隨手打的清單，每一格都是項目。Excel 的欄位一律讀第一欄
 * @typedef {{ name: string, weight: number, stock: number | null }} BulkRow
 * @param {unknown} text
 * @returns {{ rows: BulkRow[], all: BulkRow[] | null, who: string[] | null }} all：rows 只取了表格的一欄時，每一格都當項目的樣子。
 *   who：右邊還有一欄姓名、不確定是不是另一批人時，那一欄有誰；這時 all 是兩欄的姓名（lib/names.mjs 的 sides.ask）
 *   隨手打的「牛肉麵,水餃」好幾行跟「姓名,部門」的 CSV 長得一樣，分不出來：先只取一欄，畫面上讓人改（items.oneColumn）
 */
export function readBulk(text) {
  const r = parseNames(keepAmounts(text), { header: false, rules: false })
  if (!r.count) return { rows: [], all: null, who: null }
  /** @type {string[][]} */
  let rows = r.rows.map((row) => row.map((c) => String(c == null ? '' : c).trim()))
  /** @type {string[]} */
  let cells = []
  let oneColumn = false
  /** @type {string[] | null} */
  let who = null
  if (r.mode === 'csv' || r.mode === 'tsv') {
    let col = 0
    const head = rows[0].filter((c) => c !== '')
    const nameAt = rows[0].findIndex((c) => NAME_HEADER_RE.test(c))
    // 表單的回應：「時間戳記、請問您的姓名」。欄名和名字在哪一欄跟首頁讀得一樣，不把填表時間放上轉盤（2026-12-25）
    const form = parseNames(text)
    if (form.sides?.ask) who = form.sides.who
    if (form.sides?.on || (nameAt < 0 && (form.nameCol > 0 || (form.header && asksName(form.header[0]))))) cells = form.people.map((p) => p.name)
    else if (nameAt >= 0 || (head.length > 0 && head.every((c) => NAME_HEADER_RE.test(c) || OTHER_HEADER_RE.test(c)))) {
      rows = rows.slice(1)
      col = Math.max(0, nameAt)
      cells = rows.map((row) => row[col] ?? '')
    } else {
      const width = Math.max(...rows.map((row) => row.length))
      const textCols = Array.from({ length: width }, (_, i) => i).filter((i) => rows.some((row) => (row[i] ?? '') !== '' && !isNumCell(row[i] ?? '')))
      const typed = /,[ \u3000]/.test(String(text).replace(/(^|,)"(?:[^"\n]|"")*"/gm, '$1')) // 程式匯出的 CSV 逗號後面不會有空格
      const table = !typed && rows.length >= 2 && rows.every((row) => row.length === width)
      if (textCols.length !== 1 && r.mode === 'csv' && !table) cells = rows.flat()
      else {
        oneColumn = textCols.length >= 2 && r.mode === 'csv'
        cells = rows.map((row) => row[textCols.length === 1 || (textCols.length > 1 && r.mode === 'csv') ? textCols[0] : 0] ?? '')
      }
    }
  } else {
    // 只有一欄、第一行就是「請問您的姓名？」這種題目：不放上轉盤。「姓名、興趣、家鄉」是拿來轉的題目，照舊都放
    if (r.mode === 'lines' && rows.length > 1 && asksName(rows[0][0]) === 2 && !isQuestionList(rows)) rows = rows.slice(1)
    for (const row of rows) for (const c of row) cells.push(...(r.mode === 'lines' ? c.split(',') : [c]))
  }
  const make = (/** @type {string[]} */ list) => {
    /** @type {BulkRow[]} */
    const out = []
    for (const c of list) {
      const name = c.replaceAll(AMOUNT_COMMA, ',').trim().slice(0, MAX_NAME)
      if (name) out.push({ name, weight: 1, stock: null })
    }
    return out
  }
  const out = make(cells)
  if (who) {
    const both = make(parseNames(text, { sides: 'all' }).people.map((p) => p.name))
    // 兩欄都已經在轉盤上的（隨手打的「王小明, 陳大文」）不用問；轉盤認的那一欄跟首頁不一樣時也不問：加進去會少了已經在轉盤上的
    if (both.length > out.length && out.every((x) => both.some((y) => y.name === x.name))) return { rows: out, all: both, who }
  }
  return { rows: out, all: oneColumn ? make(rows.flat()) : null, who: null }
}
/** @param {unknown} text @returns {BulkRow[]} */
export const parseBulk = (text) => readBulk(text).rows

/* ---------- 改項目（呼叫端傳 reactive 的 state，畫面跟著變） ---------- */

/**
 * 新項目的顏色：跟轉盤上最後一個、第一個都不同（拿掉的不算）
 * @param {Pick<WheelState, 'items'>} state
 * @returns {ToneKey}
 */
export const newItemColor = (state) => nextColor(state.items.filter((x) => !x.out))

/**
 * 編輯項目對話框的欄位檢查（站長 2026-12-03「點擊彈出視窗修改項目」）：名稱去掉前後空白、不能空；
 * 權重空白算 1，要是 1 到 MAX_WEIGHT 的整數；庫存空白是不限（null），要是 0 到 MAX_STOCK 的整數
 * @param {{ name: unknown, weight: unknown, stock: unknown }} draft 輸入框的值
 * @returns {{ ok: true, value: { name: string, weight: number, stock: number | null } } | { ok: false, errors: { name?: true, weight?: true, stock?: true } }}
 */
export function checkItemDraft(draft) {
  /** @type {{ name?: true, weight?: true, stock?: true }} */
  const errors = {}
  const name = String(draft.name == null ? '' : draft.name).trim().slice(0, MAX_NAME)
  if (!name) errors.name = true
  /** @param {unknown} v */
  const text = (v) => String(v == null ? '' : v).trim()
  /** @param {string} v @param {number} lo @param {number} hi */
  const int = (v, lo, hi) => (/^\d+$/.test(v) && Number(v) >= lo && Number(v) <= hi ? Number(v) : NaN)
  const wText = text(draft.weight)
  const weight = wText === '' ? 1 : int(wText, 1, MAX_WEIGHT)
  if (Number.isNaN(weight)) errors.weight = true
  const sText = text(draft.stock)
  const stock = sText === '' ? null : int(sText, 0, MAX_STOCK)
  if (Number.isNaN(stock)) errors.stock = true
  if (errors.name || errors.weight || errors.stock) return { ok: false, errors }
  return { ok: true, value: { name, weight, stock } }
}

/**
 * 對話框按「完成」：改一個項目。id 是 null 時加在最後面（滿了回 null）。改了權重或庫存的項目會回到轉盤上（庫存大於 0 時）
 * @param {WheelState} state
 * @param {string | null} id
 * @param {{ name: string, color: unknown, weight: number, stock: number | null }} fields checkItemDraft 檢查過的值加顏色
 * @returns {WheelItem | null}
 */
export function saveItem(state, id, fields) {
  let it = id ? findItem(state, id) : null
  if (id && !it) return null
  if (!it) {
    if (state.items.length >= MAX_ITEMS) return null
    it = makeItem(state, '', newItemColor(state), 1, null)
    state.items.push(it)
  }
  it.name = String(fields.name).slice(0, MAX_NAME)
  if (isToneKey(fields.color)) it.color = fields.color
  it.weight = clampInt(fields.weight, 1, MAX_WEIGHT, 1)
  it.stock = fields.stock == null ? null : clampInt(fields.stock, 0, MAX_STOCK, 0)
  state.ghostId = null
  return it
}

/** 刪掉一個項目 @param {WheelState} state @param {string} id @returns {WheelItem | null} */
export function removeItem(state, id) {
  const i = state.items.findIndex((it) => it.id === id)
  if (i < 0) return null
  const [it] = state.items.splice(i, 1)
  if (state.ghostId === id) state.ghostId = null
  return it
}

/**
 * 貼上的清單加進來。append false：取代目前的項目（轉出紀錄留著）
 * @param {WheelState} state
 * @param {readonly { name: string, weight: number, stock: number | null }[]} rows
 * @param {{ append?: boolean }} [opts]
 * @returns {{ ok: true, added: number } | { ok: false, reason: 'empty' | 'tooMany', count: number }}
 */
export function pasteItems(state, rows, opts = {}) {
  const keep = !!opts.append && state.items.length > 0
  if (!rows.length) return { ok: false, reason: 'empty', count: 0 }
  if ((keep ? state.items.length : 0) + rows.length > MAX_ITEMS) return { ok: false, reason: 'tooMany', count: rows.length }
  if (!keep) {
    state.items = []
    state.last = null
  }
  for (const r of rows) state.items.push(makeItem(state, r.name, nextColor(state.items), r.weight, r.stock))
  state.ghostId = null
  if (!keep) centerFirst(state)
  return { ok: true, added: rows.length }
}

/** 清空項目（轉出紀錄留著） @param {WheelState} state */
export function clearItems(state) {
  state.items = []
  state.last = null
  state.ghostId = null
  state.rot = 0
}

/** 把一個拿掉的項目放回轉盤 @param {WheelState} state @param {string} id */
export function restoreItem(state, id) {
  const it = findItem(state, id)
  if (!it) return null
  it.out = false
  state.ghostId = null
  return it
}

/** 全部放回 @param {WheelState} state */
export function restoreAll(state) {
  for (const it of state.items) it.out = false
  state.ghostId = null
}

/* ---------- 保存 ---------- */

/**
 * 存進 localStorage 的 data（純 JSON）
 * @param {WheelState} state
 * @returns {WheelState}
 */
export function toSaved(state) {
  return JSON.parse(JSON.stringify({
    seq: state.seq, items: state.items, log: state.log, last: state.last, rot: state.rot, ghostId: state.ghostId, options: state.options, ask: state.ask,
  }))
}

/**
 * 驗讀回來的 data：每個欄位各自驗，不合的用預設；items、log 不是陣列就整份不要（回 null）
 * @param {unknown} raw
 * @returns {WheelState | null}
 */
export function sanitizeState(raw) {
  if (!raw || typeof raw !== 'object') return null
  const r = /** @type {Record<string, any>} */ (raw)
  if (!Array.isArray(r.items) || !Array.isArray(r.log)) return null
  const s = emptyState()
  let maxSeq = 0
  /** @type {Record<string, boolean>} */
  const seen = Object.create(null)
  /** @param {string} id */
  const trackId = (id) => { const m = /(\d+)$/.exec(id); if (m) maxSeq = Math.max(maxSeq, parseInt(m[1], 10)) }
  r.items.slice(0, MAX_ITEMS).forEach((/** @type {any} */ it, /** @type {number} */ i) => {
    if (!it || typeof it !== 'object') return
    const id = typeof it.id === 'string' && it.id && !seen[it.id] ? it.id : `i${100000 + i}`
    seen[id] = true
    trackId(id)
    s.items.push({
      id,
      name: String(it.name == null ? '' : it.name).slice(0, MAX_NAME),
      weight: clampInt(it.weight, 1, MAX_WEIGHT, 1),
      stock: it.stock == null ? null : clampInt(it.stock, 0, MAX_STOCK, null),
      color: isToneKey(it.color) ? it.color : PALETTE_ORDER[i % PALETTE_ORDER.length],
      out: !!it.out,
    })
  })
  for (const e of r.log.slice(-MAX_LOG)) {
    if (!e || typeof e !== 'object') continue
    const t = new Date(e.at)
    if (Number.isNaN(t.getTime())) continue
    const id = typeof e.id === 'string' && e.id ? e.id : `l${200000 + s.log.length}`
    trackId(id)
    s.log.push({
      id, at: t.toISOString(), itemId: typeof e.itemId === 'string' ? e.itemId : '',
      name: String(e.name == null ? '' : e.name).slice(0, MAX_NAME),
      color: isToneKey(e.color) ? e.color : 'blue',
      left: e.left == null ? null : clampInt(e.left, 0, MAX_STOCK, null),
    })
  }
  const last = r.last
  if (last && typeof last === 'object' && !Number.isNaN(new Date(last.at).getTime())) {
    s.last = {
      itemId: typeof last.itemId === 'string' ? last.itemId : '',
      name: String(last.name == null ? '' : last.name).slice(0, MAX_NAME),
      color: isToneKey(last.color) ? last.color : 'blue',
      left: last.left == null ? null : clampInt(last.left, 0, MAX_STOCK, null),
      at: new Date(last.at).toISOString(),
    }
  }
  // 12-10 以前的 preset、numbersN、sample（預設清單與範例，已拿掉）不讀；項目本身已經存在 items 裡
  s.rot = mod360(Number.isFinite(Number(r.rot)) ? Number(r.rot) : 0)
  s.ghostId = typeof r.ghostId === 'string' && seen[r.ghostId] ? r.ghostId : null
  const o = r.options && typeof r.options === 'object' ? r.options : {}
  // 舊的 boothHold、adv（2026-12-03 前的開關）不讀
  s.options = { autoRemove: !!o.autoRemove }
  s.seq = Math.max(clampInt(r.seq, 0, 1e9, 0), maxSeq)
  // 還沒加進來的不截：人數要跟剛貼上時一樣，真的要加的時候才看上限
  if (s.items.length && r.ask && Array.isArray(r.ask.right) && Array.isArray(r.ask.who)) {
    /** @param {any} v */
    const name = (v) => String(v == null ? '' : v).slice(0, MAX_NAME)
    const right = r.ask.right.filter((/** @type {any} */ x) => x && name(x.name).trim())
      .map((/** @type {any} */ x) => ({ name: name(x.name), weight: clampInt(x.weight, 1, MAX_WEIGHT, 1), stock: x.stock == null ? null : clampInt(x.stock, 0, MAX_STOCK, null) }))
    if (right.length) s.ask = { right, who: r.ask.who.map(name) }
  }
  // 12-10 以前轉過範例的人，存檔裡還是範例（sample 有值，項目名稱跟範例一樣）：站長「不要預設範例」，項目拿掉，紀錄與選項留著。
  // 改過名稱的（自己的攤位）照舊讀回來
  const demo = r.sample === 'stall' || r.sample === 'food' ? LEGACY_DEMO[r.sample] : null
  if (demo && s.items.length && s.items.every((it) => demo.includes(it.name.trim()))) {
    s.items = []
    s.last = null
    s.ghostId = null
    s.rot = 0
  }
  return s
}

/** 12-10 以前的範例（桌機攤位、手機吃什麼）的項目名稱：只用來認出舊存檔裡沒動過的範例，不是文案 */
const LEGACY_DEMO = {
  stall: ['杯子', '帆布袋', '貼紙', '再轉一次', '謝謝參加'],
  food: ['牛肉麵', '水餃', '便當', '拉麵', '咖哩飯', '炒飯', '鍋貼', '壽司', '火鍋', '義大利麵', '麻辣燙', '滷肉飯'],
}

/* ---------- 扇區上的字（純幾何） ---------- */

/** @param {string} c */
const isCjkChar = (c) => CJK_RE.test(c)
/** 一個字大約多寬（字級的倍數） @param {string} c */
function charW(c) {
  if (isCjkChar(c)) return 1
  if (c === ' ') return 0.32
  if (/[0-9]/.test(c)) return 0.6
  if (/[A-Z]/.test(c)) return 0.68
  if (/[ilj.,'!|]/.test(c)) return 0.3
  return 0.56
}
/** @param {string[]} chars @param {number} f */
export const textWidth = (chars, f) => chars.reduce((w, c) => w + charW(c), 0) * f
/** 半徑 r、張角 sweep 的弦長 @param {number} r @param {number} sweep */
export const chordAt = (r, sweep) => 2 * r * Math.sin(Math.min(sweep, 180) * Math.PI / 360)
/** @param {string[]} chars @param {number} f @param {number} maxW */
function fitChars(chars, f, maxW) {
  if (textWidth(chars, f) <= maxW) return { text: chars.join(''), width: textWidth(chars, f), truncated: false }
  const out = chars.slice()
  while (out.length > 1 && textWidth([...out, '…'], f) > maxW) out.pop()
  const t = [...out, '…']
  return { text: t.join(''), width: textWidth(t, f), truncated: true }
}

/**
 * 一個名稱在張角 sweep 度的扇區裡怎麼寫：
 *   stack    四個字以內的中日韓文，一個字一行，從外圈往圓心（設計稿的寫法，18 px）
 *   tangent  四個字以內的英數，正著寫在外圈
 *   radial   更長的，沿著半徑從圓心往外寫，放不下用 … 截斷
 *   none     扇區太窄（改由指針下方的字顯示）
 * @param {unknown} name
 * @param {number} sweep
 * @param {{ r?: number }} [opts]
 * @returns {LabelLayout}
 */
export function labelLayout(name, sweep, opts = {}) {
  const r = opts.r || WHEEL_R
  const chars = Array.from(String(name == null ? '' : name).trim())
  if (!chars.length || !(sweep > 0)) return { mode: 'none' }
  const cjk = chars.every(isCjkChar)
  if (cjk && chars.length <= 4) {
    for (let f = 18; f >= 11; f--) {
      const step = Math.round(f * 1.17)
      const base = -(150 - f)
      const innermost = Math.abs(base + step * (chars.length - 1))
      if (innermost < 54) continue
      if (chordAt(innermost, sweep) >= f * 1.08) return { mode: 'stack', chars, size: f, y: base, step }
    }
  }
  if (!cjk && chars.length <= 4) {
    for (let f = 18; f >= 9; f--) {
      const base = -(150 - f)
      if (chordAt(Math.abs(base), sweep) >= textWidth(chars, f) * 1.12 + 2) return { mode: 'tangent', text: chars.join(''), size: f, y: base }
    }
  }
  const outer = r - 14
  const inner = 54
  const room = outer - inner
  for (let pass = 0; pass < 2; pass++) {
    for (let f = 16; f >= 9; f--) {
      const t = fitChars(chars, f, room)
      if (pass === 0 && (t.truncated || f < 11)) continue
      const rIn = Math.max(inner, outer - t.width)
      if (chordAt(rIn, sweep) >= f * 1.15) return { mode: 'radial', text: t.text, size: f, x: outer, truncated: t.truncated }
    }
  }
  return { mode: 'none' }
}

/**
 * 同一種寫法整個轉盤用同一個字級（需要的最小那個），1 到 9 跟 10 到 40 才不會大小不一。字級變小一定還放得下
 * @param {readonly LabelLayout[]} layouts
 * @returns {LabelLayout[]}
 */
export function uniformLabels(layouts) {
  /** @type {Record<string, number>} */
  const min = {}
  for (const l of layouts) if (l && l.mode !== 'none') min[l.mode] = Math.min(min[l.mode] || 99, l.size)
  return layouts.map((l) => {
    if (!l || l.mode === 'none' || l.size === min[l.mode]) return l
    const f = min[l.mode]
    if (l.mode === 'stack') return { ...l, size: f, y: -(150 - f), step: Math.round(f * 1.17) }
    if (l.mode === 'tangent') return { ...l, size: f, y: -(150 - f) }
    return { ...l, size: f }
  })
}

/** 有字被省略（扇區太窄沒寫，或截斷了）：這時指針下方要顯示指到哪一個 @param {readonly LabelLayout[]} layouts */
export const labelsDropped = (layouts) => layouts.some((l) => l.mode === 'none' || (l.mode === 'radial' && l.truncated))

/** @param {number} n */
function fmtNum(n) {
  const v = Math.round(n * 100) / 100
  return String(v === 0 ? 0 : v)
}

/**
 * 一個扇區的 SVG path，圓心在 (0, 0)，角度從正上方順時針
 * @param {number} start
 * @param {number} end
 * @param {number} r
 */
export function arcPath(start, end, r) {
  const a0 = start * Math.PI / 180
  const a1 = end * Math.PI / 180
  const large = end - start > 180 ? 1 : 0
  return `M0 0L${fmtNum(r * Math.sin(a0))} ${fmtNum(-r * Math.cos(a0))}A${r} ${r} 0 ${large} 1 ${fmtNum(r * Math.sin(a1))} ${fmtNum(-r * Math.cos(a1))}Z`
}

/**
 * 轉盤給報讀器的說明（字在訊息檔 stage.aria*）：從指針那格起順時針列出名稱，最多 limit 個
 * @param {readonly Sector[]} secs
 * @param {number} rot
 * @param {number} [limit]
 * @returns {{ kind: 'empty' } | { kind: 'many', count: number, at: string } | { kind: 'list', count: number, names: string[], more: boolean, at: string }}
 */
export function describeWheel(secs, rot, limit = 30) {
  if (!secs || !secs.length) return { kind: 'empty' }
  const at = readingAt(secs, rot)
  if (secs.length > LABEL_LIMIT) return { kind: 'many', count: secs.length, at }
  const i0 = Math.max(0, sectorIndexAt(secs, angleUnderPointer(rot)))
  /** @type {string[]} */
  const names = []
  for (let k = 0; k < secs.length && k < limit; k++) names.push(secs[(i0 + k) % secs.length].name)
  return { kind: 'list', count: secs.length, names, more: secs.length > limit, at }
}

/** 轉動的減速曲線（四次方 ease-out） @param {number} t 0 到 1 */
export const easeOut = (t) => 1 - Math.pow(1 - Math.max(0, Math.min(1, t)), 4)
