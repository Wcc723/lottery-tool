// 操作測試（npm run check:e2e）：對 dist 跑 scripts/e2e/*.e2e.mjs，每支匯出 default async ({ browser, assert, log })。
// Workers Builds 沒有 Chrome，這是上線前的本機檢查，不在 build 裡跑；先 npm run build 或 build:preview。
//   node scripts/e2e.mjs              全部
//   node scripts/e2e.mjs reaction     只跑檔名含 reaction 的
import assert from 'node:assert/strict'
import { readdirSync } from 'node:fs'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { join } from 'node:path'
import { openBrowser } from './e2e/browser.mjs'

const dir = fileURLToPath(new URL('./e2e', import.meta.url))
const only = process.argv[2]
const files = readdirSync(dir).filter((f) => f.endsWith('.e2e.mjs') && (!only || f.includes(only))).sort()
let failed = 0
for (const f of files) {
  const browser = await openBrowser()
  const t0 = Date.now()
  try {
    const { default: run } = await import(pathToFileURL(join(dir, f)).href)
    await run({ browser, assert, log: (m) => console.log(`  ${m}`) })
    console.log(`✓ ${f}（${Date.now() - t0}ms）`)
  } catch (e) {
    failed += 1
    console.error(`✗ ${f}：${e.stack ?? e.message}`)
  } finally {
    await browser.close()
  }
}
if (!files.length) console.log('沒有符合的 e2e 檔')
// 明確結束：Chrome 的子程序偶爾還握著錯誤輸出的管線，只設 exitCode 的話 Node 會一直等
process.exit(failed ? 1 : 0)
