import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import config from '../../src/tool.config.mjs'
import { SHELL_STRINGS } from '../../src/shared/shell/i18n/shell-strings.mjs'
import {
  OG_IMAGE, REVIEWERS_FILE, TOOLS_INDEX_FILE, buildPlan, cardFieldProblems, clientEntry, makeReadJson, messagesFile, notFoundTitle, ogImageFor, pagePayload, pageTitle, resolveStage,
  routePathOf, showReviewedNote, summaryProblems, titleHasSiteName, toolsIndexOf, toolsWithSelf, validateConfig,
} from './plan.mjs'
import {
  OTHER_TOOL, SLUG, TODAY, UNKNOWN_LOCALE, fixtureConfig, fixtureMessages, fixtureToolsIndex, liveSite, rootEnConfig, stampAll,
} from '../audit/fixture.mjs'
import { LOCALE } from '../../src/shared/shell/i18n/locales.mjs'
import { SITE_NAME } from '../../src/shared/shell/site.mjs'

const readFrom = (m) => (rel) => m.get(rel) ?? null
const plan = (over = {}, opts = {}) => buildPlan(fixtureConfig(over), { env: {}, readJson: readFrom(opts.messages ?? fixtureMessages()), today: TODAY, ...opts })

test('resolveStage：CS_STAGE 只接受 preview；skeleton、live 只看 tool.config.mjs', () => {
  assert.equal(resolveStage({ stage: 'skeleton' }, {}), 'skeleton')
  assert.equal(resolveStage({ stage: 'live' }, {}), 'live')
  assert.equal(resolveStage({ stage: 'live' }, { CS_STAGE: 'preview' }), 'preview')
  assert.throws(() => resolveStage({ stage: 'skeleton' }, { CS_STAGE: 'live' }))
  assert.throws(() => resolveStage({ stage: 'draft' }, {}))
})

test('validateConfig：範本設定與 fixture 都合格', () => {
  assert.deepEqual(validateConfig(config), [])
  assert.deepEqual(validateConfig(fixtureConfig()), [])
})

test('validateConfig：slug、語系、保留字、像語系代碼的路徑、x-default、首頁 schema 都會擋', () => {
  const bad = (over, pages) => {
    const c = fixtureConfig(over)
    if (pages) c.pages = pages(c.pages)
    return validateConfig(c)
  }
  assert.ok(bad({ slug: 'Bad_Slug' }).length)
  assert.ok(bad({ locales: ['zh-tw', UNKNOWN_LOCALE] }).length)
  assert.ok(bad({ xDefaultLocale: 'ja' }).length)
  assert.ok(bad({ rootLocale: 'ja' }).length)
  assert.ok(bad({}, (p) => [...p, { ...p[1], id: 'x', path: 'assets/' }]).length)
  assert.ok(bad({}, (p) => [...p, { ...p[1], id: 'y', path: 'ja/' }]).length)
  assert.ok(bad({}, (p) => [{ ...p[0], schema: 'WebPage' }, ...p.slice(1)]).length)
  assert.ok(bad({}, (p) => [...p, { ...p[1], id: 'about2' }]).length)
})

test('routePathOf：根語系不加前綴、不帶尾斜線', () => {
  const c = fixtureConfig()
  assert.equal(routePathOf(c, 'zh-tw', ''), '/')
  assert.equal(routePathOf(c, 'zh-tw', 'about/'), '/about')
  assert.equal(routePathOf(c, 'ja', ''), '/ja')
  assert.equal(routePathOf(c, 'ja', 'about/'), '/ja/about')
})

test('skeleton、全部未審：只產生根語系的草稿，en 不產生、只警告；每頁 noindex、不載廣告', () => {
  const p = plan()
  assert.deepEqual(p.errors, [])
  assert.deepEqual([...new Set(p.entries.map((e) => e.locale))], ['zh-tw'])
  assert.ok(p.warnings.some((w) => w.includes('en') && w.includes('還沒審過')))
  assert.ok(p.entries.every((e) => e.robots === 'noindex' && !e.indexable && !e.loadAds))
  assert.deepEqual(p.notFound.map((e) => e.file), [`${SLUG}/404.html`])
  assert.deepEqual(p.routePaths, ['/', '/about', '/guide', '/404'])
  // 只列得出根語系一個：不給切換目標，語言選單不出（F 節、J18）
  assert.ok(p.entries.every((e) => e.switchTargets.length === 0))
  assert.ok(p.notFound.every((e) => e.switchTargets.length === 0))
})

test('preview：訊息檔存在就產生（七語），不載廣告、全部 noindex；CI 裡要擋', () => {
  const p = plan({}, { stage: 'preview' })
  assert.deepEqual(p.errors, [])
  assert.equal(p.entries.filter((e) => e.page === 'home').length, 7)
  assert.deepEqual(p.entries.filter((e) => e.page === 'guide').map((e) => e.locale), ['zh-tw', 'ja'])
  assert.ok(p.entries.every((e) => !e.loadAds && e.robots === 'noindex'))
  assert.ok(p.entries.find((e) => e.locale === 'de').preview)
  assert.ok(!p.entries.find((e) => e.locale === 'en').preview)
  assert.ok(plan({}, { stage: 'preview', env: { CI: 'true' } }).errors.some((m) => m.includes('CI')))
  assert.ok(plan({}, { stage: 'preview', env: { WORKERS_CI: '1' } }).errors.length)
})

test('live、全部未審：擋下並列出原因（外殼字串、首頁、英文站名）', () => {
  // siteNameEn 明給 P3 之前的空字串，P3 改了 site.mjs 這個測試也不會跟著變
  const p = plan({ stage: 'live', locales: ['zh-tw', 'en'] }, { siteNameEn: '' })
  assert.ok(p.errors.length)
  assert.ok(p.errors.some((m) => m.includes('外殼字串還沒審過')))
  assert.ok(p.errors.some((m) => m.includes('根語系 zh-tw 的首頁沒有產生')))
  assert.ok(p.errors.some((m) => m.includes('SITE_NAME_EN')))
})

