// 內容類的檢查：J13 缺翻譯、J14 未處理的樣板、J19 不自動轉址。
export const MISSING_MARK = '⟦missing:'

/** J13：任何 HTML 都沒有 ⟦missing:（useI18n 找不到 key 時的輸出） */
export const checkMissing = ({ pages }) => pages.filter((p) => p.html.includes(MISSING_MARK)).map((p) => {
  const keys = [...p.html.matchAll(/⟦missing:([^⟧]*)⟧/g)].map((m) => m[1])
  return `J13：${p.rel} 缺翻譯：${[...new Set(keys)].join('、')}`
})

const SKIP_TEXT = new Set(['SCRIPT', 'STYLE', 'TEMPLATE', 'NOSCRIPT'])
const BAD_WORD = /\bundefined\b|\bNaN\b|\[object Object\]/

/** J14：文字節點與屬性值不能有 {{ }}；可見文字不能有 {name}；不能出現整字的 undefined、NaN、[object Object] */
export function checkTemplateLeftovers({ pages }) {
  const out = []
  for (const p of pages) {
    const where = `J14：${p.rel}`
    const found = new Set()
    for (const el of p.doc.querySelectorAll('*')) {
      for (const attr of el.attributes) {
        const v = attr.value
        if (v.includes('{{') || v.includes('}}')) found.add(`屬性 ${attr.name} 有 {{ }}`)
        if (BAD_WORD.test(v)) found.add(`屬性 ${attr.name}「${v.slice(0, 40)}」有 undefined、NaN 或 [object Object]`)
      }
    }
    const walker = p.doc.createTreeWalker(p.doc.documentElement, 4) // NodeFilter.SHOW_TEXT
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      if (n.parentElement && (SKIP_TEXT.has(n.parentElement.tagName) || n.parentElement.closest('script, style, template, noscript'))) continue
      const t = n.nodeValue ?? ''
      if (t.includes('{{') || t.includes('}}')) found.add(`文字「${t.trim().slice(0, 40)}」有 {{ }}`)
      const ph = t.match(/\{[a-zA-Z_][\w.]*\}/)
      if (ph) found.add(`文字有沒代入的佔位符 ${ph[0]}`)
      if (BAD_WORD.test(t)) found.add(`文字「${t.trim().slice(0, 40)}」有 undefined、NaN 或 [object Object]`)
    }
    for (const f of found) out.push(`${where} ${f}`)
  }
  return out
}

const REDIRECT_JS = /location\.(replace|assign)\s*\(|location\.href\s*=(?!=)/

/** J19：沒有 meta refresh；inline script 沒有 location.replace(、location.assign(、location.href= */
export function checkNoAutoRedirect({ pages }) {
  const out = []
  for (const p of pages) {
    for (const m of p.doc.querySelectorAll('meta[http-equiv]')) {
      if ((m.getAttribute('http-equiv') ?? '').toLowerCase() === 'refresh') out.push(`J19：${p.rel} 有 meta refresh`)
    }
    for (const s of p.doc.querySelectorAll('script:not([src])')) {
      if (REDIRECT_JS.test(s.textContent ?? '')) out.push(`J19：${p.rel} 的 inline script 會自動轉址`)
    }
  }
  return out
}
