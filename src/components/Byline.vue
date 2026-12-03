<script setup lang="ts">
/**
 * 署名列：「由{author}製作與維護 · 最後更新 {date} · 頁面自己的一句 · 譯文經母語人士審閱」。
 *   - 日期是 plan 依語系格式化好的 entry.bylineDate，沒有就不畫（訊息檔的 $meta.updatedAt 還是 null）
 *   - 審稿聲明只在 entry.showReviewedNote 為 true 時出現（不是正本、審稿人都是母語者；audit J33）
 *   - 作者連到關於頁：只有該語系有自己的關於頁時才連，退回繁中版的不連，避免署名列多一段「（繁體中文）」
 * 分隔符用 CSS 畫，每一段不斷行。
 */
import { computed } from 'vue'
import { useI18n } from '../i18n'
import { legalLink } from '../shared/shell/i18n/legal.mjs'

defineProps<{ note?: string }>()
const i18n = useI18n()
const entry = computed(() => i18n.entry)
const about = computed(() => {
  const l = legalLink('about', i18n.locale)
  return l?.exact ? l.href : null
})
</script>

<template>
  <p class="cs-byline">
    <span class="cs-byline__part"><a v-if="about" :href="about">{{ i18n.ts('byline.made') }}</a><template v-else>{{ i18n.ts('byline.made') }}</template></span>
    <span v-if="entry.bylineDate" class="cs-byline__part">{{ i18n.ts('byline.updated', { date: entry.bylineDate }) }}</span>
    <span v-if="note" class="cs-byline__part">{{ note }}</span>
    <span v-if="entry.showReviewedNote" class="cs-byline__part">{{ i18n.ts('byline.reviewed') }}</span>
  </p>
</template>
