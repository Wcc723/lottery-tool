<script setup lang="ts">
/**
 * 選項（Main 設計稿是一列灰底；手機收在「更多設定」）：活動名稱（投影時顯示）、不重複得獎、每按一次抽、儲存與清除進度。
 * 桌機 <details> 一律打開、摘要列藏起來；手機掛載後才收起來（SSR 與 hydration 都是打開的，不會對不上）。
 * 保存（站長 2026-12-03）：進度一律自動保存在這台裝置（use-session.ts 的 usePersist），沒有勾選框；
 * SaveBar 的「儲存」可以存成好幾份、各自命名，「清除進度」刪掉自動保存並回到一開始的樣子（存好的各份不動）
 */
import { computed, ref, useId } from 'vue'
import { useI18n } from '../../i18n'
import SaveBar from '../../components/SaveBar.vue'
import { useSession } from './use-session'
import { useHomeUi } from './home-ui'
import HomeIcon from './HomeIcon.vue'

const { t } = useI18n()
const session = useSession()
const ui = useHomeUi()
const ids = { title: useId(), titleHint: useId(), batch: useId() }
const phoneOpen = ref(false)
const open = computed(() => !ui.isPhone.value || phoneOpen.value)
const unit = computed(() => session.pool.unit)
const hint = computed(() => t(session.setup.options.noRepeat ? 'draw.options.hintNoRepeat' : 'draw.options.hintRepeat'))

function onToggle(e: Event) {
  if (ui.isPhone.value) phoneOpen.value = (e.target as HTMLDetailsElement).open
}
function onTitle(e: Event) {
  session.setup.title = (e.target as HTMLInputElement).value
}
function onNoRepeat(e: Event) {
  session.setup.options = { ...session.setup.options, noRepeat: (e.target as HTMLInputElement).checked }
}
function onBatch(e: Event) {
  session.setup.options = { ...session.setup.options, batch: (e.target as HTMLSelectElement).value === 'all' ? 'all' : 'one' }
}
</script>

<template>
  <details class="lt-opts" :open="open" @toggle="onToggle">
    <summary class="lt-opts__sum">
      <HomeIcon name="settings" />
      <span class="lt-opts__sum-label">{{ t('draw.options.more') }}</span>
      <span class="lt-opts__sum-hint">{{ hint }}</span>
      <HomeIcon class="lt-opts__chev" name="chevron-down" />
    </summary>
    <div class="lt-opts__body">
      <div class="lt-opts__title">
        <label class="lt-label" :for="ids.title">{{ t('draw.options.title') }}</label>
        <input
          :id="ids.title"
          class="lt-input"
          type="text"
          autocomplete="off"
          :value="session.setup.title"
          :placeholder="t('draw.options.titlePlaceholder')"
          :aria-describedby="ids.titleHint"
          @input="onTitle"
        >
        <span :id="ids.titleHint" class="lt-hint">{{ t('draw.options.titleHint') }}</span>
      </div>
      <label class="lt-check">
        <input type="checkbox" :checked="session.setup.options.noRepeat" @change="onNoRepeat">{{ t('draw.options.noRepeat') }}
      </label>
      <div class="lt-opts__batch">
        <label class="lt-opts__label" :for="ids.batch">{{ t('draw.options.batch') }}</label>
        <select :id="ids.batch" class="lt-select" :value="session.setup.options.batch" @change="onBatch">
          <option value="one">{{ t(`draw.options.batchOne.${unit}`) }}</option>
          <option value="all">{{ t('draw.options.batchAll') }}</option>
        </select>
      </div>
      <SaveBar class="lt-opts__save" :saves="session.saves" :blocked="session.storageBlocked" @clear="session.clearSaved()" />
    </div>
  </details>
</template>

<style>
@layer cs.components {
  .lt-opts { min-width: 0; }
  .lt-opts__sum { display: none; }
  .lt-opts__body {
    display: flex; flex-wrap: wrap; align-items: center; gap: 12px 24px; padding: 14px 18px;
    border-radius: var(--cs-radius-tile); background: var(--cs-section);
  }
  .lt-opts__title { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }
  .lt-opts__title .lt-label { white-space: nowrap; }
  .lt-opts__title .lt-input { inline-size: 200px; }
  .lt-opts__batch { display: flex; align-items: center; gap: 8px; }
  .lt-opts__label { font-size: 15px; font-weight: 700; white-space: nowrap; }
  .lt-opts__batch .lt-select { inline-size: auto; }
  .lt-opts__save { margin-inline-start: auto; }

  @media (max-width: 639px) {
    .lt-opts { border: var(--cs-size-border) solid var(--cs-line); border-radius: var(--cs-radius-tile); background: var(--cs-bg); }
    .lt-opts__sum {
      display: flex; align-items: center; gap: 8px; min-block-size: 52px; padding: 0 14px; color: var(--cs-text); font-size: 16px; font-weight: 700;
      list-style: none; cursor: pointer;
    }
    .lt-opts__sum::-webkit-details-marker { display: none; }
    .lt-opts__sum-hint { margin-inline-start: auto; color: var(--cs-text-2); font-size: 14px; font-weight: 500; }
    .lt-opts[open] .lt-opts__chev { transform: rotate(180deg); }
    .lt-opts__body { flex-direction: column; flex-wrap: nowrap; align-items: stretch; gap: 10px; padding: 4px 14px 16px; background: transparent; }
    .lt-opts__title { flex-direction: column; align-items: stretch; gap: 6px; }
    .lt-opts__title .lt-input { inline-size: 100%; }
    .lt-opts__batch { justify-content: space-between; }
    .lt-opts__batch .lt-select { min-width: 0; }
    .lt-opts__save { margin-inline-start: 0; }
  }
}
</style>
