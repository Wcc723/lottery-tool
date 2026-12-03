// 平台設定檔與 404 的檢查：J21 _headers、J22 _redirects、J23 sitemap、J24 404。
import { countAdsLoaders } from '../../src/shared/shell/site.mjs'
import { SHELL_STRINGS } from '../../src/shared/shell/i18n/shell-strings.mjs'
import { BLOG_LOCALES, LOCALE } from '../../src/shared/shell/i18n/locales.mjs'
import { notFoundTitle } from '../i18n/plan.mjs'
import { canonicalOf, isNoindex, jsonLdOf, metaProp, parseHeaders, parseRedirects } from './context.mjs'

/** J21：_headers 存在；規則路徑以 /<slug> 開頭；沒有 Referrer-Policy no-referrer、same-origin；沒有帶 hreflang 的 Link；沒有 Content-Language */
export function checkHeadersFile({ cfg, headers }) {
  if (headers === null) return ['J21：dist/_headers 不存在']
  const out = []
  for (const r of parseHeaders(headers)) {
    if (!r.path.startsWith(`/${cfg.slug}`)) out.push(`J21：_headers 的規則 ${r.path} 要以 /${cfg.slug} 開頭`)
    for (const [name, value] of r.headers) {
      const n = name.toLowerCase()
      if (n === 'referrer-policy' && /\b(no-referrer|same-origin)\b/i.test(value) && !/when-downgrade|cross-origin/i.test(value)) out.push(`J21：${r.path} 的 Referrer-Policy 不能是 ${value}（AdSense 同意訊息要跨來源 referrer）`)
      if (n === 'link' && /hreflang/i.test(value)) out.push(`J21：${r.path} 不送帶 hreflang 的 Link header`)
      if (n === 'content-language') out.push(`J21：${r.path} 不送 Content-Language（M.1 第 12 題）`)
    }
  }
  return out
}

// Workers 靜態資產的 _redirects 上限：靜態 2,000 條、動態 100 條
export const REDIRECT_LIMITS = { static: 2000, dynamic: 100 }

/** J22：多語工具有根語系別名兩條；retired 每筆一條、排在別名前面；規則都以 /<slug> 開頭；數量在上限內；單語工具沒有 retired 時不存在 */
export function checkRedirectsFile({ cfg, single, redirects }) {
  const out = []
  const retired = cfg.retired ?? []
  if (single && !retired.length) return redirects === null ? [] : ['J22：單語工具沒有 retired，不寫 _redirects']
  if (redirects === null) return ['J22：dist/_redirects 不存在']
  const rules = parseRedirects(redirects)
  const line = (r) => `${r.from} ${r.to} ${r.status}`
  const lines = rules.map(line)
  const alias = [`/${cfg.slug}/${cfg.rootLocale} /${cfg.slug}/ 301`, `/${cfg.slug}/${cfg.rootLocale}/* /${cfg.slug}/:splat 301`]
  const aliasAt = alias.map((a) => lines.indexOf(a))
  if (!single) for (const [i, a] of alias.entries()) if (aliasAt[i] < 0) out.push(`J22：_redirects 缺根語系別名 ${a}`)
  for (const r of retired) {
    const want = `/${cfg.slug}${r.from} /${cfg.slug}${r.to} 301`
    const at = lines.indexOf(want)
    if (at < 0) out.push(`J22：_redirects 缺 retired 的 ${want}`)
    else if (!single && aliasAt.some((x) => x >= 0 && x < at)) out.push(`J22：retired 的 ${want} 要排在別名規則前面`)
  }
  for (const r of rules) if (!r.from.startsWith(`/${cfg.slug}`)) out.push(`J22：_redirects 的 ${r.from} 要以 /${cfg.slug} 開頭`)
  const dynamic = rules.filter((r) => /[*:]/.test(r.from)).length
  if (dynamic > REDIRECT_LIMITS.dynamic || rules.length - dynamic > REDIRECT_LIMITS.static) out.push('J22：_redirects 超過平台上限')
  return out
}

