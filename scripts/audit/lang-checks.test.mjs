import { test } from 'node:test'
import assert from 'node:assert/strict'
import { checkForeign, checkLangDir, checkScriptOfPages, localeOfLang } from './lang-checks.mjs'
import { SLUG, UNKNOWN_LOCALE, liveSite, mutate, previewSite, skeletonSite } from './fixture.mjs'

const has = (list, id) => list.some((m) => m.startsWith(`${id}：`))
const preview = previewSite()

test('J4：基準通過；頁面語系不是 en，lang 卻是 en 要失敗', () => {
  assert.deepEqual(checkLangDir(preview.ctx), [])
  const ctx = mutate(preview, `${SLUG}/ja/index.html`, (h) => h.replace('<html lang="ja"', '<html lang="en"'))
  assert.ok(checkLangDir(ctx).some((m) => m.includes('ja/index.html') && m.includes('要是 ja')))
  const root404 = mutate(skeletonSite(), '404.html', (h) => h.replace('lang="zh-Hant-TW"', 'lang="en"'))
  assert.ok(has(checkLangDir(root404), 'J4'))
})

test('J4：dir 不對、殘留 __CS_ 佔位符要失敗', () => {
  assert.ok(has(checkLangDir(mutate(preview, `${SLUG}/de/index.html`, (h) => h.replace('dir="ltr"', 'dir="rtl"'))), 'J4'))
  assert.ok(has(checkLangDir(mutate(preview, `${SLUG}/de/index.html`, (h) => h.replace('<body>', '<body data-x="__CS_LANG__">'))), 'J4'))
})

test('J15：基準通過（七語、404 都算）', () => {
  assert.deepEqual(checkScriptOfPages(preview.ctx), [])
  assert.deepEqual(checkScriptOfPages(liveSite().ctx), [])
})

test('J15：日文頁其實是中文、繁中頁混進簡體字、德文頁其實是英文、沒有 <main>', () => {
  const ja = mutate(preview, `${SLUG}/ja/index.html`, (h) => h.replace(/<main([^>]*)>[\s\S]*<\/main>/, '<main$1><h1>文字數計算</h1><p>貼上文字就能算出字數與行數。</p></main>'))
  assert.ok(checkScriptOfPages(ja).some((m) => m.includes('kana')))
  const zh = mutate(preview, `${SLUG}/index.html`, (h) => h.replace('<h1>測試工具</h1>', '<h1>测试工具</h1>'))
  assert.ok(checkScriptOfPages(zh).some((m) => m.includes('hans-only-chars')))
  const de = mutate(preview, `${SLUG}/de/index.html`, (h) => h.replace(/<main([^>]*)>[\s\S]*<\/main>/, '<main$1><h1>Test</h1><p>This is the page for the tool and it counts all of the words that you paste into the box.</p></main>'))
  assert.ok(checkScriptOfPages(de).some((m) => m.includes('function-words')))
  const nomain = mutate(preview, `${SLUG}/de/index.html`, (h) => h.replace(/<main[^>]*>/, '<div>').replace('</main>', '</div>'))
  assert.ok(has(checkScriptOfPages(nomain), 'J15'))
})

test('J16：基準通過；lang 跟頁面不同卻沒有 data-foreign 要失敗', () => {
  assert.deepEqual(checkForeign(preview.ctx), [])
  const ctx = mutate(preview, `${SLUG}/ja/index.html`, (h) => h.replace('</main>', '<p lang="en">Hello world</p></main>'))
  assert.ok(has(checkForeign(ctx), 'J16'))
})

test('J16：外語片段要有自己語系的字；外語超過 10% 要失敗，data-foreign="example" 不算比例', () => {
  const wrongScript = mutate(preview, `${SLUG}/ja/index.html`, (h) => h.replace('</main>', '<p lang="ko" data-foreign>これは日本語</p></main>'))
  assert.ok(checkForeign(wrongScript).some((m) => m.includes('沒有 ko 的文字')))
  const long = 'This is a long English paragraph that takes over the page and is clearly more than ten percent of the letters.'
  const tooMuch = mutate(preview, `${SLUG}/ja/index.html`, (h) => h.replace('</main>', `<p lang="en" data-foreign>${long}</p></main>`))
  assert.ok(checkForeign(tooMuch).some((m) => m.includes('%')))
  const example = mutate(preview, `${SLUG}/ja/index.html`, (h) => h.replace('</main>', `<p lang="en" data-foreign="example">${long}</p></main>`))
  assert.deepEqual(checkForeign(example), [])
})

test('localeOfLang：htmlLang、別名、hreflang 都認得', () => {
  assert.equal(localeOfLang('zh-Hant-TW').code, 'zh-tw')
  assert.equal(localeOfLang('zh-TW').code, 'zh-tw')
  assert.equal(localeOfLang('zh-Hans').code, 'zh-cn')
  assert.equal(localeOfLang(UNKNOWN_LOCALE), null)
})
