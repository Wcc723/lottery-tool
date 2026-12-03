import { test } from 'node:test'
import assert from 'node:assert/strict'
import { checkCanonical, checkJsonLd, checkOg, checkRobots, checkTitles, visibleBreadcrumb } from './head-checks.mjs'
import { SLUG, fixtureConfig, liveSite, mutate, previewSite, skeletonSite } from './fixture.mjs'
import { SITE_NAME, SITE_NAME_EN } from '../../src/shared/shell/site.mjs'
import { SHELL_STRINGS } from '../../src/shared/shell/i18n/shell-strings.mjs'

const has = (list, id) => list.some((m) => m.startsWith(`${id}：`))
const preview = previewSite()
const live = liveSite()
const skeleton = skeletonSite()

test('J5：基準通過；缺 canonical、值不對、404 有 canonical 都失敗', () => {
  for (const s of [preview, live, skeleton]) assert.deepEqual(checkCanonical(s.ctx), [])
  assert.ok(has(checkCanonical(mutate(preview, `${SLUG}/ja/index.html`, (h) => h.replace(/<link rel="canonical"[^>]*>/, ''))), 'J5'))
  assert.ok(has(checkCanonical(mutate(preview, `${SLUG}/ja/index.html`, (h) => h.replace(`/${SLUG}/ja/"`, `/${SLUG}/JA/"`))), 'J5'))
  assert.ok(has(checkCanonical(mutate(preview, `${SLUG}/ja/404.html`, (h) => h.replace('</head>', `<link rel="canonical" href="https://www.casper.tw/${SLUG}/ja/"></head>`))), 'J5'))
})

test('J5、J6、J7：head 中段插一個 <img>，後面的 canonical、hreflang 被擠進 body，要判失敗', async () => {
  const { checkHreflangReciprocity } = await import('./hreflang-checks.mjs')
  const rel = `${SLUG}/ja/about/index.html`
  // 插在分頁圖示後面：robots 在它前面還留在 head，canonical、hreflang、og、JSON-LD 都會被放進 body
  const broken = mutate(preview, rel, (h) => h.replace(/(<link rel="icon"[^>]*>)/, '$1\n<img src="https://img.casper.tw/x.gif" alt="">'))
  const p = broken.byRel.get(rel)
  assert.equal(p.doc.head.querySelector('link[rel="canonical"]'), null, '前提：canonical 被擠出 head')
  assert.ok(p.doc.body.querySelector('link[rel="canonical"]'), '前提：canonical 在 body')
  const j5 = checkCanonical(broken)
  assert.ok(j5.some((m) => m.includes(rel) && m.includes('<body>')))
  assert.ok(j5.some((m) => m.includes(rel) && m.includes('剛好一條 canonical')))
  assert.ok(checkHreflangReciprocity(broken).some((m) => m.includes(rel)))
  // robots 被擠進 body：skeleton 要每頁 noindex，head 裡沒有就失敗
  const sk = `${SLUG}/about/index.html`
  const noRobots = mutate(skeleton, sk, (h) => h.replace(/(<title>[^<]*<\/title>)/, '$1\n<img src="https://img.casper.tw/x.gif" alt="">'))
  assert.ok(has(checkRobots(noRobots), 'J6'))
  assert.ok(has(checkCanonical(noRobots), 'J5'))
})

test('J5：<svg> 裡的 <title> 是圖示的替代文字，不算跑進 body 的 title', () => {
  const rel = `${SLUG}/ja/index.html`
  const ok = mutate(preview, rel, (h) => h.replace('<main id="main" tabindex="-1">', '<main id="main" tabindex="-1"><svg><title>icon</title></svg>'))
  assert.deepEqual(checkCanonical(ok), [])
})

test('J6：skeleton 每頁 noindex；live 可收錄頁不能 noindex；_headers 不能有 X-Robots-Tag', () => {
  assert.deepEqual(checkRobots(skeleton.ctx), [])
  assert.deepEqual(checkRobots(live.ctx), [])
  assert.ok(has(checkRobots(mutate(skeleton, `${SLUG}/index.html`, (h) => h.replace('<meta name="robots" content="noindex">', ''))), 'J6'))
  assert.ok(has(checkRobots(mutate(live, `${SLUG}/zh-cn/index.html`, (h) => h.replace('</head>', '<meta name="robots" content="noindex"></head>'))), 'J6'))
  assert.ok(has(checkRobots(mutate(live, `${SLUG}/zh-cn/404.html`, (h) => h.replace('<meta name="robots" content="noindex">', ''))), 'J6'))
  assert.ok(has(checkRobots(mutate(live, '_headers', (t) => `${t}/${SLUG}/*\n  X-Robots-Tag: noindex\n`)), 'J6'))
})

