import { test } from 'node:test'
import assert from 'node:assert/strict'
import { countAdsLoaders } from '../../src/shared/shell/site.mjs'
import { buildPlan } from '../i18n/plan.mjs'
import { HEAD_MARKER, headHtml, injectHead } from './inject.mjs'
import { ga4HeadHtml } from '../../src/shared/shell/analytics.mjs'
import { FAVICON_URL } from '../../src/shared/shell/site.mjs'
import { ogLocaleHtml } from '../../src/shared/shell/i18n/seo.mjs'
import { PERSON_ID, breadcrumbList, jsonLdFor, webApplication, webPage } from './jsonld.mjs'
import { TODAY, fixtureConfig, fixtureMessages, liveSite } from '../audit/fixture.mjs'

const messages = fixtureMessages()
const preview = buildPlan(fixtureConfig(), { env: {}, stage: 'preview', readJson: (r) => messages.get(r) ?? null, today: TODAY })
const find = (page, code) => preview.entries.find((e) => e.page === page && e.locale === code)
const shell = `<!DOCTYPE html><html lang="__CS_LANG__" dir="__CS_DIR__"><head>${HEAD_MARKER}</head><body></body></html>`

test('injectHead：整個改寫 <html> 開頭標籤，換掉標記', () => {
  const html = injectHead(shell, find('about', 'ja'))
  assert.match(html, /^<!DOCTYPE html><html lang="ja" dir="ltr"><head>/)
  assert.ok(!html.includes('__CS_') && !html.includes(HEAD_MARKER))
  // 原本就寫了別的 lang 也一樣改掉
  assert.match(injectHead('<html lang="en" class="x"><head><!--cs-head--></head></html>', find('home', 'ko')), /^<html lang="ko" dir="ltr">/)
})

test('injectHead：沒有標記或 <html> 就丟錯', () => {
  assert.throws(() => injectHead('<html><head></head></html>', find('home', 'ja')))
  assert.throws(() => injectHead('<head><!--cs-head--></head>', find('home', 'ja')))
  assert.throws(() => headHtml(undefined))
})

test('headHtml：可收錄頁有 canonical、hreflang、og:url、JSON-LD；404 都沒有，也沒有 loader', () => {
  const page = headHtml(find('about', 'ja'))
  assert.match(page, /<link rel="canonical" href="https:\/\/www\.casper\.tw\/fixture-counter\/ja\/about\/">/)
  assert.match(page, /hreflang="x-default"/)
  assert.match(page, /property="og:url"/)
  assert.match(page, /application\/ld\+json/)
  assert.match(page, /<meta name="robots" content="noindex">/)
  const nf = headHtml(preview.notFound.find((e) => e.locale === 'ja'))
  for (const bad of ['canonical', 'hreflang', 'og:url', 'ld+json']) assert.ok(!nf.includes(bad), bad)
  assert.equal(countAdsLoaders(nf), 0)
  assert.match(nf, /google-adsense-account/)
})

test('headHtml：live 的工具頁載 loader；modulepreload 只給一般頁', () => {
  const { plan } = liveSite()
  const e = plan.entries.find((x) => x.locale === 'zh-cn')
  assert.equal(countAdsLoaders(headHtml(e)), 1)
  assert.match(headHtml(e, { preload: ['/x/a.js'] }), /<link rel="modulepreload" crossorigin href="\/x\/a\.js">/)
  assert.ok(!headHtml(plan.notFound[0], { preload: ['/x/a.js'] }).includes('modulepreload'))
})

test('headHtml：og:locale 用 plan 的 ogLocale、ogAlternates，跟 seo.mjs 的 ogLocaleHtml 結果一致', () => {
  for (const e of preview.entries) {
    const head = headHtml(e)
    assert.ok(head.includes(ogLocaleHtml(e.locale, e.alternates.map((a) => a.code))), `${e.page} ${e.locale}`)
    assert.equal((head.match(/og:locale:alternate/g) ?? []).length, e.ogAlternates.length)
  }
})

test('headHtml：屬性值跳脫', () => {
  const e = { ...find('home', 'en'), description: 'a "quoted" <b>&' }
  assert.match(headHtml(e), /content="a &quot;quoted&quot; &lt;b&gt;&amp;"/)
})

test('headHtml：GA4 片段與分頁圖示用 shared/shell 的正本（analytics.mjs、site.mjs）', () => {
  const e = find('home', 'ja')
  const head = headHtml(e)
  assert.ok(head.includes(ga4HeadHtml({ contentGroup: e.ga.contentGroup, pageLocale: e.ga.pageLocale })))
  assert.ok(head.includes('"page_locale":"ja"'))
  assert.ok(head.includes(`<link rel="icon" href="${FAVICON_URL}">`))
})

