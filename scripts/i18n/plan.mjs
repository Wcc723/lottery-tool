// plan：路由、head、sitemap、語言選單、404、audit 共用的唯一資料來源（多語版型規格 B.4）。
// 輸入是 src/tool.config.mjs、src/i18n/messages/ 的訊息檔、src/shared/shell/i18n/shell-review.json、reviewers.json
// 與全站工具清單 src/shared/data/tools.json（缺檔當成沒有工具），
// 輸出每個「頁 × 語系」一筆 entry；title、description、署名列日期、頁尾工具組都在這裡算好、格式化好，元件只拿字串顯示。
// 審稿狀態、事實性閘門、豁免與站名的純函式正本在 workspace 的 shared/shell/i18n/messages.mjs（主站首頁規格 I.2），這裡是薄包裝。
//
// 讀檔一律經過 readJson(相對於專案根目錄的路徑)，檔案不存在回 null；測試傳自己的 readJson 就不必碰檔案系統。
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { AD_PAGE_TYPES, SITE_NAME_EN, SITE_URL, shouldLoadAds } from '../../src/shared/shell/site.mjs'
import { BLOG_LOCALES, LOCALE, getLocale, sortLocaleCodes as sortCodes } from '../../src/shared/shell/i18n/locales.mjs'
import { SHELL_STRINGS, shellStringsFor, ts } from '../../src/shared/shell/i18n/shell-strings.mjs'
import { LEGAL_DECISIONS, LEGAL_PAGES, legalGaps } from '../../src/shared/shell/i18n/legal.mjs'
import {
  LOCALE_MARK_KEYS, alternatesFor, isLocaleLikeSegment, isSingleLocale, localePath, pageUrl, resolveXDefault, siteHomeLink, switchTargets,
} from '../../src/shared/shell/i18n/urls.mjs'
import { measure, siteName, titleWithBrand } from '../../src/shared/shell/i18n/seo.mjs'
import { formatDate, withNote } from '../../src/shared/shell/i18n/format.mjs'
import { OG_DEFAULT_IMAGE } from '../../src/components/brand.mjs'
import { shellKeyStates, worstState } from '../../src/shared/shell/i18n/review.mjs'
import {
  AI_REVIEWER, aiStampProblem, isAiReviewer,
  MAX_WAIVER_DAYS, addDays, factualGate as sharedFactualGate, fileKeyStates, isFactual, isWaived, registryProblems, reviewerConflicts,
  siteNameProblem, todayUtc,
} from '../../src/shared/shell/i18n/messages.mjs'
import { TOOL_FEATURE_LIMITS, TOOL_FEATURE_LOCALE_KEYS, TOOL_MARK_PATH, siteToolLinks } from '../../src/shared/shell/tools.mjs'

export { MAX_WAIVER_DAYS, fileKeyStates, isFactual, todayUtc }

export const ROOT = fileURLToPath(new URL('../..', import.meta.url))
export const MESSAGES_DIR = 'src/i18n/messages'
export const SHELL_REVIEW_FILE = 'src/shared/shell/i18n/shell-review.json'
// 外殼字串的審稿人登記表（主站首頁規格 I.4）：同一個 id 在 tool.config.mjs 的 reviewers 也有時，native 要相同
export const REVIEWERS_FILE = 'src/shared/shell/i18n/reviewers.json'
// 全站工具清單（主站首頁規格 F.5）：workspace 的 site-data.mjs 產生、shell-sync 同步進來。缺檔當成沒有工具
export const TOOLS_INDEX_FILE = 'src/shared/data/tools.json'
export const TOOL_FILE = 'tool' // messages/tool/<code>.json：整支工具共用的字串
export const NOT_FOUND_PAGE = 'not-found'
export const STAGES = ['skeleton', 'live', 'preview']
// 子頁第一段不能用的字（B.2）；另外 isLocaleLikeSegment 的形式與所有語系代碼也保留
export const RESERVED_SEGMENTS = ['assets', 'fonts', 'og', 'sitemap.xml', '404', '404.html']
export const PAGE_TYPES = Object.values(AD_PAGE_TYPES).flat()
export const SCHEMAS = ['WebApplication', 'WebPage']
export const FONT_PRELOAD = 'fonts/nunito-latin-v1.woff2' // C.10：Latn 頁 preload，相對於 /<slug>/
// C.5：分享圖不帶文字、各語系共用。規格原訂 /<slug>/og/default.png，範本還沒有這張圖，先用 brand.mjs 指向 img.casper.tw 的現成圖；
// 做好 1200 × 630 的分享圖後改 brand.mjs 的 OG_DEFAULT_IMAGE，這裡跟著走
export const OG_IMAGE = OG_DEFAULT_IMAGE.src
/**
 * 一頁一個語系的分享圖網址。頁設定的 ogImages 依語系寫（{ 'zh-tw': { src, width, height } }）時用那張，圖上可以有那個語系的字；
 * 沒寫到的頁和語系照舊用共用的 OG_IMAGE。alt 照舊是各頁訊息檔的 meta.ogImageAlt
 * @param {{ ogImages?: Record<string, { src: string }> }} [page]
 * @param {string} [code]
 */
export function ogImageFor(page, code = '') {
  const src = page?.ogImages?.[code]?.src
  if (!src) return OG_IMAGE
  return src.startsWith('/') ? `${SITE_URL}${src}` : src
}
// 根語系與 x-default 只能是有語言標示字串的語系（inChinese、inEnglish）：別的工具與全站首頁退到它們時才標得出語言（主站首頁規格 F.2）
export const ANCHOR_LOCALES = Object.keys(LOCALE_MARK_KEYS)
// tool.config.mjs 的 card（主站首頁規格 F.2）：工具卡的圖是 ghost（對到 shared/brand/ghost/s-spot<N>.webp）或
// mark（這支工具自己的站徽，相對於 public/ 的路徑，340 × 340 透明 WebP）剛好一個；keywords 給部落格 ⌘K 多比對，不翻譯
export const CARD_FIELDS = ['ghost', 'mark', 'images', 'keywords', 'listed']
// 介紹區塊的圖（主站首頁規格 F.2）：.webp 的完整網址，放在 img.casper.tw/<slug>/ 或這支工具網址底下（site-data.mjs 再對 slug 與線上尺寸）
export const CARD_IMAGE_SRC = /^https:\/\/(?:img\.casper\.tw|www\.casper\.tw)\/[a-z0-9][a-z0-9-]*\/[a-z0-9][a-z0-9._/-]*\.webp$/
export const CARD_GHOSTS = ['spot1', 'spot2', 'spot3', 'spot4']
export const MAX_CARD_KEYWORDS = 8
// messages/tool/<code>.json 的 summary（一句用途）長度預算：超過只警告。中日韓算寬度（全形 2），拉丁字母算字元數
export const SUMMARY_BUDGET = {
  Hant: { unit: 'width', max: 24 }, Hans: { unit: 'width', max: 24 }, Jpan: { unit: 'width', max: 24 }, Kore: { unit: 'width', max: 24 },
  Latn: { unit: 'chars', max: 48 },
}
const HAN = /\p{Script=Han}/u
const SLUG_RE = /^[a-z0-9]+(-[a-z0-9]+)*$/
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/
const REVIEWED = ['ok', 'outdated']

export const messagesFile = (id, code) => `${MESSAGES_DIR}/${id}/${code}.json`

/** 預設的讀檔：相對於專案根目錄，不存在回 null */
export function makeReadJson(root = ROOT) {
  return (rel) => {
    const file = join(root, rel)
    return existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : null
  }
}

const stripMeta = (obj) => {
  if (!obj) return {}
  const { $meta, ...rest } = obj
  return rest
}

/**
 * 決定這次建置的階段。CS_STAGE 只接受 preview（本機看未審語系）；skeleton 與 live 一律由 tool.config.mjs 的 stage 決定，
 * 上線開關只有一個地方（SEO 掃描第 12 條）。
 */
