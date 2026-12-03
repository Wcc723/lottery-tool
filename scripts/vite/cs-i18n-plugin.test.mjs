import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { buildPlan } from '../i18n/plan.mjs'
import { PAGE_CHUNKS_FILE, ROUTES_ID, affectsPlan, csI18nPlugin, entryForUrl, pageChunkHref, pageChunks, pageModuleId, rootAliasRedirect, routesModule } from './cs-i18n-plugin.mjs'
import { SLUG, TODAY, fixtureConfig, fixtureMessages } from '../audit/fixture.mjs'

const messages = fixtureMessages()
const cfg = fixtureConfig()
const plan = buildPlan(cfg, { env: {}, stage: 'preview', readJson: (r) => messages.get(r) ?? null, today: TODAY })

test('routesModule：每個 entry 與 404 一條路由，元件用絕對路徑，load 指向自己的 virtual:cs-page', () => {
  const src = routesModule(plan, { root: '/proj' })
  for (const e of plan.entries) {
    assert.ok(src.includes(`path: ${JSON.stringify(e.routePath)}`), e.routePath)
    assert.ok(src.includes(`import(${JSON.stringify(pageModuleId(e))})`))
  }
  assert.ok(src.includes('"/proj/src/pages/AboutPage.vue"'))
  assert.ok(src.includes('"/ja/:pathMatch(.*)*"'))
  assert.ok(src.includes('"/:pathMatch(.*)*"'))
  // 同一個元件只 import 一次
  assert.equal(src.split('pages/AboutPage.vue').length - 1, 1)
})

test('entryForUrl：去掉 base 對路由；找不到給該語系或根語系的 404', () => {
  const base = `/${SLUG}/`
  assert.equal(entryForUrl(plan, `/${SLUG}/`, base).routePath, '/')
  assert.equal(entryForUrl(plan, `/${SLUG}/ja/about/?x=1`, base).routePath, '/ja/about')
  assert.equal(entryForUrl(plan, `/${SLUG}/ja/nope/`, base).routePath, '/ja/404')
  assert.equal(entryForUrl(plan, `/${SLUG}/nope/`, base).routePath, '/404')
  // 百分比編碼壞掉：不丟錯（dev 會回 500），當成根語系 404
  assert.equal(entryForUrl(plan, `/${SLUG}/%E0%A4%A`, base).routePath, '/404')
})

test('rootAliasRedirect：dev 跟正式環境的 _redirects 一樣，根語系別名 301 到不帶前綴的網址', () => {
  const base = `/${SLUG}/`
  assert.equal(rootAliasRedirect(plan, `/${SLUG}/zh-tw`, base), `/${SLUG}/`)
  assert.equal(rootAliasRedirect(plan, `/${SLUG}/zh-tw/`, base), `/${SLUG}/`)
  assert.equal(rootAliasRedirect(plan, `/${SLUG}/zh-tw/about/?x=1`, base), `/${SLUG}/about/?x=1`)
  assert.equal(rootAliasRedirect(plan, `/${SLUG}/zh-twx/`, base), null)
  assert.equal(rootAliasRedirect(plan, `/${SLUG}/ja/about/`, base), null)
  assert.equal(rootAliasRedirect({ ...plan, single: true }, `/${SLUG}/zh-tw/`, base), null)
})

test('pageChunks、pageChunkHref：從 bundle 對出每個 virtual:cs-page 的 chunk', () => {
  const bundle = {
    a: { type: 'chunk', facadeModuleId: '\0virtual:cs-page/about/ja', fileName: 'assets/ja-abc.js' },
    b: { type: 'chunk', facadeModuleId: '/proj/src/main.ts', fileName: 'assets/app.js' },
    c: { type: 'asset', fileName: 'assets/app.css' },
  }
  assert.deepEqual(pageChunks(bundle), { 'about/ja': 'assets/ja-abc.js' })
  const root = mkdtempSync(join(tmpdir(), 'cs-plugin-'))
  try {
    const entry = plan.entries.find((e) => e.page === 'about' && e.locale === 'ja')
    assert.deepEqual(pageChunkHref(root, `/${SLUG}/`, entry), [])
    mkdirSync(join(root, '.cache'))
    writeFileSync(join(root, PAGE_CHUNKS_FILE), JSON.stringify(pageChunks(bundle)))
    assert.deepEqual(pageChunkHref(root, `/${SLUG}/`, entry), [`/${SLUG}/assets/ja-abc.js`])
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('plugin：load 給 routes 與當頁資料；沒發布的頁不能 import', () => {
  const p = csI18nPlugin(plan, cfg)
  p.configResolved({ root: '/proj', base: `/${SLUG}/`, build: { ssr: false } })
  assert.equal(p.resolveId(ROUTES_ID), `\0${ROUTES_ID}`)
  assert.equal(p.resolveId('vue'), null)
  assert.match(p.load(`\0${ROUTES_ID}`), /export const routes/)
  const data = p.load('\0virtual:cs-page/about/ja')
  assert.match(data, /^export default /)
  assert.ok(!data.includes('$meta'))
  assert.throws(() => p.load('\0virtual:cs-page/guide/ko'))
})

test('plugin：transformIndexHtml 只在 dev server 注入 head', () => {
  const p = csI18nPlugin(plan, cfg)
  p.configResolved({ root: '/proj', base: `/${SLUG}/`, build: { ssr: false } })
  const html = '<html lang="__CS_LANG__"><head><!--cs-head--></head></html>'
  assert.equal(p.transformIndexHtml.handler(html, {}), html)
  assert.match(p.transformIndexHtml.handler(html, { server: {}, originalUrl: `/${SLUG}/ko/` }), /<html lang="ko"/)
})

test('dev 監看：訊息檔、shell-review.json、reviewers.json、tools.json 改了要重算 plan，其他檔不用', () => {
  for (const rel of ['src/i18n/messages/home/ja.json', 'src/shared/shell/i18n/shell-review.json', 'src/shared/shell/i18n/reviewers.json', 'src/shared/data/tools.json']) {
    assert.equal(affectsPlan(rel), true, rel)
  }
  for (const rel of ['src/pages/HomePage.vue', 'src/shared/data/categories.json', 'src/i18n/glossary.json']) assert.equal(affectsPlan(rel), false, rel)
})
