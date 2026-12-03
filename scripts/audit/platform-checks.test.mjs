import { test } from 'node:test'
import assert from 'node:assert/strict'
import { checkHeadersFile, checkNotFound, checkRedirectsFile, checkSitemap } from './platform-checks.mjs'
import { SLUG, fixtureConfig, liveSite, makeSite, mutate, previewSite, rootEnSite, skeletonSite } from './fixture.mjs'

const has = (list, id) => list.some((m) => m.startsWith(`${id}：`))
const preview = previewSite()
const live = liveSite()
const skeleton = skeletonSite()
const single = () => makeSite({ cfg: fixtureConfig({ locales: ['zh-tw'], previewLocales: [], xDefaultLocale: 'zh-tw', reviewers: { 'zh-tw': [{ id: 'casper', native: true }] } }) })

test('J21：基準通過；缺檔、路徑沒有 slug、Referrer-Policy、Content-Language、帶 hreflang 的 Link 都失敗', () => {
  assert.deepEqual(checkHeadersFile(live.ctx), [])
  assert.ok(has(checkHeadersFile({ ...live.ctx, headers: null }), 'J21'))
  for (const extra of ['/*\n  X-Frame-Options: DENY\n', `/${SLUG}/*\n  Referrer-Policy: no-referrer\n`, `/${SLUG}/*\n  Content-Language: ja\n`, `/${SLUG}/*\n  Link: <https://www.casper.tw/${SLUG}/ja/>; rel="alternate"; hreflang="ja"\n`]) {
    assert.ok(has(checkHeadersFile(mutate(live, '_headers', (t) => t + extra)), 'J21'), extra)
  }
  assert.deepEqual(checkHeadersFile(mutate(live, '_headers', (t) => `${t}/${SLUG}/*\n  Referrer-Policy: strict-origin-when-cross-origin\n`)), [])
})

test('J22：多語工具要有根語系別名兩條；retired 排在別名前面；單語工具沒有 retired 時不寫', () => {
  assert.deepEqual(checkRedirectsFile(live.ctx), [])
  assert.ok(has(checkRedirectsFile(mutate(live, '_redirects', (t) => t.split('\n').slice(1).join('\n'))), 'J22'))
  assert.ok(has(checkRedirectsFile({ ...live.ctx, redirects: null }), 'J22'))
  const s = single()
  assert.deepEqual(checkRedirectsFile(s.ctx), [])
  assert.ok(has(checkRedirectsFile({ ...s.ctx, redirects: '/x /y 301\n' }), 'J22'))
  const retired = makeSite({ cfg: fixtureConfig({ retired: [{ from: '/ja/old/', to: '/ja/' }] }) })
  assert.deepEqual(checkRedirectsFile(retired.ctx), [])
  const lines = retired.ctx.redirects.trim().split('\n')
  const reordered = [...lines.slice(1), lines[0]].join('\n')
  assert.ok(checkRedirectsFile({ ...retired.ctx, redirects: reordered }).some((m) => m.includes('前面')))
  assert.ok(has(checkRedirectsFile({ ...live.ctx, redirects: `${live.ctx.redirects}/other /x 301\n` }), 'J22'))
})

test('J23：live 的 sitemap 對得上可收錄頁與 lastmod；skeleton、preview 不寫 sitemap', () => {
  assert.deepEqual(checkSitemap(live.ctx), [])
  assert.match(live.ctx.sitemap, /<lastmod>2026-11-01<\/lastmod>/)
  assert.ok(!live.ctx.sitemap.includes('404'))
  assert.deepEqual(checkSitemap(skeleton.ctx), [])
  assert.deepEqual(checkSitemap(preview.ctx), [])
  assert.equal(skeleton.ctx.sitemap, null)
  assert.equal(preview.ctx.sitemap, null)
  // skeleton 寫了 sitemap（不管是空的 urlset 還是列了 noindex 的頁）、多一份 sitemap 都失敗
  const empty = '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n</urlset>\n'
  assert.ok(has(checkSitemap({ ...skeleton.ctx, sitemap: empty }), 'J23'))
  assert.ok(has(checkSitemap({ ...preview.ctx, sitemap: empty }), 'J23'))
  assert.ok(has(checkSitemap({ ...skeleton.ctx, files: [...skeleton.ctx.files, `${SLUG}/sitemap-2.xml`] }), 'J23'))
  assert.ok(has(checkSitemap({ ...live.ctx, files: [...live.ctx.files, 'sitemap.xml'] }), 'J23'))
  // live：缺檔、空的 urlset、不是 0.9 的 urlset、少一頁、lastmod 不對、xhtml:link、列了 noindex 的頁都失敗
  assert.ok(has(checkSitemap({ ...live.ctx, sitemap: null }), 'J23'))
  assert.ok(checkSitemap({ ...live.ctx, sitemap: empty }).some((m) => m.includes('至少要有一個')))
  assert.ok(has(checkSitemap({ ...live.ctx, sitemap: live.ctx.sitemap.replace(' xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"', '') }), 'J23'))
  assert.ok(has(checkSitemap({ ...live.ctx, sitemap: live.ctx.sitemap.replace(/  <url><loc>[^\n]*\/zh-cn\/about\/[^\n]*\n/, '') }), 'J23'))
  assert.ok(checkSitemap({ ...live.ctx, sitemap: live.ctx.sitemap.replace('2026-11-01', '2026-11-02') }).some((m) => m.includes('lastmod')))
  assert.ok(has(checkSitemap({ ...live.ctx, sitemap: live.ctx.sitemap.replace('</url>', '<xhtml:link rel="alternate" hreflang="ja" href="x"/></url>') }), 'J23'))
  const rel = `${SLUG}/zh-cn/index.html`
  const noindexed = mutate(live, rel, (h) => h.replace('</head>', '<meta name="robots" content="noindex"></head>'))
  assert.ok(checkSitemap(noindexed).some((m) => m.includes('noindex')))
})

