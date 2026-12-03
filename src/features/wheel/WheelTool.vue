<script setup lang="ts">
/**
 * 轉盤（/lottery-tool/wheel/）。站長 2026-12-03 改成兩欄：
 *   - 左欄：轉盤、這次結果、轉出紀錄（WheelLog）；右欄：項目（WheelItems，點一列彈出對話框改）。手機（767px 以下）上下排：轉盤、項目、紀錄
 *   - 工具列：全螢幕、攤位模式（手機不顯示）、換成預設（吃什麼、真心話大冒險、數字 1 到 N、是非）
 *   - 最下面一排是 SaveBar：「儲存」（自己命名、存多份）與「清除進度」（一直顯示，跟首頁、分組、座位一樣）。進度一律自動保存（use-wheel.ts）
 *   - 全螢幕與攤位模式都用 components/StageDialog.vue（top layer 蓋得住錨定廣告），按的時候順便要求元素全螢幕（iPhone 沒有，照樣蓋滿視窗）。
 *     全螢幕：Esc 或「離開全螢幕」就回來。攤位模式：收起設定，只留轉盤與大按鈕；離開鈕要按住 2 秒，
 *     Esc 與報讀器、語音控制的點擊（detail 0，按不住）改問「離開攤位模式？」，焦點在「取消」
 *   - 空白鍵在全螢幕與攤位模式裡轉（打字、按在按鈕上時不理，lib/keys.mjs）
 *   - SSR 畫桌機的範例；手機與存過的資料都在掛載後才換（use-wheel.ts）。兩欄或上下排只看 CSS，SSR 與 hydration 畫的一樣
 */
import { nextTick, onBeforeUnmount, ref, useId, useTemplateRef, watch } from 'vue'
import { useI18n } from '../../i18n'
import { provideWheel } from './use-wheel'
import { PRESET_ORDER, isCustomList } from './wheel.mjs'
import type { PresetKey } from './wheel.mjs'
import { fmtTime } from '../../lib/format.mjs'
import { MASCOT } from '../../components/brand.mjs'
import { useHotkeys } from '../../composables/use-hotkeys'
import StageDialog from '../../components/StageDialog.vue'
import SaveBar from '../../components/SaveBar.vue'
import WheelStage from './WheelStage.vue'
import WheelItems from './WheelItems.vue'
import WheelLog from './WheelLog.vue'
import WheelDialogs from './WheelDialogs.vue'
import WheelIcon from './WheelIcon.vue'

/** 攤位模式的離開鈕要按住多久 */
const HOLD_MS = 2000
const HINT_MS = 4000

const { t } = useI18n()
const w = provideWheel()
const presetsId = `${useId()}-presets`

const dialogs = useTemplateRef<InstanceType<typeof WheelDialogs>>('dialogs')
const stage = useTemplateRef<InstanceType<typeof StageDialog>>('stage')
const boothRoot = ref<HTMLElement | null>(null)
const boothSpin = ref<HTMLButtonElement | null>(null)

const stageKind = ref<'present' | 'booth' | null>(null)
const holding = ref(false)
const hint = ref('')
let holdTimer: ReturnType<typeof setTimeout> | undefined
let hintTimer: ReturnType<typeof setTimeout> | undefined
let holdDone = false
let opener: HTMLElement | null = null

/* ---------- 換成預設 ---------- */

async function onPreset(key: PresetKey) {
  if (w.spinning.value) return
  if (key === 'numbers') { await dialogs.value?.numbers(); return }
  if (!isCustomList(w.state)) { w.applyPreset(key); return }
  const ok = await dialogs.value?.confirm({
    title: t('dialogs.preset.title', { name: w.presetLabel(key) }),
    body: t('dialogs.preset.body', { n: w.state.items.length }),
    confirm: t('dialogs.preset.confirm'),
  })
  if (ok) w.applyPreset(key)
}

/* ---------- 項目與紀錄要確認的事 ---------- */

