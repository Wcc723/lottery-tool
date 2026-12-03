<script setup lang="ts">
/**
 * 「抽法」選單：工具卡上方、跟框框分開的一排（站長 2026-12-03，原本是框框裡最上面的分頁列）。順序與哪些是同頁模式在
 * features/modes/modes.mjs，連結來自 plan 的 entry.nav，所以這個語系沒產生的子頁不會出現。
 * 都是一般 <a>，所以用 nav 加 aria-current（不是 tablist）：子頁整頁載入；首頁的同頁模式連 #hash，由 use-mode-hash.ts 接 hashchange。
 * aria-current：首頁目前的模式是 "true"、目前的子頁是 "page"。手機寬度左右滑、不折行，掛載後與換模式時把目前那個捲進畫面
 */
import { computed, nextTick, onMounted, useTemplateRef, watch } from 'vue'
import { useI18n } from '../i18n'
import { modeTabs } from '../features/modes/modes.mjs'

const props = defineProps<{ page: string; mode?: string }>()
const i18n = useI18n()
const tabs = computed(() => modeTabs({ code: i18n.locale, nav: i18n.entry.nav, page: props.page, mode: props.mode }))
const ariaCurrent = (c: string | null) => (c === 'page' || c === 'true' ? c : undefined)
const list = useTemplateRef<HTMLUListElement>('list')

/** 手機上目前那個在畫面外時，橫向捲到它（只動這一排，不捲整頁） */
function reveal() {
  const ul = list.value
  const cur = ul?.querySelector<HTMLElement>('[aria-current]')
  if (!ul || !cur || ul.scrollWidth <= ul.clientWidth) return
  const u = ul.getBoundingClientRect()
  const c = cur.getBoundingClientRect()
  if (c.left >= u.left && c.right <= u.right) return
  ul.scrollLeft += c.left - u.left - (u.width - c.width) / 2
}
onMounted(reveal)
watch(() => props.mode, () => { void nextTick(reveal) })
</script>

<template>
  <nav class="lt-modes" :aria-label="i18n.t('tool.modes.label')">
    <ul ref="list" class="lt-modes__list">
      <li v-for="tab in tabs" :key="tab.id">
        <a class="lt-modes__tab" :href="tab.href" :aria-current="ariaCurrent(tab.current)" :data-mode="tab.id">{{ i18n.t(`tool.modes.${tab.id}`) }}</a>
      </li>
    </ul>
  </nav>
</template>
