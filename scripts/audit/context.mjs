// audit 的共用資料與小工具（多語版型規格 J 節）。buildContext 是純函式：輸入是記憶體裡的 dist 與訊息檔，
// 測試直接組一份假的 dist 傳進來；scripts/audit.mjs 負責從磁碟讀檔。
// 判定盡量直接讀 dist 重算，plan 只拿來對帳。
import { JSDOM } from 'jsdom'
import { SITE_URL } from '../../src/shared/shell/site.mjs'
import { LOCALE, LOCALES, LOCALE_ORDER } from '../../src/shared/shell/i18n/locales.mjs'
import { LEGAL_DECISIONS, LEGAL_PAGES } from '../../src/shared/shell/i18n/legal.mjs'
import { isSingleLocale, localeOfFile, localePath, pageUrl } from '../../src/shared/shell/i18n/urls.mjs'
import { MESSAGES_DIR, SHELL_REVIEW_FILE, TOOLS_INDEX_FILE, TOOL_FILE, toolsIndexOf } from '../i18n/plan.mjs'

export const SITE_HOST = new URL(SITE_URL).host
export const TEXT_EXT = /\.(html|js|mjs|css|json|xml|txt|map|svg|webmanifest)$/
// 依登錄表排序的位置，正本在 locales.mjs
export const ORDER = LOCALE_ORDER
export const HREFLANG_TO_CODE = new Map(LOCALES.map((l) => [l.hreflang.toLowerCase(), l.code]))

/**
 * 一個 dist 檔案是哪一頁：
 *   { rel, kind: 'page' | 'not-found', locale, pagePath, page（tool.config.mjs 的那一筆，找不到是 null）, url, candidate, rootAsset }
 * candidate：這頁的 indexing 是 'index'（live 時可收錄；skeleton 與 preview 的 head 一樣有 canonical、hreflang）
 */
export function pageInfo(cfg, rel) {
  const rootAsset = rel === '404.html'
  const locale = localeOfFile(cfg, rel)
  const prefix = locale === cfg.rootLocale ? `${cfg.slug}/` : `${cfg.slug}/${locale}/`
  const inner = rootAsset ? '404.html' : rel.slice(prefix.length)
  if (inner === '404.html') return { rel, kind: 'not-found', locale, pagePath: null, page: null, url: null, candidate: false, rootAsset }
  const pagePath = inner.replace(/index\.html$/, '')
  const page = cfg.pages.find((p) => p.path === pagePath) ?? null
  return { rel, kind: 'page', locale, pagePath, page, url: pageUrl(cfg, locale, pagePath), candidate: page?.indexing === 'index', rootAsset }
}

/** 完整網址對到 dist 的 html 檔（只認這支工具底下、帶尾斜線的網址），對不到回 null */
export function urlToFile(cfg, href) {
  let u
  try { u = new URL(href) } catch { return null }
  if (u.host !== SITE_HOST || !u.pathname.startsWith(`/${cfg.slug}/`)) return null
  return u.pathname.endsWith('/') ? `${u.pathname.slice(1)}index.html` : null
}

/** 去掉這些元素後的文字（J15 的取樣方式） */
export function textWithout(el, selector) {
  if (!el) return ''
  const clone = el.cloneNode(true)
  for (const x of clone.querySelectorAll(selector)) x.remove()
  return clone.textContent ?? ''
}

export const letterCount = (text) => (String(text).match(/\p{L}/gu) ?? []).length
// robots、canonical、hreflang、og 只認 <head> 裡的：head 裡出現 <img> 這類 head 不允許的元素時，HTML 解析器會提早結束 head，
// 後面的 link、meta 全被放進 body，Google 不採用。只查 doc.head，被擠出去的就等於沒寫，J5、J6、J7 會直接抓到；
// 另外 checkHeadPlacement（J5）列出 body 裡出現的這幾種標籤
const headOf = (doc) => doc.head ?? doc.createElement('head')
export const robotsOf = (doc) => [...headOf(doc).querySelectorAll('meta[name="robots"]')].map((m) => m.getAttribute('content') ?? '').join(',').toLowerCase()
export const isNoindex = (doc) => robotsOf(doc).includes('noindex')
export const metaProp = (doc, p) => headOf(doc).querySelector(`meta[property="${p}"]`)?.getAttribute('content') ?? null
export const canonicalOf = (doc) => headOf(doc).querySelector('link[rel~="canonical"]')?.getAttribute('href') ?? null
export const canonicalLinksOf = (doc) => [...headOf(doc).querySelectorAll('link[rel~="canonical"]')]

/** 只能放在 <head> 的 SEO 標籤；在 body 裡出現代表 head 被提早結束了 */
export const HEAD_ONLY_SELECTOR = 'title, meta[name="robots"], meta[name="description"], meta[property^="og:"], link[rel~="canonical"], link[rel~="alternate"][hreflang]'
/** body 裡的 SEO 標籤（<svg> 裡的 <title> 是圖示的替代文字，不算） */
export const headOnlyInBody = (doc) => (doc.body ? [...doc.body.querySelectorAll(HEAD_ONLY_SELECTOR)] : [])
  .filter((el) => !(el.localName === 'title' && el.closest('svg')))

