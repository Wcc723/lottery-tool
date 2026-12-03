// JSON-LD（多語版型規格 C.7）：輸入是 plan 的 entry，輸出純物件；inject.mjs 負責 escapeJsonLd 與 <script>。
// 不做 FAQPage、AggregateRating；BreadcrumbList 沒有 inLanguage（schema.org 的 inLanguage 不用在 ItemList）。
import { SITE_URL } from '../../src/shared/shell/site.mjs'

// 全站的 Person，部落格 /about/ 頁提供（templates/tool/README.md 的 JSON-LD 規則）
export const PERSON_ID = `${SITE_URL}/about/#person`
const CONTEXT = 'https://schema.org'

/** 首頁：WebApplication。價格 0 不寫 priceCurrency（Google 的免費 app 範例沒有幣別） */
export function webApplication(entry) {
  return {
    '@context': CONTEXT,
    '@type': 'WebApplication',
    '@id': `${entry.url}#app`,
    name: entry.toolName,
    url: entry.url,
    applicationCategory: 'UtilitiesApplication',
    operatingSystem: 'Any',
    offers: { '@type': 'Offer', price: 0 },
    inLanguage: entry.htmlLang,
    author: { '@id': PERSON_ID },
    publisher: { '@id': PERSON_ID },
  }
}

/** 子頁：WebPage，name 等於 H1，isPartOf 指向同語系首頁的 WebApplication */
export function webPage(entry) {
  return {
    '@context': CONTEXT,
    '@type': 'WebPage',
    name: entry.h1,
    url: entry.url,
    inLanguage: entry.htmlLang,
    isPartOf: { '@id': `${entry.homeUrl}#app` },
    author: { '@id': PERSON_ID },
  }
}

/** BreadcrumbList：name 逐字等於畫面上的麵包屑，最後一層不帶 item；沒有麵包屑（工具首頁，站長 2026-11-15 起每個語系都是）回 null */
export function breadcrumbList(entry) {
  if (!entry.breadcrumb?.length) return null
  return {
    '@context': CONTEXT,
    '@type': 'BreadcrumbList',
    itemListElement: entry.breadcrumb.map((c, i) => ({
      '@type': 'ListItem',
      position: i + 1,
      name: c.name,
      ...(c.href && i < entry.breadcrumb.length - 1 ? { item: c.href } : {}),
    })),
  }
}

/** 這一頁的全部 JSON-LD；永遠不收錄的頁與 404 回 [] */
export function jsonLdFor(entry) {
  if (entry.kind !== 'page' || entry.indexing !== 'index') return []
  const main = entry.schema === 'WebApplication' ? webApplication(entry) : webPage(entry)
  return [main, breadcrumbList(entry)].filter(Boolean)
}
