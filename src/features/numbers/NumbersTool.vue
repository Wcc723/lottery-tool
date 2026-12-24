<script setup lang="ts">
/**
 * 抽號碼與數字轉盤（/lottery-tool/numbers/）：打開就是 1 到 10，按一下就抽。最上面一列是畫面切換與範圍，左欄是舞台，
 * 右欄是跳過、抽過的不再出現、抽過的號碼；767px 以下上下排。狀態在 use-numbers.ts，規則在 numbers.mjs。
 * 要照獎項抽、匯出名單在首頁的「號碼 1 到 N」，這裡不做（docs/projects/lottery-tool/numbers-2026-12-24/keyword-split.md）
 */
import { computed, nextTick, ref, useId, useTemplateRef, watch } from 'vue'
import { useI18n } from '../../i18n'
import { useHotkeys } from '../../composables/use-hotkeys'
import CopyButton from '../../components/CopyButton.vue'
import SegControl from '../../components/SegControl.vue'
import StageDialog from '../../components/StageDialog.vue'
import WheelIcon from '../wheel/WheelIcon.vue'
import NumbersStage from './NumbersStage.vue'
import { MAX_SKIP_TEXT, VIEWS } from './numbers.mjs'
import type { View } from './numbers.mjs'
import { useNumbers } from './use-numbers'

const { t } = useI18n()
const stageEl = useTemplateRef<HTMLElement>('stageEl')
const w = useNumbers(stageEl)
const ids = { from: useId(), to: useId(), count: useId(), skip: useId(), skipHint: useId(), note: useId() }

const seg = useTemplateRef<InstanceType<typeof SegControl>>('seg')
/** 亮著的永遠是畫面上真的那一種：號碼太多、轉盤放不下時點「轉盤」還是號碼，把 radio 撥回來（值沒變，Vue 不會自己改）。範圍改小就自動換成轉盤 */
function pickView(v: string | number) {
  w.set({ view: v as View })
  void nextTick(() => {
    for (const el of (seg.value?.$el as HTMLElement | undefined)?.querySelectorAll('input') ?? []) el.checked = el.value === w.view.value
  })
}
/** 轉盤放不下時亮著的是「號碼」，再點它不會有 change：當成選了號碼，之後範圍改小就不會自己換成轉盤 */
function onSegClick(e: MouseEvent) {
  const v = (e.target as HTMLInputElement).value
  if (v === 'numbers' && w.state.view !== v && !w.busy.value) w.set({ view: v })
}
const views = computed(() => VIEWS.map((v) => ({ value: v, label: t(`view.${v}`), disabled: w.busy.value })))
const text = (e: Event) => (e.target as HTMLInputElement).value
const fromBad = computed(() => Number.isNaN(w.range.value.from))
const toBad = computed(() => !w.range.value.valid && !fromBad.value)
/** 正在打跳過的號碼：看不懂的字先只在欄位下面說，離開欄位才放到上面的提示（打到「20-」就跳出來，欄位會一直上下動） */
const typingSkip = ref(false)
const unread = w.unread
const note = computed(() => (unread.value && typingSkip.value ? '' : w.problem.value || w.notice.value))
const latest = computed(() => w.last.value.length)

/** 欄位裡按 Enter 是「填好了」：焦點交給抽的按鈕（手機的鍵盤也跟著收起來），再按一次才抽。直接抽的話，只是想確認輸入的人會不小心開獎 */
function onEnter(e: KeyboardEvent) {
  if (e.isComposing) return
  e.preventDefault()
  if (!w.canDraw.value) return
  stageEl.value?.querySelector<HTMLElement>('[data-np-draw], [data-wheel-spin]')?.focus()
}

/** 按住 Enter 不放：按鈕會一直重複按，只算第一次（空白鍵是放開才算，不會） */
function onHold(e: KeyboardEvent) {
  if (e.repeat && e.key === 'Enter' && e.target instanceof HTMLButtonElement) e.preventDefault()
}
/** 「全部放回」與「復原」在同一個位置互換：按完把焦點交給換上來的那個 */
const acts = useTemplateRef<HTMLElement>('acts')
function swap(run: () => void, next: string) {
  if (w.busy.value) return
  run()
  void nextTick(() => acts.value?.querySelector<HTMLElement>(next)?.focus())
}
/** 提示裡的「全部放回」按完就不見了：焦點交給「抽」 */
function refill(e: MouseEvent) {
  const root = (e.currentTarget as HTMLElement).closest<HTMLElement>('.lt-np-full, .lt-np')
  w.putBack()
  void nextTick(() => root?.querySelector<HTMLElement>('[data-np-draw], [data-wheel-spin]')?.focus())
}