test('live、P3 之後（SITE_NAME_EN 有值）：不再報站名，其他原因照擋', () => {
  const p = plan({ stage: 'live', locales: ['zh-tw', 'en'] }, { siteNameEn: "Casper's Sidekick" })
  assert.ok(!p.errors.some((m) => m.includes('SITE_NAME_EN')))
  assert.ok(p.errors.some((m) => m.includes('外殼字串還沒審過')))
  assert.ok(p.errors.some((m) => m.includes('根語系 zh-tw 的首頁沒有產生')))
})

test('單語工具卻填了 previewLocales：非 preview 建置要警告（isSingleLocale 照 B.1 把 previewLocales 算進去）', () => {
  const w = (stage) => plan({ locales: ['zh-tw'], previewLocales: ['ja'], xDefaultLocale: 'zh-tw' }, { stage }).warnings
  assert.ok(w('skeleton').some((m) => m.includes('previewLocales')))
  assert.ok(!w('preview').some((m) => m.includes('previewLocales')))
  assert.ok(!plan({ locales: ['zh-tw'], previewLocales: [], xDefaultLocale: 'zh-tw' }).warnings.some((m) => m.includes('previewLocales')))
})

test('範本的真實設定與訊息檔（審稿章一律未蓋）：skeleton 只有根語系、preview 全開、live 被擋', (t) => {
  const readJson = makeReadJson()
  const skeleton = buildPlan(config, { env: {}, stage: 'skeleton', readJson })
  assert.deepEqual(skeleton.errors, [])
  assert.ok(skeleton.entries.every((e) => e.locale === config.rootLocale || ['ok', 'outdated'].includes(e.state)))
  const preview = buildPlan(config, { env: {}, stage: 'preview', readJson })
  assert.deepEqual(preview.errors, [])
  const expected = preview.states.filter((r) => r.exists).length
  assert.equal(preview.entries.length, expected)
  const live = buildPlan(config, { env: {}, stage: 'live', readJson })
  const anyUnreviewed = live.states.some((r) => r.state === 'unreviewed') || Object.values(live.shellStates).some((s) => s.state === 'unreviewed')
  if (!anyUnreviewed) return t.skip('訊息檔都審過了')
  // 單語工具不跑頁面的審稿閘門（README「單語工具」），只擋外殼字串；外殼審過時 live 本來就不會被擋
  if (config.locales.length === 1 && !(config.previewLocales ?? []).length && !live.errors.length) return t.skip('單語工具：頁面不跑審稿閘門')
  // 從沒審過的頁 × 語系在 live 不產生（只有警告）；曾經審過、現在未審的才是錯誤
  const skipped = live.warnings.some((m) => m.includes('還沒審過，這次不產生'))
  assert.ok(live.errors.length || skipped, 'live 要被擋下')
})

test('entry：網址、檔案、hreflang、x-default、og 與麵包屑（preview）', () => {
  const p = plan({}, { stage: 'preview' })
  const ja = p.entries.find((e) => e.page === 'about' && e.locale === 'ja')
  assert.equal(ja.url, `https://www.casper.tw/${SLUG}/ja/about/`)
  assert.equal(ja.file, `${SLUG}/ja/about/index.html`)
  assert.equal(ja.routePath, '/ja/about')
  assert.equal(ja.htmlLang, 'ja')
  assert.equal(ja.alternates.length, 7)
  assert.equal(ja.xDefault, `https://www.casper.tw/${SLUG}/en/about/`)
  assert.equal(ja.ogAlternates.length, 6)
  assert.deepEqual(ja.breadcrumb.map((c) => c.name), ['テストツール', 'このツールについて'])
  assert.equal(ja.fontPreload, null)
  const de = p.entries.find((e) => e.page === 'home' && e.locale === 'de')
  assert.equal(de.fontPreload, `/${SLUG}/fonts/nunito-latin-v1.woff2`)
  assert.deepEqual(de.breadcrumb, [])
  // 繁中也從這支工具開始（站長 2026-11-15）：工具首頁沒有麵包屑，子頁第一層連繁中的工具首頁
  const zh = p.entries.find((e) => e.page === 'home' && e.locale === 'zh-tw')
  assert.deepEqual(zh.breadcrumb, [])
  const zhAbout = p.entries.find((e) => e.page === 'about' && e.locale === 'zh-tw')
  assert.deepEqual(zhAbout.breadcrumb, [{ name: '測試工具', href: `https://www.casper.tw/${SLUG}/` }, { name: '關於', href: null }])
  assert.equal(zh.url, `https://www.casper.tw/${SLUG}/`)
  // guide 只有 zh-tw、ja：x-default 退回 rootLocale
  const guide = p.entries.find((e) => e.page === 'guide' && e.locale === 'ja')
  assert.equal(guide.xDefault, `https://www.casper.tw/${SLUG}/guide/`)
  const ko = guide.switchTargets.find((t) => t.code === 'ko')
  assert.equal(ko.exact, false)
  assert.equal(ko.href, `https://www.casper.tw/${SLUG}/ko/`)
  assert.equal(ko.homeOnly, SHELL_STRINGS.ko['lang.homeOnly'])
})

test('title：brand zh 一律加站名尾巴，其他語系看 brandInTitle', () => {
  const p = plan({}, { stage: 'preview' })
  const t = (page, code) => p.entries.find((e) => e.page === page && e.locale === code).title
  assert.match(t('guide', 'zh-tw'), new RegExp(`｜${SITE_NAME}$`))
  assert.equal(t('guide', 'ja'), '日本語の文字数の数え方')
  assert.match(t('home', 'en'), / \| /)
})

