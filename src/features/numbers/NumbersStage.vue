<script setup lang="ts">
/**
 * 抽號碼的舞台：滾動的號碼加「抽」鈕，或轉盤加下面的結果。頁面上一個，全螢幕（StageDialog）裡再一個（big），讀同一份狀態；
 * 全螢幕開著時頁面上那個是 still，不跟著動。號碼不管是滾動中還是停下來都用 RevealReel 畫（一個號碼的那一條不會動），大小照個數與位數
 */
import { computed } from 'vue'
import { useI18n } from '../../i18n'
import { visualLength } from '../host/reel.mjs'
import RevealReel from '../host/RevealReel.vue'
import WheelStage from '../wheel/WheelStage.vue'
import type { NumbersStore } from './use-numbers'

const props = withDefaults(defineProps<{ w: NumbersStore; big?: boolean; still?: boolean }>(), { big: false, still: false })
const { t } = useI18n()

const balls = computed(() => (props.still && props.w.busy.value ? [] : props.w.balls.value))
const size = computed(() => {
  const n = balls.value.length
  return n <= 1 ? 'one' : n <= 4 ? 'few' : n <= 10 ? 'some' : 'lots'
})
/** 排幾欄：2 到 4 個排兩欄，字比較大；6 個以上排兩列。全螢幕的轉盤下面只有一列的高度 */
const cols = computed(() => { const n = balls.value.length; if (props.big && props.w.view.value === 'wheel') return Math.max(1, Math.min(n, 10)); return n <= 1 ? 1 : n <= 4 ? 2 : n === 5 ? 3 : Math.ceil(n / 2) })
const texts = computed(() => balls.value.map((b) => b.strip?.at(-1) ?? String(b.num ?? '')))
/** 最長的號碼幾個字：格子至少要放得下 */
const digits = computed(() => Math.max(1, ...texts.value.map((s) => s.length)))
/** 同一批字級一樣大，照最長的那個（RevealReel 自己是一個一個算） */
const longest = computed(() => Math.max(1, ...texts.value.map((s) => visualLength(s))))
const label = computed(() => (props.w.willDraw.value > 1 ? t('draw.many', { n: props.w.willDraw.value }) : t('draw.one')))
</script>

<template>
  <div :class="['lt-np-stage', `lt-np-stage--${w.view.value}`, big && 'lt-np-stage--big']">
    <WheelStage v-if="w.view.value === 'wheel'" :big="big" :still="still" />
    <div class="lt-np-stage__result" data-np-result>
      <span class="lt-np-stage__label">{{ t('result.label') }}</span>
      <ol v-if="balls.length" :class="['lt-np-balls', `lt-np-balls--${size}`]" :style="{ '--lt-np-digits': String(digits), '--lt-np-cols': String(cols), '--lt-np-len': String(longest) }" data-np-balls>
        <li v-for="(b, i) in balls" :key="i" :class="['lt-np-ball', b.num !== null ? 'is-set' : !b.strip && 'is-waiting']">
          <template v-if="b.strip"><RevealReel :key="`r${b.strip.at(-1)}`" :names="b.strip" :ms="w.rollMs.value" :delay="b.delay" :spacing="0" /></template>
          <template v-else-if="b.num !== null">
            <RevealReel :key="`s${b.num}`" :names="[String(b.num)]" :ms="0" :spacing="0" /><span class="cs-vh" data-np-num>{{ b.num }}</span>
          </template>
        </li>
      </ol>
      <p v-else class="lt-np-stage__none">{{ w.busy.value ? t('draw.busy') : !w.canDraw.value ? '' : t(w.view.value === 'wheel' ? 'result.noneWheel' : 'result.none') }}</p>
    </div>
    <button
      v-if="w.view.value === 'numbers'"
      type="button"
      class="b3d lt-np-stage__draw"
      :aria-disabled="w.canDraw.value ? 'false' : 'true'"
      data-np-draw
      @click="w.draw()"
    >
      {{ w.busy.value ? t('draw.busy') : label }}
    </button>
  </div>
</template>

