<script setup lang="ts">
/**
 * 主持控制台（設計稿 Host.dc.html，原型 views/host.*）：首頁按「開始抽獎」或「繼續開獎」後出現，session.ui.hostOpen 決定開關。
 * HomePage 用 defineAsyncComponent 載入，放在 LotteryHome 的 host slot（主持台開著時取代設定面板）；沒開時自己什麼都不畫。
 *
 *   - 進度列：第幾項、這個獎抽了幾位、還剩幾人可抽；名單不夠抽時的提醒
 *   - 中間：目前獎項卡、揭曉框（拉滿寬度，名字先滾動、減速停下才顯示，結果早就由 session.drawNext 決定）、大按鈕（空白鍵、Enter）、
 *     下一個獎項（N）、插入加碼獎、撤銷上一次（Z）、鍵盤說明；全部抽完時換成收尾卡（看結果、匯出 CSV、複製得獎名單）
 *   - 右邊：開獎順序（HostOrder）：點一列直接改抽那個獎；目前那個獎下面是它的得獎者（不在場，重抽：放回名單或不放回）
 * 站長 2026-12-03：揭曉框旁邊不放角色、「得獎者」框框併進開獎順序、各獎項進度條跟開獎順序重複而拿掉、揭曉框下的說明拿掉。
 * 鍵盤：空白鍵、Enter 在整頁都能抽（打字中、焦點在按鈕上、有對話框開著時不理）；N、Z、P 只在焦點在主持台裡時有用，亂按一個 Z 不會撤銷得獎者。
 * 減少動態效果時不滾動，直接出結果並標「直接出結果」。投影開著時主持台不播動畫（投影自己播），揭曉中途打開投影就直接停在結果。
 * 播報一律走 composables/use-announce（字在 host.live.*）；畫面上的短提示（撤銷了什麼、換獎時還有名額沒抽）也會播報。
 * 手機（640px 以下）照樣有自己的大按鈕，跟著內容排，不固定在畫面底部（會跟 AdSense 錨定廣告疊在一起，build-plan 第 12 節）。
 */
import { computed, nextTick, onBeforeUnmount, ref, shallowRef, useTemplateRef, watch } from 'vue'
import * as draw from '../../lib/draw.mjs'
import type { DrawRecord } from '../../lib/draw.mjs'
import { toneStyle } from '../../lib/palette.mjs'
import CopyButton from '../../components/CopyButton.vue'
import { useHotkeys } from '../../composables/use-hotkeys'
import { announce } from '../../composables/use-announce'
import { prefersReducedMotion, useReducedMotion } from '../../composables/use-reduced-motion'
import { useSession, useSessionEvent, type ChangedPayload } from '../lottery/use-session'
import { holdPress, tooSoon } from '../lottery/press.mjs'
import { useHomeUi } from '../lottery/home-ui'
import {
  HOST_ROLL, canGoNext, lastBatch, poolKind, primaryState, progressInfo, reelStrip, rollPlan, shortNotice, skippedSlots, unitOf,
} from './reel.mjs'
import { useHostText } from './use-host-text'
import HostIcon from './HostIcon.vue'
import RevealReel from './RevealReel.vue'
import HostOrder from './HostOrder.vue'
import BonusDialog from './BonusDialog.vue'

const session = useSession()
const ui = useHomeUi()
const tx = useHostText()
const { t } = tx
const reduced = useReducedMotion()

const rootEl = useTemplateRef<HTMLElement>('root')
const headingEl = useTemplateRef<HTMLElement>('heading')
const drawBtn = useTemplateRef<HTMLButtonElement>('drawBtn')
const bonusDialog = useTemplateRef<InstanceType<typeof BonusDialog>>('bonus')
const order = useTemplateRef<InstanceType<typeof HostOrder>>('order')

// ── 揭曉動畫 ───────────────────────────────────────────────────────────
interface Roll { id: number; recs: DrawRecord[]; replacementOf: string | null; reels: string[][]; ms: number; delays: number[]; tail: string }
const roll = shallowRef<Roll | null>(null)
const landed = ref(false)
let rollTimer: ReturnType<typeof setTimeout> | undefined
let rollSeq = 0
const busy = computed(() => !!roll.value)
const hiddenIds = computed<ReadonlySet<string>>(() => new Set(roll.value ? roll.value.recs.map((r) => r.id) : []))

function stopRoll() {
  clearTimeout(rollTimer)
  if (!roll.value) return
  roll.value = null
  session.setRolling(false)
}
function startRoll(recs: readonly DrawRecord[], replacementOf: string | null, tail: string) {
  const ev = session.event
  if (!ev) return
  const sorted = [...recs].sort((a, b) => a.slot - b.slot)
  const names = ev.people.map((p) => draw.nameText(ev, p))
  const plan = rollPlan(sorted.length, HOST_ROLL)
  roll.value = {
    id: ++rollSeq, recs: sorted, replacementOf, tail, ms: plan.ms, delays: plan.delays,
    reels: sorted.map((r) => reelStrip(names, draw.nameText(ev, r), sorted.length > 1 ? 12 : 16)),
  }
  session.setRolling(true)
  rollTimer = setTimeout(() => finishRoll(true), plan.total)
}
/** 停下來：顯示結果、播報。投影剛打開時不播報（投影自己會說） */
function finishRoll(speak: boolean) {
  const r = roll.value
  if (!r) return
  stopRoll()
  landed.value = true
  const ev = session.event
  if (speak && ev) announce([tx.liveText(ev, r.recs, r.replacementOf), r.tail].filter(Boolean).join(' '))
}

// ── 畫面要的資料（事件是 markRaw，讀 session.rev 才會跟著變） ──────────
const ev = computed(() => { void session.rev; return session.event })
const g = computed(() => session.progress)
const unit = computed(() => (ev.value ? unitOf(ev.value) : 'person'))
const implicit = computed(() => { void session.rev; const e = session.event; return !!e && e.prizes.length === 1 && !!e.prizes[0].implicit })
const st = computed(() => { void session.rev; return ev.value ? primaryState(ev.value, session.perPress) : null })
const info = computed(() => { void session.rev; return ev.value ? progressInfo(ev.value) : null })
const short = computed(() => { void session.rev; return ev.value ? shortNotice(ev.value, session.perPress) : null })
const batch = computed(() => {
  void session.rev
  const e = ev.value
  const p = g.value?.prize
  return e && p ? lastBatch(e, p.id) : []
})
const prizeName = computed(() => tx.prize(g.value?.prize))
const projectorOpen = computed(() => session.ui.projector !== 'closed')

const leftParts = computed(() => {
  const i = info.value
  return i && i.kind !== 'done' ? tx.numParts(`host.progress.left.${i.unit}`, i.left) : null
})
const localText = computed(() => (ev.value ? t(`host.local.${poolKind(ev.value)}`, { n: ev.value.people.length }) : ''))