export function resolveStage(config, env = process.env) {
  const fromEnv = env.CS_STAGE
  if (fromEnv !== undefined && fromEnv !== '') {
    if (fromEnv !== 'preview') throw new Error(`CS_STAGE 只能是 preview（skeleton、live 請改 tool.config.mjs 的 stage）：${fromEnv}`)
    return 'preview'
  }
  if (config.stage !== 'skeleton' && config.stage !== 'live') throw new Error(`tool.config.mjs 的 stage 只能是 skeleton 或 live：${config.stage}`)
  return config.stage
}

/**
 * tool.config.mjs 的格式與 B.1、B.2 的規則（含 J31 超集合）、card（主站首頁規格 F.2）；回錯誤訊息陣列。
 * registry 是 src/shared/shell/i18n/reviewers.json 的內容（buildPlan 讀檔傳進來）：給了就驗同一個 id 的 native 兩處相同（I.4）
 */
export function validateConfig(config, { registry = null } = {}) {
  const errors = []
  const err = (m) => errors.push(m)
  const known = (c) => typeof c === 'string' && c in LOCALE
  if (!SLUG_RE.test(config.slug ?? '')) err(`slug 只能用小寫 a-z、0-9 與單一連字號：${config.slug}`)
  if (!['skeleton', 'live'].includes(config.stage)) err(`stage 只能是 skeleton 或 live：${config.stage}`)
  if (!Array.isArray(config.locales) || !config.locales.length) err('locales 至少要有一個語系')
  const locales = Array.isArray(config.locales) ? config.locales : []
  const preview = config.previewLocales ?? []
  if (!Array.isArray(preview)) err('previewLocales 要是陣列')
  for (const c of [...locales, ...(Array.isArray(preview) ? preview : [])]) if (!known(c)) err(`登錄表沒有這個語系：${c}`)
  if (new Set(locales).size !== locales.length) err('locales 有重複的語系')
  for (const c of Array.isArray(preview) ? preview : []) if (locales.includes(c)) err(`${c} 同時在 locales 與 previewLocales`)
  for (const k of ['rootLocale', 'sourceLocale', 'xDefaultLocale']) {
    if (!locales.includes(config[k])) err(`${k}（${config[k]}）要在 locales 裡`)
  }
  for (const k of ['rootLocale', 'xDefaultLocale']) {
    if (!ANCHOR_LOCALES.includes(config[k])) {
      err(`${k} 只能是 ${ANCHOR_LOCALES.join(' 或 ')}（${config[k]}）：別的工具與全站首頁退到這個語系時，語言標示只有 ${ANCHOR_LOCALES.map((c) => LOCALE_MARK_KEYS[c]).join('、')}`)
    }
  }
  errors.push(...cardFieldProblems(config.card))
  const pages = Array.isArray(config.pages) ? config.pages : []
  // 站徽跟子頁、語系資料夾共用 /<slug>/ 底下的網址：站徽放在資料夾裡時，資料夾跟子頁第一段的規則相同
  // （不能是子頁的第一段、語系代碼、長得像語系代碼、保留字），否則會被 audit J3、根語系的 301 或 postbuild 寫的檔撞到
  const mark = config.card?.mark
  const markTop = typeof mark === 'string' && mark.includes('/') ? mark.split('/')[0] : null
  if (markTop) {
    if (pages.some((p) => typeof p?.path === 'string' && p.path.split('/')[0] === markTop)) err(`card.mark（${mark}）的第一段 ${markTop} 跟子頁的網址撞到`)
    if (isLocaleLikeSegment(markTop) || markTop in LOCALE) err(`card.mark（${mark}）的第一段 ${markTop} 是語系代碼或長得像語系代碼，會跟語系資料夾撞網址（建議放 brand/）`)
    if (RESERVED_SEGMENTS.includes(markTop)) err(`card.mark（${mark}）的第一段 ${markTop} 是保留字（建議放 brand/）`)
  }
  if (!pages.length) err('pages 至少要有首頁')
  const ids = new Set()
  const paths = new Set()
  for (const p of pages) {
    const where = `pages[${p.id}]`
    if (!SLUG_RE.test(p.id ?? '')) err(`${where}：id 只能用小寫 a-z、0-9 與連字號`)
    if (p.id === TOOL_FILE || p.id === NOT_FOUND_PAGE) err(`${where}：id ${p.id} 保留給訊息檔與 404`)
    if (ids.has(p.id)) err(`${where}：id 重複`)
    ids.add(p.id)
    if (p.path !== '') {
      if (typeof p.path !== 'string' || !/^([a-z0-9]+(-[a-z0-9]+)*\/)+$/.test(p.path)) err(`${where}：path 要是 '' 或 'about/' 這種小寫、以 / 結尾的路徑`)
      const first = String(p.path).split('/')[0]
      if (isLocaleLikeSegment(first)) err(`${where}：子頁第一段 ${first} 長得像語系代碼（2 個字母、xx-xx、xx-xxxx），之後加語系會撞網址`)
      if (RESERVED_SEGMENTS.includes(first) || first in LOCALE) err(`${where}：子頁第一段 ${first} 是保留字`)
    }
    if (paths.has(p.path)) err(`${where}：path 重複`)
    paths.add(p.path)
    if (!PAGE_TYPES.includes(p.type)) err(`${where}：type 要是 site.mjs 認得的頁型：${p.type}`)
    if (!SCHEMAS.includes(p.schema)) err(`${where}：schema 只能是 ${SCHEMAS.join('、')}`)
    if (p.path === '' && p.schema !== 'WebApplication') err(`${where}：首頁的 schema 要是 WebApplication`)
    if (p.path !== '' && p.schema === 'WebApplication') err(`${where}：只有首頁用 WebApplication`)
    if (!['index', 'never'].includes(p.indexing)) err(`${where}：indexing 只能是 index 或 never`)
    if (p.path === '' && p.indexing !== 'index') err(`${where}：首頁一定要 indexing: 'index'`)
    if (typeof p.component !== 'string' || !p.component.endsWith('.vue')) err(`${where}：component 要是 .vue 的路徑`)
    // ads（這支工具加的頁面選項）：不寫等於 true；false 時這一頁不載 Auto ads 的 loader（新頁先不放廣告，工作台原則 review-new-page）
    if (p.ads !== undefined && typeof p.ads !== 'boolean') err(`${where}：ads 要是 true 或 false`)
    // siteNameInTitle（這支工具加的頁面選項，titleHasSiteName）：不寫等於 true；false 時 brandInTitle 也要是 false，不然兩個設定互相矛盾
    if (p.siteNameInTitle !== undefined && typeof p.siteNameInTitle !== 'boolean') err(`${where}：siteNameInTitle 要是 true 或 false`)
    if (p.siteNameInTitle === false && p.brandInTitle) err(`${where}：siteNameInTitle 是 false（title 不接站名）時 brandInTitle 要是 false`)
    if (p.locales !== '*') {
      if (!Array.isArray(p.locales)) err(`${where}：locales 要是 '*' 或語系陣列`)
      else {
        for (const c of p.locales) if (!known(c)) err(`${where}：登錄表沒有這個語系：${c}`)
        // J31：rootLocale 是超集合，x-default 與語言切換的退路才永遠指得到存在的網址
        if (!p.locales.includes(config.rootLocale)) err(`${where}：locales 一定要包含 rootLocale ${config.rootLocale}（超集合規則）`)
      }
    }
  }
  if (pages.filter((p) => p.path === '').length !== 1) err('pages 要剛好有一個首頁（path: \'\'）')
  for (const p of pages) errors.push(...messagesFromProblems(p, pages))
  const reviewers = config.reviewers ?? {}
  for (const [code, list] of Object.entries(reviewers)) {
    if (!known(code)) err(`reviewers：登錄表沒有這個語系：${code}`)
    if (!Array.isArray(list)) { err(`reviewers.${code} 要是陣列`); continue }
    for (const r of list) {
      if (!/^[a-z0-9][a-z0-9-]*$/.test(r?.id ?? '')) err(`reviewers.${code}：id 只能用小寫英數與連字號（不寫真名）`)
      if (typeof r?.native !== 'boolean') err(`reviewers.${code}.${r?.id}：native 要是 true 或 false`)
    }
  }
  if (registry) errors.push(...registryProblems(registry).map((m) => `${REVIEWERS_FILE}：${m}`))
  const lists = Object.fromEntries(Object.entries(reviewers).filter(([, list]) => Array.isArray(list)))
  errors.push(...reviewerConflicts(lists, registry, 'tool.config.mjs 的 reviewers'))
  for (const [i, w] of (config.i18nWaivers ?? []).entries()) {
    if (!w || !ids.has(w.page) && w.page !== TOOL_FILE) err(`i18nWaivers[${i}]：page 要是 pages 的 id 或 tool`)
    if (!known(w?.locale)) err(`i18nWaivers[${i}]：locale 不認得`)
    if (!Array.isArray(w?.keys) || !w.keys.length) err(`i18nWaivers[${i}]：keys 至少一個`)
    if (!DATE_RE.test(w?.until ?? '')) err(`i18nWaivers[${i}]：until 要是 YYYY-MM-DD`)
    if (!w?.reason) err(`i18nWaivers[${i}]：要寫 reason`)
  }
  for (const [i, r] of (config.retired ?? []).entries()) {
    for (const k of ['from', 'to']) {
      if (!/^\/([a-z0-9-]+\/)*$/.test(r?.[k] ?? '')) err(`retired[${i}].${k} 要是 /de/about/ 這種小寫、/ 開頭結尾、不含 slug 的路徑`)
    }
  }
  return errors
}

