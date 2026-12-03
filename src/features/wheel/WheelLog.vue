<script setup lang="ts">
/**
 * 轉出紀錄（桌機在轉盤下面，手機在項目下面）：最新的在上面，最多列 500 筆，匯出 CSV 有全部（lottery-tool-wheel-<時間>.csv，
 * 加 BOM，公式開頭的格子由 lib/csv.mjs 擋）。紀錄跟著轉盤自動保存（use-wheel.ts）。
 * 清除紀錄要確認，由 WheelTool 的對話框做（emit clear）
 */
import { computed, useId } from 'vue'
import { useI18n } from '../../i18n'
import { useWheel } from './use-wheel'
import { fmtTime } from '../../lib/format.mjs'
import { tone } from '../../lib/palette.mjs'
import type { LogEntry } from './wheel.mjs'
import WheelIcon from './WheelIcon.vue'

const LOG_SHOW = 500
const emit = defineEmits<{ clear: [] }>()
const { t } = useI18n()
const w = useWheel()
const uid = useId()
const h = `${uid}-h`

const rows = computed(() => {
  const log = w.state.log
  const out: { e: LogEntry; latest: boolean }[] = []
  for (let i = log.length - 1; i >= 0 && out.length < LOG_SHOW; i--) out.push({ e: log[i], latest: i === log.length - 1 })
  return out
})
const hasSample = computed(() => w.state.log.some((e) => e.sample))
</script>

<template>
  <section class="lt-wheel-log" :aria-labelledby="h">
    <div class="lt-wheel-head">
      <h2 :id="h" class="lt-wheel-head__title">{{ t('log.h2') }}</h2>
      <button
        type="button"
        class="b3d-lite lt-btn-sm lt-wheel-head__push"
        :aria-disabled="w.state.log.length ? 'false' : 'true'"
        data-wheel-export
        @click="w.exportCsv()"
      >
        <WheelIcon name="download" :size="16" />{{ t('log.export') }}
      </button>
    </div>
    <p class="lt-wheel-log__sum">
      <span class="lt-wheel-head__count" data-wheel-log-summary>{{ w.logSummary.value }}</span>
      <span v-if="hasSample" class="lt-wheel-badge">{{ t('log.sampleBadge') }}</span>
    </p>
    <div v-if="w.state.log.length" class="lt-wheel-log__wrap">
      <table class="lt-wheel-log__table" :aria-labelledby="h">
        <thead>
          <tr>
            <th scope="col">{{ t('log.columns.time') }}</th>
            <th scope="col">{{ t('log.columns.result') }}</th>
            <th scope="col" class="lt-wheel-log__right">{{ t('log.columns.left') }}</th>
          </tr>
        </thead>
        <tbody data-wheel-log-body>
          <tr v-for="r in rows" :key="r.e.id" :class="r.latest && 'is-latest'">
            <td class="lt-wheel-log__time">{{ fmtTime(r.e.at) }}</td>
            <td class="lt-wheel-log__name"><span class="lt-wheel-log__dot" :style="{ '--lt-dot': tone(r.e.color).base }" aria-hidden="true" />{{ r.e.name }}</td>
            <td :class="['lt-wheel-log__right', 'lt-wheel-log__left', r.e.left == null && 'is-unlimited']">{{ w.leftText(r.e.left) }}</td>
          </tr>
        </tbody>
      </table>
    </div>
    <p v-else class="lt-wheel-log__empty" data-wheel-log-empty>{{ t('log.empty') }}</p>
    <p v-if="w.state.log.length > LOG_SHOW" class="lt-wheel-log__more">{{ t('log.more', { shown: LOG_SHOW, n: w.state.log.length }) }}</p>

    <button v-if="w.state.log.length" type="button" class="lt-wheel-linkbtn lt-wheel-log__clear" data-wheel-clear-log @click="emit('clear')">{{ t('log.clear') }}</button>
  </section>
</template>

<style>
@layer cs.components {
  .lt-wheel-log { display: flex; flex-direction: column; gap: 8px; min-inline-size: 0; }
  .lt-wheel-log__sum { display: flex; flex-wrap: wrap; align-items: center; gap: 4px 8px; }
  .lt-wheel-log__wrap { max-block-size: 320px; overflow-y: auto; overscroll-behavior: contain; border: var(--cs-size-border) solid var(--cs-line); border-radius: var(--cs-radius-tile); }
  .lt-wheel-log__table { inline-size: 100%; border-collapse: collapse; font-size: 15px; }
  .lt-wheel-log__table th { position: sticky; inset-block-start: 0; padding: 8px 10px; background: var(--cs-section); color: var(--cs-text-2); font-size: 13px; font-weight: 700; text-align: start; }
  .lt-wheel-log__table td { padding: 8px 10px; border-block-start: 1px solid var(--cs-line); }
  .lt-wheel-log__table tr.is-latest td { background: var(--cs-soft); }
  .lt-wheel-log__right { text-align: end !important; }
  .lt-wheel-log__time { color: var(--cs-text-2); font-family: var(--cs-font-mono); font-size: 14px; white-space: nowrap; }
  .lt-wheel-log__name { font-weight: 700; overflow-wrap: anywhere; }
  .lt-wheel-log__dot { display: inline-block; inline-size: 10px; block-size: 10px; margin-inline-end: 6px; border-radius: var(--cs-radius-pill); background: var(--lt-dot, var(--cs-gray-500)); }
  .lt-wheel-log__left { font-size: 14px; white-space: nowrap; }
  .lt-wheel-log__left.is-unlimited { color: var(--cs-text-2); }
  .lt-wheel-log__empty, .lt-wheel-log__more { color: var(--cs-text-2); font-size: 14px; line-height: 1.7; }
  .lt-wheel-log__empty { padding: 14px 16px; border: var(--cs-size-border) dashed var(--cs-line-2); border-radius: var(--cs-radius-tile); }
  .lt-wheel-log__clear { align-self: flex-start; }
}
</style>
