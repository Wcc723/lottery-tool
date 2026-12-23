// 是非轉盤（/lottery-tool/yes-or-no-wheel/）的純邏輯：格子怎麼排、轉一次的結果、三戰兩勝、存檔驗證。
// 轉盤的角度與畫法用 wheel.mjs 的。純函式，src/features/wheel/yesno.test.mjs
import { float, int } from '../../lib/rng.mjs'
import { chordAt, mod360, sectors, targetRotation, textWidth } from './wheel.mjs'

/** @typedef {import('./wheel.mjs').Sector} Sector */
/** @typedef {import('./wheel.mjs').LabelLayout} LabelLayout */
/** @typedef {'yes' | 'no' | 'maybe'} Answer */
/** @typedef {'two' | 'maybe' | 'best'} Mode two 兩個答案；maybe 加第三個答案；best 三戰兩勝（兩個答案） */
/**
 * @typedef {object} YesNoState
 * @property {Mode} mode
 * @property {number} rot 停著的角度
 * @property {Answer | null} last 這次的結果
 * @property {Record<Answer, number>} counts 每個答案出現幾次
 * @property {Answer[]} recent 最近的結果，新的在前
 * @property {Answer[]} round 三戰兩勝這一回合已經轉出來的
 */
/** @typedef {{ index: number, answer: Answer, from: number, to: number, duration: number }} YesNoPlan */

export const MODES = /** @type {const} */ (['two', 'maybe', 'best'])
export const ANSWERS = /** @type {const} */ (['yes', 'no', 'maybe'])
/** 每個答案的顏色（lib/palette.mjs） @type {Record<Answer, 'green' | 'red' | 'yellow'>} */
export const COLORS = { yes: 'green', no: 'red', maybe: 'yellow' }
export const MAX_RECENT = 10
/** 三戰兩勝：先到幾次就贏 */
export const WINS = 2
/** 轉一次大約幾毫秒（另外加 0 到 600 的亂數）。只有兩三種答案，比轉盤頁的 4.4 秒短 */
export const SPIN_MS = 3000

/** 這個模式有哪些答案 @param {Mode} mode @returns {Answer[]} */
export const answersOf = (mode) => (mode === 'maybe' ? ['yes', 'no', 'maybe'] : ['yes', 'no'])

/** 轉盤上每一格是哪個答案：輪流排，每個答案的格數一樣（兩個答案 4 格乘 2，三個答案 3 格乘 3） @param {Mode} mode @returns {Answer[]} */
export function slicesOf(mode) {
  const list = answersOf(mode)
  const times = list.length === 2 ? 4 : 3
  return Array.from({ length: list.length * times }, (_, i) => list[i % list.length])
}

/** @param {Mode} mode @param {Record<Answer, string>} names 寫在格子上的字 @returns {Sector[]} */
export function yesNoSectors(mode, names) {
  return sectors(slicesOf(mode).map((a, i) => ({ id: `${a}${i}`, name: names[a], color: COLORS[a], weight: 1, stock: null, out: false })))
}

/** 一格的字：正著寫在外圈，能多大就多大（12 到 32） @param {Sector} s @returns {LabelLayout} */
export function yesNoLabel(s) {
  const chars = Array.from(s.name)
  for (let f = 32; f >= 12; f--) {
    const y = -(156 - f)
    if (chordAt(-y, s.sweep) >= textWidth(chars, f) * 1.18 + 6) return { mode: 'tangent', text: s.name, size: f, y }
  }
  return { mode: 'tangent', text: s.name, size: 12, y: -144 }
}

/** 整個轉盤用同一個字級（需要的最小那個） @param {readonly Sector[]} secs @returns {LabelLayout[]} */
export function yesNoLabels(secs) {
  const all = secs.map(yesNoLabel)
  const size = Math.min(...all.map((l) => ('size' in l ? l.size : 12)))
  return secs.map((s) => ({ mode: 'tangent', text: s.name, size, y: -(156 - size) }))
}

