// J35：src 靜態掃描（跑在單元測試裡，不在 postbuild）。head 只有 onPageRendered 一個入口（C.1）、
// 換頁一律整頁載入（B.5、F 節），所以 src 不能用 useHead、RouterLink、router.push 這些；client 程式也不能帶進 node: 模組。
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join, relative } from 'node:path'

export const SOURCE_EXT = /\.(ts|tsx|vue|mjs|js)$/
export const BANNED = [
  ['useHead(', 'head 只在 onPageRendered 寫（C.1）'],
  ['RouterLink', '換頁用一般 <a href> 整頁載入（B.5）'],
  ['router-link', '換頁用一般 <a href> 整頁載入（B.5）'],
  ['router.push', '不在 client 換頁（B.5）'],
  ['router.replace', '不在 client 換頁（B.5）'],
  ['location.replace(', '不自動轉址（F 節）'],
  ['location.assign(', '不自動轉址（F 節）'],
]
// 抽獎大師加的例外，逐檔、逐字、限次數（多出來的照樣擋）：留言抽獎從首頁的 #comments 搬到 /lottery-tool/comments/
// （站長 2026-12-03「這個也用獨立路由」）。hash 不會送到伺服器，舊網址只能在瀏覽器換；用 replace 不留歷史紀錄，按上一頁才不會又被換回來。
// 這不是 F 節擋的依語言自動轉址：只有網址帶著舊的 #comments 才換，目的地來自 plan 的 entry.nav（modes.mjs 的 movedHashTarget）
export const ALLOWED = [
  { file: 'src/features/modes/use-mode-hash.ts', needle: 'location.replace(', max: 1 },
]
const countOf = (text, needle) => text.split(needle).length - 1
const allowedMax = (rel, needle) => ALLOWED.find((a) => a.file === rel && a.needle === needle)?.max ?? 0
// 只給 Node 用的檔案：review.mjs 要 node:crypto 算雜湊；messages.mjs（訊息檔的檢查、蓋章與閘門，主站首頁規格 I.2）import review.mjs。
// 這兩支本身不掃 import，client 程式不能 import 它們
export const NODE_ONLY = new Set(['src/shared/shell/i18n/review.mjs', 'src/shared/shell/i18n/messages.mjs'])
// client 不能 import 的模組：[比對 import 路徑的規則, 原因]
export const NODE_ONLY_IMPORTS = [
  [/(^|\/)review\.mjs$/, 'review.mjs：審稿雜湊只在建置時算（B.5）'],
  [/(^|\/)messages\.mjs$/, 'messages.mjs：訊息檔的檢查與蓋章只在建置時跑，它 import review.mjs（node:crypto）'],
]
const IMPORT_RE = /\b(?:import|export)\s[^'"]*?from\s*['"]([^'"]+)['"]|\bimport\s*\(\s*['"]([^'"]+)['"]\s*\)|\bimport\s+['"]([^'"]+)['"]/g

/** 這段程式碼 import 了哪些模組 */
export const importsOf = (text) => [...String(text).matchAll(IMPORT_RE)].map((m) => m[1] ?? m[2] ?? m[3])

/**
 * files：Map<專案相對路徑（src/...）, 內容>。測試檔（*.test.*）不算 client 程式。
 * @returns {string[]} 錯誤訊息
 */
export function scanSource(files) {
  const out = []
  for (const [rel, text] of files) {
    if (!SOURCE_EXT.test(rel) || /\.test\.[a-z]+$/.test(rel)) continue
    for (const [needle, why] of BANNED) if (countOf(text, needle) > allowedMax(rel, needle)) out.push(`J35：${rel} 有 ${needle}：${why}`)
    if (NODE_ONLY.has(rel)) continue
    for (const spec of importsOf(text)) {
      if (spec.startsWith('node:')) out.push(`J35：${rel} import 了 ${spec}：client 程式不能用 Node 模組`)
      for (const [re, why] of NODE_ONLY_IMPORTS) if (re.test(spec)) out.push(`J35：${rel} import 了 ${why}`)
    }
  }
  return out
}

/** 讀 root/src 底下的原始碼成 Map（略過 node_modules） */
export function readSourceTree(root) {
  const files = new Map()
  const walk = (dir) => {
    for (const name of readdirSync(dir).sort()) {
      if (name === 'node_modules') continue
      const p = join(dir, name)
      if (statSync(p).isDirectory()) walk(p)
      else if (SOURCE_EXT.test(name)) files.set(relative(root, p).split('\\').join('/'), readFileSync(p, 'utf8'))
    }
  }
  walk(join(root, 'src'))
  return files
}
