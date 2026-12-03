// head 類的檢查：J5 canonical、J6 robots、J10 og、J11 JSON-LD、J12 title 與 description。
import { LOCALE } from '../../src/shared/shell/i18n/locales.mjs'
import { SHELL_STRINGS } from '../../src/shared/shell/i18n/shell-strings.mjs'
import { measure, siteName } from '../../src/shared/shell/i18n/seo.mjs'
import { checkScript } from '../../src/shared/shell/i18n/script-check.mjs'
import { localeOfFile, pageUrl } from '../../src/shared/shell/i18n/urls.mjs'
import { SITE_URL } from '../../src/shared/shell/site.mjs'
import { PERSON_ID } from '../head/jsonld.mjs'
import { titleHasSiteName } from '../i18n/plan.mjs'
import { HREFLANG_TO_CODE, alternatesOf, canonicalLinksOf, canonicalOf, headOnlyInBody, isNoindex, jsonLdOf, metaProp, parseHeaders, urlToFile } from './context.mjs'

/**
 * J5：可收錄頁剛好一條 canonical、不帶 hreflang、等於 pageUrl、同語系、等於 og:url；其他頁沒有 canonical。
 * canonical 只認 <head> 裡的；body 裡出現 canonical、hreflang、robots、description、og、title 都算錯（head 被提早結束）
 */
export function checkCanonical({ cfg, pages }) {
  const out = []
  for (const p of pages) {
    const stray = headOnlyInBody(p.doc)
    if (stray.length) {
      const tags = [...new Set(stray.map((el) => (el.localName === 'title' ? 'title' : `${el.localName}[${el.getAttribute('rel') ?? el.getAttribute('name') ?? el.getAttribute('property')}]`)))]
      out.push(`J5：${p.rel} 的 ${tags.join('、')} 跑到 <body> 裡（head 裡有 head 不允許的元素，解析器提早結束了 head）`)
    }
    const links = canonicalLinksOf(p.doc)
    if (!p.info.candidate) {
      if (links.length) out.push(`J5：${p.rel} 不是可收錄頁，不能有 canonical`)
      continue
    }
    if (links.length !== 1) { out.push(`J5：${p.rel} 要剛好一條 canonical（現在 ${links.length} 條）`); continue }
    const href = links[0].getAttribute('href') ?? ''
    if (links[0].hasAttribute('hreflang')) out.push(`J5：${p.rel} 的 canonical 不能帶 hreflang`)
    if (href !== p.info.url) out.push(`J5：${p.rel} 的 canonical 是 ${href}，要是 ${p.info.url}`)
    if (!href.startsWith(`${SITE_URL}/${cfg.slug}/`) || href !== href.toLowerCase() || !href.endsWith('/')) out.push(`J5：${p.rel} 的 canonical 要是 ${SITE_URL}/${cfg.slug}/ 開頭、小寫、帶尾斜線的完整網址`)
    const file = urlToFile(cfg, href)
    if (file && localeOfFile(cfg, file) !== p.info.locale) out.push(`J5：${p.rel} 的 canonical 指到別的語系`)
    if (metaProp(p.doc, 'og:url') !== href) out.push(`J5：${p.rel} 的 og:url 要等於 canonical`)
  }
  return out
}

/** J6：live 的可收錄頁沒有 noindex，404 與 never 頁一定 noindex；skeleton、preview 每頁都 noindex；_headers 沒有 X-Robots-Tag */
export function checkRobots({ stage, pages, headers }) {
  const out = []
  for (const p of pages) {
    const noindex = isNoindex(p.doc)
    const want = stage !== 'live' || !p.info.candidate
    if (want && !noindex) out.push(`J6：${p.rel} 要 noindex（stage ${stage}${p.info.candidate ? '' : '，不收錄的頁'}）`)
    if (!want && noindex) out.push(`J6：${p.rel} 是 live 的可收錄頁，不能 noindex`)
  }
  for (const r of parseHeaders(headers)) {
    if (r.headers.some(([n]) => n.toLowerCase() === 'x-robots-tag')) out.push(`J6：_headers 的 ${r.path} 不能送 X-Robots-Tag（robots 只由 stage 決定）`)
  }
  return out
}

