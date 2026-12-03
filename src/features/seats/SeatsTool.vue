<script setup lang="ts">
/**
 * 換座位（/lottery-tool/seats/、/lottery-tool/en/seats/）的工具本體，放在 SeatsPage 的 ToolCard 裡。設計稿 Seats.dc.html，行為照原型 views/seats.js。
 *
 *   - 工具列：全班名單（人數、編輯名單）、排數與每排幾位（en：Rows、Columns，順序看 text.mjs 的 conventions）、講台在上或下、隨機換座位
 *   - 教室：範例標示、空狀態、座位格（SeatGrid）、選取列（固定、指定誰坐這裡、取消）、還沒有座位的人、圖例
 *   - 側欄：固定座位清單、列印（班級名稱、縮圖、列印、複製成文字、匯出 CSV）、儲存與清除進度（SaveBar；進度一律自動保存）
 *   - 狀態與動作在 use-seats.ts；純邏輯在 seats.mjs、text.mjs；字在 messages/seats（meta、h1、lead、nav、sections 以外都歸這裡）
 *
 * 手機：沒有固定在視窗底部的列（會跟 AdSense 的底部錨定廣告疊在一起，build-plan 第 12 節），隨機換座位鈕跟著工具列走，
 * 座位格在自己的框裡左右滑。
 *
 * 列印（build-plan 第 8 節）：按「列印座位表」呼叫 window.print()，也可以直接用瀏覽器的列印。@media print 時整頁只留 SeatsSheet 的 print 版：
 * 不是座位表、也不是它外層的元素一律 display: none（用 :has()，Chrome 105、Safari 15.4、Firefox 121 起），外層的邊框、留白、陰影拿掉。
 * 所以頁首、說明、頁尾，連同 Auto ads 插進頁面的廣告都不會印出來。不支援 :has() 的舊瀏覽器退回：工具本體標 .lt-no-print 不印，
 * 座位表印在頁面中間。紙張大小與方向交給瀏覽器的列印設定。廣告在列印時不印這件事要不要記進 docs/architecture/ads.md 由整合的人決定。
 */
import { computed, nextTick, onBeforeUnmount, useId, useTemplateRef } from 'vue'
import { useI18n } from '../../i18n'
import SegControl from '../../components/SegControl.vue'
import CopyButton from '../../components/CopyButton.vue'
import SaveBar from '../../components/SaveBar.vue'
import { MASCOT } from '../../components/brand.mjs'
import { MAX_COLS, MAX_ROWS } from './seats.mjs'
import { useSeats, type FocusTarget } from './use-seats'
import DimStepper from './DimStepper.vue'
import SeatGrid from './SeatGrid.vue'
import SeatsSheet from './SeatsSheet.vue'
import SeatsIcon from './SeatsIcon.vue'
import RosterDialog from './RosterDialog.vue'
import ChooserDialog from './ChooserDialog.vue'

const { t } = useI18n()
const root = useTemplateRef<HTMLElement>('root')
const roster = useTemplateRef<InstanceType<typeof RosterDialog>>('roster')
const chooser = useTemplateRef<InstanceType<typeof ChooserDialog>>('chooser')

function focus(target: FocusTarget) {
  void nextTick(() => {
    const r = root.value
    if (!r) return
    let el: HTMLElement | null = null
    if (typeof target === 'object' && 'seat' in target) {
      store.focusIdx.value = target.seat
      el = r.querySelector<HTMLElement>(`[data-seat="${target.seat}"]`)
    } else if (typeof target === 'object') {
      el = r.querySelectorAll<HTMLElement>('[data-unpin]')[target.unpin] ?? null
    } else if (target === 'add') {
      el = r.querySelector<HTMLElement>('[data-seats-add]') ?? r.querySelector<HTMLElement>('[data-seats-edit]')
    } else if (target === 'edit') {
      el = r.querySelector<HTMLElement>('[data-seats-edit]')
    } else {
      el = r.querySelector<HTMLElement>('[data-seats-pinned]')
    }
    el?.focus()
  })
}

const store = useSeats(focus)
const { state, counts, pins, sel, example, flash, className, names, title, today, persist, saves, hasData, conv } = store

