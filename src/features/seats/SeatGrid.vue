<script setup lang="ts">
/**
 * 教室的座位格：講台條加一格一格的座位按鈕（設計稿 Seats.dc.html）。
 *   - 點座位、Enter、空白鍵：選這個座位；再選另一個就互換（動作在 use-seats.ts）
 *   - 方向鍵照畫面的方向移動（講台在下面時表是轉過來的），Home、End 到這一列的頭尾；整格只有一個 Tab 停點（roving tabindex）
 *   - 拖放（桌機）：把座位或「還沒有座位」的名字拖到另一個座位，坐過去並固定；觸控螢幕用點的
 *   - 名字一律是文字插值，不當 HTML
 */
import { computed, ref } from 'vue'
import { useI18n } from '../../i18n'
import SeatsIcon from './SeatsIcon.vue'
import type { SeatsStore } from './use-seats'

const props = defineProps<{ store: SeatsStore; hintId: string }>()
const { t } = useI18n()
const s = computed(() => props.store.state.value)
const dropIdx = ref<number | null>(null)
const dragIdx = ref<number | null>(null)

const gridLabel = computed(() => t(s.value.front === 'bottom' ? 'layout.gridBottom' : 'layout.gridTop', { rows: s.value.rows, cols: s.value.cols }))
const isPinned = (i: number) => { const id = s.value.seats[i]; return !!id && props.store.pinnedSet.value.has(id) }
const selected = (i: number) => props.store.sel.value?.kind === 'seat' && props.store.sel.value.index === i
function seatClass(i: number) {
  const id = s.value.seats[i]
  return ['lt-seats-seat', {
    'is-pinned': !!id && props.store.pinnedSet.value.has(id),
    'is-empty': !id,
    'is-drop': dropIdx.value === i,
    'is-dragging': dragIdx.value === i,
  }]
}

const seatOf = (target: EventTarget | null) => (target instanceof Element ? target.closest<HTMLElement>('[data-seat]') : null)
const indexOf = (el: HTMLElement) => Number(el.dataset.seat)

function onClick(e: MouseEvent) {
  const b = seatOf(e.target)
  if (b) props.store.activateSeat(indexOf(b))
}

function onFocusIn(e: FocusEvent) {
  const b = seatOf(e.target)
  if (b) props.store.focusIdx.value = indexOf(b)
}

function onKey(e: KeyboardEvent) {
  const b = seatOf(e.target)
  if (!b) return
  const list = props.store.order.value
  const k = list.indexOf(indexOf(b))
  const cols = s.value.cols
  let next = -1
  switch (e.key) {
    case 'ArrowLeft': if (k % cols > 0) next = k - 1; break
    case 'ArrowRight': if (k % cols < cols - 1) next = k + 1; break
    case 'ArrowUp': if (k - cols >= 0) next = k - cols; break
    case 'ArrowDown': if (k + cols < list.length) next = k + cols; break
    case 'Home': next = k - (k % cols); break
    case 'End': next = Math.min(list.length - 1, k - (k % cols) + cols - 1); break
    default: return
  }
  e.preventDefault()
  if (next < 0) return
  const i = list[next]
  props.store.focusIdx.value = i
  b.parentElement?.querySelector<HTMLElement>(`[data-seat="${i}"]`)?.focus()
}

function onDragStart(e: DragEvent) {
  const b = seatOf(e.target)
  if (!b) return
  const i = indexOf(b)
  const id = s.value.seats[i]
  if (!id) { e.preventDefault(); return }
  props.store.drag.value = { kind: 'seat', index: i }
  dragIdx.value = i
  try {
    if (e.dataTransfer) {
      e.dataTransfer.effectAllowed = 'move'
      e.dataTransfer.setData('text/plain', props.store.nameOf(id))
    }
  } catch { /* 有些瀏覽器不給設，照樣拖 */ }
}
function onDragOver(e: DragEvent) {
  const b = seatOf(e.target)
  if (!b || !props.store.drag.value) return
  e.preventDefault()
  if (e.dataTransfer) e.dataTransfer.dropEffect = 'move'
  dropIdx.value = indexOf(b)
}
function onDragLeave(e: DragEvent) {
  const b = seatOf(e.target)
  if (b && (!(e.relatedTarget instanceof Node) || !b.contains(e.relatedTarget)) && dropIdx.value === indexOf(b)) dropIdx.value = null
}
function onDrop(e: DragEvent) {
  const b = seatOf(e.target)
  dropIdx.value = null
  dragIdx.value = null
  if (!b || !props.store.drag.value) return
  e.preventDefault()
  props.store.dropOn(indexOf(b))
}
function onDragEnd() {
  dropIdx.value = null
  dragIdx.value = null
  props.store.drag.value = null
}
</script>

