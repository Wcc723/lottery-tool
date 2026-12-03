<script setup lang="ts">
/**
 * 符合資格的名單預覽（站長 2026-12-03「符合資格可以預覽有哪些人符合名單」）：主辦人自己看的畫面，帳號不遮（公告才遮）。
 * 一個帳號一列，照第一次出現的順序（rules.mjs 的 eligibleAccounts）；每則各算時每列標「N 次機會」，一人一次時每人都是一次。
 * 可以搜尋帳號（filterAccounts：不分大小寫、全形半形，@ 可有可無）。
 *
 * 名單可能有幾萬人：一次只畫 PAGE 列，捲到最後一列附近（IntersectionObserver，捲動區自己當 root）或按「再顯示」才多畫一批，
 * 不一次塞幾萬個節點；搜尋字一改就回到第一批、捲回最上面。
 * <dialog>.showModal()：蓋得住錨定廣告、外面 inert，Esc 關。內容只在開著時畫（SSR 只有空的 <dialog>），關掉後焦點回到打開它的按鈕。
 * 由 CommentsResult 的「預覽名單」打開：ref.open()
 */
import { computed, nextTick, onBeforeUnmount, ref, useId, useTemplateRef, watch } from 'vue'
import { useI18n } from '../../i18n'
import { filterAccounts } from './rules.mjs'
import { useComments } from './use-comments'
import CommentsIcon from './CommentsIcon.vue'

/** 一批畫幾列 */
const PAGE = 200

const { t, n } = useI18n()
const store = useComments()
const uid = useId()
const titleId = `${uid}-title`
const searchId = `${uid}-search`
const summaryId = `${uid}-summary`
const dialog = useTemplateRef<HTMLDialogElement>('dialog')
const scroller = useTemplateRef<HTMLDivElement>('scroller')
const sentinel = useTemplateRef<HTMLLIElement>('sentinel')

const isOpen = ref(false)
const query = ref('')
const limit = ref(PAGE)
let opener: HTMLElement | null = null
let observer: IntersectionObserver | null = null

const all = computed(() => store.eligibleAccounts)
const filtered = computed(() => filterAccounts(all.value, query.value))
const shown = computed(() => filtered.value.slice(0, limit.value))
const rest = computed(() => Math.max(0, filtered.value.length - shown.value.length))
const each = computed(() => store.result.each)
const searching = computed(() => query.value.trim() !== '')
const summaryText = computed(() => (each.value
  ? t('comments.eligible.summaryEach', { people: all.value.length, entries: store.result.eligible.length, unit: store.unit })
  : t('comments.eligible.summaryOnce', { n: all.value.length })))
/** 搜尋時念出找到幾人（aria-live） */
const foundText = computed(() => (searching.value ? t('comments.eligible.found', { n: filtered.value.length }) : ''))

async function open() {
  const d = dialog.value
  if (!d || d.open || typeof d.showModal !== 'function') return
  opener = document.activeElement instanceof HTMLElement ? document.activeElement : null
  query.value = ''
  limit.value = PAGE
  isOpen.value = true
  await nextTick()
  d.showModal()
  document.getElementById(searchId)?.focus()
  observe()
}
const close = () => dialog.value?.close()
function onClose() {
  isOpen.value = false
  stopObserving()
  const el = opener
  opener = null
  if (el?.isConnected) el.focus()
}

function more() {
  if (rest.value > 0) limit.value += PAGE
}
async function moreByButton() {
  more()
  await nextTick()
  // 全部列完時按鈕會消失：焦點交給捲動區，不要掉到頁面最上面；還有下一批時焦點留在按鈕上
  if (rest.value === 0) scroller.value?.focus()
}

// ── 捲到底自動多畫一批 ──
function stopObserving() {
  observer?.disconnect()
  observer = null
}
function observe() {
  stopObserving()
  const root = scroller.value
  const target = sentinel.value
  if (!root || !target || typeof IntersectionObserver === 'undefined') return
  observer = new IntersectionObserver((entries) => {
    if (!entries.some((e) => e.isIntersecting)) return
    more()
    // 多畫一批之後重新觀察：捲動區很高、新的最後一列還在畫面裡時才會再觸發
    void nextTick(observe)
  }, { root, rootMargin: '0px 0px 240px 0px' })
  observer.observe(target)
}
watch(query, () => {
  limit.value = PAGE
  if (scroller.value) scroller.value.scrollTop = 0
  void nextTick(observe)
})
onBeforeUnmount(stopObserving)

defineExpose({ open })
</script>

