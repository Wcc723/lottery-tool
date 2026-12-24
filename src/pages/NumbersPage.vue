<script setup lang="ts">
/** 抽號碼與數字轉盤 /lottery-tool/numbers/（工具本體是 features/numbers/NumbersTool.vue）。說明裡連到同語系首頁的號碼模式（照獎項抽）與轉盤頁（自己打選項） */
import { computed } from 'vue'
import { useI18n } from '../i18n'
import PageHero from '../components/PageHero.vue'
import ToolCard from '../components/ToolCard.vue'
import Sections from '../components/Sections.vue'
import MoreTools from '../components/MoreTools.vue'
import NumbersTool from '../features/numbers/NumbersTool.vue'

const { t, entry } = useI18n()
const hrefOf = (page: string) => entry.nav.find((n) => n.page === page)?.href
const prizes = computed(() => { const home = hrefOf('home'); return home && `${home}#numbers` })
const wheel = computed(() => hrefOf('wheel'))
</script>

<template>
  <PageHero />
  <ToolCard page="numpick">
    <NumbersTool />
  </ToolCard>
  <div class="cs-prose">
    <Sections>
      <template #prizes>
        <p v-if="prizes"><a :href="prizes">{{ t('sections.prizes.link') }}</a></p>
      </template>
      <template #custom>
        <p v-if="wheel"><a :href="wheel">{{ t('sections.custom.link') }}</a></p>
      </template>
    </Sections>
  </div>
  <MoreTools />
</template>
