<script setup lang="ts">
/** 留言抽獎用的圖示（lib/icons.mjs 的形狀，一個一個畫，不用 v-html）。一律是裝飾：aria-hidden，意思由旁邊的字說 */
import { ICON_SVG_ATTRS, iconShapes, iconStroke } from '../../lib/icons.mjs'

withDefaults(defineProps<{ name: string; size?: number }>(), { size: 18 })
</script>

<template>
  <svg v-bind="ICON_SVG_ATTRS" class="lt-cm-icon" :width="size" :height="size" :stroke-width="iconStroke(name)">
    <component :is="s.tag" v-for="(s, i) in iconShapes(name)" :key="i" v-bind="s.attrs" />
  </svg>
</template>