// 每頁自己的字，不能從別頁帶（messagesFrom）：head、麵包屑、說明都要是這一頁的
export const OWN_MESSAGE_KEYS = ['$meta', 'meta', 'h1', 'lead', 'nav', 'sections']
const MESSAGE_NS_RE = /^[a-z][a-zA-Z0-9]*$/

/**
 * messagesFrom（抽獎大師加的頁面選項）：{ page: 另一頁的 id, keys: [最上層命名空間…] }。這一頁的訊息除了自己的檔，再帶上那一頁
 * 同語系訊息檔的這幾個最上層命名空間（留言抽獎頁用首頁那套抽獎：prizes、draw、results、host、projector、session），
 * 同一份字不在兩個檔各寫一份。審稿跟著原本的檔（那幾個 key 的狀態也算進這一頁的狀態），自己的檔不能有同名的最上層 key。
 * 回錯誤訊息陣列
 */
export function messagesFromProblems(page, pages) {
  const m = page?.messagesFrom
  if (m === undefined) return []
  const where = `pages[${page.id}].messagesFrom`
  if (!m || typeof m !== 'object' || Array.isArray(m)) return [`${where} 要是 { page, keys }`]
  const out = []
  const from = pages.find((p) => p.id === m.page)
  if (!from) out.push(`${where}.page 要是 pages 裡另一頁的 id：${m.page}`)
  else if (from.id === page.id) out.push(`${where}.page 不能是自己`)
  else {
    if (from.messagesFrom !== undefined) out.push(`${where}.page（${from.id}）自己也有 messagesFrom，不能接力`)
    const covered = from.locales === '*'
      || (Array.isArray(page.locales) && Array.isArray(from.locales) && page.locales.every((c) => from.locales.includes(c)))
    if (!covered) out.push(`${where}.page（${from.id}）的 locales 要涵蓋這一頁的每個語系`)
  }
  const keys = Array.isArray(m.keys) ? m.keys : []
  if (!keys.length) out.push(`${where}.keys 至少要有一個最上層命名空間`)
  for (const k of keys) {
    if (typeof k !== 'string' || !MESSAGE_NS_RE.test(k)) out.push(`${where}.keys 要是小駝峰的最上層 key（不含 .）：${JSON.stringify(k)}`)
    else if (OWN_MESSAGE_KEYS.includes(k)) out.push(`${where}.keys 不能有 ${k}：每頁自己的字不從別頁帶`)
  }
  if (new Set(keys).size !== keys.length) out.push(`${where}.keys 有重複`)
  for (const k of Object.keys(m)) if (!['page', 'keys'].includes(k)) out.push(`${where} 有不認得的欄位 ${k}`)
  return out
}

/** messagesFrom 帶來的那幾個命名空間（沒有就是 {}）；load(id, code) 讀訊息檔 */
function borrowedMessages(page, code, load) {
  const m = page.messagesFrom
  if (!m) return {}
  const src = load(m.page, code) ?? {}
  return Object.fromEntries(m.keys.filter((k) => k in src).map((k) => [k, src[k]]))
}

/**
 * card：{ ghost: 'spot1' 到 'spot4' 或 mark: 'brand/card-340.webp'（二選一）, keywords: 0 到 8 個中文字串, listed?: boolean（預設 true） }。
 * 回錯誤訊息陣列。mark 的檔案在不在 public/ 由 card.mjs 檢查（這裡不讀檔）
 */
export function cardFieldProblems(card) {
  if (!card || typeof card !== 'object' || Array.isArray(card)) return ['card 要是 { ghost 或 mark, keywords, listed }（全站工具清單的卡片）']
  const out = []
  for (const k of Object.keys(card)) if (!CARD_FIELDS.includes(k)) out.push(`card 有不認得的欄位 ${k}`)
  const hasGhost = card.ghost !== undefined
  const hasMark = card.mark !== undefined
  if (hasGhost && hasMark) out.push('card.ghost 與 card.mark 只能有一個（小幽靈或這支工具自己的站徽）')
  else if (!hasGhost && !hasMark) out.push(`card 要有 ghost（${CARD_GHOSTS.join('、')}）或 mark（public/ 底下的站徽，340 × 340 透明 WebP）其中一個`)
  if (hasGhost && !CARD_GHOSTS.includes(card.ghost)) out.push(`card.ghost 要是 ${CARD_GHOSTS.join('、')} 其中一個：${card.ghost}`)
  if (hasMark && (typeof card.mark !== 'string' || !TOOL_MARK_PATH.test(card.mark))) {
    out.push(`card.mark 要是相對於 public/ 的 .webp 路徑，例如 brand/card-340.webp（小寫英數字與 . _ -，不以 / 開頭）：${JSON.stringify(card.mark)}`)
  }
  const keywords = card.keywords ?? []
  if (!Array.isArray(keywords)) out.push('card.keywords 要是陣列')
  else {
    if (keywords.length > MAX_CARD_KEYWORDS) out.push(`card.keywords 最多 ${MAX_CARD_KEYWORDS} 個（現在 ${keywords.length} 個）`)
    for (const w of keywords) {
      if (typeof w !== 'string' || !w.trim() || !HAN.test(w)) out.push(`card.keywords 每一個都要是非空的中文字串（給部落格 ⌘K 比對，不翻譯）：${JSON.stringify(w)}`)
    }
    if (new Set(keywords).size !== keywords.length) out.push('card.keywords 有重複')
  }
  if (card.listed !== undefined && typeof card.listed !== 'boolean') out.push('card.listed 要是 true 或 false')
  if (card.images !== undefined) out.push(...cardImagesProblems(card.images))
  return out
}

/** card.images（介紹區塊的圖，images[0] 是主圖）：1 到 5 張 { src, width, height }，寬高是 1 到 2000 的整數。回錯誤訊息陣列 */
export function cardImagesProblems(images) {
  const L = TOOL_FEATURE_LIMITS
  if (!Array.isArray(images) || images.length < L.imagesMin || images.length > L.imagesMax) {
    return [`card.images 要是 ${L.imagesMin} 到 ${L.imagesMax} 張圖的陣列（images[0] 是主圖），沒有圖就整個拿掉`]
  }
  const out = []
  images.forEach((im, i) => {
    const at = `card.images[${i}]`
    if (!im || typeof im !== 'object' || Array.isArray(im)) { out.push(`${at} 要是 { src, width, height }`); return }
    const extra = Object.keys(im).filter((k) => !['src', 'width', 'height'].includes(k))
    if (extra.length) out.push(`${at} 只能有 src、width、height，多了 ${extra.join('、')}`)
    if (typeof im.src !== 'string' || !CARD_IMAGE_SRC.test(im.src)) out.push(`${at}.src 要是 https://img.casper.tw/<slug>/… 或 https://www.casper.tw/<slug>/… 的 .webp：${JSON.stringify(im.src)}`)
    for (const k of ['width', 'height']) {
      if (!Number.isInteger(im[k]) || im[k] < 1 || im[k] > L.imageSideMax) out.push(`${at}.${k} 要是 1 到 ${L.imageSideMax} 的整數（像素）：${JSON.stringify(im[k])}`)
    }
  })
  if (new Set(images.map((im) => im?.src)).size !== images.length) out.push('card.images 有重複的 src')
  return out
}

