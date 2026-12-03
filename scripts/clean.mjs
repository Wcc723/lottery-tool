// build 先清空整個 dist：Vite 的 emptyOutDir 只清 dist/<slug>，資產根目錄的 404.html、_headers、_redirects
// 與 preview 的 .cs-preview 標記會留下來被一起上傳（templates/tool/README.md）。順便清掉 vite-ssg 的暫存與 plugin 的 chunk 對照表。
import { rmSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = fileURLToPath(new URL('..', import.meta.url))
export const CLEAN_TARGETS = ['dist', '.vite-ssg-temp', '.cache']

export function clean(root = ROOT) {
  for (const t of CLEAN_TARGETS) rmSync(join(root, t), { recursive: true, force: true })
}

if (process.argv[1] === fileURLToPath(import.meta.url)) clean()
