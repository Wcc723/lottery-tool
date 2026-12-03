<script setup lang="ts">
/** 每頁的開頭：H1、引言、署名列（照工具箱 /toolbox/ 的做法）。不放小幽靈，讓工具本體早一點出現。沒有 JavaScript 時多一句說明（.lt-nojs） */
import { useI18n } from '../i18n'
import Byline from './Byline.vue'

const { t } = useI18n()
</script>

<template>
  <div class="lt-hero">
    <h1>{{ t('h1') }}</h1>
    <p class="cs-lead">{{ t('lead') }}</p>
    <Byline />
    <p class="lt-note lt-nojs">{{ t('tool.needsJs') }}</p>
  </div>
</template>
