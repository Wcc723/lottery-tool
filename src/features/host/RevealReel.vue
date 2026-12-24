<script setup lang="ts">
/**
 * 揭曉的滾動名字條：一列名字（最後一個是得獎者）往上滑、減速、停在得獎者。結果早就決定了（use-session 的 drawNext），
 * 這只是動畫；整條 aria-hidden，報讀器聽的是停下來之後的播報。主持台與投影都用，大小由外層的 class 決定：
 *   --lt-reel-h（一格的高度）、--lt-reel-max（字級上限）、--lt-reel-min（字級下限）
 * delay 毫秒後開始滑，ms 毫秒滑完；什麼時候算「停了」由呼叫端的計時決定（reel.mjs 的 rollPlan）
 */
import { computed } from 'vue'
import { visualLength } from './reel.mjs'

const props = withDefaults(defineProps<{ names: string[]; ms: number; delay?: number; spacing?: number }>(), { delay: 0, spacing: 0.04 })

/** 起點、延遲、時間都交給 CSS animation：以前每條自己計時、先量一次版面再加 transition，一次抽 999 位時 Safari 要停住 10 秒 */
const style = computed(() => {
  const n = props.names.length
  if (n < 2) return undefined
  return { '--lt-reel-to': `${(-(n - 1) / n * 100).toFixed(4)}%`, animationDuration: `${props.ms}ms`, animationDelay: `${props.delay}ms` }
})
</script>

<template>
  <span class="lt-reel" aria-hidden="true">
    <span :class="['lt-reel__strip', style && 'is-rolling']" :style="style">
      <span v-for="(nm, i) in names" :key="i" class="lt-reel__item" :style="{ '--lt-len': String(visualLength(nm, spacing)) }">{{ nm }}</span>
    </span>
  </span>
</template>

<style>
@layer cs.components {
  .lt-reel {
    --lt-reel-h: 80px; --lt-reel-max: 72px; --lt-reel-min: 16px;
    display: block; inline-size: 100%; block-size: var(--lt-reel-h); overflow: hidden; container-type: inline-size;
    -webkit-mask-image: linear-gradient(180deg, transparent 0, #000 22%, #000 78%, transparent 100%);
    mask-image: linear-gradient(180deg, transparent 0, #000 22%, #000 78%, transparent 100%);
  }
  .lt-reel__strip { display: flex; flex-direction: column; will-change: transform; }
  .lt-reel__strip.is-rolling { animation: lt-reel-roll 1.8s cubic-bezier(.12, .72, .16, 1) both; }
  @keyframes lt-reel-roll { from { transform: translateY(0); } to { transform: translateY(var(--lt-reel-to, 0)); } }
  .lt-reel__item {
    flex: none; block-size: var(--lt-reel-h); display: flex; align-items: center; justify-content: center;
    white-space: nowrap; overflow: hidden; line-height: 1; font-weight: 900; letter-spacing: .04em;
    font-size: clamp(var(--lt-reel-min), calc((100cqi - 4px) / var(--lt-len, 3)), var(--lt-reel-max));
  }
  @media (prefers-reduced-motion: reduce) { .lt-reel__strip.is-rolling { animation: none; transform: translateY(var(--lt-reel-to, 0)); } }
}
</style>
