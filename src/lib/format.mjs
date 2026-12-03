// 時間與日期的格式（原型 ns.js 的 fmtTime、fmtDateTime、fileStamp，加上依語系的 Intl 版本）。純函式，src/lib/format.test.mjs。
//
// 兩種用途分開：
//   - 固定格式（不看語系）：CSV 的時間欄、檔名。試算表排序與篩選都好用，每個語系一樣
//       fmtTime(d)      '19:41:58'
//       fmtDateTime(d)  '2027-01-15 19:41:58'
//       fileStamp(d)    '20270115-1941'
//   - 給人看的（依語系）：結果列表、主持台的時間
//       formatTime(d, code)  zh-tw '19:41:58'；en '7:41:58 PM'
//       formatDate(d, code)  zh-tw '2027年1月15日'；en 'Jan 15, 2027'
// 都用瀏覽器的本地時區（使用者在現場看的時間）。只在瀏覽器、使用者操作之後呼叫：SSR 與瀏覽器的時區、ICU 可能不同，
// 在 setup 裡算會 hydration mismatch。
import { getLocale } from '../shared/shell/i18n/locales.mjs'

/** @typedef {Date | string | number | null | undefined} DateInput 不給是現在 */

/** @param {DateInput} d @returns {Date} */
export const toDate = (d) => (d instanceof Date ? d : new Date(d == null ? Date.now() : d))
/** @param {number} n */
const pad2 = (n) => (n < 10 ? `0${n}` : String(n))

/** 'HH:MM:SS'（24 小時制） @param {DateInput} [d] */
export function fmtTime(d) {
  const x = toDate(d)
  return `${pad2(x.getHours())}:${pad2(x.getMinutes())}:${pad2(x.getSeconds())}`
}

/** 'YYYY-MM-DD HH:MM:SS'：CSV 的時間欄 @param {DateInput} [d] */
export function fmtDateTime(d) {
  const x = toDate(d)
  return `${x.getFullYear()}-${pad2(x.getMonth() + 1)}-${pad2(x.getDate())} ${fmtTime(x)}`
}

/** 'YYYYMMDD-HHMM'：檔名用 @param {DateInput} [d] */
export function fileStamp(d) {
  const x = toDate(d)
  return `${x.getFullYear()}${pad2(x.getMonth() + 1)}${pad2(x.getDate())}-${pad2(x.getHours())}${pad2(x.getMinutes())}`
}

/**
 * 各語系的時間格式。繁中照設計稿用 24 小時制（19:41:58，不寫「下午」）；其他語系用 Intl 的 medium
 * @type {Record<string, Intl.DateTimeFormatOptions>}
 */
const TIME_OPTIONS = {
  'zh-tw': { hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' },
}

/**
 * 依語系的時間（時分秒）
 * @param {DateInput} d
 * @param {string} code 語系代碼（zh-tw、en…）
 */
export function formatTime(d, code) {
  return new Intl.DateTimeFormat(getLocale(code).intl, TIME_OPTIONS[code] ?? { timeStyle: 'medium' }).format(toDate(d))
}

/**
 * 依語系的日期（Intl 的 medium）
 * @param {DateInput} d
 * @param {string} code
 */
export function formatDate(d, code) {
  return new Intl.DateTimeFormat(getLocale(code).intl, { dateStyle: 'medium' }).format(toDate(d))
}