/* ---------- 全螢幕（寫法同轉盤頁） ---------- */
const stage = useTemplateRef<InstanceType<typeof StageDialog>>('stage')
const fullRoot = ref<HTMLElement | null>(null)
const isFull = ref(false)
let opener: HTMLElement | null = null
function openFull(e: MouseEvent) {
  if (isFull.value || !stage.value) return
  opener = e.currentTarget as HTMLElement
  isFull.value = true
  stage.value.open()
  void stage.value.toggleFullscreen()
  void nextTick(() => fullRoot.value?.querySelector<HTMLElement>('[data-np-draw], [data-wheel-spin]')?.focus())
}
function onFullClose() {
  isFull.value = false
  const back = opener
  opener = null
  // 元素全螢幕還沒退出時，瀏覽器不讓外面的元素拿焦點：等退出再還
  const focusBack = () => {
    if (document.fullscreenElement) return
    document.removeEventListener('fullscreenchange', focusBack)
    if (back?.isConnected) back.focus()
  }
  if (document.fullscreenElement) document.addEventListener('fullscreenchange', focusBack)
  else focusBack()
}
useHotkeys({ ' ': () => w.draw() }, { root: () => fullRoot.value, enabled: () => isFull.value })
// 用 Esc 離開元素全螢幕時一起關掉
watch(() => stage.value?.fullscreen, (now, before) => { if (before && !now) stage.value?.close() })
</script>