test('title：siteNameInTitle: false 的頁每個語系都不接站名，title 就是 meta.title；其他頁照舊', () => {
  const m = fixtureMessages()
  const pages = fixtureConfig().pages.map((pg) => (pg.id === 'about' ? pg : { ...pg, siteNameInTitle: false, brandInTitle: false }))
  const p = plan({ pages }, { stage: 'preview', messages: m })
  assert.deepEqual(p.errors, [])
  const e = (page, code) => p.entries.find((x) => x.page === page && x.locale === code)
  for (const [page, code] of [['home', 'zh-tw'], ['home', 'zh-cn'], ['home', 'en'], ['home', 'ja'], ['guide', 'zh-tw'], ['guide', 'ja']]) {
    assert.equal(e(page, code).title, m.get(messagesFile(page, code)).meta.title, `${page} × ${code}`)
  }
  // 沒設的頁：brand zh 照樣接「｜卡斯伯工具」，en 看 brandInTitle（about 是 true）
  assert.match(e('about', 'zh-tw').title, new RegExp(`｜${SITE_NAME}$`))
  assert.match(e('about', 'en').title, / \| /)
  assert.equal(titleHasSiteName({ siteNameInTitle: false, brandInTitle: false }, 'zh-tw'), false)
  assert.equal(titleHasSiteName({ brandInTitle: false }, 'zh-tw'), true)
  assert.equal(titleHasSiteName({ siteNameInTitle: true, brandInTitle: false }, 'en'), false)
  assert.equal(titleHasSiteName(null, 'zh-tw'), true)
  assert.equal(pageTitle('抽獎', 'zh-tw', { siteNameInTitle: false }), '抽獎')
})

test('toolBrand（brand.mjs 的 TOOL_BRAND）：null 時跟全站一樣；有值時分頁圖示換掉、404 的 title 尾巴換成這個語系的工具名，各頁 title 不變', () => {
  const brand = { logo: `/${SLUG}/brand/logo.webp`, favicon: `/${SLUG}/brand/icon-144.png`, appleTouchIcon: `/${SLUG}/brand/icon-180.png` }
  const base = plan({}, { stage: 'preview' })
  const off = plan({ toolBrand: null }, { stage: 'preview' })
  assert.deepEqual(off.entries.map((e) => e.title), base.entries.map((e) => e.title))
  assert.deepEqual(off.notFound.map((e) => e.title), base.notFound.map((e) => e.title))
  assert.ok([...base.entries, ...base.notFound].every((e) => e.favicon === null && e.appleTouchIcon === null))
  assert.equal(notFoundTitle('這頁找不到', 'zh-tw', '測試工具', null), `這頁找不到｜${SITE_NAME}`)
  assert.equal(notFoundTitle('這頁找不到', 'zh-tw', '測試工具'), `這頁找不到｜${SITE_NAME}`)
  // 有值：brand zh 加工具名，其他語系照範本不加；沒有工具名時退回全站
  assert.equal(notFoundTitle('這頁找不到', 'zh-tw', '測試工具', brand), '這頁找不到｜測試工具')
  assert.equal(notFoundTitle('页面不存在', 'zh-cn', '测试工具', brand), '页面不存在｜测试工具')
  assert.equal(notFoundTitle('Page not found', 'en', 'Test tool', brand), 'Page not found')
  assert.equal(notFoundTitle('這頁找不到', 'zh-tw', '', brand), `這頁找不到｜${SITE_NAME}`)
  const on = plan({ toolBrand: brand }, { stage: 'preview' })
  assert.deepEqual(on.entries.map((e) => e.title), base.entries.map((e) => e.title), '各頁 title 不變')
  const nf = (p, code) => p.notFound.find((e) => e.locale === code)
  assert.equal(nf(on, 'zh-tw').title, `${SHELL_STRINGS['zh-tw']['notFound.title']}｜測試工具`)
  assert.equal(nf(on, 'en').title, nf(base, 'en').title)
  assert.ok([...on.entries, ...on.notFound].every((e) => e.favicon === brand.favicon && e.appleTouchIcon === brand.appleTouchIcon))
  assert.ok(on.entries.every((e) => e.siteName === base.entries.find((b) => b.page === e.page && b.locale === e.locale).siteName), 'og:site_name 照舊')
  assert.deepEqual(validateConfig(fixtureConfig({ toolBrand: brand })), [])
})

test('ads: false 的頁每個語系都不載廣告，還是可收錄；其他頁照舊；不是布林要報錯', () => {
  const pages = fixtureConfig().pages.map((pg) => (pg.id === 'home' ? { ...pg, ads: false } : pg))
  const { plan: p } = liveSite({ cfg: { pages } })
  assert.deepEqual(p.errors, [])
  const home = p.entries.filter((e) => e.page === 'home')
  assert.ok(home.length > 1 && home.every((e) => !e.loadAds))
  assert.ok(home.some((e) => e.indexable))
  assert.ok(p.entries.some((e) => e.page !== 'home' && e.loadAds))
  assert.ok(validateConfig(fixtureConfig({ pages: pages.map((pg) => ({ ...pg, ads: 'no' })) })).some((x) => x.includes('ads 要是 true 或 false')))
})

test('validateConfig：siteNameInTitle 要是布林；false 時 brandInTitle 不能是 true', () => {
  const withHome = (over) => fixtureConfig({ pages: fixtureConfig().pages.map((pg) => (pg.id === 'home' ? { ...pg, ...over } : pg)) })
  assert.deepEqual(validateConfig(withHome({ siteNameInTitle: false, brandInTitle: false })), [])
  assert.deepEqual(validateConfig(withHome({ siteNameInTitle: true })), [])
  assert.ok(validateConfig(withHome({ siteNameInTitle: 'no' })).some((x) => x.includes('siteNameInTitle 要是 true 或 false')))
  assert.ok(validateConfig(withHome({ siteNameInTitle: false, brandInTitle: true })).some((x) => x.includes('brandInTitle 要是 false')))
})

