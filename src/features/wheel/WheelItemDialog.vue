<script setup lang="ts">
/**
 * 編輯項目的對話框（站長 2026-12-03「排版改用兩欄，比如說可以點擊彈出視窗修改項目」）：名稱、顏色、權重、庫存、刪除；
 * 「新增」也用這個（id 是 null）。<dialog>.showModal()：蓋得住錨定廣告、外面 inert。
 *   - 按「完成」（或在欄位裡按 Enter）才寫進轉盤，欄位由 wheel.mjs 的 checkItemDraft 檢查；取消、Esc 不改
 *   - 權重空白算 1；庫存空白是不限，填數字就是剩幾份（轉到扣 1，送完不在轉盤上）
 *   - 刪除不再問（跟原本每列的刪除鈕一樣），對話框直接關掉
 * 內容只在開著時畫（SSR 只有空的 <dialog>）。關掉時送出 done，焦點由 WheelItems 放回那一列
 */
import { computed, nextTick, reactive, ref, useId, useTemplateRef } from 'vue'
import { useI18n } from '../../i18n'
import { useWheel } from './use-wheel'
import { MAX_NAME, MAX_STOCK, MAX_WEIGHT, checkItemDraft, findItem, weightOf } from './wheel.mjs'
import { PALETTE_ORDER, tone } from '../../lib/palette.mjs'
import type { ToneKey } from '../../lib/palette.mjs'
import WheelIcon from './WheelIcon.vue'

export interface ItemDialogResult {
  /** 'saved' 改好或新增了、'deleted' 刪掉了、'cancel' 沒改 */
  action: 'saved' | 'deleted' | 'cancel'
  /** 改的那一個項目（焦點回到那一列）；新增、取消新增、刪掉了是 null（焦點回「新增」或下一列） */
  id: string | null
  /** 刪掉的那一列原本在列表（沒拿掉的項目）的第幾個，從 0 起 */
  index: number
}

const emit = defineEmits<{ done: [result: ItemDialogResult] }>()
const { t } = useI18n()
const w = useWheel()
const dialog = useTemplateRef<HTMLDialogElement>('dialog')
const swatchRow = useTemplateRef<HTMLDivElement>('swatchRow')
const uid = useId()
const ids = {
  title: `${uid}-title`, name: `${uid}-name`, color: `${uid}-color`, weight: `${uid}-weight`, stock: `${uid}-stock`,
  nameErr: `${uid}-name-err`, weightErr: `${uid}-weight-err`, stockErr: `${uid}-stock-err`, stockHint: `${uid}-stock-hint`,
}

const isOpen = ref(false)
const itemId = ref<string | null>(null)
const draft = reactive<{ name: string; color: ToneKey; weight: string | number; stock: string | number }>({ name: '', color: 'green', weight: '', stock: '' })
const errors = reactive<{ name: boolean; weight: boolean; stock: boolean }>({ name: false, weight: false, stock: false })
let result: ItemDialogResult = { action: 'cancel', id: null, index: 0 }

const isNew = computed(() => itemId.value == null)
/** 目前選的顏色不在色票裡（舊資料）時，第一個色票拿 Tab 焦點 */
const focusKey = computed(() => (PALETTE_ORDER.includes(draft.color) ? draft.color : PALETTE_ORDER[0]))

const visibleIndex = (id: string) => w.state.items.filter((it) => !it.out).findIndex((it) => it.id === id)

/** 打開：id 是 null 時新增 */
async function open(id: string | null) {
  const d = dialog.value
  if (!d || d.open || w.spinning.value) return
  const it = id ? findItem(w.state, id) : null
  if (id && !it) return
  itemId.value = it ? it.id : null
  draft.name = it ? it.name : ''
  draft.color = it ? it.color : w.newItemColor()
  draft.weight = it ? weightOf(it) : 1
  draft.stock = it && it.stock != null ? it.stock : ''
  errors.name = errors.weight = errors.stock = false
  result = { action: 'cancel', id: itemId.value, index: it ? visibleIndex(it.id) : 0 }
  isOpen.value = true
  await nextTick()
  d.showModal()
  const input = document.getElementById(ids.name) as HTMLInputElement | null
  input?.focus()
  if (it) try { input?.select() } catch { /* 選不了就算了 */ }
}
const close = () => dialog.value?.close()
function onClose() {
  isOpen.value = false
  emit('done', result)
}