const openPaste = () => { void dialogs.value?.paste() }
async function confirmClearItems() {
  const n = w.state.items.length
  if (!n || w.spinning.value) return
  const ok = await dialogs.value?.confirm({
    title: t('dialogs.clearItems.title'), body: t('dialogs.clearItems.body', { n }), confirm: t('dialogs.clearItems.confirm'), danger: true,
  })
  if (ok) w.clearItems()
}
async function confirmClearLog() {
  const n = w.state.log.length
  if (!n) return
  const ok = await dialogs.value?.confirm({
    title: t('dialogs.clearLog.title'), body: t('dialogs.clearLog.body', { n }), confirm: t('dialogs.clearLog.confirm'), danger: true,
  })
  if (ok) w.clearLog()
}

/* ---------- 全螢幕與攤位模式 ---------- */

/** from：關掉之後焦點回到哪裡（預設是現在的焦點，也就是按下去的那個鈕） */
function openStage(kind: 'present' | 'booth', from: Element | null = document.activeElement) {
  if (stageKind.value || !stage.value) return
  opener = from instanceof HTMLElement ? from : null
  stageKind.value = kind
  hint.value = ''
  stage.value.open()
  // 按鈕的點擊還算使用者手勢：順便要元素全螢幕，不行就蓋滿視窗
  void stage.value.toggleFullscreen()
  void nextTick(() => boothSpin.value?.focus())
}
function onStageClose() {
  holdCancel()
  clearTimeout(hintTimer)
  stageKind.value = null
  hint.value = ''
  const back = opener
  opener = null
  if (back?.isConnected) back.focus()
}
/** 攤位模式的 Esc：改成問一次 */
function onStageCancel(e: Event) {
  if (stageKind.value === 'booth') {
    e.preventDefault()
    void confirmLeave()
  }
}
async function confirmLeave() {
  const ok = await dialogs.value?.confirm({
    title: t('booth.leave.title'), body: t('booth.leave.body'), confirm: t('booth.leave.confirm'), focusCancel: true,
  })
  if (ok) stage.value?.close()
}
function showHint(text: string) {
  hint.value = text
  clearTimeout(hintTimer)
  hintTimer = setTimeout(() => { hint.value = '' }, HINT_MS)
}
const needsHold = () => stageKind.value === 'booth'
function holdStart() {
  if (!needsHold() || holdTimer) return
  holdDone = false
  holding.value = true
  holdTimer = setTimeout(() => {
    holdTimer = undefined
    holdDone = true
    holding.value = false
    stage.value?.close()
  }, HOLD_MS)
}
function holdCancel() {
  clearTimeout(holdTimer)
  holdTimer = undefined
  holding.value = false
}
function onExitClick(e: MouseEvent) {
  if (!needsHold()) { stage.value?.close(); return }
  if (holdDone) return
  // detail 0：報讀器、語音控制、切換裝置的點擊，按不住，改成問；滑鼠與觸控的點一下只給提示
  if (e.detail === 0) { void confirmLeave(); return }
  showHint(t('booth.holdHint'))
}
function onExitKeydown(e: KeyboardEvent) {
  if ((e.key !== 'Enter' && e.key !== ' ') || !needsHold()) return
  e.preventDefault()
  if (!e.repeat) holdStart()
}
function onExitKeyup(e: KeyboardEvent) {
  if ((e.key !== 'Enter' && e.key !== ' ') || !needsHold()) return
  e.preventDefault()
  holdCancel()
}
const exitLabel = () => {
  if (stageKind.value === 'present') return t('booth.exitPresent')
  return holding.value ? t('booth.holding') : t('booth.exitHold')
}

useHotkeys({ ' ': () => w.spin() }, { root: () => boothRoot.value, enabled: () => stageKind.value !== null })

