// 號碼範圍（從、到、跳過）的檢查：首頁的「號碼 1 到 N」（features/lottery/setup.mjs 轉出去）與抽號碼頁（features/numbers）共用。
// 回傳結構（種類加數字），不放顯示用的字。純函式，src/lib/range.test.mjs
import { MAX_RANGE, parseExclude, toInt } from './names.mjs'

/** @typedef {'missing' | 'order' | 'tooMany' | 'allSkipped'} RangeProblem 號碼範圍的錯誤（numbers.errors.<這個>） */
/** @typedef {{ from?: number | string, to?: number | string, excludeText?: string }} RangeFields 輸入框的值，數字或字串都收 */

/**
 * @typedef {object} RangeInfo
 * @property {number} from 讀不到是 NaN
 * @property {number} to
 * @property {number} count 可以抽幾個號碼
 * @property {boolean} valid
 * @property {RangeProblem | null} error
 * @property {number[]} skipped 範圍裡會跳過的號碼
 * @property {number} outside 跳過清單裡不在範圍內、不算的個數
 * @property {number} max 號碼最多幾個（names.mjs 的 MAX_RANGE）
 */

/**
 * 號碼面板的檢查（「號碼範圍不對：「到」要大於或等於「從」。」）
 * @param {RangeFields | null | undefined} range
 * @returns {RangeInfo}
 */
export function rangeInfo(range) {
  const r = range ?? {}
  const from = toInt(r.from)
  const to = toInt(r.to)
  const ex = parseExclude(r.excludeText ?? '')
  /** @type {RangeInfo} */
  const res = { from, to, count: 0, valid: false, error: null, skipped: [], outside: 0, max: MAX_RANGE }
  if (Number.isNaN(from) || Number.isNaN(to)) return { ...res, error: 'missing' }
  if (from > to) return { ...res, error: 'order' }
  if (to - from + 1 > MAX_RANGE) return { ...res, error: 'tooMany' }
  for (const n of ex) {
    if (n >= from && n <= to) res.skipped.push(n)
    else res.outside += 1
  }
  res.count = to - from + 1 - res.skipped.length
  if (res.count <= 0) return { ...res, count: 0, error: 'allSkipped' }
  res.valid = true
  return res
}
