<script setup lang="ts">
/**
 * 頁尾前的「本站其他抽籤工具」：這支工具同語系有產生的其他頁（plan 的 entry.nav，不含目前這頁），一句說明在 messages/tool 的 cards.<頁 id>。
 * 連到本站其他工具（例如工具箱的反應力測試）要標明是本站，由頁面另外加，不放這裡
 */
import { computed } from 'vue'
import { useI18n } from '../i18n'

const i18n = useI18n()
const pages = computed(() => i18n.entry.nav.filter((n) => !n.current))
</script>

<template>
  <section v-if="pages.length" class="lt-more" aria-labelledby="lt-more-h">
    <h2 id="lt-more-h">{{ i18n.t('tool.common.more') }}</h2>
    <ul class="lt-more__list">
      <li v-for="n in pages" :key="n.page" class="lt-more__item c3d">
        <a class="lt-more__link" :href="n.href">{{ n.label }}</a>
        <p>{{ i18n.t(`tool.cards.${n.page}`) }}</p>
      </li>
    </ul>
  </section>
</template>
