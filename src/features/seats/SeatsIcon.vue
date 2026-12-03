<script setup lang="ts">
/** 換座位用的圖示（lib/icons.mjs 的形狀，一個一個畫，不用 v-html）。一律是裝飾：意思由旁邊的字或按鈕的 aria-label 說 */
import { computed } from 'vue'
import { ICON_SVG_ATTRS, iconShapes, iconStroke } from '../../lib/icons.mjs'

const props = withDefaults(defineProps<{ name: string; size?: number; stroke?: number }>(), { size: 18, stroke: 0 })
const shapes = computed(() => iconShapes(props.name))
</script>

<template>
  <svg v-bind="ICON_SVG_ATTRS" :width="size" :height="size" :stroke-width="stroke || iconStroke(name)" class="lt-seats-icon">
    <component :is="s.tag" v-for="(s, i) in shapes" :key="i" v-bind="s.attrs" />
  </svg>
</template>