/** 這支工具會不會出現在全站工具清單：tool.config.mjs 的 stage 是 live（不看 CS_STAGE）、card.listed 不是 false */
export const isListedLive = (config) => config.stage === 'live' && config.card?.listed !== false

/** messages/tool/<code>.json 的 summary：必填、不能跟 name 相同；超過長度預算只警告。回 { errors, warnings } */
export function summaryProblems(code, tool) {
  const errors = []
  const warnings = []
  const s = tool?.summary
  if (typeof s !== 'string' || !s.trim()) {
    errors.push(`${code} 的 tool 訊息檔缺 summary（一句用途，全站工具清單用）`)
    return { errors, warnings }
  }
  if (s === tool.name) errors.push(`${code} 的 tool 訊息檔 summary 跟 name 相同，要寫一句用途`)
  const budget = SUMMARY_BUDGET[getLocale(code).script]
  if (budget && measure(s, budget.unit) > budget.max) warnings.push(`${code} 的 tool summary 長度 ${measure(s, budget.unit)} 超過 ${budget.max}（${budget.unit}）`)
  return { errors, warnings }
}

/**
 * messages/tool/<code>.json 的介紹區塊 feature（主站首頁規格 F.2，外語全站首頁的大區塊）：intro、highlights、cta 三個一起寫或都不寫；
 * intro 一段、highlights 2 到 4 條、cta 按鈕字，各有字數上限（TOOL_FEATURE_LIMITS，跟 site-data.mjs 同一套）。回錯誤訊息陣列
 */
export function featureProblems(code, tool) {
  const f = tool?.feature
  if (f === undefined) return []
  const where = `${code} 的 tool 訊息檔 feature`
  if (!f || typeof f !== 'object' || Array.isArray(f)) return [`${where} 要是 { intro, highlights, cta }`]
  const L = TOOL_FEATURE_LIMITS
  const out = []
  const missing = TOOL_FEATURE_LOCALE_KEYS.filter((k) => !(k in f))
  if (missing.length) out.push(`${where} 缺 ${missing.join('、')}（intro、highlights、cta 三個一起寫）`)
  const extra = Object.keys(f).filter((k) => !TOOL_FEATURE_LOCALE_KEYS.includes(k))
  if (extra.length) out.push(`${where} 有不認得的欄位 ${extra.join('、')}`)
  const text = (v, max, at) => {
    if (typeof v !== 'string' || !v.trim()) return out.push(`${where}.${at} 要是非空字串`)
    if (/[\r\n]/.test(v)) return out.push(`${where}.${at} 不能換行`)
    if ([...v].length > max) out.push(`${where}.${at} ${[...v].length} 字，上限 ${max} 字`)
  }
  if ('intro' in f) text(f.intro, L.introMax, 'intro')
  if ('cta' in f) text(f.cta, L.ctaMax, 'cta')
  if ('highlights' in f) {
    const hs = f.highlights
    if (!Array.isArray(hs) || hs.length < L.highlightsMin || hs.length > L.highlightsMax) out.push(`${where}.highlights 要是 ${L.highlightsMin} 到 ${L.highlightsMax} 條的陣列`)
    else {
      hs.forEach((h, i) => text(h, L.highlightMax, `highlights[${i}]`))
      if (new Set(hs).size !== hs.length) out.push(`${where}.highlights 有重複`)
    }
  }
  return out
}

/**
 * tools.json 的內容整理成 { siteHomes, tools }，缺檔（null）當成沒有工具。
 * 格式不對的部分回在 problems 裡（plan 當成錯誤），那時整份當成沒有工具，頁尾不會連到錯的地方
 */
export function toolsIndexOf(raw) {
  const empty = { index: { siteHomes: [], tools: [] }, problems: [] }
  if (raw === null || raw === undefined) return empty
  const problems = []
  const where = TOOLS_INDEX_FILE
  if (typeof raw !== 'object' || Array.isArray(raw)) return { ...empty, problems: [`${where} 要是物件`] }
  const siteHomes = raw.siteHomes ?? []
  const tools = raw.tools ?? []
  if (!Array.isArray(siteHomes)) problems.push(`${where} 的 siteHomes 要是陣列`)
  else for (const c of siteHomes) if (!(c in LOCALE) || BLOG_LOCALES.includes(c)) problems.push(`${where} 的 siteHomes 有不認得或不該列的語系 ${c}`)
  if (!Array.isArray(tools)) problems.push(`${where} 的 tools 要是陣列`)
  else {
    for (const t of tools) {
      const codes = Object.keys(t?.locales ?? {})
      if (!SLUG_RE.test(t?.slug ?? '')) problems.push(`${where} 有 slug 不對的工具：${t?.slug}`)
      if (!codes.length) problems.push(`${where} 的 ${t?.slug} 沒有任何語系`)
      for (const c of codes) {
        const l = t.locales[c]
        if (!(c in LOCALE)) problems.push(`${where} 的 ${t.slug} 有登錄表以外的語系 ${c}`)
        else if (typeof l?.url !== 'string' || typeof l?.name !== 'string' || !l.name) problems.push(`${where} 的 ${t.slug}.${c} 要有 url 與 name`)
      }
      for (const k of ['rootLocale', 'xDefaultLocale']) if (!ANCHOR_LOCALES.includes(t?.[k])) problems.push(`${where} 的 ${t?.slug} 的 ${k} 只能是 ${ANCHOR_LOCALES.join(' 或 ')}`)
    }
  }
  if (problems.length) return { ...empty, problems }
  return { index: { siteHomes: [...siteHomes], tools: [...tools] }, problems }
}

/** card.mark 的完整網址：https://www.casper.tw/<slug>/<mark>（public/ 的檔案由 Vite 原樣放在 /<slug>/ 底下）；沒有 mark 回 null */
export const cardMarkUrl = (config) => (typeof config.card?.mark === 'string' ? `${SITE_URL}/${config.slug}/${config.card.mark}` : null)

/**
 * 這支工具自己在 tools.json 的那一筆（F.5 的形狀），用這次的 plan 重算：locales 是 homeLocales 裡、也在 config.locales 的語系
 * （不含 previewLocales），name、summary 取 messages/tool/<code>.json。toolOf(code) 回那個語系的 tool 訊息檔
 */
export function selfToolEntry(config, homeLocales, toolOf) {
  const codes = sortCodes([...homeLocales].filter((c) => config.locales.includes(c)))
  return {
    slug: config.slug,
    rootLocale: config.rootLocale,
    xDefaultLocale: config.xDefaultLocale,
    shell: 'shared',
    ...(config.card?.mark !== undefined ? { mark: cardMarkUrl(config) } : { ghost: config.card?.ghost ?? null }),
    // 介紹區塊（F.2）：圖是工具層級（card.images），字是各語系 tool 訊息檔的 feature；只有寫了 feature 的語系有 intro、highlights、cta
    ...(config.card?.images !== undefined ? { images: config.card.images.map(({ src, width, height }) => ({ src, width, height })) } : {}),
    keywords: [...(config.card?.keywords ?? [])],
    locales: Object.fromEntries(codes.map((c) => {
      const t = toolOf(c) ?? {}
      const f = t.feature
      const feature = f && typeof f.intro === 'string' ? { intro: f.intro, highlights: [...(f.highlights ?? [])], cta: f.cta } : {}
      return [c, { url: pageUrl(config, c, ''), name: t.name ?? '', summary: t.summary ?? '', ...feature }]
    })),
  }
}

