// CSV 匯出的組字（原型 ns.js 的 csvCell、csvStringify）。存檔用 src/core/download.ts 的 downloadCsv(csv, filename)，它會加 BOM。
// 純函式，src/lib/csv.test.mjs。
//
// 格式：RFC 4180。欄位有逗號、雙引號、CR、LF，或前後有空白時整格加雙引號，裡面的雙引號寫兩次；列與列之間是 CRLF，最後一列後面不加。
//
// 公式注入（CSV injection）的處理（build-plan 第 8 節要記在檔頭）：
//   名單、留言帳號、獎項都是使用者或別人貼進來的字。開頭是 = + - @（或 Tab、CR）的格子，Excel、Numbers、Google 試算表打開時
//   可能當成公式執行（例如 =HYPERLINK(…)、-2+3+cmd|…）。做法照 OWASP 的建議：這種「字串」格子前面加一個單引號 '，
//   試算表就當成一般文字。代價是那一格在試算表裡看得到開頭的 '（例如 '-、'+886…），資料本身不變。
//   數字型別（number，例如順序欄）不加：試算表本來就當數字讀。
//   還沒在 Excel 與 Numbers 實際打開驗證（這台機器沒有 Excel）：上線前由站長用 Excel、Numbers 各開一次匯出的檔確認。
//
// 用法：
//   const csv = csvStringify([['獎項', '順序', '姓名'], ['頭獎', 1, '用戶 A']])
//   downloadCsv(csv, csvFilename('draw'))   → lottery-tool-draw-20270115-1941.csv
import { fileStamp } from './format.mjs'

/** @typedef {string | number | boolean | null | undefined} CsvValue */

/** UTF-8 的 BOM（U+FEFF）。Excel 看到它才用 UTF-8 開，中文不會變亂碼 */
export const BOM = '﻿'

/** 前面加 BOM（已經有就不重複加）。core/download.ts 的 downloadCsv 已經會加，自己組 Blob 或給使用者複製檔案內容時才用 @param {string} text */
export const withBom = (text) => (String(text).startsWith(BOM) ? String(text) : BOM + text)

/** 會被試算表當成公式開頭的字 */
const FORMULA_START = /^[=+\-@\t\r]/

/**
 * 一格：字串開頭是 = + - @ Tab CR 就在前面加 '；需要時加雙引號
 * @param {CsvValue} v
 * @param {{ guard?: boolean }} [opts] guard: false 不處理公式注入（只在內容確定是自己產生的時候）
 * @returns {string}
 */
export function csvCell(v, opts = {}) {
  if (v == null) return ''
  let s = String(v)
  if (opts.guard !== false && typeof v === 'string' && FORMULA_START.test(s)) s = `'${s}`
  if (/[",\r\n]/.test(s) || /^\s|\s$/.test(s)) return `"${s.replace(/"/g, '""')}"`
  return s
}

/**
 * 整份 CSV：列之間 CRLF，最後一列後面不加
 * @param {readonly (readonly CsvValue[] | null | undefined)[] | null | undefined} rows
 * @param {{ guard?: boolean }} [opts]
 * @returns {string}
 */
export function csvStringify(rows, opts = {}) {
  return (rows ?? []).map((r) => (r ?? []).map((c) => csvCell(c, opts)).join(',')).join('\r\n')
}

/**
 * 匯出檔名：lottery-tool-<功能>-<時間>.csv（build-plan 第 8 節；原型的 lucky-draw-* 不用了）
 * @param {string} feature 功能代號，小寫英文，例如 'draw'、'wheel'、'teams'、'seats'
 * @param {import('./format.mjs').DateInput} [date]
 */
export function csvFilename(feature, date) {
  const slug = String(feature).toLowerCase().replace(/[^a-z0-9-]+/g, '-').replace(/^-+|-+$/g, '') || 'export'
  return `lottery-tool-${slug}-${fileStamp(date)}.csv`
}