const primaryLabel = computed(() => {
  const s = st.value
  if (!s) return ''
  switch (s.kind) {
    case 'draw': return s.count > 1 ? t(`host.drawMany.${unit.value}`, { n: s.count }) : t(`host.draw.${unit.value}`)
    case 'next': return t('host.nextTo', { prize: tx.prize(s.next) })
    case 'finish': return t('host.end')
    case 'empty': return t(`host.empty.${ev.value ? poolKind(ev.value) : 'person'}`)
    default: return ''
  }
})

const shortText = computed(() => {
  const s = short.value
  if (!s) return ''
  return t(`host.short.${s.kind}.${s.pool}`, { prize: tx.prize(s.prize), n: s.remaining })
})

const kicker = computed(() => {
  const x = g.value
  if (!x || !x.prize) return ''
  return x.implicit ? t(`host.card.quickKicker.${unit.value}`, { n: session.perPress }) : t('host.card.kicker', { n: x.prizeIndex })
})
const cardLeft = computed(() => {
  const x = g.value
  if (!x || !x.prize) return []
  if (x.quota == null) return [t(`host.card.left.${unit.value}`, { n: x.eligibleCount })]
  if (x.full) return [t('host.card.full')]
  return [
    t(`host.card.need.${unit.value}`, { n: x.remainingQuota ?? 0 }),
    t(`host.card.per.${unit.value}`, { n: Math.min(session.perPress || 1, x.remainingQuota ?? 1) }),
  ]
})
const fullNote = computed(() => {
  const x = g.value
  const e = ev.value
  if (!x || !e || !x.full || !x.prize) return ''
  const next = draw.peekNext(e)
  return next
    ? t('host.card.fullNext', { prize: prizeName.value, n: x.quota ?? x.won, next: tx.prize(next) })
    : t('host.card.fullLast', { prize: prizeName.value, n: x.quota ?? x.won })
})
const extra = (r: DrawRecord) => (ev.value ? draw.extraText(ev.value, r) : '')
const nameOf = (r: DrawRecord) => (ev.value ? draw.nameText(ev.value, r) : '')

// 沒設獎項時的「每按一次抽」
const quick = computed(() => Math.max(1, Math.floor(session.setup.quickCount) || 1))
const quickMax = computed(() => Math.max(1, g.value?.eligibleCount ?? 1))
function setQuick(n: number) {
  if (busy.value) return
  const v = Math.max(1, Math.min(quickMax.value, n))
  if (v !== quick.value) session.setup.quickCount = v
}

const keysHint = computed(() => tx.rich('host.keys.hint'))
const undoTitle = computed(() => (session.undoPreview ? session.undoText(session.undoPreview) : undefined))

// ── 畫面上的短提示（也送給報讀器） ────────────────────────────────────
const notice = ref('')
let noticeTimer: ReturnType<typeof setTimeout> | undefined
function showNotice(text: string) {
  if (!text) return
  notice.value = text
  announce(text)
  clearTimeout(noticeTimer)
  noticeTimer = setTimeout(() => { notice.value = '' }, 6000)
}

// ── 動作 ──────────────────────────────────────────────────────────────
const openAbsentId = ref<string | null>(null)

function onPrimary() {
  if (busy.value || !session.event || !st.value || tooSoon()) return
  const kind = st.value.kind
  if (kind === 'draw') session.drawNext()
  else if (kind === 'next') { holdPress(); doNext() }
  else if (kind === 'finish') session.endEvent()
}
function doNext() {
  const e = session.event
  if (busy.value || !e || !canGoNext(e)) return
  const left = skippedSlots(e)
  const name = tx.prize(draw.current(e))
  session.nextPrize()
  if (left) showNotice(t('host.notice.nextLeft', { prize: name, n: left }))
}
/** 點開獎順序的一列：直接改抽那個獎。焦點移到大按鈕，接著按空白鍵就是抽這個獎（焦點留在列上，空白鍵會按到那一列） */
function onSelect(prizeId: string) {
  if (busy.value || !session.event) return
  openAbsentId.value = null
  const prize = session.selectPrize(prizeId)
  if (!prize) return
  showNotice(t('host.notice.selected', { prize: tx.prize(prize) }))
  nextTick(() => drawBtn.value?.focus())
}
async function doUndo(e?: Event) {
  if (busy.value || !session.event) return
  if (!session.canUndo) { showNotice(t('host.notice.nothingToUndo')); return }
  const undone = await session.askUndo(ui.confirm)
  if (undone) showNotice(session.undoText(undone))
  // 都抽完之後撤銷：大按鈕這時才畫出來。用鍵盤撤的，焦點留在原來的地方
  if (e instanceof MouseEvent && e.detail > 0) setTimeout(focusDraw)
}
function toggleProjector() {
  // 揭曉中也能開投影：主持台直接停在結果（結果早就決定了），投影接著顯示
  if (busy.value) finishRoll(true)
  if (session.ui.projector === 'closed') session.openProjector()
  else session.closeProjector()
}
function endEvent() {
  if (!busy.value) session.endEvent()
}
function openBonus() {
  if (busy.value || !session.event) return
  bonusDialog.value?.open()
}
function onBonus(p: { name: string; quota: number }) {
  const prize = session.insertBonus({ name: p.name, quota: p.quota })
  if (prize) showNotice(t('host.notice.bonusAdded', { prize: tx.prize(prize), n: p.quota }))
}
const bonusAfter = computed(() => {
  void session.rev
  const cur = ev.value ? draw.current(ev.value) : null
  return cur ? tx.prize(cur) : null
})
function onAbsent(p: { id: string; putBack: boolean }) {
  if (busy.value) return
  openAbsentId.value = null
  session.markAbsent(p.id, { putBack: p.putBack, redraw: true })
  // 焦點回到大按鈕（重抽完通常接著抽）；沒有大按鈕時到開獎順序的標題
  nextTick(() => { if (drawBtn.value) drawBtn.value.focus(); else order.value?.focusHeading() })
}
function exportCsv() { session.exportCsv() }

/**
 * 滑鼠或觸控按過主持台的任何一顆鈕，焦點都還給大按鈕：不然接著按空白鍵不是抽，是再撤銷一位、再跳過一個獎、再打開投影
 * （2026-12-24 體驗巡檢）。用鍵盤 Tab 上去按的（detail 是 0）焦點留在鈕上。掛在 capture：投影、加碼獎的視窗打開前焦點就要在大按鈕，
 * 關掉時才會還給它
 */
