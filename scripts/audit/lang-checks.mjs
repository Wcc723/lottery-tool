// 語言類的檢查：J4 lang 與 dir、J15 書寫系統、J16 外語片段。
import { LOCALE, LOCALES } from '../../src/shared/shell/i18n/locales.mjs'
import { checkScript } from '../../src/shared/shell/i18n/script-check.mjs'
import { letterCount, textWithout } from './context.mjs'

/** J4：<html lang>、dir 等於登錄表（語系從檔案路徑推，dist/404.html 是 rootLocale）；不能殘留 __CS_ 佔位符 */
export function checkLangDir({ pages }) {
  const out = []
  for (const p of pages) {
    const l = LOCALE[p.info.locale]
    const html = p.doc.documentElement
    if (html.getAttribute('lang') !== l.htmlLang) out.push(`J4：${p.rel} 的 <html lang> 是 ${html.getAttribute('lang')}，要是 ${l.htmlLang}`)
    if (html.getAttribute('dir') !== l.dir) out.push(`J4：${p.rel} 的 <html dir> 是 ${html.getAttribute('dir')}，要是 ${l.dir}`)
    if (p.html.includes('__CS_')) out.push(`J4：${p.rel} 還有 __CS_ 佔位符（injectHead 沒改寫到）`)
  }
  return out
}

// J15 取樣時拿掉的元素：外語片段與程式碼不算進本頁語言
export const SCRIPT_SAMPLE_SKIP = '[data-foreign], code, kbd, pre, samp, script, style, svg, template'

/** J15：<main> 的文字（扣掉外語片段與程式碼）符合本頁語系的書寫系統 */
export function checkScriptOfPages({ pages }) {
  const out = []
  for (const p of pages) {
    const main = p.doc.querySelector('main')
    if (!main) { out.push(`J15：${p.rel} 沒有 <main>`); continue }
    for (const f of checkScript(p.info.locale, textWithout(main, SCRIPT_SAMPLE_SKIP), { scope: 'page' })) {
      out.push(`J15：${p.rel}（${p.info.locale}）${f.rule}：${f.detail}`)
    }
  }
  return out
}

/** lang 屬性對到登錄表的語系：先比 htmlLang，再比 cssLang 的別名（不分大小寫） */
export function localeOfLang(lang) {
  const v = String(lang ?? '').toLowerCase()
  return LOCALES.find((l) => l.htmlLang.toLowerCase() === v)
    ?? LOCALES.find((l) => l.cssLang.some((c) => c.toLowerCase() === v))
    ?? LOCALES.find((l) => l.hreflang.toLowerCase() === v)
    ?? null
}

const SCRIPT_RE = {
  Latn: /\p{Script=Latin}/u,
  Hant: /\p{Script=Han}/u,
  Hans: /\p{Script=Han}/u,
  Jpan: /[\p{Script=Han}\p{Script_Extensions=Hiragana}\p{Script_Extensions=Katakana}]/u,
  Kore: /\p{Script=Hangul}/u,
}
export const MAX_FOREIGN_RATIO = 0.1

/**
 * J16：lang 跟頁面不同的元素一定要有 data-foreign；每個外語片段至少有一個自己宣告語系書寫系統的字；
 * 可收錄頁 <main> 裡外語片段（data-foreign="example" 除外）的字母數不超過 10%
 */
export function checkForeign({ pages }) {
  const out = []
  for (const p of pages) {
    const pageLang = p.doc.documentElement.getAttribute('lang')?.toLowerCase()
    for (const el of p.doc.querySelectorAll('body [lang]')) {
      if (el.getAttribute('lang').toLowerCase() !== pageLang && !el.hasAttribute('data-foreign')) {
        out.push(`J16：${p.rel} 的 <${el.tagName.toLowerCase()} lang="${el.getAttribute('lang')}"> 跟頁面語言不同，要加 data-foreign`)
      }
    }
    for (const el of p.doc.querySelectorAll('[data-foreign]')) {
      const lang = el.closest('[lang]')?.getAttribute('lang')
      const l = localeOfLang(lang)
      if (!l) { out.push(`J16：${p.rel} 的外語片段 lang="${lang}" 不在登錄表裡`); continue }
      if (!SCRIPT_RE[l.script].test(el.textContent ?? '')) out.push(`J16：${p.rel} 的外語片段「${(el.textContent ?? '').trim().slice(0, 20)}」沒有 ${lang} 的文字`)
    }
    if (!p.info.candidate) continue
    const main = p.doc.querySelector('main')
    if (!main) continue
    const total = letterCount(textWithout(main, 'script, style, svg, template'))
    const outer = [...main.querySelectorAll('[data-foreign]')].filter((el) => el.getAttribute('data-foreign') !== 'example' && !el.parentElement?.closest('[data-foreign]'))
    const foreign = outer.reduce((n, el) => n + letterCount(el.textContent ?? ''), 0)
    if (total && foreign / total > MAX_FOREIGN_RATIO) {
      out.push(`J16：${p.rel} 的 <main> 外語片段佔 ${Math.round((foreign / total) * 100)}% 字母，上限 ${MAX_FOREIGN_RATIO * 100}%（示範用的外語例句標 data-foreign="example"）`)
    }
  }
  return out
}
