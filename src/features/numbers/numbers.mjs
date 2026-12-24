// 抽號碼與數字轉盤（/lottery-tool/numbers/）的純邏輯：範圍與跳過、抽一次、抽過的不再出現、轉盤要畫哪些號碼、存檔驗證。
// 亂數用 lib/rng.mjs，範圍檢查用 lib/range.mjs（跟首頁的號碼模式同一份），轉盤的角度與畫法用 features/wheel/wheel.mjs。
// 沒有 DOM、沒有顯示用的字。src/features/numbers/numbers.test.mjs
//
// 規則：
//   - 一打開就是 1 到 10（站長 2026-12-24 同意只有這一頁先填，其他轉盤照舊不放預設清單）
//   - 同一次抽好幾個一定不重複；keepOut（抽過的不再出現）決定下一次還抽不抽得到
//   - 只有一份紀錄 log：每抽一次一筆（號碼陣列）。抽過哪些、這次的結果、還剩幾個都從它算；「全部放回」就是清掉 log
import { float, int, sample } from '../../lib/rng.mjs'
import { MAX_RANGE, toInt } from '../../lib/names.mjs'
import { rangeInfo } from '../../lib/range.mjs'
import { chordAt, colorCycle, labelLayout, mod360, sectors, targetRotation, textWidth, uniformLabels } from '../wheel/wheel.mjs'

/** @typedef {import('../wheel/wheel.mjs').Sector} Sector */
/** @typedef {import('../wheel/wheel.mjs').LabelLayout} LabelLayout */
/** @typedef {import('../../lib/range.mjs').RangeInfo} RangeInfo */
/** @typedef {'numbers' | 'wheel'} View */
/** @typedef {import('../../lib/range.mjs').RangeProblem | 'tooBig'} NumbersProblem */
/** @typedef {Omit<RangeInfo, 'error'> & { error: NumbersProblem | null, unread: string[] }} NumbersRange unread 是跳過的欄位裡看不懂的字 */

/**
 * @typedef {object} NumbersState 也是存進 localStorage 的 data。輸入框的值照使用者打的字存
 * @property {View} view
 * @property {string} from
 * @property {string} to
 * @property {string} count 一次抽幾個
 * @property {string} excludeText 跳過的號碼（「3, 7, 20-25」）
 * @property {boolean} keepOut 抽過的不再出現
 * @property {number[][]} log 每抽一次一筆，舊的在前
 * @property {number} rot 轉盤停著的角度
 */
/** @typedef {{ num: number, from: number, to: number, duration: number }} NumberSpin 轉盤轉一次：停在 num */

export const VIEWS = /** @type {const} */ (['numbers', 'wheel'])
/** 一次最多抽幾個 */
export const MAX_COUNT = 100
/** 號碼最大到多少（負的也是）：再大 JavaScript 的整數就不準了 */
export const MAX_NUMBER = 999999999
/** 轉盤最多畫幾格（跟轉盤頁的上限一樣），超過就用號碼顯示 */
export const WHEEL_MAX = 1000
/** 號碼牌最多畫幾張：一個班的座號放得下，再多就只留輸入框 */
export const BOARD_MAX = 60
/** 轉盤一次抽好幾個：這麼多以內一個一個轉，再多只轉一次、其他一起公布 */
export const SPIN_EACH_MAX = 10
/** 紀錄最多留幾個號碼（最新的）。要跟範圍的上限一樣大：丟掉舊的會讓抽過的又抽得到 */
export const MAX_LOG = MAX_RANGE
/** 跳過的欄位最多幾個字（輸入框也用這個上限，存得進去就讀得回來）：100,000 個負九位數一個一個列（一個 12 個字）也放得下，不會被切掉一半 */
export const MAX_SKIP_TEXT = 1500000
/** 抽過的號碼在畫面上最多列幾個（最新的），複製拿得到全部 */
export const SHOWN_MAX = 200
/** 還沒轉時指針停在兩格的交界，不會看起來已經有答案 */
export const START_ROT = 0

