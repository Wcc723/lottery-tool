// audit 測試用的假網站：用真的 buildPlan、injectHead、postbuild 的純函式組出一份記憶體裡的 dist，
// 頁面本體用最小的 HTML 照 shared/shell 元件的 DOM 契約畫（頁首語言選單、麵包屑、<main>、頁尾工具組與法務連結）。
// 測試在這份「全部通過」的基準上改一個地方，確認對應的檢查會抓到。
//
// 審稿章只蓋在這裡的記憶體資料上（liveSite），不寫進任何真的訊息檔或 shell-review.json。
import { readFileSync } from 'node:fs'
import { BLOG_LOCALES, LOCALE } from '../../src/shared/shell/i18n/locales.mjs'
import { shellKeysFor, ts } from '../../src/shared/shell/i18n/shell-strings.mjs'
import { LEGAL_DECISIONS, LEGAL_PAGES, legalLink } from '../../src/shared/shell/i18n/legal.mjs'
import { escapeAttr } from '../../src/shared/shell/i18n/seo.mjs'
import { noteSeparator } from '../../src/shared/shell/i18n/format.mjs'
import { shellRecord } from '../../src/shared/shell/i18n/review.mjs'
import { localeLink } from '../../src/shared/shell/i18n/urls.mjs'
import { headerModel } from '../../src/shared/shell/shell-model.mjs'
import { MESSAGES_DIR, SHELL_REVIEW_FILE, TOOLS_INDEX_FILE, TOOL_FILE, buildPlan } from '../i18n/plan.mjs'
import { stampFile } from '../i18n/stamp.mjs'
import { injectHead } from '../head/inject.mjs'
import { headersFile, redirectsFile, sitemapXml, stripModuleScripts, PREVIEW_MARKER } from '../postbuild.mjs'
import { wranglerJsonc } from '../init-tool.mjs'
import { buildContext, parseJsonc } from './context.mjs'

export const TODAY = '2026-11-04'
export const SLUG = 'fixture-counter'
// 測試要「不認得的語系」時用這個：從登錄表算出一定不存在的代碼，不寫死 'fr' 這種之後最可能加進來的語系
export const UNKNOWN_LOCALE = ['xx', 'qq', 'zz'].find((c) => !(c in LOCALE))
const WRANGLER_EXAMPLE = readFileSync(new URL('../../wrangler.jsonc.example', import.meta.url), 'utf8')

