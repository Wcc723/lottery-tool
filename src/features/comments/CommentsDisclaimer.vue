<script setup lang="ts">
/**
 * 跟 Meta 沒有合作關係的那一句（設計稿原文，不暗示跟 Meta、Instagram、Facebook、Threads 有任何合作）。
 * 設計稿把它放在工具卡最後一行（開始抽獎下面）。CommentsPanel 預設會放；split 時由首頁自己放
 */
import { useI18n } from '../../i18n'
import CommentsIcon from './CommentsIcon.vue'

const { t } = useI18n()
</script>

<template>
  <p class="lt-cm-disclaimer" data-lt-comments="disclaimer">
    <CommentsIcon name="info" :size="16" />
    <span>{{ t('comments.disclaimer') }}</span>
  </p>
</template>

<style>
@layer cs.components {
  .lt-cm-disclaimer {
    display: flex; align-items: flex-start; gap: 8px; margin: 0; padding-block-start: 16px;
    border-block-start: var(--cs-size-border) solid var(--cs-line); color: var(--cs-text-2); font-size: 14px; line-height: 1.6;
  }
  .lt-cm-disclaimer .lt-cm-icon { flex: none; margin-block-start: 3px; }
}
</style>
