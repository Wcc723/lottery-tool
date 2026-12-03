<script setup lang="ts">
/**
 * 複製鈕（照工具箱 /toolbox/ 的做法）：按下後按鈕字換成「已複製」1.6 秒，螢幕閱讀器由 aria-live 念一次。
 * text 可以是函式，按下去才算（得獎名單這類大段文字不必每次重畫都組一次）
 */
import { onBeforeUnmount, ref } from 'vue'
import { useI18n } from '../i18n'
import { copyText } from '../core/clipboard'

const props = withDefaults(defineProps<{ text: string | (() => string); label?: string; small?: boolean }>(), { small: false })
const emit = defineEmits<{ copied: [ok: boolean] }>()
const { t } = useI18n()
const state = ref<'idle' | 'ok' | 'fail'>('idle')
let timer: ReturnType<typeof setTimeout> | undefined

async function onClick() {
  const ok = await copyText(typeof props.text === 'function' ? props.text() : props.text)
  state.value = ok ? 'ok' : 'fail'
  emit('copied', ok)
  clearTimeout(timer)
  timer = setTimeout(() => { state.value = 'idle' }, 1600)
}
onBeforeUnmount(() => clearTimeout(timer))
</script>

<template>
  <button type="button" :class="['b3d-lite', small && 'lt-btn-sm']" @click="onClick">
    <span aria-hidden="true">{{ state === 'ok' ? t('tool.common.copied') : state === 'fail' ? t('tool.common.copyFailed') : (label ?? t('tool.common.copy')) }}</span>
    <span class="cs-vh">{{ label ?? t('tool.common.copy') }}</span>
    <span class="cs-vh" role="status">{{ state === 'ok' ? t('tool.common.copied') : state === 'fail' ? t('tool.common.copyFailed') : '' }}</span>
  </button>
</template>
