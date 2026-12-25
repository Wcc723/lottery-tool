<script setup lang="ts">
/**
 * 「獎項」那欄的獎項編輯（Main、MobileReady 設計稿）：由小獎排到大獎，開獎照這個順序。
 *   - 桌機每列：拖曳把手（滑鼠、觸控拖曳，或焦點在把手上按上下鍵）、名稱輸入框、名額（減、輸入、加）、刪除；
 *     「往前移」「往後移」平常藏著，鍵盤移到時才浮出來
 *   - 手機每列：名稱是按鈕，點了開編輯面板（PrizeSheet），名額只留數字與加減
 *   - 沒有獎項時：單純抽人，設定每次抽幾位，可以載入範例獎項
 *   - 下面是摘要（共幾項幾名、抽完還剩幾位、名額比名單多時提醒）與範例說明
 * 直接改 session.setup.prizes；刪除先問。報讀器的播報用 announce，畫面上的提示用 useHomeUi().notify
 */
import { computed, nextTick, reactive, useTemplateRef } from 'vue'
import { useI18n } from '../../i18n'
import { toneStyle } from '../../lib/palette.mjs'
import { announce } from '../../composables/use-announce'
import { useSession } from './use-session'
import { useHomeUi } from './home-ui'
import type { SetupPrize } from './session.mjs'
import { MAX_PICK, MAX_QUOTA, clampInt, dropIndex, isSamplePrizes, prizeSummary, reorder, shiftOf } from './setup.mjs'
import HomeIcon from './HomeIcon.vue'
import PrizeSheet from './PrizeSheet.vue'

const { t } = useI18n()
const session = useSession()
const ui = useHomeUi()
const root = useTemplateRef<HTMLDivElement>('root')
const listEl = useTemplateRef<HTMLOListElement>('listEl')
const addBtn = useTemplateRef<HTMLButtonElement>('addBtn')
const sheet = useTemplateRef<InstanceType<typeof PrizeSheet>>('sheet')

const prizes = computed(() => session.setup.prizes)
const unit = computed(() => session.pool.unit)
const label = (p: SetupPrize) => p.name.trim() || t('session.prize.untitled')
const indexOf = (id: string) => prizes.value.findIndex((p) => p.id === id)

const summary = computed(() => prizeSummary({
  prizes: prizes.value, pool: session.pool.count, noRepeat: session.setup.options.noRepeat, quickCount: session.setup.quickCount,
}))
const summaryText = computed(() => {
  const s = summary.value
  const u = unit.value
  switch (s.kind) {
    case 'none': return t(`prizes.summary.none.${u}`, { n: s.pick })
    case 'repeat': return t(`prizes.summary.repeat.${u}`, { n: s.n, total: s.total, pool: s.pool })
    case 'left': return t(`prizes.summary.left.${u}`, { n: s.n, total: s.total, pool: s.pool, left: s.left })
    default: return t(`prizes.summary.over.${u}`, { n: s.n, total: s.total, pool: s.pool, over: s.over })
  }
})
const showTip = computed(() => summary.value.kind !== 'over' && session.mode !== 'comments')
const showSampleNote = computed(() => session.mode !== 'comments' && isSamplePrizes(prizes.value, ui.samples.prizes))
const quick = computed(() => clampInt(session.setup.quickCount, 1, MAX_PICK))

// ── 焦點 ──
function el(act: string, id: string) {
  return root.value?.querySelector<HTMLElement>(`[data-act="${act}"][data-id="${CSS.escape(id)}"]`) ?? null
}
async function focusAct(act: string, id: string, fallback = 'drag') {
  await nextTick()
  const target = el(act, id)
  if (target && !(target as HTMLButtonElement).disabled) target.focus()
  else el(fallback, id)?.focus()
}

