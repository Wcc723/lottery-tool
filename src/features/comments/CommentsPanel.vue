<script setup lang="ts">
/**
 * 留言抽獎（/lottery-tool/comments/，只有 zh-tw；設計稿 Comments.dc.html）：選平台、貼上整頁複製的留言、看有沒有貼全、設規則，
 * 符合資格的帳號自己進抽獎名單（session.commentsPeople，沒有另外的按鈕），獎項欄與「開始抽獎」是 LotteryHome 的。
 * 狀態在 use-comments.ts（同一個 app 一份），隱私與保存的決定寫在那個檔頭：貼上的原文與帳號不存，規則設定自動保存。
 * 2026-12-03 搬到自己的頁之後，「IG、FB、Threads（脆）留言抽獎」是頁面的 H1，這裡不再放模式標題。
 *
 * 頁面怎麼放（pages/CommentsPage.vue，經 LotteryHome 的 comments slot）：
 *   <CommentsPanel />            全部疊在一欄：輸入、規則、整理結果、抽獎名單、公告預覽、合作關係聲明（手機的順序）
 *   <CommentsPanel split />      只有左欄（輸入、規則、抽獎名單）；整理結果 <CommentsResult />、公告 <CommentsAnnouncement />
 *                                放右欄獎項下面，<CommentsDisclaimer /> 放工具卡最後（開始抽獎下面），照設計稿的桌機版。
 *                                split 時「要錄影…開投影模式」那句由 LotteryHome 放在動作列旁（字是 comments.pool.recordHint）
 * 「留言規則」是 h3（那欄的 h2「抽獎名單」底下）。SSR 就畫出來（範例留言與整理結果），保存的規則在掛載後才套用。
 */
import { computed, nextTick, onBeforeUnmount, ref, useId, watch } from 'vue'
import { useI18n } from '../../i18n'
import SegControl from '../../components/SegControl.vue'
import { MASCOT } from '../../components/brand.mjs'
import { announce } from '../../composables/use-announce'
import { PLATFORMS, isPlatform, type Platform } from './parse.mjs'
import { MAX_TAGS, useComments } from './use-comments'
import CommentsIcon from './CommentsIcon.vue'
import CommentsResult from './CommentsResult.vue'
import CommentsAnnouncement from './CommentsAnnouncement.vue'
import CommentsDisclaimer from './CommentsDisclaimer.vue'

withDefaults(defineProps<{ split?: boolean }>(), { split: false })

const { t, n } = useI18n()
const store = useComments()
const s = store.state

const pasteId = useId()
const totalId = useId()
const kwId = useId()
const kwHelpId = useId()
const exId = useId()
const exHelpId = useId()
const tagLabelId = useId()
const tagHelpId = useId()
const dialogTitleId = useId()

const textarea = ref<HTMLTextAreaElement | null>(null)
const tagLess = ref<HTMLButtonElement | null>(null)
const tagMore = ref<HTMLButtonElement | null>(null)
const dialog = ref<HTMLDialogElement | null>(null)

const platformOptions = computed(() => PLATFORMS.map((p) => ({ value: p, label: t(`comments.platform.${p}`) })))
const countOptions = computed(() => [
  { value: 'once', label: t('comments.rules.count.once') },
  { value: 'each', label: t('comments.rules.count.each') },
])
const kwModeOptions = computed(() => [
  { value: 'any', label: t('comments.rules.keywords.any') },
  { value: 'all', label: t('comments.rules.keywords.all') },
])
const isFb = computed(() => s.platform === 'fb')
const isThreads = computed(() => s.platform === 'threads')
const nameOf = (p: Platform | null) => (p ? t(`comments.platform.${p}`) : '')

