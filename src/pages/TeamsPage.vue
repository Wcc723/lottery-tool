<script setup lang="ts">
/**
 * 分組 /lottery-tool/teams/、/lottery-tool/en/teams/。工具本體是 features/teams/TeamsTool.vue（分工見 workspace 的
 * docs/projects/lottery-tool/build-plan.md 第 11 節）。SSR 畫這個語系的範例與範例結果；保存的資料掛載後才讀
 */
import PageHero from '../components/PageHero.vue'
import ToolCard from '../components/ToolCard.vue'
import Sections from '../components/Sections.vue'
import MoreTools from '../components/MoreTools.vue'
import TeamsTool from '../features/teams/TeamsTool.vue'
</script>

<template>
  <PageHero />
  <ToolCard page="teams">
    <TeamsTool />
  </ToolCard>
  <div class="cs-prose">
    <Sections />
  </div>
  <MoreTools />
</template>
