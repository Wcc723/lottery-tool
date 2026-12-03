import { test } from 'node:test'
import assert from 'node:assert/strict'
import { ADSENSE_LOADER_SRC } from '../../src/shared/shell/site.mjs'
import { checkAds, checkFonts, checkGa4 } from './ads-checks.mjs'
import { SLUG, liveSite, mutate, previewSite, skeletonSite } from './fixture.mjs'

const has = (list, id) => list.some((m) => m.startsWith(`${id}：`))
const loader = `<script async src="${ADSENSE_LOADER_SRC}" crossorigin="anonymous"></script>`
const preview = previewSite()
const live = liveSite()

test('J20：三個 stage 的基準通過；live 的工具頁載 loader、404 不載', () => {
  for (const s of [skeletonSite(), preview, live]) assert.deepEqual(checkAds(s.ctx), [])
  assert.ok(live.ctx.byRel.get(`${SLUG}/zh-cn/index.html`).html.includes(ADSENSE_LOADER_SRC))
  assert.ok(!live.ctx.byRel.get(`${SLUG}/zh-cn/404.html`).html.includes(ADSENSE_LOADER_SRC))
})

test('J20：404 或 preview 有 loader、live 該載卻沒載、缺 meta、放 ins.adsbygoogle 都失敗', () => {
  assert.ok(has(checkAds(mutate(live, `${SLUG}/404.html`, (h) => h.replace('</head>', `${loader}</head>`))), 'J20'))
  assert.ok(has(checkAds(mutate(preview, `${SLUG}/ja/index.html`, (h) => h.replace('</head>', `${loader}</head>`))), 'J20'))
  assert.ok(has(checkAds(mutate(live, `${SLUG}/zh-cn/index.html`, (h) => h.replace(loader, ''))), 'J20'))
  assert.ok(has(checkAds(mutate(live, `${SLUG}/zh-cn/index.html`, (h) => h.replace(/<meta name="google-adsense-account"[^>]*>/, ''))), 'J20'))
  assert.ok(has(checkAds(mutate(live, `${SLUG}/zh-cn/index.html`, (h) => h.replace('</main>', '<ins class="adsbygoogle"></ins></main>'))), 'J20'))
})

test('J25：基準通過；兩段、consent 在 config 後面、page_locale 不對、判斷式外面的 gtag.js 都失敗', () => {
  assert.deepEqual(checkGa4(preview.ctx), [])
  assert.deepEqual(checkGa4(live.ctx), [])
  const page = `${SLUG}/ja/index.html`
  const html = preview.ctx.byRel.get(page).html
  const snippet = html.match(/<script>\nif \(location\.hostname[\s\S]*?<\/script>/)[0]
  assert.ok(has(checkGa4(mutate(preview, page, (h) => h.replace('</head>', `${snippet}</head>`))), 'J25'))
  const swapped = snippet.replace(/(  gtag\('consent'[^\n]*\n)([\s\S]*?)(  gtag\('config'[^\n]*\n)/, '$3$2$1')
  assert.ok(checkGa4(mutate(preview, page, (h) => h.replace(snippet, swapped))).some((m) => m.includes('consent')))
  assert.ok(checkGa4(mutate(preview, page, (h) => h.replace('"page_locale":"ja"', '"page_locale":"en"'))).some((m) => m.includes('page_locale')))
  assert.ok(has(checkGa4(mutate(preview, page, (h) => h.replace('</head>', '<script async src="https://www.googletagmanager.com/gtag/js?id=G-1"></script></head>'))), 'J25'))
  assert.ok(checkGa4(mutate(preview, page, (h) => h.replace('if (location.hostname === "www.casper.tw") {', 'if (true) {'))).some((m) => m.includes('hostname')))
})

test('J26：Latn 頁剛好一條 preload；CJK 頁沒有；CSS 的字型網址要帶 slug、檔案要存在', () => {
  assert.deepEqual(checkFonts(preview.ctx), [])
  assert.ok(has(checkFonts(mutate(preview, `${SLUG}/de/index.html`, (h) => h.replace(/<link rel="preload" as="font"[^>]*>/, ''))), 'J26'))
  assert.ok(has(checkFonts(mutate(preview, `${SLUG}/ja/index.html`, (h) => h.replace('</head>', `<link rel="preload" as="font" type="font/woff2" crossorigin href="/${SLUG}/fonts/nunito-latin-v1.woff2"></head>`))), 'J26'))
  assert.ok(has(checkFonts(mutate(preview, `${SLUG}/assets/app.css`, () => '@font-face{src:url(/fonts/nunito-latin-v1.woff2)}')), 'J26'))
  assert.ok(has(checkFonts(mutate(preview, `${SLUG}/assets/app.css`, () => `@font-face{src:url(/${SLUG}/fonts/missing.woff2)}`)), 'J26'))
})