let byPointer = false
function focusDraw() {
  const b = drawBtn.value
  if (b && !b.disabled && document.activeElement !== b && !document.querySelector('dialog:modal')) b.focus({ preventScroll: true })
}
function onAnyClick(e: MouseEvent) {
  const b = (e.target as Element | null)?.closest('button')
  if (!b || b === drawBtn.value) return
  // 得獎名單的不在場選單：打開時焦點在選單裡，收起來（取消、再按一次）才還給大按鈕
  if (b.closest('.lt-host__winlist')) { inWinlist = e.detail > 0; return }
  if (b.closest('dialog')) { byPointer ||= e.detail > 0; return }
  byPointer = e.detail > 0
  if (!byPointer) return
  focusDraw()
  setTimeout(focusDraw) // 都抽完之後插入加碼獎這類：動作做完、畫面更新之後，大按鈕才畫出來
}
/** 按鈕自己的動作做完之後（bubble）：不在場選單收起來了，焦點才還給大按鈕。不用計時器：馬上按 Esc 的話會晚到，把焦點從那一列帶走 */
let inWinlist = false
function afterClick() {
  if (inWinlist && !openAbsentId.value) void nextTick(focusDraw)
  inWinlist = false
}
/** 加碼獎視窗關掉：都抽完時打開的，大按鈕這時才有 */
function onBonusClosed() { if (byPointer) focusDraw() }

// ── 事件 ──────────────────────────────────────────────────────────────
useSessionEvent('changed', (p: ChangedPayload) => {
  if (!session.ui.hostOpen) return
  stopRoll()
  landed.value = false
  if (p.action === 'undo' || p.action === 'nextPrize' || p.action === 'selectPrize' || p.action === 'sync') openAbsentId.value = null
  if (projectorOpen.value) return // 投影開著：投影自己播動畫、自己播報
  const drew = (p.action === 'draw' || p.action === 'markAbsent') && p.records.length > 0
  const replacementOf = p.action === 'markAbsent' && p.absent ? draw.nameText(p.event, p.absent) : null
  const tail = p.short ? tx.shortLive(p.event, p.action === 'markAbsent') : ''
  if (drew && !prefersReducedMotion()) { startRoll(p.records, replacementOf, tail); return }
  const text = [drew ? tx.liveText(p.event, p.records, replacementOf) : '', tail].filter(Boolean).join(' ')
  if (text) announce(text)
})
useSessionEvent('reset', () => { stopRoll(); openAbsentId.value = null })

// 投影打開了：主持台的動畫直接停在結果（不播報，投影會說）
watch(() => session.ui.projector, (k) => { if (k !== 'closed') finishRoll(false) })

// 打開主持台：焦點到標題（鍵盤使用者從這裡開始）。捲動交給首頁（LotteryHome 開主持台時把工具卡捲進畫面），這裡不再捲一次
const visible = computed(() => !!session.event && session.ui.hostOpen)
watch(visible, (open) => {
  if (!open) { stopRoll(); openAbsentId.value = null; return }
  nextTick(() => {
    if (session.ui.projector === 'closed') headingEl.value?.focus({ preventScroll: true })
  })
}, { immediate: true })

onBeforeUnmount(() => {
  stopRoll()
  clearTimeout(noticeTimer)
})

useHotkeys({
  ' ': onPrimary,
  Enter: onPrimary,
  n: () => { if (session.event && canGoNext(session.event)) doNext() },
  z: doUndo,
  p: toggleProjector,
}, {
  root: () => rootEl.value,
  enabled: () => visible.value && session.ui.projector === 'closed',
  lettersNeedFocus: true,
})
</script>