test('messagesFrom：這頁的訊息帶上另一頁同語系的命名空間，那些 key 的審稿狀態也算進這頁；同名、缺 key、設定錯都擋', () => {
  const withGuide = (mf) => fixtureConfig().pages.map((pg) => (pg.id === 'guide' ? { ...pg, messagesFrom: mf } : pg))
  const pages = withGuide({ page: 'home', keys: ['draw'] })
  const withDraw = (mm) => {
    const out = new Map(mm)
    for (const code of ['zh-tw', 'ja']) {
      const f = messagesFile('home', code)
      out.set(f, { ...out.get(f), draw: { start: `start-${code}` } })
    }
    return out
  }
  const m = withDraw(fixtureMessages())
  const p = plan({ pages }, { stage: 'preview', messages: m })
  assert.deepEqual(p.errors, [])
  const ja = p.entries.find((x) => x.page === 'guide' && x.locale === 'ja')
  assert.equal(ja.messages.draw.start, 'start-ja')
  assert.equal(ja.messages.h1, m.get(messagesFile('guide', 'ja')).h1, '自己的字照舊')
  assert.ok(!('draw' in p.entries.find((x) => x.page === 'about' && x.locale === 'ja').messages), '沒設的頁不帶')
  assert.ok(!('$meta' in ja.messages))

  // 審稿狀態：帶來的 key 沒蓋章，這頁就不算審過（自己的字都蓋了）
  const cfg = fixtureConfig({ pages })
  const rowOf = (mm) => buildPlan(cfg, { env: {}, stage: 'skeleton', readJson: readFrom(mm), today: TODAY })
    .states.find((r) => r.page === 'guide' && r.locale === 'zh-tw')
  assert.equal(rowOf(stampAll(withDraw(fixtureMessages()), cfg, ['zh-tw'])).state, 'ok')
  assert.equal(rowOf(withDraw(stampAll(fixtureMessages(), cfg, ['zh-tw']))).state, 'unreviewed')

  // 同名的最上層 key、來源檔沒有那個命名空間
  const g = messagesFile('guide', 'zh-tw')
  const dup = new Map(m)
  dup.set(g, { ...m.get(g), draw: { start: 'x' } })
  assert.ok(plan({ pages }, { stage: 'preview', messages: dup }).errors.some((x) => x.includes('draw 同時在')))
  assert.ok(plan({ pages }, { stage: 'preview', messages: fixtureMessages() }).errors.some((x) => x.includes('沒有 draw')))

  // validateConfig
  const v = (mf) => validateConfig(fixtureConfig({ pages: withGuide(mf) }))
  assert.deepEqual(v({ page: 'home', keys: ['draw', 'results'] }), [])
  for (const [mf, msg] of [
    [{ page: 'nope', keys: ['draw'] }, 'pages 裡另一頁'],
    [{ page: 'guide', keys: ['draw'] }, '不能是自己'],
    [{ page: 'home', keys: [] }, '至少要有一個'],
    [{ page: 'home', keys: ['draw.start'] }, '最上層 key'],
    [{ page: 'home', keys: ['meta'] }, '不能有 meta'],
    [{ page: 'home', keys: ['draw', 'draw'] }, '重複'],
    [{ page: 'home', keys: ['draw'], extra: 1 }, '不認得的欄位'],
    ['home', '{ page, keys }'],
  ]) assert.ok(v(mf).some((x) => x.includes(msg)), JSON.stringify(mf))
  // 來源頁的語系要涵蓋這一頁：about（每個語系）不能帶 guide（只有 zh-tw、ja）的字
  const aboutFromGuide = fixtureConfig({ pages: fixtureConfig().pages.map((pg) => (pg.id === 'about' ? { ...pg, messagesFrom: { page: 'guide', keys: ['draw'] } } : pg)) })
  assert.ok(validateConfig(aboutFromGuide).some((x) => x.includes('locales 要涵蓋')))
})

test('live：審過的頁可收錄、載廣告、有 sitemap 日期；審稿聲明只給母語審稿人審過的非正本', () => {
  const { plan: p } = liveSite()
  assert.deepEqual(p.errors, [])
  const cn = p.entries.find((e) => e.page === 'home' && e.locale === 'zh-cn')
  assert.ok(cn.indexable && cn.robots === null && cn.loadAds)
  assert.equal(cn.lastmod, '2026-11-01')
  assert.ok(cn.showReviewedNote)
  assert.ok(!p.entries.find((e) => e.locale === 'zh-tw').showReviewedNote)
  assert.ok(p.notFound.every((e) => !e.loadAds && e.robots === 'noindex'))
})

test('曾經審過（firstReviewedAt）的頁現在有未審字串：建置失敗', () => {
  const { messages, cfg } = liveSite()
  const m = new Map(messages)
  const rel = messagesFile('about', 'zh-cn')
  m.set(rel, { ...m.get(rel), h1: '改过的标题' })
  const p = buildPlan(cfg, { env: {}, readJson: readFrom(m), today: TODAY, legal: liveSite().legal })
  assert.ok(p.errors.some((e) => e.includes('firstReviewedAt')))
})

test('可收錄頁的 title、description 跨語系重複：建置失敗', () => {
  const m = fixtureMessages()
  const rel = messagesFile('home', 'ja')
  m.set(rel, { ...m.get(rel), meta: { ...m.get(rel).meta, description: m.get(messagesFile('home', 'zh-tw')).meta.description } })
  assert.ok(plan({}, { stage: 'preview', messages: m }).errors.some((e) => e.includes('description 重複')))
})

test('缺 meta.title 或 h1：建置失敗', () => {
  const m = fixtureMessages()
  const rel = messagesFile('about', 'zh-tw')
  const { h1, ...rest } = m.get(rel)
  m.set(rel, rest)
  assert.ok(plan({}, { messages: m }).errors.some((e) => e.includes('缺 h1')))
})

test('showReviewedNote：正本不顯示；沒有紀錄不顯示；有一筆非母語就不顯示', () => {
  const c = fixtureConfig({ reviewers: { 'zh-tw': [{ id: 'casper', native: true }], ja: [{ id: 'a', native: true }, { id: 'b', native: false }] } })
  const f = (bys) => ({ $meta: { review: Object.fromEntries(bys.map((by, i) => [`k${i}`, { by }])) } })
  assert.equal(showReviewedNote(c, 'zh-tw', [f(['casper'])]), false)
  assert.equal(showReviewedNote(c, 'ja', [f([])]), false)
  assert.equal(showReviewedNote(c, 'ja', [f(['a']), f(['a'])]), true)
  assert.equal(showReviewedNote(c, 'ja', [f(['a']), f(['b'])]), false)
})