const listId = useId()
const hintId = useId()
const pinnedId = useId()
const printId = useId()
const classId = useId()

const countText = computed(() => (counts.value.students ? t('toolbar.count', { n: counts.value.students }) : t('toolbar.none')))
const dims = computed(() => {
  const s = state.value
  const rows = {
    key: 'rows', label: t('toolbar.rows'), value: s.rows, max: MAX_ROWS, less: t('toolbar.rowsLess'), more: t('toolbar.rowsMore'),
    set: (n: number) => store.setDims(n, state.value.cols),
  }
  const cols = {
    key: 'cols', label: t('toolbar.cols'), value: s.cols, max: MAX_COLS, less: t('toolbar.colsLess'), more: t('toolbar.colsMore'),
    set: (n: number) => store.setDims(state.value.rows, n),
  }
  return conv.axis === 'col' ? [cols, rows] : [rows, cols]
})
const frontOptions = computed(() => [
  { value: 'top', label: t('toolbar.frontTop') },
  { value: 'bottom', label: t('toolbar.frontBottom') },
])
const summary = computed(() => t('layout.summary', {
  seats: t('layout.seats', { n: counts.value.seats }),
  students: t('layout.students', { n: counts.value.students }),
}))

/** 選取列要顯示的東西 */
const selInfo = computed(() => {
  const cur = sel.value
  if (!cur) return null
  if (cur.kind === 'student') {
    return { kind: 'student' as const, head: t('select.student', { name: store.nameOf(cur.id) }), hint: t('select.studentHint'), index: -1, pin: '' }
  }
  const i = cur.index
  const id = state.value.seats[i]
  const where = store.where(i)
  if (!id) return { kind: 'seat' as const, head: t('select.empty', { where }), hint: t('select.emptyHint'), index: i, pin: '' }
  const name = store.nameOf(id)
  const pinned = store.pinnedSet.value.has(id)
  return {
    kind: 'seat' as const,
    head: t(pinned ? 'select.seatPinned' : 'select.seat', { where, name }),
    hint: t('select.swapHint'),
    index: i,
    pin: t(pinned ? 'select.unpin' : 'select.pin', { name }),
  }
})

function openRoster() { roster.value?.open() }
function openChooser(i: number) { chooser.value?.open(i) }
function onFront(v: string | number) { store.changeFront(v === 'bottom' ? 'bottom' : 'top') }
function onRootKey(e: KeyboardEvent) {
  if (e.key !== 'Escape' || !sel.value) return
  if (e.target instanceof Element && e.target.closest('dialog')) return
  e.preventDefault()
  store.cancelSelection()
}
function onChipDrag(e: DragEvent, id: string) {
  store.drag.value = { kind: 'student', id }
  try {
    if (e.dataTransfer) {
      e.dataTransfer.effectAllowed = 'move'
      e.dataTransfer.setData('text/plain', store.nameOf(id))
    }
  } catch { /* 照樣拖 */ }
}
function onChipDragEnd() { store.drag.value = null }

onBeforeUnmount(() => store.dispose())
</script>

