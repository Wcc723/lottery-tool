import { test } from 'node:test'
import assert from 'node:assert/strict'
import { checkHreflangReciprocity, checkHreflangTargets, checkHreflangValues, isRedirectSource } from './hreflang-checks.mjs'
import { SLUG, fixtureConfig, liveSite, makeSite, mutate, previewSite } from './fixture.mjs'

const has = (list, id) => list.some((m) => m.startsWith(`${id}：`))
const preview = previewSite()
const live = liveSite()

test('J7：基準通過（七語、live）', () => {
  assert.deepEqual(checkHreflangReciprocity(preview.ctx), [])
  assert.deepEqual(checkHreflangReciprocity(live.ctx), [])
})

test('J7：少一條就沒有互相回指；x-default 不對、順序不對、跟 media 一起用都失敗', () => {
  const drop = mutate(preview, `${SLUG}/ko/index.html`, (h) => h.replace(/<link rel="alternate" hreflang="de"[^>]*>\n?/, ''))
  assert.ok(checkHreflangReciprocity(drop).some((m) => m.includes('沒有互相回指')))
  const xd = mutate(preview, `${SLUG}/ko/index.html`, (h) => h.replace(/(hreflang="x-default" href=")[^"]*/, `$1https://www.casper.tw/${SLUG}/ko/`))
  assert.ok(checkHreflangReciprocity(xd).some((m) => m.includes('x-default')))
  const order = mutate(live, `${SLUG}/index.html`, (h) => h.replace(/(<link rel="alternate" hreflang="zh-Hant"[^>]*>)\n(<link rel="alternate" hreflang="zh-Hans"[^>]*>)/, '$2\n$1'))
  assert.ok(checkHreflangReciprocity(order).some((m) => m.includes('順序')))
  const media = mutate(live, `${SLUG}/index.html`, (h) => h.replace('<link rel="alternate" hreflang="zh-Hans"', '<link rel="alternate" media="only screen" hreflang="zh-Hans"'))
  assert.ok(checkHreflangReciprocity(media).some((m) => m.includes('media')))
})

test('J7：單語工具、404 不能有 hreflang', () => {
  const single = makeSite({ cfg: fixtureConfig({ locales: ['zh-tw'], previewLocales: [], xDefaultLocale: 'zh-tw', reviewers: { 'zh-tw': [{ id: 'casper', native: true }] } }) })
  assert.deepEqual(checkHreflangReciprocity(single.ctx), [])
  const bad = mutate(single, `${SLUG}/index.html`, (h) => h.replace('</head>', `<link rel="alternate" hreflang="zh-Hant" href="https://www.casper.tw/${SLUG}/"></head>`))
  assert.ok(has(checkHreflangReciprocity(bad), 'J7'))
  const nf = mutate(live, `${SLUG}/zh-cn/404.html`, (h) => h.replace('</head>', `<link rel="alternate" hreflang="zh-Hant" href="https://www.casper.tw/${SLUG}/"></head>`))
  assert.ok(has(checkHreflangReciprocity(nf), 'J7'))
})

test('J8：目標不存在、是 _redirects 的來源、live 時是 noindex 都失敗', () => {
  assert.deepEqual(checkHreflangTargets(live.ctx), [])
  const missing = mutate(live, `${SLUG}/index.html`, (h) => h.replace(`hreflang="zh-Hans" href="https://www.casper.tw/${SLUG}/zh-cn/"`, `hreflang="zh-Hans" href="https://www.casper.tw/${SLUG}/zh-cn/nope/"`))
  assert.ok(checkHreflangTargets(missing).some((m) => m.includes('找不到')))
  const alias = mutate(live, `${SLUG}/index.html`, (h) => h.replace(`hreflang="zh-Hans" href="https://www.casper.tw/${SLUG}/zh-cn/"`, `hreflang="zh-Hans" href="https://www.casper.tw/${SLUG}/zh-tw/"`))
  assert.ok(has(checkHreflangTargets(alias), 'J8'))
  const noindex = mutate(live, `${SLUG}/zh-cn/index.html`, (h) => h.replace('</head>', '<meta name="robots" content="noindex"></head>'))
  assert.ok(checkHreflangTargets(noindex).some((m) => m.includes('noindex')))
})

test('isRedirectSource：精確比對與 /* 萬用', () => {
  const r = `/${SLUG}/zh-tw /${SLUG}/ 301\n/${SLUG}/zh-tw/* /${SLUG}/:splat 301\n`
  assert.ok(isRedirectSource(r, `https://www.casper.tw/${SLUG}/zh-tw/about/`))
  assert.ok(isRedirectSource(r, `https://www.casper.tw/${SLUG}/zh-tw/`))
  assert.ok(!isRedirectSource(r, `https://www.casper.tw/${SLUG}/zh-cn/`))
  assert.ok(!isRedirectSource(null, `https://www.casper.tw/${SLUG}/`))
})

test('J9：es-419、只寫地區碼都失敗', () => {
  assert.deepEqual(checkHreflangValues(preview.ctx), [])
  const bad = mutate(preview, `${SLUG}/es/index.html`, (h) => h.replace('hreflang="es"', 'hreflang="es-419"'))
  assert.ok(has(checkHreflangValues(bad), 'J9'))
  const region = mutate(preview, `${SLUG}/de/index.html`, (h) => h.replace('hreflang="de"', 'hreflang="DE-de"'))
  assert.ok(has(checkHreflangValues(region), 'J9'))
})