test('client 拿到的資料不含 $meta、title、hreflang（B.5）', () => {
  const p = plan({}, { stage: 'preview' })
  const payload = pagePayload(p.entries[0])
  const text = JSON.stringify(payload)
  assert.ok(!text.includes('$meta'))
  assert.deepEqual(Object.keys(clientEntry(p.entries[0])).sort(), ['blogNote', 'breadcrumb', 'bylineDate', 'currentUrl', 'homeUrl', 'kind', 'locale', 'nav', 'page', 'preview', 'showReviewedNote', 'siteHome', 'siteHomes', 'siteTools', 'switchTargets'])
  assert.equal(clientEntry(p.entries[0]).blogNote, null)
  assert.ok(!('alternates' in payload.entry))
})

test('根語系是 en（音效庫的形狀）：網址、x-default、麵包屑、根語系 404 的繁中提示', () => {
  const p = buildPlan(rootEnConfig(), { env: {}, stage: 'preview', readJson: readFrom(fixtureMessages()), today: TODAY })
  assert.deepEqual(p.errors, [])
  assert.deepEqual(p.prefixedLocales, ['zh-tw', 'de'])
  const home = (code) => p.entries.find((e) => e.page === 'home' && e.locale === code)
  assert.equal(home('en').url, `https://www.casper.tw/${SLUG}/`)
  assert.equal(home('en').file, `${SLUG}/index.html`)
  assert.equal(home('zh-tw').url, `https://www.casper.tw/${SLUG}/zh-tw/`)
  assert.equal(home('de').xDefault, `https://www.casper.tw/${SLUG}/`)
  // 麵包屑（站長 2026-11-15）：每個語系的工具首頁都沒有，子頁第一層是同語系的工具首頁，zh-tw 也一樣
  assert.deepEqual(home('zh-tw').breadcrumb, [])
  assert.deepEqual(home('en').breadcrumb, [])
  const about = p.entries.find((e) => e.page === 'about' && e.locale === 'en')
  assert.equal(about.breadcrumb[0].href, `https://www.casper.tw/${SLUG}/`)
  const zhAbout = p.entries.find((e) => e.page === 'about' && e.locale === 'zh-tw')
  assert.equal(zhAbout.breadcrumb[0].href, `https://www.casper.tw/${SLUG}/zh-tw/`)
  // 每頁的 x-default 都指到這頁實際存在的語系
  for (const e of p.entries) assert.ok(e.alternates.some((a) => a.href === e.xDefault), `${e.page} ${e.locale}`)
  // 根語系 404 多一行繁中，有繁中首頁就連過去；前綴語系的 404 沒有
  const root404 = p.notFound.find((e) => e.locale === 'en')
  assert.equal(root404.file, `${SLUG}/404.html`)
  assert.equal(root404.blogNote.lang, LOCALE['zh-tw'].htmlLang)
  assert.equal(root404.blogNote.title, SHELL_STRINGS['zh-tw']['notFound.title'])
  assert.equal(root404.blogNote.link.href, `https://www.casper.tw/${SLUG}/zh-tw/`)
  assert.ok(root404.blogNote.link.label.startsWith(LOCALE['zh-tw'].autonym))
  assert.ok(p.notFound.filter((e) => e.locale !== 'en').every((e) => e.blogNote === null))
  // skeleton：只有根語系 en 的草稿，繁中提示還在，但繁中首頁沒產生就不連
  const sk = buildPlan(rootEnConfig(), { env: {}, stage: 'skeleton', readJson: readFrom(fixtureMessages()), today: TODAY })
  assert.deepEqual(sk.errors, [])
  assert.deepEqual([...new Set(sk.entries.map((e) => e.locale))], ['en'])
  assert.equal(sk.notFound[0].blogNote.link, null)
})

// ── 主站首頁規格 F.2、G.6：card、根語系、reviewers.json、summary、頁尾工具組、全站首頁連結 ──

