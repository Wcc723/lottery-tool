<script setup lang="ts">
/**
 * 轉盤頁的對話框，一個 <dialog>（showModal，蓋得住錨定廣告、外面 inert）換不同內容：
 *   confirm(opts)  換預設、清空項目、清除紀錄、離開攤位模式；回 Promise<boolean>
 *   numbers()      數字 1 到 N：輸入 N，換成這組數字
 *   paste()        貼上清單（也可以匯入 CSV、TXT 檔）：取代目前的項目或加在後面
 * 編輯一個項目的對話框是另一個（WheelItemDialog.vue）。
 * Esc、取消都是 false；收尾只掛在 close。內容只在開著時畫（SSR 只有一個空的 <dialog>）。
 * 攤位模式開著時也從這裡問「離開攤位模式？」：後開的 modal 疊在最上層
 */
import { computed, nextTick, ref, useId, useTemplateRef } from 'vue'
import { useI18n } from '../../i18n'
import { useWheel } from './use-wheel'
import { MAX_ITEMS, NUMBERS_DEFAULT, NUMBERS_MIN, clampInt, isCustomList, parseBulk } from './wheel.mjs'
import TextDropZone from '../../components/TextDropZone.vue'
import WheelIcon from './WheelIcon.vue'

type Kind = 'confirm' | 'numbers' | 'paste'
export interface ConfirmOptions { title: string; body: string; confirm: string; danger?: boolean; focusCancel?: boolean }

const { t } = useI18n()
const w = useWheel()
const dialog = useTemplateRef<HTMLDialogElement>('dialog')
const uid = useId()
const titleId = `${uid}-title`
const fieldId = `${uid}-field`
const errorId = `${uid}-error`

const kind = ref<Kind | null>(null)
const opts = ref<ConfirmOptions | null>(null)
const nText = ref<string | number>('')
const pasteText = ref('')
const pasteMode = ref<'replace' | 'append'>('replace')
const error = ref('')
let resolver: ((ok: boolean) => void) | null = null
let result = false

const title = computed(() => {
  if (kind.value === 'confirm') return opts.value?.title ?? ''
  if (kind.value === 'numbers') return t('dialogs.numbers.title')
  if (kind.value === 'paste') return t('dialogs.paste.title')
  return ''
})
const custom = computed(() => isCustomList(w.state))

async function show(k: Kind): Promise<boolean> {
  // 已經有一個開著（或還沒收到 close）：這次當作取消，不蓋掉正在問的事
  if (!dialog.value || dialog.value.open || kind.value) return false
  kind.value = k
  error.value = ''
  result = false
  await nextTick()
  dialog.value?.showModal()
  return new Promise((resolve) => { resolver = resolve })
}
function done(ok: boolean) {
  result = ok
  dialog.value?.close()
}
function onClose() {
  const r = resolver
  resolver = null
  kind.value = null
  r?.(result)
}

function confirm(o: ConfirmOptions) {
  opts.value = o
  return show('confirm')
}
function numbers() {
  nText.value = String(w.state.preset === 'numbers' ? w.state.numbersN : NUMBERS_DEFAULT)
  return show('numbers')
}
function paste() {
  pasteText.value = ''
  pasteMode.value = 'replace'
  return show('paste')
}

async function submit() {
  if (kind.value === 'numbers') {
    const n = clampInt(nText.value, -Infinity, Infinity, NaN)
    if (!(n >= NUMBERS_MIN && n <= MAX_ITEMS)) {
      error.value = t('dialogs.numbers.error', { min: NUMBERS_MIN, max: MAX_ITEMS })
      await nextTick()
      document.getElementById(fieldId)?.focus()
      return
    }
    w.applyPreset('numbers', n)
    done(true)
    return
  }
  if (kind.value === 'paste') {
    const rows = parseBulk(pasteText.value)
    const r = w.paste(rows, pasteMode.value === 'append')
    if (!r.ok) {
      error.value = r.reason === 'tooMany' ? t('dialogs.paste.tooMany', { max: MAX_ITEMS, n: r.count }) : t('dialogs.paste.empty')
      document.getElementById(fieldId)?.focus()
      return
    }
    done(true)
    return
  }
  done(true)
}
function onFile(text: string) {
  pasteText.value = text
  error.value = ''
}

defineExpose({ confirm, numbers, paste })
</script>

