import { test } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { buildPlan } from './i18n/plan.mjs'
import { PREVIEW_MARKER, headersFile, postbuild, redirectsFile, sitemapXml, stripModuleScripts } from './postbuild.mjs'
import { SLUG, TODAY, fixtureConfig, fixtureMessages, liveSite, rootEnConfig } from './audit/fixture.mjs'

const messages = fixtureMessages()
const planOf = (cfg, stage) => buildPlan(cfg, { env: {}, stage, readJson: (r) => messages.get(r) ?? null, today: TODAY })

test('stripModuleScripts：拿掉 module script、modulepreload、__INITIAL_STATE__，留下 GA4 與一般 script', () => {
  const html = '<head><script type="module" crossorigin src="/x/a.js"></script>\n<link rel="modulepreload" href="/x/b.js">\n<script>gtag()</script></head><body><script>window.__INITIAL_STATE__={}</script></body>'
  const out = stripModuleScripts(html)
  assert.ok(!out.includes('type="module"') && !out.includes('modulepreload') && !out.includes('__INITIAL_STATE__'))
  assert.ok(out.includes('<script>gtag()</script>'))
})

test('sitemapXml：只列 indexable，loc 等於 canonical，沒有 xhtml:link，有日期才寫 lastmod', () => {
  const { plan } = liveSite()
  const xml = sitemapXml(plan)
  assert.equal((xml.match(/<url>/g) ?? []).length, plan.entries.filter((e) => e.indexable).length)
  assert.ok(!xml.includes('xhtml:link'))
  assert.match(xml, /<loc>https:\/\/www\.casper\.tw\/fixture-counter\/zh-cn\/<\/loc><lastmod>2026-11-01<\/lastmod>/)
  assert.ok(xml.startsWith('<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n  <url>'))
  // skeleton、preview 由同一個 stage 決定：不寫 sitemap（空的 urlset 不合 sitemaps.org 的 XSD）
  for (const stage of ['skeleton', 'preview']) assert.equal(sitemapXml(planOf(fixtureConfig(), stage)), null, stage)
  // live 但沒有任何可收錄頁也不寫
  assert.equal(sitemapXml({ ...plan, entries: plan.entries.map((e) => ({ ...e, indexable: false })) }), null)
})

test('headersFile：規則都帶 /<slug>，沒有 Referrer-Policy、X-Robots-Tag、Content-Language', () => {
  const h = headersFile(SLUG)
  assert.ok(!h.includes('/assets/'), '程式檔不給長快取：_headers 不分狀態碼，404 也會被記一年')
  for (const line of h.split('\n').filter((l) => l && !l.startsWith(' '))) assert.ok(line.startsWith(`/${SLUG}/`))
  assert.ok(!/Referrer-Policy|X-Robots-Tag|Content-Language/i.test(h))
})

test('redirectsFile：retired 在前、根語系別名兩條；單語工具沒有 retired 時不寫', () => {
  const cfg = fixtureConfig({ retired: [{ from: '/ja/old/', to: '/ja/' }] })
  const r = redirectsFile(planOf(cfg, 'skeleton'), cfg)
  assert.deepEqual(r.trim().split('\n'), [`/${SLUG}/ja/old/ /${SLUG}/ja/ 301`, `/${SLUG}/zh-tw /${SLUG}/ 301`, `/${SLUG}/zh-tw/* /${SLUG}/:splat 301`])
  const single = fixtureConfig({ locales: ['zh-tw'], previewLocales: [], xDefaultLocale: 'zh-tw' })
  assert.equal(redirectsFile(planOf(single, 'skeleton'), single), null)
})

test('redirectsFile：根語系是 en 時，別名是 /<slug>/en 與 /<slug>/en/*', () => {
  const cfg = rootEnConfig()
  for (const stage of ['skeleton', 'preview']) {
    assert.deepEqual(redirectsFile(planOf(cfg, stage), cfg).trim().split('\n'), [`/${SLUG}/en /${SLUG}/ 301`, `/${SLUG}/en/* /${SLUG}/:splat 301`])
  }
})

test('postbuild：搬 404、複製 dist/404.html、拿掉 module script、preview 不寫 sitemap、寫 _headers 與 preview 標記、刪 .vite', () => {
  const root = mkdtempSync(join(tmpdir(), 'cs-postbuild-'))
  try {
    const cfg = fixtureConfig()
    const plan = planOf(cfg, 'preview')
    const write = (rel, text) => { mkdirSync(dirname(join(root, rel)), { recursive: true }); writeFileSync(join(root, rel), text) }
    for (const nf of plan.notFound) write(`dist/${nf.renderedFile}`, `<html><head><script type="module" src="/x.js"></script></head><body>${nf.locale}</body></html>`)
    write(`dist/${SLUG}/.vite/ssr-manifest.json`, '{}')
    const written = postbuild({ root, cfg, plan })
    for (const nf of plan.notFound) {
      assert.ok(existsSync(join(root, 'dist', nf.file)), nf.file)
      assert.ok(!existsSync(join(root, 'dist', nf.renderedFile)))
      assert.ok(!readFileSync(join(root, 'dist', nf.file), 'utf8').includes('type="module"'))
    }
    assert.ok(!existsSync(join(root, `dist/${SLUG}/404`)))
    assert.ok(!existsSync(join(root, `dist/${SLUG}/ja/404`)))
    assert.equal(readFileSync(join(root, 'dist/404.html'), 'utf8'), readFileSync(join(root, `dist/${SLUG}/404.html`), 'utf8'))
    assert.ok(existsSync(join(root, 'dist/_headers')) && existsSync(join(root, 'dist/_redirects')))
    assert.ok(!existsSync(join(root, `dist/${SLUG}/sitemap.xml`)), 'preview 不寫 sitemap')
    assert.ok(!written.some((f) => f.endsWith('sitemap.xml')))
    assert.ok(existsSync(join(root, `dist/${SLUG}/${PREVIEW_MARKER}`)))
    assert.ok(!existsSync(join(root, `dist/${SLUG}/.vite`)))
    assert.ok(written.includes('404.html'))
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('postbuild：plan 有錯就停', () => {
  assert.throws(() => postbuild({ root: tmpdir(), cfg: fixtureConfig(), plan: { errors: ['x'] } }))
})