// 全螢幕模式：使用者用 Esc 離開元素全螢幕時一起關掉（原型的做法）；攤位模式留著，蓋滿視窗
watch(() => stage.value?.fullscreen, (now, before) => {
  if (before && !now && stageKind.value === 'present') stage.value?.close()
})

onBeforeUnmount(() => {
  holdCancel()
  clearTimeout(hintTimer)
})
</script>

<template>
  <div class="lt-wheel">
    <div class="lt-wheel__toolbar">
      <div class="lt-wheel__modes">
        <button type="button" class="b3d-lite lt-btn-sm" data-wheel-fullscreen @click="openStage('present')">
          <WheelIcon name="fullscreen" :size="16" />{{ t('toolbar.fullscreen') }}
        </button>
        <button type="button" class="b3d-lite lt-btn-sm" data-wheel-booth @click="openStage('booth')">
          <WheelIcon name="phone" :size="16" />{{ t('toolbar.booth') }}
        </button>
      </div>
      <div class="lt-wheel__presets">
        <span :id="presetsId" class="lt-wheel__presets-label">{{ t('toolbar.presets') }}</span>
        <div class="lt-wheel__preset-list" role="group" :aria-labelledby="presetsId">
          <button
            v-for="key in PRESET_ORDER"
            :key="key"
            type="button"
            class="lt-wheel__preset"
            :aria-pressed="w.state.preset === key ? 'true' : 'false'"
            :disabled="w.spinning.value"
            :data-preset="key"
            @click="onPreset(key)"
          >
            {{ t(`presets.${key}.label`) }}
          </button>
        </div>
      </div>
    </div>

    <div class="lt-wheel__cols">
      <div class="lt-wheel__main">
        <WheelStage :still="stageKind !== null" />
        <div :class="['lt-wheel__result', w.spinning.value && 'is-spinning']" data-wheel-result>
          <img
            class="lt-wheel__result-mascot"
            :src="w.state.last && !w.spinning.value ? MASCOT.cheer.src : MASCOT.think.src"
            alt=""
            width="56"
            height="56"
          >
          <div class="lt-wheel__result-main">
            <span class="lt-wheel__result-label">{{ t('result.label') }}</span>
            <span class="lt-wheel__result-name" data-wheel-result-name>{{ w.spinning.value ? t('result.spinning') : (w.state.last?.name ?? t('result.none')) }}</span>
          </div>
          <div v-if="w.state.last && !w.spinning.value" class="lt-wheel__result-side">
            <span class="lt-wheel__result-meta" data-wheel-result-meta>{{ w.resultMetaText(w.state.last) }}</span>
            <span class="lt-wheel__result-time" data-wheel-result-time>{{ fmtTime(w.state.last.at) }}</span>
          </div>
          <button v-if="w.canAgain.value" type="button" class="b3d-lite lt-btn-sm lt-wheel__again" data-wheel-again @click="w.spin({ removeLast: true })">
            {{ t('result.again') }}
          </button>
        </div>
        <p v-if="w.notice.value && !stageKind" :class="['lt-wheel__notice', w.notice.value.kind === 'warn' && 'lt-wheel__notice--warn']" data-wheel-notice>
          {{ w.notice.value.text }}
        </p>
        <p class="lt-wheel__fair"><WheelIcon name="shield" :size="16" /><span>{{ t('stage.fair') }}</span></p>
      </div>

      <WheelItems class="lt-wheel__items" @paste="openPaste" @clear="confirmClearItems" />
      <WheelLog class="lt-wheel__log" @clear="confirmClearLog" />
    </div>

    <SaveBar
      class="lt-wheel__save"
      :saves="w.saves"
      :blocked="w.persist.blocked.value"
      :has-data="w.hasData.value"
      @clear="w.persist.clear()"
    />

    <WheelDialogs ref="dialogs" />

    <!-- 全螢幕與攤位模式 -->
    <StageDialog ref="stage" :label="stageKind === 'present' ? t('booth.presentLabel') : t('booth.label')" @close="onStageClose" @cancel="onStageCancel">
      <div ref="boothRoot" class="lt-wheel-booth" data-wheel-booth>
        <div class="lt-wheel-booth__top">
          <span class="lt-wheel-booth__brand">{{ t('booth.brand') }}</span>
          <span v-if="w.stockLeft.value != null" class="lt-wheel-booth__stock" data-wheel-booth-stock>{{ t('booth.stock', { n: w.stockLeft.value }) }}</span>
          <button
            type="button"
            :class="['b3d-lite', 'lt-btn-sm', 'lt-wheel-booth__exit', holding && 'is-holding']"
            data-wheel-booth-exit
            @pointerdown="(e: PointerEvent) => { if (e.button === 0) holdStart() }"
            @pointerup="holdCancel"
            @pointerleave="holdCancel"
            @pointercancel="holdCancel"
            @contextmenu="(e: Event) => { if (needsHold()) e.preventDefault() }"
            @keydown="onExitKeydown"
            @keyup="onExitKeyup"
            @click="onExitClick"
          >
            <span class="lt-wheel-booth__hold" aria-hidden="true" />
            <WheelIcon name="close" :size="16" /><span>{{ exitLabel() }}</span>
          </button>
        </div>
        <div class="lt-wheel-booth__main">
          <WheelStage big />
          <p class="lt-wheel-booth__result" data-wheel-booth-result>
            <template v-if="w.spinning.value">{{ t('result.spinning') }}</template>
            <template v-else-if="!w.state.last">{{ t('booth.ready') }}</template>
            <template v-else>
              {{ t('booth.result') }} <strong>{{ w.state.last.name }}</strong>
              <span v-if="w.state.last.left != null" class="lt-wheel-booth__meta">{{ t('result.left', { n: w.state.last.left }) }}</span>
            </template>
          </p>
          <button
            ref="boothSpin"
            type="button"
            class="b3d lt-wheel-booth__spin"
            aria-keyshortcuts="Space"
            :aria-disabled="w.canSpin.value ? 'false' : 'true'"
            data-wheel-booth-spin
            @click="w.spin()"
          >
            <WheelIcon name="refresh" :size="28" />{{ t('stage.spin') }}<kbd class="lt-wheel-booth__kbd">{{ t('booth.spinKey') }}</kbd>
          </button>
          <p class="lt-wheel-booth__hint" data-wheel-booth-hint>{{ hint || w.notice.value?.text || '' }}</p>
        </div>
      </div>
    </StageDialog>
  </div>
