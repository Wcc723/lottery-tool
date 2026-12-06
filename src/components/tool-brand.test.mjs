// 這支工具自己的品牌（brand.mjs 的 TOOL_BRAND，站長 2026-12-03「Logo 也幫我換下，站名直接叫做抽獎大師」）：null 時一切照全站；
// 有值時欄位要齊、圖檔要在 public/ 裡或 img.casper.tw，站名是各語系訊息檔的 tool.name。
// 站長 2026-12-06「抽獎大師的 Logo 還是用深色的小精靈」：logo 是全站頁首的灰藍小幽靈（SHELL_LOGO），分頁圖示照全站（不給 favicon、appleTouchIcon）。
// head（分頁圖示）與 404 的 title 在 scripts/head/inject.test.mjs、scripts/i18n/plan.test.mjs、scripts/audit/platform-checks.test.mjs
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import config from '../tool.config.mjs'
import { SHELL_LOGO } from '../shared/shell/nav.mjs'
import { TOOL_BRAND, toolBrandFor } from './brand.mjs'

const PUBLIC = fileURLToPath(new URL('../../public/', import.meta.url))
const BASE = `/${config.slug}/`
const HOME = `https://www.casper.tw${BASE}`
const toolName = (code) => JSON.parse(readFileSync(new URL(`../i18n/messages/tool/${code}.json`, import.meta.url), 'utf8')).name

test('toolBrandFor：品牌是 null 或沒有站名時回 null（頁首照全站）；有值時站名照傳進來的字、不標 lang', () => {
  assert.equal(toolBrandFor('抽獎大師', HOME, null), null)
  assert.equal(toolBrandFor('', HOME, { logo: `${BASE}x.webp` }), null)
  assert.deepEqual(toolBrandFor('抽獎大師', HOME, { logo: `${BASE}x.webp` }), { label: '抽獎大師', lang: null, logo: `${BASE}x.webp`, href: HOME })
})

test('TOOL_BRAND 有值時：logo、favicon、appleTouchIcon 指到 public/ 裡的檔或 img.casper.tw，圖示是 PNG；每個開放語系都有 tool.name', () => {
  if (TOOL_BRAND === null) return
  for (const key of /** @type {const} */ (['logo', 'favicon', 'appleTouchIcon'])) {
    const src = TOOL_BRAND[key]
    if (key !== 'logo' && src === undefined) continue
    assert.match(src ?? '', new RegExp(`^(${BASE}|https://img\\.casper\\.tw/)`), `${key} 寫完整的 ${BASE} 路徑或 img.casper.tw 網址`)
    if (src.startsWith(BASE)) assert.ok(existsSync(`${PUBLIC}${src.slice(BASE.length)}`), `${key} 的檔案 ${src} 在 public/ 裡`)
  }
  if (TOOL_BRAND.favicon) assert.match(TOOL_BRAND.favicon, /\.png$/, '分頁圖示用 PNG')
  if (TOOL_BRAND.appleTouchIcon) assert.match(TOOL_BRAND.appleTouchIcon, /\.png$/, 'apple-touch-icon 用 PNG')
  for (const code of config.locales) assert.ok(typeof toolName(code) === 'string' && toolName(code).trim(), `${code} 的 tool.name 有字`)
  assert.equal(toolName('zh-tw'), '抽獎大師', '站長 2026-12-03：站名直接叫做抽獎大師')
})

test('站長 2026-12-06：頁首 logo 是全站的灰藍小幽靈（SHELL_LOGO），分頁圖示與 apple-touch-icon 照全站', () => {
  assert.ok(TOOL_BRAND, '站名「抽獎大師」照舊，TOOL_BRAND 不是 null')
  assert.equal(TOOL_BRAND.logo, SHELL_LOGO.src, 'logo 跟全站頁首同一張圖')
  assert.equal(TOOL_BRAND.favicon, undefined, '不給 favicon：分頁圖示是全站的 FAVICON_URL')
  assert.equal(TOOL_BRAND.appleTouchIcon, undefined, '不給 appleTouchIcon：不輸出 apple-touch-icon')
})

test('tool.config.mjs 的 toolBrand 就是 TOOL_BRAND（plan、head、audit 從 config 讀）', () => {
  assert.equal(config.toolBrand, TOOL_BRAND)
})

test('ToolLayout 把 toolBrandFor() 的結果傳給 SiteHeader（站名是 tool.name），頁尾不傳', () => {
  const src = readFileSync(new URL('./ToolLayout.vue', import.meta.url), 'utf8')
  assert.match(src, /toolBrandFor\(i18n\.t\('tool\.name'\), entry\.value\.homeUrl\)/)
  const header = src.slice(src.indexOf('<SiteHeader'), src.indexOf('/>', src.indexOf('<SiteHeader')))
  const footer = src.slice(src.indexOf('<SiteFooter'), src.indexOf('/>', src.indexOf('<SiteFooter')))
  assert.match(header, /:tool-brand="toolBrand"/)
  assert.doesNotMatch(footer, /tool-brand/)
})
