// 得獎公告的「遮住部分帳號」（原型 views/comments.js 第 579 到 597 行移植）：公告會貼回公開的貼文，預設遮一部分。
// 規則照設計稿：帳號 8 個字以上留前 4 後 2、5 到 7 個字留前 2 後 1、更短只留第 1 個；Facebook 的名字留頭尾。
//   @user_a → @us****a、@user_abc → @user****bc、@bob → @b****；用戶 A → 用**A、王明 → 王*
// 純函式，src/features/comments/mask.test.mjs。
import { chars } from './parse.mjs'

/** @param {string} h 帳號（開頭沒有 ＠） */
export function maskHandle(h) {
  const c = chars(h)
  const n = c.length
  if (n >= 8) return `${c.slice(0, 4).join('')}****${c.slice(-2).join('')}`
  if (n >= 5) return `${c.slice(0, 2).join('')}****${c.slice(-1).join('')}`
  return `${c.slice(0, 1).join('')}****`
}

/** @param {string} s Facebook 的顯示名稱 */
export function maskName(s) {
  const c = chars(String(s).replace(/\s+/g, ' ').trim())
  const n = c.length
  if (n <= 1) return `${c.join('')}*`
  if (n === 2) return `${c[0]}*`
  if (n <= 4) return c[0] + '*'.repeat(n - 2) + c[n - 1]
  return `${c.slice(0, 2).join('')}****${c[n - 1]}`
}

/**
 * 畫面上的帳號（＠帳號或 Facebook 名稱）→ 遮過的
 * @param {unknown} display
 */
export function mask(display) {
  const s = String(display == null ? '' : display)
  return s.charAt(0) === '@' ? `@${maskHandle(s.slice(1))}` : maskName(s)
}
