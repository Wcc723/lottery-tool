// 連結類的檢查：J17 站內連結、J18 語言選單、J36 頁尾工具組。
import { BLOG_LOCALES, LOCALE, LOCALES } from '../../src/shared/shell/i18n/locales.mjs'
import { SHELL_STRINGS, ts } from '../../src/shared/shell/i18n/shell-strings.mjs'
import { localeOfFile, pageUrl, siteHomeUrl, switchTargets } from '../../src/shared/shell/i18n/urls.mjs'
import { siteToolLinks } from '../../src/shared/shell/tools.mjs'
import { isListedLive, toolsWithSelf } from '../i18n/plan.mjs'
import { SITE_HOST, publishedFromDist } from './context.mjs'

/**
 * 本工具以外的 www 網址 → 語系代碼的對照（主站首頁規格 J.2）。兩張表：
 *   法務對照表（legal.pages 每個 kind 每個語系的網址）；tools.json 每支工具每個語系的網址加已上線的外語全站首頁（siteHomes）。
 * 都不在表上的網址是繁中（部落格的頁）
 */
export function wwwLocaleMap({ legal, toolsIndex }) {
  const map = new Map()
  const put = (href, code) => { if (!map.has(href)) map.set(href, code) }
  for (const urls of Object.values(legal.pages)) for (const [code, u] of Object.entries(urls)) put(u, code)
  for (const t of toolsIndex?.tools ?? []) for (const [code, l] of Object.entries(t.locales ?? {})) put(l.url, code)
  for (const code of toolsIndex?.siteHomes ?? []) if (LOCALE[code]) put(siteHomeUrl(code), code)
  return map
}

/**
 * J17：指向這支工具的 href 一律是完整網址、小寫、帶尾斜線，而且對到 dist 裡的頁；連到其他語系的頁要有對的 hreflang；
 * 連到本工具以外 www.casper.tw 網址的 <a>，目的地的語系跟本頁不同時要帶目的地的 hreflang。目的地語系照 wwwLocaleMap()
 * （法務對照表、tools.json 的工具網址與 siteHomes），都不在表上的當繁中 zh-Hant；BLOG_LOCALES 的頁連到繁中頁不用標
 */
export function checkInternalLinks({ cfg, pages, byRel, legal, toolsIndex }) {
  const out = []
  const toolPrefix = `/${cfg.slug}/`
  const www = wwwLocaleMap({ legal, toolsIndex })
  for (const p of pages) {
    for (const a of p.doc.querySelectorAll('a[href]')) {
      const raw = a.getAttribute('href') ?? ''
      if (raw.startsWith('#') || /^(mailto|tel|javascript):/i.test(raw)) continue
      let u
      try { u = new URL(raw, `https://${SITE_HOST}/${p.rel}`) } catch { out.push(`J17：${p.rel} 的連結 ${raw} 不是合法網址`); continue }
      if (u.host !== SITE_HOST) continue
      const where = `J17：${p.rel} 的連結 ${raw}`
      const clean = `${u.origin}${u.pathname}`
      if (u.pathname.startsWith(toolPrefix) || u.pathname === `/${cfg.slug}`) {
        if (!raw.startsWith(`https://${SITE_HOST}/`)) out.push(`${where} 要寫 https://${SITE_HOST}/ 開頭的完整網址`)
        if (u.pathname !== u.pathname.toLowerCase() || !u.pathname.endsWith('/')) { out.push(`${where} 要小寫、帶尾斜線`); continue }
        const file = `${u.pathname.slice(1)}index.html`
        const target = byRel.get(file)
        if (!target || target.info.kind !== 'page') { out.push(`${where} 在 dist 找不到`); continue }
        const tl = localeOfFile(cfg, file)
        if (tl !== p.info.locale && a.getAttribute('hreflang') !== LOCALE[tl].hreflang) out.push(`${where} 連到 ${tl} 的頁，要加 hreflang="${LOCALE[tl].hreflang}"`)
      } else {
        // 跟本頁同語言的（例如日文頁連日文隱私權說明、別支工具的日文版、/ja/）不用標
        const lc = www.get(clean) ?? www.get(raw) ?? BLOG_LOCALES[0]
        if (lc === p.info.locale || (BLOG_LOCALES.includes(lc) && BLOG_LOCALES.includes(p.info.locale))) continue
        const want = LOCALE[lc].hreflang
        if (a.getAttribute('hreflang') !== want) out.push(`${where} 連到這支工具以外的 www 網址，要加 hreflang="${want}"`)
      }
    }
  }
  return out
}