/**
 * 頁尾工具組用的工具清單（G.6）：live、listed 時自己那一筆一律換成 selfToolEntry() 重算的（原本沒有就補在最後），
 * 不用 tools.json 裡可能過期的那筆；不是 live 或 listed: false 時清單裡不放自己
 */
export function toolsWithSelf(config, index, homeLocales, toolOf) {
  const tools = index.tools ?? []
  const self = isListedLive(config) ? selfToolEntry(config, homeLocales, toolOf) : null
  if (!self || !Object.keys(self.locales).length) return tools.filter((t) => t.slug !== config.slug)
  if (!tools.some((t) => t.slug === config.slug)) return [...tools, self]
  return tools.map((t) => (t.slug === config.slug ? self : t))
}

/** 這次建置要處理的語系：preview 是 locales 加 previewLocales，其他階段只有 locales；照 LOCALES 排序 */
export function buildLocalesFor(config, stage) {
  return sortCodes(stage === 'preview' ? [...config.locales, ...(config.previewLocales ?? [])] : config.locales)
}

/** 一頁打算有哪些語系（B.3 第 1 份資料），已跟這次建置的語系取交集 */
export function intendedLocales(page, buildLocales) {
  return page.locales === '*' ? [...buildLocales] : buildLocales.filter((c) => page.locales.includes(c))
}

/** 這個 key 有沒有未過期的豁免（I.5）：until 不早於今天、不晚於今天加 30 天 */
export function waived(config, pageId, code, key, today) {
  return isWaived(config.i18nWaivers ?? [], pageId, code, key, today)
}

/** C.12：不是正本，而且這頁與 tool 檔所有審稿紀錄的 by 都是 native: true 的審稿人（至少要有一筆紀錄） */
export function showReviewedNote(config, code, files) {
  if (code === config.sourceLocale) return false
  const natives = new Set((config.reviewers?.[code] ?? []).filter((r) => r.native && !isAiReviewer(r.id)).map((r) => r.id))
  const bys = files.flatMap((f) => Object.values(f?.$meta?.review ?? {}).map((r) => r?.by))
  return bys.length > 0 && bys.every((by) => natives.has(by))
}

/**
 * 頁面 title 接不接站名尾巴（C.2 加上這支工具的例外）。範本規則：brand 是 zh 的語系一律接「｜卡斯伯工具」，其他語系看
 * brandInTitle。抽獎大師多一個頁面選項 siteNameInTitle: false：那一頁每個語系都不接，title 就是 meta.title 原樣
 * （站長 2026-12-02「卡斯伯工具可以省略」，Neon 定的 7 頁都不接，workspace 的 docs/research/2026-12-01-lottery-tool/copy/title/final.json）。
 * plan 算 title 與 audit J12 都用這一個函式，兩邊不會各說各話。page 是 null（404）時照範本規則
 */
export function titleHasSiteName(page, code) {
  if (page?.siteNameInTitle === false) return false
  return getLocale(code).brand === 'zh' || !!page?.brandInTitle
}

/** 頁面的完整 title：照 titleHasSiteName 決定接不接站名尾巴 */
export function pageTitle(title, code, page) {
  return titleHasSiteName(page, code) ? titleWithBrand(title, code, true) : title
}

/**
 * 404 的 title：tool.config.mjs 的 toolBrand（brand.mjs 的 TOOL_BRAND）有值時尾巴換成這個語系的工具名（訊息檔 tool.name，
 * 站長 2026-12-03「站名直接叫做抽獎大師」，做法照背景音樂站的 titleFor），沒有或 null 時是 shared 的 titleWithBrand（全站站名）。
 * 加不加尾巴照範本：brand 'zh' 的語系加，其他不加。audit J24 用同一支。各頁的 title 照 pageTitle（都不接站名），J12 不變
 * @param {string} title 外殼字串 notFound.title
 * @param {string} code
 * @param {string} toolName 這個語系的 tool.name
 * @param {import('../../src/components/brand.mjs').ToolBrandConfig | null} [toolBrand]
 */
export function notFoundTitle(title, code, toolName, toolBrand = null) {
  if (!toolBrand || !toolName) return titleWithBrand(title, code, false)
  const l = getLocale(code)
  return l.brand === 'zh' ? `${title}${l.titleSeparator}${toolName}` : title
}

/** routePath：router 用、不帶 slug、不帶尾斜線（根語系首頁是 /） */
export function routePathOf(config, code, pagePath) {
  const tail = pagePath.replace(/\/$/, '')
  if (code === config.rootLocale) return `/${tail}`
  return tail ? `/${code}/${tail}` : `/${code}`
}

/** 資產根目錄底下的 html 檔（dirStyle: 'nested'） */
export const fileOfPath = (path) => `${path.replace(/^\//, '')}index.html`

const fail = (list, m) => { list.push(m) }

/**
 * @returns {{ slug, stage, single, rootLocale, sourceLocale, xDefaultLocale, locales, previewLocales, buildLocales, prefixedLocales,
 *   entries, notFound, routePaths, byRoute, byFile, published, states, warnings, errors, shellStates, toolsIndex }}
 * toolsIndex 是這次用的 tools.json（{ siteHomes, tools }），tools 已經照 toolsWithSelf() 換好自己那一筆
 */
