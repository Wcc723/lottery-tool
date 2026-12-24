<script setup lang="ts">
/**
 * 蓋滿整個畫面的舞台：首頁的投影模式、分組的投影、轉盤的攤位模式共用（站長 2026-12-02「只用同頁投影模式」，不開第二個視窗）。
 *   - <dialog>.showModal() 放進 top layer：蓋得住底部的錨定廣告，外面整頁 inert，不會誤點（照工具箱反應力測試的 TestDialog）
 *   - 收尾只掛在 close：結束鈕、Esc、Android 的返回鍵都會觸發 close；cancel 不一定會發生
 *   - 元素全螢幕是加分：只在使用者按鈕時呼叫 toggleFullscreen()（要使用者手勢）；iPhone 沒有 Fullscreen API，照樣蓋滿視窗。
 *     規格不准對 <dialog> 本身要求全螢幕（Chrome 直接拒絕），所以裡面包一層 .lt-stage__box，對它要求
 * 用法：<StageDialog ref="stage" :label="t('projector.label')" tone="dark" @close="…"><template #default="{ close }">…</template></StageDialog>，
 * 開啟呼叫 stage.value?.open()。內容只在開著時畫（SSR 不畫），不會影響 hydration
 *   - cancel：Esc（或 Android 返回鍵）要關掉之前送出原生的 cancel 事件，要攔下來就 e.preventDefault()（轉盤的攤位模式先問一聲）
 *   - 自帶一個視覺上隱藏的 [data-lt-live]（use-announce.ts 在舞台開著時念這裡），announce() 不用往 Vue 管的節點裡補元素；
 *     slot 裡自己放了一個也可以，announce() 用第一個
 * 骨架期寫的，還沒在瀏覽器裡驗證過：用的功能要在自己的 e2e 測開、關、Esc、全螢幕
 */
import { onBeforeUnmount, ref, useTemplateRef } from 'vue'

withDefaults(defineProps<{ label: string; tone?: 'light' | 'dark' }>(), { tone: 'light' })
const emit = defineEmits<{ close: []; cancel: [e: Event] }>()
const dialog = useTemplateRef<HTMLDialogElement>('dialog')
const box = useTemplateRef<HTMLElement>('box')
const isOpen = ref(false)
const fullscreen = ref(false)
const canFullscreen = ref(false)

const onFullscreenChange = () => { fullscreen.value = !!box.value && document.fullscreenElement === box.value }
function open() {
  const d = dialog.value
  if (!d || d.open) return
  canFullscreen.value = typeof d.requestFullscreen === 'function' && document.fullscreenEnabled === true
  isOpen.value = true
  d.showModal()
  document.addEventListener('fullscreenchange', onFullscreenChange)
}
function close() { dialog.value?.close() }
async function toggleFullscreen() {
  const el = box.value
  if (!el || !canFullscreen.value) return
  try {
    if (document.fullscreenElement) await document.exitFullscreen()
    else await el.requestFullscreen()
  } catch { /* 被瀏覽器拒絕就留在蓋滿視窗的樣子 */ }
}
function onClose() {
  isOpen.value = false
  document.removeEventListener('fullscreenchange', onFullscreenChange)
  if (document.fullscreenElement) document.exitFullscreen().catch(() => {})
  fullscreen.value = false
  emit('close')
}
onBeforeUnmount(() => {
  document.removeEventListener('fullscreenchange', onFullscreenChange)
  if (dialog.value?.open) dialog.value.close()
})
defineExpose({ open, close, toggleFullscreen, isOpen, fullscreen, canFullscreen })
</script>

<template>
  <dialog ref="dialog" :class="['lt-stage', tone === 'dark' && 'lt-stage--dark']" :aria-label="label" @close="onClose" @cancel="(e: Event) => emit('cancel', e)">
    <div ref="box" class="lt-stage__box">
      <slot v-if="isOpen" :close="close" :toggle-fullscreen="toggleFullscreen" :fullscreen="fullscreen" :can-fullscreen="canFullscreen" />
      <div class="cs-vh" data-lt-live="polite" aria-live="polite" aria-atomic="true" />
    </div>
  </dialog>
</template>