/**
 * J23：sitemap 由同一個 stage 決定（D 節、SEO 掃描第 12 條）。live：dist/<slug>/sitemap.xml 存在、是 sitemaps.org 0.9 的 urlset，
 * <loc> 剛好是可收錄頁的 canonical；另外直接從 dist 反查：列進去的網址都是 dist 裡沒有 noindex 的頁。
 * skeleton、preview：不存在（空的 urlset 不合 XSD，也不先寫）。沒有 xhtml:link；lastmod 是 YYYY-MM-DD 而且等於 plan；
 * 任何 stage 都不能有別的 sitemap 檔
 */
export function checkSitemap({ cfg, stage, plan, pages, sitemap, files }) {
  const out = []
  const own = `${cfg.slug}/sitemap.xml`
  for (const f of files.filter((x) => /(^|\/)sitemap[^/]*\.xml$/.test(x) && x !== own)) out.push(`J23：只能有 dist/${own}，多了 ${f}`)
  if (stage !== 'live') return sitemap === null ? out : [...out, `J23：${stage} 不寫 sitemap（只有 live 寫），dist/${own} 要拿掉`]
  if (sitemap === null) return [...out, `J23：live 要有 dist/${own}，列出可收錄頁`]
  if (!sitemap.includes('<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">')) out.push('J23：sitemap 要是 sitemaps.org 0.9 的 <urlset>')
  if (sitemap.includes('xhtml:link')) out.push('J23：sitemap 不寫 xhtml:link（hreflang 只寫在 head）')
  const urls = [...sitemap.matchAll(/<url>([\s\S]*?)<\/url>/g)].map((m) => ({
    loc: m[1].match(/<loc>([^<]*)<\/loc>/)?.[1]?.replace(/&amp;/g, '&') ?? '',
    lastmod: m[1].match(/<lastmod>([^<]*)<\/lastmod>/)?.[1] ?? null,
  }))
  if (!urls.length) out.push('J23：sitemap 至少要有一個 <url>（sitemaps.org 0.9 的 XSD）')
  const locs = urls.map((u) => u.loc).sort()
  const want = pages.filter((p) => p.info.candidate).map((p) => canonicalOf(p.doc)).sort()
  if (JSON.stringify(locs) !== JSON.stringify(want)) {
    out.push(`J23：sitemap 的 <loc> 要剛好是可收錄頁的 canonical（sitemap ${locs.length} 筆，可收錄頁 ${want.length} 頁）`)
  }
  for (const u of urls) {
    const page = pages.find((p) => p.info.kind === 'page' && canonicalOf(p.doc) === u.loc)
    if (!page) out.push(`J23：sitemap 的 ${u.loc} 不是 dist 裡的頁`)
    else if (isNoindex(page.doc)) out.push(`J23：sitemap 列了 noindex 的 ${page.rel}`)
    const e = plan.entries.find((x) => x.url === u.loc)
    if (u.lastmod !== null && !/^\d{4}-\d{2}-\d{2}$/.test(u.lastmod)) out.push(`J23：${u.loc} 的 lastmod 要是 YYYY-MM-DD`)
    if ((e?.lastmod ?? null) !== u.lastmod) out.push(`J23：${u.loc} 的 lastmod 是 ${u.lastmod}，訊息檔的日期是 ${e?.lastmod ?? '（沒有）'}`)
  }
  return out
}

/**
 * J24：rootLocale 與每個首頁有產生的前綴語系各有 404.html；dist/404.html 跟 dist/<slug>/404.html 逐位元組相同；
 * 每份都非空、noindex、title 照 C.2、H1 等於該語系的 notFound.title；沒有 canonical、hreflang、og:url、JSON-LD、loader、module script。
 * title 跟 plan 用同一支 notFoundTitle()：tool.config.mjs 的 toolBrand（brand.mjs 的 TOOL_BRAND）有值時尾巴是這個語系的工具名，沒有或 null 時是全站站名。
 * E 節的繁中提示：rootLocale 不是部落格語系時，根語系 404 要有 lang 是繁中的那一行（notFound.title），
 * 繁中首頁有產生就要連到它；其他 404 不出這一行
 */
