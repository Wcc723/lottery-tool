// 執行期的 i18n（多語版型規格 B.5、I.1）。每個 app instance 一份狀態：vite-ssg 每條路由都重建 app，模組只評估一次，
// 狀態放在模組層級會讓不同語系的頁互相污染。
// 當頁資料在全域 router.beforeEach 裡 await to.meta.load()，不在 setup() 載：@vue/server-renderer 會吞掉 async setup 的錯誤，
// 建置綠燈但頁面空白。站內連結一律是一般 <a href> 整頁載入，所以一個 app instance 只會有一頁的資料。
//
// 元件用 useI18n()：
//   t('counter.label')            這頁訊息檔的字串；'tool.' 開頭的 key 讀 messages/tool/<code>.json（例如 t('tool.backHome')）
//   t('counter.summary', { n })   $plural 依 Intl.PluralRules 選形式；數字參數用 formatNumber 依語系格式化
//   tm('sections.how.body')       原始值（陣列、物件），給 v-for 用
//   ts('footer.privacy')          外殼字串（{site}、{author}、{autonym} 自動帶入）；hasShell(key) 先問這個語系能不能用
//   n(1234)                       依語系格式化數字
//   entry                         plan 算好的當頁資料：語言選單 switchTargets、麵包屑、導覽、署名列日期、審稿聲明、頁尾工具組 siteTools
// 找不到 key 時回 ⟦missing:key⟧，audit（J13）在產物裡看到就讓建置失敗；不做執行期的語系退回。
import { inject, shallowRef, type App, type InjectionKey, type ShallowRef } from 'vue'
import type { Router } from 'vue-router'
import type { SiteToolLink } from '../shared/shell/tools.mjs'
import { LOCALE } from '../shared/shell/i18n/locales.mjs'
import { authorName, siteName } from '../shared/shell/i18n/seo.mjs'
import { formatNumber } from '../shared/shell/i18n/format.mjs'

export type MessageValue = string | MessageValue[] | { [key: string]: MessageValue }
export type Messages = Record<string, MessageValue>
export type Params = Record<string, string | number>

/** 語言選單的一項（shared/shell/i18n/urls.mjs 的 switchTargets() 加上顯示資料） */
export interface SwitchTarget {
  code: string
  href: string
  /** false：目標語系沒有這頁，連到它的工具首頁，選單標 data-fallback 並顯示 homeOnly */
  exact: boolean
  /** true：只在 previewLocales，選單標 data-preview */
  preview: boolean
  autonym: string
  htmlLang: string
  hreflang: string
  /** 目標語系的 lang.homeOnly（例如「(Startseite des Tools)」），exact 為 true 時是 null */
  homeOnly: string | null
}

/** 麵包屑一層；最後一層 href 是 null。畫面與 BreadcrumbList 用同一份 */
export interface Crumb { name: string; href: string | null }

/** 這支工具同語系的頁：header 為 true 的放頁首導覽，全部放頁尾的「這支工具」 */
export interface NavItem { page: string; label: string; href: string; current: boolean; header: boolean }

export interface PageEntry {
  kind: 'page' | 'not-found'
  locale: string
  page: string
  switchTargets: SwitchTarget[]
  breadcrumb: Crumb[]
  /** 已依語系格式化好的日期字串，沒有就是 null */
  bylineDate: string | null
  showReviewedNote: boolean
  nav: NavItem[]
  /** 同語系的工具首頁（完整網址） */
  homeUrl: string
  /**
   * 這個語系要連的全站首頁（urls.mjs 的 siteHomeLink()）：該語系的全站首頁上線了就是 /<code>/，否則退 /en/ 或 /。
   * exact 為 false 時連結字接 inChinese 或 inEnglish（localeLink()）
   */
  siteHome: SiteHomeTarget
  /** 已上線的外語全站首頁（tools.json 的 siteHomes），頁尾的全站首頁、關於連結用 */
  siteHomes: string[]
  /** 頁尾工具組（tools.mjs 的 siteToolLinks()）：全站已上線的工具，自己那支標 current；空陣列時整組不出，頁首也不出「工具」 */
  siteTools: SiteToolLink[]
  /** 這一頁的完整網址（404 是 ''），頁首頁尾的 aria-current 用 */
  currentUrl: string
  /** 這個語系只在 previewLocales */
  preview: boolean
  /** 只有根語系的 404、而且 rootLocale 不是部落格語系時才有：繁中的「這頁找不到」與繁中首頁的連結（E 節） */
  blogNote: BlogNote | null
}