// 各語系的假文案：夠長、用對的書寫系統，才過得了 J15
const LEAD = {
  'zh-tw': '這是一個用來測試的工具頁面，貼上文字就能算出字數與行數，所有計算都在瀏覽器裡完成。',
  'zh-cn': '这是一个用来测试的工具页面，粘贴文字就能算出字数与行数，所有计算都在浏览器里完成。',
  en: 'This is a page for testing the tool. Paste your text and it counts the characters and lines for you, and all of the work happens in your browser.',
  ja: 'これはテスト用のツールのページです。文章を貼り付けると、文字数と行数をすぐに数えます。計算はすべてブラウザの中で行います。',
  ko: '이 페이지는 도구를 시험하기 위한 페이지입니다. 글을 붙여 넣으면 글자 수와 줄 수를 바로 세어 줍니다. 계산은 모두 브라우저 안에서 합니다.',
  de: 'Das ist eine Seite zum Testen des Werkzeugs. Füge deinen Text ein und das Werkzeug zählt die Zeichen und Zeilen für dich, und die Arbeit passiert nur in deinem Browser.',
  es: 'Esta es una página para probar la herramienta. Pega tu texto y cuenta los caracteres y las líneas por ti, y todo el trabajo se hace en tu navegador.',
}
const TOOL = {
  'zh-tw': { name: '測試工具', summary: '測試用的字數工具', backHome: '回到測試工具' },
  'zh-cn': { name: '测试工具', summary: '测试用的字数工具', backHome: '返回测试工具' },
  en: { name: 'Test tool', summary: 'Counts the characters in your text', backHome: 'Back to the test tool' },
  ja: { name: 'テストツール', summary: 'テスト用の文字数ツール', backHome: 'テストツールに戻る' },
  ko: { name: '테스트 도구', summary: '시험용 글자 수 도구', backHome: '테스트 도구로 돌아가기' },
  de: { name: 'Testwerkzeug', summary: 'Zählt die Zeichen in deinem Text', backHome: 'Zurück zum Testwerkzeug' },
  es: { name: 'Herramienta de prueba', summary: 'Cuenta los caracteres de tu texto', backHome: 'Volver a la herramienta de prueba' },
}
const PAGES = {
  home: {
    'zh-tw': ['測試工具', '測試工具：貼上文字算字數', '貼上文字就能算出字數與行數，所有計算都在瀏覽器裡完成，不會送出你的文字。', '灰藍色小幽靈抱著工具箱的插圖'],
    'zh-cn': ['测试工具', '测试工具：粘贴文字算字数', '粘贴文字就能算出字数与行数，所有计算都在浏览器里完成，不会发送你的文字。', '灰蓝色小幽灵抱着工具箱的插图'],
    en: ['Test tool', 'Test tool: count the characters in your text', 'Paste your text and this tool counts the characters and lines for you. All of the work happens in your browser, and your text is never sent anywhere.', 'A small blue-gray ghost holding a toolbox'],
    ja: ['テストツール', 'テストツール（文字数を数える）', '文章を貼り付けるだけで、文字数と行数を数えます。計算はすべてブラウザの中で行い、文章を送信することはありません。', '青みがかったグレーの小さなおばけが工具箱を抱えているイラスト'],
    ko: ['테스트 도구', '테스트 도구: 글자 수 세기', '글을 붙여 넣기만 하면 글자 수와 줄 수를 세어 줍니다. 계산은 모두 브라우저 안에서 하고, 글을 어디에도 보내지 않습니다.', '공구 상자를 안고 있는 푸른 회색의 작은 유령 그림'],
    de: ['Testwerkzeug', 'Testwerkzeug: Zeichen in deinem Text zählen', 'Füge deinen Text ein und das Werkzeug zählt die Zeichen und Zeilen für dich. Die Arbeit passiert nur in deinem Browser, und dein Text wird nicht gesendet.', 'Ein kleines blaugraues Gespenst mit einem Werkzeugkasten'],
    es: ['Herramienta de prueba', 'Herramienta de prueba: cuenta los caracteres de tu texto', 'Pega tu texto y la herramienta cuenta los caracteres y las líneas por ti. Todo el trabajo se hace en tu navegador y tu texto nunca se envía.', 'Un pequeño fantasma gris azulado con una caja de herramientas'],
  },
  about: {
    'zh-tw': ['關於測試工具', '關於測試工具', '說明測試工具怎麼計算、資料怎麼處理，以及誰在維護這個頁面。', '灰藍色小幽靈揮手的插圖', '關於'],
    'zh-cn': ['关于测试工具', '关于测试工具', '说明测试工具怎么计算、数据怎么处理，以及谁在维护这个页面。', '灰蓝色小幽灵挥手的插图', '关于'],
    en: ['About the test tool', 'About the test tool', 'How the test tool counts your text, what happens to the data you paste, and who maintains this page.', 'A small blue-gray ghost waving', 'About'],
    ja: ['テストツールについて', 'テストツールについて', 'テストツールの数え方、入力したデータの扱い、そしてこのページを管理している人について説明します。', '手を振っている小さなおばけのイラスト', 'このツールについて'],
    ko: ['테스트 도구 소개', '테스트 도구 소개', '테스트 도구가 글자를 세는 방법, 입력한 데이터를 다루는 방법, 이 페이지를 관리하는 사람을 소개합니다.', '손을 흔드는 작은 유령 그림', '소개'],
    de: ['Über das Testwerkzeug', 'Über das Testwerkzeug', 'Wie das Testwerkzeug deinen Text zählt, was mit den Daten passiert und wer diese Seite pflegt.', 'Ein kleines Gespenst, das winkt', 'Über'],
    es: ['Acerca de la herramienta de prueba', 'Acerca de la herramienta de prueba', 'Cómo cuenta tu texto la herramienta de prueba, qué pasa con los datos y quién mantiene esta página.', 'Un pequeño fantasma que saluda con la mano', 'Acerca de'],
  },
  guide: {
    'zh-tw': ['字數怎麼算', '中文字數怎麼算', '整理中文字數的幾種算法，以及稿紙格數和標點符號該怎麼處理。', '小幽靈拿著鉛筆的插圖', '字數說明'],
    ja: ['文字数の数え方', '日本語の文字数の数え方', '日本語の文字数の数え方と、原稿用紙のマス目や句読点の扱いについてまとめました。', '鉛筆を持った小さなおばけのイラスト', '数え方'],
  },
}