export function checkNotFound({ cfg, files, pages, dist, byRel, toolMessage }) {
  const out = []
  const want = [`${cfg.slug}/404.html`]
  for (const f of files) {
    const m = f.match(new RegExp(`^${cfg.slug}/([a-z]{2}(?:-[a-z]{2,4})?)/index\\.html$`))
    if (m && m[1] !== cfg.rootLocale) want.push(`${cfg.slug}/${m[1]}/404.html`)
  }
  for (const f of want) if (!byRel.has(f)) out.push(`J24：缺 ${f}`)
  if (!dist.has('404.html')) out.push('J24：缺 dist/404.html')
  else if (dist.get('404.html') !== dist.get(`${cfg.slug}/404.html`)) out.push(`J24：dist/404.html 要跟 dist/${cfg.slug}/404.html 逐位元組相同`)
  for (const p of pages.filter((x) => x.info.kind === 'not-found')) {
    const code = p.info.locale
    const where = `J24：${p.rel}`
    const title = SHELL_STRINGS[code]['notFound.title']
    if (!p.html.trim()) { out.push(`${where} 是空的`); continue }
    if (!isNoindex(p.doc)) out.push(`${where} 要 noindex`)
    const wantTitle = notFoundTitle(title, code, toolMessage?.(code)?.name ?? '', cfg.toolBrand ?? null)
    if ((p.doc.head.querySelector('title')?.textContent ?? '') !== wantTitle) out.push(`${where} 的 title 要是「${wantTitle}」`)
    if ((p.doc.querySelector('h1')?.textContent ?? '').trim() !== title) out.push(`${where} 的 H1 要是「${title}」`)
    if (canonicalOf(p.doc)) out.push(`${where} 不能有 canonical`)
    if (p.doc.querySelector('link[hreflang]')) out.push(`${where} 不能有 hreflang`)
    if (metaProp(p.doc, 'og:url')) out.push(`${where} 不能有 og:url`)
    if (jsonLdOf(p.doc).items.length || p.doc.querySelector('script[type="application/ld+json"]')) out.push(`${where} 不能有 JSON-LD`)
    if (countAdsLoaders(p.html)) out.push(`${where} 不能載 AdSense loader`)
    if (p.doc.querySelector('script[type="module"], link[rel="modulepreload"]')) out.push(`${where} 不能有 module script（404 不 hydrate）`)
    out.push(...blogNoteProblems(cfg, files, p, where))
  }
  return out
}

/** E 節：根語系 404 的繁中提示行（部落格讀者打錯網址也看得懂） */
function blogNoteProblems(cfg, files, p, where) {
  const blog = BLOG_LOCALES[0]
  const lang = LOCALE[blog].htmlLang
  const notes = [...p.doc.querySelectorAll(`main [lang="${lang}"][data-foreign]`)].filter((el) => el.tagName === 'P')
  const want = p.info.locale === cfg.rootLocale && cfg.rootLocale !== blog
  if (!want) return notes.length ? [`${where} 不是根語系的 404，不出繁中提示行`] : []
  const title = SHELL_STRINGS[blog]['notFound.title']
  const note = notes.find((el) => el.textContent.includes(title))
  if (!note) return [`${where} 缺繁中提示行（<p lang="${lang}" data-foreign>${title}…）`]
  const home = `${cfg.slug}/${blog}/index.html`
  const link = note.querySelector(`a[href$="/${cfg.slug}/${blog}/"]`)
  if (files.includes(home) && !link) return [`${where} 的繁中提示行要連到 /${cfg.slug}/${blog}/`]
  if (!files.includes(home) && link) return [`${where} 的繁中提示行連到沒有產生的 /${cfg.slug}/${blog}/`]
  return []
}