/** 還沒轉時的角度：指針停在兩格的交界，不會看起來已經有答案 */
export const START_ROT = 0

/** @param {Mode} [mode] @returns {YesNoState} */
export const emptyState = (mode = 'two') => ({ mode, rot: START_ROT, last: null, counts: { yes: 0, no: 0, maybe: 0 }, recent: [], round: [] })

/** 這一回合誰先到 WINS 次；還沒有回 null @param {readonly Answer[]} round @returns {{ answer: Answer, wins: number, losses: number } | null} */
export function roundWinner(round) {
  for (const a of ANSWERS) {
    const wins = round.filter((x) => x === a).length
    if (wins >= WINS) return { answer: a, wins, losses: round.length - wins }
  }
  return null
}

/** 換模式：這次的結果與這一回合重來，次數與最近的結果留著 @param {YesNoState} state @param {Mode} mode */
export function setMode(state, mode) {
  if (!MODES.includes(mode) || mode === state.mode) return
  state.mode = mode
  state.rot = START_ROT
  state.last = null
  state.round = []
}

/**
 * 開始轉：先決定停在哪一格（每一格機會一樣），再算停下的角度。上一回合已經分出勝負的話，這一轉是新回合的第一次
 * @param {YesNoState} state @returns {YesNoPlan}
 */
export function startSpin(state) {
  if (roundWinner(state.round)) state.round = []
  const slices = slicesOf(state.mode)
  const index = int(slices.length)
  const sweep = 360 / slices.length
  const target = targetRotation(state.rot, { start: index * sweep, sweep }, { turns: 4 + int(2), u: 0.14 + 0.72 * float() })
  return { index, answer: slices[index], from: state.rot, to: target.rot, duration: SPIN_MS + int(600) }
}

/** 轉完：記下結果 @param {YesNoState} state @param {YesNoPlan} plan */
export function finishSpin(state, plan) {
  state.rot = mod360(plan.to)
  state.last = plan.answer
  state.counts[plan.answer] += 1
  state.recent = [plan.answer, ...state.recent].slice(0, MAX_RECENT)
  if (state.mode === 'best') state.round = [...state.round, plan.answer]
}

/** 歸零：次數、最近的結果、這一回合都清掉，模式留著 @param {YesNoState} state */
export const resetTally = (state) => Object.assign(state, emptyState(state.mode))

/** 讀回來的存檔（可能被改過）；不能用回 null @param {unknown} raw @returns {YesNoState | null} */
export function sanitizeState(raw) {
  if (!raw || typeof raw !== 'object') return null
  const r = /** @type {Record<string, any>} */ (raw)
  if (!MODES.includes(r.mode)) return null
  const mode = /** @type {Mode} */ (r.mode)
  /** @param {unknown} v @param {readonly Answer[]} ok @param {number} max @returns {Answer[]} */
  const list = (v, ok, max) => (Array.isArray(v) ? v.filter((a) => ok.includes(a)).slice(0, max) : [])
  const out = emptyState(mode)
  for (const a of ANSWERS) {
    const n = Number(r.counts?.[a])
    out.counts[a] = Number.isSafeInteger(n) && n > 0 ? n : 0
  }
  out.recent = list(r.recent, ANSWERS, MAX_RECENT)
  out.round = mode === 'best' ? list(r.round, answersOf(mode), WINS * 2 - 1) : []
  if (answersOf(mode).includes(r.last)) {
    out.last = r.last
    // 指針要停在這次的結果上，角度對不上（檔案被改過）就轉到那個答案的第一格
    const rot = typeof r.rot === 'number' && Number.isFinite(r.rot) ? mod360(r.rot) : NaN
    const slices = slicesOf(mode)
    const at = Number.isNaN(rot) ? -1 : Math.min(slices.length - 1, Math.floor(mod360(-rot) / (360 / slices.length)))
    out.rot = slices[at] === r.last ? rot : mod360(-(slices.indexOf(r.last) + 0.5) * (360 / slices.length))
  }
  return out
}
