// head 的唯一入口（多語版型規格 C.1）：vite-ssg 用 useHead: false 關掉 unhead，onPageRendered 呼叫 injectHead，
// dev server 用 transformIndexHtml 呼叫同一個函式。
//   1. 用正則整個改寫 <html …> 開頭標籤：lang、dir 依登錄表，不管原本是什麼（index.html 的 __CS_LANG__ 只用來讓 audit 抓漏網）
//   2. 在 <!--cs-head--> 插入 title、meta、link、JSON-LD、AdSense、GA4、字型 preload
// 屬性值一律經過 escapeAttr，JSON-LD 經過 escapeJsonLd。這一步在 jsdom 序列化之後做，不受 jsdom 不跳脫屬性裡 > 的影響。
import { FAVICON_URL, adsenseHeadHtml } from '../../src/shared/shell/site.mjs'
import { ga4HeadHtml } from '../../src/shared/shell/analytics.mjs'
import { escapeAttr, escapeJsonLd, hreflangHtml } from '../../src/shared/shell/i18n/seo.mjs'
import { jsonLdFor } from './jsonld.mjs'

export const HEAD_MARKER = '<!--cs-head-->'
const HTML_OPEN = /<html\b[^>]*>/i

// GA4 片段與分頁圖示的正本都在 shared/shell/（analytics.mjs、site.mjs），部落格與工具共用；
// 這裡只呼叫，改 GA ID、consent 區域、圖示網址都在 workspace 改一次再 shell-sync，不改這支。
// 例外：這支工具自己的品牌（src/components/brand.mjs 的 TOOL_BRAND，plan 從 tool.config.mjs 的 toolBrand 算進 entry）
// 有 favicon 時分頁圖示換成它，有 appleTouchIcon 時多一條 apple-touch-icon；兩個都是 null 時輸出跟全站一樣（做法照背景音樂站）。

const meta = (name, content) => `<meta name="${name}" content="${escapeAttr(content)}">`
const prop = (property, content) => `<meta property="${property}" content="${escapeAttr(content)}">`

/** 一頁的 head 片段（不含 <html>）；entry 是 plan 的 entry 或 notFound */
export function headHtml(entry, { preload = [] } = {}) {
  if (!entry) throw new Error('injectHead：找不到這一頁的 plan entry')
  const out = [`<title>${escapeAttr(entry.title)}</title>`]
  const page = entry.kind === 'page'
  if (page && entry.description) out.push(meta('description', entry.description))
  if (entry.robots) out.push(meta('robots', entry.robots))
  if (entry.fontPreload) out.push(`<link rel="preload" as="font" type="font/woff2" crossorigin href="${escapeAttr(entry.fontPreload)}">`)
  out.push(`<link rel="icon" href="${escapeAttr(entry.favicon ?? FAVICON_URL)}">`)
  if (entry.appleTouchIcon) out.push(`<link rel="apple-touch-icon" href="${escapeAttr(entry.appleTouchIcon)}">`)
  if (page) {
    const index = entry.indexing === 'index'
    if (index) {
      out.push(`<link rel="canonical" href="${escapeAttr(entry.url)}">`)
      const alt = hreflangHtml(entry.alternates, entry.xDefault)
      if (alt) out.push(alt)
    }
    out.push(prop('og:type', 'website'), prop('og:site_name', entry.siteName), prop('og:title', entry.ogTitle), prop('og:description', entry.description))
    if (index) out.push(prop('og:url', entry.url))
    // og:locale 與 alternate 直接用 plan 算好的值（plan 是唯一來源，跟 hreflang 同一份 alternates 算出來）
    out.push(prop('og:locale', entry.ogLocale), ...entry.ogAlternates.map((o) => prop('og:locale:alternate', o)))
    out.push(prop('og:image', entry.ogImage), prop('og:image:alt', entry.ogImageAlt))
    out.push(meta('twitter:card', 'summary_large_image'))
  }
  out.push(adsenseHeadHtml({ loader: !!entry.loadAds }))
  const ld = jsonLdFor(entry)
  if (ld.length) out.push(`<script type="application/ld+json">${escapeJsonLd(ld)}</script>`)
  out.push(ga4HeadHtml(entry.ga))
  if (page) for (const href of preload) out.push(`<link rel="modulepreload" crossorigin href="${escapeAttr(href)}">`)
  return out.join('\n')
}

/** 改寫 <html> 開頭標籤並在 <!--cs-head--> 注入完整 head；找不到任何一個就丟錯，讓建置失敗 */
export function injectHead(html, entry, opts = {}) {
  if (!HTML_OPEN.test(html)) throw new Error('injectHead：HTML 沒有 <html> 開頭標籤')
  if (!html.includes(HEAD_MARKER)) throw new Error(`injectHead：HTML 沒有 ${HEAD_MARKER}（index.html 要保留這個註解）`)
  const head = headHtml(entry, opts)
  return html
    .replace(HTML_OPEN, `<html lang="${escapeAttr(entry.htmlLang)}" dir="${escapeAttr(entry.dir)}">`)
    .replace(HEAD_MARKER, () => head)
}
