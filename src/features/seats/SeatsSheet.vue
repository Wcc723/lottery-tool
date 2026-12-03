<script setup lang="ts">
/**
 * 印出來的座位表：標題、日期、講台、座位（照畫面的方向）。兩種用法：
 *   - variant 'print'：平常不顯示，@media print 時是整頁唯一印出來的東西（SeatsTool 的列印樣式）
 *   - variant 'mini'：側欄的列印預覽縮圖，只畫格子（坐人的格子塗色、空位虛線），不寫名字：字太小，量版面的檢查（最小字級）也不准
 * 紙張大小與方向交給瀏覽器的列印設定（台灣預設 A4）。日期由 use-seats.ts 在掛載後、列印前算，SSR 是空的
 */
import { computed } from 'vue'
import { displayOrder, type SeatState } from './seats.mjs'
import SeatsIcon from './SeatsIcon.vue'

const props = defineProps<{ state: SeatState; names: Record<string, string>; title: string; date: string; front: string; variant: 'print' | 'mini' }>()
const order = computed(() => displayOrder(props.state.rows, props.state.cols, props.state.front))
const label = (i: number) => {
  const id = props.state.seats[i]
  return props.variant === 'print' && id ? props.names[id] ?? '' : ''
}
</script>

<template>
  <div :class="['lt-seats-sheet', `lt-seats-sheet--${variant}`]" :style="{ '--lt-seats-cols': state.cols, '--lt-seats-rows': state.rows }">
    <div class="lt-seats-sheet__head">
      <span class="lt-seats-sheet__title">{{ title }}</span>
      <span class="lt-seats-sheet__date">{{ date }}</span>
    </div>
    <div v-if="state.front === 'top'" class="lt-seats-sheet__front">
      <SeatsIcon v-if="variant === 'print'" name="present" :size="16" />{{ variant === 'print' ? front : '' }}
    </div>
    <div class="lt-seats-sheet__grid">
      <span
        v-for="i in order"
        :key="i"
        :class="['lt-seats-sheet__seat', !state.seats[i] && 'is-empty']"
      >{{ label(i) }}</span>
    </div>
    <div v-if="state.front === 'bottom'" class="lt-seats-sheet__front">
      <SeatsIcon v-if="variant === 'print'" name="present" :size="16" />{{ variant === 'print' ? front : '' }}
    </div>
  </div>
</template>

<style>
@layer cs.components {
  .lt-seats-sheet { display: flex; flex-direction: column; background: #fff; color: var(--cs-text); }
  .lt-seats-sheet__head { display: flex; justify-content: space-between; align-items: baseline; gap: 12px; }
  .lt-seats-sheet__title { min-inline-size: 0; font-weight: 800; overflow-wrap: anywhere; }
  .lt-seats-sheet__date { flex: none; color: var(--cs-text-2); white-space: nowrap; }
  .lt-seats-sheet__front {
    display: flex; align-items: center; justify-content: center; gap: 8px;
    border: var(--cs-size-border) dashed var(--cs-gray-500); color: var(--cs-text-2); font-weight: 800;
  }
  .lt-seats-sheet__grid { display: grid; grid-template-columns: repeat(var(--lt-seats-cols), minmax(0, 1fr)); }
  .lt-seats-sheet__seat {
    display: flex; align-items: center; justify-content: center; min-inline-size: 0;
    border: var(--cs-size-border) solid var(--cs-gray-500); text-align: center; overflow-wrap: anywhere;
  }
  .lt-seats-sheet__seat.is-empty { border-style: dashed; border-color: var(--cs-gray-400); }

  /* 側欄的縮圖：只有格子 */
  .lt-seats-sheet--mini {
    gap: 6px; padding: 12px 14px; border: var(--cs-size-border) solid var(--cs-line-2); border-radius: 6px; box-shadow: 0 4px 0 var(--cs-line);
  }
  .lt-seats-sheet--mini .lt-seats-sheet__head { font-size: 13px; line-height: 1.3; }
  .lt-seats-sheet--mini .lt-seats-sheet__front { block-size: 10px; border-width: 1px; border-radius: 3px; }
  .lt-seats-sheet--mini .lt-seats-sheet__grid { gap: 3px; }
  .lt-seats-sheet--mini .lt-seats-sheet__seat { block-size: 14px; border-width: 1px; border-radius: 3px; background: var(--cs-blue-100); border-color: var(--cs-blue-300); }
  .lt-seats-sheet--mini .lt-seats-sheet__seat.is-empty { background: transparent; border-color: var(--cs-gray-400); }

  /* 印出來的那張：平常不顯示 */
  .lt-seats-sheet--print { display: none; }
  @media print {
    .lt-seats-sheet--print { display: flex; gap: 4mm; inline-size: 100%; color: #000; }
    .lt-seats-sheet--print .lt-seats-sheet__head { font-size: 16pt; }
    .lt-seats-sheet--print .lt-seats-sheet__date { font-size: 11pt; color: #333; }
    .lt-seats-sheet--print .lt-seats-sheet__front { min-block-size: 9mm; border-radius: 2mm; font-size: 11pt; color: #333; border-color: #666; }
    .lt-seats-sheet--print .lt-seats-sheet__grid { gap: 2.5mm; }
    .lt-seats-sheet--print .lt-seats-sheet__seat {
      min-block-size: clamp(12mm, calc(150mm / var(--lt-seats-rows)), 24mm); padding: 1mm 1.5mm; border-radius: 2mm; border-color: #555;
      font-size: clamp(8pt, calc(90pt / var(--lt-seats-cols)), 16pt); font-weight: 800; line-height: 1.15; break-inside: avoid;
    }
    .lt-seats-sheet--print .lt-seats-sheet__seat.is-empty { border-color: #aaa; }
  }
}
</style>