test('J10：基準通過；og:locale、og:site_name、og:locale:alternate 不對都失敗', () => {
  assert.deepEqual(checkOg(preview.ctx), [])
  assert.deepEqual(checkOg(live.ctx), [])
  assert.ok(has(checkOg(mutate(live, `${SLUG}/zh-cn/index.html`, (h) => h.replace('content="zh_CN"', 'content="zh_TW"'))), 'J10'))
  assert.ok(has(checkOg(mutate(live, `${SLUG}/zh-cn/index.html`, (h) => h.replace(`<meta property="og:site_name" content="${SITE_NAME}">`, '<meta property="og:site_name" content="casper.tw">'))), 'J10'))
  assert.ok(has(checkOg(mutate(live, `${SLUG}/zh-cn/index.html`, (h) => h.replace(/<meta property="og:locale:alternate"[^>]*>/, ''))), 'J10'))
})

test('J11：基準通過', () => {
  for (const s of [preview, live, skeleton]) assert.deepEqual(checkJsonLd(s.ctx), [])
})

test('J11：WebApplication 名稱、麵包屑跟畫面不同、BreadcrumbList 帶 inLanguage、FAQPage 都失敗', () => {
  const name = mutate(live, `${SLUG}/zh-cn/index.html`, (h) => h.replace('"name":"测试工具"', '"name":"别的工具"'))
  assert.ok(checkJsonLd(name).some((m) => m.includes('WebApplication')))
  const crumb = mutate(live, `${SLUG}/zh-cn/about/index.html`, (h) => h.replace('<span aria-current="page">关于</span>', '<span aria-current="page">关于本工具</span>'))
  assert.ok(checkJsonLd(crumb).some((m) => m.includes('BreadcrumbList 名稱')))
  const lang = mutate(live, `${SLUG}/about/index.html`, (h) => h.replace('"@type":"BreadcrumbList",', '"@type":"BreadcrumbList","inLanguage":"zh-Hant-TW",'))
  assert.ok(checkJsonLd(lang).some((m) => m.includes('inLanguage')))
  const faq = mutate(live, `${SLUG}/about/index.html`, (h) => h.replace('</head>', '<script type="application/ld+json">{"@type":"FAQPage"}</script></head>'))
  assert.ok(checkJsonLd(faq).some((m) => m.includes('FAQPage')))
  const broken = mutate(live, `${SLUG}/about/index.html`, (h) => h.replace('</head>', '<script type="application/ld+json">{oops</script></head>'))
  assert.ok(checkJsonLd(broken).some((m) => m.includes('解析失敗')))
})

test('J11（站長 2026-11-15）：每個語系的工具首頁都不輸出 BreadcrumbList、畫面不畫麵包屑；子頁要有', () => {
  const extraLd = '<script type="application/ld+json">{"@type":"BreadcrumbList","itemListElement":[]}</script></head>'
  for (const rel of [`${SLUG}/zh-cn/index.html`, `${SLUG}/index.html`]) {
    const extra = mutate(live, rel, (h) => h.replace('</head>', extraLd))
    assert.ok(checkJsonLd(extra).some((m) => m.includes(rel) && m.includes('不輸出 BreadcrumbList')), rel)
  }
  const nav = `<nav aria-label="${SHELL_STRINGS['zh-tw']['breadcrumb.label']}"><ol><li><a href="https://www.casper.tw/">首頁</a></li><li><span aria-current="page">測試工具</span></li></ol></nav>`
  const drawn = mutate(live, `${SLUG}/index.html`, (h) => h.replace('<main id="main" tabindex="-1">', `<main id="main" tabindex="-1">${nav}`))
  assert.ok(checkJsonLd(drawn).some((m) => m.includes('畫面上不畫麵包屑')))
  const missing = mutate(live, `${SLUG}/about/index.html`, (h) => h.replace(/,\{"@context":"https:\/\/schema\.org","@type":"BreadcrumbList"[^\]]*\]\}/, ''))
  assert.ok(checkJsonLd(missing).some((m) => m.includes(`${SLUG}/about/index.html`) && m.includes('剛好一個 BreadcrumbList')))
})

test('visibleBreadcrumb：拿 nav[aria-label] 的 li 文字，aria-hidden 不算', () => {
  const doc = live.ctx.byRel.get(`${SLUG}/about/index.html`).doc
  assert.deepEqual(visibleBreadcrumb(doc, 'zh-tw'), ['測試工具', '關於'])
})