test('validateConfig：card 的 ghost 或 mark、keywords、listed；根語系與 x-default 只能是 zh-tw 或 en', () => {
  assert.deepEqual(cardFieldProblems({ ghost: 'spot2', keywords: ['字數', '字元數'], listed: true }), [])
  assert.deepEqual(cardFieldProblems({ ghost: 'spot4', keywords: [] }), [], 'listed 預設 true、keywords 可以是空的')
  assert.deepEqual(cardFieldProblems({ mark: 'brand/card-340.webp', keywords: [] }), [], '用這支工具自己的站徽')
  assert.deepEqual(cardFieldProblems({ mark: 'card.webp', keywords: [] }), [])
  // 介紹區塊的圖（F.2）
  const img = { src: 'https://img.casper.tw/x/feature-a.webp', width: 960, height: 600 }
  assert.deepEqual(cardFieldProblems({ ghost: 'spot1', images: [img], keywords: [] }), [])
  assert.deepEqual(cardFieldProblems({ ghost: 'spot1', images: [img, { ...img, src: 'https://www.casper.tw/x/brand/a.webp', width: 240, height: 240 }], keywords: [] }), [])
  for (const [images, re] of [
    [[], /1 到 5 張/], [[img, img], /重複的 src/], [[{ ...img, src: 'https://example.com/x/a.webp' }], /\.src 要是/],
    [[{ ...img, src: 'https://img.casper.tw/x/a.png' }], /\.src 要是/], [[{ ...img, width: 0 }], /width 要是 1 到 2000/], [[{ ...img, alt: '' }], /多了 alt/],
  ]) assert.match(cardFieldProblems({ ghost: 'spot1', images, keywords: [] }).join(), re, JSON.stringify(images))
  assert.match(cardFieldProblems({ ghost: 'spot1', mark: 'brand/card-340.webp', keywords: [] }).join(), /只能有一個/)
  assert.match(cardFieldProblems({ keywords: [] }).join(), /要有 ghost.*或 mark/)
  for (const mark of ['/brand/card.webp', 'brand/card.png', '../card.webp', 'brand/../card.webp', 'Brand/card.webp', 'brand/card.webp?v=1', 'https://www.casper.tw/x/card.webp', 42]) {
    assert.match(cardFieldProblems({ mark, keywords: [] }).join(), /card\.mark 要是相對於 public\/ 的 \.webp 路徑/, String(mark))
  }
  // 站徽的第一段不能跟子頁撞到
  const clash = fixtureConfig()
  clash.card = { mark: `${clash.pages.find((p) => p.path)?.path.split('/')[0]}/card.webp`, keywords: [] }
  assert.ok(validateConfig(clash).some((m) => m.includes('跟子頁的網址撞到')), JSON.stringify(clash.card))
  assert.deepEqual(validateConfig(fixtureConfig({ card: { mark: 'brand/card-340.webp', keywords: [] } })), [])
  assert.deepEqual(validateConfig(fixtureConfig({ card: { mark: 'card-340.webp', keywords: [] } })), [], '直接放在 public/ 底下也可以')
  // 語系資料夾（根語系別名、沒發布的語系會被 J3 擋，根語系還有 301）、長得像語系的段、保留字都不行
  for (const m of ['zh-tw/card.webp', 'en/card.webp', 'ja/card.webp', 'fr/card.webp']) {
    assert.ok(validateConfig(fixtureConfig({ card: { mark: m, keywords: [] } })).some((x) => x.includes('是語系代碼或長得像語系代碼')), m)
  }
  for (const m of ['assets/card.webp', 'fonts/card.webp', 'og/card.webp', '404.html/card.webp', 'sitemap.xml/card.webp']) {
    assert.ok(validateConfig(fixtureConfig({ card: { mark: m, keywords: [] } })).some((x) => x.includes('是保留字')), m)
  }
  assert.ok(validateConfig(fixtureConfig({ card: undefined })).some((m) => m.includes('card 要是')))
  for (const bad of [
    { ghost: 'spot5', keywords: [] },
    { ghost: 'spot1', keywords: ['count'] },
    { ghost: 'spot1', keywords: ['字數', '字數'] },
    { ghost: 'spot1', keywords: Array.from({ length: 9 }, (_, i) => `字${i}`) },
    { ghost: 'spot1', keywords: [], listed: 'yes' },
    { ghost: 'spot1', keywords: [], color: 'blue' },
  ]) assert.ok(cardFieldProblems(bad).length, JSON.stringify(bad))
  // 根語系、x-default 是 ja：別的工具退到它時沒有語言標示字串可用
  const ja = fixtureConfig({ locales: ['zh-tw', 'en', 'ja'], previewLocales: [], rootLocale: 'ja' })
  assert.ok(validateConfig(ja).some((m) => m.startsWith('rootLocale 只能是 zh-tw 或 en')))
  const xja = fixtureConfig({ locales: ['zh-tw', 'en', 'ja'], previewLocales: [], xDefaultLocale: 'ja' })
  assert.ok(validateConfig(xja).some((m) => m.startsWith('xDefaultLocale 只能是 zh-tw 或 en')))
  assert.deepEqual(validateConfig(rootEnConfig()), [], '根語系 en（音效庫的形狀）可以')
})

test('validateConfig：同一個 id 在 reviewers.json 也登記同一個語系時，native 要相同（I.4）', () => {
  const registry = { reviewers: { casper: { 'zh-tw': { native: true }, en: { native: false } } } }
  assert.deepEqual(validateConfig(fixtureConfig(), { registry }), [])
  const clash = fixtureConfig({ reviewers: { 'zh-tw': [{ id: 'casper', native: true }], en: [{ id: 'casper', native: true }] } })
  assert.ok(validateConfig(clash, { registry }).some((m) => m.includes('reviewers.json') && m.includes("['en']")))
  assert.deepEqual(validateConfig(clash), [], '沒給 registry 就不比')
  assert.ok(validateConfig(fixtureConfig(), { registry: { reviewers: { Casper: { en: { native: false } } } } }).some((m) => m.includes(REVIEWERS_FILE)))
  // buildPlan 自己讀 reviewers.json
  const m = fixtureMessages()
  m.set(REVIEWERS_FILE, registry)
  assert.ok(buildPlan(clash, { env: {}, readJson: readFrom(m), today: TODAY }).errors.some((e) => e.includes('兩處要相同')))
})

test('summary：缺、跟 name 相同是錯；超過長度預算只警告', () => {
  assert.deepEqual(summaryProblems('zh-tw', { name: '字數計算', summary: '算字數、行數與位元組' }), { errors: [], warnings: [] })
  assert.ok(summaryProblems('zh-tw', { name: '字數計算' }).errors[0].includes('缺 summary'))
  assert.ok(summaryProblems('en', { name: 'Word Counter', summary: 'Word Counter' }).errors[0].includes('跟 name 相同'))
  assert.equal(summaryProblems('ja', { name: 'x', summary: 'あ'.repeat(13) }).warnings.length, 1, 'Jpan 超過 24 寬')
  assert.equal(summaryProblems('ja', { name: 'x', summary: 'あ'.repeat(12) }).warnings.length, 0)
  assert.equal(summaryProblems('de', { name: 'x', summary: 'a'.repeat(49) }).warnings.length, 1, 'Latn 超過 48 字元')
  const m = fixtureMessages()
  const rel = messagesFile('tool', 'zh-tw')
  const { summary, ...rest } = m.get(rel)
  m.set(rel, rest)
  assert.ok(plan({}, { messages: m }).errors.some((e) => e.includes('zh-tw 的 tool 訊息檔缺 summary')))
})

