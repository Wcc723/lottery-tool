<script setup lang="ts">
/**
 * 分組的工具本體（設計稿 TeamsZh、TeamsEn）：1 名單、2 分組方法兩欄（站長 2026-12-03），分組方法下面是條件、開始分組與
 * 儲存、清除進度（SaveBar）；再下面是分組結果；投影用 StageDialog。
 * 狀態與動作在 use-teams.ts，句子在 text.mjs，演算法在 groups.mjs。SSR 畫的是這個語系的範例名單與範例結果（固定種子，沒有條件）。
 * 版面：夠寬時兩欄並排，窄的時候上下排；沒有固定在視窗底部的列（會跟 AdSense 的錨定廣告疊在一起，build-plan 第 12 節）
 */
import { computed, nextTick, ref, useTemplateRef, watch } from 'vue'
import SegControl from '../../components/SegControl.vue'
import CopyButton from '../../components/CopyButton.vue'
import SidesNote from '../../components/SidesNote.vue'
import TextDropZone from '../../components/TextDropZone.vue'
import StageDialog from '../../components/StageDialog.vue'
import SaveBar from '../../components/SaveBar.vue'
import { MASCOT } from '../../components/brand.mjs'
import { prefersReducedMotion } from '../../composables/use-reduced-motion'
import TeamsIcon from './TeamsIcon.vue'
import GroupCards from './GroupCards.vue'
import RuleDialog from './RuleDialog.vue'
import { track } from '../../core/track.mjs'
import { announce } from '../../composables/use-announce'
import { overSample } from '../../lib/over-sample.mjs'
import { useTeams } from './use-teams'
import type { RulePayload } from './use-teams'
import type { Fix } from './groups.mjs'
import type { RuleKind } from './text.mjs'

const tm = useTeams()
const { t, state, persist, saves, hasData, view } = tm

const ruleDialog = useTemplateRef<InstanceType<typeof RuleDialog>>('ruleDialog')
const stage = useTemplateRef<InstanceType<typeof StageDialog>>('stage')
const stepInput = useTemplateRef<HTMLInputElement>('stepInput')
const addBtn = useTemplateRef<HTMLButtonElement>('addBtn')
const resultsEl = useTemplateRef<HTMLElement>('resultsEl')
const presentBtn = useTemplateRef<HTMLButtonElement>('presentBtn')
const exitBtn = useTemplateRef<HTMLButtonElement>('exitBtn')

const stepInvalid = ref(false)
/** 正在打的字。清空、只打了第一個 1 還不算數，這時畫面重畫不能把舊數字塞回去（2026-12-25：刪掉 6 再打 5 變成 65） */
const stepDraft = ref<string | null>(null)
const fresh = ref(false)
const flash = ref<{ i: number; seq: number } | null>(null)

const splitOptions = computed(() => [
  { value: 'count', label: t('split.byCount') },
  { value: 'size', label: t('split.bySize') },
])
const isCount = computed(() => state.split === 'count')
// 「依 [欄] 平均分」：選單放在句子中間，前後的字照訊息檔切開（en 沒有後半）
const balanceParts = computed(() => {
  const [before, after = ''] = t('rules.balanceRow').split('{column}')
  return { before: before.trim(), after: after.trim() }
})
// 粗體標題與說明之間（en 一個空白，zh 沒有）
const sentenceGap = computed(() => t('problems.then', { first: '', second: '' }))
const iconFor = (k: RuleKind) => (k === 'apart' ? 'split' : k === 'together' ? 'link' : 'scale')