// ── 名稱、名額 ──
function onName(e: Event, p: SetupPrize) {
  p.name = (e.target as HTMLInputElement).value
}
function onNameDone(p: SetupPrize) {
  p.name = p.name.trim()
}
function step(p: SetupPrize, d: number) {
  p.quota = clampInt(p.quota + d, 1, MAX_QUOTA)
}
function onQuotaInput(e: Event, p: SetupPrize) {
  const v = Math.floor(Number((e.target as HTMLInputElement).value))
  if (Number.isFinite(v) && v >= 1) p.quota = Math.min(MAX_QUOTA, v)
}
function onQuotaDone(e: Event, p: SetupPrize) {
  const input = e.target as HTMLInputElement
  p.quota = clampInt(input.value === '' ? p.quota : input.value, 1, MAX_QUOTA)
  input.value = String(p.quota)
}

// ── 排序 ──
function move(id: string, delta: number) {
  const i = indexOf(id)
  const j = i + delta
  if (i < 0 || j < 0 || j >= prizes.value.length) return false
  const name = label(prizes.value[i])
  session.setup.prizes = reorder(prizes.value, i, j)
  announce(t('prizes.live.moved', { name, n: j + 1 }))
  return true
}
function moveBtn(id: string, delta: number, act: 'up' | 'down') {
  if (move(id, delta)) void focusAct(act, id, act === 'up' ? 'down' : 'up')
}
function onHandleKey(e: KeyboardEvent, id: string) {
  if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return
  e.preventDefault()
  if (move(id, e.key === 'ArrowUp' ? -1 : 1)) void focusAct('drag', id)
}

const drag = reactive({ id: '', from: -1, to: -1, dy: 0, step: 0, pointer: -1, startY: 0 })
let mids: number[] = []
function onPointerDown(e: PointerEvent, i: number, id: string) {
  if (e.button !== 0) return
  const rows = Array.from(listEl.value?.children ?? []) as HTMLElement[]
  if (!rows[i]) return
  mids = rows.map((r) => { const b = r.getBoundingClientRect(); return b.top + b.height / 2 })
  Object.assign(drag, { id, from: i, to: i, dy: 0, step: rows[i].getBoundingClientRect().height + 8, pointer: e.pointerId, startY: e.clientY })
  try { (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId) } catch { /* 拿不到 capture 就靠 pointerup */ }
  e.preventDefault()
}
function onPointerMove(e: PointerEvent) {
  if (!drag.id || e.pointerId !== drag.pointer) return
  drag.dy = e.clientY - drag.startY
  drag.to = dropIndex(mids, drag.from, mids[drag.from] + drag.dy)
  e.preventDefault()
}
function endDrag(commit: boolean) {
  if (!drag.id) return
  const { from, to } = drag
  Object.assign(drag, { id: '', from: -1, to: -1, dy: 0 })
  if (!commit || to === from || from < 0) return
  const name = label(prizes.value[from])
  session.setup.prizes = reorder(prizes.value, from, to)
  announce(t('prizes.live.moved', { name, n: to + 1 }))
}
function rowStyle(p: SetupPrize, i: number) {
  const style: Record<string, string> = toneStyle(p.color)
  if (!drag.id) return style
  if (p.id === drag.id) return { ...style, transform: `translateY(${drag.dy}px)` }
  const s = shiftOf(i, drag.from, drag.to)
  return s ? { ...style, transform: `translateY(${s * drag.step}px)` } : style
}

// ── 新增、刪除 ──
async function add() {
  const p = session.newPrize()
  session.setup.prizes.push(p)
  announce(t('prizes.live.added', { name: label(p) }))
  await nextTick()
  if (ui.isPhone.value) {
    void sheet.value?.open(p.id, true)
    return
  }
  const input = el('name', p.id) as HTMLInputElement | null
  input?.focus()
  input?.select()
}
async function remove(id: string) {
  const i = indexOf(id)
  if (i < 0) return false
  const p = prizes.value[i]
  const name = label(p)
  const ok = await ui.confirm({
    title: t('prizes.deleteConfirm.title', { name }), message: t('prizes.deleteConfirm.message', { n: p.quota }),
    confirm: t('prizes.deleteConfirm.confirm'), danger: true,
  })
  const k = indexOf(id)
  if (!ok || k < 0) return false
  session.setup.prizes.splice(k, 1)
  ui.notify(t('prizes.live.deleted', { name }))
  return true
}
async function onDelete(id: string) {
  const i = indexOf(id)
  if (!(await remove(id))) return
  await nextTick()
  const next = prizes.value[Math.min(i, prizes.value.length - 1)]
  if (next) el('del', next.id)?.focus()
  else addBtn.value?.focus()
}
function onSheetClosed(id: string) {
  const btn = el('edit', id)
  if (btn) btn.focus()
  else addBtn.value?.focus()
}

