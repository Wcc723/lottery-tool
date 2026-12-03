// 廣告、GA4、字型的檢查：J20 AdSense、J25 GA4、J26 字型。
import { ADSENSE_CLIENT, countAdsLoaders } from '../../src/shared/shell/site.mjs'
import { LOCALE } from '../../src/shared/shell/i18n/locales.mjs'

/** J20：每頁 loader 數等於 plan 的 loadAds；404 與 preview 一律 0；每頁都有 google-adsense-account meta；沒有 ins.adsbygoogle */
export function checkAds({ stage, pages }) {
  const out = []
  for (const p of pages) {
    const n = countAdsLoaders(p.html)
    const want = p.info.kind === 'not-found' || stage === 'preview' ? 0 : (p.entry?.loadAds ? 1 : 0)
    if (n !== want) out.push(`J20：${p.rel} 的 AdSense loader 有 ${n} 個，要是 ${want} 個`)
    const metas = [...p.doc.querySelectorAll('meta[name="google-adsense-account"]')]
    if (metas.length !== 1 || metas[0].getAttribute('content') !== ADSENSE_CLIENT) out.push(`J20：${p.rel} 要剛好一個 google-adsense-account meta`)
    if (p.doc.querySelector('ins.adsbygoogle')) out.push(`J20：${p.rel} 不能放 <ins class="adsbygoogle">（只用 Auto ads）`)
  }
  return out
}

/** J25：每頁剛好一段 GA4；consent default 在 config 之前；content_group 是 slug；page_locale 是頁面語系（單語工具不帶）；有 hostname 判斷；沒有判斷式外面的 gtag.js */
export function checkGa4({ cfg, single, pages }) {
  const out = []
  for (const p of pages) {
    const where = `J25：${p.rel}`
    const snippets = [...p.doc.querySelectorAll('script:not([src])')].map((s) => s.textContent ?? '').filter((t) => t.includes("gtag('config'"))
    if (snippets.length !== 1) { out.push(`${where} 要剛好一段 GA4 片段（現在 ${snippets.length} 段）`); continue }
    const js = snippets[0]
    const consent = js.indexOf("gtag('consent', 'default'")
    const config = js.indexOf("gtag('config'")
    if (consent < 0 || consent > config) out.push(`${where} 的 consent default 要在 config 之前`)
    if (!/location\.hostname\s*===\s*["']www\.casper\.tw["']/.test(js)) out.push(`${where} 的 GA4 要包在 hostname 判斷裡`)
    const group = js.match(/"content_group"\s*:\s*"([^"]*)"/)?.[1]
    if (group !== cfg.slug) out.push(`${where} 的 content_group 是 ${group}，要是 ${cfg.slug}`)
    const loc = js.match(/"page_locale"\s*:\s*"([^"]*)"/)?.[1]
    if (single && loc) out.push(`${where} 是單語工具，不帶 page_locale`)
    if (!single && loc !== p.info.locale) out.push(`${where} 的 page_locale 是 ${loc}，要是 ${p.info.locale}`)
    if (p.doc.querySelector('script[src*="googletagmanager.com"]')) out.push(`${where} 不能有判斷式外面的 gtag.js script 標籤`)
  }
  return out
}

/** J26：Latn 頁剛好一條字型 preload、檔案存在；其他頁 0 條；CSS 裡的字型網址以 /<slug>/fonts/ 開頭、檔案存在 */
export function checkFonts({ cfg, pages, files, dist }) {
  const out = []
  for (const p of pages) {
    const pre = [...p.doc.querySelectorAll('link[rel="preload"][as="font"]')]
    const latn = LOCALE[p.info.locale].script === 'Latn'
    if (pre.length !== (latn ? 1 : 0)) out.push(`J26：${p.rel} 的字型 preload 有 ${pre.length} 條，要是 ${latn ? 1 : 0} 條`)
    for (const l of pre) {
      const href = l.getAttribute('href') ?? ''
      if (!files.includes(href.replace(/^\//, ''))) out.push(`J26：${p.rel} preload 的 ${href} 在 dist 找不到`)
      if (!l.hasAttribute('crossorigin')) out.push(`J26：${p.rel} 的字型 preload 要有 crossorigin`)
    }
  }
  for (const [rel, text] of dist) {
    if (!rel.endsWith('.css') || text === null) continue
    for (const m of text.matchAll(/url\(\s*["']?([^"')]+)["']?\s*\)/g)) {
      const u = m[1]
      if (!/\.(woff2?|ttf|otf)(\?|#|$)/.test(u)) continue
      if (!u.startsWith(`/${cfg.slug}/fonts/`)) out.push(`J26：${rel} 的字型網址 ${u} 要以 /${cfg.slug}/fonts/ 開頭`)
      else if (!files.includes(u.slice(1).split(/[?#]/)[0])) out.push(`J26：${rel} 的字型 ${u} 在 dist 找不到`)
    }
  }
  return out
}
