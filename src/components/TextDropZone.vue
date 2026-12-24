<script setup lang="ts">
/**
 * 匯入名單檔：檔案鈕與拖放，收 CSV、TSV、TXT（工具箱 /toolbox/ 的拖放區改成文字檔版）。
 *   - 讀檔與解碼在 core/text-file.mjs（UTF-16、UTF-8、Big5；日文頁是 Shift_JIS），讀好的文字用 text 事件交給頁面，怎麼解析由各功能決定
 *   - Excel 不直接讀：選了或拖進 .xlsx 會請使用者另存 CSV；錯誤字串是 messages/tool 的 file.errors.<原因>
 *   - 拖到框外放開時，瀏覽器預設會整頁打開那個檔；window 的 dragover、drop 擋掉預設行為，並照樣收下
 *   - 不攔 paste：貼上文字由各功能自己的輸入框處理（Excel 複製的表格是文字，不是檔案）
 * 檔案不上傳，也不把內容寫進網址（GA 會記網址）
 */
import { onBeforeUnmount, onMounted, ref } from 'vue'
import { useI18n } from '../i18n'
import { ACCEPT, firstFileOf, readTextFile } from '../core/text-file.mjs'
import { listLocale } from '../lib/list-locale.mjs'

withDefaults(defineProps<{ accept?: string; compact?: boolean }>(), { accept: ACCEPT, compact: false })
const emit = defineEmits<{ text: [text: string, name: string]; error: [reason: string] }>()
const { t, locale } = useI18n()
const input = ref<HTMLInputElement | null>(null)
const over = ref(false)
const error = ref('')
let depth = 0

async function take(file: File | null | undefined) {
  if (!file) return
  const r = await readTextFile(file, listLocale(locale)?.encoding)
  if (r.ok) {
    error.value = ''
    emit('text', r.text, file.name)
  } else {
    error.value = t(`tool.file.errors.${r.reason}`)
    emit('error', r.reason)
  }
}
function onChange() {
  void take(input.value?.files?.[0])
  // 同一個檔再選一次也要觸發 change
  if (input.value) input.value.value = ''
}
const hasFiles = (e: DragEvent) => Array.from(e.dataTransfer?.types ?? []).includes('Files')
function onEnter(e: DragEvent) {
  if (!hasFiles(e)) return
  depth += 1
  over.value = true
}
function onLeave(e: DragEvent) {
  if (!hasFiles(e)) return
  depth = Math.max(0, depth - 1)
  if (!depth) over.value = false
}
function onOver(e: DragEvent) {
  if (!hasFiles(e)) return
  e.preventDefault()
  if (e.dataTransfer) e.dataTransfer.dropEffect = 'copy'
}
function onDrop(e: DragEvent) {
  if (!hasFiles(e)) return
  e.preventDefault()
  depth = 0
  over.value = false
  void take(firstFileOf(e.dataTransfer))
}
onMounted(() => {
  window.addEventListener('dragenter', onEnter)
  window.addEventListener('dragleave', onLeave)
  window.addEventListener('dragover', onOver)
  window.addEventListener('drop', onDrop)
})
onBeforeUnmount(() => {
  window.removeEventListener('dragenter', onEnter)
  window.removeEventListener('dragleave', onLeave)
  window.removeEventListener('dragover', onOver)
  window.removeEventListener('drop', onDrop)
})
defineExpose({ open: () => input.value?.click() })
</script>

<template>
  <div :class="['lt-drop', over && 'lt-drop--over', compact && 'lt-drop--compact']">
    <label class="lt-drop__btn b3d-lite">
      <input ref="input" class="cs-vh" type="file" :accept="accept" @change="onChange">
      <span>{{ t('tool.file.choose') }}</span>
    </label>
    <p class="lt-drop__hint">{{ t('tool.file.hint') }}</p>
    <p class="lt-drop__private">{{ t('tool.file.private') }}</p>
    <p v-if="error" class="lt-drop__error" role="alert">{{ error }}</p>
    <slot />
  </div>
</template>
