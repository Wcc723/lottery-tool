<script setup lang="ts">
/**
 * 404（多語版型規格 E 節）。產物裡不 hydrate（postbuild 拿掉 module script），所以這頁不放要 JS 才能用的東西。
 *   - 睡覺的小幽靈 s-pose3、H1 是 notFound.title、接 notFound.body
 *   - 兩個按鈕：tool.backHome 連該語系的工具首頁；notFound.siteHome 連全站首頁 entry.siteHome（plan 用 siteHomeLink() 算：
 *     該語系的全站首頁上線了就連 /<code>/，否則退 /en/ 或 /），目的地不是同語言時接 inChinese 或 inEnglish 並加 hreflang（urls.mjs 的 localeLink）
 *   - 根語系的 404 在 rootLocale 不是部落格語系時多一行繁中的「這頁找不到」，工具有繁中版就再連到它的首頁，
 *     讓打錯網址的部落格讀者也看得懂。要不要出、字串與連結都由 plan 算好放在 entry.blogNote：
 *     這裡不看 route.path（dev 的萬用 404 路由也對），也不 import 整份外殼字串（未發布語系的字不進 JS chunk）
 */
import { computed } from 'vue'
import { useI18n } from '../i18n'
import { GHOST } from '../components/brand.mjs'
import { localeLink } from '../shared/shell/i18n/urls.mjs'

const i18n = useI18n()
const entry = computed(() => i18n.entry)
const siteHome = computed(() => localeLink(i18n.locale, {
  href: entry.value.siteHome.href,
  label: i18n.ts('notFound.siteHome'),
  target: entry.value.siteHome.target,
  exact: entry.value.siteHome.exact,
}, i18n.ts))
const note = computed(() => entry.value.blogNote)
</script>

<template>
  <div class="cs-404">
    <img class="cs-404__img" :src="GHOST.notFound.src" :width="GHOST.notFound.width" :height="GHOST.notFound.height" alt="" decoding="async">
    <h1>{{ i18n.ts('notFound.title') }}</h1>
    <p class="cs-lead cs-phrase">{{ i18n.ts('notFound.body') }}</p>
    <div class="cs-404__actions">
      <a class="b3d" :href="entry.homeUrl">{{ i18n.t('tool.backHome') }}</a>
      <a class="b3d-lite" :href="siteHome.href" :hreflang="siteHome.hreflang">{{ siteHome.label }}</a>
    </div>
    <p v-if="note" class="cs-404__zh" :lang="note.lang" data-foreign>
      {{ note.title }}<template v-if="note.link">{{ ' ' }}<a :href="note.link.href" :hreflang="note.hreflang">{{ note.link.label }}</a></template>
    </p>
  </div>
</template>