<template>
  <div ref="root" class="lt-seats" @keydown="onRootKey">
    <div class="lt-seats__toolbar lt-no-print">
      <div class="lt-field lt-seats__list" role="group" :aria-labelledby="listId">
        <span :id="listId" class="lt-label">{{ t('toolbar.list') }}</span>
        <div class="lt-seats__listrow">
          <span :class="['lt-seats-pill', !counts.students && 'lt-seats-pill--none']">
            <SeatsIcon name="users" :size="16" />{{ countText }}
          </span>
          <button type="button" class="lt-seats-textbtn" data-seats-edit @click="openRoster">
            {{ counts.students ? t('toolbar.edit') : t('toolbar.add') }}
          </button>
        </div>
      </div>
      <DimStepper
        v-for="d in dims"
        :key="d.key"
        :label="d.label"
        :value="d.value"
        :max="d.max"
        :less-label="d.less"
        :more-label="d.more"
        @set="d.set"
      />
      <SegControl class="lt-seats__frontseg" :model-value="state.front" :options="frontOptions" :legend="t('toolbar.front')" @update:model-value="onFront" />
      <button type="button" class="b3d lt-seats__shuffle" :aria-disabled="counts.students ? undefined : 'true'" @click="store.doShuffle()">
        <SeatsIcon name="shuffle" :size="20" :stroke="2.2" />{{ t('toolbar.shuffle') }}
      </button>
    </div>
    <p v-if="flash" class="lt-note lt-note--warn lt-seats__flash lt-no-print">{{ flash }}</p>

    <div class="lt-seats__body lt-no-print">
      <div class="lt-seats__room">
        <h2 class="cs-vh">{{ t('layout.h2') }}</h2>
        <div v-if="example" class="lt-note lt-seats__example" role="note">
          <span class="lt-seats-badge">{{ t('example.badge') }}</span>
          <span class="lt-seats__example-text">{{ t('example.text', { n: counts.students }) }}</span>
          <button type="button" class="lt-seats-textbtn" @click="store.clearExample()">{{ t('example.clear') }}</button>
        </div>
        <div v-if="!counts.students" class="lt-seats__empty">
          <img class="lt-seats__mascot" :src="MASCOT.think.src" alt="" width="88" height="88" loading="lazy">
          <p class="lt-seats__empty-title">{{ t('emptyState.title') }}</p>
          <p class="lt-seats__empty-text">{{ t('emptyState.text') }}</p>
          <button type="button" class="b3d lt-btn-sm" data-seats-add @click="openRoster">{{ t('emptyState.add') }}</button>
        </div>

        <SeatGrid :store="store" :hint-id="hintId" />
        <p :id="hintId" class="cs-vh">{{ t('layout.hint') }}</p>

        <div v-if="selInfo" class="lt-seats__selbar">
          <p class="lt-seats__selbar-text">
            <strong>{{ selInfo.head }}</strong><span class="lt-seats__after">{{ selInfo.hint }}</span>
          </p>
          <div class="lt-seats__selbar-actions">
            <button v-if="selInfo.pin" type="button" class="b3d-lite lt-btn-sm" @click="store.togglePinAt(selInfo.index)">
              <SeatsIcon name="lock" :size="16" />{{ selInfo.pin }}
            </button>
            <button v-if="selInfo.kind === 'seat' && counts.students" type="button" class="lt-seats-textbtn" @click="openChooser(selInfo.index)">
              {{ t('select.choose') }}
            </button>
            <button type="button" class="lt-seats-textbtn" @click="store.cancelSelection()">{{ t('select.cancel') }}</button>
          </div>
        </div>

        <div v-if="state.unseated.length" class="lt-note lt-note--warn lt-seats__unseated" role="note">
          <p class="lt-seats__unseated-head">
            <SeatsIcon name="warning" />
            <span>{{ t('unseated.text', { n: state.unseated.length }) }}</span>
          </p>
          <ul class="lt-seats__chips" :aria-label="t('unseated.label')">
            <li v-for="id in state.unseated" :key="id">
              <button
                type="button"
                class="lt-seats-chip"
                draggable="true"
                :aria-pressed="sel?.kind === 'student' && sel.id === id ? 'true' : 'false'"
                @click="store.pickStudent(id)"
                @dragstart="onChipDrag($event, id)"
                @dragend="onChipDragEnd"
              >
                {{ store.nameOf(id) }}
              </button>
            </li>
          </ul>
        </div>

        <div class="lt-seats__legend">
          <span class="lt-seats__key"><span class="lt-seats__swatch" aria-hidden="true" />{{ t('layout.legend.student') }}</span>
          <span class="lt-seats__key"><span class="lt-seats__swatch lt-seats__swatch--pinned" aria-hidden="true" />{{ t('layout.legend.pinned') }}</span>
          <span class="lt-seats__key"><span class="lt-seats__swatch lt-seats__swatch--empty" aria-hidden="true" />{{ t('layout.legend.empty') }}</span>
          <span class="lt-seats__summary">{{ summary }}</span>
          <span class="lt-seats__help">{{ t('layout.help') }}</span>
        </div>
      </div>

      <div class="lt-seats__side">
        <section class="lt-seats__box" :aria-labelledby="pinnedId">
          <h2 :id="pinnedId" class="lt-seats__h2" tabindex="-1" data-seats-pinned>{{ t('pinned.h2') }}</h2>
          <ul v-if="pins.length" class="lt-seats__pins">
            <li v-for="(p, k) in pins" :key="p.id" class="lt-seats__pin">
              <SeatsIcon name="lock" :size="16" :stroke="2.2" />
              <span class="lt-seats__pin-text">
                <span class="lt-seats__pin-name">{{ names[p.id] }}</span>
                <span class="lt-seats__pin-where">{{ store.where(p.index) }}</span>
              </span>
              <button
                type="button"
                class="lt-seats-textbtn"
                :aria-label="t('pinned.unpinLabel', { name: names[p.id] })"
                data-unpin
                @click="store.unpin(p.id, k)"
              >
                {{ t('pinned.unpin') }}
              </button>
            </li>
          </ul>
          <p v-else class="lt-seats-hint">{{ t('pinned.none') }}</p>
        </section>

        <section class="lt-seats__box" :aria-labelledby="printId">
          <h2 :id="printId" class="lt-seats__h2">{{ t('print.h2') }}</h2>
          <div class="lt-field">
            <label class="lt-label" :for="classId">{{ t('print.className') }}</label>
            <input
              :id="classId"
              v-model="className"
              class="lt-input"
              type="text"
              autocomplete="off"
              maxlength="80"
              :placeholder="t('print.classPlaceholder')"
            >
          </div>
          <figure class="lt-seats__figure">
            <SeatsSheet variant="mini" aria-hidden="true" :state="state" :names="names" :title="title" :date="today" :front="t('layout.front')" />
            <figcaption class="lt-seats-hint">{{ t('print.caption') }}</figcaption>
          </figure>
          <button type="button" class="b3d lt-seats__printbtn" @click="store.print()">
            <SeatsIcon name="print" />{{ t('print.button') }}
          </button>
          <div class="lt-seats__tools">
            <CopyButton :text="store.chartText" :label="t('print.copy')" small />
            <button type="button" class="b3d-lite lt-btn-sm" @click="store.exportCsv()">
              <SeatsIcon name="download" :size="16" />{{ t('tool.common.csv') }}
            </button>
          </div>
        </section>

        <div class="lt-seats__box lt-seats__storage">
          <SaveBar :saves="saves" :blocked="persist.blocked.value" :has-data="hasData" @clear="persist.clear()" />
        </div>
      </div>
    </div>

    <SeatsSheet class="lt-seats-print" variant="print" :state="state" :names="names" :title="title" :date="today" :front="t('layout.front')" />
    <RosterDialog ref="roster" :store="store" />
    <ChooserDialog ref="chooser" :store="store" />
  </div>