test('沒有 tools.json（P1 的現況）：頁尾工具組是空的、全站首頁連 /（非繁中頁接 inChinese）', () => {
  const p = plan({}, { stage: 'preview' })
  assert.deepEqual(p.errors, [])
  assert.deepEqual(p.toolsIndex, { siteHomes: [], tools: [] })
  for (const e of [...p.entries, ...p.notFound]) {
    assert.deepEqual(e.siteTools, [], `${e.page} ${e.locale}`)
    assert.deepEqual(e.siteHomes, [])
    assert.deepEqual(e.siteHome, { href: 'https://www.casper.tw/', target: 'zh-tw', exact: e.locale === 'zh-tw' })
  }
  const about = p.entries.find((e) => e.page === 'about' && e.locale === 'ja')
  assert.equal(about.currentUrl, about.url)
  assert.ok(p.notFound.every((e) => e.currentUrl === ''))
})

test('tools.json 有別的工具：退路照 pickTarget（同語系、簡中退繁中、x-default、根語系），語言標示切成前後兩段', () => {
  const m = fixtureMessages()
  m.set(TOOLS_INDEX_FILE, fixtureToolsIndex())
  const p = plan({}, { stage: 'preview', messages: m })
  assert.deepEqual(p.errors, [])
  const at = (code) => p.entries.find((e) => e.page === 'home' && e.locale === code).siteTools
  assert.deepEqual(at('zh-tw').map((t) => [t.href, t.exact, t.lang, t.before, t.after, t.summary]), [[`https://www.casper.tw/${OTHER_TOOL}/`, true, null, '', '', '抽獎、轉盤、分組']])
  // zh-cn 退繁中：接 inChinese、工具名包 zh-Hant-TW
  const cn = at('zh-cn')[0]
  assert.deepEqual([cn.href, cn.hreflang, cn.lang, cn.summary], [`https://www.casper.tw/${OTHER_TOOL}/`, 'zh-Hant', 'zh-Hant-TW', null])
  assert.equal(`${cn.before}${cn.label}${cn.after}`, SHELL_STRINGS['zh-cn'].inChinese.replace('{label}', '抽獎大師'))
  // ja 退 x-default en：接 inEnglish
  const ja = at('ja')[0]
  assert.deepEqual([ja.href, ja.hreflang, ja.lang, ja.label], [`https://www.casper.tw/${OTHER_TOOL}/en/`, 'en', 'en', 'Lucky Draw'])
  assert.equal(`${ja.before}${ja.label}${ja.after}`, SHELL_STRINGS.ja.inEnglish.replace('{label}', 'Lucky Draw'))
  assert.equal(at('en')[0].exact, true)
  // 骨架期不把自己放進清單
  assert.ok(p.entries.every((e) => e.siteTools.every((t) => t.slug !== SLUG && !t.current)))
  // 404 也有
  assert.equal(p.notFound.find((e) => e.locale === 'ja').siteTools.length, 1)
  // 格式不對的 tools.json：報錯、當成沒有工具
  const bad = fixtureMessages()
  bad.set(TOOLS_INDEX_FILE, fixtureToolsIndex({ siteHomes: ['zh-tw'] }))
  assert.ok(plan({}, { stage: 'preview', messages: bad }).errors.some((e) => e.includes('siteHomes')))
  assert.ok(toolsIndexOf({ tools: [{ slug: 'x-tool', rootLocale: 'ja', xDefaultLocale: 'en', locales: { ja: { url: 'u', name: 'n' } } }] }).problems.some((e) => e.includes('rootLocale')))
  assert.deepEqual(toolsIndexOf(null), { index: { siteHomes: [], tools: [] }, problems: [] })
})

test('live、listed：自己那一筆用這次的 plan 重算（取代 tools.json 裡過期的那筆，沒有就補在最後），是 exact、current', () => {
  const stale = fixtureToolsIndex()
  stale.tools.unshift({ slug: SLUG, rootLocale: 'zh-tw', xDefaultLocale: 'zh-tw', ghost: 'spot4', keywords: [], locales: { 'zh-tw': { url: 'https://www.casper.tw/old/', name: '舊名字', summary: '舊的' } } })
  const { plan: p } = liveSite({ toolsIndex: stale })
  assert.deepEqual(p.errors, [])
  assert.deepEqual(p.toolsIndex.tools.map((t) => t.slug), [SLUG, OTHER_TOOL], '位置不變')
  const self = p.toolsIndex.tools[0]
  assert.deepEqual(Object.keys(self.locales), ['zh-tw', 'zh-cn'])
  assert.equal(self.locales['zh-cn'].name, '测试工具')
  assert.equal(self.ghost, 'spot1')
  for (const e of [...p.entries, ...p.notFound]) {
    const mine = e.siteTools.find((t) => t.slug === SLUG)
    assert.ok(mine?.exact && mine.current, `${e.page} ${e.locale}`)
    assert.equal(e.siteTools.filter((t) => t.current).length, 1)
  }
  // 沒有 tools.json 也補上自己
  assert.deepEqual(liveSite().plan.entries[0].siteTools.map((t) => t.slug), [SLUG])
  // listed: false：清單裡不放自己（連 tools.json 裡殘留的也拿掉）
  const unlisted = liveSite({ cfg: { card: { ghost: 'spot1', keywords: [], listed: false } }, toolsIndex: stale }).plan
  assert.ok(unlisted.entries.every((e) => e.siteTools.every((t) => t.slug !== SLUG)))
  // toolsWithSelf 是純函式：不是 live 時不放自己
  const idx = { siteHomes: [], tools: [{ slug: SLUG }] }
  assert.deepEqual(toolsWithSelf(fixtureConfig(), idx, ['zh-tw'], () => ({ name: 'x', summary: 'y' })), [])
})

