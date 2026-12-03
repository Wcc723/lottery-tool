// hreflang 類的檢查：J7 互相回指、J8 只指向存在且可收錄的頁、J9 值在白名單。
import { LOCALE, LOCALES } from '../../src/shared/shell/i18n/locales.mjs'
import { pageUrl, resolveXDefault } from '../../src/shared/shell/i18n/urls.mjs'
import { HREFLANG_TO_CODE, ORDER, alternatesOf, canonicalOf, isNoindex, parseRedirects, urlToFile } from './context.mjs'

const key = (a) => `${a.hreflang.toLowerCase()}|${a.href}`
const setOf = (alts) => alts.map(key).sort().join('\n')

/**
 * J7：多語工具每個可收錄頁的 hreflang 組 S 含自己、每個 href 對到 dist 裡的頁而且那頁的 S 完全相同、值不重複、
 * x-default 剛好一條且等於 resolveXDefault、不跟 media 一起用、順序依 LOCALES（x-default 最後）。
 * 單語工具與不收錄的頁（404、never）S 一律是空的
 */
export function checkHreflangReciprocity({ cfg, single, pages, byRel }) {
  const out = []
  for (const p of pages) {
    const alts = alternatesOf(p.doc)
    if (single || !p.info.candidate) {
      if (alts.length) out.push(`J7：${p.rel} 不能輸出 hreflang（${single ? '單語工具' : '不收錄的頁'}）`)
      continue
    }
    const where = `J7：${p.rel}`
    if (!alts.length) { out.push(`${where} 缺 hreflang`); continue }
    const values = alts.map((a) => a.hreflang.toLowerCase())
    if (new Set(values).size !== values.length) out.push(`${where} 的 hreflang 值有重複`)
    if (alts.some((a) => a.media)) out.push(`${where} 的 hreflang 不能跟 media 寫在同一個 link`)
    const self = canonicalOf(p.doc)
    const own = LOCALE[p.info.locale].hreflang.toLowerCase()
    if (!alts.some((a) => a.href === self && a.hreflang.toLowerCase() === own)) out.push(`${where} 的 hreflang 沒有列自己（${own} → ${self}）`)
    const xs = alts.filter((a) => a.hreflang.toLowerCase() === 'x-default')
    const langs = alts.filter((a) => a.hreflang.toLowerCase() !== 'x-default')
    if (xs.length !== 1) out.push(`${where} 要剛好一條 x-default（現在 ${xs.length} 條）`)
    const codes = langs.map((a) => HREFLANG_TO_CODE.get(a.hreflang.toLowerCase())).filter(Boolean)
    const wantX = pageUrl(cfg, resolveXDefault(cfg, codes), p.info.pagePath)
    if (xs[0] && xs[0].href !== wantX) out.push(`${where} 的 x-default 是 ${xs[0].href}，要是 ${wantX}`)
    const order = langs.map((a) => ORDER.get(HREFLANG_TO_CODE.get(a.hreflang.toLowerCase())) ?? -1)
    if (order.some((v, i) => i > 0 && v < order[i - 1]) || alts.at(-1)?.hreflang.toLowerCase() !== 'x-default') out.push(`${where} 的 hreflang 順序要照 LOCALES，x-default 放最後`)
    const mine = setOf(alts)
    for (const a of langs) {
      const target = byRel.get(urlToFile(cfg, a.href) ?? '')
      if (!target) continue // J8 會報
      if (setOf(alternatesOf(target.doc)) !== mine) out.push(`${where} 跟 ${target.rel} 的 hreflang 組不同（沒有互相回指）`)
    }
  }
  return out
}

/** 這個網址是不是 _redirects 的來源（精確比對或 /* 萬用） */
export function isRedirectSource(redirects, href) {
  let path
  try { path = new URL(href).pathname } catch { return false }
  return parseRedirects(redirects).some(({ from }) => (from.endsWith('/*') ? path.startsWith(from.slice(0, -1)) || path === from.slice(0, -2) : path === from || path === `${from}/`))
}

/** J8：hreflang 的目標存在、不是 404、不是 never 頁、不是 _redirects 的來源；live 時目標沒有 noindex */
export function checkHreflangTargets({ cfg, stage, pages, byRel, redirects }) {
  const out = []
  for (const p of pages.filter((x) => x.info.candidate)) {
    for (const a of alternatesOf(p.doc)) {
      const where = `J8：${p.rel} 的 hreflang ${a.hreflang} → ${a.href}`
      const target = byRel.get(urlToFile(cfg, a.href) ?? '')
      if (!target) { out.push(`${where} 在 dist 找不到`); continue }
      if (target.info.kind !== 'page') out.push(`${where} 指到 404`)
      else if (!target.info.candidate) out.push(`${where} 指到永遠不收錄的頁`)
      if (isRedirectSource(redirects, a.href)) out.push(`${where} 是 _redirects 的來源網址`)
      if (stage === 'live' && isNoindex(target.doc)) out.push(`${where} 的目標是 noindex`)
    }
  }
  return out
}

export const HREFLANG_VALUES = new Set([...LOCALES.map((l) => l.hreflang.toLowerCase()), 'x-default'])

/** J9：hreflang 值不分大小寫在登錄表的集合加 x-default 裡（es-419、只寫地區碼這類 Google 不支援的值一起擋掉） */
export function checkHreflangValues({ pages }) {
  const out = []
  for (const p of pages) {
    for (const el of p.doc.querySelectorAll('link[hreflang]')) {
      const v = el.getAttribute('hreflang') ?? ''
      if (!HREFLANG_VALUES.has(v.toLowerCase())) out.push(`J9：${p.rel} 的 hreflang="${v}" 不在登錄表裡`)
    }
  }
  return out
}