</template>

<style>
@layer cs.components {
  .lt-seats { display: flex; flex-direction: column; gap: 20px; min-inline-size: 0; }

  /* 共用的小元件（名單對話框、指定誰坐這裡也用） */
  .lt-seats-textbtn {
    display: inline-flex; align-items: center; min-block-size: var(--cs-size-tap); padding: 0 10px;
    border: 0; border-radius: var(--cs-radius-sm); background: transparent; color: var(--cs-link);
    font-size: 15px; font-weight: 700; text-decoration: underline; text-underline-offset: 3px; cursor: pointer;
  }
  .lt-seats-textbtn:hover { background: var(--cs-section); color: var(--cs-link-hover); }
  .lt-seats-textbtn--danger { color: var(--cs-red-600); }
  .lt-seats-textbtn--danger:hover { color: var(--cs-red-700); }
  .lt-seats-pill {
    display: inline-flex; align-items: center; gap: 6px; min-block-size: 36px; padding: 4px 12px;
    border-radius: var(--cs-radius-pill); background: var(--cs-soft); color: var(--cs-blue-800); font-size: 15px; font-weight: 800;
  }
  .lt-seats-pill svg { flex: none; }
  .lt-seats-pill--none { background: var(--cs-section); color: var(--cs-text-2); }
  .lt-seats-hint { color: var(--cs-text-2); font-size: 14px; line-height: var(--cs-lang-lh-body); }
  .lt-seats-badge {
    display: inline-flex; align-items: center; padding: 2px 10px; border-radius: var(--cs-radius-pill);
    background: var(--cs-yellow-200); color: var(--cs-yellow-900); font-size: 13px; font-weight: 800;
  }

  /* 工具列 */
  .lt-seats__toolbar {
    display: flex; flex-wrap: wrap; align-items: flex-end; gap: 16px 28px;
    padding-block-end: 20px; border-block-end: var(--cs-size-border) dashed var(--cs-line-2);
  }
  .lt-seats__listrow { display: flex; flex-wrap: wrap; align-items: center; gap: 4px 8px; min-block-size: var(--cs-size-tap); }
  .lt-seats__frontseg .lt-seg__row { flex-wrap: nowrap; }
  .lt-seats__shuffle { margin-inline-start: auto; padding-inline: 32px; min-height: 52px; font-size: 17px; }
  .lt-seats__shuffle[aria-disabled="true"] { opacity: .6; }
  .lt-seats__flash { margin-block-start: -8px; }

  /* 教室與側欄 */
  .lt-seats__body { display: flex; flex-wrap: wrap; align-items: flex-start; gap: 24px; }
  .lt-seats__room { flex: 999 1 560px; display: flex; flex-direction: column; gap: 12px; min-inline-size: 0; }
  .lt-seats__side { flex: 1 1 250px; display: flex; flex-direction: column; gap: 24px; min-inline-size: 0; }

  .lt-seats__example { display: flex; flex-wrap: wrap; align-items: center; gap: 6px 10px; padding: 8px 8px 8px 14px; }
  .lt-seats__example-text { flex: 1 1 240px; min-inline-size: 0; }
  .lt-seats__empty {
    display: flex; flex-direction: column; align-items: center; gap: 8px; padding: 20px 16px;
    border: var(--cs-size-border) dashed var(--cs-line-2); border-radius: var(--cs-radius-tile); text-align: center;
  }
  .lt-seats__mascot { inline-size: 88px; block-size: 88px; }
  .lt-seats__empty-title { font-size: 17px; font-weight: 800; }
  .lt-seats__empty-text { color: var(--cs-text-2); font-size: 15px; }
  .lt-seats__empty .b3d { margin-block-end: var(--cs-shadow-depth); }

  .lt-seats__selbar {
    display: flex; flex-wrap: wrap; align-items: center; gap: 8px 12px; padding: 8px 8px 8px 16px;
    border: var(--cs-size-border) solid var(--cs-yellow-200); border-radius: var(--cs-radius-button); background: var(--cs-yellow-50);
  }
  .lt-seats__selbar-text { flex: 1 1 240px; min-inline-size: 0; font-size: 15px; line-height: 1.5; overflow-wrap: anywhere; }
  .lt-seats__selbar-text strong { font-weight: 800; }
  .lt-seats__after { margin-inline-start: .35em; }
  .lt-seats__selbar-actions { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; padding-block-end: var(--cs-shadow-depth); }
  .lt-seats__selbar .lt-seats-textbtn:hover { background: var(--cs-yellow-100); }

  .lt-seats__unseated { display: flex; flex-direction: column; gap: 10px; }
  .lt-seats__unseated-head { display: flex; align-items: flex-start; gap: 10px; }
  .lt-seats__unseated-head svg { flex: none; margin-block-start: 2px; }
  .lt-seats__chips { display: flex; flex-wrap: wrap; gap: 8px; margin: 0; padding: 0; list-style: none; }
  .lt-seats-chip {
    min-block-size: var(--cs-size-tap); max-inline-size: 100%; padding: 0 14px;
    border: var(--cs-size-border) solid var(--cs-yellow-200); border-radius: var(--cs-radius-pill); background: var(--cs-bg); color: var(--cs-text);
    font-size: 15px; font-weight: 700; overflow-wrap: anywhere; cursor: grab;
  }
  .lt-seats-chip:hover { border-color: var(--cs-yellow-300); }
  .lt-seats-chip[aria-pressed="true"] { border-color: var(--cs-yellow-600); box-shadow: 0 0 0 3px var(--cs-yellow-200); }

  .lt-seats__legend { display: flex; flex-wrap: wrap; align-items: center; gap: 8px 18px; color: var(--cs-text-2); font-size: 14px; line-height: 1.5; }
  .lt-seats__key { display: inline-flex; align-items: center; gap: 6px; }
  .lt-seats__swatch { flex: none; inline-size: 18px; block-size: 14px; border: var(--cs-size-border) solid var(--cs-gray-400); border-radius: 4px; background: var(--cs-bg); }
  .lt-seats__swatch--pinned { border-color: var(--cs-primary); background: var(--cs-soft); }
  .lt-seats__swatch--empty { border-style: dashed; background: var(--cs-section); }
  .lt-seats__summary { font-weight: 700; }
  .lt-seats__help { flex-basis: 100%; }

  .lt-seats__box { display: flex; flex-direction: column; gap: 12px; min-inline-size: 0; }
  .lt-seats__h2 { font-size: 17px; line-height: 1.4; font-weight: 800; }
  .lt-seats__h2:focus { outline: none; }
  .lt-seats__h2:focus-visible { outline: var(--cs-size-focus-ring) solid var(--cs-primary); outline-offset: var(--cs-size-focus-offset); }
  .lt-seats__pins { display: flex; flex-direction: column; gap: 8px; margin: 0; padding: 0; list-style: none; }
  .lt-seats__pin {
    display: flex; align-items: center; gap: 10px; min-block-size: 52px; padding: 4px 4px 4px 12px;
    border: var(--cs-size-border) solid var(--cs-subtle); border-radius: var(--cs-radius-button); background: var(--cs-soft);
  }
  .lt-seats__pin > svg { flex: none; color: var(--cs-link); }
  .lt-seats__pin-text { flex: 1; display: flex; flex-direction: column; min-inline-size: 0; }
  .lt-seats__pin-name { color: var(--cs-text); font-size: 15px; font-weight: 800; overflow-wrap: anywhere; }
  .lt-seats__pin-where { color: var(--cs-text-2); font-size: 13px; }
  .lt-seats__pin .lt-seats-textbtn { flex: none; font-size: 14px; text-decoration: none; }
  .lt-seats__pin .lt-seats-textbtn:hover { background: var(--cs-subtle); }
  .lt-seats__figure { display: flex; flex-direction: column; gap: 8px; margin: 0; }
  .lt-seats__printbtn { align-self: flex-start; margin-block-end: var(--cs-shadow-depth); }
  .lt-seats__tools { display: flex; flex-wrap: wrap; gap: 8px; padding-block-end: var(--cs-shadow-depth); }
  .lt-seats__storage { padding-block-start: 16px; border-block-start: 1px solid var(--cs-line); }

  @media (max-width: 639px) {
    .lt-seats__toolbar { gap: 14px 20px; padding-block-end: 18px; }
    .lt-seats__shuffle { inline-size: 100%; margin-inline-start: 0; }
    .lt-seats__printbtn { align-self: stretch; }
  }

  /* 列印：整頁只印座位表（見檔頭）。body:has() 讓這幾條只在有換座位工具的頁面生效 */
  @media print {
    body:has(.lt-seats-print) { background: #fff; }
    body:has(.lt-seats-print) *:not(:has(.lt-seats-print)):not(.lt-seats-print):not(.lt-seats-print *) { display: none !important; }
    body:has(.lt-seats-print) *:has(.lt-seats-print) {
      display: block !important; position: static !important; inline-size: auto !important; max-inline-size: none !important;
      min-block-size: 0 !important; margin: 0 !important; padding: 0 !important; border: 0 !important;
      border-radius: 0 !important; box-shadow: none !important; background: none !important; overflow: visible !important;
    }
  }
}
/* 紙張大小與方向交給瀏覽器的列印設定，只給邊界 */
@media print {
  @page { margin: 12mm; }
}
</style>