/** 假工具的設定；guide 只有 zh-tw 與 ja，用來測語言選單的退路 */
export function fixtureConfig(over = {}) {
  return {
    slug: SLUG,
    stage: 'skeleton',
    sourceLocale: 'zh-tw',
    rootLocale: 'zh-tw',
    xDefaultLocale: 'en',
    locales: ['zh-tw', 'en'],
    previewLocales: ['zh-cn', 'ja', 'ko', 'de', 'es'],
    reviewers: { 'zh-tw': [{ id: 'casper', native: true }], en: [{ id: 'casper', native: false }] },
    i18nWaivers: [],
    retired: [],
    perLocaleKeys: [],
    card: { ghost: 'spot1', keywords: ['測試'], listed: true },
    pages: [
      { id: 'home', path: '', component: './pages/HomePage.vue', type: 'tool', schema: 'WebApplication', locales: '*', brandInTitle: true, nav: false, indexing: 'index', demo: false },
      { id: 'about', path: 'about/', component: './pages/AboutPage.vue', type: 'tool', schema: 'WebPage', locales: '*', brandInTitle: true, nav: true, indexing: 'index', demo: false },
      { id: 'guide', path: 'guide/', component: './pages/GuidePage.vue', type: 'tool', schema: 'WebPage', locales: ['zh-tw', 'ja'], brandInTitle: false, nav: true, indexing: 'index', demo: false },
    ],
    ...over,
  }
}

const emptyMeta = () => ({ updatedAt: null, firstReviewedAt: null, factualKeys: [], review: {}, rebases: [] })

// 全站工具清單裡的另一支工具（F.5 的形狀；名稱與說明是示意）：zh-tw 與 en，x-default 是 en
export const OTHER_TOOL = 'lucky-draw'

/** 假的 src/shared/data/tools.json：預設有另一支工具 lucky-draw、沒有外語全站首頁 */
export function fixtureToolsIndex(over = {}) {
  return {
    $comment: 'fixture',
    schema: 1,
    blogShell: 'legacy',
    siteHomes: [],
    tools: [{
      slug: OTHER_TOOL,
      rootLocale: 'zh-tw',
      xDefaultLocale: 'en',
      ghost: 'spot3',
      keywords: ['抽獎'],
      locales: {
        'zh-tw': { url: `https://www.casper.tw/${OTHER_TOOL}/`, name: '抽獎大師', summary: '抽獎、轉盤、分組' },
        en: { url: `https://www.casper.tw/${OTHER_TOOL}/en/`, name: 'Lucky Draw', summary: 'Draw names, spin a wheel, split teams' },
      },
    }],
    ...over,
  }
}

/** 全部語系的假訊息檔：Map<專案相對路徑, 物件>（含空的 shell-review.json） */
export function fixtureMessages() {
  const m = new Map()
  for (const [id, byCode] of Object.entries(PAGES)) {
    for (const [code, [h1, title, description, ogImageAlt, nav]] of Object.entries(byCode)) {
      m.set(`${MESSAGES_DIR}/${id}/${code}.json`, { $meta: emptyMeta(), meta: { title, description, ogImageAlt }, ...(nav ? { nav } : {}), h1, lead: LEAD[code] })
    }
  }
  for (const [code, t] of Object.entries(TOOL)) m.set(`${MESSAGES_DIR}/${TOOL_FILE}/${code}.json`, { $meta: emptyMeta(), ...t })
  m.set(SHELL_REVIEW_FILE, { review: {}, rebases: [] })
  return m
}