<template>
  <section
    v-if="visible && ev && g"
    ref="root"
    class="lt-host"
    :class="{ 'is-rolling': busy }"
    tabindex="-1"
    aria-labelledby="lt-host-h"
    @click.capture="onAnyClick" @click="afterClick"
  >
    <!-- 標題列：開獎中、活動名稱、名單只在這台裝置 -->
    <div class="lt-host__top">
      <h2 id="lt-host-h" ref="heading" class="lt-host__h" tabindex="-1">{{ t('host.label') }}</h2>
      <span class="lt-host__pill">{{ t('host.status') }}</span>
      <span v-if="ev.title" class="lt-host__evtitle">{{ ev.title }}</span>
      <span class="lt-host__local"><HostIcon name="lock" :size="16" />{{ localText }}</span>
    </div>

    <!-- 進度 -->
    <div class="lt-host__progress">
      <div class="lt-host__progress-row">
        <p v-if="info" class="lt-host__summary">
          <template v-if="info.kind === 'done'">
            <span v-if="info.onlyImplicit">{{ t('host.progress.total', { n: info.totalWon }) }}</span>
            <template v-else>
              <span>{{ t('host.progress.done', { n: info.prizeCount }) }}</span>
              <span class="lt-host__part">{{ t('host.progress.total', { n: info.totalWon }) }}</span>
            </template>
          </template>
          <template v-else>
            <template v-if="info.kind === 'prize'">
              <span>{{ t('host.progress.prize', { index: info.index, count: info.count }) }}</span>
              <span class="lt-host__part">{{ t('host.progress.prizeWon', { prize: tx.prize(info.prize), won: info.won, quota: info.quota ?? 0 }) }}</span>
            </template>
            <span v-else>{{ t('host.progress.quickWon', { n: info.won }) }}</span>
            <span v-if="leftParts" class="lt-host__part">{{ leftParts.pre }}<span class="lt-host__em">{{ leftParts.num }}</span>{{ leftParts.post }}</span>
          </template>
        </p>
        <div class="lt-host__progress-actions">
          <button
            type="button"
            class="b3d-lite lt-btn-sm"
            data-lt-host-projector
            aria-keyshortcuts="P"
            @click="toggleProjector"
          >
            <HostIcon name="present" />{{ t('host.projector') }}<kbd class="lt-kbd">{{ t('host.keys.p') }}</kbd>
          </button>
          <button type="button" class="b3d-lite lt-btn-sm" :aria-disabled="busy || undefined" @click="endEvent">
            <HostIcon name="flag" />{{ t('host.end') }}
          </button>
        </div>
      </div>
      <div v-if="shortText" class="lt-note lt-note--warn lt-host__short">
        <HostIcon name="warning" /><span>{{ shortText }}</span>
      </div>
    </div>

    <div class="lt-host__cols">
      <!-- 中間：目前獎項與揭曉 -->
      <div class="lt-host__center">
        <div v-if="g.done" class="lt-host__finished">
          <div class="lt-host__finished-text">
            <h3 class="lt-host__finished-title">{{ g.onlyImplicit ? t('host.finished.titleQuick') : t('host.finished.title', { n: g.prizeCount }) }}</h3>
            <p class="lt-host__finished-body">{{ t('host.finished.body', { n: g.totalWon }) }}</p>
            <div class="lt-host__finished-actions">
              <button type="button" class="b3d" @click="session.endEvent()"><HostIcon name="flag" />{{ t('host.finished.results') }}</button>
              <button type="button" class="b3d-lite" @click="exportCsv"><HostIcon name="download" />{{ t('tool.common.csv') }}</button>
              <CopyButton :text="() => session.resultText()" :label="t('host.finished.copy')" />
            </div>
          </div>
        </div>

        <div v-else-if="g.prize" :class="['lt-host__prize', g.full && 'is-full']" :style="toneStyle(g.prize.color)">
          <div class="lt-host__prize-head">
            <span class="lt-host__prize-icon" aria-hidden="true"><HostIcon name="gift" :size="26" /></span>
            <div class="lt-host__prize-titles">
              <span class="lt-host__kicker">
                {{ kicker }}<span v-if="g.prize.bonus" class="lt-host__badge lt-host__badge--tone">{{ t('host.card.bonus') }}</span>
              </span>
              <h3 class="lt-host__prize-name">{{ prizeName }}</h3>
            </div>
            <div class="lt-host__prize-nums">
              <span class="lt-host__prize-count">
                <template v-if="g.quota == null">{{ tx.n(g.won) }}<span class="lt-host__unit">{{ t(`host.card.unitOpen.${unit}`, { n: g.won }) }}</span></template>
                <template v-else>{{ t('host.card.count', { won: g.won, quota: g.quota }) }}<span class="lt-host__unit">{{ t('host.card.unit', { n: g.quota }) }}</span></template>
              </span>
              <span class="lt-host__prize-left">
                <template v-for="(s, i) in cardLeft" :key="i"><span v-if="i" class="lt-host__sep" />{{ s }}</template>
              </span>
            </div>
          </div>

          <div
            :class="['lt-host__reveal', !reduced && 'is-motion', (roll ? roll.recs.length : batch.length) > 1 && 'is-multi', landed && 'is-landed', !roll && !batch.length && 'is-idle']"
          >
            <!-- 滾動中 -->
            <template v-if="roll">
              <span class="lt-host__meta">
                <span class="lt-host__rolling-k">{{ roll.recs.length > 1 ? t(`host.reveal.rollingMany.${unit}`, { n: roll.recs.length }) : t('host.reveal.rolling') }}</span>
                <span v-if="roll.replacementOf" class="lt-host__badge lt-host__badge--blue">{{ t('host.reveal.replaced') }}</span>
              </span>
              <template v-if="roll.recs.length === 1">
                <RevealReel :key="`${roll.id}-0`" class="lt-host__reel" :names="roll.reels[0]" :ms="roll.ms" :delay="roll.delays[0]" />
                <span class="lt-host__extra is-wait" aria-hidden="true" />
              </template>
              <ul v-else class="lt-host__multi" aria-hidden="true">
                <li v-for="(r, i) in roll.recs" :key="`${roll.id}-${r.id}`" class="lt-host__multi-cell">
                  <span class="lt-host__multi-slot">{{ r.slot }}</span>
                  <RevealReel class="lt-host__reel lt-host__reel--cell" :names="roll.reels[i]" :ms="roll.ms" :delay="roll.delays[i]" />
                </li>
              </ul>
            </template>

            <!-- 結果 -->
            <template v-else-if="batch.length">
              <span class="lt-host__meta">
                <span v-if="reduced" class="lt-host__direct">{{ t('host.reveal.direct') }}</span>
                <span class="lt-host__mono">{{ tx.time(batch[0].at) }}</span>
                <span>{{ batch.length > 1 ? t(`host.reveal.many.${unit}`, { n: batch.length }) : t(`host.reveal.slot.${unit}`, { n: batch[0].slot }) }}</span>
                <span v-if="batch.length === 1 && batch[0].replaces" class="lt-host__badge lt-host__badge--blue">{{ t('host.reveal.replaced') }}</span>
              </span>
              <template v-if="batch.length === 1">
                <span class="lt-host__name" :style="tx.fit(nameOf(batch[0]))">{{ nameOf(batch[0]) }}</span>
                <span v-if="extra(batch[0])" class="lt-host__extra">{{ extra(batch[0]) }}</span>
              </template>
              <ul v-else class="lt-host__multi" :tabindex="batch.length > 4 ? 0 : undefined" @keydown.space.stop>
                <li v-for="r in batch" :key="r.id" class="lt-host__multi-cell">
                  <span class="lt-host__multi-slot">{{ r.slot }}</span>
                  <span class="lt-host__multi-name" :style="tx.fit(nameOf(r))">{{ nameOf(r) }}</span>
                  <span v-if="extra(r)" class="lt-host__multi-extra">{{ extra(r) }}</span>
                </li>
              </ul>
            </template>

            <!-- 還沒抽 -->
            <template v-else>
              <span class="lt-host__idle-k">{{ g.won ? t('host.reveal.again') : t('host.reveal.ready') }}</span>
              <span class="lt-host__idle-name" :style="tx.fit(prizeName, 0.02)">{{ prizeName }}</span>
              <span class="lt-host__idle-sub">{{ t(`host.reveal.idleHint.${unit}`, { button: primaryLabel }) }}</span>
            </template>
          </div>

          <p v-if="fullNote && !roll" class="lt-host__fullnote"><HostIcon name="check-circle" /><span>{{ fullNote }}</span></p>
        </div>

        <!-- 沒設獎項：每按一次抽幾位 -->
        <div v-if="g.implicit && !g.done" class="lt-host__count">
          <span id="lt-host-count-l" class="lt-host__count-label">{{ t('host.stepper.label') }}</span>
          <div class="lt-host__stepper" role="group" aria-labelledby="lt-host-count-l">
            <button type="button" class="lt-host__iconbtn" :aria-label="t(`host.stepper.less.${unit}`)" :disabled="quick <= 1" @click="setQuick(quick - 1)"><HostIcon name="minus" /></button>
            <span class="lt-host__stepper-value">{{ tx.n(quick) }}<span class="lt-host__unit">{{ t(`host.stepper.unit.${unit}`, { n: quick }) }}</span></span>
            <button type="button" class="lt-host__iconbtn" :aria-label="t(`host.stepper.more.${unit}`)" :disabled="quick >= quickMax" @click="setQuick(quick + 1)"><HostIcon name="plus" /></button>
          </div>
        </div>

        <button
          v-if="st && st.kind !== 'done'"
          ref="drawBtn"
          type="button"
          class="b3d lt-host__draw"
          :disabled="st.kind === 'empty'"
          :aria-disabled="busy || undefined"
          aria-keyshortcuts="Space Enter"
          @click="onPrimary"
        >
          <span>{{ primaryLabel }}</span><kbd class="lt-kbd lt-kbd--on">{{ t('host.keys.space') }}</kbd>
        </button>

        <div class="lt-host__actions">
          <button
            v-if="!implicit"
            type="button"
            class="b3d-lite"
            :disabled="!canGoNext(ev)"
            :aria-disabled="busy || undefined"
            aria-keyshortcuts="N"
            @click="doNext"
          >
            {{ t('host.actions.next') }}<kbd class="lt-kbd">{{ t('host.keys.n') }}</kbd>
          </button>
          <button v-if="!implicit" type="button" class="b3d-lite" :aria-disabled="busy || undefined" @click="openBonus">
            <HostIcon name="plus-circle" />{{ t('host.actions.bonus') }}
          </button>
          <button
            type="button"
            class="b3d-lite"
            :disabled="!session.canUndo"
            :aria-disabled="busy || undefined"
            :title="undoTitle"
            aria-keyshortcuts="Z"
            @click="doUndo"
          >
            {{ t('host.actions.undo') }}<kbd class="lt-kbd">{{ t('host.keys.z') }}</kbd>
          </button>
        </div>

        <p v-if="notice" class="lt-host__notice">{{ notice }}</p>
        <p v-if="session.storageBlocked" class="lt-host__notice is-warn" role="status">{{ t('tool.storage.blocked') }}</p>

        <p class="lt-host__keys">
          <HostIcon name="keyboard" :size="16" />
          <span>
            <template v-for="(part, i) in keysHint" :key="i">
              <kbd v-if="part.key" class="lt-kbd">{{ t(`host.keys.${part.key}`) }}</kbd>
              <template v-else>{{ part.text }}</template>
            </template>
          </span>
        </p>
      </div>

      <HostOrder
        ref="order"
        v-model:openId="openAbsentId"
        :event="ev"
        :rev="session.rev"
        :hidden="hiddenIds"
        :busy="busy"
        @absent="onAbsent"
        @select="onSelect"
      />
    </div>

    <BonusDialog ref="bonus" :after="bonusAfter" :placeholder="session.strings.bonusPrize" @submit="onBonus" @closed="onBonusClosed" />
  </section>