async function submit() {
  const r = checkItemDraft(draft)
  if (!r.ok) {
    errors.name = !!r.errors.name
    errors.weight = !!r.errors.weight
    errors.stock = !!r.errors.stock
    await nextTick()
    const first = r.errors.name ? ids.name : r.errors.weight ? ids.weight : ids.stock
    document.getElementById(first)?.focus()
    return
  }
  const it = w.saveItem(itemId.value, { ...r.value, color: draft.color })
  // 存不進去（已經 1,000 個）：關掉對話框，頁面上的提示看得到
  if (!it) { close(); return }
  result = { action: 'saved', id: isNew.value ? null : it.id, index: result.index }
  close()
}

function onDelete() {
  const id = itemId.value
  if (!id) return
  if (!w.removeItem(id)) return
  result = { action: 'deleted', id: null, index: result.index }
  close()
}

async function pick(key: ToneKey, focus = false) {
  draft.color = key
  if (!focus) return
  await nextTick()
  swatchRow.value?.querySelector<HTMLButtonElement>(`[data-key="${key}"]`)?.focus()
}
/** 色票是一組 radio：方向鍵換顏色 */
function onSwatchKey(e: KeyboardEvent, key: ToneKey) {
  const k = ['ArrowRight', 'ArrowDown', 'ArrowLeft', 'ArrowUp'].indexOf(e.key)
  if (k < 0) return
  e.preventDefault()
  const n = PALETTE_ORDER.length
  const cur = Math.max(0, PALETTE_ORDER.indexOf(key))
  void pick(PALETTE_ORDER[(cur + (k < 2 ? 1 : n - 1)) % n], true)
}

defineExpose({ open, close })
</script>