/** 名冊還是範例時，貼上、拖進來的整份換掉範例 */
function replaceSample(text: string) {
  tm.setList(text)
  announce(t('tool.sides.live', { n: tm.people.value.length }))
}
const onOver = (e: ClipboardEvent | DragEvent) => overSample(e, !!state.sample, replaceSample)
function onStepInput(e: Event) {
  stepDraft.value = (e.target as HTMLInputElement).value
  stepInvalid.value = !tm.setStep(stepDraft.value)
}
function onStepCommit(e: Event) {
  const el = e.target as HTMLInputElement
  if (el.value !== String(tm.stepValue.value)) el.value = String(tm.stepValue.value)
  resetStep()
}
function resetStep() {
  stepDraft.value = null
  stepInvalid.value = false
}
function onStepBy(d: 1 | -1) {
  tm.stepBy(d)
  resetStep()
}
function onSplit(v: string | number) {
  tm.setSplit(v === 'size' ? 'size' : 'count')
  resetStep()
}
function onClear() {
  tm.clearList()
  void nextTick(() => document.getElementById('lt-teams-list')?.focus())
}
function onFix(fix: Fix) {
  tm.applyFix(fix)
  resetStep()
  void nextTick(() => stepInput.value?.focus())
}
function onDelete(id: string) {
  tm.deleteRule(id)
  void nextTick(() => addBtn.value?.focus())
}
function openAdd(e: Event) {
  ruleDialog.value?.open(null, tm.ruleSelection(null), e.currentTarget as HTMLElement)
}
function openEdit(id: string, e: Event) {
  ruleDialog.value?.open(id, tm.ruleSelection(id), e.currentTarget as HTMLElement)
}
function onCommit(payload: RulePayload, id: string | null) {
  if (id) tm.updateRule(id, payload)
  else tm.addRule(payload)
}
function onColumn(id: string, e: Event) {
  tm.setBalanceColumn(id, (e.target as HTMLSelectElement).value)
}
const sidesNote = useTemplateRef<InstanceType<typeof SidesNote>>('sidesNote')
/** 右邊還有一欄姓名、還沒說要不要算：先回答再分 */
function mustAsk() {
  if (!tm.parsed.value.sides?.ask) return false
  void sidesNote.value?.focus()
  return true
}
function start() {
  if (mustAsk()) return
  const ok = tm.run()
  fresh.value = ok
  // 分好才送（名單空的、條件排不出來時 run 回 false）
  if (ok) track('teams_split')
  void nextTick(() => {
    const el = resultsEl.value
    if (!el) return
    try { el.scrollIntoView({ behavior: prefersReducedMotion() ? 'auto' : 'smooth', block: 'start' }) } catch { /* 舊瀏覽器 */ }
  })
}
function reshuffleAll() {
  if (mustAsk()) return
  fresh.value = tm.run()
}
function onRedo(i: number) {
  tm.redrawGroup(i)
  flash.value = { i, seq: (flash.value?.seq ?? 0) + 1 }
}
// 名單改過、分不出來（或另一個分頁清掉了）：投影裡沒有結果可以放，整片空白又沒有按鈕。關掉，回到寫著原因的那一頁（2026-12-25）
watch(view, (v) => { if (!v) stage.value?.close() })
async function openPresent() {
  if (!view.value) return
  stage.value?.open()
  await nextTick()
  exitBtn.value?.focus()
}
function onPresentClose() {
  presentBtn.value?.focus()
}
</script>