/** 這一頁的語言選單應該長怎樣（從 dist 重算）：一般頁照 switchTargets()，404 一律連各語系的工具首頁 */
export function expectedTargets(ctx, p) {
  const { cfg } = ctx
  const published = publishedFromDist(ctx)
  const home = cfg.pages.find((x) => x.path === '')
  const previewOnly = new Set((cfg.previewLocales ?? []).filter((c) => !cfg.locales.includes(c)))
  if (p.info.kind === 'not-found' || !p.info.page) {
    return LOCALES.map((l) => l.code).filter((c) => published[home.id].includes(c))
      .map((code) => ({ code, href: pageUrl(cfg, code, ''), exact: code === p.info.locale, preview: previewOnly.has(code) }))
  }
  return switchTargets(cfg, p.info.page, p.info.locale, published)
}

/**
 * J18：多語工具每頁頁首的 [data-cs-lang] 項目數等於列出的語系數、順序依 LOCALES；目前語系是 [aria-current] 而且不是連結；
 * 其他是 <a>，hreflang、lang 照登錄表，href 等於 switchTargets，exact 為 false 的帶 data-fallback 並顯示目標語系的 lang.homeOnly；
 * preview 才有的語系帶 data-preview。單語工具沒有這個元件；
 * 多語工具這次只列得出一個語系時（例如骨架期只有根語系發布）也沒有：一項而且不能點的選單沒有用（F 節）
 */
export function checkLanguageMenu(ctx) {
  const { single, pages } = ctx
  const out = []
  for (const p of pages) {
    const menu = p.doc.querySelector('header [data-cs-lang]') ?? p.doc.querySelector('[data-cs-lang]')
    if (single) {
      if (p.doc.querySelector('[data-cs-lang]')) out.push(`J18：${p.rel} 是單語工具，不輸出語言選單`)
      continue
    }
    const where = `J18：${p.rel}`
    const targets = expectedTargets(ctx, p)
    if (targets.length < 2) {
      if (p.doc.querySelector('[data-cs-lang]')) out.push(`${where} 這次只列得出 ${targets.length} 個語系，不輸出語言選單`)
      continue
    }
    if (!menu) { out.push(`${where} 缺語言選單（[data-cs-lang]）`); continue }
    const items = [...menu.querySelectorAll('li')]
    if (items.length !== targets.length) { out.push(`${where} 的語言選單有 ${items.length} 項，要是 ${targets.length} 項`); continue }
    targets.forEach((t, i) => {
      const li = items[i]
      const l = LOCALE[t.code]
      const a = li.querySelector('a')
      if (t.code === p.info.locale) {
        const cur = li.querySelector('[aria-current]')
        if (a || !cur) out.push(`${where} 的目前語系 ${t.code} 要是 [aria-current]、不是連結`)
        else if (cur.getAttribute('lang') !== l.htmlLang) out.push(`${where} 的目前語系要標 lang="${l.htmlLang}"`)
        return
      }
      if (!a) { out.push(`${where} 第 ${i + 1} 項（${t.code}）要是連結`); return }
      if (a.getAttribute('href') !== t.href) out.push(`${where} 的 ${t.code} 連到 ${a.getAttribute('href')}，要是 ${t.href}`)
      if (a.getAttribute('hreflang') !== l.hreflang) out.push(`${where} 的 ${t.code} 要標 hreflang="${l.hreflang}"`)
      if (a.getAttribute('lang') !== l.htmlLang) out.push(`${where} 的 ${t.code} 要標 lang="${l.htmlLang}"`)
      if (a.hasAttribute('data-fallback') !== !t.exact) out.push(`${where} 的 ${t.code} ${t.exact ? '不該' : '要'}有 data-fallback`)
      if (!t.exact && !(a.textContent ?? '').includes(SHELL_STRINGS[t.code]['lang.homeOnly'])) out.push(`${where} 的 ${t.code} 連到首頁，要用目標語系的「${SHELL_STRINGS[t.code]['lang.homeOnly']}」說明`)
      if (a.hasAttribute('data-preview') !== !!t.preview) out.push(`${where} 的 ${t.code} ${t.preview ? '要' : '不該'}有 data-preview`)
    })
  }
  return out
}

