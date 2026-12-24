<script setup lang="ts">
/**
 * 確認框（清空名單、刪除獎項、重新開始、清除得獎名單）：<dialog>.showModal()，Esc 或「取消」回 false。
 * 焦點先放在「取消」（刪資料的動作不要一按 Enter 就做了）；關掉後瀏覽器把焦點還給打開前的元素。
 * 可以疊在別的 modal（手機的編輯獎項面板）上面。LotteryHome 放一個，子元件經 useHomeUi().confirm() 用
 */
import { nextTick, ref, useId, useTemplateRef } from 'vue'
import { useI18n } from '../../i18n'
import type { ConfirmOptions } from './home-ui'

const { t } = useI18n()
const dialog = useTemplateRef<HTMLDialogElement>('dialog')
const opts = ref<ConfirmOptions | null>(null)
const titleId = useId()
const msgId = useId()
let resolver: ((ok: boolean) => void) | null = null

function ask(o: ConfirmOptions): Promise<boolean> {
  settle(false)
  opts.value = o
  return new Promise((resolve) => {
    resolver = resolve
    void nextTick(() => {
      const d = dialog.value
      if (!d) { resolve(false); resolver = null; return }
      if (!d.open) d.showModal()
    })
  })
}
/**
 * 按下去當場就回答，不等 close 事件：close 晚一拍才來，那一拍裡按到「抽下一位」，撤銷就會撤到剛抽出的那位。
 * 晚到的 close 如果遇到框已經又打開（連著按 Z），是上一次的，不理
 */
function settle(ok: boolean) {
  const r = resolver
  resolver = null
  r?.(ok)
}
const onClose = () => { if (!dialog.value?.open) settle(false) }
function answer(ok: boolean) {
  dialog.value?.close()
  settle(ok)
}
const accept = () => answer(true)
const cancel = () => answer(false)
defineExpose({ ask })
</script>

<template>
  <dialog ref="dialog" class="lt-confirm" :aria-labelledby="titleId" :aria-describedby="msgId" @close="onClose">
    <template v-if="opts">
      <h2 :id="titleId" class="lt-confirm__title">{{ opts.title }}</h2>
      <p :id="msgId" class="lt-confirm__text">{{ opts.message }}</p>
      <div class="lt-confirm__actions">
        <button type="button" class="b3d-lite" autofocus @click="cancel">{{ t('draw.confirm.cancel') }}</button>
        <button type="button" :class="['b3d', opts.danger && 'lt-confirm__danger']" @click="accept">{{ opts.confirm }}</button>
      </div>
    </template>
  </dialog>
</template>

<style>
@layer cs.components {
  .lt-confirm {
    inline-size: min(440px, calc(100vw - 32px)); padding: 24px; border: 0; border-radius: var(--cs-radius-card);
    background: var(--cs-bg); color: var(--cs-text); box-shadow: 0 12px 32px rgb(3 22 51 / .18);
  }
  .lt-confirm::backdrop { background: rgb(3 22 51 / .45); }
  /* 標題與內文會帶檔名、獎項名稱這類使用者給的字，沒有空格的長字串也要能斷行（站長 2026-12-07 第四輪「這次順手修」，做法同 .lt-saves__name） */
  .lt-confirm__title { font-size: 20px; line-height: 1.4; overflow-wrap: anywhere; }
  .lt-confirm__text { margin-block-start: 8px; color: var(--cs-text-2); font-size: 16px; line-height: var(--cs-lang-lh-body); overflow-wrap: anywhere; }
  .lt-confirm__actions { display: flex; flex-wrap: wrap; justify-content: flex-end; gap: 12px; margin-block-start: 20px; padding-block-end: var(--cs-shadow-depth); }
  .lt-confirm__danger { --face: var(--cs-red-btn-face); --edge: var(--cs-red-btn-edge); --on: var(--cs-red-btn-text); --hover: var(--cs-red-btn-hover); }
}
</style>