<template>
  <div class="lt-teams">
    <div class="lt-teams__steps" role="group" :aria-label="t('setup.label')">
      <!-- 1 名單 -->
      <div class="lt-teams__col lt-teams__col--list">
        <div class="lt-teams__head">
          <span class="lt-teams__num" aria-hidden="true">1</span>
          <h2 class="lt-teams__h2">{{ t('roster.h2') }}</h2>
          <span v-if="state.sample" class="lt-teams__badge">{{ t('roster.badge') }}</span>
        </div>
        <label class="lt-label" for="lt-teams-list">{{ t('roster.label') }}</label>
        <textarea
          id="lt-teams-list"
          class="lt-textarea lt-teams__list"
          rows="8"
          spellcheck="false"
          autocomplete="off"
          :placeholder="tm.placeholder"
          :value="state.listText"
          @paste="onOver"
          @drop="onOver"
          @input="tm.setList(($event.target as HTMLTextAreaElement).value)"
        />
        <div class="lt-teams__meta">
          <span class="lt-teams__pill"><TeamsIcon name="users" :size="16" />{{ tm.countText.value }}</span>
          <span v-if="tm.columnsText.value" class="lt-teams__found">{{ tm.columnsText.value }}</span>
        </div>
        <SidesNote ref="sidesNote" :sides="tm.parsed.value.sides" :count="tm.parsed.value.count" @choose="tm.setSides" />
        <p v-if="tm.dupesText.value" class="lt-note lt-note--warn lt-teams__dupes" role="note">{{ tm.dupesText.value }}</p>
        <TextDropZone compact @text="tm.importText">
          <button type="button" class="lt-teams__textbtn" @click="onClear">{{ t('roster.clear') }}</button>
        </TextDropZone>
      </div>

      <!-- 2 分組方法：分幾組或每組幾人，下面是條件 -->
      <div class="lt-teams__col lt-teams__col--method">
        <div class="lt-teams__head">
          <span class="lt-teams__num" aria-hidden="true">2</span>
          <h2 class="lt-teams__h2">{{ t('split.h2') }}</h2>
        </div>
        <SegControl :model-value="state.split" :options="splitOptions" :legend="t('split.legend')" hide-legend @update:model-value="onSplit" />
        <div class="lt-teams__steprow">
          <label class="lt-teams__steplabel" for="lt-teams-n">{{ isCount ? t('split.countLabel') : t('split.sizeLabel') }}</label>
          <div class="lt-teams__stepper">
            <button type="button" class="lt-teams__iconbtn" aria-controls="lt-teams-n" :aria-label="isCount ? t('split.countMinus') : t('split.sizeMinus')" @click="onStepBy(-1)">
              <TeamsIcon name="minus" :size="16" />
            </button>
            <input
              id="lt-teams-n"
              ref="stepInput"
              class="lt-input lt-teams__num-input"
              type="number"
              inputmode="numeric"
              min="2"
              step="1"
              :max="tm.stepMax.value"
              :value="stepDraft ?? tm.stepValue.value"
              :aria-invalid="stepInvalid || tm.summaryBad.value ? 'true' : 'false'"
              aria-describedby="lt-teams-summary"
              @input="onStepInput"
              @change="onStepCommit"
              @blur="onStepCommit"
            >
            <button type="button" class="lt-teams__iconbtn" aria-controls="lt-teams-n" :aria-label="isCount ? t('split.countPlus') : t('split.sizePlus')" @click="onStepBy(1)">
              <TeamsIcon name="plus" :size="16" />
            </button>
          </div>
        </div>
        <p id="lt-teams-summary" :class="['lt-teams__summary', tm.summaryBad.value && 'is-error']">{{ tm.summary.value }}</p>

        <!-- 條件（選填，預設是空的） -->
        <div class="lt-teams__head lt-teams__head--rules">
          <h3 class="lt-teams__h3">{{ t('rules.h2') }}</h3>
          <span class="lt-teams__optional">{{ t('rules.optional') }}</span>
          <button ref="addBtn" type="button" class="b3d-lite lt-btn-sm lt-teams__add" @click="openAdd">
            <TeamsIcon name="plus" :size="16" />{{ t('rules.add') }}
          </button>
        </div>
        <ul v-if="tm.ruleRows.value.length" class="lt-teams__rules">
          <li v-for="row in tm.ruleRows.value" :key="row.id" :class="['lt-teams-rule', row.problem && 'is-error']" :data-kind="row.kind">
            <TeamsIcon :name="iconFor(row.kind)" class="lt-teams-rule__icon" />
            <template v-if="row.kind === 'balance'">
              <label class="lt-teams-rule__kind" :for="`lt-teams-col-${row.id}`">{{ balanceParts.before }}</label>
              <select :id="`lt-teams-col-${row.id}`" class="lt-select lt-teams-rule__select" :aria-label="t('rules.columnSelect')" @change="onColumn(row.id, $event)">
                <option v-if="!row.column" value="" selected>{{ t('rules.pickColumn') }}</option>
                <option v-for="c in tm.columns.value" :key="c" :value="c" :selected="c === row.column">{{ c }}</option>
              </select>
              <span v-if="balanceParts.after" class="lt-teams-rule__kind">{{ balanceParts.after }}</span>
              <span v-if="row.problem" class="lt-teams-rule__off">{{ t('rules.off') }}</span>
              <span v-else class="lt-teams-rule__desc">{{ row.desc }}</span>
            </template>
            <template v-else>
              <span class="lt-teams-rule__kind">{{ row.kindLabel }}</span>
              <span v-if="row.problem" class="lt-teams-rule__off">{{ t('rules.off') }}</span>
              <button type="button" class="lt-teams-rule__names" :aria-label="row.editLabel" @click="openEdit(row.id, $event)">
                <span v-for="(c, i) in row.chips" :key="`c${i}`" class="lt-teams-chip">{{ c }}</span>
                <span v-for="(m, i) in row.missing" :key="`m${i}`" class="lt-teams-chip is-missing">{{ m }}</span>
              </button>
            </template>
            <button type="button" class="lt-teams-rule__del" :aria-label="row.deleteLabel" @click="onDelete(row.id)">
              <TeamsIcon name="trash" />
            </button>
            <p v-if="row.missingNote" class="lt-teams-rule__warn">{{ row.missingNote }}</p>
            <div v-if="row.problem" class="lt-teams-alert">
              <TeamsIcon name="warning" class="lt-teams-alert__icon" />
              <div class="lt-teams-alert__body">
                <p><strong>{{ row.problem.title }}</strong>{{ row.problem.text ? sentenceGap : '' }}{{ row.problem.text }}</p>
                <button v-if="row.fix && row.problem.fixLabel" type="button" class="b3d-lite lt-btn-sm lt-teams-alert__fix" @click="onFix(row.fix)">
                  {{ row.problem.fixLabel }}
                </button>
              </div>
            </div>
          </li>
        </ul>
        <p v-else class="lt-teams__rules-empty">{{ t('rules.empty') }}</p>

        <div class="lt-teams__bottom">
          <button type="button" class="b3d lt-teams__start" @click="start">{{ t('split.start') }}</button>
          <SaveBar class="lt-teams__save" :saves="saves" :blocked="persist.blocked.value" :has-data="hasData" @clear="persist.clear()" />
        </div>
      </div>
    </div>

    <!-- 分組結果 -->
    <section ref="resultsEl" class="lt-teams-results" aria-labelledby="lt-teams-result-h">
      <div class="lt-teams-results__head">
        <h2 id="lt-teams-result-h" class="lt-teams__h2">{{ t('groups.h2') }}</h2>
        <span v-if="view?.sample" class="lt-teams__badge">{{ t('roster.badge') }}</span>
        <span v-if="view" class="lt-teams-results__meta">{{ view.meta }}</span>
        <div v-if="view" class="lt-teams-results__actions">
          <CopyButton :text="tm.copyText" :label="t('groups.copy')" small />
          <button type="button" class="b3d-lite lt-btn-sm" @click="tm.exportCsv">
            <TeamsIcon name="download" :size="16" />{{ t('tool.common.csv') }}
          </button>
          <button type="button" class="b3d-lite lt-btn-sm" @click="reshuffleAll">
            <TeamsIcon name="shuffle" :size="16" />{{ t('groups.reshuffle') }}
          </button>
          <button ref="presentBtn" type="button" class="b3d lt-btn-sm lt-teams-results__present" @click="openPresent">
            <TeamsIcon name="projector" :size="16" />{{ t('groups.present') }}
          </button>
        </div>
      </div>
      <template v-if="view">
        <p class="lt-teams-results__applied">{{ view.applied }}</p>
        <p v-if="view.off" class="lt-teams-results__off">{{ view.off }}</p>
        <p v-if="state.stale" class="lt-note lt-teams-results__stale" role="note">
          <TeamsIcon name="info" :size="16" />{{ t('groups.stale') }}
        </p>
        <p v-if="tm.notice.value" class="lt-note lt-note--warn">{{ tm.notice.value }}</p>
        <GroupCards :key="tm.resultSeq.value" :cards="view.cards" :redo-title="t('groups.redoTitle')" :fresh="fresh" :flash="flash" @redo="onRedo" />
      </template>
      <div v-else-if="tm.errorText.value" class="lt-teams-results__error" role="alert">
        <TeamsIcon name="warning" />
        <span>{{ tm.errorText.value }}</span>
      </div>
      <div v-else class="lt-teams-results__empty">
        <img :src="MASCOT.think.src" alt="" width="88" height="88" loading="lazy">
        <p class="lt-teams-results__empty-title">{{ t('groups.emptyTitle') }}</p>
        <p>{{ t('groups.emptyText') }}</p>
      </div>
    </section>

    <RuleDialog
      ref="ruleDialog"
      :people="tm.people.value"
      :labels="tm.labels.value"
      :columns="tm.columns.value"
      :balance-taken="tm.hasBalance.value"
      @commit="onCommit"
    />

    <StageDialog ref="stage" :label="t('present.label')" @close="onPresentClose">
      <template #default="{ close, toggleFullscreen, fullscreen, canFullscreen }">
        <div v-if="view" class="lt-teams-present">
          <div class="lt-teams-present__bar">
            <h2 class="lt-teams-present__title">{{ t('groups.h2') }}</h2>
            <span class="lt-teams-present__meta">{{ view.meta }}</span>
            <div class="lt-teams-present__actions">
              <span class="lt-teams-present__hint">{{ t('present.hint') }}</span>
              <button type="button" class="b3d-lite lt-btn-sm" @click="reshuffleAll">
                <TeamsIcon name="shuffle" :size="16" />{{ t('groups.reshuffle') }}
              </button>
              <button v-if="canFullscreen" type="button" class="b3d-lite lt-btn-sm" @click="toggleFullscreen()">
                <TeamsIcon name="fullscreen" :size="16" />{{ fullscreen ? t('present.exitFullscreen') : t('present.fullscreen') }}
              </button>
              <button ref="exitBtn" type="button" class="b3d-lite lt-btn-sm" @click="close()">
                <TeamsIcon name="close" :size="16" />{{ t('present.exit') }}
              </button>
            </div>
          </div>
          <GroupCards :key="tm.resultSeq.value" variant="present" :cards="view.cards" :redo-title="t('groups.redoTitle')" :fresh="fresh" :flash="flash" @redo="onRedo" />
          <div class="cs-vh" data-lt-live="polite" aria-live="polite" aria-atomic="true" />
        </div>
      </template>
    </StageDialog>
  </div>