<template>
  <dialog ref="dialog" class="lt-dialog lt-cm-elig" :aria-labelledby="titleId" :aria-describedby="summaryId" data-lt-comments="eligible-dialog" @close="onClose">
    <template v-if="isOpen">
      <div class="lt-dialog__head">
        <h2 :id="titleId" class="lt-dialog__title">{{ t('comments.eligible.title') }}</h2>
        <button type="button" class="lt-dialog__x" :aria-label="t('comments.eligible.close')" @click="close">
          <CommentsIcon name="close" :size="20" />
        </button>
      </div>
      <p :id="summaryId" class="lt-cm-elig__summary">{{ summaryText }}</p>
      <p class="lt-cm-elig__private"><CommentsIcon name="eye-off" :size="16" />{{ t('comments.result.private') }}</p>

      <div class="lt-cm-elig__search">
        <label :for="searchId" class="lt-label">{{ t('comments.eligible.search') }}</label>
        <input
          :id="searchId"
          v-model="query"
          class="lt-input"
          type="search"
          autocomplete="off"
          autocapitalize="off"
          spellcheck="false"
          enterkeyhint="search"
          data-lt-comments="eligible-search"
        >
        <p class="lt-cm-elig__found" role="status">{{ foundText }}</p>
      </div>

      <div
        ref="scroller"
        class="lt-cm-elig__scroll"
        tabindex="0"
        role="region"
        :aria-label="t('comments.eligible.listLabel')"
        data-lt-comments="eligible-list"
      >
        <ol v-if="shown.length" class="lt-cm-elig__list">
          <li v-for="(a, i) in shown" :key="a.key" class="lt-cm-elig__row" :data-row="i">
            <span class="lt-cm-elig__num" aria-hidden="true">{{ n(i + 1) }}</span>
            <span class="lt-cm-elig__who">{{ a.display }}</span>
            <span v-if="each" class="lt-cm-elig__chances">{{ t('comments.eligible.chances', { n: a.count }) }}</span>
          </li>
          <li v-if="rest" ref="sentinel" class="lt-cm-elig__more">
            <span>{{ t('comments.eligible.more', { n: rest }) }}</span>
            <button type="button" class="b3d-lite lt-btn-sm" @click="moreByButton">{{ t('comments.eligible.showMore', { n: Math.min(rest, PAGE) }) }}</button>
          </li>
        </ol>
        <p v-else class="lt-cm-elig__empty">{{ t('comments.eligible.none') }}</p>
      </div>
    </template>
  </dialog>
</template>

<style>
@layer cs.components {
  .lt-cm-elig { inline-size: min(560px, calc(100vw - 32px)); }
  .lt-cm-elig[open] { display: flex; flex-direction: column; gap: 10px; }
  .lt-cm-elig .lt-cm-icon { flex: none; }
  .lt-cm-elig__summary { margin: 0; color: var(--cs-text); font-size: 16px; font-weight: 700; }
  .lt-cm-elig__private { display: flex; align-items: center; gap: 6px; margin: 0; color: var(--cs-text-2); font-size: 14px; }
  .lt-cm-elig__search { display: flex; flex-direction: column; gap: 6px; }
  .lt-cm-elig__found { min-block-size: 1.5em; margin: 0; color: var(--cs-text-2); font-size: 14px; }
  .lt-cm-elig__scroll {
    min-block-size: 120px; max-block-size: min(52dvh, 460px); overflow-y: auto; overscroll-behavior: contain;
    border: var(--cs-size-border) solid var(--cs-subtle); border-radius: var(--cs-radius-input); background: var(--cs-bg);
  }
  .lt-cm-elig__scroll:focus-visible { outline: var(--cs-size-focus-ring) solid var(--cs-primary); outline-offset: var(--cs-size-focus-offset); }
  .lt-cm-elig__list { margin: 0; padding: 0; list-style: none; }
  .lt-cm-elig__row {
    display: grid; grid-template-columns: auto minmax(0, 1fr) auto; align-items: center; gap: 10px; min-block-size: 40px; padding: 4px 12px;
    border-block-start: 1px solid var(--cs-line); color: var(--cs-text); font-size: 15px;
  }
  .lt-cm-elig__row:first-child { border-block-start: 0; }
  .lt-cm-elig__num { min-inline-size: 3ch; color: var(--cs-text-2); font-family: var(--cs-font-mono); font-size: 13px; text-align: end; }
  .lt-cm-elig__who { font-weight: 700; overflow-wrap: anywhere; }
  .lt-cm-elig__chances {
    padding: 2px 8px; border-radius: var(--cs-radius-pill); background: var(--cs-soft); color: var(--cs-blue-800);
    font-size: 13px; font-weight: 700; white-space: nowrap;
  }
  .lt-cm-elig__more {
    display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 8px 12px; padding: 10px 12px calc(10px + var(--cs-shadow-depth));
    border-block-start: 1px solid var(--cs-line); color: var(--cs-text-2); font-size: 14px;
  }
  .lt-cm-elig__empty { margin: 0; padding: 16px 12px; color: var(--cs-text-2); font-size: 15px; }

  @media (forced-colors: active) {
    .lt-cm-elig__chances { border: 1px solid CanvasText; }
  }
}
</style>
