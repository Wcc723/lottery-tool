<script setup lang="ts">
/**
 * 每頁的外框（多語版型規格 A.8）：跳到主要內容、頁首、<main id="main" tabindex="-1">、頁尾。
 * 頁首頁尾是 shared/shell 的共用元件，這裡只把 useI18n() 的資料接上去：
 *   - 顯示文字傳 ts（外殼字串，{site}、{author}、{autonym} 自動代入）
 *   - 頁首導覽放 nav: true 的頁，頁尾「這支工具」放全部的頁，語言選單是 entry.switchTargets
 *   - 頁尾工具組是 entry.siteTools（plan 從 tools.json 算好，自己那支標 current）；空陣列時整組不出，頁首也不出「工具」
 *   - 全站首頁與關於連結的退路看 entry.siteHomes（tools.json 的 siteHomes），aria-current 看 entry.currentUrl
 * 404（kind 'not-found'）用 compact 頁首：只放語言選單與選單鈕。
 * 字標：brand.mjs 的 TOOL_BRAND 有值時換成 TOOL_BRAND.logo（2026-12-06 起是全站的灰藍小幽靈）與站名（SiteHeader 的 toolBrand，站名是這個語系的 tool.name，
 * 連這個語系的工具首頁，下一行小字連回全站首頁；站長 2026-12-03）。null 時傳 null，頁首跟沒有這個 prop 時逐字相同。頁尾不傳，照舊是全站品牌。
 */
import { computed } from 'vue'
import { useI18n } from '../i18n'
import SiteHeader from '../shared/shell/SiteHeader.vue'
import SiteFooter from '../shared/shell/SiteFooter.vue'
import Breadcrumb from './Breadcrumb.vue'
import { toolBrandFor } from './brand.mjs'

const i18n = useI18n()
const entry = computed(() => i18n.entry)
const toolBrand = computed(() => toolBrandFor(i18n.t('tool.name'), entry.value.homeUrl))
const ts = (key: string, params?: Record<string, string | number>) => i18n.ts(key, params)
const headerNav = computed(() => entry.value.nav.filter((n) => n.header))
</script>

<template>
  <a class="cs-skip" href="#main">{{ ts('skipToContent') }}</a>
  <!-- liveTools：全站工具清單有工具時（上線的工具至少有自己一支）頁首才輸出「工具」 -->
  <SiteHeader
    :locale="entry.locale"
    :text="ts"
    :nav="headerNav"
    :languages="entry.switchTargets"
    :tool-home="entry.homeUrl"
    :live-tools="entry.siteTools.length > 0"
    :site-homes="entry.siteHomes"
    :current-url="entry.currentUrl"
    :compact="entry.kind === 'not-found'"
    :tool-brand="toolBrand"
  />
  <main id="main" class="cs-main" tabindex="-1">
    <div class="cs-wrap">
      <Breadcrumb />
      <slot />
    </div>
  </main>
  <SiteFooter
    :locale="entry.locale"
    :text="ts"
    :tool-name="i18n.t('tool.name')"
    :tool-nav="entry.nav"
    :languages="entry.switchTargets"
    :site-tools="entry.siteTools"
    :site-homes="entry.siteHomes"
    :current-url="entry.currentUrl"
  />
</template>
