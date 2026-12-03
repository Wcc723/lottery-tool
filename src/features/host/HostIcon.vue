<script setup lang="ts">
/**
 * 介面圖示（lib/icons.mjs 的形狀，一個一個畫節點，不用 v-html）。一律是裝飾（aria-hidden），意思由旁邊的字或按鈕的 aria-label 說。
 * 主持台與投影都用；要給其他功能共用時由整合的人搬到 src/components/
 */
import { computed } from 'vue'
import { ICON_SVG_ATTRS, iconShapes, iconStroke } from '../../lib/icons.mjs'

const props = withDefaults(defineProps<{ name: string; size?: number }>(), { size: 18 })
const shapes = computed(() => iconShapes(props.name))
</script>

<template>
  <svg v-bind="ICON_SVG_ATTRS" :width="size" :height="size" :stroke-width="iconStroke(name)">
    <component :is="s.tag" v-for="(s, i) in shapes" :key="i" v-bind="s.attrs" />
  </svg>
</template>