/** 全站首頁連結的目的地 */
export interface SiteHomeTarget { href: string; target: string; exact: boolean }

/** 根語系 404 的繁中提示，字串由 plan 在建置時取好 */
export interface BlogNote {
  lang: string
  hreflang: string
  title: string
  link: { href: string; label: string } | null
}

/** virtual:cs-page/<page>/<code> 的內容 */
export interface PagePayload {
  messages: Messages
  tool: Messages
  /** 這個語系能用的外殼字串，尚未代入佔位符 */
  shell: Record<string, string>
  entry: PageEntry
}

declare module 'vue-router' {
  interface RouteMeta {
    page: string
    locale: string
    load: () => Promise<{ default: PagePayload }>
  }
}

const KEY: InjectionKey<ShallowRef<PagePayload | null>> = Symbol('cs-i18n')
const PLACEHOLDER = /\{([a-zA-Z_][\w.]*)\}/g
const PLURAL_FORMS = ['zero', 'one', 'two', 'few', 'many', 'other']

export const missing = (key: string) => `⟦missing:${key}⟧`

/** ViteSSG 的 setup 呼叫：每個 app instance 一份狀態，換頁前先載好當頁資料 */
export function installI18n({ app, router }: { app: App; router: Router }) {
  const current = shallowRef<PagePayload | null>(null)
  router.beforeEach(async (to) => {
    const load = to.meta.load
    if (typeof load !== 'function') throw new Error(`路由 ${to.fullPath} 沒有 meta.load`)
    current.value = (await load()).default
  })
  app.provide(KEY, current)
}

const lookup = (obj: Messages, key: string): MessageValue | undefined =>
  key.split('.').reduce<MessageValue | undefined>((v, k) => (v && typeof v === 'object' ? (v as Record<string, MessageValue>)[k] : undefined), obj)

const isPlural = (v: unknown): v is { $plural: Record<string, string> } =>
  !!v && typeof v === 'object' && !Array.isArray(v) && '$plural' in (v as object)

export function useI18n() {
  const state = inject(KEY)
  if (!state) throw new Error('useI18n() 要在 installI18n() 之後、元件 setup 裡呼叫')
  const payload = () => {
    if (!state.value) throw new Error('當頁的 i18n 資料還沒載入（router.beforeEach 沒跑到）')
    return state.value
  }
  const locale = () => payload().entry.locale
  const fill = (template: string, params: Params = {}) => {
    const code = locale()
    const auto: Params = { site: siteName(code), author: authorName(code), autonym: LOCALE[code].autonym }
    // 少給的參數原樣留下，audit（J14）會在產物裡抓到 {name}
    return template.replace(PLACEHOLDER, (m, name: string) => {
      const v = name in params ? params[name] : auto[name]
      if (v === undefined) return m
      return typeof v === 'number' ? formatNumber(v, code) : String(v)
    })
  }
  const raw = (key: string): MessageValue | undefined => {
    const p = payload()
    return key.startsWith('tool.') ? lookup(p.tool, key.slice(5)) : lookup(p.messages, key)
  }

  return {
    /** 語系代碼（zh-tw、en…），也是網址段 */
    get locale() { return locale() },
    /** 登錄表的這一筆（htmlLang、autonym、script、brand…） */
    get info() { return LOCALE[locale()] },
    get page() { return payload().entry.page },
    get entry() { return payload().entry },
    has: (key: string) => raw(key) !== undefined,
    /** 這個語系能不能用這個外殼 key（audience 不含這個語系的 key 不在 shell 裡，例如 nav.tools 只給 zh-tw） */
    hasShell: (key: string) => typeof payload().shell[key] === 'string',
    tm: (key: string) => raw(key),
    t(key: string, params: Params = {}) {
      const v = raw(key)
      if (typeof v === 'string') return fill(v, params)
      if (isPlural(v)) {
        const n = Number(params.n)
        const form = new Intl.PluralRules(LOCALE[locale()].intl).select(n)
        const str = v.$plural[form] ?? v.$plural.other
        if (typeof str !== 'string' || !PLURAL_FORMS.includes(form)) return missing(key)
        return fill(str, params)
      }
      return missing(key)
    },
    ts(key: string, params: Params = {}) {
      const str = payload().shell[key]
      return typeof str === 'string' ? fill(str, params) : missing(`shell.${key}`)
    },
    n: (value: number, opts: Intl.NumberFormatOptions = {}) => formatNumber(value, locale(), opts),
  }
}
