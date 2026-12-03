<script setup lang="ts">
/**
 * 工具區：上面是「抽法」選單（ModeTabs，跟框框分開的一排，站長 2026-12-03「不同的抽獎方法拉出來，像是獨立的選單在當前框框上方」），
 * 下面是這一頁的工具卡（slot）。各功能把自己的元件放進 slot，不改這個框。
 * SSR 畫得出每頁的初始狀態（首頁是名單抽獎與範例名單）；保存的進度、網址的 #hash 都在掛載後才套用
 */
import ModeTabs from './ModeTabs.vue'

defineProps<{ page: string; mode?: string }>()
</script>

<template>
  <div class="lt-tool" :data-lt-page="page">
    <ModeTabs :page="page" :mode="mode" />
    <section class="lt-card c3d">
      <div class="lt-card__body">
        <slot />
      </div>
    </section>
  </div>
</template>