/** <head> 裡 link[rel=alternate][hreflang] 的組 */
export const alternatesOf = (doc) => [...headOf(doc).querySelectorAll('link[rel~="alternate"][hreflang]')].map((l) => ({
  hreflang: l.getAttribute('hreflang') ?? '',
  href: l.getAttribute('href') ?? '',
  media: l.hasAttribute('media'),
}))

/** JSON-LD 攤平成物件陣列（含 @graph）；解析失敗的放進 errors */
export function jsonLdOf(doc) {
  const items = []
  const errors = []
  for (const s of doc.querySelectorAll('script[type="application/ld+json"]')) {
    try {
      const v = JSON.parse(s.textContent ?? '')
      for (const x of Array.isArray(v) ? v : [v]) items.push(...(x?.['@graph'] ?? [x]))
    } catch (e) {
      errors.push(e.message)
    }
  }
  return { items, errors }
}

/** _redirects 的規則 [{ from, to, status }] */
export const parseRedirects = (text) => String(text ?? '').split('\n').map((l) => l.trim()).filter((l) => l && !l.startsWith('#'))
  .map((l) => { const [from, to, status] = l.split(/\s+/); return { from, to, status } })

/** _headers 的規則 [{ path, headers: [[name, value]] }] */
export function parseHeaders(text) {
  const rules = []
  for (const line of String(text ?? '').split('\n')) {
    if (!line.trim() || line.trim().startsWith('#')) continue
    if (/^\s/.test(line)) {
      const i = line.indexOf(':')
      rules.at(-1)?.headers.push([line.slice(0, i).trim(), line.slice(i + 1).trim()])
    } else rules.push({ path: line.trim(), headers: [] })
  }
  return rules
}

/** JSONC 解析：去掉行註解與區塊註解、結尾多的逗號（字串裡的 // 不受影響） */
export function parseJsonc(text) {
  let out = ''
  let i = 0
  let str = false
  while (i < text.length) {
    const c = text[i]
    if (str) {
      out += c
      if (c === '\\') { out += text[i + 1]; i += 2; continue }
      if (c === '"') str = false
      i++
    } else if (c === '"') { str = true; out += c; i++ }
    else if (c === '/' && text[i + 1] === '/') { while (i < text.length && text[i] !== '\n') i++ }
    else if (c === '/' && text[i + 1] === '*') { i = text.indexOf('*/', i + 2) + 2 }
    else { out += c; i++ }
  }
  return JSON.parse(out.replace(/,(\s*[}\]])/g, '$1'))
}

/**
 * audit 的資料。dist：Map<相對於 dist 的路徑, 文字內容（二進位檔給 null）>；
 * messages：Map<專案相對路徑, 物件>（含 shell-review.json、reviewers.json 與全站工具清單 src/shared/data/tools.json，沒有的就不放）
 * @returns {object} ctx
 */
export function buildContext({ cfg, plan, stage = plan.stage, env = {}, wrangler, pkg, dist, messages = new Map(), today, legal, siteNameEn }) {
  const files = [...dist.keys()].sort()
  const pages = files.filter((f) => f.endsWith('.html')).map((rel) => {
    const html = dist.get(rel) ?? ''
    return { rel, html, doc: new JSDOM(html).window.document, info: pageInfo(cfg, rel), entry: plan.byFile[rel === '404.html' ? `${cfg.slug}/404.html` : rel] ?? null }
  })
  const readJson = (rel) => messages.get(rel) ?? null
  return {
    cfg,
    plan,
    stage,
    env,
    single: isSingleLocale(cfg),
    wrangler,
    pkg,
    dist,
    files,
    pages,
    byRel: new Map(pages.map((p) => [p.rel, p])),
    headers: dist.get('_headers') ?? null,
    redirects: dist.get('_redirects') ?? null,
    sitemap: dist.get(`${cfg.slug}/sitemap.xml`) ?? null,
    readJson,
    messageFiles: [...messages].filter(([rel]) => rel.startsWith(`${MESSAGES_DIR}/`)),
    message: (id, code) => readJson(`${MESSAGES_DIR}/${id}/${code}.json`),
    toolMessage: (code) => readJson(`${MESSAGES_DIR}/${TOOL_FILE}/${code}.json`),
    shellReview: readJson(SHELL_REVIEW_FILE) ?? { review: {}, rebases: [] },
    // tools.json 原樣（自己那一筆還沒換成重算的；J36 用 toolsWithSelf() 自己換）。格式不對時當成沒有工具，plan 會報錯
    toolsIndex: toolsIndexOf(readJson(TOOLS_INDEX_FILE)).index,
    today,
    legal: legal ?? { pages: LEGAL_PAGES, decisions: LEGAL_DECISIONS },
    siteNameEn,
  }
}

/** 這次 dist 裡每頁實際發布的語系 { [page.id]: code[] }（從檔案重算，不讀 plan） */
export function publishedFromDist(ctx) {
  const { cfg } = ctx
  return Object.fromEntries(cfg.pages.map((p) => [p.id, LOCALES.map((l) => l.code).filter((code) => {
    if (code !== cfg.rootLocale && !ctx.byRel.has(`${cfg.slug}/${code}/index.html`)) return false
    return ctx.byRel.has(`${localePath(cfg, code, p.path).slice(1)}index.html`)
  })]))
}

export { LOCALE }
