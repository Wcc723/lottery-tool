<script setup lang="ts">
/**
 * 「插入加碼獎」對話框：名稱（空白就叫「加碼獎」，存成空字串，顯示照語系）與名額（1 到 999）。
 * 原生 <dialog>.showModal()：外面整頁 inert、Esc 關掉，主持台的快捷鍵在這時不理（lib/keys.mjs）。
 * 關掉之後焦點回到打開它的按鈕。送出時 emit('submit', { name, quota })，插入由主持台呼叫 session.insertBonus
 */
import { nextTick, ref, useTemplateRef } from 'vue'
import { bonusQuota, bumpQuota } from './reel.mjs'
import { useHostText } from './use-host-text'
import HostIcon from './HostIcon.vue'

const props = defineProps<{
  /** 加碼獎會排在哪個獎後面（顯示用的名稱）；null 是都抽完了，排在最後 */
  after: string | null
  /** 名稱空白時的預設（session.strings.bonusPrize） */
  placeholder: string
}>()
const emit = defineEmits<{ submit: [payload: { name: string; quota: number }]; closed: [] }>()
const { t } = useHostText()

const dialog = useTemplateRef<HTMLDialogElement>('dialog')
const quotaEl = useTemplateRef<HTMLInputElement>('quotaInput')
const nameEl = useTemplateRef<HTMLInputElement>('nameInput')
const name = ref('')
const quota = ref('1')
const error = ref('')
let opener: HTMLElement | null = null

function open() {
  const d = dialog.value
  if (!d || d.open) return
  opener = document.activeElement instanceof HTMLElement ? document.activeElement : null
  name.value = ''
  quota.value = '1'
  error.value = ''
  d.showModal()
  nextTick(() => nameEl.value?.focus())
}
function close() { dialog.value?.close() }
function onClose() {
  const el = opener
  opener = null
  if (el && el.isConnected) el.focus({ preventScroll: true })
  emit('closed')
}
function bump(d: number) { quota.value = String(bumpQuota(quota.value, d)) }
function submit() {
  const n = bonusQuota(quota.value)
  if (n == null) {
    error.value = t('host.bonus.errors.quota')
    quotaEl.value?.focus()
    return
  }
  error.value = ''
  emit('submit', { name: name.value.trim(), quota: n })
  close()
}
defineExpose({ open, close })
</script>

<template>
  <dialog ref="dialog" class="lt-host-dialog" aria-labelledby="lt-host-bonus-h" @close="onClose">
    <form class="lt-host-dialog__form" novalidate @submit.prevent="submit">
      <h3 id="lt-host-bonus-h" class="lt-host-dialog__h">{{ t('host.bonus.title') }}</h3>
      <div class="lt-field">
        <label class="lt-label" for="lt-host-bonus-name">{{ t('host.bonus.name') }}</label>
        <input id="lt-host-bonus-name" ref="nameInput" v-model="name" class="lt-input" type="text" maxlength="40" autocomplete="off" :placeholder="props.placeholder">
      </div>
      <div class="lt-field">
        <label class="lt-label" for="lt-host-bonus-quota">{{ t('host.bonus.quota') }}</label>
        <div class="lt-host-dialog__quota">
          <button type="button" class="lt-host__iconbtn" :aria-label="t('host.bonus.less')" @click="bump(-1)"><HostIcon name="minus" /></button>
          <input
            id="lt-host-bonus-quota"
            ref="quotaInput"
            v-model="quota"
            class="lt-input lt-host-dialog__quota-in"
            type="text"
            inputmode="numeric"
            autocomplete="off"
            :aria-invalid="error ? 'true' : undefined"
            aria-describedby="lt-host-bonus-err"
          >
          <button type="button" class="lt-host__iconbtn" :aria-label="t('host.bonus.more')" @click="bump(1)"><HostIcon name="plus" /></button>
          <span class="lt-host-dialog__unit">{{ t('prizes.quotaUnit', { n: Number(quota) || 0 }) }}</span>
        </div>
      </div>
      <p class="lt-host-dialog__hint">{{ after == null ? t('host.bonus.whereEnd') : t('host.bonus.where', { prize: after }) }}</p>
      <p id="lt-host-bonus-err" class="lt-host-dialog__err" role="alert">{{ error }}</p>
      <div class="lt-host-dialog__actions">
        <button type="button" class="b3d-lite" @click="close">{{ t('host.bonus.cancel') }}</button>
        <button type="submit" class="b3d"><HostIcon name="plus" />{{ t('host.bonus.add') }}</button>
      </div>
    </form>
  </dialog>
</template>
