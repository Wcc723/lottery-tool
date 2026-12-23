<script setup lang="ts">
/**
 * 轉盤本身（設計稿的 380 × 394 幾何，等比例縮放）：外框與 3D 底邊、會轉的扇區、指針、中間的「轉」鈕。
 * 扇區太窄或超過 100 個時，指針下方顯示指到哪一個（reading，報讀器不念，轉盤的 aria-label 已經說了）。
 * 頁面上一個，攤位模式與全螢幕的 StageDialog 裡再一個，都讀同一份狀態（stage-store.ts：轉盤頁是 use-wheel，是非轉盤頁是 use-yesno）。
 * 「轉」鈕用 aria-disabled（不是 disabled）：轉動中焦點不會掉；按了沒有項目時顯示提示
 */
import { computed } from 'vue'
import { useI18n } from '../../i18n'
import { useWheelStage } from './stage-store'
import WheelSectors from './WheelSectors.vue'

const props = withDefaults(defineProps<{ big?: boolean; still?: boolean }>(), { big: false, still: false })
const { t } = useI18n()
const w = useWheelStage()
// 另一個轉盤（攤位模式）開著時，這個不跟著每一格重畫
const rot = computed(() => (props.still ? w.state.rot : w.curRot.value))
const transform = computed(() => `translate(190 200) rotate(${Math.round(rot.value * 1000) / 1000})`)
const reading = computed(() => (props.still ? '' : w.reading.value))
</script>

<template>
  <div :class="['lt-wheel-stage', big && 'lt-wheel-stage--big']" data-wheel-stage>
    <svg class="lt-wheel-stage__layer" aria-hidden="true" focusable="false" viewBox="0 0 380 394">
      <circle class="lt-wheel-stage__base" cx="190" cy="206" r="184" />
      <circle class="lt-wheel-stage__rim" cx="190" cy="200" r="184" />
    </svg>
    <svg class="lt-wheel-stage__layer lt-wheel-stage__svg" role="img" :aria-label="w.ariaLabel.value" focusable="false" viewBox="0 0 380 394" data-wheel-svg>
      <template v-if="!w.secs.value.length">
        <circle class="lt-wheel-stage__empty" cx="190" cy="200" r="172" />
        <text class="lt-wheel-stage__empty-text" x="190" y="112" text-anchor="middle">{{ t('stage.empty') }}</text>
      </template>
      <g v-else class="lt-wheel-stage__rot" :transform="transform">
        <WheelSectors :secs="w.secs.value" :layouts="w.layouts.value" :base-rot="w.state.rot" :many="w.many.value" />
      </g>
    </svg>
    <svg class="lt-wheel-stage__layer lt-wheel-stage__top" aria-hidden="true" focusable="false" viewBox="0 0 380 394">
      <circle class="lt-wheel-stage__hub" cx="190" cy="200" r="36" />
      <circle class="lt-wheel-stage__dot" cx="190" cy="200" r="9.5" />
      <path class="lt-wheel-stage__pointer" d="M190 44L178 22A13 13 0 1 1 202 22Z" />
      <circle class="lt-wheel-stage__pin" cx="190" cy="17" r="4.5" />
    </svg>
    <span v-if="w.showReading.value && !still" class="lt-wheel-stage__reading" aria-hidden="true" data-wheel-reading>{{ reading }}</span>
    <button
      type="button"
      class="lt-wheel-stage__spin"
      :aria-label="t('stage.spinLabel')"
      :aria-disabled="w.canSpin.value ? 'false' : 'true'"
      data-wheel-spin
      @click="w.spin()"
    >
      {{ t('stage.spin') }}
    </button>
  </div>
</template>