// ── 沒有獎項、範例 ──
function stepQuick(d: number) {
  session.setup.quickCount = clampInt(quick.value + d, 1, MAX_PICK)
}
function loadSample() {
  session.setup.prizes = ui.samples.prizes.map((p) => ({ ...p }))
  announce(t('prizes.live.sampleLoaded'))
}
function clearSample() {
  session.setup.prizes = []
  announce(t('prizes.live.sampleCleared'))
  addBtn.value?.focus()
}
/** 開始抽獎時名額不對：焦點放到那一列的名額 */
function focusPrize(i: number) {
  const p = prizes.value[i]
  if (p) root.value?.querySelector<HTMLInputElement>(`[data-act="quota"][data-id="${CSS.escape(p.id)}"]`)?.focus()
}
defineExpose({ focusPrize })
</script>

<template>
  <div ref="root" class="lt-prizes">
    <div v-if="prizes.length" class="lt-prizes__phonehead">
      <span>{{ t('prizes.phoneHead') }}</span>
      <span class="lt-prizes__qhead">{{ t('prizes.quotaHead') }}</span>
    </div>
    <ol v-if="prizes.length" ref="listEl" class="lt-prizes__list" :aria-label="t('prizes.listLabel')">
      <li
        v-for="(p, i) in prizes"
        :key="p.id"
        :class="['lt-prize', drag.id === p.id && 'is-dragging', drag.id && drag.id !== p.id && 'is-shifting']"
        :style="rowStyle(p, i)"
      >
        <button
          type="button"
          class="lt-iconbtn lt-prize__drag"
          data-act="drag"
          :data-id="p.id"
          :aria-label="t('prizes.dragLabel', { name: label(p) })"
          aria-keyshortcuts="ArrowUp ArrowDown"
          @pointerdown="onPointerDown($event, i, p.id)"
          @pointermove="onPointerMove"
          @pointerup="endDrag(true)"
          @pointercancel="endDrag(false)"
          @lostpointercapture="endDrag(true)"
          @keydown="onHandleKey($event, p.id)"
        >
          <HomeIcon name="drag" />
        </button>
        <span class="lt-dot lt-prize__dot" aria-hidden="true" />
        <input
          class="lt-prize__name"
          type="text"
          autocomplete="off"
          data-act="name"
          :data-id="p.id"
          :value="p.name"
          :placeholder="t('prizes.namePlaceholder')"
          :aria-label="t('prizes.nameLabel', { n: i + 1 })"
          @input="onName($event, p)"
          @change="onNameDone(p)"
        >
        <button
          type="button"
          class="lt-prize__namebtn"
          data-act="edit"
          :data-id="p.id"
          aria-haspopup="dialog"
          :aria-label="t('prizes.editLabel', { name: label(p), n: i + 1 })"
          @click="sheet?.open(p.id)"
        >
          <span class="lt-dot lt-dot--lg" aria-hidden="true" />
          <span class="lt-prize__nametext">{{ label(p) }}</span>
        </button>
        <div class="lt-stepper lt-prize__stepper">
          <button type="button" class="lt-iconbtn" :aria-label="t('prizes.quotaDec', { name: label(p) })" :disabled="p.quota <= 1" @click="step(p, -1)">
            <HomeIcon name="minus" :size="16" />
          </button>
          <input
            class="lt-stepper__input"
            type="number"
            inputmode="numeric"
            min="1"
            :max="MAX_QUOTA"
            step="1"
            data-act="quota"
            :data-id="p.id"
            :value="p.quota"
            :aria-label="t('prizes.quotaLabel', { name: label(p) })"
            @input="onQuotaInput($event, p)"
            @change="onQuotaDone($event, p)"
          >
          <span class="lt-stepper__unit" aria-hidden="true">{{ t('prizes.quotaUnit', { n: p.quota }) }}</span>
          <button type="button" class="lt-iconbtn" :aria-label="t('prizes.quotaInc', { name: label(p) })" :disabled="p.quota >= MAX_QUOTA" @click="step(p, 1)">
            <HomeIcon name="plus" :size="16" />
          </button>
        </div>
        <div class="lt-prize__move">
          <button type="button" class="lt-iconbtn" data-act="up" :data-id="p.id" :disabled="i === 0" :aria-label="t('prizes.moveUp', { name: label(p) })" @click="moveBtn(p.id, -1, 'up')">
            <HomeIcon name="arrow-up" />
          </button>
          <button
            type="button"
            class="lt-iconbtn"
            data-act="down"
            :data-id="p.id"
            :disabled="i === prizes.length - 1"
            :aria-label="t('prizes.moveDown', { name: label(p) })"
            @click="moveBtn(p.id, 1, 'down')"
          >
            <HomeIcon name="arrow-down" />
          </button>
        </div>
        <button type="button" class="lt-iconbtn lt-prize__del" data-act="del" :data-id="p.id" :aria-label="t('prizes.deleteLabel', { name: label(p) })" @click="onDelete(p.id)">
          <HomeIcon name="trash" />
        </button>
      </li>
    </ol>
    <div v-else class="lt-prizes__none">
      <div class="lt-prizes__none-text">
        <h3 class="lt-prizes__none-title">{{ t('prizes.none.title') }}</h3>
        <p>{{ t('prizes.none.text') }}</p>
      </div>
      <div class="lt-prizes__pick">
        <span class="lt-prizes__pick-label">{{ t(`prizes.pick.label.${unit}`) }}</span>
        <div class="lt-stepper">
          <button type="button" class="lt-iconbtn" :aria-label="t(`prizes.pick.dec.${unit}`)" :disabled="quick <= 1" @click="stepQuick(-1)">
            <HomeIcon name="minus" :size="16" />
          </button>
          <span class="lt-stepper__value" aria-live="polite">{{ t(`prizes.pick.value.${unit}`, { n: quick }) }}</span>
          <button type="button" class="lt-iconbtn" :aria-label="t(`prizes.pick.inc.${unit}`)" :disabled="quick >= MAX_PICK" @click="stepQuick(1)">
            <HomeIcon name="plus" :size="16" />
          </button>
        </div>
      </div>
      <button type="button" class="lt-textbtn lt-prizes__load" @click="loadSample">{{ t('prizes.loadSample') }}</button>
    </div>
    <button ref="addBtn" type="button" class="lt-prizes__add" @click="add">
      <HomeIcon name="plus" />{{ t('prizes.add') }}
    </button>
    <p v-show="prizes.length" :class="['lt-prizes__sum', summary.kind === 'over' && 'is-warn']" aria-live="polite">
      {{ prizes.length ? summaryText : '' }}<span v-if="prizes.length && showTip" class="lt-home__wide lt-prizes__tip">{{ t('prizes.summary.tip') }}</span>
    </p>
    <p v-if="showSampleNote" class="lt-prizes__samplenote">
      <span class="lt-badge lt-badge--yellow">{{ t('list.sampleBadge') }}</span>
      <span>{{ t('prizes.sampleNote') }}</span>
      <button type="button" class="lt-textbtn" @click="clearSample">{{ t('prizes.clearSample') }}</button>
    </p>
    <PrizeSheet ref="sheet" :remove="remove" @closed="onSheetClosed" />
  </div>
