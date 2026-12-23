<script setup lang="ts">
/** 是非轉盤 /lottery-tool/yes-or-no-wheel/（工具本體是 features/wheel/YesNoTool.vue）。說明最後一段連到同語系的轉盤頁：想用自己的選項在那裡 */
import { computed } from 'vue'
import { useI18n } from '../i18n'
import PageHero from '../components/PageHero.vue'
import ToolCard from '../components/ToolCard.vue'
import Sections from '../components/Sections.vue'
import MoreTools from '../components/MoreTools.vue'
import YesNoTool from '../features/wheel/YesNoTool.vue'

const { t, entry } = useI18n()
const wheel = computed(() => entry.nav.find((n) => n.page === 'wheel')?.href)
</script>

<template>
  <PageHero />
  <ToolCard page="yesno">
    <YesNoTool />
  </ToolCard>
  <div class="cs-prose">
    <Sections>
      <template #custom>
        <p v-if="wheel"><a :href="wheel">{{ t('sections.custom.link') }}</a></p>
      </template>
    </Sections>
  </div>
  <MoreTools />
</template>