/** 一打開看到哪一種：中文主打抽號碼，英文主打轉盤（casper-4-to-8.md 第 5 節） @param {string} code @returns {View} */
export const defaultView = (code) => (code === 'zh-tw' ? 'numbers' : 'wheel')

/** @param {string} code @returns {NumbersState} */
export const emptyState = (code) => ({ view: defaultView(code), from: '1', to: '10', count: '1', excludeText: '', keepOut: true, log: [], rot: START_ROT })

/** 解析時代表「到」的字元：使用者打不出來，才不會跟打錯的字混在一起 */
const TO = '\u0001'
/**
 * 跳過的號碼：「3、7、20-25」，頓號、逗號、空格都能隔開，全形數字與「到」「~」也收，負數寫 -3、-5--2。
 * 減號前面有空格、後面沒有的是負號：「2 -3」是 2 和 -3，「2 - 3」「2-3」才是範圍。
 * 首頁的 parseExclude 不收負數、看不懂的字直接不理；這裡要告訴使用者哪個字沒讀到
 * @param {string} text @returns {{ ranges: [number, number][], unread: string[] }}
 */
export function parseSkip(text) {
  const clean = String(text ?? '').normalize('NFKC').replace(/[−–—]/g, '-').replace(/(\d)(?:\s*(?:to|到|至|~|〜)\s*|\s+-\s+|-\s*)(?=-?\d)/gi, `$1${TO}`)
  /** @type {[number, number][]} */
  const ranges = []
  /** @type {string[]} */
  const unread = []
  for (const part of clean.split(/[\s,、;]+/).filter(Boolean)) {
    const m = /^(-?\d{1,12})(?:\u0001(-?\d{1,12}))?$/.exec(part)
    if (!m) { unread.push(part.replaceAll(TO, '-')); continue }
    const a = Number(m[1])
    const b = m[2] === undefined ? a : Number(m[2])
    ranges.push(a <= b ? [a, b] : [b, a])
  }
  // 剛好到上限：後面可能被切掉了，不能當成完整的清單
  if (clean.length >= MAX_SKIP_TEXT) unread.push('…')
  return { ranges, unread }
}

/** 範圍的檢查：從、到跟首頁同一份（lib/range.mjs），多擋太大的號碼；跳過的用 parseSkip @param {Pick<NumbersState, 'from' | 'to' | 'excludeText'>} s @returns {NumbersRange} */
export function checkRange(s) {
  const r = rangeInfo({ from: s.from, to: s.to })
  const { ranges, unread } = parseSkip(s.excludeText)
  if (Math.abs(r.from) > MAX_NUMBER || Math.abs(r.to) > MAX_NUMBER) return { ...r, unread, count: 0, valid: false, error: 'tooBig' }
  if (!r.valid) return { ...r, unread }
  /** @type {number[]} */
  const skipped = []
  for (const [a, b] of mergeRanges(ranges)) for (let n = Math.max(a, r.from); n <= Math.min(b, r.to); n++) skipped.push(n)
  const count = r.count - skipped.length
  if (!count) return { ...r, unread, skipped, count, valid: false, error: 'allSkipped' }
  return { ...r, unread, skipped, count }
}

/** 一次抽幾個：1 到 MAX_COUNT 的整數，其他回 null @param {unknown} v */
export function checkCount(v) {
  const n = toInt(v == null ? '' : v)
  return n >= 1 && n <= MAX_COUNT ? n : null
}

/** 範圍裡會抽到的號碼（跳過的拿掉），由小到大 @param {Pick<NumbersRange, 'valid' | 'from' | 'to' | 'skipped'>} r @returns {number[]} */
export function numbersOf(r) {
  if (!r.valid) return []
  const skip = new Set(r.skipped)
  /** @type {number[]} */
  const out = []
  for (let n = r.from; n <= r.to; n++) if (!skip.has(n)) out.push(n)
  return out
}