test('J24：三個 stage 的基準通過', () => {
  for (const s of [skeleton, preview, live]) assert.deepEqual(checkNotFound(s.ctx), [])
})

test('J24 title 尾巴（tool.config.mjs 的 toolBrand）：有值時跟 plan 的 notFoundTitle() 一樣換成這個語系的工具名；設定有品牌、產物還是全站站名尾巴就失敗', () => {
  const toolBrand = { logo: `/${SLUG}/brand/logo.webp`, favicon: `/${SLUG}/brand/icon-144.png` }
  const branded = makeSite({ cfg: fixtureConfig({ toolBrand }), stage: 'preview' })
  assert.deepEqual(checkNotFound(branded.ctx), [])
  assert.match(branded.dist.get(`${SLUG}/404.html`), /<title>[^<|｜]+｜測試工具<\/title>/)
  assert.ok(checkNotFound({ ...preview.ctx, cfg: { ...preview.ctx.cfg, toolBrand } }).some((m) => m.includes('title')))
  assert.deepEqual(checkNotFound({ ...preview.ctx, cfg: { ...preview.ctx.cfg, toolBrand: null } }), [])
})

test('J24：缺前綴語系的 404、dist/404.html 不同、有 canonical、module script、loader、H1 不對都失敗', () => {
  const dist = new Map(preview.dist)
  dist.delete(`${SLUG}/ja/404.html`)
  assert.ok(checkNotFound(preview.rebuild({ dist })).some((m) => m.includes('ja/404.html')))
  assert.ok(checkNotFound(mutate(preview, '404.html', (h) => `${h} `)).some((m) => m.includes('逐位元組')))
  const nf = `${SLUG}/ko/404.html`
  assert.ok(has(checkNotFound(mutate(preview, nf, (h) => h.replace('</head>', `<link rel="canonical" href="https://www.casper.tw/${SLUG}/ko/"></head>`))), 'J24'))
  assert.ok(checkNotFound(mutate(preview, nf, (h) => h.replace('</head>', `<script type="module" src="/${SLUG}/assets/app.js"></script></head>`))).some((m) => m.includes('module')))
  assert.ok(checkNotFound(mutate(preview, nf, (h) => h.replace(/<h1>[^<]*<\/h1>/, '<h1>404</h1>'))).some((m) => m.includes('H1')))
  assert.ok(checkNotFound(mutate(preview, nf, (h) => h.replace('<meta name="robots" content="noindex">', ''))).some((m) => m.includes('noindex')))
  assert.ok(checkNotFound(mutate(preview, nf, (h) => h.replace(/<title>[^<]*<\/title>/, '<title>404</title>'))).some((m) => m.includes('title')))
})

test('J24：根語系是 en 時，根語系 404 要有繁中提示行，繁中首頁有產生就要連過去；其他 404 不能有', () => {
  const pv = rootEnSite('preview')
  const sk = rootEnSite('skeleton')
  assert.deepEqual(checkNotFound(pv.ctx), [])
  assert.deepEqual(checkNotFound(sk.ctx), [])
  const root = `${SLUG}/404.html`
  const noNote = (h) => h.replace(/<p class="cs-404__zh"[\s\S]*?<\/p>/, '')
  const sync = (site, fn) => {
    const dist = new Map(site.dist)
    dist.set(root, fn(dist.get(root)))
    dist.set('404.html', dist.get(root))
    return site.rebuild({ dist })
  }
  assert.ok(checkNotFound(sync(pv, noNote)).some((m) => m.includes('缺繁中提示行')))
  assert.ok(checkNotFound(sync(pv, (h) => h.replace(/ <a href="[^"]*\/zh-tw\/"[^>]*>[^<]*<\/a>/, ''))).some((m) => m.includes('要連到')))
  // skeleton 的繁中首頁沒產生：提示行在，但不連
  assert.ok(sk.dist.get(root).includes('cs-404__zh'))
  assert.ok(!/cs-404__zh[^]*\/zh-tw\//.test(sk.dist.get(root).split('</main>')[0]))
  const de = `${SLUG}/de/404.html`
  const withNote = mutate(pv, de, (h) => h.replace('</main>', '<p lang="zh-Hant-TW" data-foreign>找不到這一頁</p></main>'))
  assert.ok(checkNotFound(withNote).some((m) => m.includes('不出繁中提示行')))
})