<template>
  <div class="lt-np" @keydown="onHold">
    <div class="lt-np__bar">
      <SegControl ref="seg" :model-value="w.view.value" :options="views" :legend="t('view.legend')" hide-legend @update:model-value="pickView" @click="onSegClick" />
      <div class="lt-np__tools">
        <button type="button" class="b3d-lite lt-btn-sm lt-np__sound" :aria-pressed="w.sound.enabled.value ? 'true' : 'false'" data-np-sound @click="w.sound.toggle()">
          <WheelIcon :name="w.sound.enabled.value ? 'volume' : 'volume-off'" :size="16" />{{ t('sound') }}
        </button>
        <button type="button" class="b3d-lite lt-btn-sm lt-np__full" data-np-full @click="openFull"><WheelIcon name="fullscreen" :size="16" />{{ t('full.open') }}</button>
      </div>
    </div>

    <div class="lt-np__range" @keydown.enter="onEnter">
      <div class="lt-field">
        <label class="lt-label" :for="ids.from">{{ t('fields.from') }}</label>
        <input
          :id="ids.from" class="lt-input lt-np__input" type="number" inputmode="numeric" step="1" autocomplete="off" data-np-from
          :value="w.state.from" :readonly="w.busy.value" :aria-invalid="fromBad ? 'true' : 'false'" :aria-describedby="note ? ids.note : undefined"
          @input="w.set({ from: text($event) })"
        >
      </div>
      <div class="lt-field">
        <label class="lt-label" :for="ids.to">{{ t('fields.to') }}</label>
        <input
          :id="ids.to" class="lt-input lt-np__input" type="number" inputmode="numeric" step="1" autocomplete="off" data-np-to
          :value="w.state.to" :readonly="w.busy.value" :aria-invalid="toBad ? 'true' : 'false'" :aria-describedby="note ? ids.note : undefined"
          @input="w.set({ to: text($event) })"
        >
      </div>
      <div class="lt-field">
        <label class="lt-label" :for="ids.count">{{ t('fields.count') }}</label>
        <input
          :id="ids.count" class="lt-input lt-np__input" type="number" inputmode="numeric" step="1" min="1" autocomplete="off" data-np-count
          :value="w.state.count" :readonly="w.busy.value" :aria-invalid="w.count.value === null ? 'true' : 'false'" :aria-describedby="note ? ids.note : undefined"
          @input="w.set({ count: text($event) })"
        >
      </div>
      <div class="lt-np__rule">
        <label class="lt-check lt-np__keep">
          <input type="checkbox" :checked="w.state.keepOut" :disabled="w.busy.value" data-np-keepout @change="w.set({ keepOut: ($event.target as HTMLInputElement).checked })">
          <span>{{ t('keepOut') }}</span>
        </label>
        <span v-if="w.range.value.valid && !unread" class="lt-pill lt-np__left" role="status" data-np-left>{{ t('left', { n: w.pool.value.length }) }}</span>
      </div>
    </div>
    <div v-if="note" :class="['lt-note', 'lt-np__note', w.problem.value && !w.exhausted.value ? 'lt-np__error' : 'lt-note--warn']" data-np-note>
      <span :id="ids.note">{{ note }}</span>
      <button v-if="w.exhausted.value" type="button" class="b3d-lite lt-btn-sm" data-np-refill @click="refill"><WheelIcon name="refresh" :size="16" />{{ t('drawn.reset') }}</button>
    </div>

    <div class="lt-np__main">
      <div ref="stageEl" class="lt-np__stage"><NumbersStage :w="w" :still="isFull" /></div>

      <div class="lt-np__side">
        <section class="lt-np__block" aria-labelledby="lt-np-drawn">
          <div class="lt-np__head">
            <h2 id="lt-np-drawn" class="lt-np__h2">{{ t('drawn.h2') }}</h2>
            <span v-if="w.drawn.value.length" class="lt-np__n" data-np-total>{{ t('drawn.total', { n: w.drawn.value.length }) }}</span>
          </div>
          <ol v-if="w.recent.value.length" class="lt-np__drawn" tabindex="0" :aria-label="t('drawn.listLabel')" data-np-drawn>
            <li v-for="(n, i) in w.recent.value" :key="w.drawn.value.length - i" :class="i < latest && 'is-latest'">{{ n }}</li>
          </ol>
          <p v-else class="lt-np__empty">{{ t('drawn.empty') }}</p>
          <p v-if="w.drawn.value.length > w.recent.value.length" class="lt-hint">{{ t('drawn.more', { n: w.recent.value.length }) }}</p>
          <div v-if="w.drawn.value.length || w.undoLog.value" ref="acts" class="lt-np__acts">
            <template v-if="w.drawn.value.length">
              <CopyButton small :text="() => w.list(w.drawn.value)" :label="t('drawn.copy')" data-np-copy />
              <button type="button" class="b3d-lite lt-btn-sm" :aria-disabled="w.busy.value ? 'true' : 'false'" data-np-reset @click="swap(w.putBack, '[data-np-undo]')"><WheelIcon name="refresh" :size="16" />{{ t('drawn.reset') }}</button>
            </template>
            <button v-else type="button" class="b3d-lite lt-btn-sm" data-np-undo @click="swap(w.undo, '[data-np-reset]')"><WheelIcon name="undo" :size="16" />{{ t('drawn.undo') }}</button>
          </div>
          <p v-if="w.persist.blocked.value" class="lt-np__empty">{{ t('tool.storage.blocked') }}</p>
        </section>

        <section class="lt-np__block" aria-labelledby="lt-np-skip">
          <h2 id="lt-np-skip" class="lt-np__h2">{{ t('skip.h2') }}</h2>
          <div class="lt-field">
            <label class="lt-label" :for="ids.skip">{{ t('skip.label') }}</label>
            <input
              :id="ids.skip" class="lt-input" type="text" autocomplete="off" :placeholder="t('skip.placeholder')" :maxlength="MAX_SKIP_TEXT" data-np-skip
              :value="w.state.excludeText" :readonly="w.busy.value" :aria-invalid="unread ? 'true' : 'false'" :aria-describedby="ids.skipHint"
              @input="w.set({ excludeText: text($event) })" @focus="typingSkip = true" @blur="typingSkip = false" @keydown.enter="onEnter"
            >
            <span :id="ids.skipHint" :class="['lt-hint', unread && 'lt-np__unread']" role="status" data-np-skiphint>{{ unread ? t('skip.unread', { text: unread }) : t('skip.hint') }}</span>
          </div>
          <p v-if="w.board.value.length" class="lt-hint">{{ t('skip.hintBoard') }}</p>
          <ul v-if="w.board.value.length" :class="['lt-np__board', w.board.value.length <= 10 && 'lt-np__board--ten']" data-np-board>
            <li v-for="b in w.board.value" :key="b.num">
              <button
                type="button" :class="['lt-np__tile', `is-${b.state}`, b.hit && !w.busy.value && 'is-hit']" :aria-pressed="b.state === 'skipped' ? 'true' : 'false'"
                :aria-label="t(b.state === 'out' ? 'skip.tileOut' : 'skip.tile', { n: b.num })" @click="w.toggleSkip(b.num)"
              >{{ b.num }}</button>
            </li>
          </ul>
        </section>
      </div>
    </div>

    <StageDialog ref="stage" :label="t('full.label')" @close="onFullClose">
      <div ref="fullRoot" class="lt-np-full" data-np-fullscreen @keydown="onHold">
        <div class="lt-np-full__top">
          <span class="lt-pill">{{ t('left', { n: w.pool.value.length }) }}</span>
          <button type="button" class="b3d-lite lt-btn-sm" data-np-exit @click="stage?.close()"><WheelIcon name="close" :size="16" />{{ t('full.exit') }}</button>
        </div>
        <NumbersStage :w="w" big />
        <p class="lt-np-full__hint">
          {{ w.problem.value || t('full.key') }}
          <button v-if="w.exhausted.value" type="button" class="b3d-lite lt-btn-sm" data-np-refill @click="refill"><WheelIcon name="refresh" :size="16" />{{ t('drawn.reset') }}</button>
        </p>
      </div>
    </StageDialog>
  </div>