export function buildPlan(config, {
  env = process.env,
  stage: stageOpt,
  readJson = makeReadJson(),
  today = todayUtc(),
  // 測試用：法務頁對照與英文站名可以換掉，預設讀 shared 的正本
  legal = { pages: LEGAL_PAGES, decisions: LEGAL_DECISIONS },
  siteNameEn = SITE_NAME_EN,
} = {}) {
  const errors = []
  const warnings = []
  let stage
  try {
    stage = stageOpt ?? resolveStage(config, env)
  } catch (e) {
    errors.push(e.message)
    stage = config.stage === 'live' ? 'live' : 'skeleton'
  }
  if (!STAGES.includes(stage)) errors.push(`未知的 stage：${stage}`)
  errors.push(...validateConfig(config, { registry: readJson(REVIEWERS_FILE) }))
  const empty = {
    slug: config.slug, stage, single: false, rootLocale: config.rootLocale, sourceLocale: config.sourceLocale,
    xDefaultLocale: config.xDefaultLocale, locales: config.locales, previewLocales: config.previewLocales ?? [],
    buildLocales: [], prefixedLocales: [], entries: [], notFound: [], routePaths: [], byRoute: {}, byFile: {},
    published: {}, states: [], shellStates: {}, toolsIndex: { siteHomes: [], tools: [] }, warnings, errors,
  }
  if (errors.length) return empty

  // J34：preview 只在本機。Workers Builds 預設注入 CI=true、WORKERS_CI=1
  if (stage === 'preview' && (env.WORKERS_CI === '1' || env.CI === 'true')) {
    errors.push('CS_STAGE=preview 不能在 CI 或 Workers Builds 建置：preview 含未審的語系，只在本機看')
  }

  const single = isSingleLocale(config)
  // B.1：previewLocales 不是空的就不算單語工具，skeleton 與 live 的產物也跟著變成多語（hreflang、_redirects 別名、
  // GA4 的 page_locale、根語系要審稿）。已上線的單語工具要先把根語系審過，再開 previewLocales（AGENTS.md 的「stage：唯一的上線開關」）
  if (config.locales.length === 1 && (config.previewLocales ?? []).length && stage !== 'preview') {
    warnings.push(`locales 只有 ${config.locales[0]}，但 previewLocales 不是空的：這次 ${stage} 建置照多語工具處理（hreflang、_redirects 別名、page_locale${stage === 'live' ? '、根語系要審過' : '、根語系未審就不載廣告'}）。還沒準備好就先清空 previewLocales`)
  }
  const buildLocales = buildLocalesFor(config, stage)
  // 這支工具自己的品牌（tool.config.mjs 的 toolBrand，正本是 src/components/brand.mjs 的 TOOL_BRAND）：沒有或 null 時分頁圖示、
  // 404 的 title 尾巴照全站；有值時分頁圖示看 favicon、appleTouchIcon（scripts/head/inject.mjs 輸出），404 的尾巴是工具名（notFoundTitle）
  const toolBrand = config.toolBrand ?? null
  const icons = { favicon: toolBrand?.favicon ?? null, appleTouchIcon: toolBrand?.appleTouchIcon ?? null }
  const home = config.pages.find((p) => p.path === '')
  const shellReview = readJson(SHELL_REVIEW_FILE) ?? { review: {}, rebases: [] }
  const shellStates = Object.fromEntries(buildLocales.map((c) => {
    const keys = shellKeyStates(c, shellReview)
    return [c, { state: worstState(Object.values(keys)), keys }]
  }))

  // 讀全部會用到的訊息檔
  const files = new Map()
  const load = (id, code) => {
    const k = `${id}/${code}`
    if (!files.has(k)) files.set(k, readJson(messagesFile(id, code)))
    return files.get(k)
  }
  const sourceOf = (id) => load(id, config.sourceLocale)

  // 每個「頁 × 語系」的狀態與要不要產生（B.3）
  const states = []
  for (const page of config.pages) {
    for (const code of intendedLocales(page, buildLocales)) {
      const msg = load(page.id, code)
      const tool = load(TOOL_FILE, code)
      const row = { page: page.id, locale: code, exists: !!msg && !!tool, state: null, generate: false, reason: '' }
      states.push(row)
      if (!msg) { row.reason = `缺 ${messagesFile(page.id, code)}`; continue }
      if (!tool) { row.reason = `缺 ${messagesFile(TOOL_FILE, code)}`; continue }
      // messagesFrom：帶來的那幾個命名空間的審稿狀態也算進這一頁（審稿紀錄在原本那個檔）
      const from = page.messagesFrom
      const fromMsg = from ? load(from.page, code) : null
      if (from && !fromMsg) { row.exists = false; row.reason = `缺 ${messagesFile(from.page, code)}（messagesFrom）`; continue }
      const borrowedStates = from
        ? Object.entries(fileKeyStates(fromMsg, sourceOf(from.page), code, config.sourceLocale))
          .filter(([k]) => from.keys.some((ns) => k === ns || k.startsWith(`${ns}.`))).map(([, s]) => s)
        : []
      const pageStates = fileKeyStates(msg, sourceOf(page.id), code, config.sourceLocale)
      const toolStates = fileKeyStates(tool, sourceOf(TOOL_FILE), code, config.sourceLocale)
      row.keyStates = { page: pageStates, tool: toolStates }
      row.state = worstState([...Object.values(pageStates), ...Object.values(toolStates), ...borrowedStates, shellStates[code].state])
      row.firstReviewedAt = msg.$meta?.firstReviewedAt ?? null
      if (single || stage === 'preview') {
        row.generate = true
        row.reason = single ? '單語工具：訊息檔存在就產生' : 'preview：草稿也產生'
      } else if (code === config.rootLocale && stage === 'skeleton') {
        row.generate = true
        row.reason = REVIEWED.includes(row.state) ? '已審' : '骨架期的根語系草稿'
      } else if (REVIEWED.includes(row.state)) {
        row.generate = true
        row.reason = '已審'
      } else if (row.firstReviewedAt) {
        errors.push(`${page.id} × ${code} 曾經審過（firstReviewedAt ${row.firstReviewedAt}），現在有未審的字串：重新蓋章，或照 B.6 寫進 retired 再拿掉`)
        row.reason = '曾審過、現在未審'
      } else {
        row.reason = '未審，不產生'
        warnings.push(`${page.id} × ${code} 還沒審過，這次不產生`)
      }
    }
  }
  const rowOf = (id, code) => states.find((r) => r.page === id && r.locale === code)

  // 根語系的首頁一定要有；某語系的首頁沒產生，該語系其他頁也不產生（語言切換的退路是語系首頁）；
  // 某頁的根語系版沒產生，其他語系版也不產生（超集合規則）
  const rootHome = rowOf(home.id, config.rootLocale)
  if (!rootHome?.generate) errors.push(`根語系 ${config.rootLocale} 的首頁沒有產生：${rootHome?.reason ?? '缺訊息檔'}`)
  for (const row of states) {
    if (!row.generate) continue
    if (row.locale !== config.rootLocale && !rowOf(home.id, row.locale)?.generate) {
      row.generate = false
      row.reason = `${row.locale} 的首頁沒有產生`
      warnings.push(`${row.page} × ${row.locale}：${row.locale} 的首頁沒有產生，這頁也不產生`)
    } else if (row.locale !== config.rootLocale && !rowOf(row.page, config.rootLocale)?.generate) {
      row.generate = false
      row.reason = `根語系 ${config.rootLocale} 版沒有產生`
      warnings.push(`${row.page} × ${row.locale}：根語系版沒有產生，這頁也不產生`)
    }
  }

  const published = Object.fromEntries(config.pages.map((p) => [p.id, sortCodes(states.filter((r) => r.page === p.id && r.generate).map((r) => r.locale))]))
  const prefixedLocales = sortCodes(published[home.id].filter((c) => c !== config.rootLocale))
  const listed = sortCodes(published[home.id])
  // 語言選單只在列得出兩個以上語系時才有（F 節）：多語工具骨架期只有根語系發布時，一項而且不能點的選單沒有用
  const showSwitch = !single && listed.length > 1
  const previewOnly = new Set((config.previewLocales ?? []).filter((c) => !config.locales.includes(c)))

  // 全站工具清單（G.6）：頁尾工具組、頁首「工具」、404 與頁尾的全站首頁連結都從它算。自己那一筆用這次的 plan 重算
  const { index: rawIndex, problems: indexProblems } = toolsIndexOf(readJson(TOOLS_INDEX_FILE))
  errors.push(...indexProblems)
  for (const code of published[home.id]) {
    const r = summaryProblems(code, load(TOOL_FILE, code))
    errors.push(...r.errors)
    warnings.push(...r.warnings)
    errors.push(...featureProblems(code, load(TOOL_FILE, code)))
  }
  const toolsIndex = { siteHomes: rawIndex.siteHomes, tools: toolsWithSelf(config, rawIndex, published[home.id], (c) => load(TOOL_FILE, c)) }
  const siteToolsCache = new Map()
  const siteToolsFor = (code) => {
    if (!siteToolsCache.has(code)) {
      let links = []
      try {
        links = siteToolLinks(toolsIndex, { locale: code, currentSlug: config.slug, text: (k, p) => ts(code, k, p) })
      } catch (e) {
        errors.push(`頁尾工具組（${code}）：${e.message}`)
      }
      siteToolsCache.set(code, links)
    }
    return siteToolsCache.get(code)
  }

  // 語言選單的一項加上元件要的顯示資料：退路說明用目標語系的 lang.homeOnly（F 節）
  const decorateTarget = (t) => ({
    ...t,
    autonym: LOCALE[t.code].autonym,
    htmlLang: LOCALE[t.code].htmlLang,
    hreflang: LOCALE[t.code].hreflang,
    homeOnly: t.exact ? null : SHELL_STRINGS[t.code]['lang.homeOnly'],
  })
  // 根語系 404 的繁中提示（E 節）：rootLocale 不是部落格的語系時，給打錯 /<slug>x 的部落格讀者看。
  // 字串在這裡從 SHELL_STRINGS 取好，client 不 import 整份外殼字串（未發布語系的字不進 JS chunk）
  const blogCode = BLOG_LOCALES[0]
  const blogNoteFor = (code) => {
    if (code !== config.rootLocale || code === blogCode) return null
    const b = LOCALE[blogCode]
    const s = SHELL_STRINGS[blogCode]
    return {
      lang: b.htmlLang,
      hreflang: b.hreflang,
      title: s['notFound.title'],
      link: published[home.id].includes(blogCode) ? { href: pageUrl(config, blogCode, ''), label: withNote(b.autonym, s['lang.homeOnly']) } : null,
    }
  }
  const navFor = (code, currentId) => config.pages.filter((p) => published[p.id].includes(code)).map((p) => {
    const m = load(p.id, code)
    return {
      page: p.id,
      label: p.id === home.id ? load(TOOL_FILE, code).name : (m.nav ?? m.h1),
      href: pageUrl(config, code, p.path),
      current: p.id === currentId,
      header: !!p.nav,
    }
  })

  const entries = []
  for (const page of config.pages) {
    for (const code of published[page.id]) {
      const row = rowOf(page.id, code)
      const raw = load(page.id, code)
      const tool = load(TOOL_FILE, code)
      const l = LOCALE[code]
      const where = `${page.id} × ${code}`
      const meta = raw.meta ?? {}
      for (const k of ['title', 'description', 'ogImageAlt']) {
        if (typeof meta[k] !== 'string' || !meta[k]) errors.push(`${where}：缺 meta.${k}`)
      }
      if (typeof raw.h1 !== 'string' || !raw.h1) errors.push(`${where}：缺 h1`)
      if (typeof tool.name !== 'string' || !tool.name) errors.push(`${code} 的 tool 訊息檔缺 name`)
      const borrowed = borrowedMessages(page, code, load)
      for (const k of Object.keys(borrowed)) if (k in raw) errors.push(`${where}：${k} 同時在這頁的訊息檔與 messagesFrom（${page.messagesFrom.page}），只能留一份`)
      for (const k of page.messagesFrom?.keys ?? []) if (!(k in borrowed)) errors.push(`${where}：messagesFrom 的 ${page.messagesFrom.page}/${code}.json 沒有 ${k}`)
      const candidate = page.indexing === 'index'
      const indexable = stage === 'live' && candidate
      const reviewed = single || REVIEWED.includes(row.state)
      const homeUrl = pageUrl(config, code, '')
      const alternates = candidate ? alternatesFor(config, page, published) : []
      const xDefault = alternates.length ? pageUrl(config, resolveXDefault(config, alternates.map((a) => a.code)), page.path) : null
      const subLabel = raw.nav ?? raw.h1
      const isHome = page.id === home.id
      // 麵包屑（C.7）：每個語系都從這支工具開始，不放全站首頁那一層（站長 2026-11-15）。
      // 子頁是工具名（連同語系的工具首頁）/ 子頁，工具首頁沒有麵包屑；回全站首頁靠頁首的字標或站徽下面那行小字
      const breadcrumb = isHome ? [] : [{ name: tool.name, href: homeUrl }, { name: subLabel, href: null }]
      const date = raw.$meta?.updatedAt ?? raw.$meta?.firstReviewedAt ?? null
      if (date !== null && !DATE_RE.test(date)) errors.push(`${where}：$meta 的日期要是 YYYY-MM-DD：${date}`)
      const entry = {
        kind: 'page',
        page: page.id,
        locale: code,
        routePath: routePathOf(config, code, page.path),
        path: localePath(config, code, page.path),
        url: pageUrl(config, code, page.path),
        file: fileOfPath(localePath(config, code, page.path)),
        component: page.component,
        state: row.state,
        indexing: page.indexing,
        indexable,
        robots: indexable ? null : 'noindex',
        loadAds: shouldLoadAds({ type: page.type, adsFalse: stage === 'preview' || !l.adsense || !reviewed || page.ads === false }),
        adType: page.type,
        schema: page.schema,
        htmlLang: l.htmlLang,
        dir: l.dir,
        alternates,
        xDefault,
        ogLocale: l.ogLocale,
        ogAlternates: alternates.filter((a) => a.code !== code).map((a) => LOCALE[a.code].ogLocale),
        switchTargets: showSwitch ? switchTargets(config, page, code, published).map(decorateTarget) : [],
        breadcrumb,
        nav: navFor(code, page.id),
        title: pageTitle(meta.title ?? '', code, page),
        ogTitle: meta.title ?? '',
        description: meta.description ?? '',
        h1: raw.h1 ?? '',
        toolName: tool.name ?? '',
        siteName: siteName(code),
        homeUrl,
        ogImage: ogImageFor(page, code),
        ...icons,
        ogImageAlt: meta.ogImageAlt ?? '',
        fontPreload: l.script === 'Latn' ? `/${config.slug}/${FONT_PRELOAD}` : null,
        bylineDate: date && DATE_RE.test(date) ? formatDate(date, code) : null,
        lastmod: date && DATE_RE.test(date) ? date : null,
        showReviewedNote: showReviewedNote(config, code, [raw, tool, ...(page.messagesFrom ? [load(page.messagesFrom.page, code)] : [])]),
        preview: previewOnly.has(code),
        ga: { contentGroup: config.slug, pageLocale: single ? null : code },
        currentUrl: pageUrl(config, code, page.path),
        siteHome: siteHomeLink(code, toolsIndex.siteHomes),
        siteHomes: [...toolsIndex.siteHomes],
        siteTools: siteToolsFor(code),
        // messagesFrom 帶來的命名空間放前面，這頁自己的 key 不會被蓋掉（同名的上面已經報錯）
        messages: { ...borrowed, ...stripMeta(raw) },
        tool: stripMeta(tool),
      }
      entries.push(entry)
      // 長度只警告（C.2）
      const tb = l.titleBudget
      const db = l.descBudget
      if (measure(entry.title, tb.unit) > tb.max) warnings.push(`${where}：title 長度 ${measure(entry.title, tb.unit)} 超過 ${tb.max}（${tb.unit}）`)
      const dl = measure(entry.description, db.unit)
      if (candidate && (dl < db.min || dl > db.max)) warnings.push(`${where}：description 長度 ${dl} 不在 ${db.min} 到 ${db.max}（${db.unit}）`)
    }
  }

  // 可收錄頁的 title、description 跨語系不能重複（C.2）：重複通常代表沒翻
  for (const field of ['title', 'description']) {
    const seen = new Map()
    for (const e of entries.filter((x) => x.indexing === 'index')) {
      const v = e[field]
      if (seen.has(v)) errors.push(`${field} 重複：${seen.get(v)} 與 ${e.page} × ${e.locale}「${v}」`)
      else seen.set(v, `${e.page} × ${e.locale}`)
    }
  }

  // 404：rootLocale 一份，加上每個首頁有產生的前綴語系（E 節）
  const notFound = []
  for (const code of [config.rootLocale, ...prefixedLocales]) {
    if (!published[home.id].includes(code)) continue
    const l = LOCALE[code]
    const tool = load(TOOL_FILE, code)
    const routePath = code === config.rootLocale ? '/404' : `/${code}/404`
    const targets = !showSwitch ? [] : listed.map((c) => decorateTarget({
      code: c, href: pageUrl(config, c, ''), exact: c === code, preview: previewOnly.has(c),
    }))
    const title = ts(code, 'notFound.title')
    notFound.push({
      kind: 'not-found',
      page: NOT_FOUND_PAGE,
      locale: code,
      routePath,
      file: code === config.rootLocale ? `${config.slug}/404.html` : `${config.slug}/${code}/404.html`,
      renderedFile: `${config.slug}${routePath}/index.html`,
      state: worstState([...Object.values(fileKeyStates(tool, sourceOf(TOOL_FILE), code, config.sourceLocale)), shellStates[code].state]),
      indexing: 'never',
      indexable: false,
      robots: 'noindex',
      loadAds: false,
      adType: 'tool-not-found',
      htmlLang: l.htmlLang,
      dir: l.dir,
      title: notFoundTitle(title, code, tool.name ?? '', toolBrand),
      ...icons,
      h1: title,
      toolName: tool.name ?? '',
      siteName: siteName(code),
      homeUrl: pageUrl(config, code, ''),
      // 404 在任意網址上提供，沒有自己的網址：currentUrl 是 ''
      currentUrl: '',
      siteHome: siteHomeLink(code, toolsIndex.siteHomes),
      siteHomes: [...toolsIndex.siteHomes],
      siteTools: siteToolsFor(code),
      switchTargets: targets,
      blogNote: blogNoteFor(code),
      breadcrumb: [],
      nav: navFor(code, null),
      fontPreload: l.script === 'Latn' ? `/${config.slug}/${FONT_PRELOAD}` : null,
      bylineDate: null,
      showReviewedNote: false,
      preview: previewOnly.has(code),
      ga: { contentGroup: config.slug, pageLocale: single ? null : code },
      messages: {},
      tool: stripMeta(tool),
    })
  }

  // factual key 變 outdated 要擋（I.2），除非有未過期的豁免；preview 不擋
  if (stage !== 'preview') errors.push(...factualGate({ config, entries, states, sourceOf, today }))

  if (stage === 'live') errors.push(...liveGateProblems({ config, single, entries, states, shellStates, today, files: load, legal, siteNameEn }))

  const routePaths = [...entries, ...notFound].map((e) => e.routePath)
  const byRoute = Object.fromEntries([...entries, ...notFound].map((e) => [e.routePath, e]))
  const byFile = Object.fromEntries([...entries, ...notFound].map((e) => [e.file, e]))
  const navPages = config.pages.filter((p) => p.nav).length
  if (navPages > 3) warnings.push(`nav: true 的頁有 ${navPages} 個，頁首最多放 3 個（H.3）`)
  return {
    ...empty, stage, single, buildLocales, prefixedLocales, entries, notFound, routePaths, byRoute, byFile,
    published, states, shellStates, toolsIndex, warnings, errors,
  }
}