/** 「貼到 312 則留言」：數字用粗體，前後的字從同一句訊息切出來 */
const gotParts = computed(() => t('comments.coverage.got', { n: '\u0000', unit: store.unit }).split('\u0000'))
const coverageNote = computed(() => {
  const c = store.coverage
  switch (c.note) {
    case 'threads': return { kind: 'info', icon: 'info', text: t('comments.coverage.threads') }
    case 'low': return { kind: 'warn', icon: 'warning', text: t('comments.coverage.low') }
    case 'ok': return { kind: 'ok', icon: 'check-circle', text: t('comments.coverage.ok') }
    case 'over': return { kind: 'info', icon: 'info', text: t('comments.coverage.over') }
    default: return { kind: 'help', icon: 'info', text: t('comments.coverage.fill', { unit: store.unit }) }
  }
})

function pickPlatform(v: string | number) {
  if (isPlatform(v)) store.setPlatform(v)
}
function switchTo(p: Platform | null) {
  if (!p) return
  store.setPlatform(p)
  announce(t('comments.live.platform', { platform: nameOf(p) }))
}

// ── 貼上框 ──
function onInput(e: Event) {
  store.input((e.target as HTMLTextAreaElement).value)
}
/** 框裡是範例時，貼上或拖進來的文字整段換掉範例（不是接在範例後面） */
function onPaste(e: ClipboardEvent) {
  if (!s.isSample) return
  let text = ''
  try { text = e.clipboardData?.getData('text/plain') || e.clipboardData?.getData('text') || '' } catch { text = '' }
  if (!text) return
  e.preventDefault()
  store.replaceWith(text)
}
function onDrop(e: DragEvent) {
  if (!s.isSample) return
  let text = ''
  try { text = e.dataTransfer?.getData('text/plain') || '' } catch { text = '' }
  if (!text) return
  e.preventDefault()
  store.replaceWith(text)
}

// ── 換成範例、清空：自己貼的留言會不見，先問一次 ──
const confirmKind = ref<'sample' | 'clear' | null>(null)
function ask(kind: 'sample' | 'clear') {
  confirmKind.value = kind
  const d = dialog.value
  if (d && typeof d.showModal === 'function' && !d.open) d.showModal()
  else if (!d || typeof d.showModal !== 'function') confirmYes()
}
function onSample() {
  if (!s.isSample && s.text.trim()) { ask('sample'); return }
  doSample()
}
function onClear() {
  if (!s.text.trim()) return
  if (!s.isSample) { ask('clear'); return }
  doClear()
}
function doSample() {
  store.loadSample()
  announce(t('comments.live.sample'))
}
function doClear() {
  store.clear()
  announce(t('comments.live.cleared'))
  void nextTick(() => textarea.value?.focus())
}
function confirmYes() {
  const kind = confirmKind.value
  dialog.value?.close()
  confirmKind.value = null
  if (kind === 'sample') doSample()
  else if (kind === 'clear') doClear()
}
const confirmCopy = computed(() => (confirmKind.value === 'clear'
  ? { title: t('comments.confirm.clearTitle'), body: t('comments.confirm.clearBody', { n: store.analysis.records.length, unit: store.unit }), ok: t('comments.confirm.clearOk') }
  : { title: t('comments.confirm.sampleTitle'), body: t('comments.confirm.sampleBody'), ok: t('comments.confirm.sampleOk') }))

// ── 規則 ──
function onExcludePaste(e: ClipboardEvent) {
  const el = e.target as HTMLInputElement
  let text = ''
  try { text = e.clipboardData?.getData('text/plain') || '' } catch { text = '' }
  const len = el.value.length
  if (store.pasteExclude(el.selectionStart ?? len, el.selectionEnd ?? len, text)) e.preventDefault()
}
function step(delta: number) {
  store.stepTags(delta)
  // 按到底、按鈕變成停用時，焦點移到另一顆，不要掉到頁面最上面
  void nextTick(() => {
    const self = delta < 0 ? tagLess.value : tagMore.value
    const other = delta < 0 ? tagMore.value : tagLess.value
    if (self?.disabled && !other?.disabled) other?.focus()
  })
}