</template>

<style>
@layer cs.components {
  .lt-np { display: flex; flex-direction: column; gap: 18px; min-inline-size: 0; }
  .lt-np__bar { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 12px; }
  .lt-np__tools { display: flex; flex-wrap: wrap; gap: 10px; padding-block-end: var(--cs-shadow-depth); }
  .lt-np .lt-btn-sm { gap: 6px; }
  .lt-np .lt-np__sound[aria-pressed="false"] { color: var(--cs-text-2); }
  .lt-np__range { display: flex; flex-wrap: wrap; align-items: flex-end; gap: 14px; }
  .lt-np__input { inline-size: 156px; padding-inline: 12px; font-family: var(--cs-font-mono); font-size: 18px; font-weight: 700; }
  .lt-np .lt-pill { padding: 4px 12px; border-radius: var(--cs-radius-pill); background: var(--cs-soft); color: var(--cs-blue-800); font-size: 14px; font-weight: 700; }
  .lt-np__rule { display: flex; align-items: center; gap: 14px; min-inline-size: 0; }
  .lt-np__keep { gap: 8px; min-inline-size: 0; min-block-size: 48px; }
  .lt-np__left { flex: none; white-space: nowrap; }
  .lt-np__note { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 8px 16px; }
  .lt-np__error { border: 1px solid var(--cs-red-200); background: var(--cs-red-50); color: var(--cs-red-800); }

  .lt-np__main { display: grid; grid-template-columns: minmax(0, 11fr) minmax(0, 9fr); align-items: start; gap: 24px 32px; min-inline-size: 0; }
  .lt-np__stage { min-inline-size: 0; }
  .lt-np__side { container-type: inline-size; display: flex; flex-direction: column; gap: 26px; min-inline-size: 0; }
  .lt-np__block { display: flex; flex-direction: column; gap: 10px; min-inline-size: 0; }
  .lt-np__head { display: flex; flex-wrap: wrap; align-items: baseline; justify-content: space-between; gap: 6px 12px; }
  .lt-np__h2 { font-size: 20px; font-weight: 800; }
  .lt-np__n, .lt-np__empty { color: var(--cs-text-2); font-size: 15px; }
  .lt-np__drawn { display: flex; flex-wrap: wrap; align-content: flex-start; gap: 6px; max-block-size: 180px; margin: 0; padding: 2px; overflow-y: auto; list-style: none; }
  .lt-np__drawn:focus-visible { outline: var(--cs-size-focus-ring) solid var(--cs-primary); outline-offset: 2px; }
  .lt-np__drawn li { min-inline-size: 40px; padding: 3px 10px; border-radius: var(--cs-radius-pill); background: var(--cs-soft); color: var(--cs-blue-800); font-size: 15px; font-weight: 700; text-align: center; font-variant-numeric: tabular-nums; }
  .lt-np__drawn li.is-latest { background: var(--cs-blue-btn-face); color: var(--cs-blue-btn-text); }
  .lt-np .lt-input[aria-invalid="true"] { border-color: var(--cs-red-700); }
  .lt-np .lt-np__unread { color: var(--cs-red-700); font-weight: 700; }
  .lt-np__acts { display: flex; flex-wrap: wrap; gap: 10px; padding-block-end: var(--cs-shadow-depth); }
  .lt-np__acts [aria-disabled="true"] { color: var(--cs-text-2); cursor: not-allowed; }

  .lt-np__board { display: grid; grid-template-columns: repeat(auto-fill, minmax(44px, 1fr)); gap: 6px; margin: 0; padding: 0; list-style: none; }
  .lt-np__board--ten { grid-template-columns: repeat(5, minmax(0, 1fr)); }
  @container (min-width: 440px) { .lt-np__board { grid-template-columns: repeat(10, minmax(0, 1fr)); gap: 5px; } }
  .lt-np__tile {
    inline-size: 100%; min-block-size: 44px; padding: 0; border: 1px solid var(--cs-blue-200); border-radius: var(--cs-radius-code); background: var(--cs-bg); color: var(--cs-text);
    font: inherit; font-size: 16px; font-weight: 700; font-variant-numeric: tabular-nums; cursor: pointer; -webkit-tap-highlight-color: transparent;
  }
  .lt-np__tile:hover { background: var(--cs-section); }
  .lt-np__tile:focus-visible { outline: var(--cs-size-focus-ring) solid var(--cs-primary); outline-offset: 2px; }
  .lt-np__tile.is-out { border-color: transparent; background: var(--cs-soft); color: var(--cs-blue-800); }
  .lt-np__tile.is-skipped { border: 2px dashed var(--cs-gray-400); background: none; color: var(--cs-text-2); text-decoration: line-through; }
  .lt-np__tile.is-hit { border-color: var(--cs-blue-btn-face); background: var(--cs-blue-btn-face); color: var(--cs-blue-btn-text); }

  .lt-np-full {
    display: flex; flex-direction: column; gap: 12px; min-block-size: 100%;
    padding: max(16px, env(safe-area-inset-top, 0px)) max(16px, env(safe-area-inset-right, 0px)) max(16px, env(safe-area-inset-bottom, 0px)) max(16px, env(safe-area-inset-left, 0px));
  }
  .lt-np-full__top { display: flex; align-items: center; justify-content: space-between; gap: 12px; }
  .lt-np-full .lt-btn-sm { gap: 6px; }
  .lt-np-full__hint { display: flex; flex-wrap: wrap; align-items: center; justify-content: center; gap: 6px 16px; padding-block-end: var(--cs-shadow-depth); color: var(--cs-text-2); font-size: 15px; font-weight: 700; text-align: center; }

  @media (max-width: 767px) {
    .lt-np { gap: 14px; }
    .lt-np__main { grid-template-columns: minmax(0, 1fr); }
    /* 從、到要看得到完整的九位數（字小於 16px 時 iOS 會放大畫面） */
    .lt-np__range { display: grid; grid-template-columns: minmax(0, 7fr) minmax(0, 7fr) minmax(0, 5fr); gap: 10px 8px; }
    .lt-np__input { inline-size: 100%; padding-inline: 6px; font-size: 16px; appearance: textfield; }
    .lt-np__input::-webkit-inner-spin-button { appearance: none; margin: 0; }
    .lt-np__rule { grid-column: 1 / -1; justify-content: space-between; gap: 10px; }
    .lt-np__keep { min-block-size: var(--cs-size-tap); font-size: 15px; line-height: 1.35; }
    .lt-np__full { display: none; }
  }
}
</style>
