<script setup lang="ts">
/**
 * 整理結果（設計稿 Comments.dc.html 的藍色框）：符合資格幾人（或幾則）、「預覽名單」（符合資格的帳號，站長 2026-12-03，
 * CommentsEligibleDialog）、被刷掉的名單與原因。只給主持的人看，不會進公告。
 * CommentsPanel 預設會放這個；頁面要照設計稿把它放在右欄獎項下面時，CommentsPanel 加 split，這個元件由頁面自己放（狀態是同一份）
 */
import { useId, useTemplateRef } from 'vue'
import { useI18n } from '../../i18n'
import { MAX_ROWS, useComments } from './use-comments'
import CommentsIcon from './CommentsIcon.vue'
import CommentsEligibleDialog from './CommentsEligibleDialog.vue'

const { t, n } = useI18n()
const store = useComments()
const detailId = useId()
const toggle = () => { store.state.open = !store.state.open }
const eligibleDialog = useTemplateRef<InstanceType<typeof CommentsEligibleDialog>>('eligibleDialog')
const openEligible = () => { void eligibleDialog.value?.open() }
</script>

<template>
  <section v-if="store.hasText" class="lt-cm-res" :aria-label="t('comments.result.label')" data-lt-comments="result">
    <div class="lt-cm-res__head">
      <CommentsIcon name="users" class="lt-cm-res__icon" />
      <span class="lt-cm-res__label">{{ t('comments.result.eligible') }}</span>
      <span class="lt-cm-res__num" data-lt-comments="eligible">{{ n(store.summary.count) }}</span>
      <span class="lt-cm-res__label">{{ store.summary.unit }}</span>
      <span class="lt-cm-res__sub">{{ store.summary.sub }}</span>
    </div>
    <div class="lt-cm-res__row">
      <button
        v-if="store.summary.count > 0"
        type="button"
        class="lt-cm-res__toggle"
        aria-haspopup="dialog"
        data-lt-comments="eligible-open"
        @click="openEligible"
      >
        <CommentsIcon name="list" />
        <span>{{ t('comments.eligible.open') }}</span>
      </button>
      <button
        v-if="store.result.rejected.length"
        type="button"
        class="lt-cm-res__toggle"
        :aria-expanded="store.state.open"
        :aria-controls="detailId"
        data-lt-comments="toggle"
        @click="toggle"
      >
        <CommentsIcon name="chevron-right" class="lt-cm-res__chev" />
        <span>{{ t('comments.result.rejected', { n: store.result.rejected.length }) }}</span>
      </button>
      <span v-else-if="store.result.total" class="lt-cm-res__none">{{ t('comments.result.none', { unit: store.unit }) }}</span>
      <span class="lt-cm-res__private"><CommentsIcon name="eye-off" :size="16" />{{ t('comments.result.private') }}</span>
    </div>
    <div v-show="store.result.rejected.length > 0 && store.state.open" :id="detailId" class="lt-cm-res__detail">
      <p v-if="store.breakdownText" class="lt-cm-res__break">{{ store.breakdownText }}</p>
      <div class="lt-cm-rej" tabindex="0" role="region" :aria-label="t('comments.result.listLabel')">
        <div class="lt-cm-rej__head" aria-hidden="true">
          <span>{{ t('comments.result.account') }}</span>
          <span>{{ t('comments.result.reason') }}</span>
        </div>
        <ul class="lt-cm-rej__list" data-lt-comments="rejected">
          <li v-for="r in store.rejectedRows" :key="r.key" class="lt-cm-rej__row">
            <span class="lt-cm-rej__who">{{ r.display }}</span>
            <span class="lt-cm-rej__why">
              <span :class="['lt-cm-rej__badge', `lt-cm-rej__badge--${r.reason}`]">{{ r.tag }}</span>
              <span v-if="r.note" class="lt-cm-rej__note" :title="r.note">{{ r.note }}</span>
            </span>
          </li>
          <li v-if="store.result.rejected.length > MAX_ROWS" class="lt-cm-rej__more">
            {{ t('comments.result.more', { n: store.result.rejected.length - MAX_ROWS }) }}
          </li>
        </ul>
      </div>
    </div>
    <CommentsEligibleDialog ref="eligibleDialog" />
  </section>
</template>

