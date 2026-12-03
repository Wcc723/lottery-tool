<script setup lang="ts">
/**
 * 畫面上方的短提示（已匯入、已刪除、撤銷了什麼、保存失敗…），幾秒後自己消失，同時是 role="status" 給報讀器念。
 * 放在上方、不貼著視窗底部：底部可能有 AdSense 的錨定廣告（build-plan 第 12 節）。字由呼叫端從訊息檔給
 */
import { onBeforeUnmount, ref } from 'vue'
import type { ToastKind } from './home-ui'

const msg = ref<{ id: number; text: string; kind: ToastKind } | null>(null)
let seq = 0
let timer: ReturnType<typeof setTimeout> | undefined

function show(text: string, kind: ToastKind = 'info') {
  if (!text) return
  clearTimeout(timer)
  msg.value = { id: ++seq, text, kind }
  timer = setTimeout(() => { msg.value = null }, kind === 'warn' ? 6000 : 3500)
}
onBeforeUnmount(() => clearTimeout(timer))
defineExpose({ show })
</script>

<template>
  <div class="lt-toast-wrap" role="status">
    <p v-if="msg" :key="msg.id" :class="['lt-toast', `lt-toast--${msg.kind}`]">{{ msg.text }}</p>
  </div>
</template>

<style>
@layer cs.components {
  .lt-toast-wrap {
    position: fixed; inset-block-start: calc(var(--cs-size-header) + 12px); inset-inline: 16px; z-index: 50;
    display: flex; justify-content: center; pointer-events: none;
  }
  .lt-toast {
    max-inline-size: 560px; padding: 12px 18px; border-radius: var(--cs-radius-input); background: var(--cs-gray-900); color: #fff;
    font-size: 15px; font-weight: 700; line-height: 1.5; box-shadow: 0 8px 24px rgb(3 22 51 / .22);
  }
  .lt-toast--ok { background: var(--cs-green-600); }
  .lt-toast--warn { background: var(--cs-yellow-100); color: var(--cs-yellow-800); border: 2px solid var(--cs-yellow-300); }
  @media (prefers-reduced-motion: no-preference) {
    .lt-toast { animation: lt-toast-in .18s ease-out; }
    @keyframes lt-toast-in { from { opacity: 0; transform: translateY(-6px); } to { opacity: 1; transform: none; } }
  }
}
</style>