// ── 螢幕報讀：使用者動過這一塊之後，停下來念一次新的數字（剛打開、還原保存的規則時不念） ──
let liveTimer: ReturnType<typeof setTimeout> | null = null
let lastLive = ''
let touched = false
const touch = () => { touched = true }
watch(() => [store.summary.count, store.summary.byEntries, store.result.rejected.length, store.hasText, store.unit] as const, () => {
  if (liveTimer) clearTimeout(liveTimer)
  liveTimer = setTimeout(() => {
    liveTimer = null
    if (!touched || !store.hasText) return
    const msg = store.summary.byEntries
      ? t('comments.live.summaryEntries', { n: store.summary.count, unit: store.unit, rejected: store.result.rejected.length })
      : t('comments.live.summaryPeople', { n: store.summary.count, rejected: store.result.rejected.length })
    if (msg !== lastLive) { lastLive = msg; announce(msg) }
  }, 900)
})
onBeforeUnmount(() => { if (liveTimer) clearTimeout(liveTimer) })
</script>

<template>
  <div class="lt-cm" data-lt-comments="panel" @input.capture="touch" @click.capture="touch" @paste.capture="touch">
    <SegControl
      :model-value="s.platform"
      :options="platformOptions"
      :legend="t('comments.platform.label')"
      data-lt-comments="platform"
      @update:model-value="pickPlatform"
    />

    <div class="lt-cm__paste">
      <label :for="pasteId" class="lt-label lt-cm__hint">{{ t(`comments.hint.${s.platform}`) }}</label>
      <textarea
        :id="pasteId"
        ref="textarea"
        class="lt-textarea lt-cm__text"
        rows="6"
        spellcheck="false"
        autocomplete="off"
        autocapitalize="off"
        :value="s.text"
        data-lt-comments="paste"
        @input="onInput"
        @paste="onPaste"
        @drop="onDrop"
      />
      <div class="lt-cm__tools">
        <span v-if="s.isSample" class="lt-cm__sample" data-lt-comments="sample-note">
          <span class="lt-cm__badge">{{ t('comments.paste.sampleBadge') }}</span>
          <span>{{ t('comments.paste.sampleNote') }}</span>
        </span>
        <span class="lt-cm__tool-btns">
          <button type="button" class="b3d-lite lt-btn-sm" data-lt-comments="load-sample" @click="onSample">
            <CommentsIcon name="clipboard" :size="16" />
            {{ t('comments.paste.loadSample') }}
          </button>
          <button type="button" class="lt-cm__textbtn" :disabled="!s.text.trim()" data-lt-comments="clear" @click="onClear">
            {{ t('comments.paste.clear') }}
          </button>
        </span>
      </div>
      <div v-if="store.hasText" class="lt-cm__notices" data-lt-comments="notices">
        <p v-if="!store.analysis.records.length" class="lt-cm__note lt-cm__note--warn" role="note">
          <CommentsIcon name="warning" />
          <span>{{ t('comments.notice.nothing', { platform: store.platformName }) }}</span>
        </p>
        <p v-if="store.suggestion" class="lt-cm__note lt-cm__note--info lt-cm__suggest" role="note">
          <CommentsIcon name="info" />
          <span>{{ t('comments.notice.suggest', { platform: nameOf(store.suggestion) }) }}</span>
          <button type="button" class="lt-cm__linkbtn" data-lt-comments="suggest" @click="switchTo(store.suggestion)">
            {{ t('comments.notice.switchTo', { platform: nameOf(store.suggestion) }) }}
          </button>
        </p>
        <p v-if="store.analysis.skippedPost" class="lt-cm__help">
          <CommentsIcon name="info" :size="16" />
          <span>{{ t('comments.notice.skippedPost', { unit: store.unit }) }}</span>
        </p>
      </div>
    </div>

    <div v-if="store.hasText" class="lt-cm__cov" data-lt-comments="coverage">
      <div class="lt-cm__cov-row">
        <span>{{ gotParts[0] }}<strong class="lt-cm__big" data-lt-comments="got">{{ n(store.coverage.got) }}</strong>{{ gotParts[1] }}</span>
        <template v-if="!isThreads">
          <span class="lt-cm__sep" aria-hidden="true">／</span>
          <label :for="totalId">{{ t('comments.coverage.total') }}</label>
          <input
            :id="totalId"
            v-model="s.total"
            class="lt-input lt-cm__total"
            type="number"
            inputmode="numeric"
            min="0"
            step="1"
            autocomplete="off"
            data-lt-comments="total"
          >
          <span>{{ t('comments.coverage.totalUnit') }}</span>
          <span v-if="store.coverage.valid" class="lt-cm__pct" data-lt-comments="pct">{{ t('comments.coverage.percent', { pct: store.coverage.pct }) }}</span>
        </template>
      </div>
      <div v-if="!isThreads && store.coverage.valid" class="lt-cm__bar" aria-hidden="true">
        <span class="lt-cm__bar-fill" :style="{ inlineSize: `${Math.min(100, store.coverage.pct)}%` }" />
      </div>
      <p v-if="coverageNote.kind === 'help'" class="lt-cm__help">
        <CommentsIcon name="info" :size="16" />
        <span>{{ coverageNote.text }}</span>
      </p>
      <p v-else :class="['lt-cm__note', `lt-cm__note--${coverageNote.kind}`]" role="note" data-lt-comments="coverage-note">
        <CommentsIcon :name="coverageNote.icon" />
        <span>{{ coverageNote.text }}</span>
      </p>
      <p v-if="store.analysis.merged" class="lt-cm__help">
        <CommentsIcon name="check" :size="16" />
        <span>{{ t('comments.coverage.merged', { n: store.analysis.merged }) }}</span>
      </p>
    </div>

    <h3 class="lt-cm__h3">{{ t('comments.rules.h3') }}</h3>
    <div class="lt-cm__rules">
      <div class="lt-cm__rule">
        <SegControl
          :model-value="s.each ? 'each' : 'once'"
          :options="countOptions"
          :legend="t('comments.rules.count.label')"
          data-lt-comments="count"
          @update:model-value="(v) => { s.each = v === 'each' }"
        />
        <span class="lt-cm__rule-help">{{ s.each ? t('comments.rules.count.eachHelp') : t('comments.rules.count.onceHelp') }}</span>
      </div>

      <div class="lt-cm__rule">
        <label :for="kwId" class="lt-label">{{ t('comments.rules.keywords.label') }}</label>
        <input
          :id="kwId"
          v-model="s.keywords"
          class="lt-input lt-cm__kw"
          type="text"
          autocomplete="off"
          spellcheck="false"
          :aria-describedby="kwHelpId"
          data-lt-comments="keywords"
          @input="s.keywordsAuto = false"
        >
        <span :id="kwHelpId" class="lt-cm__rule-help">{{ t('comments.rules.keywords.help') }}</span>
        <SegControl
          v-if="store.keywordCount >= 2"
          :model-value="s.keywordMode"
          :options="kwModeOptions"
          :legend="t('comments.rules.keywords.mode', { n: store.keywordCount })"
          data-lt-comments="keyword-mode"
          @update:model-value="(v) => { s.keywordMode = v === 'all' ? 'all' : 'any' }"
        />
      </div>

      <div class="lt-cm__rule">
        <label :for="exId" class="lt-label">{{ t('comments.rules.exclude.label') }}</label>
        <input
          :id="exId"
          v-model="s.exclude"
          class="lt-input"
          type="text"
          autocomplete="off"
          spellcheck="false"
          :aria-describedby="exHelpId"
          data-lt-comments="exclude"
          @paste="onExcludePaste"
        >
        <span :id="exHelpId" class="lt-cm__rule-help">{{ t('comments.rules.exclude.help') }}</span>
      </div>

      <div :class="['lt-cm__rule', isFb && 'lt-cm__rule--off']">
        <span :id="tagLabelId" class="lt-label">{{ t('comments.rules.tags.label') }}</span>
        <div class="lt-cm__stepper" role="group" :aria-labelledby="tagLabelId" :aria-describedby="tagHelpId">
          <button
            ref="tagLess"
            type="button"
            class="lt-cm__stepbtn"
            :aria-label="t('comments.rules.tags.lessLabel')"
            :disabled="isFb || s.minTags <= 0"
            data-lt-comments="tags-less"
            @click="step(-1)"
          >
            <CommentsIcon name="minus" :size="16" />
          </button>
          <span class="lt-cm__tagval" aria-live="polite" data-lt-comments="tags">
            {{ n(s.minTags) }}<span class="lt-cm__unit"> {{ t('comments.rules.tags.unit') }}</span>
          </span>
          <button
            ref="tagMore"
            type="button"
            class="lt-cm__stepbtn"
            :aria-label="t('comments.rules.tags.moreLabel')"
            :disabled="isFb || s.minTags >= MAX_TAGS"
            data-lt-comments="tags-more"
            @click="step(1)"
          >
            <CommentsIcon name="plus" :size="16" />
          </button>
        </div>
        <p v-if="isFb" :id="tagHelpId" class="lt-cm__fbnote" role="note" data-lt-comments="fb-note">
          <CommentsIcon name="info" :size="16" />
          <span>{{ t('comments.rules.tags.fbOff') }}</span>
        </p>
        <span v-else :id="tagHelpId" class="lt-cm__rule-help">{{ t('comments.rules.tags.help') }}</span>
      </div>
    </div>

    <div v-if="!store.hasText" class="lt-cm__empty" data-lt-comments="empty">
      <img class="lt-cm__mascot" :src="MASCOT.think.src" alt="" width="88" height="88" loading="lazy" decoding="async">
      <p class="lt-cm__empty-title">{{ t('comments.empty.title') }}</p>
      <p class="lt-cm__empty-text">{{ t('comments.empty.body') }}</p>
    </div>

    <CommentsResult v-if="!split" />

    <div class="lt-cm__pool" role="status">
      <span class="lt-cm__pool-pill" data-lt-comments="pool">{{ store.poolText }}</span>
    </div>
    <p v-if="!split" class="lt-cm__help">
      <CommentsIcon name="projector" :size="16" />
      <span>{{ t('comments.pool.recordHint') }}</span>
    </p>

    <template v-if="!split">
      <CommentsAnnouncement />
      <CommentsDisclaimer />
    </template>

    <dialog ref="dialog" class="lt-cm-dialog" :aria-labelledby="dialogTitleId" data-lt-comments="confirm" @close="confirmKind = null">
      <h2 :id="dialogTitleId" class="lt-cm-dialog__title">{{ confirmCopy.title }}</h2>
      <p class="lt-cm-dialog__body">{{ confirmCopy.body }}</p>
      <div class="lt-actions">
        <button type="button" :class="['b3d', confirmKind === 'clear' && 'lt-cm-dialog__danger']" data-lt-comments="confirm-ok" @click="confirmYes">
          {{ confirmCopy.ok }}
        </button>
        <button type="button" class="b3d-lite" autofocus data-lt-comments="confirm-cancel" @click="dialog?.close()">
          {{ t('comments.confirm.cancel') }}
        </button>
      </div>
    </dialog>
  </div>
