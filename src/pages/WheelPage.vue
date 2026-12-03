<script setup lang="ts">
/**
 * 轉盤 /lottery-tool/wheel/（只有 zh-tw）。工具本體是 features/wheel/WheelTool.vue（狀態、保存、攤位模式都在裡面），
 * 這頁只組裝：PageHero、ToolCard（抽法分頁列加轉盤）、說明、本站其他抽籤工具（分工見 workspace 的 docs/projects/lottery-tool/build-plan.md）
 */
import PageHero from '../components/PageHero.vue'
import ToolCard from '../components/ToolCard.vue'
import Sections from '../components/Sections.vue'
import MoreTools from '../components/MoreTools.vue'
import WheelTool from '../features/wheel/WheelTool.vue'
</script>

<template>
  <PageHero />
  <ToolCard page="wheel">
    <WheelTool />
  </ToolCard>
  <div class="cs-prose">
    <Sections />
  </div>
  <MoreTools />
</template>