/** 抽過、下一次抽不到的號碼 @param {Pick<NumbersState, 'keepOut' | 'log'>} s @returns {Set<number>} */
export const outOf = (s) => new Set(s.keepOut ? s.log.flat() : [])

/** 現在抽得到的號碼 @param {readonly number[]} all numbersOf() 的結果 @param {ReadonlySet<number>} out */
export const poolOf = (all, out) => (out.size ? all.filter((n) => !out.has(n)) : [...all])

/** 抽過的號碼，給畫面列：新的一批在前面，同一批照抽出的順序（跟結果框一樣） @param {Pick<NumbersState, 'log'>} s @param {number} max */
export function recentOf(s, max) {
  /** @type {number[]} */
  const out = []
  for (let i = s.log.length - 1; i >= 0 && out.length < max; i--) out.push(...s.log[i])
  return out.slice(0, max)
}

/** 這次的結果；還沒抽是空的 @param {Pick<NumbersState, 'log'>} s @returns {number[]} */
export const lastOf = (s) => s.log[s.log.length - 1] ?? []

/** 抽 count 個不重複的號碼，照抽出的順序；不夠就全部 @param {readonly number[]} pool @param {number} count */
export const draw = (pool, count) => sample(pool, count)

/** 記下一次的結果 @param {NumbersState} s @param {readonly number[]} nums */
export function record(s, nums) {
  if (!nums.length) return
  s.log.push([...nums])
  trimLog(s.log)
}

/** 太多筆時丟掉最舊的（留 MAX_LOG 個號碼以內） @param {number[][]} log */
function trimLog(log) {
  let total = 0
  let i = log.length
  while (i > 0 && total + log[i - 1].length <= MAX_LOG) { i -= 1; total += log[i].length }
  if (i > 0) log.splice(0, i)
}

/* ---------- 跳過的號碼：點號碼牌改輸入框的字 ---------- */

/** 排好、把重疊和相連的接起來（同一段貼很多次也只展開一次） @param {readonly [number, number][]} ranges */
function mergeRanges(ranges) {
  /** @type {[number, number][]} */
  const merged = []
  for (const [a, b] of [...ranges].sort((x, y) => x[0] - y[0])) {
    const end = merged[merged.length - 1]
    if (end && a <= end[1] + 1) end[1] = Math.max(end[1], b)
    else merged.push([a, b])
  }
  return merged
}

/** 範圍排好、接起來，寫成「3、7、20-25」，連續三個以上才合併 @param {readonly [number, number][]} ranges @param {string} sep */
export function formatSkip(ranges, sep) {
  return mergeRanges(ranges).flatMap(([a, b]) => (b - a >= 2 ? [`${a}-${b}`] : a === b ? [`${a}`] : [`${a}`, `${b}`])).join(sep)
}

/**
 * 點一下號碼牌：沒跳過的變跳過，跳過的放回來。回新的輸入框文字；範圍外的、看不懂的都留著（使用者自己打的，不能默默拿掉）
 * @param {string} text @param {number} n @param {string} sep
 */
export function toggleSkip(text, n, sep) {
  const { ranges, unread } = parseSkip(text)
  const on = ranges.some(([a, b]) => a <= n && n <= b)
  /** @type {[number, number][]} */
  const next = on ? ranges.flatMap(([a, b]) => /** @type {[number, number][]} */ (a <= n && n <= b ? [[a, n - 1], [n + 1, b]] : [[a, b]])).filter(([a, b]) => a <= b) : [...ranges, [n, n]]
  return [formatSkip(next, sep), ...unread].filter(Boolean).join(sep)
}

/** 畫不畫號碼牌：張數放得下。全部跳過時也要畫，才點得回來 @param {Pick<NumbersRange, 'valid' | 'error' | 'from' | 'to'>} r */
export const hasBoard = (r) => (r.valid || r.error === 'allSkipped') && r.to - r.from + 1 <= BOARD_MAX