<style>
@layer cs.components {
  .lt-np-stage { display: flex; flex-direction: column; align-items: center; gap: 16px; inline-size: 100%; min-inline-size: 0; }
  .lt-np-stage__result {
    display: flex; flex-direction: column; align-items: center; gap: 4px; inline-size: 100%; min-inline-size: 0; padding: 12px 14px; scroll-margin: 12px;
    border: var(--cs-size-border) solid var(--cs-blue-200); border-radius: var(--cs-radius-tile); background: var(--cs-soft); text-align: center;
  }
  .lt-np-stage--numbers .lt-np-stage__result { justify-content: center; min-block-size: 240px; }
  .lt-np-stage--wheel .lt-np-stage__result { min-block-size: 104px; }
  .lt-np-stage__label { color: var(--cs-text-2); font-size: 14px; font-weight: 700; }
  .lt-np-stage__none { display: flex; flex: 1; align-items: center; color: var(--cs-text-2); font-size: 18px; font-weight: 700; }

  .lt-np-balls { --lt-np-gap: 8px; display: flex; flex-wrap: wrap; justify-content: center; align-content: center; gap: var(--lt-np-gap); inline-size: 100%; margin: 0; padding: 0; list-style: none; }
  .lt-np-ball { min-inline-size: 0; color: var(--cs-blue-800); font-variant-numeric: tabular-nums; }
  .lt-np-balls--one .lt-np-ball { inline-size: 100%; }
  /* 照個數排成差不多長的幾列（6 個是 3 加 3）；位數多到放不下時自己換列 */
  .lt-np-balls--few .lt-np-ball, .lt-np-balls--some .lt-np-ball {
    flex: 0 0 max(calc((100% - (var(--lt-np-cols) - 1) * var(--lt-np-gap)) / var(--lt-np-cols) - .1px), calc(var(--lt-np-digits) * 11px + 24px));
  }
  .lt-np-balls--lots { --lt-np-gap: 6px; }
  .lt-np-balls--lots .lt-np-ball { flex: 0 0 max(52px, calc(var(--lt-np-digits) * 11px + 20px)); }
  .lt-np-balls .lt-reel__item { font-size: clamp(var(--lt-reel-min), calc((100cqi - 4px) / max(var(--lt-len, 1), var(--lt-np-len, 1))), var(--lt-reel-max)); }
  /* 停下來的號碼不淡出上下緣，只有滾動中才要 */
  .lt-np-ball.is-set .lt-reel { -webkit-mask-image: none; mask-image: none; }
  .lt-np-balls:not(.lt-np-balls--one) .lt-np-ball { overflow: hidden; border: 1px solid var(--cs-blue-200); border-radius: var(--cs-radius-tile); background: var(--cs-bg); }
  .lt-np-balls--one .lt-reel { --lt-reel-h: 180px; --lt-reel-max: 150px; }
  .lt-np-balls--few .lt-reel { --lt-reel-h: 96px; --lt-reel-max: 72px; }
  .lt-np-balls--some .lt-reel { --lt-reel-h: 64px; --lt-reel-max: 44px; }
  .lt-np-balls--lots .lt-reel { --lt-reel-h: 38px; --lt-reel-max: 24px; }
  /* 還沒轉到的位置先留好，轉盤一個一個停下來時下面不會被推走 */
  .lt-np-balls .lt-np-ball.is-waiting { border: 2px dashed var(--cs-gray-400); background: none; }
  .lt-np-balls--one .is-waiting { border-color: transparent; }
  .lt-np-ball.is-waiting::before { content: ''; display: block; block-size: 58px; }
  .lt-np-balls--lots .lt-np-ball.is-waiting::before { block-size: 34px; }
  .lt-np-stage--wheel .lt-np-balls--one .lt-reel { --lt-reel-h: 64px; --lt-reel-max: 56px; }
  .lt-np-stage--wheel .lt-np-balls--few .lt-reel, .lt-np-stage--wheel .lt-np-balls--some .lt-reel { --lt-reel-h: 58px; --lt-reel-max: 40px; }

  .lt-np-stage .lt-np-stage__draw { inline-size: min(100%, 420px); min-block-size: 64px; font-size: 24px; font-weight: 900; }
  .lt-np-stage .lt-np-stage__draw[aria-disabled="true"] { --face: var(--cs-gray-200); --edge: var(--cs-gray-300); --on: var(--cs-text-2); --hover: var(--cs-gray-200); cursor: not-allowed; }

  /* 全螢幕 */
  .lt-np-stage--big { flex: 1; justify-content: center; }
  .lt-np-stage--big.lt-np-stage--numbers .lt-np-stage__result { flex: 0 1 auto; min-block-size: min(60vh, 640px); border: 0; background: none; }
  .lt-np-stage--big .lt-np-balls--one .lt-reel { --lt-reel-h: min(56vh, 520px); --lt-reel-max: min(50vh, 460px); }
  .lt-np-stage--big .lt-np-balls--few .lt-reel { --lt-reel-h: min(27vh, 260px); --lt-reel-max: min(23vh, 220px); }
  .lt-np-stage--big .lt-np-balls { --lt-np-gap: 14px; }
  .lt-np-stage--big .lt-np-balls--some .lt-reel { --lt-reel-h: min(20vh, 170px); --lt-reel-max: min(16vh, 130px); }
  .lt-np-stage--big .lt-np-balls--lots .lt-np-ball { flex-basis: max(92px, calc(var(--lt-np-digits) * 18px)); }
  .lt-np-stage--big .lt-np-balls--lots .lt-reel { --lt-reel-h: 56px; --lt-reel-max: 40px; }
  /* 下面還有結果與提示，比轉盤頁的全螢幕再小一點，一頁才放得下 */
  .lt-np-stage--big .lt-wheel-stage--big {
    inline-size: max(240px, min(88vw, calc(100vh - 380px), 680px));
    inline-size: max(240px, min(88vw, calc(100dvh - 380px), 680px));
  }
  .lt-np-stage--big.lt-np-stage--wheel .lt-np-stage__result { inline-size: min(100%, 900px); }
  .lt-np-stage--big.lt-np-stage--wheel .lt-np-balls--one .lt-reel { --lt-reel-h: 100px; --lt-reel-max: 92px; }
  .lt-np-stage--big.lt-np-stage--wheel .lt-np-balls:not(.lt-np-balls--one):not(.lt-np-balls--lots) .lt-reel { --lt-reel-h: 60px; --lt-reel-max: 44px; }
  @media (max-width: 767px) {
    .lt-np-stage--numbers:not(.lt-np-stage--big) .lt-np-stage__result { min-block-size: 186px; }
    .lt-np-stage--numbers:not(.lt-np-stage--big) .lt-np-balls--one .lt-reel { --lt-reel-h: 130px; --lt-reel-max: 112px; }
  }
}
</style>