test('tools.json 的 siteHomes：全站首頁連結照 siteHomeLink（同語系、簡中退繁中、退 /en/、最後 /）', () => {
  const m = fixtureMessages()
  m.set(TOOLS_INDEX_FILE, fixtureToolsIndex({ siteHomes: ['en', 'ja'] }))
  const p = plan({}, { stage: 'preview', messages: m })
  const home = (code) => p.notFound.find((e) => e.locale === code).siteHome
  assert.deepEqual(home('ja'), { href: 'https://www.casper.tw/ja/', target: 'ja', exact: true })
  assert.deepEqual(home('ko'), { href: 'https://www.casper.tw/en/', target: 'en', exact: false })
  assert.deepEqual(home('zh-cn'), { href: 'https://www.casper.tw/', target: 'zh-tw', exact: false })
  assert.deepEqual(home('zh-tw'), { href: 'https://www.casper.tw/', target: 'zh-tw', exact: true })
  assert.deepEqual(p.entries[0].siteHomes, ['en', 'ja'])
  // client 拿得到頁尾要的資料
  const c = clientEntry(p.entries.find((e) => e.locale === 'ko'))
  assert.deepEqual(c.siteHome, { href: 'https://www.casper.tw/en/', target: 'en', exact: false })
  assert.deepEqual(c.siteHomes, ['en', 'ja'])
  assert.equal(c.siteTools.length, 1)
  assert.equal(c.currentUrl, `https://www.casper.tw/${SLUG}/ko/`)
})

test('麵包屑從這支工具開始（站長 2026-11-15）：每個語系都一樣，不放全站首頁那一層，siteHomes 不影響', () => {
  const W = 'https://www.casper.tw'
  const before = plan({}, { stage: 'preview' })
  const m = fixtureMessages()
  m.set(TOOLS_INDEX_FILE, fixtureToolsIndex({ siteHomes: ['en', 'ja'] }))
  const after = plan({}, { stage: 'preview', messages: m })
  assert.deepEqual(after.errors, [])
  const at = (p, page, code) => p.entries.find((e) => e.page === page && e.locale === code)
  // 子頁：工具名（連同語系的工具首頁）/ 子頁；全站首頁已上線的 ja 也一樣
  assert.deepEqual(at(after, 'about', 'ja').breadcrumb, [
    { name: 'テストツール', href: `${W}/${SLUG}/ja/` },
    { name: 'このツールについて', href: null },
  ])
  assert.deepEqual(at(after, 'about', 'zh-tw').breadcrumb, [{ name: '測試工具', href: `${W}/${SLUG}/` }, { name: '關於', href: null }])
  // 每個語系、有沒有 siteHomes：工具首頁沒有麵包屑，子頁第一層是同語系的工具首頁，不用 breadcrumb.home
  for (const p of [before, after]) {
    for (const e of p.entries) {
      const expected = e.page === 'home' ? [] : [{ name: e.toolName, href: e.homeUrl }, { name: e.messages.nav ?? e.h1, href: null }]
      assert.deepEqual(e.breadcrumb, expected, `${e.page} ${e.locale}`)
      assert.ok(!e.breadcrumb.some((c) => c.name === SHELL_STRINGS[e.locale]['breadcrumb.home']), `${e.page} ${e.locale} 不放全站首頁`)
    }
  }
  // 404 沒有麵包屑
  assert.ok(after.notFound.every((e) => e.breadcrumb.length === 0))
})

test('分享圖（頁設定的 ogImages）：只有寫到的那一頁那個語系換圖，其他頁和同一頁的其他語系照舊用共用那張', () => {
  const src = `/${SLUG}/og/guide-ja.jpg`
  assert.equal(ogImageFor(), OG_IMAGE)
  assert.equal(ogImageFor({ ogImages: { ja: { src } } }, 'zh-tw'), OG_IMAGE)
  assert.ok(plan({}, { stage: 'preview' }).entries.every((e) => e.ogImage === OG_IMAGE), '沒有一頁指定時，全部是共用那張')
  const pages = fixtureConfig().pages.map((p) => (p.id === 'guide' ? { ...p, ogImages: { ja: { src, width: 1200, height: 630 } } } : p))
  const { entries } = plan({ pages }, { stage: 'preview' })
  assert.deepEqual(entries.filter((e) => e.ogImage !== OG_IMAGE).map((e) => [e.page, e.locale, e.ogImage]), [['guide', 'ja', `https://www.casper.tw${src}`]])
  assert.ok(entries.some((e) => e.page === 'guide' && e.locale === 'zh-tw'), '同一頁還有別的語系')
})

/** JPEG 的寬高：找 SOF 段（0xFFC0 到 0xFFCF，C4、C8、CC 不是） */
function jpegSize(buf) {
  for (let i = 2; i < buf.length;) {
    const m = buf[i + 1]
    if (m >= 0xc0 && m <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(m)) return [buf.readUInt16BE(i + 7), buf.readUInt16BE(i + 5)]
    i += 2 + buf.readUInt16BE(i + 2)
  }
  throw new Error('不是 JPEG')
}

test('這支工具單獨換過分享圖的頁：檔案在 public/og/、真的是 1200 × 630、語系是那一頁有的，alt 不再描述共用那張', () => {
  const read = (rel) => readFileSync(new URL(`../../${rel}`, import.meta.url))
  const own = config.pages.flatMap((p) => Object.entries(p.ogImages ?? {}).map(([code, img]) => ({ p, code, img })))
  assert.deepEqual(own.map(({ p, code }) => `${p.id}/${code}`), ['home/zh-tw', 'wheel/zh-tw', 'comments/zh-tw'])
  const alt = (id, code) => JSON.parse(read(messagesFile(id, code))).meta.ogImageAlt
  for (const { p, code, img } of own) {
    assert.ok((p.locales === '*' ? config.locales : p.locales).includes(code), `${p.id} 沒有 ${code}`)
    assert.equal(img.src, `/lottery-tool/og/${p.id}-${code}.jpg`)
    assert.deepEqual([...jpegSize(read(img.src.replace('/lottery-tool/', 'public/'))), img.width, img.height], [1200, 630, 1200, 630])
    assert.notEqual(alt(p.id, code), alt('teams', code), `${p.id}/${code} 換了圖，meta.ogImageAlt 還在描述共用那張`)
  }
})