<template>
  <dialog ref="dialog" class="lt-wheel-modal" :aria-labelledby="ids.title" @close="onClose">
    <form v-if="isOpen" class="lt-wheel-modal__box" novalidate data-wheel-item-dialog @submit.prevent="submit">
      <h2 :id="ids.title" class="lt-wheel-modal__title">{{ isNew ? t('items.dialog.addTitle') : t('items.dialog.editTitle') }}</h2>

      <div class="lt-field">
        <label class="lt-label" :for="ids.name">{{ t('items.dialog.name') }}</label>
        <input
          :id="ids.name"
          v-model="draft.name"
          class="lt-input"
          type="text"
          :maxlength="MAX_NAME"
          autocomplete="off"
          enterkeyhint="done"
          :aria-invalid="errors.name ? 'true' : undefined"
          :aria-describedby="errors.name ? ids.nameErr : undefined"
          data-wheel-item-name
          @input="errors.name = false"
        >
        <p v-if="errors.name" :id="ids.nameErr" class="lt-wheel-modal__error">{{ t('items.dialog.nameError') }}</p>
      </div>

      <div class="lt-field">
        <span :id="ids.color" class="lt-label">{{ t('items.dialog.color') }}</span>
        <div ref="swatchRow" class="lt-wheel-swatches" role="radiogroup" :aria-labelledby="ids.color">
          <button
            v-for="key in PALETTE_ORDER"
            :key="key"
            type="button"
            role="radio"
            class="lt-wheel-swatch"
            :style="{ '--lt-swatch': tone(key).base, color: tone(key).ink }"
            :data-key="key"
            :aria-checked="draft.color === key ? 'true' : 'false'"
            :aria-label="t(`items.colors.${key}`)"
            :tabindex="focusKey === key ? 0 : -1"
            @click="pick(key)"
            @keydown="onSwatchKey($event, key)"
          >
            <WheelIcon v-if="draft.color === key" name="check" :size="20" />
          </button>
        </div>
      </div>

      <div class="lt-wheel-modal__pair">
        <div class="lt-field">
          <label class="lt-label" :for="ids.weight">{{ t('items.dialog.weight') }}</label>
          <input
            :id="ids.weight"
            v-model="draft.weight"
            class="lt-input lt-wheel-modal__num"
            type="number"
            min="1"
            :max="MAX_WEIGHT"
            step="1"
            inputmode="numeric"
            placeholder="1"
            :aria-invalid="errors.weight ? 'true' : undefined"
            :aria-describedby="errors.weight ? ids.weightErr : undefined"
            data-wheel-item-weight
            @input="errors.weight = false"
          >
          <p v-if="errors.weight" :id="ids.weightErr" class="lt-wheel-modal__error">{{ t('items.dialog.weightError', { max: MAX_WEIGHT }) }}</p>
        </div>
        <div class="lt-field">
          <label class="lt-label" :for="ids.stock">{{ t('items.dialog.stock') }}</label>
          <input
            :id="ids.stock"
            v-model="draft.stock"
            class="lt-input lt-wheel-modal__num"
            type="number"
            min="0"
            :max="MAX_STOCK"
            step="1"
            inputmode="numeric"
            :placeholder="t('items.dialog.stockPlaceholder')"
            :aria-invalid="errors.stock ? 'true' : undefined"
            :aria-describedby="errors.stock ? `${ids.stockErr} ${ids.stockHint}` : ids.stockHint"
            data-wheel-item-stock
            @input="errors.stock = false"
          >
          <span :id="ids.stockHint" class="lt-wheel-modal__hint">{{ t('items.dialog.stockHint') }}</span>
          <p v-if="errors.stock" :id="ids.stockErr" class="lt-wheel-modal__error">{{ t('items.dialog.stockError', { max: MAX_STOCK }) }}</p>
        </div>
      </div>

      <div class="lt-wheel-modal__actions">
        <button v-if="!isNew" type="button" class="lt-wheel-textbtn lt-wheel-textbtn--danger lt-wheel-modal__delete" data-wheel-item-delete @click="onDelete">
          <WheelIcon name="trash" :size="16" />{{ t('items.dialog.delete') }}
        </button>
        <button type="button" class="b3d-lite lt-btn-sm" data-wheel-dialog-cancel @click="close">{{ t('dialogs.cancel') }}</button>
        <button type="submit" class="b3d lt-btn-sm" data-wheel-dialog-ok>{{ isNew ? t('items.dialog.add') : t('items.dialog.done') }}</button>
      </div>
    </form>
  </dialog>
</template>

<style>
@layer cs.components {
  .lt-wheel-swatches { display: flex; flex-wrap: wrap; gap: 10px; }
  .lt-wheel-swatch {
    display: inline-flex; align-items: center; justify-content: center; inline-size: 44px; block-size: 44px; padding: 0; border: 0;
    border-radius: 50%; background: var(--lt-swatch); box-shadow: inset 0 0 0 2px rgb(0 0 0 / .08); cursor: pointer;
  }
  .lt-wheel-swatch[aria-checked="true"] { box-shadow: 0 0 0 3px var(--cs-bg), 0 0 0 5px var(--cs-text); }
  .lt-wheel-swatch:focus-visible { outline: var(--cs-size-focus-ring) solid var(--cs-primary); outline-offset: 6px; }
  .lt-wheel-modal__pair { display: grid; grid-template-columns: repeat(auto-fit, minmax(160px, 1fr)); gap: 14px; align-items: start; }
  .lt-wheel-modal .lt-wheel-modal__delete { margin-inline-end: auto; }
  @media (forced-colors: active) {
    .lt-wheel-swatch { border: 1px solid ButtonText; }
    .lt-wheel-swatch[aria-checked="true"] { outline: 3px solid Highlight; }
  }
}
</style>
