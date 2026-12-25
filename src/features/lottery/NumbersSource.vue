<script setup lang="ts">
/**
 * 「號碼 1 到 N」（Main、Mobile 設計稿）：從、到、跳過的號碼，下面即時顯示共幾個號碼、會跳過哪些、錯誤。
 * 值直接寫進 session.setup.range（字串照收，session 的 poolInfo 與這裡的 rangeInfo 都會轉成整數）
 */
import { computed, useId, useTemplateRef } from 'vue'
import { useI18n } from '../../i18n'
import { useSession } from './use-session'
import { SKIP_LIMIT, preview, rangeInfo } from './setup.mjs'

const { t } = useI18n()
const session = useSession()
const fromInput = useTemplateRef<HTMLInputElement>('fromInput')
const toInput = useTemplateRef<HTMLInputElement>('toInput')
const ids = { from: useId(), to: useId(), err: useId(), skip: useId(), skipHint: useId(), unread: useId() }

const info = computed(() => rangeInfo(session.setup.range))
const errorText = computed(() => (info.value.error ? t(`numbers.errors.${info.value.error}`, { max: info.value.max }) : ''))
const fromBad = computed(() => Number.isNaN(info.value.from))
const toBad = computed(() => Number.isNaN(info.value.to) || info.value.error === 'order')
const skipParts = computed(() => {
  const i = info.value
  if (!i.skipped.length && !i.outside) return i.unread.length ? [] : [t('numbers.skipHint')]
  const out: string[] = []
  if (i.skipped.length) {
    const p = preview(i.skipped, SKIP_LIMIT)
    const list = p.shown.join(t('numbers.listSeparator'))
    out.push(t('numbers.skipped', { n: i.skipped.length, list: p.more ? t('numbers.listMore', { list }) : list }))
  }
  if (i.outside) out.push(t('numbers.outside', { n: i.outside }))
  return out
})
/** 看不懂的字一定要講：不講的話，以為跳過了的號碼照樣抽得到 */
const unreadText = computed(() => {
  const p = preview(info.value.unread.map((x) => (x.length > 12 ? `${x.slice(0, 12)}…` : x)), 5)
  const list = p.shown.join(t('numbers.listSeparator'))
  return p.shown.length ? t('numbers.unread', { list: p.more ? t('numbers.listMore', { list }) : list }) : ''
})

const set = (k: 'from' | 'to' | 'excludeText') => (e: Event) => {
  session.setup.range = { ...session.setup.range, [k]: (e.target as HTMLInputElement).value }
}

/** 開始抽獎時號碼不對：焦點放到有問題的欄位 */
function focus() {
  if (fromBad.value) fromInput.value?.focus()
  else toInput.value?.focus()
}
defineExpose({ focus })
</script>

<template>
  <div class="lt-nums">
    <p class="lt-nums__lead">{{ t('numbers.lead') }}</p>
    <div class="lt-nums__range">
      <div class="lt-field">
        <label class="lt-label" :for="ids.from">{{ t('numbers.from') }}</label>
        <input
          :id="ids.from"
          ref="fromInput"
          class="lt-input lt-nums__input"
          type="number"
          inputmode="numeric"
          step="1"
          autocomplete="off"
          :value="session.setup.range.from"
          :aria-invalid="fromBad ? 'true' : 'false'"
          :aria-describedby="errorText ? ids.err : undefined"
          @input="set('from')($event)"
        >
      </div>
      <div class="lt-field">
        <label class="lt-label" :for="ids.to">{{ t('numbers.to') }}</label>
        <input
          :id="ids.to"
          ref="toInput"
          class="lt-input lt-nums__input"
          type="number"
          inputmode="numeric"
          step="1"
          autocomplete="off"
          :value="session.setup.range.to"
          :aria-invalid="toBad ? 'true' : 'false'"
          :aria-describedby="errorText ? ids.err : undefined"
          @input="set('to')($event)"
        >
      </div>
      <span class="lt-pill lt-nums__count" role="status">{{ t('numbers.count', { n: info.valid ? info.count : 0 }) }}</span>
    </div>
    <p v-if="errorText" :id="ids.err" class="lt-note lt-nums__error">{{ errorText }}</p>
    <div class="lt-field">
      <label class="lt-label" :for="ids.skip">{{ t('numbers.skip') }}</label>
      <input
        :id="ids.skip"
        class="lt-input"
        type="text"
        autocomplete="off"
        :placeholder="t('numbers.skipPlaceholder')"
        :value="session.setup.range.excludeText"
        :aria-describedby="unreadText ? `${ids.skipHint} ${ids.unread}` : ids.skipHint"
        @input="set('excludeText')($event)"
      >
      <span :id="ids.skipHint" class="lt-hint lt-nums__hint">
        <span v-for="(s, i) in skipParts" :key="i">{{ s }}</span>
      </span>
      <p v-if="unreadText" :id="ids.unread" class="lt-note lt-note--warn">{{ unreadText }}</p>
    </div>
  </div>
</template>

<style>
@layer cs.components {
  .lt-nums { display: flex; flex-direction: column; gap: 14px; min-width: 0; }
  .lt-nums__lead { color: var(--cs-text-2); font-size: 15px; line-height: 1.7; }
  .lt-nums__range { display: flex; flex-wrap: wrap; align-items: flex-end; gap: 14px; }
  .lt-nums__input { inline-size: 140px; font-family: var(--cs-font-mono); font-size: 18px; font-weight: 700; }
  .lt-nums__count { margin-block-end: 6px; }
  .lt-nums__error { background: var(--cs-red-50); border: 1px solid var(--cs-red-200); color: var(--cs-red-800); }
  .lt-nums__hint { display: flex; flex-wrap: wrap; column-gap: .35em; }
  @media (max-width: 639px) {
    .lt-nums__range { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 12px; }
    .lt-nums__input { inline-size: 100%; }
    .lt-nums__count { grid-column: 1 / -1; justify-self: start; margin-block-end: 0; }
  }
}
</style>