/**
 * 審稿閘門（J28 的一部分）：多語工具每個開放語系有審稿人、首頁審過；正本頁面審過；
 * nativeReviewer 'required' 的語系，審稿紀錄的 by 都是 native: true；每個開放語系的外殼字串 ok 或 outdated（單語工具也要）。
 * files(id, code) 回訊息檔內容（含 $meta）。回錯誤訊息陣列。
 */
export function reviewGate({ config, single, entries, states, shellStates, files }) {
  const out = []
  const home = config.pages.find((p) => p.path === '')
  if (!single) {
    for (const code of config.locales) {
      if (!(config.reviewers?.[code] ?? []).length) fail(out, `live：${code} 沒有審稿人（tool.config.mjs 的 reviewers）`)
      const row = states.find((r) => r.page === home.id && r.locale === code)
      if (!row || !row.generate || !REVIEWED.includes(row.state)) fail(out, `live：${code} 的首頁要審過（現在：${row?.state ?? '缺檔'}）`)
    }
    for (const page of config.pages) {
      if (!entries.some((e) => e.page === page.id)) continue
      const row = states.find((r) => r.page === page.id && r.locale === config.sourceLocale)
      if (!row || !REVIEWED.includes(row.state)) fail(out, `live：正本 ${config.sourceLocale} 的 ${page.id} 要審過（現在：${row?.state ?? '缺檔'}）`)
    }
    for (const e of entries) {
      if (!REVIEWED.includes(e.state)) fail(out, `live：${e.page} × ${e.locale} 的狀態是 ${e.state}`)
      if (getLocale(e.locale).nativeReviewer !== 'required') continue
      const natives = new Set((config.reviewers?.[e.locale] ?? []).filter((r) => r.native).map((r) => r.id))
      for (const id of [e.page, TOOL_FILE]) {
        for (const [key, r] of Object.entries(files(id, e.locale)?.$meta?.review ?? {})) {
          if (!natives.has(r?.by) && !(r?.by === AI_REVIEWER && !aiStampProblem(r, id))) fail(out, `live：${e.locale} 要母語審稿人，${id} 的 ${key} 是 ${r?.by} 蓋的章`)
        }
      }
    }
  }
  for (const code of config.locales) {
    const s = shellStates[code]?.state
    if (!REVIEWED.includes(s)) {
      const n = Object.values(shellStates[code]?.keys ?? {}).filter((x) => x === 'unreviewed').length
      fail(out, `live：${code} 的外殼字串還沒審過（${n} 個 key 是 unreviewed），要先由審稿人 --stamp-shell ${code}`)
    }
  }
  return out
}