</template>

<style>
@layer cs.components {
  .lt-teams { display: flex; flex-direction: column; gap: 28px; min-width: 0; }
  .lt-teams__steps { display: flex; flex-wrap: wrap; gap: 28px; min-width: 0; }
  .lt-teams__col { display: flex; flex-direction: column; gap: 12px; min-width: 0; }
  .lt-teams__col--list { flex: 1 1 280px; }
  .lt-teams__col--method { flex: 1.4 1 380px; gap: 14px; }
  .lt-teams__head { display: flex; flex-wrap: wrap; align-items: baseline; gap: 10px; }
  .lt-teams__head--rules { align-items: center; margin-block-start: 6px; padding-block-start: 16px; border-block-start: var(--cs-size-border) dashed var(--cs-line-2); }
  .lt-teams__num { color: var(--cs-link); font-family: var(--cs-font-latn); font-size: 15px; font-weight: 800; }
  .lt-teams__h2 { font-size: 20px; font-weight: 800; }
  .lt-teams__h3 { font-size: 17px; font-weight: 800; }
  .lt-teams__badge {
    align-self: center; padding: 2px 10px; border-radius: var(--cs-radius-pill); background: var(--cs-yellow-100); color: var(--cs-yellow-800);
    font-size: 13px; font-weight: 700;
  }
  .lt-teams__optional { color: var(--cs-text-2); font-size: 14px; }
  .lt-teams__add { margin-inline-start: auto; }

  /* 1 名單 */
  .lt-teams__list { font-family: var(--cs-font-code); font-size: 15px; }
  /* 觸控裝置至少 16px：iPhone 的 Safari 點進比較小的輸入框會自動放大整個畫面 */
  @media (pointer: coarse) { .lt-teams__list { font-size: 16px; } }
  .lt-teams__meta { display: flex; flex-wrap: wrap; align-items: center; gap: 8px 10px; }
  .lt-teams__pill {
    display: inline-flex; align-items: center; gap: 6px; min-block-size: 32px; padding: 0 12px;
    border-radius: var(--cs-radius-pill); background: var(--cs-soft); color: var(--cs-blue-900); font-size: 14px; font-weight: 700;
  }
  .lt-teams__found { color: var(--cs-text-2); font-size: 14px; }
  .lt-teams__dupes { font-size: 14px; }
  .lt-teams__textbtn {
    min-block-size: var(--cs-size-tap); padding: 0 10px; border: 0; border-radius: var(--cs-radius-input); background: transparent;
    color: var(--cs-text-2); font-size: 15px; font-weight: 700; cursor: pointer; text-decoration: underline; text-underline-offset: 3px;
  }
  .lt-teams__textbtn:hover { color: var(--cs-link); }

  /* 2 分組方法 */
  .lt-teams__steprow { display: flex; flex-wrap: wrap; align-items: center; gap: 14px; }
  .lt-teams__steplabel { min-inline-size: 64px; font-size: 15px; font-weight: 700; }
  .lt-teams__stepper { display: flex; align-items: center; gap: 6px; }
  .lt-teams__iconbtn {
    display: flex; align-items: center; justify-content: center; inline-size: var(--cs-size-tap); block-size: var(--cs-size-tap); padding: 0;
    border: var(--cs-size-border) solid var(--cs-line); border-radius: var(--cs-radius-input); background: var(--cs-bg); color: var(--cs-text-2); cursor: pointer;
  }
  .lt-teams__iconbtn:hover { background: var(--cs-section); color: var(--cs-link); }
  .lt-teams__num-input {
    inline-size: 76px; block-size: 48px; padding: 0 4px; text-align: center; font-family: var(--cs-font-code); font-size: 22px; font-weight: 700;
    -moz-appearance: textfield; appearance: textfield;
  }
  .lt-teams__num-input::-webkit-inner-spin-button, .lt-teams__num-input::-webkit-outer-spin-button { -webkit-appearance: none; margin: 0; }
  .lt-teams__num-input[aria-invalid='true'] { border-color: var(--cs-red-500); }
  .lt-teams__summary { color: var(--cs-text-2); font-size: 15px; line-height: var(--cs-lang-lh-body); }
  .lt-teams__summary.is-error { color: var(--cs-red-700); font-weight: 700; }
  .lt-teams__bottom { display: flex; flex-wrap: wrap; align-items: center; gap: 12px 20px; margin-block-start: auto; padding-block-start: 6px; }
  .lt-teams__start { min-block-size: 56px; margin-block-end: var(--cs-shadow-depth); padding-inline: 40px; font-size: 19px; font-weight: 800; }
  .lt-teams__save { flex: 1 1 220px; }

  /* 條件（分組方法下面） */
  .lt-teams__rules { display: flex; flex-direction: column; gap: 8px; margin: 0; padding: 0; list-style: none; }
  .lt-teams__rules-empty {
    padding: 12px 14px; border: var(--cs-size-border) dashed var(--cs-line-2); border-radius: var(--cs-radius-tile);
    color: var(--cs-text-2); font-size: 14px; line-height: var(--cs-lang-lh-body);
  }
  .lt-teams-rule {
    display: flex; flex-wrap: wrap; align-items: center; gap: 8px 10px; min-block-size: 52px; padding: 4px 4px 4px 14px;
    border: var(--cs-size-border) solid var(--cs-line); border-radius: var(--cs-radius-tile); background: var(--cs-bg);
  }
  .lt-teams-rule__icon { flex: none; color: var(--cs-text-2); }
  .lt-teams-rule__kind { font-size: 15px; font-weight: 800; }
  .lt-teams-rule__desc { flex: 1; min-width: 0; color: var(--cs-text-2); font-size: 14px; }
  .lt-teams-rule__select { inline-size: auto; max-inline-size: 100%; font-weight: 700; }
  .lt-teams-rule__names {
    display: flex; flex: 1; flex-wrap: wrap; align-items: center; gap: 6px; min-width: 0; min-block-size: var(--cs-size-tap); margin: 0; padding: 4px 0;
    border: 0; border-radius: var(--cs-radius-input); background: transparent; color: var(--cs-text); text-align: start; cursor: pointer;
  }
  .lt-teams-rule__names:hover .lt-teams-chip { border-color: var(--cs-line-2); background: var(--cs-bg); }
  .lt-teams-chip {
    display: inline-block; max-inline-size: 100%; min-block-size: 30px; padding: 0 10px; overflow: hidden;
    border: var(--cs-size-border) solid var(--cs-line); border-radius: var(--cs-radius-pill); background: var(--cs-section);
    font-size: 14px; line-height: 26px; font-weight: 700; white-space: nowrap; text-overflow: ellipsis;
  }
  .lt-teams-chip.is-missing { border-style: dashed; border-color: var(--cs-line-2); background: var(--cs-bg); color: var(--cs-mute); text-decoration: line-through; }
  .lt-teams-rule__del {
    display: flex; flex: none; align-items: center; justify-content: center; inline-size: var(--cs-size-tap); block-size: var(--cs-size-tap);
    margin-inline-start: auto; padding: 0; border: 0; border-radius: var(--cs-radius-input); background: transparent; color: var(--cs-mute); cursor: pointer;
  }
  .lt-teams-rule__del:hover { background: var(--cs-section); color: var(--cs-red-600); }
  .lt-teams-rule__off {
    padding: 2px 8px; border-radius: var(--cs-radius-pill); background: var(--cs-red-100); color: var(--cs-red-700);
    font-size: 13px; font-weight: 700; white-space: nowrap;
  }
  .lt-teams-rule__warn {
    flex-basis: 100%; margin: 0 10px 6px 0; padding: 6px 10px; border-radius: var(--cs-radius-sm);
    background: var(--cs-yellow-100); color: var(--cs-yellow-800); font-size: 14px; line-height: var(--cs-lang-lh-body);
  }
  /* 做不到的條件：紅框、未套用、說明與一鍵改好。名字那一列換到第二行（同一個按鈕，焦點不會掉） */
  .lt-teams-rule.is-error { padding: 10px 4px 12px 14px; border-color: var(--cs-red-500); }
  .lt-teams-rule.is-error .lt-teams-rule__names { order: 1; flex-basis: 100%; padding-inline-end: 10px; }
  .lt-teams-alert {
    display: flex; order: 2; flex-basis: 100%; align-items: flex-start; gap: 10px; margin-inline-end: 10px; padding: 10px 14px;
    border-radius: var(--cs-radius-input); background: var(--cs-red-100); color: var(--cs-red-700); font-size: 14px; line-height: var(--cs-lang-lh-body);
  }
  .lt-teams-alert__icon { flex: none; margin-block-start: 3px; }
  .lt-teams-alert__body { display: flex; flex-direction: column; align-items: flex-start; gap: 8px; min-width: 0; }
  .lt-teams-alert__fix { text-align: start; }

  /* 分組結果 */
  .lt-teams-results { display: flex; flex-direction: column; gap: 14px; padding-block-start: 24px; border-block-start: var(--cs-size-border) solid var(--cs-line); scroll-margin-block-start: 80px; }
  .lt-teams-results__head { display: flex; flex-wrap: wrap; align-items: center; gap: 12px; }
  .lt-teams-results__meta { color: var(--cs-text-2); font-size: 14px; }
  .lt-teams-results__actions { display: flex; flex-wrap: wrap; gap: 8px; margin-inline-start: auto; padding-block-end: var(--cs-shadow-depth); }
  .lt-teams-results__applied { color: var(--cs-text-2); font-size: 14px; line-height: var(--cs-lang-lh-body); }
  .lt-teams-results__off { margin-block-start: -8px; color: var(--cs-red-700); font-size: 14px; line-height: var(--cs-lang-lh-body); }
  .lt-teams-results__stale { display: flex; align-items: center; gap: 8px; font-size: 14px; }
  .lt-teams-results__error {
    display: flex; align-items: flex-start; gap: 10px; padding: 14px 18px; border-radius: var(--cs-radius-callout);
    background: var(--cs-red-100); color: var(--cs-red-700); font-size: 15px; font-weight: 700;
  }
  .lt-teams-results__empty { display: flex; flex-direction: column; align-items: center; gap: 6px; padding: 16px; color: var(--cs-text-2); text-align: center; }
  .lt-teams-results__empty img { inline-size: 88px; block-size: 88px; }
  .lt-teams-results__empty-title { color: var(--cs-text); font-size: 17px; font-weight: 800; }

  /* 投影 */
  .lt-teams-present {
    display: flex; flex-direction: column; gap: clamp(14px, 2vw, 28px); min-block-size: 100%; background: var(--cs-section);
    padding: max(20px, env(safe-area-inset-top, 0px)) max(20px, env(safe-area-inset-right, 0px)) max(20px, env(safe-area-inset-bottom, 0px)) max(20px, env(safe-area-inset-left, 0px));
  }
  .lt-teams-present__bar { display: flex; flex-wrap: wrap; align-items: center; gap: 8px 16px; }
  .lt-teams-present__title { font-size: clamp(24px, 3vw, 44px); line-height: 1.2; font-weight: 900; }
  .lt-teams-present__meta { color: var(--cs-text-2); font-size: clamp(15px, 1.4vw, 22px); }
  .lt-teams-present__actions { display: flex; flex-wrap: wrap; align-items: center; gap: 8px 12px; margin-inline-start: auto; padding-block-end: var(--cs-shadow-depth); }
  .lt-teams-present__hint { color: var(--cs-text-2); font-size: 14px; }

  @media (max-width: 639px) {
    .lt-teams, .lt-teams__steps { gap: 24px; }
    .lt-teams__start { inline-size: 100%; }
    .lt-teams-results__actions { display: grid; grid-template-columns: 1fr 1fr; inline-size: 100%; margin-inline-start: 0; }
    .lt-teams-alert { margin-inline-end: 6px; }
    .lt-teams-rule.is-error .lt-teams-rule__names { padding-inline-end: 0; }
    .lt-teams-present__actions { margin-inline-start: 0; }
    .lt-teams-present__hint { display: none; }
  }
  /* 手機沒有實體鍵盤：Esc 的提示只在滑鼠裝置出現 */
  @media (hover: none) and (pointer: coarse) { .lt-teams-present__hint { display: none; } }
}
</style>
