<script setup lang="ts">
/** 每頁的開頭：H1、引言、署名列（照工具箱 /toolbox/ 的做法）。不放小幽靈，讓工具本體早一點出現。沒有 JavaScript 時多一句說明（.lt-nojs） */
import { computed } from 'vue'
import { useI18n } from '../i18n'
import Byline from './Byline.vue'

const { t } = useI18n()
// H1 有全形冒號時（繁中首頁「抽獎大師：免費線上抽獎工具」），冒號後面那段不拆開：手機兩行時斷在冒號後面，
// 不會斷成「免／費」。textContent 不變（audit 的 H1 比對、JSON-LD 都照舊）
const h1Parts = computed(() => {
  const h1 = t('h1')
  const i = h1.indexOf('：')
  return i > 0 && i < h1.length - 1 ? [h1.slice(0, i + 1), h1.slice(i + 1)] : null
})
</script>

<template>
  <div class="lt-hero">
    <h1 v-if="h1Parts">{{ h1Parts[0] }}<span class="lt-h1-tail">{{ h1Parts[1] }}</span></h1>
    <h1 v-else>{{ t('h1') }}</h1>
    <p class="cs-lead">{{ t('lead') }}</p>
    <Byline />
    <p class="lt-note lt-nojs">{{ t('tool.needsJs') }}</p>
  </div>
</template>