<template>
  <dialog ref="dialog" class="lt-wheel-modal" :class="kind === 'paste' && 'lt-wheel-modal--wide'" :aria-labelledby="titleId" @close="onClose">
    <form v-if="kind" class="lt-wheel-modal__box" novalidate @submit.prevent="submit">
      <h2 :id="titleId" class="lt-wheel-modal__title">{{ title }}</h2>

      <p v-if="kind === 'confirm'" class="lt-wheel-modal__text">{{ opts?.body }}</p>

      <template v-else-if="kind === 'numbers'">
        <div class="lt-field">
          <label class="lt-label" :for="fieldId">{{ t('dialogs.numbers.label') }}</label>
          <input
            :id="fieldId"
            v-model="nText"
            class="lt-input lt-wheel-modal__num"
            type="number"
            :min="NUMBERS_MIN"
            :max="MAX_ITEMS"
            step="1"
            inputmode="numeric"
            autofocus
            :aria-invalid="error ? 'true' : undefined"
            :aria-describedby="error ? errorId : undefined"
          >
          <span class="lt-wheel-modal__hint">{{ t('dialogs.numbers.hint', { max: MAX_ITEMS }) }}</span>
        </div>
        <p v-if="custom" class="lt-note lt-note--warn lt-wheel-modal__warn"><WheelIcon name="warning" :size="16" /><span>{{ t('dialogs.numbers.warn', { n: w.state.items.length }) }}</span></p>
      </template>

      <template v-else-if="kind === 'paste'">
        <div class="lt-field">
          <label class="lt-label" :for="fieldId">{{ t('dialogs.paste.label') }}</label>
          <textarea
            :id="fieldId"
            v-model="pasteText"
            class="lt-textarea"
            rows="8"
            spellcheck="false"
            autofocus
            :placeholder="t('dialogs.paste.placeholder')"
            :aria-invalid="error ? 'true' : undefined"
            :aria-describedby="error ? errorId : undefined"
          />
          <span class="lt-wheel-modal__hint">{{ t('dialogs.paste.hint') }}</span>
        </div>
        <TextDropZone compact @text="onFile" />
        <fieldset v-if="w.state.items.length" class="lt-wheel-modal__modes">
          <legend class="lt-label">{{ t('dialogs.paste.mode') }}</legend>
          <label class="lt-wheel-modal__choice">
            <input v-model="pasteMode" type="radio" value="replace">
            <span><b>{{ t('dialogs.paste.replace') }}</b><small>{{ t('dialogs.paste.replaceHint') }}</small></span>
          </label>
          <label class="lt-wheel-modal__choice">
            <input v-model="pasteMode" type="radio" value="append">
            <span><b>{{ t('dialogs.paste.append') }}</b><small>{{ t('dialogs.paste.appendHint', { n: w.state.items.length }) }}</small></span>
          </label>
        </fieldset>
      </template>


      <p v-if="error" :id="errorId" class="lt-wheel-modal__error" role="alert">{{ error }}</p>

      <div class="lt-wheel-modal__actions">
        <button
          type="button"
          class="b3d-lite lt-btn-sm"
          :autofocus="kind === 'confirm' && (opts?.focusCancel || opts?.danger) ? true : undefined"
          data-wheel-dialog-cancel
          @click="done(false)"
        >
          {{ t('dialogs.cancel') }}
        </button>
        <button
          type="submit"
          :class="['b3d', 'lt-btn-sm', kind === 'confirm' && opts?.danger && 'lt-wheel-modal__danger']"
          :autofocus="kind === 'confirm' && !opts?.focusCancel && !opts?.danger ? true : undefined"
          data-wheel-dialog-ok
        >
          <WheelIcon v-if="kind === 'paste'" name="plus" :size="16" />
          {{ kind === 'confirm' ? opts?.confirm : kind === 'numbers' ? t('dialogs.numbers.confirm') : t('dialogs.paste.confirm') }}
        </button>
      </div>
    </form>
  </dialog>
</template>

<style>
@layer cs.components {
  .lt-wheel-modal {
    inline-size: min(480px, calc(100vw - 32px)); max-block-size: calc(100dvh - 32px); margin: auto; padding: 0;
    border: 0; border-radius: var(--cs-radius-card); background: var(--cs-bg); color: var(--cs-text); box-shadow: 0 8px 0 var(--cs-line);
    overflow: auto; overscroll-behavior: contain;
  }
  .lt-wheel-modal--wide { inline-size: min(640px, calc(100vw - 32px)); }
  .lt-wheel-modal::backdrop { background: rgb(33 37 41 / .45); }
  .lt-wheel-modal__box { display: flex; flex-direction: column; gap: 14px; padding: 24px; }
  .lt-wheel-modal__title { font-size: 20px; font-weight: 800; line-height: var(--cs-lang-lh-heading); }
  .lt-wheel-modal__text { line-height: var(--cs-lang-lh-body); }
  .lt-wheel-modal__hint { color: var(--cs-text-2); font-size: 14px; line-height: 1.6; }
  .lt-wheel-modal__num { inline-size: 160px; font-family: var(--cs-font-mono); }
  .lt-wheel-modal__warn { display: flex; gap: 8px; align-items: flex-start; }
  .lt-wheel-modal__warn > svg { flex: none; margin-block-start: 3px; }
  .lt-wheel-modal__error { color: var(--cs-red-600); font-size: 15px; font-weight: 700; }
  .lt-wheel-modal__modes { display: flex; flex-direction: column; gap: 8px; margin: 0; padding: 0; border: 0; }
  .lt-wheel-modal__choice {
    display: flex; gap: 12px; align-items: flex-start; padding: 10px 14px; cursor: pointer;
    border: var(--cs-size-border) solid var(--cs-line-2); border-radius: var(--cs-radius-input);
  }
  .lt-wheel-modal__choice:has(input:checked) { border-color: var(--cs-link); background: var(--cs-soft); }
  .lt-wheel-modal__choice input { inline-size: 20px; block-size: 20px; margin: 2px 0 0; flex: none; accent-color: var(--cs-primary); }
  .lt-wheel-modal__choice span { display: flex; flex-direction: column; gap: 2px; }
  .lt-wheel-modal__choice small { color: var(--cs-text-2); font-size: 14px; }
  .lt-wheel-modal__actions { display: flex; flex-wrap: wrap; justify-content: flex-end; gap: 12px; padding-block: 4px var(--cs-shadow-depth); }
  .lt-wheel-modal__danger { --face: var(--cs-red-btn-face); --edge: var(--cs-red-btn-edge); --on: var(--cs-red-btn-text); --hover: var(--cs-red-btn-hover); }
  @media (max-width: 639px) {
    .lt-wheel-modal__box { padding: 20px 16px; }
    .lt-wheel-modal__actions > * { flex: 1 1 auto; }
  }
}
</style>