<template>
  <div class="lt-seats-scroll">
    <div class="lt-seats-plan" :style="{ '--lt-seats-cols': s.cols }">
      <div v-if="s.front === 'top'" class="lt-seats-front">
        <SeatsIcon name="present" />{{ t('layout.front') }}
      </div>
      <div
        :class="['lt-seats-grid', store.shuffling.value && 'is-shuffling']"
        role="group"
        :aria-label="gridLabel"
        :aria-describedby="hintId"
        @click="onClick"
        @keydown="onKey"
        @focusin="onFocusIn"
        @dragstart="onDragStart"
        @dragover="onDragOver"
        @dragleave="onDragLeave"
        @drop="onDrop"
        @dragend="onDragEnd"
      >
        <button
          v-for="(i, k) in store.order.value"
          :key="i"
          type="button"
          :class="seatClass(i)"
          :aria-label="store.seatLabel(i)"
          :aria-pressed="selected(i) ? 'true' : 'false'"
          :tabindex="i === store.focusIdx.value ? 0 : -1"
          :draggable="s.seats[i] ? 'true' : 'false'"
          :data-seat="i"
          :style="{ '--lt-seats-i': k }"
        >
          <SeatsIcon v-if="isPinned(i)" name="lock" :size="15" :stroke="2.4" />
          <span v-if="s.seats[i]" class="lt-seats-seat__name">{{ store.nameOf(s.seats[i]) }}</span>
          <span v-else>{{ t('seat.emptyText') }}</span>
        </button>
      </div>
      <div v-if="s.front === 'bottom'" class="lt-seats-front">
        <SeatsIcon name="present" />{{ t('layout.front') }}
      </div>
    </div>
  </div>
</template>

<style>
@layer cs.components {
  /* 窄螢幕時座位格在自己的框裡左右滑，整頁不會變寬；留 6px 給焦點框 */
  .lt-seats-scroll {
    max-inline-size: calc(100% + 12px); margin: -6px; padding: 6px;
    overflow-x: auto; overscroll-behavior-x: contain; -webkit-overflow-scrolling: touch;
  }
  .lt-seats-plan {
    --lt-seats-cols: 6; display: flex; flex-direction: column; gap: 10px;
    min-inline-size: calc(var(--lt-seats-cols) * 76px + (var(--lt-seats-cols) - 1) * 10px);
  }
  .lt-seats-front {
    display: flex; align-items: center; justify-content: center; gap: 8px; min-block-size: 40px; padding: 4px 12px;
    border: var(--cs-size-border) dashed var(--cs-gray-500); border-radius: var(--cs-radius-input);
    background: var(--cs-section); color: var(--cs-text-2); font-size: 14px; font-weight: 800; text-align: center;
  }
  .lt-seats-front svg { flex: none; }
  .lt-seats-grid { display: grid; grid-template-columns: repeat(var(--lt-seats-cols), minmax(0, 1fr)); gap: 10px; }

  .lt-seats-seat {
    position: relative; display: flex; align-items: center; justify-content: center; gap: 6px;
    inline-size: 100%; min-inline-size: 0; block-size: 60px; padding: 0 8px;
    border: var(--cs-size-border) solid var(--cs-gray-400); border-radius: var(--cs-radius-button);
    background: var(--cs-bg); color: var(--cs-text); font-size: 16px; font-weight: 800; line-height: 1.2;
    cursor: pointer; -webkit-tap-highlight-color: transparent;
    transition: border-color .12s ease, background-color .12s ease, box-shadow .12s ease;
  }
  .lt-seats-seat:hover { border-color: var(--cs-gray-500); background: var(--cs-gray-50); }
  .lt-seats-seat__name { min-inline-size: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .lt-seats-seat svg { flex: none; }
  .lt-seats-seat.is-pinned { border-color: var(--cs-primary); background: var(--cs-soft); color: var(--cs-blue-800); }
  .lt-seats-seat.is-pinned svg { color: var(--cs-link); }
  .lt-seats-seat.is-empty { border-style: dashed; background: var(--cs-section); color: var(--cs-text-2); font-size: 14px; font-weight: 700; }
  .lt-seats-seat[draggable="true"] { cursor: grab; }
  .lt-seats-seat[aria-pressed="true"] {
    border-color: var(--cs-yellow-600); background: var(--cs-yellow-50); color: var(--cs-text); box-shadow: 0 0 0 3px var(--cs-yellow-200);
  }
  .lt-seats-seat.is-drop { border: var(--cs-size-border) dashed var(--cs-primary); background: var(--cs-soft); color: var(--cs-blue-800); }
  .lt-seats-seat.is-dragging { opacity: .5; }
  .lt-seats-grid.is-shuffling .lt-seats-seat {
    animation: lt-seats-pop .32s ease both; animation-delay: calc(min(var(--lt-seats-i, 0), 40) * 12ms);
  }
  @keyframes lt-seats-pop {
    0% { transform: scale(.86) rotate(-2deg); opacity: .2; }
    60% { transform: scale(1.04); opacity: 1; }
    100% { transform: none; opacity: 1; }
  }
  @media (prefers-reduced-motion: reduce) {
    .lt-seats-grid.is-shuffling .lt-seats-seat { animation: none; }
  }
  @media (max-width: 639px) {
    .lt-seats-plan { min-inline-size: calc(var(--lt-seats-cols) * 64px + (var(--lt-seats-cols) - 1) * 8px); gap: 8px; }
    .lt-seats-grid { gap: 8px; }
    .lt-seats-seat { block-size: 56px; padding: 0 6px; font-size: 15px; }
  }
  @media (forced-colors: active) {
    .lt-seats-seat[aria-pressed="true"], .lt-seats-seat.is-drop { forced-color-adjust: none; border-color: Highlight; background: Highlight; color: HighlightText; }
    .lt-seats-seat.is-pinned { border-width: 4px; }
  }
}
</style>
