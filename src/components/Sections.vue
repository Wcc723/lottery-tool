<script setup lang="ts">
/**
 * 說明段落：訊息檔的 sections.<id> = { h2, body: [段落…] }，照訊息檔的順序畫成 <section><h2><p>。
 * 文字一律經 t()，{author}、{site} 這類佔位符會代入；params 給頁面自己的參數。
 */
import { computed } from 'vue'
import { useI18n, type Params } from '../i18n'

const props = withDefaults(defineProps<{ base?: string; params?: Params }>(), { base: 'sections', params: () => ({}) })
const i18n = useI18n()
const list = computed(() => {
  const raw = i18n.tm(props.base)
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return []
  return Object.entries(raw).map(([id, v]) => ({
    id,
    count: v && typeof v === 'object' && !Array.isArray(v) && Array.isArray(v.body) ? v.body.length : 0,
  }))
})
</script>

<template>
  <section v-for="s in list" :key="s.id" class="cs-section" :aria-labelledby="`sec-${s.id}`">
    <h2 :id="`sec-${s.id}`">{{ i18n.t(`${base}.${s.id}.h2`, params) }}</h2>
    <p v-for="i in s.count" :key="i">{{ i18n.t(`${base}.${s.id}.body.${i - 1}`, params) }}</p>
    <slot :name="s.id" />
  </section>
</template>
