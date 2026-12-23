<script setup lang="ts">
/**
 * 是非轉盤（/lottery-tool/yes-or-no-wheel/）：打開就能轉。左欄是轉盤，右欄是結果、模式、次數與最近 10 次；767px 以下上下排：轉盤、結果、其他。
 * 轉盤用 WheelStage（跟轉盤頁同一個），狀態在 use-yesno.ts，規則在 yesno.mjs。結果的位置一開始就留好，轉完不會把下面推走；
 * 三戰兩勝還沒分出勝負時，結果框不上色、小字寫「這次」，才不會看起來已經贏了（2026-12-23 兩個第一次用的人都看錯）
 */
import { computed, useTemplateRef } from 'vue'
import { useI18n } from '../../i18n'
import { toneStyle } from '../../lib/palette.mjs'
import SegControl from '../../components/SegControl.vue'
import WheelStage from './WheelStage.vue'
import WheelIcon from './WheelIcon.vue'
import { COLORS, MODES, WINS } from './yesno.mjs'
import type { Answer, Mode } from './yesno.mjs'
import { useYesNo } from './use-yesno'

const { t } = useI18n()
const resultEl = useTemplateRef<HTMLElement>('resultEl')
const w = useYesNo(resultEl)

const modes = computed(() => MODES.map((m) => ({ value: m, label: t(`mode.${m}`), disabled: w.spinning.value })))
/** 結果的大字：三戰兩勝分出勝負時是贏的那個 */
const shown = computed<Answer | null>(() => (w.spinning.value ? null : (w.winner.value?.answer ?? w.state.last)))
const big = computed(() => (w.spinning.value ? t('result.spinning') : shown.value ? w.names.value[shown.value] : t('result.none')))
const detail = computed(() => {
  const win = w.winner.value
  if (win) return t('result.win', { answer: w.names.value[win.answer], a: win.wins, b: win.losses })
  return w.nextInRound.value ? t('result.round', { n: w.nextInRound.value }) : ''
})
/** 最近的結果由舊到新，跟三戰兩勝的順序一樣，最新的在最後、顏色最深 */
const recent = computed(() => [...w.state.recent].reverse())
const tone = (a: Answer) => toneStyle(COLORS[a])
/** 三戰兩勝的三個位置：轉出來的寫答案，還沒轉的是空的 */
const slots = computed(() => Array.from({ length: WINS * 2 - 1 }, (_, i) => w.state.round[i] ?? null))
</script>

<template>
  <div class="lt-yn">
    <div class="lt-yn__stage"><WheelStage /></div>
    <div ref="resultEl" :class="['lt-yn__result', shown && !w.nextInRound.value && 'is-shown']" :style="shown ? tone(shown) : undefined" data-yn-result>
      <span class="lt-yn__label">{{ t(w.nextInRound.value ? 'result.spin' : 'result.label') }}</span>
      <span :class="['lt-yn__big', !shown && 'is-idle']" data-yn-big>{{ big }}</span>
      <span v-if="w.state.mode === 'best'" class="lt-yn__round">
        <span class="lt-yn__slots" data-yn-slots>
          <template v-for="(a, i) in slots" :key="i">
            <span v-if="a" class="lt-yn__slot is-on" :style="tone(a)">{{ w.names.value[a] }}</span>
            <span v-else class="lt-yn__slot" aria-hidden="true" />
          </template>
        </span>
        <span data-yn-detail>{{ detail }}</span>
      </span>
    </div>

    <div class="lt-yn__side">
      <div class="lt-yn__modes">
        <SegControl
          :model-value="w.state.mode"
          :options="modes"
          :legend="t('mode.legend')"
          @update:model-value="(v: string | number) => w.setMode(v as Mode)"
        />
        <button type="button" class="b3d-lite lt-btn-sm lt-yn__sound" :aria-pressed="w.sound.enabled.value ? 'true' : 'false'" data-yn-sound @click="w.sound.toggle()">
          <WheelIcon :name="w.sound.enabled.value ? 'volume' : 'volume-off'" :size="16" />{{ t('sound') }}
        </button>
      </div>

      <section class="lt-yn__tally" aria-labelledby="lt-yn-tally">
        <div class="lt-yn__head">
          <h2 id="lt-yn-tally" class="lt-yn__h2">{{ t('tally.h2') }}</h2>
          <button type="button" class="b3d-lite lt-btn-sm lt-yn__reset" :aria-disabled="w.hasTally.value && !w.spinning.value ? 'false' : 'true'" data-yn-reset @click="w.reset()">{{ t('tally.reset') }}</button>
        </div>
        <dl class="lt-yn__counts" data-yn-counts>
          <div v-for="a in w.tallied.value" :key="a" class="lt-yn__count" :style="tone(a)">
            <dt>{{ w.names.value[a] }}</dt>
            <dd>{{ w.state.counts[a] }}</dd>
          </div>
        </dl>
        <h3 class="lt-yn__h3">{{ t('tally.recent') }}</h3>
        <ol v-if="w.hasTally.value" class="lt-yn__recent" data-yn-recent>
          <li v-for="(a, i) in recent" :key="i" :style="tone(a)">{{ w.names.value[a] }}</li>
        </ol>
        <p v-else class="lt-yn__empty">{{ t('tally.empty') }}</p>
        <p v-if="w.persist.blocked.value" class="lt-yn__empty">{{ t('tool.storage.blocked') }}</p>
      </section>
    </div>
  </div>