/**
 * 事實性文字（J28 的一部分、I.2）：factualKeys 底下的 key 變 outdated，要有 rebase（rebase 後就回到 ok）或未過期的豁免。
 * sourceOf(id) 回正本語系那個檔案的內容。回錯誤訊息陣列。
 */
export function factualGate({ config, entries, states, sourceOf, today }) {
  // 每個 entry 查兩個檔：這頁與 tool 檔；逐 key 的狀態用 plan 那一列算好的，跟原本一樣不去重
  const files = entries.flatMap((e) => {
    const row = states.find((r) => r.page === e.page && r.locale === e.locale)
    return [{ id: e.page, code: e.locale, keyStates: row?.keyStates?.page }, { id: TOOL_FILE, code: e.locale, keyStates: row?.keyStates?.tool }]
  })
  return sharedFactualGate({ files, states: (_id, _code, f) => f.keyStates ?? {}, sourceOf, waivers: config.i18nWaivers ?? [], today })
}

/** 曾經審過（有 firstReviewedAt）、現在有未審字串的「頁 × 語系」（B.3）：要重新蓋章，或寫進 retired 再拿掉 */
export const lapsedRows = (states) => states.filter((r) => r.exists && r.firstReviewedAt && !REVIEWED.includes(r.state))

/** 豁免不能過期，也不能超過今天加 30 天（I.5） */
export function waiverGate(config, today) {
  const out = []
  for (const [i, w] of (config.i18nWaivers ?? []).entries()) {
    if (w.until < today) fail(out, `live：i18nWaivers[${i}] 已過期（${w.until}）`)
    else if (w.until > addDays(today, MAX_WAIVER_DAYS)) fail(out, `live：i18nWaivers[${i}] 的 until 超過今天加 ${MAX_WAIVER_DAYS} 天`)
  }
  return out
}

/** 法務（J29 的一部分）：每個開放語系 legalGaps() 都是空的 */
export function legalGate(config, legal = { pages: LEGAL_PAGES, decisions: LEGAL_DECISIONS }) {
  return config.locales.flatMap((code) => legalGaps(code, legal).map((g) => `live：法務 ${g.detail}`))
}

/** 站名（J30 的一部分）：有用英文站名的語系時，SITE_NAME_EN 不能是空字串 */
export function siteNameGate(config, siteNameEn = SITE_NAME_EN) {
  return config.locales.some((c) => siteNameProblem(c, siteNameEn))
    ? ['live：有用英文站名的語系，但 site.mjs 的 SITE_NAME_EN 還是空字串（P3 前不能上線）']
    : []
}

/** 示範頁（J32）：live 不能有 demo: true 的頁 */
export const demoGate = (config) => config.pages.filter((p) => p.demo).map((p) => `live：還有示範頁 ${p.id}（demo: true）`)

/** live 的全部硬條件（B.3、J28 到 J32），plan 用 */
export function liveGateProblems({ config, single, entries, states, shellStates, today, files, legal, siteNameEn }) {
  return [
    ...reviewGate({ config, single, entries, states, shellStates, files }),
    ...waiverGate(config, today),
    ...legalGate(config, legal),
    ...siteNameGate(config, siteNameEn),
    ...demoGate(config),
  ]
}

/** client 只拿當頁要畫得跟 SSR 一樣的最小集合（B.5）；title、hreflang 都已經在靜態 head 裡 */
export function clientEntry(e) {
  return {
    kind: e.kind,
    locale: e.locale,
    page: e.page,
    switchTargets: e.switchTargets,
    breadcrumb: e.breadcrumb,
    bylineDate: e.bylineDate,
    showReviewedNote: e.showReviewedNote,
    nav: e.nav,
    homeUrl: e.homeUrl,
    siteHome: e.siteHome,
    siteHomes: e.siteHomes,
    siteTools: e.siteTools,
    currentUrl: e.currentUrl,
    preview: e.preview,
    blogNote: e.blogNote ?? null,
  }
}

/** virtual:cs-page/<page>/<code> 的內容（B.5） */
export function pagePayload(e) {
  return { messages: e.messages, tool: e.tool, shell: shellStringsFor(e.locale), entry: clientEntry(e) }
}