<style>
@layer cs.components {
  .lt-wheel-stage { position: relative; inline-size: 100%; max-inline-size: 380px; aspect-ratio: 380 / 394; container-type: inline-size; flex: none; }
  .lt-wheel-stage__layer { position: absolute; inset: 0; inline-size: 100%; block-size: 100%; display: block; overflow: visible; }
  .lt-wheel-stage__top { pointer-events: none; }
  .lt-wheel-stage__base { fill: var(--cs-gray-300); }
  .lt-wheel-stage__rim { fill: var(--cs-bg); stroke: var(--cs-gray-300); stroke-width: 2; }
  .lt-wheel-stage__empty { fill: var(--cs-gray-100); stroke: var(--cs-gray-400); stroke-width: 2; stroke-dasharray: 6 6; }
  .lt-wheel-stage__empty-text { fill: var(--cs-text-2); font-size: 17px; font-weight: 700; }
  .lt-wheel-stage__svg text { font-family: var(--cs-font-sans); font-weight: 800; }
  .lt-wheel-sectors { stroke: var(--cs-bg); stroke-width: 3; stroke-linejoin: round; }
  .lt-wheel-sectors--many { stroke: none; }
  .lt-wheel-sectors .is-spent { fill: var(--cs-gray-200); }
  .lt-wheel-labels .is-spent { fill: var(--cs-text-2); }
  .lt-wheel-sectors__ring { fill: none; stroke: var(--cs-bg); stroke-width: 3; }
  .lt-wheel-stage__hub { fill: var(--cs-bg); stroke: var(--cs-gray-300); stroke-width: 3; }
  .lt-wheel-stage__dot { fill: var(--cs-primary); }
  .lt-wheel-stage__pointer { fill: var(--cs-blue-800); stroke: var(--cs-bg); stroke-width: 3; stroke-linejoin: round; }
  .lt-wheel-stage__pin { fill: var(--cs-bg); }
  .lt-wheel-stage__reading {
    position: absolute; inset-inline-start: 50%; inset-block-start: 12.7%; transform: translateX(-50%); max-inline-size: 80%;
    padding: 2px 14px; border: var(--cs-size-border) solid var(--cs-bg); border-radius: var(--cs-radius-pill);
    background: var(--cs-blue-800); color: #fff; font-family: var(--cs-font-mono); font-size: 20px; font-weight: 700; line-height: 1.4;
    white-space: nowrap; overflow: hidden; text-overflow: ellipsis; pointer-events: none;
  }
  .lt-wheel-stage__spin {
    position: absolute; inset-inline-start: 37.895%; inset-block-start: 39.086%; inline-size: 24.21%; block-size: 23.35%;
    display: flex; align-items: center; justify-content: center; padding: 0;
    border: 6px solid var(--cs-bg); border-radius: var(--cs-radius-pill); background: var(--cs-blue-btn-face); color: var(--cs-blue-btn-text);
    font-size: 30px; font-size: clamp(22px, 7.9cqi, 64px); font-weight: 900; line-height: 1;
    box-shadow: 0 var(--cs-shadow-depth) 0 var(--cs-blue-btn-edge); cursor: pointer;
    transition: transform .06s ease, box-shadow .06s ease, background-color .12s ease; -webkit-tap-highlight-color: transparent;
  }
  .lt-wheel-stage__spin:hover { background: var(--cs-blue-btn-hover); }
  .lt-wheel-stage__spin:active:not([aria-disabled="true"]) { transform: translateY(var(--cs-shadow-depth)); box-shadow: 0 0 0 var(--cs-blue-btn-edge); }
  .lt-wheel-stage__spin[aria-disabled="true"] { background: var(--cs-gray-200); color: var(--cs-text-2); box-shadow: 0 var(--cs-shadow-depth) 0 var(--cs-gray-300); cursor: not-allowed; }
  .lt-wheel-stage__spin:focus-visible { outline: var(--cs-size-focus-ring) solid var(--cs-primary); outline-offset: var(--cs-size-focus-offset); }
  @media (max-width: 639px) {
    .lt-wheel-stage__reading { font-size: 16px; padding: 1px 12px; }
  }
  /* 攤位模式與全螢幕：照視窗大小 */
  .lt-wheel-stage--big {
    inline-size: max(240px, min(88vw, calc(100vh - 300px), 680px));
    inline-size: max(240px, min(88vw, calc(100dvh - 300px), 680px)); max-inline-size: none;
  }
  @media (forced-colors: active) {
    .lt-wheel-stage__spin { border-color: ButtonText; }
    .lt-wheel-stage__spin[aria-disabled="true"] { color: GrayText; }
  }
}
</style>