/** 號碼牌的每一張 @param {Pick<NumbersRange, 'from' | 'to' | 'skipped'>} r @param {ReadonlySet<number>} out @param {readonly number[]} last
 *  @returns {{ num: number, state: 'in' | 'skipped' | 'out', hit: boolean }[]} */
export function boardOf(r, out, last) {
  const skip = new Set(r.skipped)
  const hit = new Set(last)
  return Array.from({ length: r.to - r.from + 1 }, (_, i) => {
    const num = r.from + i
    return { num, state: skip.has(num) ? 'skipped' : out.has(num) ? 'out' : 'in', hit: hit.has(num) }
  })
}

/* ---------- 轉盤 ---------- */

/**
 * 轉盤上有哪些號碼、哪些是灰的（剛抽到、已經不在裡面，指針還停在上面）
 *   - 平常：抽過的拿掉，最近一次的留著畫灰色；抽過的還抽得到時全部照常
 *   - 轉動中（busy 是已經停過的號碼）：開始轉之前拿掉的才不畫，一整次裡格子不變，停過的變灰
 * @param {readonly number[]} all numbersOf() 的結果
 * @param {Pick<NumbersState, 'keepOut' | 'log'>} s
 * @param {readonly number[] | null} [busy]
 * @returns {{ nums: number[], spent: Set<number> }}
 */
export function wheelNumbers(all, s, busy = null) {
  const last = busy ?? (s.keepOut ? lastOf(s) : [])
  const before = s.keepOut ? new Set((busy ? s.log : s.log.slice(0, -1)).flat()) : new Set()
  const nums = before.size ? all.filter((n) => !before.has(n)) : [...all]
  return { nums, spent: new Set(last) }
}

/**
 * 扇區：每格一樣大。顏色照號碼在範圍裡的位置，拿掉幾個之後其他的顏色不變
 * @param {readonly number[]} all @param {{ nums: readonly number[], spent: ReadonlySet<number> }} w @returns {Sector[]}
 */
export function numberSectors(all, w) {
  const colors = colorCycle(all.length)
  const at = new Map(all.map((n, i) => [n, i]))
  return sectors(w.nums.map((n) => ({
    item: { id: `n${n}`, name: String(n), color: colors[at.get(n) ?? 0], weight: 1, stock: null, out: false }, spent: w.spent.has(n),
  })))
}

/** 沿半徑寫的時候，字的外緣在半徑多少：指針的尖端在 156，再往外會被蓋住 */
const OUTER = 153
const MAX_SIZE = 44
/** 再小就不寫（labelLayout 也是 9），改在指針下顯示 */
const MIN_SIZE = 9
/** @param {(f: number) => boolean} fits */
const biggest = (fits) => { let f = MAX_SIZE; while (f >= MIN_SIZE && !fits(f)) f -= 1; return f }

const TURNED = /** @type {Record<string, string>} */ ({ 0: '0', 1: '1', 6: '9', 8: '8', 9: '6' })
/**
 * 倒過來看是另一個也在範圍裡的號碼（6 和 9、16 和 91）：橫的字在轉盤下半邊是倒的，這幾個加底線才分得出來
 * @param {number} n @param {ReadonlySet<number>} all
 */
export function looksTurned(n, all) {
  const back = Array.from(String(n)).reverse().map((c) => TURNED[c] ?? 'x').join('')
  return /^[1-9]\d*$/.test(back) && Number(back) !== n && all.has(Number(back))
}

/**
 * 整個轉盤同一種寫法、同一個字級，照最長的號碼算：橫的（字的上面朝外）與沿半徑的各自最大能多大，格子窄時沿半徑大得多就用它
 * （1 到 30 是 27 比 15）。兩種都放不下就照轉盤頁的寫法（多半是不寫）
 * @param {readonly Sector[]} secs @param {readonly number[]} all 範圍裡的號碼 @returns {LabelLayout[]}
 */