test('J12：基準沒有錯；title 重複、缺 description、站名尾巴不對都失敗；長度只警告', () => {
  for (const s of [preview, live, skeleton]) assert.deepEqual(checkTitles(s.ctx).errors, [])
  const dup = mutate(live, `${SLUG}/zh-cn/about/index.html`, (h) => h.replace(`<title>关于测试工具｜${SITE_NAME}</title>`, `<title>测试工具：粘贴文字算字数｜${SITE_NAME}</title>`))
  assert.ok(checkTitles(dup).errors.some((m) => m.includes('重複')))
  const nodesc = mutate(live, `${SLUG}/zh-cn/index.html`, (h) => h.replace(/<meta name="description"[^>]*>/, ''))
  assert.ok(has(checkTitles(nodesc).errors, 'J12'))
  const tail = mutate(live, `${SLUG}/zh-cn/index.html`, (h) => h.replace(`｜${SITE_NAME}</title>`, '</title>'))
  assert.ok(checkTitles(tail).errors.some((m) => m.includes('結尾')))
  const long = mutate(live, `${SLUG}/zh-cn/index.html`, (h) => h.replace('<title>', `<title>${'很长'.repeat(40)}`))
  assert.ok(checkTitles(long).warnings.some((m) => m.includes('長度')))
})

test('J12：siteNameInTitle: false 的頁每個語系都不接站名；接了就失敗，沒設的頁照舊要接', () => {
  const pages = fixtureConfig().pages.map((pg) => (pg.id === 'about' ? pg : { ...pg, siteNameInTitle: false, brandInTitle: false }))
  const site = previewSite({ cfg: fixtureConfig({ pages }) })
  assert.deepEqual(checkTitles(site.ctx).errors, [])
  const zhHome = site.dist.get(`${SLUG}/index.html`)
  assert.ok(!zhHome.includes(`｜${SITE_NAME}</title>`), '前提：繁中首頁的 title 沒有站名')
  const tailed = mutate(site, `${SLUG}/index.html`, (h) => h.replace('</title>', `｜${SITE_NAME}</title>`))
  assert.ok(checkTitles(tailed).errors.some((m) => m.includes(`${SLUG}/index.html`) && m.includes('siteNameInTitle')))
  const enTailed = mutate(site, `${SLUG}/en/index.html`, (h) => h.replace('</title>', ` | ${SITE_NAME_EN}</title>`))
  assert.ok(checkTitles(enTailed).errors.some((m) => m.includes(`${SLUG}/en/index.html`) && m.includes('siteNameInTitle')))
  const untailed = mutate(site, `${SLUG}/about/index.html`, (h) => h.replace(`｜${SITE_NAME}</title>`, '</title>'))
  assert.ok(checkTitles(untailed).errors.some((m) => m.includes(`${SLUG}/about/index.html`) && m.includes('結尾')))
})

test('J11（站長 2026-11-15）：siteHomes 有這個語系時麵包屑也從這支工具開始；字標的連結照舊看 siteHomes', async () => {
  const { fixtureToolsIndex } = await import('./fixture.mjs')
  const { TOOLS_INDEX_FILE } = await import('../i18n/plan.mjs')
  const W = 'https://www.casper.tw'
  const site = previewSite({ toolsIndex: fixtureToolsIndex({ siteHomes: ['en', 'ja'] }) })
  assert.deepEqual(checkJsonLd(site.ctx), [])
  const jaHome = site.ctx.byRel.get(`${SLUG}/ja/index.html`).doc
  assert.equal(visibleBreadcrumb(jaHome, 'ja'), null, 'ja 的全站首頁已上線，工具首頁還是沒有麵包屑')
  assert.equal(jaHome.querySelector('.cs-hdr__brand').getAttribute('href'), `${W}/ja/`, '字標連 /ja/')
  const koHome = site.ctx.byRel.get(`${SLUG}/ko/index.html`).doc
  assert.equal(visibleBreadcrumb(koHome, 'ko'), null)
  assert.equal(koHome.querySelector('.cs-hdr__brand').getAttribute('href'), `${W}/${SLUG}/ko/`, '字標照舊連工具首頁')
  const jaAbout = site.ctx.byRel.get(`${SLUG}/ja/about/index.html`).doc
  assert.deepEqual(visibleBreadcrumb(jaAbout, 'ja'), ['テストツール', 'このツールについて'])
  // 子頁第 1 層連到全站首頁 /ja/ 是錯的，要連同語系的工具首頁
  const wrong = mutate(site, `${SLUG}/ja/about/index.html`, (h) => h.replace(`"item":"${W}/${SLUG}/ja/"`, `"item":"${W}/ja/"`))
  assert.ok(checkJsonLd(wrong).some((m) => m.includes(`第 1 層要連到 ${W}/${SLUG}/ja/`)))
  // 同一份 dist 換成沒有 siteHomes 的 tools.json：麵包屑不看 siteHomes，照樣通過
  const plain = site.rebuild({ messages: (() => { const m = new Map(site.messages); m.set(TOOLS_INDEX_FILE, fixtureToolsIndex()); return m })() })
  assert.deepEqual(checkJsonLd(plain), [])
})