/** 依 reviewers 把指定語系的訊息檔與外殼字串都蓋章（只改記憶體裡的資料） */
export function stampAll(messages, cfg, codes, at = TODAY) {
  const out = new Map(messages)
  const by = (code) => cfg.reviewers[code][0].id
  const ids = [...cfg.pages.map((p) => p.id), TOOL_FILE]
  for (const id of ids) {
    const source = out.get(`${MESSAGES_DIR}/${id}/${cfg.sourceLocale}.json`)
    for (const code of [cfg.sourceLocale, ...codes.filter((c) => c !== cfg.sourceLocale)]) {
      const rel = `${MESSAGES_DIR}/${id}/${code}.json`
      if (!out.has(rel)) continue
      out.set(rel, stampFile(out.get(rel), code === cfg.sourceLocale ? null : out.get(`${MESSAGES_DIR}/${id}/${cfg.sourceLocale}.json`) ?? source, { code, config: cfg, by: by(code), at }))
    }
  }
  const shell = { review: {}, rebases: [] }
  for (const code of codes) shell.review[code] = Object.fromEntries(shellKeysFor(code).map((k) => [k, shellRecord(code, k, { by: by(code), at })]))
  out.set(SHELL_REVIEW_FILE, shell)
  return out
}

const e = (s) => escapeAttr(s)

/** 頁首、<main>、頁尾，照 SiteHeader、Breadcrumb、Byline、SiteFooter 的 DOM 契約 */
function renderBody(cfg, entry, mainInner, legal) {
  const code = entry.locale
  const l = LOCALE[code]
  const t = (k, p) => ts(code, k, p)
  const blog = BLOG_LOCALES.includes(code)
  const brandForeign = l.brand === 'en' && code !== 'en'
  // 字標的 href 跟 SiteHeader 一樣由 headerModel() 算：繁中頁連 /；外語頁在 siteHomes 有這個語系時連 /<code>/，否則連工具首頁
  const brandHref = headerModel({ locale: code, text: t, siteHomes: entry.siteHomes, toolHome: entry.homeUrl }).brand.href
  const brand = `<a class="cs-hdr__brand" href="${e(brandHref)}"><span class="cs-hdr__name"${brandForeign ? ' lang="en" data-foreign' : ''}>${e(entry.siteName)}</span></a>`
  const headerNav = entry.nav.filter((n) => n.header)
  const nav = headerNav.length ? `<nav aria-label="${e(t('nav.label'))}">${headerNav.map((n) => `<a href="${e(n.href)}"${n.current ? ' aria-current="page"' : ''}>${e(n.label)}</a>`).join('')}</nav>` : ''
  const items = entry.switchTargets.map((x) => {
    if (x.code === code) return `<li><span aria-current="true" lang="${x.htmlLang}">${e(x.autonym)}</span></li>`
    const attrs = [`href="${e(x.href)}"`, `hreflang="${x.hreflang}"`, `lang="${x.htmlLang}"`]
    if (x.htmlLang !== l.htmlLang) attrs.push('data-foreign')
    if (!x.exact) attrs.push('data-fallback')
    if (x.preview) attrs.push('data-preview')
    return `<li><a ${attrs.join(' ')}>${e(x.autonym)}${x.homeOnly ? `<span>${noteSeparator(x.homeOnly)}${e(x.homeOnly)}</span>` : ''}</a></li>`
  }).join('')
  const menu = items ? `<details class="cs-lang" data-cs-lang><summary aria-label="${e(t('lang.summary'))}">${e(l.autonym)}</summary><ul>${items}</ul></details>` : ''
  const header = `<header class="cs-hdr">${brand}${nav}${menu}</header>`
  const crumbs = entry.breadcrumb.length
    ? `<nav aria-label="${e(t('breadcrumb.label'))}"><ol>${entry.breadcrumb.map((c) => `<li>${c.href ? `<a href="${e(c.href)}">${e(c.name)}</a>` : `<span aria-current="page">${e(c.name)}</span>`}</li>`).join('')}</ol></nav>`
    : ''
  const main = `<main id="main" tabindex="-1">${crumbs}${mainInner}</main>`
  const footLink = (kind, key) => {
    const ll = legalLink(kind, code, { pages: legal.pages })
    if (!ll) return ''
    if (ll.exact || blog) return `<li><a href="${e(ll.href)}">${e(t(key))}</a></li>`
    return `<li><a href="${e(ll.href)}" hreflang="${LOCALE['zh-tw'].hreflang}">${e(t('inChinese', { label: t(key) }))}</a></li>`
  }
  const toolNav = entry.nav.map((n) => `<li><a href="${e(n.href)}">${e(n.label)}</a></li>`).join('')
  // 頁尾工具組（SiteFooter 的 footerModel 第一組）：工具名是外語時包 <span lang data-foreign>，自己那支標 aria-current
  const toolLinks = entry.siteTools.map((x) => {
    const name = x.lang ? `<span lang="${e(x.lang)}" data-foreign>${e(x.label)}</span>` : e(x.label)
    return `<li><a href="${e(x.href)}" hreflang="${e(x.hreflang)}"${x.current ? ' aria-current="page"' : ''}>${e(x.before)}${name}${e(x.after)}</a></li>`
  }).join('')
  const tools = toolLinks ? `<nav class="cs-ftr__group cs-ftr__group--tools" aria-label="${e(t('footer.tools'))}"><p class="cs-ftr__h">${e(t('footer.tools'))}</p><ul>${toolLinks}</ul></nav>` : ''
  const footer = `<footer><span>${e(entry.siteName)}</span>${tools}<ul>${toolNav}</ul><ul>${footLink('privacy', 'footer.privacy')}${footLink('terms', 'footer.terms')}</ul></footer>`
  return `${header}${main}${footer}`
}

