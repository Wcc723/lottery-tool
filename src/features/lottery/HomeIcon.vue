<script setup lang="ts">
/** 介面圖示（lib/icons.mjs 的形狀，一個一個畫，不用 v-html）。一律是裝飾：aria-hidden，意思由旁邊的字或按鈕的 aria-label 說 */
import { computed } from 'vue'
import { ICON_SVG_ATTRS, iconShapes, iconStroke } from '../../lib/icons.mjs'

const props = withDefaults(defineProps<{ name: string; size?: number }>(), { size: 18 })
const shapes = computed(() => iconShapes(props.name))
</script>

<template>
  <svg v-bind="ICON_SVG_ATTRS" class="lt-icon" :width="size" :height="size" :stroke-width="iconStroke(name)">
    <component :is="s.tag" v-for="(s, i) in shapes" :key="i" v-bind="s.attrs" />
  </svg>
</template>