<style>
@layer cs.components {
  .lt-cm-res {
    display: flex; flex-direction: column; gap: 10px; min-width: 0; padding: 16px 18px;
    border: var(--cs-size-border) solid var(--cs-subtle); border-radius: var(--cs-radius-tile); background: var(--cs-soft);
  }
  .lt-cm-res__head { display: flex; flex-wrap: wrap; align-items: baseline; gap: 4px 10px; color: var(--cs-blue-800); }
  .lt-cm-res__icon { align-self: center; flex: none; }
  .lt-cm-res__label { font-size: 15px; font-weight: 700; }
  .lt-cm-res__num { font-family: var(--cs-font-mono); font-size: 30px; font-weight: 700; line-height: 1.1; }
  .lt-cm-res__sub { margin-inline-start: auto; color: var(--cs-text-2); font-size: 14px; }
  .lt-cm-res__row { display: flex; flex-wrap: wrap; align-items: center; gap: 2px 14px; }
  .lt-cm-res__toggle {
    display: inline-flex; align-items: center; gap: 6px; min-block-size: var(--cs-size-tap); padding: 0 4px 0 0;
    border: 0; border-radius: var(--cs-radius-code); background: transparent; color: var(--cs-link); font: inherit; font-size: 15px; font-weight: 800; cursor: pointer;
  }
  .lt-cm-res__toggle:hover { color: var(--cs-link-hover); }
  .lt-cm-res__toggle:focus-visible { outline: var(--cs-size-focus-ring) solid var(--cs-primary); outline-offset: var(--cs-size-focus-offset); }
  .lt-cm-res__chev { flex: none; transition: transform .15s; }
  .lt-cm-res__toggle[aria-expanded='true'] .lt-cm-res__chev { transform: rotate(90deg); }
  .lt-cm-res__none { display: inline-flex; align-items: center; min-block-size: var(--cs-size-tap); color: var(--cs-green-600); font-size: 15px; font-weight: 700; }
  .lt-cm-res__private { display: inline-flex; align-items: center; gap: 6px; color: var(--cs-text-2); font-size: 14px; }
  .lt-cm-res__private .lt-cm-icon { flex: none; }
  .lt-cm-res__detail { display: flex; flex-direction: column; gap: 8px; min-width: 0; }
  .lt-cm-res__break { margin: 0; color: var(--cs-text-2); font-size: 14px; line-height: 1.6; }

  .lt-cm-rej {
    max-block-size: 220px; overflow-y: auto; overscroll-behavior: contain;
    border: var(--cs-size-border) solid var(--cs-subtle); border-radius: var(--cs-radius-input); background: var(--cs-bg);
  }
  .lt-cm-rej:focus-visible { outline: var(--cs-size-focus-ring) solid var(--cs-primary); outline-offset: var(--cs-size-focus-offset); }
  .lt-cm-rej__head, .lt-cm-rej__row { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1.3fr); gap: 10px; }
  .lt-cm-rej__head {
    position: sticky; inset-block-start: 0; z-index: 1; padding: 6px 12px;
    background: var(--cs-section); color: var(--cs-text-2); font-size: 13px; font-weight: 700;
  }
  .lt-cm-rej__list { margin: 0; padding: 0; list-style: none; }
  .lt-cm-rej__row { align-items: center; min-block-size: 38px; padding: 4px 12px; border-block-start: 1px solid var(--cs-line); color: var(--cs-text); font-size: 15px; }
  .lt-cm-rej__who { font-weight: 700; overflow-wrap: anywhere; }
  .lt-cm-rej__why { display: flex; align-items: center; gap: 6px; min-width: 0; }
  .lt-cm-rej__note { min-width: 0; overflow: hidden; color: var(--cs-text-2); font-size: 14px; text-overflow: ellipsis; white-space: nowrap; }
  .lt-cm-rej__more { padding: 8px 12px; border-block-start: 1px solid var(--cs-line); color: var(--cs-text-2); font-size: 14px; }
  .lt-cm-rej__badge { flex: none; padding: 2px 8px; border-radius: var(--cs-radius-pill); font-size: 13px; font-weight: 700; line-height: 1.5; white-space: nowrap; }
  .lt-cm-rej__badge--dup { background: var(--cs-line); color: var(--cs-text-2); }
  .lt-cm-rej__badge--kw { background: var(--cs-yellow-100); color: var(--cs-yellow-800); }
  .lt-cm-rej__badge--ex { background: var(--cs-subtle); color: var(--cs-blue-700); }
  .lt-cm-rej__badge--tag { background: var(--cs-cyan-50); color: var(--cs-cyan-800); }

  @media (max-width: 639px) {
    .lt-cm-res__sub { flex-basis: 100%; margin-inline-start: 0; }
  }
  @media (prefers-reduced-motion: reduce) {
    .lt-cm-res__chev { transition: none; }
  }
  @media (forced-colors: active) {
    .lt-cm-rej__badge { border: 1px solid CanvasText; }
  }
}
</style>