function pageMain(entry) {
  const t = (k, p) => ts(entry.locale, k, p)
  const parts = [`<span>${e(t('byline.made'))}</span>`]
  if (entry.bylineDate) parts.push(`<span>${e(t('byline.updated', { date: entry.bylineDate }))}</span>`)
  if (entry.showReviewedNote) parts.push(`<span>${e(t('byline.reviewed'))}</span>`)
  return `<h1>${e(entry.h1)}</h1><p>${e(entry.messages.lead)}</p><p class="cs-byline">${parts.join('')}</p>`
}

function notFoundMain(entry) {
  const t = (k, p) => ts(entry.locale, k, p)
  const home = localeLink(entry.locale, { href: entry.siteHome.href, label: t('notFound.siteHome'), target: entry.siteHome.target, exact: entry.siteHome.exact }, t)
  const site = `<a href="${e(home.href)}"${home.hreflang ? ` hreflang="${home.hreflang}"` : ''}>${e(home.label)}</a>`
  const n = entry.blogNote
  const note = n
    ? `<p class="cs-404__zh" lang="${e(n.lang)}" data-foreign>${e(n.title)}${n.link ? ` <a href="${e(n.link.href)}" hreflang="${e(n.hreflang)}">${e(n.link.label)}</a>` : ''}</p>`
    : ''
  return `<h1>${e(entry.h1)}</h1><p>${e(t('notFound.body'))}</p><a href="${e(entry.homeUrl)}">${e(entry.tool.backHome)}</a>${site}${note}`
}

const doc = (slug, body) => `<!DOCTYPE html>
<html lang="__CS_LANG__" dir="__CS_DIR__">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<!--cs-head-->
<script type="module" crossorigin src="/${slug}/assets/app.js"></script>
<link rel="stylesheet" crossorigin href="/${slug}/assets/app.css">
</head>
<body>
<div id="app">${body}</div>
</body>
</html>
`

/**
 * 組一份假網站。回 { cfg, stage, plan, dist, messages, legal, ctx, rebuild(over) }；
 * rebuild 用改過的 dist、messages、cfg、env 重組 ctx（不重畫 HTML）
 */