</template>

<style>
@layer cs.components {
  .lt-host { display: flex; flex-direction: column; gap: 24px; min-width: 0; }
  .lt-host:focus { outline: none; }

  /* 鍵帽 */
  .lt-kbd {
    display: inline-flex; align-items: center; justify-content: center; min-inline-size: 1.8em; margin-inline-start: 4px; padding: 0 6px;
    border: 2px solid var(--cs-line-2); border-radius: 6px; background: var(--cs-bg); color: var(--cs-text-2);
    font-family: var(--cs-font-mono); font-size: 12px; font-weight: 700; line-height: 1.6; white-space: nowrap;
  }
  .lt-kbd--on { border-color: rgb(255 255 255 / .55); background: transparent; color: inherit; }

  /* 標題列 */
  .lt-host__top { display: flex; flex-wrap: wrap; align-items: center; gap: 8px 14px; }
  .lt-host__h { margin: 0; font-size: 22px; line-height: 1.3; font-weight: 900; }
  .lt-host__h:focus { outline: none; }
  .lt-host__h:focus-visible { outline: var(--cs-size-focus-ring) solid var(--cs-primary); outline-offset: var(--cs-size-focus-offset); }
  .lt-host__pill {
    display: inline-flex; align-items: center; min-block-size: 28px; padding: 0 12px; border-radius: var(--cs-radius-pill);
    background: var(--cs-green-50); color: var(--cs-green-700); font-size: 14px; font-weight: 700;
  }
  .lt-host__evtitle { font-size: 16px; font-weight: 700; color: var(--cs-text-2); overflow-wrap: anywhere; }
  .lt-host__local { margin-inline-start: auto; display: inline-flex; align-items: center; gap: 6px; color: var(--cs-text-2); font-size: 14px; }
  .lt-host__local svg { flex: none; color: var(--cs-green-500); }

  /* 進度 */
  .lt-host__progress { display: flex; flex-direction: column; gap: 14px; min-width: 0; }
  .lt-host__progress-row { display: flex; flex-wrap: wrap; align-items: center; gap: 12px 20px; }
  .lt-host__summary { margin: 0; display: flex; flex-wrap: wrap; align-items: baseline; gap: 4px 0; font-size: 22px; line-height: 1.4; font-weight: 800; color: var(--cs-text); min-width: 0; }
  .lt-host__part::before { content: '·'; content: '·' / ''; margin-inline: 12px; color: var(--cs-gray-600); }
  .lt-host__em { color: var(--cs-link); }
  .lt-host__progress-actions { margin-inline-start: auto; display: flex; flex-wrap: wrap; gap: 10px; padding-block-end: var(--cs-shadow-depth); }
  .lt-host__bonus-tag {
    display: inline-flex; align-items: center; margin-inline-end: 4px; padding: 0 6px; border-radius: var(--cs-radius-pill);
    background: var(--cs-yellow-100); color: var(--cs-yellow-800); font-size: 12px; line-height: 1.6; font-weight: 700; white-space: nowrap; vertical-align: 1px;
  }
  .lt-host__short { display: flex; gap: 8px; align-items: flex-start; font-weight: 700; }
  .lt-host__short svg { flex: none; margin-block-start: 3px; color: var(--cs-yellow-800); }

  /* 兩欄：中間、開獎順序 */
  .lt-host__cols { display: flex; flex-wrap: wrap; align-items: flex-start; gap: 20px; min-width: 0; }
  .lt-host__center { flex: 999 1 480px; min-width: 0; display: flex; flex-direction: column; gap: 18px; }

  /* 目前獎項卡 */
  .lt-host__prize {
    display: flex; flex-direction: column; gap: 16px; min-width: 0; padding: 20px;
    border: 2px solid var(--lt-tone-line, var(--cs-blue-200)); border-radius: var(--cs-radius-card); background: var(--lt-tone-soft, var(--cs-blue-50));
  }
  .lt-host__prize-head { display: flex; flex-wrap: wrap; align-items: center; gap: 14px; }
  .lt-host__prize-icon {
    display: flex; align-items: center; justify-content: center; inline-size: 52px; block-size: 52px; flex: none; border-radius: 16px;
    background: var(--lt-tone, var(--cs-primary)); color: var(--lt-tone-ink, #fff); box-shadow: 0 4px 0 var(--lt-tone-edge, var(--cs-blue-600));
  }
  .lt-host__prize-titles { flex: 1 1 auto; min-width: 0; display: flex; flex-direction: column; gap: 2px; }
  .lt-host__kicker { display: flex; flex-wrap: wrap; align-items: center; gap: 4px 8px; font-size: 13px; font-weight: 700; color: var(--lt-tone-text, var(--cs-link)); }
  .lt-host__prize-name { margin: 0; font-size: 40px; line-height: 1.1; font-weight: 900; color: var(--lt-tone-text, var(--cs-link)); overflow-wrap: anywhere; }
  .lt-host__prize-nums { margin-inline-start: auto; display: flex; flex-direction: column; align-items: flex-end; gap: 2px; text-align: end; }
  .lt-host__prize-count { font-family: var(--cs-font-mono); font-size: 30px; line-height: 1.15; font-weight: 700; color: var(--cs-text); white-space: nowrap; }
  .lt-host__unit { margin-inline-start: 4px; font-family: var(--cs-font-sans); font-size: 15px; font-weight: 500; color: var(--cs-text-2); }
  .lt-host__prize-left { font-size: 13px; font-weight: 700; color: var(--lt-tone-text, var(--cs-link)); }
  .lt-host__sep::before { content: '·'; content: '·' / ''; margin-inline: 6px; }

  .lt-host__badge {
    display: inline-flex; align-items: center; padding: 0 8px; border-radius: var(--cs-radius-pill); font-size: 12px; line-height: 1.7; font-weight: 700; white-space: nowrap;
  }
  .lt-host__badge--tone { background: var(--cs-bg); color: var(--lt-tone-text, var(--cs-link)); border: 1px solid var(--lt-tone-line, var(--cs-blue-200)); }
  .lt-host__badge--blue { background: var(--cs-blue-100); color: var(--cs-blue-800); }
  .lt-host__badge--red { background: var(--cs-red-100); color: var(--cs-red-800); }

  /* 揭曉框：拉滿寬度，旁邊不放角色（站長 2026-12-03） */
  .lt-host__reveal {
    --lt-host-name-max: 76px;
    position: relative; min-width: 0; min-block-size: 176px; padding: 14px 28px;
    display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 4px; text-align: center;
    border: 2px solid var(--lt-tone-line, var(--cs-blue-200)); border-radius: var(--cs-radius-panel); background: var(--cs-bg); container-type: inline-size;
  }
  .lt-host__reveal.is-motion::before, .lt-host__reveal.is-motion::after {
    content: ''; position: absolute; inset-block-start: 50%; margin-block-start: -11px; inline-size: 0; block-size: 0;
    border-block: 11px solid transparent;
  }
  .lt-host__reveal.is-motion::before { inset-inline-start: 0; border-inline-start: 13px solid var(--lt-tone, var(--cs-primary)); }
  .lt-host__reveal.is-motion::after { inset-inline-end: 0; border-inline-end: 13px solid var(--lt-tone, var(--cs-primary)); }
  .lt-host__reveal.is-multi { padding: 14px 20px; }
  .lt-host__meta { display: inline-flex; flex-wrap: wrap; justify-content: center; align-items: center; gap: 4px 8px; font-size: 13px; color: var(--cs-text-2); }
  .lt-host__mono { font-family: var(--cs-font-mono); }
  .lt-host__direct { padding: 2px 10px; border-radius: var(--cs-radius-pill); background: var(--lt-tone-soft, var(--cs-blue-50)); color: var(--lt-tone-text, var(--cs-link)); font-weight: 700; }
  .lt-host__rolling-k { font-weight: 700; letter-spacing: .1em; color: var(--lt-tone-text, var(--cs-link)); }
  .lt-host__name {
    max-inline-size: 100%; font-size: clamp(22px, calc((100cqi - 4px) / var(--lt-len, 3)), var(--lt-host-name-max));
    line-height: 1.12; font-weight: 900; letter-spacing: .04em; color: var(--cs-text); overflow-wrap: anywhere;
  }
  .lt-host__extra { min-block-size: 30px; font-size: 20px; line-height: 1.5; font-weight: 700; color: var(--cs-text-2); overflow-wrap: anywhere; }
  .lt-host__extra.is-wait { visibility: hidden; }
  .lt-host__reveal.is-landed .lt-host__extra, .lt-host__reveal.is-landed .lt-host__meta, .lt-host__reveal.is-landed .lt-host__multi-extra { animation: lt-host-pop .35s ease-out both; }
  .lt-host__reveal.is-landed .lt-host__name { animation: lt-host-land .3s ease-out both; }
  @keyframes lt-host-pop { from { opacity: 0; transform: scale(.9); } to { opacity: 1; transform: scale(1); } }
  @keyframes lt-host-land { from { transform: scale(1.06); } to { transform: scale(1); } }
  .lt-host__idle-k { font-size: 15px; font-weight: 800; letter-spacing: .2em; color: var(--lt-tone-text, var(--cs-link)); }
  .lt-host__idle-name {
    max-inline-size: 100%; font-size: clamp(22px, calc((100cqi - 4px) / var(--lt-len, 3)), 56px);
    line-height: 1.15; font-weight: 900; color: var(--lt-tone-text, var(--cs-link)); overflow-wrap: anywhere;
  }
  .lt-host__idle-sub { font-size: 14px; color: var(--cs-text-2); }

  /* 滾動的名字條（RevealReel） */
  .lt-reel.lt-host__reel { --lt-reel-max: var(--lt-host-name-max); --lt-reel-h: calc(var(--lt-host-name-max) * 1.12); --lt-reel-min: 16px; color: var(--cs-text); }
  .lt-reel.lt-host__reel--cell { --lt-reel-max: 30px; --lt-reel-h: 34px; --lt-reel-min: 14px; }

  /* 一次好幾位 */
  /* 一次抽幾十位時格子區自己捲動，下面的大按鈕才不用捲很遠 */
  .lt-host__multi { box-sizing: border-box; max-block-size: min(60vh, 440px); overflow-y: auto; overscroll-behavior: contain; inline-size: 100%; margin: 4px 0 0; padding: 0; list-style: none; display: grid; grid-template-columns: repeat(auto-fill, minmax(min(150px, 100%), 1fr)); gap: 8px; }
  .lt-host__multi-cell {
    position: relative; min-width: 0; min-block-size: 64px; padding: 18px 12px 8px; container-type: inline-size;
    display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 2px;
    border: 2px solid var(--lt-tone-line, var(--cs-blue-200)); border-radius: 12px; background: var(--lt-tone-soft, var(--cs-blue-50));
  }
  .lt-host__multi-slot { position: absolute; inset-block-start: 3px; inset-inline-start: 8px; font-family: var(--cs-font-en); font-size: 13px; font-weight: 800; color: var(--lt-tone-text, var(--cs-link)); }
  .lt-host__multi-name { max-inline-size: 100%; font-size: clamp(14px, calc((100cqi - 8px) / var(--lt-len, 3)), 30px); line-height: 1.2; font-weight: 900; letter-spacing: .04em; color: var(--cs-text); overflow-wrap: anywhere; }
  .lt-host__multi-extra { font-size: 13px; color: var(--cs-text-2); }

  .lt-host__fullnote {
    margin: 0; display: flex; align-items: flex-start; gap: 8px; padding: 10px 14px;
    border: 2px solid var(--lt-tone-line, var(--cs-blue-200)); border-radius: 12px; background: var(--cs-bg);
    font-size: 15px; line-height: 1.6; font-weight: 700; color: var(--cs-text);
  }
  .lt-host__fullnote svg { flex: none; margin-block-start: 3px; color: var(--cs-green-500); }

  /* 沒設獎項的「每按一次抽」 */
  .lt-host__count { display: flex; flex-wrap: wrap; align-items: center; gap: 8px 14px; }
  .lt-host__count-label { font-size: 14px; font-weight: 700; color: var(--cs-text-2); }
  .lt-host__stepper { display: inline-flex; align-items: center; gap: 8px; }
  .lt-host__stepper-value { min-inline-size: 3em; text-align: center; font-family: var(--cs-font-mono); font-size: 20px; font-weight: 700; }
  .lt-host__iconbtn {
    display: inline-flex; align-items: center; justify-content: center; inline-size: var(--cs-size-tap); block-size: var(--cs-size-tap); flex: none; padding: 0;
    border: var(--cs-size-border) solid var(--cs-line-2); border-radius: var(--cs-radius-input); background: var(--cs-bg); color: var(--cs-text); cursor: pointer;
  }
  .lt-host__iconbtn:hover { background: var(--cs-soft); }
  .lt-host__iconbtn:disabled { opacity: .45; cursor: not-allowed; }

  /* 大按鈕與其他動作 */
  .b3d.lt-host__draw { inline-size: 100%; min-block-size: 64px; font-size: 22px; }
  .b3d.lt-host__draw[aria-disabled='true'] { opacity: .55; cursor: progress; }
  .b3d.lt-host__draw:disabled { --face: var(--cs-gray-200); --edge: var(--cs-gray-300); --on: var(--cs-gray-700); --hover: var(--cs-gray-200); cursor: not-allowed; }
  .lt-host__actions { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(150px, 100%), 1fr)); gap: 10px; padding-block-end: var(--cs-shadow-depth); }
  .lt-host__actions .b3d-lite { padding-inline: 10px; }
  .lt-host [aria-disabled='true']:not(.lt-host__draw) { opacity: .6; cursor: progress; }
  .lt-host button:disabled:not(.lt-host__draw):not(.lt-host__iconbtn) { opacity: .5; cursor: not-allowed; }
  .lt-host__notice { margin: 0; padding: 10px 14px; border-radius: var(--cs-radius-callout); background: var(--cs-soft); font-size: 15px; font-weight: 700; line-height: 1.6; }
  .lt-host__notice.is-warn { background: var(--cs-yellow-100); color: var(--cs-yellow-800); }
  .lt-host__keys { margin: 0; display: flex; align-items: flex-start; gap: 8px; color: var(--cs-text-2); font-size: 13px; line-height: 2; }
  .lt-host__keys > svg { flex: none; margin-block-start: 6px; }
  .lt-host__keys .lt-kbd { margin-inline: 2px; }

  /* 開獎順序（含目前那個獎的得獎者，HostOrder、HostWinList） */
  .lt-host__order {
    flex: 1 1 300px; min-width: 0; display: flex; flex-direction: column; gap: 10px; padding: 16px;
    border: 2px solid var(--cs-line); border-radius: var(--cs-radius-panel);
  }
  .lt-host__order-head { display: flex; flex-wrap: wrap; align-items: baseline; gap: 4px 10px; }
  .lt-host__h3 { margin: 0; min-width: 0; font-size: 17px; line-height: 1.4; font-weight: 800; overflow-wrap: anywhere; }
  .lt-host__h3:focus { outline: none; }
  .lt-host__h3:focus-visible { outline: var(--cs-size-focus-ring) solid var(--cs-primary); outline-offset: var(--cs-size-focus-offset); }
  .lt-host__order-total { margin-inline-start: auto; font-size: 14px; font-weight: 700; color: var(--cs-text-2); }
  .lt-host__order-hint { margin: 0; font-size: 13px; line-height: 1.6; color: var(--cs-text-2); }
  .lt-host__order-list { display: flex; flex-direction: column; gap: 6px; margin: 0; padding: 0; list-style: none; }
  .lt-host__order-item { display: flex; flex-direction: column; min-width: 0; border: 2px solid var(--cs-line); border-radius: 14px; background: var(--cs-bg); }
  .lt-host__order-item.is-current { border-color: var(--lt-tone-line, var(--cs-blue-200)); background: var(--lt-tone-soft, var(--cs-blue-50)); }
  .lt-host__order-row {
    display: flex; align-items: center; gap: 8px; inline-size: 100%; min-block-size: var(--cs-size-tap); padding: 8px 12px;
    border: 0; border-radius: 12px; background: transparent; color: var(--cs-text); font: inherit; font-size: 15px; font-weight: 700; text-align: start; cursor: pointer;
  }
  .lt-host__order-row:hover { background: var(--cs-soft); }
  .lt-host__order-item.is-current .lt-host__order-row { cursor: default; }
  .lt-host__order-item.is-current .lt-host__order-row:hover { background: transparent; }
  .lt-host__order-row[aria-disabled='true'] { cursor: not-allowed; }
  .lt-host__order-row[aria-disabled='true']:hover { background: transparent; }
  .lt-host__order-mark { display: inline-flex; align-items: center; justify-content: center; inline-size: 18px; flex: none; color: var(--cs-green-500); }
  .lt-host__dot { inline-size: 12px; block-size: 12px; flex: none; border-radius: 50%; background: var(--lt-tone, var(--cs-primary)); }
  .lt-host__order-name { flex: 1; min-width: 0; overflow-wrap: anywhere; }
  .lt-host__order-n { flex: none; font-size: 13px; color: var(--cs-text-2); }
  .lt-host__order-item.is-current .lt-host__order-name, .lt-host__order-item.is-current .lt-host__order-n { font-weight: 800; color: var(--lt-tone-text, var(--cs-link)); }
  .lt-host__order-item.is-done .lt-host__order-name { color: var(--cs-text-2); }

  /* 目前那個獎的得獎者 */
  .lt-host__winlist { margin: 0; padding: 0 12px 4px; list-style: none; display: flex; flex-direction: column; min-width: 0; }
  @media (min-width: 640px) {
    .lt-host__winlist { max-block-size: 420px; overflow-y: auto; overscroll-behavior: contain; }
  }
  .lt-host__win { display: flex; flex-direction: column; gap: 10px; padding-block: 8px; border-block-start: 2px solid var(--lt-tone-line, var(--cs-gray-100)); }
  .lt-host__win-row { display: flex; align-items: center; gap: 10px; }
  .lt-host__win-text { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 2px; }
  .lt-host__win-line { display: flex; flex-wrap: wrap; align-items: center; gap: 4px 6px; }
  .lt-host__win-name { font-size: 16px; font-weight: 700; overflow-wrap: anywhere; }
  .lt-host__win-extra { font-size: 13px; color: var(--cs-text-2); }
  .lt-host__win-note { font-size: 12px; color: var(--cs-text-2); }
  .lt-host__win.is-absent .lt-host__win-text, .lt-host__win.is-absent .lt-host__win-extra, .lt-host__win.is-absent .lt-host__win-note { color: var(--cs-gray-600); }
  .lt-host__absent-btn {
    flex: none; min-block-size: var(--cs-size-tap); padding: 0 12px; white-space: nowrap; cursor: pointer;
    border: 2px solid var(--cs-gray-300); border-radius: 12px; background: var(--cs-bg); color: var(--cs-text-2); font: inherit; font-size: 14px; font-weight: 700;
  }
  .lt-host__absent-btn:hover { border-color: var(--cs-gray-400); color: var(--cs-text); }
  .lt-host__absent-btn.is-open { border-color: var(--cs-primary); background: var(--cs-blue-50); color: var(--cs-blue-800); }
  .lt-host__absent-menu { display: flex; flex-direction: column; gap: 4px; padding: 12px 14px; border: 2px solid var(--cs-gray-300); border-radius: 14px; background: var(--cs-gray-100); }
  .lt-host__absent-title { font-size: 14px; font-weight: 800; overflow-wrap: anywhere; }
  .lt-host__choice { display: flex; align-items: flex-start; gap: 10px; min-block-size: var(--cs-size-tap); padding-block: 6px; cursor: pointer; }
  .lt-host__choice input { inline-size: 20px; block-size: 20px; flex: none; margin: 2px 0 0; accent-color: var(--cs-primary); }
  .lt-host__choice-text { display: flex; flex-direction: column; }
  .lt-host__choice-title { font-size: 15px; font-weight: 700; }
  .lt-host__choice-desc { font-size: 13px; color: var(--cs-text-2); }
  .lt-host__absent-actions { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; padding-block: 6px var(--cs-shadow-depth); }
  .lt-host__textbtn {
    min-block-size: var(--cs-size-tap); padding: 0 12px; border: 0; border-radius: var(--cs-radius-input); background: transparent;
    color: var(--cs-link); font: inherit; font-size: 15px; font-weight: 700; cursor: pointer;
  }
  .lt-host__textbtn:hover { background: var(--cs-soft); }

  /* 全部抽完 */
  .lt-host__finished {
    display: flex; flex-wrap: wrap; align-items: center; gap: 20px; padding: 24px;
    border: 2px solid var(--cs-green-200); border-radius: var(--cs-radius-card); background: var(--cs-green-50);
  }
  .lt-host__finished-text { flex: 1 1 280px; min-width: 0; display: flex; flex-direction: column; gap: 8px; }
  .lt-host__finished-title { margin: 0; font-size: 30px; line-height: 1.25; font-weight: 900; color: var(--cs-green-800); }
  .lt-host__finished-body { margin: 0; font-size: 15px; line-height: 1.7; }
  .lt-host__finished-actions { display: flex; flex-wrap: wrap; gap: 10px; padding-block: 6px var(--cs-shadow-depth); }

  /* 插入加碼獎 */
  .lt-host-dialog {
    inline-size: min(440px, calc(100vw - 32px)); max-block-size: calc(100dvh - 32px); padding: 0; overflow: auto;
    border: var(--cs-size-border) solid var(--cs-line); border-radius: var(--cs-radius-card); background: var(--cs-bg); color: var(--cs-text);
    box-shadow: var(--cs-shadow-card);
  }
  .lt-host-dialog::backdrop { background: rgb(3 22 51 / .45); }
  .lt-host-dialog__form { display: flex; flex-direction: column; gap: 16px; padding: 24px; }
  .lt-host-dialog__h { margin: 0; font-size: 20px; font-weight: 900; }
  .lt-host-dialog__quota { display: flex; align-items: center; gap: 8px; }
  .lt-host-dialog__quota-in { inline-size: 110px; text-align: center; font-family: var(--cs-font-mono); font-weight: 700; }
  .lt-host-dialog__unit { color: var(--cs-text-2); font-size: 15px; }
  .lt-host-dialog__hint { margin: 0; color: var(--cs-text-2); font-size: 14px; line-height: 1.6; }
  .lt-host-dialog__err { margin: 0; color: var(--cs-red-600); font-size: 14px; font-weight: 700; }
  .lt-host-dialog__err:empty { display: none; }
  .lt-host-dialog__actions { display: flex; flex-wrap: wrap; justify-content: flex-end; gap: 10px; padding-block-end: var(--cs-shadow-depth); }

  /* 手機 */
  @media (max-width: 639px) {
    .lt-host { gap: 16px; }
    .lt-host__local { margin-inline-start: 0; inline-size: 100%; }
    .lt-host__summary { font-size: 18px; }
    .lt-host__part::before { margin-inline: 8px; }
    .lt-host__progress-actions { margin-inline-start: 0; inline-size: 100%; }
    .lt-host__progress-actions .b3d-lite { flex: 1 1 auto; }
    .lt-host__prize { padding: 16px; gap: 14px; }
    .lt-host__prize-icon { inline-size: 44px; block-size: 44px; border-radius: 14px; }
    .lt-host__prize-name { font-size: 32px; }
    .lt-host__prize-count { font-size: 24px; }
    .lt-host__reveal { --lt-host-name-max: 52px; min-block-size: 150px; padding: 12px 22px; }
    .lt-host__reveal.is-multi { padding: 12px 14px; }
    .lt-host__extra { font-size: 17px; }
    .lt-host__multi { grid-template-columns: repeat(auto-fill, minmax(min(120px, 100%), 1fr)); }
    .lt-host__keys { display: none; }
    .lt-host__finished { padding: 18px 16px; gap: 14px; }
    .lt-host__finished-title { font-size: 24px; }
  }

  @media (prefers-reduced-motion: reduce) {
    .lt-host__reveal.is-landed .lt-host__extra, .lt-host__reveal.is-landed .lt-host__meta,
    .lt-host__reveal.is-landed .lt-host__multi-extra, .lt-host__reveal.is-landed .lt-host__name { animation: none; }
  }
}
</style>