</template>

<style>
@layer cs.components {

  .lt-wheel { display: flex; flex-direction: column; gap: 20px; min-inline-size: 0; }
  .lt-wheel__toolbar { display: flex; flex-wrap: wrap; align-items: center; gap: 10px 14px; min-inline-size: 0; }
  .lt-wheel__modes { display: flex; flex-wrap: wrap; gap: 8px; }
  .lt-wheel .lt-wheel__modes > button { gap: 6px; }
  .lt-wheel__presets { display: flex; flex-wrap: wrap; align-items: center; gap: 8px 10px; min-inline-size: 0; margin-inline-start: auto; }
  .lt-wheel__presets-label { color: var(--cs-text-2); font-size: 14px; font-weight: 700; }
  .lt-wheel__preset-list { display: flex; flex-wrap: wrap; gap: 8px; min-inline-size: 0; }
  .lt-wheel__preset {
    block-size: var(--cs-size-tap); padding: 0 16px; border: var(--cs-size-border) solid var(--cs-line-2); border-radius: var(--cs-radius-pill);
    background: var(--cs-bg); color: var(--cs-text); font-size: 15px; font-weight: 700; white-space: nowrap; cursor: pointer;
  }
  .lt-wheel__preset:hover { border-color: var(--cs-blue-200); color: var(--cs-blue-800); }
  .lt-wheel__preset[aria-pressed="true"] { border-color: var(--cs-primary); background: var(--cs-soft); color: var(--cs-blue-800); font-weight: 800; }
  .lt-wheel__preset:disabled { background: var(--cs-section); color: var(--cs-mute); cursor: not-allowed; }
  .lt-wheel__preset:focus-visible { outline: var(--cs-size-focus-ring) solid var(--cs-primary); outline-offset: var(--cs-size-focus-offset); }

  /* 兩欄：左邊轉盤與紀錄、右邊項目（項目跨兩列，紀錄緊接在轉盤下面）；767px 以下上下排 */
  .lt-wheel__cols {
    display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); grid-template-rows: auto 1fr;
    grid-template-areas: "main items" "log items"; align-items: start; gap: 24px 32px; min-inline-size: 0;
  }
  .lt-wheel__main { grid-area: main; min-inline-size: 0; display: flex; flex-direction: column; align-items: center; gap: 14px; }
  .lt-wheel__items { grid-area: items; }
  .lt-wheel__log { grid-area: log; }
  .lt-wheel__save { border-block-start: 1px solid var(--cs-line); padding-block-start: 16px; }

  .lt-wheel__result {
    display: flex; align-items: center; gap: 12px; inline-size: 100%; max-inline-size: 380px; min-inline-size: 0; padding: 10px 16px 10px 10px;
    border: var(--cs-size-border) solid var(--cs-subtle); border-radius: var(--cs-radius-tile); background: var(--cs-soft);
  }
  .lt-wheel__result-mascot { flex: none; inline-size: 56px; block-size: 56px; object-fit: contain; }
  .lt-wheel__result-main { display: flex; flex: 1; flex-direction: column; gap: 2px; min-inline-size: 0; }
  .lt-wheel__result-label { color: var(--cs-text-2); font-size: 13px; font-weight: 700; }
  .lt-wheel__result-name { color: var(--cs-blue-800); font-size: 26px; font-weight: 900; line-height: 1.2; overflow-wrap: anywhere; }
  .lt-wheel__result.is-spinning .lt-wheel__result-name { color: var(--cs-text-2); }
  .lt-wheel__result-side { display: flex; flex: none; flex-direction: column; align-items: flex-end; gap: 4px; }
  .lt-wheel__result-meta { padding: 3px 10px; border-radius: var(--cs-radius-pill); background: var(--cs-bg); color: var(--cs-blue-800); font-size: 13px; font-weight: 700; white-space: nowrap; }
  .lt-wheel__result-time { color: var(--cs-text-2); font-family: var(--cs-font-mono); font-size: 13px; }
  .lt-wheel__result .lt-wheel__again { display: none; flex: none; }
  .lt-wheel__notice {
    inline-size: 100%; max-inline-size: 380px; padding: 8px 14px; border-radius: var(--cs-radius-input);
    background: var(--cs-soft); color: var(--cs-text); font-size: 15px; font-weight: 700; line-height: 1.6;
  }
  .lt-wheel__notice--warn { border: 1px solid var(--cs-yellow-200); background: var(--cs-yellow-50); color: var(--cs-yellow-800); }
  .lt-wheel__fair { display: flex; align-items: center; gap: 6px; color: var(--cs-text-2); font-size: 13px; }
  .lt-wheel__fair > svg { flex: none; color: var(--cs-green-500); }

  /* 欄標題與共用的小按鈕（WheelItems、WheelLog 也用） */
  .lt-wheel-head { display: flex; flex-wrap: wrap; align-items: center; gap: 10px; min-block-size: var(--cs-size-tap); min-inline-size: 0; }
  .lt-wheel-head__title { font-size: 20px; font-weight: 800; }
  .lt-wheel-head__count { color: var(--cs-text-2); font-size: 14px; }
  .lt-wheel-head__actions { display: flex; align-items: center; gap: 6px; margin-inline-start: auto; }
  .lt-wheel-head .lt-wheel-head__push { margin-inline-start: auto; gap: 6px; }
  .lt-wheel-badge { padding: 1px 8px; border-radius: var(--cs-radius-pill); background: var(--cs-yellow-100); color: var(--cs-yellow-800); font-size: 13px; font-weight: 700; }
  .lt-wheel-textbtn {
    display: inline-flex; align-items: center; gap: 4px; block-size: var(--cs-size-tap); padding: 0 8px;
    border: 0; border-radius: var(--cs-radius-sm); background: transparent; color: var(--cs-link); font-size: 15px; font-weight: 700; white-space: nowrap; cursor: pointer;
  }
  .lt-wheel-textbtn:hover { background: var(--cs-section); color: var(--cs-link-hover); }
  .lt-wheel-textbtn--danger { color: var(--cs-red-600); }
  .lt-wheel-textbtn:disabled { color: var(--cs-mute); cursor: not-allowed; }
  .lt-wheel-linkbtn { min-block-size: var(--cs-size-tap); padding: 0; border: 0; background: none; color: var(--cs-link); font-size: 14px; text-decoration: underline; cursor: pointer; }
  .lt-wheel-opt { display: flex; align-items: center; gap: 10px; }
  .lt-wheel-opt__text { display: flex; flex: 1; flex-direction: column; min-inline-size: 0; }
  .lt-wheel-opt__title { font-size: 15px; font-weight: 700; }
  .lt-wheel-opt__desc { color: var(--cs-text-2); font-size: 13px; }
  .lt-wheel-switch { display: flex; flex: none; align-items: center; justify-content: center; inline-size: 52px; block-size: var(--cs-size-tap); padding: 0; border: 0; border-radius: var(--cs-radius-input); background: transparent; cursor: pointer; }
  .lt-wheel-switch__track { display: flex; justify-content: flex-start; inline-size: 44px; block-size: 26px; padding: 3px; border-radius: var(--cs-radius-pill); background: var(--cs-mute); transition: background-color .15s; }
  .lt-wheel-switch__knob { inline-size: 20px; block-size: 20px; border-radius: var(--cs-radius-pill); background: var(--cs-bg); }
  .lt-wheel-switch[aria-checked="true"] .lt-wheel-switch__track { justify-content: flex-end; background: var(--cs-primary); }
  .lt-wheel-switch:disabled { opacity: .6; cursor: not-allowed; }
  .lt-wheel-switch:focus-visible, .lt-wheel-textbtn:focus-visible, .lt-wheel-linkbtn:focus-visible {
    outline: var(--cs-size-focus-ring) solid var(--cs-primary); outline-offset: 2px;
  }

  @media (max-width: 767px) {
    .lt-wheel__cols { grid-template-columns: minmax(0, 1fr); grid-template-rows: none; grid-template-areas: "main" "items" "log"; gap: 24px; }
  }
  /* 手機：預設清單左右滑，攤位模式與全螢幕鈕不出現 */
  @media (max-width: 639px) {
    .lt-wheel { gap: 12px; }
    .lt-wheel__modes, .lt-wheel__fair { display: none; }
    .lt-wheel__presets { inline-size: 100%; margin-inline-start: 0; }
    .lt-wheel__presets-label { position: absolute; inline-size: 1px; block-size: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
    .lt-wheel__preset-list { flex-wrap: nowrap; gap: 6px; inline-size: 100%; overflow-x: auto; scrollbar-width: none; }
    .lt-wheel__preset-list::-webkit-scrollbar { display: none; }
    .lt-wheel__preset { flex: none; padding: 0 12px; font-size: 14px; }
    .lt-wheel__preset:focus-visible { outline-offset: -3px; }
    .lt-wheel__main { gap: 10px; }
    .lt-wheel__result { max-inline-size: none; gap: 10px; padding: 8px; }
    .lt-wheel__result-mascot { inline-size: 48px; block-size: 48px; }
    .lt-wheel__result-name { font-size: 22px; line-height: 1.25; }
    .lt-wheel__result-side { display: none; }
    .lt-wheel__result .lt-wheel__again { display: inline-flex; }
    .lt-wheel__notice { max-inline-size: none; }
  }

  /* 全螢幕與攤位模式（StageDialog 裡） */
  .lt-wheel-booth {
    display: flex; flex-direction: column; gap: 12px; min-block-size: 100%;
    padding: max(16px, env(safe-area-inset-top, 0px)) max(16px, env(safe-area-inset-right, 0px)) max(16px, env(safe-area-inset-bottom, 0px)) max(16px, env(safe-area-inset-left, 0px));
  }
  .lt-wheel-booth__top { display: flex; flex-wrap: wrap; align-items: center; gap: 10px 14px; }
  .lt-wheel-booth__brand { color: var(--cs-text-2); font-size: 15px; font-weight: 800; }
  .lt-wheel-booth__stock { padding: 4px 12px; border-radius: var(--cs-radius-pill); background: var(--cs-soft); color: var(--cs-blue-800); font-size: 14px; font-weight: 700; }
  .lt-wheel-booth .lt-wheel-booth__exit {
    position: relative; overflow: hidden; gap: 6px; margin-inline-start: auto;
    touch-action: none; -webkit-user-select: none; user-select: none; -webkit-touch-callout: none;
  }
  .lt-wheel-booth__hold { position: absolute; inset-inline-start: 0; inset-block-end: 0; inline-size: 0; block-size: 4px; background: var(--cs-primary); }
  .lt-wheel-booth__exit.is-holding .lt-wheel-booth__hold { inline-size: 100%; transition: inline-size 2s linear; }
  .lt-wheel-booth__main { display: flex; flex: 1 0 auto; flex-direction: column; align-items: center; justify-content: center; gap: 16px; min-block-size: 0; }
  .lt-wheel-booth__result {
    display: flex; flex-wrap: wrap; align-items: center; justify-content: center; gap: 4px 12px; min-block-size: 1.3em;
    color: var(--cs-text-2); font-size: 26px; font-weight: 700; line-height: 1.3; text-align: center;
  }
  .lt-wheel-booth__result strong { color: var(--cs-blue-800); font-size: 40px; font-weight: 900; overflow-wrap: anywhere; }
  .lt-wheel-booth__meta { padding: 4px 14px; border-radius: var(--cs-radius-pill); background: var(--cs-soft); color: var(--cs-blue-800); font-size: 18px; }
  .lt-wheel-booth .lt-wheel-booth__spin { inline-size: min(440px, 88vw); min-block-size: 76px; gap: 10px; font-size: 30px; font-weight: 900; }
  .lt-wheel-booth .lt-wheel-booth__spin[aria-disabled="true"] { --face: var(--cs-gray-200); --edge: var(--cs-gray-300); --on: var(--cs-text-2); --hover: var(--cs-gray-200); cursor: not-allowed; }
  .lt-wheel-booth__kbd { padding: 2px 8px; border: 1px solid currentColor; border-radius: var(--cs-radius-code); font-family: inherit; font-size: 14px; font-weight: 700; opacity: .8; }
  @media (pointer: coarse) { .lt-wheel-booth__kbd { display: none; } }
  .lt-wheel-booth__hint { min-block-size: 1.5em; color: var(--cs-yellow-800); font-size: 15px; font-weight: 700; text-align: center; }
  @media (max-width: 639px) {
    .lt-wheel-booth__result { font-size: 20px; }
    .lt-wheel-booth__result strong { font-size: 30px; }
    .lt-wheel-booth .lt-wheel-booth__spin { min-block-size: 64px; font-size: 26px; }
  }
  @media (prefers-reduced-motion: reduce) {
    .lt-wheel-booth__exit.is-holding .lt-wheel-booth__hold { transition: none; }
  }
}
</style>
