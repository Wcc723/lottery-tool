<script setup lang="ts">
/**
 * 得獎公告預覽：抽完可以直接複製、貼回貼文的得獎名單（預設遮住部分帳號），被刷掉的名單永遠不在裡面。
 * 還沒抽時只有一句空狀態，遮帳號的開關與「複製公告」也等有公告才出現（站長 2026-12-03「得獎名單的範例預設先移除」，
 * 盡量省略次要資訊）。CommentsPanel 預設會放這個；首頁要放在右欄時，CommentsPanel 加 split，這個元件由首頁自己放
 */
import { computed, useId } from 'vue'
import { useI18n } from '../../i18n'
import { toneStyle } from '../../lib/palette.mjs'
import CopyButton from '../../components/CopyButton.vue'
import { useComments } from './use-comments'

const { t } = useI18n()
const store = useComments()
const headingId = useId()
const a = computed(() => store.announcement)
const toggleMask = () => { store.state.masked = !store.state.masked }
const copyText = () => store.announcement?.text ?? ''
</script>

<template>
  <section class="lt-cm-ann" :aria-labelledby="headingId" data-lt-comments="announcement">
    <div class="lt-cm-ann__head">
      <h3 :id="headingId" class="lt-cm-ann__h3">{{ t('comments.announce.h3') }}</h3>
      <span v-if="a" class="lt-cm-ann__sub">{{ a.sub }}</span>
      <div v-if="a" class="lt-cm-ann__actions">
        <button
          type="button"
          role="switch"
          class="lt-cm-switch"
          :aria-checked="store.state.masked"
          data-lt-comments="mask"
          @click="toggleMask"
        >
          <span class="lt-cm-switch__track" aria-hidden="true" />
          {{ t('comments.announce.mask') }}
        </button>
        <CopyButton :text="copyText" :label="t('comments.announce.copy')" small data-lt-comments="copy" />
      </div>
    </div>
    <div class="lt-cm-ann__box" data-lt-comments="announcement-box">
      <template v-if="a">
        <p class="lt-cm-ann__title">{{ a.title }}</p>
        <p v-for="(l, i) in a.lines" :key="i" class="lt-cm-ann__line">
          <span class="lt-cm-ann__dot" :style="toneStyle(l.color)" aria-hidden="true" />
          <span>{{ l.text }}</span>
        </p>
        <p v-if="a.foot" class="lt-cm-ann__foot">{{ a.foot }}</p>
      </template>
      <p v-else class="lt-cm-ann__empty">{{ t('comments.announce.empty') }}</p>
    </div>
  </section>
</template>

<style>
@layer cs.components {
  .lt-cm-ann { display: flex; flex-direction: column; gap: 10px; min-width: 0; }
  .lt-cm-ann__head { display: flex; flex-wrap: wrap; align-items: center; gap: 4px 12px; }
  .lt-cm-ann__h3 { margin: 0; font-size: 17px; font-weight: 800; }
  .lt-cm-ann__sub { color: var(--cs-text-2); font-size: 14px; }
  .lt-cm-ann__actions { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; margin-inline-start: auto; }
  .lt-cm-ann__box {
    display: flex; flex-direction: column; gap: 4px; min-width: 0; padding: 14px 16px;
    border-radius: var(--cs-radius-input); background: var(--cs-section); color: var(--cs-text); font-size: 15px; line-height: 1.7; overflow-wrap: anywhere;
  }
  .lt-cm-ann__box p { margin: 0; }
  .lt-cm-ann__title { font-weight: 800; }
  .lt-cm-ann__line { display: flex; align-items: baseline; gap: 8px; }
  .lt-cm-ann__dot { flex: none; inline-size: 10px; block-size: 10px; border-radius: var(--cs-radius-pill); background: var(--lt-tone, var(--cs-mute)); }
  .lt-cm-ann__foot { color: var(--cs-text-2); font-size: 14px; }
  .lt-cm-ann__empty { color: var(--cs-text-2); font-size: 15px; }

  /* 開關（role="switch"） */
  .lt-cm-switch {
    display: inline-flex; align-items: center; gap: 8px; min-block-size: var(--cs-size-tap); padding: 0 6px;
    border: 0; border-radius: var(--cs-radius-code); background: transparent; color: var(--cs-text); font: inherit; font-size: 15px; font-weight: 700; cursor: pointer;
  }
  .lt-cm-switch:focus-visible { outline: var(--cs-size-focus-ring) solid var(--cs-primary); outline-offset: var(--cs-size-focus-offset); }
  .lt-cm-switch__track {
    position: relative; flex: none; inline-size: 40px; block-size: 24px; border-radius: var(--cs-radius-pill);
    background: var(--cs-line-2); transition: background .15s;
  }
  .lt-cm-switch__track::after {
    content: ''; position: absolute; inset-block-start: 3px; inset-inline-start: 3px; inline-size: 18px; block-size: 18px;
    border-radius: 50%; background: var(--cs-bg); box-shadow: 0 1px 2px rgb(0 0 0 / .25); transition: transform .15s;
  }
  .lt-cm-switch[aria-checked='true'] .lt-cm-switch__track { background: var(--cs-primary); }
  .lt-cm-switch[aria-checked='true'] .lt-cm-switch__track::after { transform: translateX(16px); }

  @media (max-width: 639px) {
    .lt-cm-ann__actions { margin-inline-start: 0; }
  }
  @media (prefers-reduced-motion: reduce) {
    .lt-cm-switch__track, .lt-cm-switch__track::after { transition: none; }
  }
  @media (forced-colors: active) {
    .lt-cm-switch__track { border: 1px solid ButtonText; }
    .lt-cm-switch[aria-checked='true'] .lt-cm-switch__track { forced-color-adjust: none; background: Highlight; }
  }
}
</style>
