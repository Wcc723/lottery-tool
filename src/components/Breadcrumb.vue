<script setup lang="ts">
/**
 * 畫面上的麵包屑（多語版型規格 C.7、G 節）。資料是 plan 算好的 entry.breadcrumb，跟 head 的 BreadcrumbList 同一份，
 * audit（J11）逐字比對每個 <li> 的文字，所以分隔符用 CSS 畫，不放進文字。
 * 每個語系都從這支工具開始（站長 2026-11-15）：子頁是工具名 / 子頁，工具首頁不畫（entry.breadcrumb 是空的）。
 * 不放全站首頁那一層，回全站首頁靠頁首的字標或站徽下面那行小字。
 */
import { computed } from 'vue'
import { useI18n } from '../i18n'

const i18n = useI18n()
const crumbs = computed(() => i18n.entry.breadcrumb)
</script>

<template>
  <nav v-if="crumbs.length" class="cs-crumbs" :aria-label="i18n.ts('breadcrumb.label')">
    <ol>
      <li v-for="(c, i) in crumbs" :key="i">
        <a v-if="c.href" :href="c.href">{{ c.name }}</a>
        <span v-else aria-current="page">{{ c.name }}</span>
      </li>
    </ol>
  </nav>
</template>