export function numberLabels(secs, all) {
  if (!secs.length) return []
  const has = new Set(all)
  const sweep = secs[0].sweep
  const width = Math.max(...secs.map((s) => textWidth(Array.from(s.name), 1)))
  const across = biggest((f) => chordAt(150 - f, sweep) >= width * f * 1.12 + 4)
  const along = biggest((f) => width * f <= 104 && chordAt(OUTER - width * f, sweep) >= f * 0.92)
  if (Math.max(across, along) < MIN_SIZE) return uniformLabels(secs.map((s) => labelLayout(s.name, s.sweep)))
  // 沿半徑的字停下來時會翻成正的（WheelSectors 的 flip），橫的才會倒過來，要底線
  if (across < MIN_SIZE || along > across * 1.15) return secs.map((s) => ({ mode: 'radial', text: s.name, size: along, x: OUTER, truncated: false }))
  return secs.map((s) => ({ mode: 'tangent', text: s.name, size: across, y: -(150 - across), ...(looksTurned(Number(s.name), has) && { under: true }) }))
}

/** 轉一次大約幾毫秒：抽一個 3 秒多；連抽好幾個時總共控制在 7 秒上下 @param {number} spins */
export const spinMs = (spins) => (spins <= 1 ? 3000 + int(600) : Math.max(700, Math.round(7000 / Math.max(spins, 4))))

/**
 * 轉到某個號碼：格子每格一樣大，停在格子裡隨機的位置
 * @param {readonly number[]} nums 轉盤上的號碼，照格子的順序 @param {number} num @param {number} rot @param {number} spins 這次總共轉幾次 @returns {NumberSpin}
 */
export function spinTo(nums, num, rot, spins) {
  const sweep = 360 / nums.length
  const turns = spins <= 1 ? 4 + int(2) : 1
  const to = targetRotation(rot, { start: nums.indexOf(num) * sweep, sweep }, { turns, u: 0.14 + 0.72 * float() }).rot
  return { num, from: rot, to, duration: spinMs(spins) }
}

/* ---------- 保存 ---------- */

/** @param {NumbersState} s @returns {NumbersState} */
export const toSaved = (s) => ({ ...s, log: s.log.map((b) => [...b]) })

/** 讀回來的存檔（可能被改過）：log 不是陣列就整份不要，其他欄位不合的用預設 @param {unknown} raw @param {string} code @returns {NumbersState | null} */
export function sanitizeState(raw, code) {
  if (!raw || typeof raw !== 'object') return null
  const r = /** @type {Record<string, any>} */ (raw)
  if (!Array.isArray(r.log)) return null
  const s = emptyState(code)
  /** @param {unknown} v @param {string} dflt @param {number} max */
  const text = (v, dflt, max) => (typeof v === 'string' && v.length <= max ? v : dflt)
  if (VIEWS.includes(r.view)) s.view = r.view
  /** 數字欄位顯示不了的（全形、文字）改成顯示得了的，畫面空白卻抽得下去會看不懂 @param {unknown} v @param {string} dflt */
  const digits = (v, dflt) => { const n = toInt(text(v, dflt, 20)); return Number.isFinite(n) ? String(n) : '' }
  s.from = digits(r.from, s.from)
  s.to = digits(r.to, s.to)
  s.count = digits(r.count, s.count)
  s.excludeText = typeof r.excludeText === 'string' ? r.excludeText.slice(0, MAX_SKIP_TEXT) : ''
  s.keepOut = typeof r.keepOut === 'boolean' ? r.keepOut : true
  for (const b of r.log.slice(-MAX_LOG)) {
    if (!Array.isArray(b)) continue
    const nums = [...new Set(b.filter((n) => Number.isInteger(n) && Math.abs(n) <= MAX_NUMBER))].slice(0, MAX_COUNT)
    if (nums.length) s.log.push(nums)
  }
  trimLog(s.log)
  s.rot = typeof r.rot === 'number' && Number.isFinite(r.rot) ? mod360(r.rot) : START_ROT
  return s
}