test('headHtml 分頁圖示（tool.config.mjs 的 toolBrand）：沒有或 null 時跟全站一樣；有 favicon、appleTouchIcon 時才換、才多一條', () => {
  const planWith = (toolBrand) => buildPlan(fixtureConfig({ toolBrand }), { env: {}, stage: 'preview', readJson: (r) => messages.get(r) ?? null, today: TODAY })
  const pick = (p) => [p.entries.find((x) => x.page === 'home' && x.locale === 'ja'), p.entries.find((x) => x.page === 'about' && x.locale === 'zh-tw'), p.notFound[0]]
  const off = pick(planWith(null))
  pick(preview).forEach((e, i) => {
    assert.equal(headHtml(off[i]), headHtml(e), `${e.page} ${e.locale}：null 等於沒有這個欄位`)
    assert.ok(headHtml(e).includes(`<link rel="icon" href="${FAVICON_URL}">`))
    assert.ok(!headHtml(e).includes('apple-touch-icon'))
  })
  const logoOnly = pick(planWith({ logo: '/fixture-counter/x.webp' }))
  for (const e of logoOnly) {
    assert.ok(headHtml(e).includes(`<link rel="icon" href="${FAVICON_URL}">`), '只給 logo 時分頁圖示照全站')
    assert.ok(!headHtml(e).includes('apple-touch-icon'))
  }
  const full = pick(planWith({ logo: '/fixture-counter/x.webp', favicon: '/fixture-counter/brand/icon-144.png', appleTouchIcon: '/fixture-counter/brand/icon-180.png' }))
  for (const e of full) {
    const head = headHtml(e)
    assert.ok(head.includes('<link rel="icon" href="/fixture-counter/brand/icon-144.png">'), `${e.page} ${e.locale}`)
    assert.ok(head.includes('<link rel="apple-touch-icon" href="/fixture-counter/brand/icon-180.png">'))
    assert.ok(!head.includes(FAVICON_URL))
    assert.equal((head.match(/rel="icon"/g) ?? []).length, 1, '分頁圖示只有一條')
  }
})

test('JSON-LD：WebApplication、WebPage、BreadcrumbList 照 C.7', () => {
  const home = find('home', 'ja')
  const app = webApplication(home)
  assert.equal(app['@id'], `${home.url}#app`)
  assert.equal(app.name, 'テストツール')
  assert.equal(app.inLanguage, 'ja')
  assert.equal(app.author['@id'], PERSON_ID)
  assert.ok(!('priceCurrency' in app.offers))
  const about = find('about', 'ja')
  const wp = webPage(about)
  assert.equal(wp.name, about.h1)
  assert.equal(wp.isPartOf['@id'], `${home.url}#app`)
  const bc = breadcrumbList(about)
  assert.deepEqual(bc.itemListElement.map((x) => x.position), [1, 2])
  assert.ok(!('item' in bc.itemListElement.at(-1)))
  assert.ok(!('inLanguage' in bc))
  assert.equal(breadcrumbList(home), null)
  assert.equal(jsonLdFor(home).length, 1)
  // 繁中首頁也沒有 BreadcrumbList（站長 2026-11-15：麵包屑從這支工具開始）
  assert.equal(jsonLdFor(find('home', 'zh-tw')).length, 1)
  assert.deepEqual(jsonLdFor(preview.notFound[0]), [])
})

test('BreadcrumbList（站長 2026-11-15）：從這支工具開始，siteHomes 有這個語系也不多一層 /<code>/，工具首頁沒有', async () => {
  const { TOOLS_INDEX_FILE } = await import('../i18n/plan.mjs')
  const { fixtureToolsIndex, SLUG } = await import('../audit/fixture.mjs')
  const W = 'https://www.casper.tw'
  const m = fixtureMessages()
  m.set(TOOLS_INDEX_FILE, fixtureToolsIndex({ siteHomes: ['en', 'ja'] }))
  const on = buildPlan(fixtureConfig(), { env: {}, stage: 'preview', readJson: (r) => m.get(r) ?? null, today: TODAY })
  const at = (p, page, code) => p.entries.find((e) => e.page === page && e.locale === code)
  const items = (e) => breadcrumbList(e)?.itemListElement ?? null
  // 子頁：2 層，第 1 層是同語系的工具首頁；跟沒有 siteHomes 時相同
  const about = items(at(on, 'about', 'ja'))
  assert.deepEqual(about.map((x) => [x.position, x.item ?? null]), [[1, `${W}/${SLUG}/ja/`], [2, null]])
  assert.deepEqual(breadcrumbList(at(on, 'about', 'ja')), breadcrumbList(find('about', 'ja')))
  assert.deepEqual(items(at(on, 'about', 'zh-tw')).map((x) => [x.position, x.item ?? null]), [[1, `${W}/${SLUG}/`], [2, null]])
  // 工具首頁：每個語系都沒有，jsonLdFor 只有 WebApplication
  for (const code of ['ja', 'en', 'ko', 'zh-tw']) {
    assert.equal(breadcrumbList(at(on, 'home', code)), null, code)
    assert.equal(jsonLdFor(at(on, 'home', code)).length, 1, code)
  }
})