</template>

<style>
@layer cs.components {
  .lt-cm { display: flex; flex-direction: column; gap: 16px; min-width: 0; }
  .lt-cm .lt-cm-icon { flex: none; }
  .lt-cm__h3 { margin: 4px 0 0; font-size: 17px; font-weight: 800; }

  .lt-cm__paste { display: flex; flex-direction: column; gap: 8px; min-width: 0; }
  .lt-cm__hint { line-height: 1.6; }
  .lt-cm__text { min-block-size: 140px; font-family: var(--cs-font-mono); font-size: 14px; line-height: 1.6; }
  /* 觸控裝置至少 16px：iPhone 的 Safari 點進比較小的輸入框會自動放大整個畫面 */
  @media (pointer: coarse) { .lt-cm__text { font-size: 16px; } }
  .lt-cm__tools { display: flex; flex-wrap: wrap; align-items: center; gap: 8px 10px; }
  .lt-cm__sample { display: inline-flex; flex-wrap: wrap; align-items: center; gap: 6px 8px; min-width: 0; color: var(--cs-text-2); font-size: 14px; }
  .lt-cm__badge {
    display: inline-flex; align-items: center; min-block-size: 26px; padding: 0 10px; border-radius: var(--cs-radius-pill);
    background: var(--cs-yellow-100); color: var(--cs-yellow-800); font-size: 13px; font-weight: 700;
  }
  .lt-cm__tool-btns { display: inline-flex; flex-wrap: wrap; align-items: center; gap: 8px; margin-inline-start: auto; }
  .lt-cm__textbtn, .lt-cm__linkbtn {
    min-block-size: var(--cs-size-tap); padding: 0 10px; border: 0; border-radius: var(--cs-radius-code);
    background: transparent; color: var(--cs-link); font: inherit; font-size: 15px; font-weight: 700; cursor: pointer;
  }
  .lt-cm__linkbtn { padding-inline: 2px; text-decoration: underline; }
  .lt-cm__textbtn:hover:not(:disabled), .lt-cm__linkbtn:hover { color: var(--cs-link-hover); background: var(--cs-soft); }
  .lt-cm__textbtn:disabled { color: var(--cs-mute); cursor: not-allowed; }
  .lt-cm__textbtn:focus-visible, .lt-cm__linkbtn:focus-visible, .lt-cm__stepbtn:focus-visible {
    outline: var(--cs-size-focus-ring) solid var(--cs-primary); outline-offset: var(--cs-size-focus-offset);
  }

  .lt-cm__notices, .lt-cm__cov { display: flex; flex-direction: column; gap: 8px; min-width: 0; }
  .lt-cm__note {
    display: flex; align-items: flex-start; gap: 10px; margin: 0; padding: 10px 14px;
    border-radius: var(--cs-radius-input); font-size: 15px; line-height: 1.6;
  }
  .lt-cm__note .lt-cm-icon { margin-block-start: 3px; }
  .lt-cm__note--warn { background: var(--cs-yellow-100); color: var(--cs-yellow-800); }
  .lt-cm__note--info { background: var(--cs-soft); color: var(--cs-blue-800); }
  .lt-cm__note--ok { background: var(--cs-green-50); color: var(--cs-green-700); }
  .lt-cm__suggest { flex-wrap: wrap; align-items: center; }
  .lt-cm__suggest .lt-cm-icon { margin-block-start: 0; }
  .lt-cm__help { display: flex; align-items: flex-start; gap: 6px; margin: 0; color: var(--cs-text-2); font-size: 14px; line-height: 1.6; }
  .lt-cm__help .lt-cm-icon { margin-block-start: 3px; }

  .lt-cm__cov-row { display: flex; flex-wrap: wrap; align-items: center; gap: 6px 8px; color: var(--cs-text); font-size: 16px; }
  .lt-cm__big { margin-inline: 4px; font-family: var(--cs-font-mono); font-size: 20px; font-weight: 700; }
  .lt-cm__sep { color: var(--cs-text-2); }
  .lt-cm__total { inline-size: 96px; padding-inline: 10px; font-family: var(--cs-font-mono); font-size: 17px; font-weight: 700; }
  .lt-cm__pct { margin-inline-start: auto; color: var(--cs-text-2); font-family: var(--cs-font-mono); font-size: 15px; font-weight: 700; }
  .lt-cm__bar { block-size: 10px; overflow: hidden; border-radius: var(--cs-radius-pill); background: var(--cs-line); }
  .lt-cm__bar-fill { display: block; block-size: 100%; border-radius: var(--cs-radius-pill); background: var(--cs-primary); }

  .lt-cm__rules { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(220px, 100%), 1fr)); gap: 20px 16px; }
  .lt-cm__rule { display: flex; flex-direction: column; gap: 6px; min-width: 0; }
  .lt-cm__rule .lt-seg legend { margin-block-end: 6px; }
  .lt-cm__rule-help { color: var(--cs-text-2); font-size: 14px; line-height: 1.5; }
  .lt-cm__kw { font-weight: 700; }
  .lt-cm__stepper { display: flex; align-items: center; gap: 4px; }
  .lt-cm__stepbtn {
    display: inline-flex; align-items: center; justify-content: center; inline-size: var(--cs-size-tap); block-size: var(--cs-size-tap);
    border: var(--cs-size-border) solid var(--cs-line); border-radius: var(--cs-radius-input); background: var(--cs-bg); color: var(--cs-text-2); cursor: pointer;
  }
  .lt-cm__stepbtn:hover:not(:disabled) { background: var(--cs-soft); color: var(--cs-link); }
  .lt-cm__stepbtn:disabled { background: var(--cs-section); color: var(--cs-line-2); cursor: not-allowed; }
  .lt-cm__tagval { min-inline-size: 64px; color: var(--cs-text); font-family: var(--cs-font-mono); font-size: 17px; font-weight: 700; text-align: center; }
  .lt-cm__unit { font-family: var(--cs-font-sans); font-size: 14px; font-weight: 500; }
  .lt-cm__rule--off .lt-label, .lt-cm__rule--off .lt-cm__tagval { color: var(--cs-mute); }
  .lt-cm__fbnote { display: flex; align-items: flex-start; gap: 6px; margin: 0; color: var(--cs-blue-800); font-size: 14px; line-height: 1.5; }
  .lt-cm__fbnote .lt-cm-icon { margin-block-start: 3px; color: var(--cs-link); }

  .lt-cm__empty { display: flex; flex-direction: column; align-items: center; gap: 6px; padding: 16px; text-align: center; }
  .lt-cm__mascot { inline-size: 88px; block-size: 88px; }
  .lt-cm__empty-title { margin: 0; font-size: 17px; font-weight: 800; }
  .lt-cm__empty-text { margin: 0; max-inline-size: 30em; color: var(--cs-text-2); font-size: 15px; }

  .lt-cm__pool { display: flex; flex-wrap: wrap; align-items: center; gap: 10px 14px; }
  .lt-cm__pool-pill {
    display: inline-flex; align-items: center; min-block-size: 32px; padding: 4px 14px; border-radius: var(--cs-radius-pill);
    background: var(--cs-soft); color: var(--cs-blue-800); font-size: 15px; font-weight: 700;
  }

  .lt-cm-dialog {
    inline-size: min(440px, calc(100vw - 32px)); padding: 24px; border: var(--cs-size-border) solid var(--cs-line);
    border-radius: var(--cs-radius-card); background: var(--cs-bg); color: var(--cs-text);
  }
  .lt-cm-dialog::backdrop { background: rgb(33 37 41 / .45); }
  .lt-cm-dialog__title { margin: 0 0 8px; font-size: 19px; font-weight: 800; }
  .lt-cm-dialog__body { margin: 0 0 20px; color: var(--cs-text-2); font-size: 16px; }
  .lt-cm-dialog__danger {
    --face: var(--cs-red-btn-face); --edge: var(--cs-red-btn-edge); --on: var(--cs-red-btn-text); --hover: var(--cs-red-btn-hover);
  }

  @media (max-width: 639px) {
    .lt-cm__tool-btns { margin-inline-start: 0; }
  }
}
</style>