</template>

<style>
@layer cs.components {
  .lt-prizes { display: flex; flex-direction: column; gap: 12px; min-width: 0; }
  .lt-prizes__phonehead { display: none; }
  .lt-prizes__list { display: flex; flex-direction: column; gap: 8px; margin: 0; padding: 0; list-style: none; }
  .lt-prize {
    position: relative; display: flex; align-items: center; gap: 8px; min-width: 0; padding: 6px 8px 6px 4px;
    border: var(--cs-size-border) solid var(--cs-line); border-radius: var(--cs-radius-tile); background: var(--cs-bg);
  }
  .lt-prize.is-shifting { transition: transform .15s ease; }
  .lt-prize.is-dragging { z-index: 3; border-color: var(--cs-blue-200); box-shadow: 0 10px 24px rgb(3 22 51 / .16); }
  .lt-iconbtn {
    display: inline-flex; flex: none; align-items: center; justify-content: center; inline-size: var(--cs-size-tap); block-size: var(--cs-size-tap);
    padding: 0; border: 0; border-radius: var(--cs-radius-sm); background: transparent; color: var(--cs-text-2); cursor: pointer;
  }
  .lt-iconbtn:hover:not(:disabled) { background: var(--cs-section); color: var(--cs-text); }
  .lt-iconbtn:disabled { color: var(--cs-gray-400); cursor: not-allowed; }
  .lt-prize__drag { cursor: grab; touch-action: none; }
  .lt-prize.is-dragging .lt-prize__drag { cursor: grabbing; }
  .lt-dot { display: inline-block; flex: none; inline-size: 12px; block-size: 12px; border-radius: 50%; background: var(--lt-tone, var(--cs-primary)); }
  .lt-dot--lg { inline-size: 14px; block-size: 14px; }
  .lt-dot--xl { inline-size: 20px; block-size: 20px; }
  .lt-dot--empty { background: transparent; border: 2px dashed var(--cs-gray-500); }
  .lt-prize__name {
    flex: 1 1 auto; min-inline-size: 4em; min-block-size: var(--cs-size-tap); padding: 6px 10px; border: var(--cs-size-border) solid transparent;
    border-radius: var(--cs-radius-sm); background: transparent; color: var(--cs-text); font: inherit; font-size: 16px; font-weight: 700;
  }
  .lt-prize__name:hover { border-color: var(--cs-line-2); }
  .lt-prize__name:focus { border-color: var(--cs-primary); outline: none; box-shadow: 0 0 0 3px var(--cs-subtle); }
  .lt-prize__namebtn { display: none; }
  .lt-stepper { display: inline-flex; flex: none; align-items: center; gap: 2px; }
  .lt-stepper .lt-iconbtn { border: var(--cs-size-border) solid var(--cs-line); background: var(--cs-bg); }
  .lt-stepper__input {
    inline-size: 4.2em; min-block-size: var(--cs-size-tap); padding: 4px; border: var(--cs-size-border) solid transparent; border-radius: var(--cs-radius-sm);
    background: transparent; color: var(--cs-text); font-family: var(--cs-font-mono); font-size: 18px; font-weight: 700; text-align: center;
    -moz-appearance: textfield; appearance: textfield;
  }
  .lt-stepper__input::-webkit-inner-spin-button, .lt-stepper__input::-webkit-outer-spin-button { -webkit-appearance: none; margin: 0; }
  .lt-stepper__input:hover { border-color: var(--cs-line-2); }
  .lt-stepper__input:focus { border-color: var(--cs-primary); outline: none; box-shadow: 0 0 0 3px var(--cs-subtle); }
  .lt-stepper__unit { margin-inline-end: 4px; color: var(--cs-text-2); font-size: 14px; }
  /* 英文的單位（winners）太長，會把獎項名稱擠到只剩一個字：英文頁不顯示，名額的意思在 aria-label 與下方的合計 */
  .lt-stepper__unit:lang(en) { display: none; }
  .lt-stepper__value { min-inline-size: 4em; font-family: var(--cs-font-mono); font-size: 18px; font-weight: 700; text-align: center; }
  /* 往前、往後：平常藏著，鍵盤移到時浮在列的開頭 */
  .lt-prize__move {
    position: absolute; inline-size: 1px; block-size: 1px; margin: -1px; padding: 0; overflow: hidden; clip-path: inset(50%); white-space: nowrap; border: 0;
  }
  .lt-prize__move:focus-within {
    inset-inline-start: 44px; inset-block-start: 50%; z-index: 2; display: flex; gap: 2px; inline-size: auto; block-size: auto; margin: 0; padding: 2px;
    overflow: visible; clip-path: none; transform: translateY(-50%);
    border: var(--cs-size-border) solid var(--cs-blue-200); border-radius: var(--cs-radius-input); background: var(--cs-bg); box-shadow: 0 6px 16px rgb(3 22 51 / .14);
  }
  .lt-prizes__none { display: flex; flex-direction: column; gap: 12px; padding: 16px; border-radius: var(--cs-radius-tile); background: var(--cs-section); }
  .lt-prizes__none-text { display: flex; flex-direction: column; gap: 4px; }
  .lt-prizes__none-title { font-size: 17px; }
  .lt-prizes__none-text p { color: var(--cs-text-2); font-size: 14px; line-height: 1.7; }
  .lt-prizes__pick { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 12px; }
  .lt-prizes__pick-label { font-size: 15px; font-weight: 700; }
  .lt-prizes__load { align-self: flex-start; padding-inline: 0; }
  .lt-prizes__add {
    display: inline-flex; align-items: center; justify-content: center; gap: 8px; inline-size: 100%; min-block-size: 52px;
    border: var(--cs-size-border) dashed var(--cs-blue-300); border-radius: var(--cs-radius-tile); background: var(--cs-bg);
    color: var(--cs-link); font: inherit; font-size: 16px; font-weight: 700; cursor: pointer;
  }
  .lt-prizes__add:hover { background: var(--cs-soft); border-style: solid; }
  .lt-prizes__sum { color: var(--cs-text-2); font-size: 14px; line-height: 1.7; }
  .lt-prizes__tip { margin-inline-start: .3em; }
  .lt-prizes__sum.is-warn { padding: 10px 14px; border-radius: var(--cs-radius-input); background: var(--cs-yellow-100); color: var(--cs-yellow-800); line-height: 1.6; }
  .lt-prizes__samplenote { display: flex; flex-wrap: wrap; align-items: center; gap: 4px 8px; color: var(--cs-text-2); font-size: 14px; }

  @media (max-width: 639px) {
    .lt-prizes__phonehead {
      display: flex; align-items: flex-end; justify-content: space-between; gap: 12px; padding-inline: 4px 8px;
      color: var(--cs-text-2); font-size: 13px; line-height: 1.5;
    }
    .lt-prizes__qhead { flex: none; inline-size: 132px; text-align: center; }
    .lt-prizes__list { gap: 10px; }
    .lt-prize { gap: 4px; padding: 6px 6px 6px 0; box-shadow: var(--cs-shadow-card); }
    .lt-prize__dot, .lt-prize__name, .lt-prize__move, .lt-prize__del, .lt-stepper__unit { display: none; }
    .lt-prize__namebtn {
      display: flex; flex: 1; align-items: center; gap: 8px; min-width: 0; min-block-size: var(--cs-size-tap); padding: 0 6px;
      border: 0; border-radius: var(--cs-radius-sm); background: transparent; color: var(--cs-text); font: inherit; font-size: 16px; font-weight: 700;
      line-height: 1.35; text-align: start; cursor: pointer;
    }
    .lt-prize__namebtn:hover { background: var(--cs-section); }
    .lt-prize__nametext { min-width: 0; overflow-wrap: anywhere; }
    .lt-stepper__input { inline-size: 2.6em; }
  }
  /* 320 px 寬：把手和名額按鈕占滿一列，名稱只剩一個字寬。名稱自己一列，名額放下面 */
  @media (max-width: 359px) {
    .lt-prize { flex-wrap: wrap; }
    .lt-prize__namebtn { flex: 1 1 calc(100% - 60px); }
    .lt-prize__stepper { margin-inline-start: auto; }
  }
}
</style>