/** J10：og:url 等於 canonical；og:locale 與 og:locale:alternate 照登錄表與 hreflang 組；og:site_name 依 brand；og:image 完整網址、檔案存在；og:image:alt 過書寫系統檢查 */
export function checkOg({ cfg, pages, files }) {
  const out = []
  for (const p of pages.filter((x) => x.info.candidate)) {
    const code = p.info.locale
    const l = LOCALE[code]
    if (metaProp(p.doc, 'og:type') !== 'website') out.push(`J10：${p.rel} 的 og:type 要是 website`)
    if (metaProp(p.doc, 'og:url') !== canonicalOf(p.doc)) out.push(`J10：${p.rel} 的 og:url 要等於 canonical`)
    if (metaProp(p.doc, 'og:locale') !== l.ogLocale) out.push(`J10：${p.rel} 的 og:locale 要是 ${l.ogLocale}`)
    const alts = [...p.doc.querySelectorAll('meta[property="og:locale:alternate"]')].map((m) => m.getAttribute('content')).sort()
    const fromHreflang = alternatesOf(p.doc).map((a) => HREFLANG_TO_CODE.get(a.hreflang.toLowerCase())).filter((c) => c && c !== code)
    const want = [...new Set(fromHreflang)].map((c) => LOCALE[c].ogLocale).sort()
    if (JSON.stringify(alts) !== JSON.stringify(want)) out.push(`J10：${p.rel} 的 og:locale:alternate 是 ${alts.join('、') || '（沒有）'}，要是 ${want.join('、') || '（沒有）'}`)
    if (metaProp(p.doc, 'og:site_name') !== siteName(code)) out.push(`J10：${p.rel} 的 og:site_name 要是 ${siteName(code)}`)
    const img = metaProp(p.doc, 'og:image') ?? ''
    if (!/^https:\/\//.test(img)) out.push(`J10：${p.rel} 的 og:image 要是 https 完整網址`)
    else if (img.startsWith(`${SITE_URL}/${cfg.slug}/`) && !files.includes(new URL(img).pathname.slice(1))) out.push(`J10：${p.rel} 的 og:image ${img} 在 dist 找不到`)
    const alt = metaProp(p.doc, 'og:image:alt') ?? ''
    if (!alt) out.push(`J10：${p.rel} 缺 og:image:alt`)
    for (const f of checkScript(code, alt, { scope: 'string' })) out.push(`J10：${p.rel} 的 og:image:alt ${f.rule}：${f.detail}`)
  }
  return out
}

const deepHas = (v, pred) => {
  if (Array.isArray(v)) return v.some((x) => deepHas(x, pred))
  if (v && typeof v === 'object') return Object.entries(v).some(([k, x]) => pred(k, x) || deepHas(x, pred))
  return false
}

/** 畫面上的麵包屑：nav[aria-label=breadcrumb.label] 每個 li 的文字（aria-hidden 的分隔符不算）；找不到回 null */
export function visibleBreadcrumb(doc, code) {
  const label = SHELL_STRINGS[code]?.['breadcrumb.label']
  const nav = [...doc.querySelectorAll('nav[aria-label]')].find((n) => n.getAttribute('aria-label') === label)
  if (!nav) return null
  return [...nav.querySelectorAll('li')].map((li) => {
    const c = li.cloneNode(true)
    for (const h of c.querySelectorAll('[aria-hidden="true"]')) h.remove()
    return (c.textContent ?? '').replace(/\s+/g, ' ').trim()
  })
}

/**
 * J11：JSON-LD 照 C.7；BreadcrumbList 的 name 逐字等於畫面上的麵包屑。
 * 麵包屑從這支工具開始，每個語系都一樣（站長 2026-11-15）：工具首頁不需要麵包屑、不輸出 BreadcrumbList；
 * 子頁第一層是這個語系的工具首頁
 */
export function checkJsonLd(ctx) {
  const { cfg, pages } = ctx
  const out = []
  for (const p of pages) {
    const { items, errors } = jsonLdOf(p.doc)
    for (const e of errors) out.push(`J11：${p.rel} 的 JSON-LD 解析失敗：${e}`)
    if (!p.info.candidate) continue
    const code = p.info.locale
    const l = LOCALE[code]
    const url = p.info.url
    const where = `J11：${p.rel}`
    if (deepHas(items, (k) => k === 'priceCurrency')) out.push(`${where} 不寫 priceCurrency`)
    if (deepHas(items, (k, v) => k === '@type' && ['FAQPage', 'AggregateRating'].includes(v))) out.push(`${where} 不做 FAQPage、AggregateRating`)
    const isHome = p.info.pagePath === ''
    if (isHome) {
      const app = items.find((x) => x['@type'] === 'WebApplication')
      if (!app) out.push(`${where} 缺 WebApplication`)
      else {
        const name = ctx.toolMessage(code)?.name
        const bad = []
        if (app['@id'] !== `${url}#app`) bad.push('@id')
        if (app.name !== name) bad.push(`name（要是 ${name}）`)
        if (app.url !== url) bad.push('url')
        if (app.applicationCategory !== 'UtilitiesApplication') bad.push('applicationCategory')
        if (app.operatingSystem !== 'Any') bad.push('operatingSystem')
        if (app.offers?.['@type'] !== 'Offer' || Number(app.offers?.price) !== 0) bad.push('offers')
        if (app.inLanguage !== l.htmlLang) bad.push(`inLanguage（要是 ${l.htmlLang}）`)
        if (app.author?.['@id'] !== PERSON_ID || app.publisher?.['@id'] !== PERSON_ID) bad.push('author/publisher')
        if (bad.length) out.push(`${where} 的 WebApplication 欄位不對：${bad.join('、')}`)
      }
    } else {
      const wp = items.find((x) => x['@type'] === 'WebPage')
      const h1 = (p.doc.querySelector('h1')?.textContent ?? '').trim()
      if (!wp) out.push(`${where} 缺 WebPage`)
      else {
        const bad = []
        if (wp.inLanguage !== l.htmlLang) bad.push('inLanguage')
        if (wp.name !== h1) bad.push(`name（要等於 H1「${h1}」）`)
        if (wp.url !== url) bad.push('url')
        if (wp.isPartOf?.['@id'] !== `${pageUrl(cfg, code, '')}#app`) bad.push('isPartOf')
        if (wp.author?.['@id'] !== PERSON_ID) bad.push('author')
        if (bad.length) out.push(`${where} 的 WebPage 欄位不對：${bad.join('、')}`)
      }
    }
    const crumbs = items.filter((x) => x['@type'] === 'BreadcrumbList')
    if (isHome) {
      if (crumbs.length) out.push(`${where} 是工具首頁，麵包屑從這支工具開始，不輸出 BreadcrumbList`)
      if (visibleBreadcrumb(p.doc, code)) out.push(`${where} 是工具首頁，畫面上不畫麵包屑`)
      continue
    }
    if (crumbs.length !== 1) { out.push(`${where} 要剛好一個 BreadcrumbList`); continue }
    const list = crumbs[0].itemListElement ?? []
    if ('inLanguage' in crumbs[0]) out.push(`${where} 的 BreadcrumbList 不能有 inLanguage`)
    list.forEach((it, i) => {
      if (it.position !== i + 1) out.push(`${where} 的 BreadcrumbList position 要連續（第 ${i + 1} 項是 ${it.position}）`)
      if (i === list.length - 1 && 'item' in it) out.push(`${where} 的 BreadcrumbList 最後一層不能有 item`)
      if (i < list.length - 1 && !it.item) out.push(`${where} 的 BreadcrumbList 第 ${i + 1} 層缺 item`)
    })
    const first = pageUrl(cfg, code, '')
    if (list[0]?.item !== first) out.push(`${where} 的 BreadcrumbList 第 1 層要連到 ${first}`)
    const visible = visibleBreadcrumb(p.doc, code)
    if (!visible) out.push(`${where} 畫面上找不到麵包屑（nav[aria-label="${SHELL_STRINGS[code]['breadcrumb.label']}"]）`)
    else if (JSON.stringify(visible) !== JSON.stringify(list.map((x) => x.name))) {
      out.push(`${where} 的 BreadcrumbList 名稱 ${list.map((x) => x.name).join(' / ')} 跟畫面上的 ${visible.join(' / ')} 不同`)
    }
  }
  return out
}

/** J12：可收錄頁剛好一個非空的 title 與 description、跨語系唯一、站名尾巴照 C.2；長度超出預算只警告 */
export function checkTitles({ pages }) {
  const errors = []
  const warnings = []
  const seen = { title: new Map(), description: new Map() }
  for (const p of pages.filter((x) => x.info.candidate)) {
    const code = p.info.locale
    const l = LOCALE[code]
    const titles = [...p.doc.head.querySelectorAll('title')]
    const descs = [...p.doc.head.querySelectorAll('meta[name="description"]')]
    if (titles.length !== 1) errors.push(`J12：${p.rel} 要剛好一個 <title>（現在 ${titles.length} 個）`)
    if (descs.length !== 1) errors.push(`J12：${p.rel} 要剛好一個 description（現在 ${descs.length} 個）`)
    const title = (titles[0]?.textContent ?? '').trim()
    const desc = (descs[0]?.getAttribute('content') ?? '').trim()
    if (!title) errors.push(`J12：${p.rel} 的 title 是空的`)
    if (!desc) errors.push(`J12：${p.rel} 的 description 是空的`)
    for (const [k, v] of [['title', title], ['description', desc]]) {
      if (!v) continue
      if (seen[k].has(v)) errors.push(`J12：${p.rel} 的 ${k} 跟 ${seen[k].get(v)} 重複`)
      else seen[k].set(v, p.rel)
    }
    const tail = `${l.titleSeparator}${siteName(code)}`
    // 接不接站名跟 plan 用同一個函式：brand zh 一律接、其他看 brandInTitle；頁面設 siteNameInTitle: false 時每個語系都不接
    const wantTail = titleHasSiteName(p.info.page, code)
    if (wantTail && !title.endsWith(tail)) errors.push(`J12：${p.rel} 的 title 要以「${tail}」結尾`)
    if (!wantTail && title.endsWith(tail)) {
      const why = p.info.page?.siteNameInTitle === false ? 'siteNameInTitle 是 false' : 'brandInTitle 是 false'
      errors.push(`J12：${p.rel} 的 title 不加站名尾巴（${why}）`)
    }
    if (measure(title, l.titleBudget.unit) > l.titleBudget.max) warnings.push(`J12：${p.rel} 的 title 長度 ${measure(title, l.titleBudget.unit)} 超過 ${l.titleBudget.max}`)
    const dl = measure(desc, l.descBudget.unit)
    if (dl < l.descBudget.min || dl > l.descBudget.max) warnings.push(`J12：${p.rel} 的 description 長度 ${dl} 不在 ${l.descBudget.min} 到 ${l.descBudget.max}`)
  }
  return { errors, warnings }
}