/**
 * 這一頁頁尾工具組應該長怎樣（從 tools.json 與 dist 重算，不讀 plan）：自己那一筆照 toolsWithSelf() 換成 dist 實際發布的語系
 * （首頁有產生、也在 locales 的語系），工具名與 summary 讀 tool 訊息檔
 */
export function expectedSiteTools(ctx, code) {
  const { cfg } = ctx
  const home = cfg.pages.find((x) => x.path === '')
  const tools = toolsWithSelf(cfg, ctx.toolsIndex ?? { siteHomes: [], tools: [] }, publishedFromDist(ctx)[home.id], (c) => ctx.toolMessage(c))
  return siteToolLinks({ tools }, { locale: code, currentSlug: cfg.slug, text: (k, params) => ts(code, k, params) })
}

export const TOOLS_GROUP_SELECTOR = 'footer .cs-ftr__group--tools'

/**
 * J36（主站首頁規格 J.2）：頁尾工具組（footer .cs-ftr__group--tools）等於 tools.json 重算的 siteToolLinks()，也等於 plan 的 entry.siteTools：
 * 項數與順序、href、hreflang、工具名的 lang 與 data-foreign、語言標示的前後字、aria-current。沒有工具時整組不輸出。
 * tool.config.mjs 的 stage 是 live、card.listed 不是 false 時，locales 的每一頁都要有自己那一支，而且是同語系（exact）、aria-current="page"
 */
export function checkSiteTools(ctx) {
  const { cfg, pages } = ctx
  const out = []
  for (const p of pages) {
    const code = p.info.locale
    const where = `J36：${p.rel}`
    let want
    try {
      want = expectedSiteTools(ctx, code)
    } catch (e) {
      out.push(`${where} 算不出頁尾工具組：${e.message}`)
      continue
    }
    if (p.entry && JSON.stringify(p.entry.siteTools ?? []) !== JSON.stringify(want)) out.push(`${where} 的 plan（entry.siteTools）跟 tools.json 重算的工具組不同`)
    if (isListedLive(cfg) && cfg.locales.includes(code) && !want.some((t) => t.slug === cfg.slug && t.exact && t.current)) {
      out.push(`${where} 是上線、列在全站工具清單的工具：頁尾工具組要有自己那一支（同語系、aria-current="page"）`)
    }
    const group = p.doc.querySelector(TOOLS_GROUP_SELECTOR)
    if (!want.length) {
      if (group) out.push(`${where} 全站工具清單沒有工具，不輸出頁尾工具組`)
      continue
    }
    if (!group) { out.push(`${where} 缺頁尾工具組（${TOOLS_GROUP_SELECTOR}）`); continue }
    const links = [...group.querySelectorAll('a')]
    if (links.length !== want.length) { out.push(`${where} 的頁尾工具組有 ${links.length} 項，要是 ${want.length} 項`); continue }
    want.forEach((t, i) => {
      const a = links[i]
      const w = `${where} 的頁尾工具組第 ${i + 1} 項（${t.slug}）`
      if (a.getAttribute('href') !== t.href) out.push(`${w} 連到 ${a.getAttribute('href')}，要是 ${t.href}`)
      if (a.getAttribute('hreflang') !== t.hreflang) out.push(`${w} 要標 hreflang="${t.hreflang}"`)
      if ((a.getAttribute('aria-current') === 'page') !== t.current) out.push(`${w} ${t.current ? '要' : '不該'}標 aria-current="page"`)
      const named = a.querySelector('[lang]')
      if (t.lang) {
        if (!named || named.getAttribute('lang') !== t.lang || !named.hasAttribute('data-foreign')) out.push(`${w} 的工具名是外語，要包在 <span lang="${t.lang}" data-foreign> 裡`)
        else if (named.textContent !== t.label) out.push(`${w} 的工具名是「${named.textContent}」，要是「${t.label}」`)
      } else if (named) out.push(`${w} 的工具名跟頁面同語言，不加 lang`)
      const text = `${t.before}${t.label}${t.after}`
      if ((a.textContent ?? '') !== text) out.push(`${w} 的連結字是「${a.textContent}」，要是「${text}」`)
    })
  }
  return out
}