</template>

<style>
@layer cs.components {
  .lt-yn {
    display: grid; grid-template: "stage result" auto "stage side" 1fr / minmax(0, 1fr) minmax(0, 1fr);
    align-items: start; gap: 24px 32px; min-inline-size: 0;
  }
  .lt-yn__stage { grid-area: stage; display: flex; justify-content: center; min-inline-size: 0; }
  .lt-yn__result {
    grid-area: result; display: flex; flex-direction: column; align-items: center; gap: 2px; min-inline-size: 0; padding: 10px 16px 12px; scroll-margin: 12px;
    border: var(--cs-size-border) solid var(--cs-subtle); border-radius: var(--cs-radius-tile); background: var(--cs-soft); text-align: center;
  }
  .lt-yn__result.is-shown { border-color: var(--lt-tone-line); background: var(--lt-tone-soft); }
  .lt-yn__label { color: var(--cs-text-2); font-size: 14px; font-weight: 700; }
  .lt-yn__big { display: flex; align-items: center; min-block-size: 56px; color: var(--lt-tone-text); font-size: 48px; font-weight: 900; line-height: 1.15; }
  .lt-yn__big.is-idle { color: var(--cs-text-2); font-size: 20px; }
  .lt-yn__round { display: flex; flex-wrap: wrap; align-items: center; justify-content: center; gap: 4px 10px; min-block-size: 24px; color: var(--cs-text); font-size: 15px; font-weight: 700; }
  .lt-yn__slots { display: inline-flex; gap: 6px; }
  .lt-yn__slot { min-inline-size: 44px; min-block-size: 26px; padding: 1px 8px; border: 2px dashed var(--cs-gray-400); border-radius: var(--cs-radius-pill); background: var(--cs-bg); font-size: 14px; }
  .lt-yn__slot.is-on { border: 2px solid var(--lt-tone); background: var(--lt-tone); color: var(--lt-tone-ink); }

  .lt-yn__side { grid-area: side; display: flex; flex-direction: column; gap: 24px; min-inline-size: 0; }
  .lt-yn__modes { display: flex; flex-wrap: wrap; align-items: flex-end; justify-content: space-between; gap: 12px; }
  .lt-yn .lt-yn__sound { gap: 6px; }
  .lt-yn .lt-yn__sound[aria-pressed="false"] { color: var(--cs-text-2); }
  .lt-yn .lt-yn__reset[aria-disabled="true"] { color: var(--cs-text-2); cursor: not-allowed; }
  .lt-yn__tally { display: flex; flex-direction: column; gap: 10px; min-inline-size: 0; }
  .lt-yn__head { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 10px; min-block-size: var(--cs-size-tap); }
  .lt-yn__h2 { font-size: 20px; font-weight: 800; }
  .lt-yn__h3 { color: var(--cs-text-2); font-size: 15px; font-weight: 700; }
  .lt-yn__counts { display: grid; grid-auto-columns: minmax(0, 1fr); grid-auto-flow: column; gap: 10px; }
  .lt-yn__count { display: flex; flex-direction: column; align-items: center; padding: 8px; border: 1px solid var(--lt-tone-line); border-radius: var(--cs-radius-tile); background: var(--lt-tone-soft); color: var(--lt-tone-text); }
  .lt-yn__count dt { font-size: 15px; font-weight: 700; }
  .lt-yn__count dd { font-size: 28px; font-weight: 900; line-height: 1.2; }
  .lt-yn__recent { display: flex; flex-wrap: wrap; gap: 6px; padding: 0; list-style: none; }
  .lt-yn__recent li { padding: 3px 10px; border-radius: var(--cs-radius-pill); background: var(--lt-tone-soft); color: var(--lt-tone-text); font-size: 14px; font-weight: 700; }
  .lt-yn__recent li:last-child { background: var(--lt-tone); color: var(--lt-tone-ink); }
  .lt-yn__empty { color: var(--cs-text-2); font-size: 15px; }

  @media (max-width: 767px) {
    .lt-yn { grid-template: "stage" auto "result" auto "side" auto / minmax(0, 1fr); gap: 16px; }
  }
}
</style>
