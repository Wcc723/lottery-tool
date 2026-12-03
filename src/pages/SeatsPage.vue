<script setup lang="ts">
/**
 * 換座位 /lottery-tool/seats/、/lottery-tool/en/seats/。工具本體是 features/seats/SeatsTool.vue（分工見 workspace 的 docs/projects/lottery-tool/build-plan.md）。
 * 列印時整頁只印座位表（SeatsTool 的列印樣式），頁首、說明、頁尾都不印
 */
import PageHero from '../components/PageHero.vue'
import ToolCard from '../components/ToolCard.vue'
import Sections from '../components/Sections.vue'
import MoreTools from '../components/MoreTools.vue'
import SeatsTool from '../features/seats/SeatsTool.vue'
</script>

<template>
  <PageHero />
  <ToolCard page="seats">
    <SeatsTool />
  </ToolCard>
  <div class="cs-prose">
    <Sections />
  </div>
  <MoreTools />
</template>