export function makeSite({ cfg = fixtureConfig(), stage, messages: base = fixtureMessages(), legal = { pages: LEGAL_PAGES, decisions: LEGAL_DECISIONS }, siteNameEn = '', env = {}, toolsIndex } = {}) {
  // toolsIndex：假的 tools.json（fixtureToolsIndex()）；不給就是沒有這個檔（P1 的現況：沒有任何工具）
  const messages = toolsIndex === undefined ? base : new Map([...base, [TOOLS_INDEX_FILE, toolsIndex]])
  const readJson = (rel) => messages.get(rel) ?? null
  const plan = buildPlan(cfg, { stage, env, readJson, today: TODAY, legal, siteNameEn })
  if (plan.errors.length) throw new Error(`fixture 的 plan 有錯：\n- ${plan.errors.join('\n- ')}`)
  const slug = cfg.slug
  const dist = new Map()
  for (const entry of plan.entries) {
    const preload = [`/${slug}/assets/${entry.page}-${entry.locale}.js`]
    dist.set(`${slug}/assets/${entry.page}-${entry.locale}.js`, 'export default {}\n')
    dist.set(entry.file, injectHead(doc(slug, renderBody(cfg, entry, pageMain(entry), legal)), entry, { preload }))
  }
  for (const nf of plan.notFound) dist.set(nf.file, stripModuleScripts(injectHead(doc(slug, renderBody(cfg, nf, notFoundMain(nf), legal)), nf)))
  dist.set('404.html', dist.get(`${slug}/404.html`))
  dist.set(`${slug}/assets/app.js`, 'console.log("app")\n')
  dist.set(`${slug}/assets/app.css`, `@font-face{font-family:Nunito;src:url(/${slug}/fonts/nunito-latin-v1.woff2) format("woff2")}\n`)
  dist.set(`${slug}/fonts/nunito-latin-v1.woff2`, null)
  const sitemap = sitemapXml(plan)
  if (sitemap) dist.set(`${slug}/sitemap.xml`, sitemap)
  dist.set('_headers', headersFile(slug))
  const redirects = redirectsFile(plan, cfg)
  if (redirects) dist.set('_redirects', redirects)
  if (plan.stage === 'preview') dist.set(`${slug}/${PREVIEW_MARKER}`, 'preview\n')
  const wrangler = parseJsonc(wranglerJsonc(WRANGLER_EXAMPLE, slug, TODAY))
  const pkg = { name: wrangler.name }
  const make = (over = {}) => {
    const o = { cfg, plan, stage: plan.stage, env, wrangler, pkg, dist, messages, today: TODAY, legal, siteNameEn, ...over }
    return buildContext(o)
  }
  return { cfg, stage: plan.stage, plan, dist, messages, legal, ctx: make(), rebuild: make }
}

/** 改 dist 裡一個檔的內容（fn 收舊內容回新內容），回新的 ctx */
export function mutate(site, rel, fn, over = {}) {
  const dist = new Map(site.dist)
  if (!dist.has(rel)) throw new Error(`fixture 的 dist 沒有 ${rel}`)
  dist.set(rel, fn(dist.get(rel)))
  return site.rebuild({ dist, ...over })
}

/** 三個 stage 的標準假網站 */
export const skeletonSite = (over = {}) => makeSite(over)
export const previewSite = (over = {}) => makeSite({ stage: 'preview', ...over })

/** 根語系不是部落格語系的工具（音效庫的形狀：root en），locales en、zh-tw、de；沒有 guide（它只有 zh-tw、ja，不含根語系） */
export const rootEnConfig = (over = {}) => fixtureConfig({
  pages: fixtureConfig().pages.filter((p) => p.id !== 'guide'),
  sourceLocale: 'en',
  rootLocale: 'en',
  xDefaultLocale: 'en',
  locales: ['en', 'zh-tw', 'de'],
  previewLocales: [],
  reviewers: { en: [{ id: 'casper', native: false }], 'zh-tw': [{ id: 'casper', native: true }], de: [{ id: 'reviewer-de', native: true }] },
  ...over,
})
export const rootEnSite = (stage) => makeSite({ cfg: rootEnConfig(), stage })

/** live：zh-tw 與 zh-cn 都審過（zh-cn 用母語審稿人），zh-cn 有自己的隱私權頁網址（假的） */
export function liveSite(over = {}) {
  const cfg = fixtureConfig({
    stage: 'live',
    xDefaultLocale: 'zh-tw',
    locales: ['zh-tw', 'zh-cn'],
    previewLocales: [],
    reviewers: { 'zh-tw': [{ id: 'casper', native: true }], 'zh-cn': [{ id: 'reviewer-cn', native: true }] },
    ...over.cfg,
  })
  const legal = {
    pages: { ...LEGAL_PAGES, privacy: { ...LEGAL_PAGES.privacy, 'zh-cn': 'https://www.casper.tw/site-policies/zh-cn/privacy/' } },
    decisions: [],
  }
  let messages = stampAll(fixtureMessages(), cfg, cfg.locales)
  const home = `${MESSAGES_DIR}/home/zh-cn.json`
  messages.set(home, { ...messages.get(home), $meta: { ...messages.get(home).$meta, updatedAt: '2026-11-01' } })
  if (over.messages) messages = over.messages(messages, cfg)
  return makeSite({ cfg, stage: 'live', messages, legal: over.legal ?? legal, siteNameEn: over.siteNameEn ?? '', toolsIndex: over.toolsIndex })
}
