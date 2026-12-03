<script setup lang="ts">
/**
 * 換座位的對話框（名單、指定誰坐這裡）：<dialog>.showModal()，外面整頁 inert、Esc 關閉。
 *   - 內容只在開著時畫（SSR 不畫），先畫好再 showModal()，autofocus 才找得到輸入框
 *   - 收尾只掛在 close：按鈕、Esc、Android 返回鍵都會觸發；關掉後焦點回到打開它的元素，
 *     呼叫端要把焦點放到別處（例如剛指定的座位）時在 close 之後自己移
 *   - 裡面自帶一個 [data-lt-live]：announce() 在對話框開著時念這裡（use-announce.ts）
 *   - 點對話框外面不關：名單打到一半不會不見
 * 用法：<SeatsDialog ref="dlg" :title="…" @close="…"> 內容 <template #actions="{ close }">…</template></SeatsDialog>，dlg.value?.open()
 */
import { nextTick, ref, useId, useTemplateRef } from 'vue'

withDefaults(defineProps<{ title: string; wide?: boolean }>(), { wide: false })
const emit = defineEmits<{ close: [] }>()
const dialog = useTemplateRef<HTMLDialogElement>('dialog')
const isOpen = ref(false)
const titleId = useId()
let opener: HTMLElement | null = null

async function open() {
  const d = dialog.value
  if (!d || d.open) return
  opener = document.activeElement instanceof HTMLElement ? document.activeElement : null
  isOpen.value = true
  await nextTick()
  d.showModal()
}
function close() { dialog.value?.close() }
function onClose() {
  isOpen.value = false
  const back = opener
  opener = null
  // 新的瀏覽器關掉 dialog 時自己把焦點還回去；只有焦點掉到 body 時才補（呼叫端已經移到別處就不搶）
  const lost = !document.activeElement || document.activeElement === document.body
  if (lost && back?.isConnected) back.focus({ preventScroll: true })
  emit('close')
}
defineExpose({ open, close, isOpen })
</script>

<template>
  <dialog ref="dialog" :class="['lt-seats-dialog', wide && 'lt-seats-dialog--wide']" :aria-labelledby="titleId" @close="onClose">
    <form v-if="isOpen" class="lt-seats-dialog__box" method="dialog" @submit.prevent>
      <h2 :id="titleId" class="lt-seats-dialog__title">{{ title }}</h2>
      <div class="lt-seats-dialog__body">
        <slot :close="close" />
      </div>
      <div class="lt-seats-dialog__actions">
        <slot name="actions" :close="close" />
      </div>
    </form>
    <div data-lt-live="polite" aria-live="polite" aria-atomic="true" class="cs-vh" />
  </dialog>
</template>

<style>
@layer cs.components {
  .lt-seats-dialog {
    inline-size: min(560px, calc(100vw - 32px)); max-block-size: calc(100dvh - 32px); margin: auto; padding: 0;
    border: var(--cs-size-border) solid var(--cs-line); border-radius: var(--cs-radius-card); background: var(--cs-bg); color: var(--cs-text);
    box-shadow: 0 4px 0 var(--cs-line), 0 16px 40px rgb(3 22 51 / 18%); overflow: auto;
  }
  .lt-seats-dialog--wide { inline-size: min(720px, calc(100vw - 32px)); }
  .lt-seats-dialog::backdrop { background: rgb(3 22 51 / 45%); }
  .lt-seats-dialog__box { display: flex; flex-direction: column; gap: 16px; padding: 24px; }
  .lt-seats-dialog__title { font-size: 22px; line-height: 1.35; overflow-wrap: anywhere; }
  .lt-seats-dialog__body { display: flex; flex-direction: column; gap: 14px; min-width: 0; }
  .lt-seats-dialog__actions {
    display: flex; flex-wrap: wrap; justify-content: flex-end; gap: 12px; padding-block-end: var(--cs-shadow-depth);
  }
  @media (max-width: 639px) {
    .lt-seats-dialog__box { padding: 18px 16px; }
    .lt-seats-dialog__title { font-size: 20px; }
    .lt-seats-dialog__actions > * { flex: 1 1 auto; }
  }
}
</style>
