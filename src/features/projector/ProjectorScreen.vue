<script setup lang="ts">
/**
 * 投影畫面的內容（放在 ProjectorStage 的 StageDialog 裡，只在開著時畫，SSR 不畫）。三種畫面都是同一個淺色底，切換時不會一下暗、一下亮（站長 2026-12-03）。
 *   - 揭曉：活動名稱、獎項色塊、進度；「恭喜」加大名字與旁邊顯示的欄（部門…）、角色；下方這個獎的得獎者
 *     （每個名額一格，空的寫「待抽」；名額太多或不限名額時照時間列）。一次好幾位時名字排成格子
 *   - 等待：準備抽、下一個獎與名額、還剩幾人可抽；下方獎項順序卡片
 *   - 全部抽完：恭喜所有得獎者
 * 下方的得獎者與獎項卡格子照 4 欄（獎項卡 5 欄）算寬度，名字放得下；列太多時那一區自己捲動（滾輪、觸控、鍵盤，捲得動時可以 Tab 到），
 * 新抽出的人自動捲進畫面。
 * 獎項卡是按鈕（還沒開始、開獎中、還原的進度都是；全部抽完而且主持台關著時不是）：點一下改抽那個獎（session.selectPrize，跟主持台的
 * 開獎順序同一套），名額滿了的不能選。換獎只換獎、停在那個獎的等待畫面，不抽（站長 2026-12-03 第二輪「投影模式切換獎項時，不要直接抽，
 * 點擊「開始抽」要先切回頁面」）：還沒開始時先開始這一場、還原的進度先打開主持台，都不抽；要按「開始抽」（空白鍵）才抽。規則在 layout.mjs 的 pickAction。
 * 揭曉畫面角落有「換獎項」，回到等待畫面挑。
 * 角落：抽獎大師與 casper.tw/lottery-tool、鍵盤提示（也是按鈕，觸控能按）、全螢幕（瀏覽器支援時）、右上的關閉鈕。
 * 鍵盤（dialog 開著時才理）：空白鍵、Enter 抽下一位（獎滿了換下一個獎，最後一個獎換到全部抽完）；N 下一個獎項；Z 撤銷；P、Esc 離開。
 * 揭曉一律先決定結果再滾動名字（主持台在後面同步，不播動畫）；減少動態效果時直接出結果。toast 在投影上看不到，提示寫在畫面上方。
 * 尺寸一律用 --u：1920 × 1080 時是 1px，筆電、投影機、手機都維持設計稿的比例。
 */
import { computed, nextTick, onBeforeUnmount, onMounted, onUpdated, ref, shallowRef, useTemplateRef, watch } from 'vue'
import * as draw from '../../lib/draw.mjs'
import type { DrawEvent, DrawRecord, PrizeGroup } from '../../lib/draw.mjs'
import { toneStyle } from '../../lib/palette.mjs'
import { MASCOT } from '../../components/brand.mjs'
import { useHotkeys } from '../../composables/use-hotkeys'
import { announce } from '../../composables/use-announce'
import { prefersReducedMotion, useReducedMotion } from '../../composables/use-reduced-motion'
import { useSession, useSessionEvent, type ChangedPayload } from '../lottery/use-session'
import { holdPress, tooSoon } from '../lottery/press.mjs'
import type { ConfirmOptions } from '../lottery/home-ui'
import { eventConfig } from '../lottery/session.mjs'
import { lastBatch, reelStrip, rollPlan, unitOf } from '../host/reel.mjs'
import { useHostText } from '../host/use-host-text'
import HostIcon from '../host/HostIcon.vue'
import RevealReel from '../host/RevealReel.vue'
import {
  BATCH_MAX, PAGE_MS, PROJECTOR_ROLL, batchLayout, batchPage, canPickCards, cardGrid, cardStatus, kindAfter, pickAction, primaryFor, recentWinners, screenKind,
  slotItems, slotLayout, splitParen,
} from './layout.mjs'

const props = defineProps<{
  close: () => void
  toggleFullscreen: () => void | Promise<void>
  fullscreen: boolean
  canFullscreen: boolean
  /** 確認框（ProjectorStage 放的，要在這個畫面外面：開著時這裡的快捷鍵不理） */
  confirm: (o: ConfirmOptions) => Promise<boolean>
}>()

const session = useSession()
const tx = useHostText()
const { t } = tx
const reduced = useReducedMotion()
const screenEl = useTemplateRef<HTMLElement>('screen')
const slotList = useTemplateRef<HTMLElement>('slotList')
const cardList = useTemplateRef<HTMLElement>('cardList')

// ── 直式螢幕（手機）換一套排法 ─────────────────────────────────────────
const portrait = ref(false)
/** 橫式但很矮（手機橫放、鏡像到電視）：一頁的格子少一點 */
const short = ref(false)
let mql: MediaQueryList | null = null
let mqlShort: MediaQueryList | null = null
/** 用手指操作（手機、平板）：沒有空白鍵，抽的那顆做成大按鈕 */
const touch = ref(false)
let mqlTouch: MediaQueryList | null = null
const handheld = computed(() => portrait.value || touch.value)
const syncPortrait = () => { portrait.value = !!mql?.matches; short.value = !!mqlShort?.matches; touch.value = !!mqlTouch?.matches }

// ── 畫面上的事件：進行中的那一場，或還沒開始時用現在的設定預覽 ─────────
const model = computed<{ ev: DrawEvent; preview: boolean }>(() => {
  void session.rev
  if (session.event) return { ev: session.event, preview: false }
  return { ev: draw.create(eventConfig(session.mode, session.setup, session.parsed, session.commentsPeople)), preview: true }
})
const ev = computed(() => model.value.ev)
const g = computed(() => { void session.rev; return draw.progress(ev.value) })
const unit = computed(() => unitOf(ev.value))
const groups = computed<PrizeGroup[]>(() => { void session.rev; return draw.winnersByPrize(ev.value) })
const implicit = computed(() => groups.value.length === 1 && !!groups.value[0].prize.implicit)

// ── 揭曉動畫 ───────────────────────────────────────────────────────────
interface Roll { id: number; recs: DrawRecord[]; replacementOf: string | null; reels: string[][]; ms: number; delays: number[] }
const roll = shallowRef<Roll | null>(null)
const landed = ref(false)
let rollTimer: ReturnType<typeof setTimeout> | undefined
let rollSeq = 0
const hidden = computed<ReadonlySet<string>>(() => new Set(roll.value ? roll.value.recs.map((r) => r.id) : []))

function stopRoll() {
  clearTimeout(rollTimer)
  roll.value = null
}
function startRoll(recs: readonly DrawRecord[], replacementOf: string | null) {
  const e = session.event
  if (!e) return
  const sorted = [...recs].sort((a, b) => a.slot - b.slot)
  const names = e.people.map((p) => draw.nameText(e, p))
  const plan = rollPlan(sorted.length, PROJECTOR_ROLL)
  const many = sorted.length > 1
  roll.value = {
    id: ++rollSeq, recs: sorted, replacementOf, ms: plan.ms, delays: plan.delays,
    reels: sorted.slice(0, BATCH_MAX).map((r) => reelStrip(names, draw.nameText(e, r), many ? 14 : 22)),
  }
  rollTimer = setTimeout(() => {
    roll.value = null
    landed.value = true
    const now = session.event
    if (now) announce(tx.liveText(now, sorted, replacementOf))
  }, plan.total)
}

const batch = computed(() => {
  void session.rev
  const p = g.value.prize
  return p ? lastBatch(ev.value, p.id) : []
})
const kind = computed(() => screenKind(ev.value, session.ui.projector, !!roll.value, batch.value.length > 0))

/** 揭曉畫面中間那幾位：滾動中的，或最近一次抽出的 */
const shownRecs = computed(() => (roll.value ? roll.value.recs : batch.value))
const layout = computed(() => batchLayout(shownRecs.value.length, portrait.value, short.value))

// ── 一次抽超過一頁的人：停下來之後自動換頁，按換頁鈕或左右鍵就改成自己換 ──
const page = ref(0)
const pageAuto = ref(true)
const paged = computed(() => kind.value === 'reveal' && !roll.value && layout.value.pages > 1)
const pageAt = computed(() => batchPage(shownRecs.value.length, roll.value ? 0 : page.value, layout.value))
const cells = computed(() => shownRecs.value.slice(pageAt.value.from, pageAt.value.to))
const pageText = computed(() => `${tx.n(pageAt.value.from + 1)}–${tx.n(pageAt.value.to)} / ${tx.n(shownRecs.value.length)}`)
let pageTimer: ReturnType<typeof setTimeout> | undefined
/** 滑鼠或觸控按換頁鈕：焦點還給畫面，接著按空白鍵才會抽下一輪，不是再翻一頁（鍵盤按的 detail 是 0，焦點留在鈕上） */
function onPageBtn(e: MouseEvent) {
  turnPage(1)
  if (e.detail > 0) screenEl.value?.focus({ preventScroll: true })
}
function onFullscreenBtn(e: MouseEvent) {
  void props.toggleFullscreen()
  if (e.detail > 0) screenEl.value?.focus({ preventScroll: true })
}
function turnPage(delta: number) {
  if (!paged.value) return
  pageAuto.value = false
  page.value = batchPage(shownRecs.value.length, page.value + delta, layout.value).page
}
watch([paged, pageAuto, page, batch], () => {
  clearTimeout(pageTimer)
  if (paged.value && pageAuto.value) pageTimer = setTimeout(() => { page.value = pageAt.value.page + 1 < layout.value.pages ? pageAt.value.page + 1 : 0 }, PAGE_MS)
}, { immediate: true })

// ── 顏色 ──────────────────────────────────────────────────────────────
const toneVars = (color: string) => toneStyle(color, '--pj-tone')
const prizeTone = computed(() => (g.value.prize ? toneVars(g.value.prize.color) : {}))

// ── 字 ────────────────────────────────────────────────────────────────
const prizeName = computed(() => tx.prize(g.value.prize))
const progressText = computed(() => {
  const x = g.value
  if (x.done) return x.onlyImplicit ? t('projector.progress.quickWon', { n: x.totalWon }) : t('projector.progress.done', { n: x.prizeCount })
  if (x.quota == null) return t('projector.progress.quickWon', { n: x.won })
  return t('projector.progress.prize', { index: x.prizeIndex, count: x.prizeCount })
})
const progressWon = computed(() => {
  const x = g.value
  return !x.done && x.quota != null ? t('projector.progress.prizeWon', { prize: prizeName.value, won: x.won, quota: x.quota }) : ''
})
const extra = (r: DrawRecord) => draw.extraText(ev.value, r)
const nameOf = (r: DrawRecord) => draw.nameText(ev.value, r)

const slots = computed(() => {
  void session.rev
  const p = g.value.prize
  if (!p) return null
  const recs = draw.recordsOf(ev.value, p.id)
  const lay = slotLayout(p.quota, portrait.value)
  const latest = new Set(roll.value ? [] : batch.value.map((r) => r.id))
  const won = recs.filter((r) => r.status === 'won' && !hidden.value.has(r.id)).length
  const title = p.implicit
    ? t('projector.slots.titleQuick', { n: won })
    : lay.mode === 'recent' && p.quota != null
      ? t('projector.slots.titleCount', { prize: prizeName.value, won, quota: p.quota })
      : t('projector.slots.title', { prize: prizeName.value })
  if (lay.mode === 'recent') return { lay, title, latest, recent: recentWinners(recs, lay.max, hidden.value), items: [] }
  return { lay, title, latest, recent: [], items: slotItems(p.quota ?? 0, recs, hidden.value) }
})

const cards = computed(() => {
  if (implicit.value) return null
  const list = groups.value
  return { list, grid: cardGrid(list.length, portrait.value) }
})
/** 獎項卡是不是按鈕：還沒開始（預覽）、開獎中、還原的進度都是（layout.mjs 的 canPickCards） */
const canPick = computed(() => { void session.rev; return canPickCards(session.event, session.ui.hostOpen) })
const pickable = computed(() => canPick.value && !!cards.value && cards.value.list.some((w) => w.selectable))
/**
 * 點獎項卡：只換獎，停在那個獎的等待畫面，不抽（layout.mjs 的 pickAction）。還沒開始時先開始這一場、還原的進度先打開主持台，都不抽。
 * 焦點一律回到整個畫面，接著按空白鍵（「開始抽」）就是抽這個獎。焦點留在卡上，空白鍵會按到那張卡：點到抽完的獎、揭曉到一半點卡片也要回來，
 * 不然之後空白鍵、Enter 都抽不動（2026-12-26 體驗抽驗）
 */
function pick(w: PrizeGroup) {
  nextTick(() => screenEl.value?.focus({ preventScroll: true }))
  if (roll.value) return
  const act = pickAction(session.event, session.ui.hostOpen, w)
  if (act === 'none') return
  if (act === 'start') {
    // 卡片是用現在的設定算的預覽，開始後那一場的獎項順序一樣，照位置找同一個獎
    const e = session.startEvent()
    if (!e) { showMsg(cannotStart()); return }
    const id = e.prizes[w.index]?.id
    if (id) session.selectPrize(id)
  } else {
    if (act === 'resume') session.openHost()
    session.selectPrize(w.prize.id)
  }
  if (session.ui.projector !== 'waiting') session.openProjector('waiting')
}
/** 揭曉畫面的「換獎項」：回到等待畫面，下方是可以點的獎項卡。這顆鈕在等待畫面不出現，焦點先回到整個畫面（空白鍵照樣能抽，Tab 下去就是獎項卡） */
function showOrder() {
  if (roll.value) return
  session.openProjector('waiting')
  nextTick(() => screenEl.value?.focus({ preventScroll: true }))
}
function cardText(w: PrizeGroup) {
  const s = cardStatus(w)
  // {n} 是名額（還沒開始抽的獎）或抽出幾位（其他）；{won}／{quota} 給「抽了 2／3 名」這類
  const n = s.key === 'currentFresh' || s.key === 'upcoming' ? (s.quota ?? 0) : s.won
  return t(`projector.order.status.${s.key}`, { n, won: s.won, quota: s.quota ?? 0 })
}

const waitQuota = computed(() => {
  const x = g.value
  const p = x.prize
  if (!p) return ''
  if (p.quota == null) return t('projector.waiting.quotaOpen')
  return x.won ? t('projector.waiting.quotaLeft', { n: Math.max(0, p.quota - x.won) }) : t('projector.waiting.quota', { n: p.quota })
})
const leftParts = computed(() => tx.numParts(`projector.waiting.left.${unit.value}`, g.value.eligibleCount))
// 沒設獎項的一場不提獎項：「共抽出 N 名」，不是「1 個獎項，共 N 名」
const doneParts = computed(() => (g.value.onlyImplicit
  ? tx.numParts('projector.done.summaryQuick', g.value.totalWon)
  : tx.numParts('projector.done.summary', g.value.totalWon, { count: g.value.prizeCount })))

const primary = computed(() => { void session.rev; return primaryFor(model.value.preview ? null : ev.value, session.ui.hostOpen) })
const primaryLabel = computed(() => {
  const p = primary.value
  switch (p.kind) {
    case 'start': return t('projector.keys.start')
    case 'draw': return p.fresh ? t('projector.keys.start') : t(`projector.keys.draw.${unit.value}`)
    case 'next': return t('projector.keys.next')
    case 'finish': return t('projector.keys.finish')
    default: return ''
  }
})

// ── 畫面上方的短提示（也送給報讀器） ──────────────────────────────────
const msg = ref('')
let msgTimer: ReturnType<typeof setTimeout> | undefined
function showMsg(text: string) {
  if (!text) return
  msg.value = text
  announce(text)
  clearTimeout(msgTimer)
  msgTimer = setTimeout(() => { msg.value = '' }, 3600)
}

/** 開始不了的原因：留言框裡是自動放回的範例、右邊那欄姓名還沒說要不要算，或沒有人可以抽 */
const cannotStart = () => t(session.needComments ? 'comments.again.message' : session.mode === 'list' && session.parsed.sides?.ask ? 'tool.sides.must' : `projector.msg.empty.${session.mode}`)

// ── 動作 ──────────────────────────────────────────────────────────────
function onPrimary() {
  if (roll.value || tooSoon()) return
  const pr = primary.value
  if (pr.kind === 'start') {
    if (session.event && !session.ui.hostOpen) {
      session.openHost()
    } else if (!session.startEvent()) {
      showMsg(cannotStart())
      return
    }
    const e = session.event
    if (!e) return
    const x = draw.progress(e)
    if (x.done || x.full || x.eligibleCount === 0) return
    session.drawNext()
  } else if (pr.kind === 'draw') {
    session.drawNext()
  } else if (pr.kind === 'next' || pr.kind === 'finish') {
    holdPress()
    session.nextPrize()
  }
}
function onNext() {
  const e = session.event
  if (roll.value || !e || !session.ui.hostOpen) return
  const x = draw.progress(e)
  if (x.done || x.implicit) return
  const left = !x.full && x.eligibleCount > 0 && x.remainingQuota ? x.remainingQuota : 0
  const name = prizeName.value
  session.nextPrize()
  if (left) showMsg(t('projector.msg.nextLeft', { prize: name, n: left }))
}
async function onUndo() {
  if (roll.value || !session.event || !session.ui.hostOpen) return
  if (!session.canUndo) { showMsg(t('projector.msg.nothingToUndo')); return }
  await session.askUndo(props.confirm)
}

useSessionEvent('changed', (p: ChangedPayload) => {
  if (session.ui.projector === 'closed') return
  stopRoll()
  landed.value = false
  page.value = 0
  pageAuto.value = true
  const next = kindAfter(p, p.event)
  if (next && session.ui.projector !== next) session.openProjector(next)
  const drew = (p.action === 'draw' || p.action === 'markAbsent') && p.records.length > 0
  const replacementOf = p.action === 'markAbsent' && p.absent ? draw.nameText(p.event, p.absent) : null
  if (drew && !prefersReducedMotion()) startRoll(p.records, replacementOf)
  else if (drew) announce(tx.liveText(p.event, p.records, replacementOf))
  if (p.action === 'undo' && p.undone) showMsg(session.undoText(p.undone))
  else if (p.action === 'selectPrize' && p.prize) showMsg(t('projector.msg.selected', { prize: tx.prize(p.prize) }))
  else if (p.short) showMsg(tx.shortLive(p.event, p.action === 'markAbsent'))
})
useSessionEvent('reset', () => stopRoll())

// ── 下方兩區（得獎者、獎項卡）放不下時自己捲動 ─────────────────────────
// 捲得動時才給 tabindex（鍵盤能捲），新抽出的人（或滾動中的格子）捲進畫面；只捲這一區，不動整個畫面
const slotScroll = ref(false)
const cardScroll = ref(false)
const overflows = (el: HTMLElement | null) => !!el && el.scrollHeight > el.clientHeight + 1
function syncScroll() {
  slotScroll.value = overflows(slotList.value)
  cardScroll.value = overflows(cardList.value)
}
onUpdated(syncScroll)
function revealIn(list: HTMLElement | null, sel: string) {
  if (!list || !overflows(list)) return
  const items = list.querySelectorAll<HTMLElement>(sel)
  const el = items[items.length - 1]
  if (!el) return
  const top = el.offsetTop
  const bottom = top + el.offsetHeight
  const pad = 8
  let to: number | null = null
  if (bottom > list.scrollTop + list.clientHeight) to = bottom - list.clientHeight + pad
  else if (top < list.scrollTop) to = Math.max(0, top - pad)
  if (to != null) list.scrollTo({ top: to, behavior: reduced.value ? 'auto' : 'smooth' })
}
watch(() => [roll.value?.id, batch.value.map((r) => r.id).join(), kind.value], () => {
  nextTick(() => {
    syncScroll()
    revealIn(slotList.value, '.is-latest, .is-pending')
    revealIn(cardList.value, '[aria-current]')
  })
})

useHotkeys({
  ' ': onPrimary,
  Enter: onPrimary,
  n: onNext,
  z: onUndo,
  p: () => props.close(),
  ArrowRight: () => turnPage(1),
  ArrowLeft: () => turnPage(-1),
}, { root: () => screenEl.value })

onMounted(() => {
  try { mql = window.matchMedia?.('(max-aspect-ratio: 4/5)') ?? null } catch { mql = null }
  try { mqlShort = window.matchMedia?.('(max-height: 520px)') ?? null } catch { mqlShort = null }
  try { mqlTouch = window.matchMedia?.('(pointer: coarse)') ?? null } catch { mqlTouch = null }
  syncPortrait()
  mqlTouch?.addEventListener?.('change', syncPortrait)
  mql?.addEventListener?.('change', syncPortrait)
  mqlShort?.addEventListener?.('change', syncPortrait)
  window.addEventListener('resize', syncScroll)
  screenEl.value?.focus({ preventScroll: true })
  nextTick(syncScroll)
})
onBeforeUnmount(() => {
  stopRoll()
  clearTimeout(msgTimer)
  clearTimeout(pageTimer)
  mql?.removeEventListener?.('change', syncPortrait)
  mqlShort?.removeEventListener?.('change', syncPortrait)
  mqlTouch?.removeEventListener?.('change', syncPortrait)
  window.removeEventListener('resize', syncScroll)
})
</script>

<template>
  <div ref="screen" :class="['lt-pj', `is-${kind}`, portrait && 'is-portrait']" tabindex="-1">
    <!-- 頁首：活動名稱、獎項、進度 -->
    <header class="lt-pj__head">
      <div class="lt-pj__head-l">
        <p v-if="ev.title" class="lt-pj__title">{{ ev.title }}</p>
        <h2 v-if="kind === 'reveal' && g.prize" class="lt-pj__h">
          <span class="lt-pj__pill lt-pj__pill--head" :style="{ ...prizeTone, ...tx.fit(prizeName, 0.06) }">{{ prizeName }}</span>
        </h2>
      </div>
      <p class="lt-pj__progress">
        <span>{{ progressText }}</span><span v-if="kind === 'reveal' && progressWon" class="lt-pj__part">{{ progressWon }}</span>
      </p>
    </header>

    <!-- 揭曉 -->
    <template v-if="kind === 'reveal' && g.prize">
      <section class="lt-pj__main" :aria-label="t('projector.reveal.label')">
        <div :class="['lt-pj__hero', shownRecs.length > 1 && 'is-batch', layout.full && 'is-full']">
          <div :class="['lt-pj__hero-text', landed && 'is-landed']">
            <template v-if="shownRecs.length <= 1">
              <p class="lt-pj__congrats" :style="prizeTone">
                <template v-if="roll">{{ roll.replacementOf ? t('projector.reveal.rollingReplaced') : t('projector.reveal.rolling') }}</template>
                <template v-else>{{ shownRecs[0]?.replaces ? t('projector.reveal.congratsReplaced') : t('projector.reveal.congrats') }}</template>
              </p>
              <RevealReel v-if="roll" :key="roll.id" class="lt-pj__reel" :names="roll.reels[0]" :ms="roll.ms" :delay="roll.delays[0]" :spacing="0.06" />
              <p v-else-if="shownRecs[0]" class="lt-pj__name" :style="tx.fit(nameOf(shownRecs[0]), 0.06)">{{ nameOf(shownRecs[0]) }}</p>
              <p v-if="roll" class="lt-pj__extra is-wait" aria-hidden="true" />
              <p v-else-if="shownRecs[0] && extra(shownRecs[0])" class="lt-pj__extra">{{ extra(shownRecs[0]) }}</p>
            </template>
            <template v-else>
              <p class="lt-pj__congrats" :style="prizeTone">
                {{ roll ? t(`projector.reveal.rollingMany.${unit}`, { n: shownRecs.length }) : t(`projector.reveal.congratsMany.${unit}`, { n: shownRecs.length }) }}
              </p>
              <ul
                :class="['lt-pj__batch', layout.dense && 'is-dense']"
                :style="{ '--pj-cols': String(layout.cols), '--pj-rows': String(layout.rows), '--pj-cell-max': `calc(${layout.maxU} * var(--u))` }"
                :aria-hidden="roll ? 'true' : undefined"
              >
                <li v-for="(r, i) in cells" :key="`${roll ? roll.id : 'b'}-${r.id}`" class="lt-pj__cell" :style="prizeTone">
                  <span class="lt-pj__cell-slot">{{ r.slot }}</span>
                  <div class="lt-pj__cell-in">
                    <RevealReel v-if="roll" class="lt-pj__reel lt-pj__reel--cell" :names="roll.reels[i]" :ms="roll.ms" :delay="roll.delays[i]" :spacing="0.06" />
                    <template v-else>
                      <span class="lt-pj__cell-name" :style="tx.fit(nameOf(r), 0.06)">{{ nameOf(r) }}</span>
                      <span v-if="extra(r)" class="lt-pj__cell-extra">{{ extra(r) }}</span>
                    </template>
                  </div>
                </li>
              </ul>
              <p v-if="layout.pages > 1" class="lt-pj__pager">
                <template v-if="roll">{{ t(`projector.reveal.moreCells.${unit}`, { n: shownRecs.length - cells.length }) }}</template>
                <button v-else type="button" class="lt-pj__key lt-pj__page" aria-keyshortcuts="ArrowRight" @click="onPageBtn">{{ pageText }}<HostIcon name="chevron-right" :size="18" /></button>
              </p>
            </template>
          </div>
          <div v-if="shownRecs.length <= 1 || layout.mascot" :class="['lt-pj__mascot-circle', shownRecs.length > 1 && 'is-small']">
            <img class="lt-pj__mascot" :src="roll ? MASCOT.spin.src : MASCOT.cheer.src" alt="" width="340" height="340">
          </div>
        </div>
      </section>

      <section v-if="slots && !layout.full" class="lt-pj__bottom" :style="prizeTone">
        <h3 id="lt-pj-slots-h" class="lt-pj__sub">{{ slots.title }}</h3>
        <p v-if="slots.lay.mode === 'recent' && !slots.recent.length" class="lt-pj__empty-line">{{ t('projector.slots.empty') }}</p>
        <ol
          v-else
          ref="slotList"
          :class="['lt-pj__slots', `is-${slots.lay.size}`]"
          :style="{ '--pj-cols': String(slots.lay.cols), '--pj-track': String(slots.lay.track) }"
          :tabindex="slotScroll ? 0 : undefined"
          aria-labelledby="lt-pj-slots-h"
        >
          <template v-if="slots.lay.mode === 'recent'">
            <li
              v-for="r in slots.recent"
              :key="r.id"
              :class="['lt-pj__slot', 'is-filled', slots.latest.has(r.id) && 'is-latest']"
              :aria-current="slots.latest.has(r.id) ? 'true' : undefined"
            >
              <span class="lt-pj__slot-n">{{ r.slot }}</span>
              <span class="lt-pj__slot-name">{{ nameOf(r) }}</span>
              <span v-if="extra(r)" class="lt-pj__slot-extra">{{ extra(r) }}</span>
            </li>
          </template>
          <template v-else>
            <li
              v-for="s in slots.items"
              :key="s.slot"
              :class="['lt-pj__slot', s.record ? 'is-filled' : 'is-empty', s.record && slots.latest.has(s.record.id) && 'is-latest', s.pending && 'is-pending']"
              :aria-current="s.record && slots.latest.has(s.record.id) ? 'true' : undefined"
            >
              <span class="lt-pj__slot-n">{{ s.slot }}</span>
              <template v-if="s.record">
                <span class="lt-pj__slot-name">{{ nameOf(s.record) }}</span>
                <span v-if="extra(s.record)" class="lt-pj__slot-extra">{{ extra(s.record) }}</span>
              </template>
              <span v-else class="lt-pj__slot-wait">{{ s.pending ? t('projector.slots.pending') : t('projector.slots.wait') }}</span>
            </li>
          </template>
        </ol>
      </section>
    </template>

    <!-- 等待、全部抽完 -->
    <template v-else>
      <section class="lt-pj__main">
        <div class="lt-pj__hero is-wait">
          <div class="lt-pj__mascot-circle is-wait">
            <img :class="['lt-pj__mascot', kind === 'waiting' && !reduced && 'is-float']" :src="kind === 'done' ? MASCOT.cheer.src : MASCOT.spin.src" alt="" width="340" height="340">
          </div>
          <div v-if="kind === 'done'" class="lt-pj__wait-text">
            <p class="lt-pj__ready">{{ t('projector.done.kicker') }}</p>
            <h2 class="lt-pj__done-h">{{ t('projector.done.h') }}</h2>
            <p class="lt-pj__left">{{ doneParts.pre }}<span class="lt-pj__left-n">{{ doneParts.num }}</span>{{ doneParts.post }}</p>
          </div>
          <div v-else-if="g.prize" class="lt-pj__wait-text">
            <p class="lt-pj__ready">{{ g.won ? t('projector.waiting.again') : t('projector.waiting.ready') }}</p>
            <h2 class="lt-pj__wait-h">
              <span class="lt-pj__pill lt-pj__pill--big" :style="{ ...prizeTone, ...tx.fit(prizeName, 0.06) }">{{ prizeName }}</span>
              <span class="lt-pj__wait-quota">{{ waitQuota }}</span>
            </h2>
            <p class="lt-pj__left">
              <HostIcon name="users" :size="52" class="lt-pj__left-icon" />
              <span>{{ leftParts.pre }}<span class="lt-pj__left-n">{{ leftParts.num }}</span>{{ leftParts.post }}</span>
            </p>
            <p v-if="model.preview" class="lt-pj__preview">{{ t('projector.waiting.preview') }}</p>
          </div>
        </div>
      </section>

      <section v-if="cards" class="lt-pj__bottom">
        <h3 id="lt-pj-cards-h" class="lt-pj__sub">{{ t('projector.order.h') }}</h3>
        <ol
          ref="cardList"
          class="lt-pj__cards"
          :style="{ '--pj-cols': String(cards.grid.cols), '--pj-track': String(cards.grid.track) }"
          :tabindex="cardScroll && !canPick ? 0 : undefined"
          aria-labelledby="lt-pj-cards-h"
        >
          <li v-for="w in cards.list" :key="w.prize.id" class="lt-pj__card-li">
            <component
              :is="canPick ? 'button' : 'div'"
              :class="['lt-pj__card', `is-${w.state}`, canPick && 'is-btn']"
              :style="toneVars(w.prize.color)"
              :aria-current="w.state === 'current' ? 'step' : undefined"
              v-bind="canPick ? { type: 'button', 'aria-disabled': (w.state !== 'current' && !w.selectable) || (!!roll && w.state !== 'current') ? 'true' : undefined } : {}"
              @click="canPick && pick(w)"
            >
              <span class="lt-pj__card-name">
                <span class="lt-pj__dot" aria-hidden="true" />
                <span class="lt-pj__card-label">{{ splitParen(tx.prize(w.prize))[0] }}<span v-if="splitParen(tx.prize(w.prize))[1]" class="lt-pj__card-paren">{{ splitParen(tx.prize(w.prize))[1] }}</span></span>
                <span v-if="w.prize.bonus" class="lt-pj__bonus">{{ t('projector.order.bonus') }}</span>
              </span>
              <span class="lt-pj__card-status">
                <HostIcon v-if="w.state === 'done'" name="check" :size="22" class="lt-pj__check" />{{ cardText(w) }}
              </span>
            </component>
          </li>
        </ol>
      </section>
    </template>

    <!-- 角落：站名與網址、鍵盤提示（觸控也能按） -->
    <footer class="lt-pj__foot">
      <p v-if="session.storageBlocked" class="lt-pj__warn" role="status">{{ t('tool.storage.blocked') }}</p>
      <p class="lt-pj__brand"><span class="lt-pj__brand-name">{{ t('tool.name') }}</span><span class="lt-pj__url">{{ t('projector.url') }}</span></p>
      <p class="lt-pj__keys">
        <button
          v-if="primary.kind !== 'none'" type="button" :class="handheld ? ['b3d', 'lt-pj__go'] : 'lt-pj__key'"
          aria-keyshortcuts="Space" :aria-disabled="roll ? 'true' : undefined" @click="onPrimary"
        >
          <kbd v-if="!handheld" class="lt-pj__kbd lt-pj__kbd--text">{{ t('projector.keys.space') }}</kbd><span>{{ primaryLabel }}</span>
        </button>
        <button v-if="kind === 'reveal' && pickable" type="button" class="lt-pj__key" :aria-disabled="roll ? 'true' : undefined" @click="showOrder">
          <HostIcon name="list" :size="18" /><span>{{ t('projector.keys.order') }}</span>
        </button>
        <button v-if="canFullscreen" type="button" class="lt-pj__key" @click="onFullscreenBtn">
          <HostIcon name="fullscreen" :size="18" /><span>{{ fullscreen ? t('projector.keys.fullscreenExit') : t('projector.keys.fullscreen') }}</span>
        </button>
        <button type="button" class="lt-pj__key" aria-keyshortcuts="Escape" @click="close()">
          <kbd v-if="!handheld" class="lt-pj__kbd">{{ t('projector.keys.esc') }}</kbd><span>{{ t('projector.keys.exit') }}</span>
        </button>
      </p>
    </footer>

    <button type="button" class="lt-pj__close" :aria-label="t('projector.keys.close')" @click="close()"><HostIcon name="close" :size="28" /></button>
    <p v-if="msg" class="lt-pj__msg">{{ msg }}</p>
    <div data-lt-live="polite" aria-live="polite" aria-atomic="true" class="cs-vh" />
  </div>
</template>

<style>
@layer cs.components {
  .lt-pj {
    --u: min(calc(100vw / 1920), calc(100vh / 1080));
    /* 揭曉、等待、全部抽完都用同一套淺色（站長 2026-12-03「投影不要一下暗、一下亮」） */
    --pj-bg: var(--cs-bg); --pj-ink: var(--cs-gray-900); --pj-muted: var(--cs-gray-700); --pj-faint: var(--cs-gray-600);
    --pj-card-bg: var(--cs-bg); --pj-card-line: var(--cs-gray-200); --pj-card-shadow: var(--cs-gray-200);
    --pj-empty-line: var(--cs-gray-400); --pj-empty-text: var(--cs-gray-600); --pj-done-line: var(--cs-gray-200); --pj-hover: var(--cs-gray-100);
    position: relative; box-sizing: border-box; inline-size: 100%; block-size: 100vh; min-block-size: 100%; overflow: hidden;
    padding:
      max(calc(48 * var(--u)), env(safe-area-inset-top, 0px)) max(calc(80 * var(--u)), env(safe-area-inset-right, 0px))
      max(calc(36 * var(--u)), env(safe-area-inset-bottom, 0px)) max(calc(80 * var(--u)), env(safe-area-inset-left, 0px));
    display: flex; flex-direction: column; gap: calc(28 * var(--u));
    background: var(--pj-bg); color: var(--pj-ink); font-family: var(--cs-font-sans);
  }
  @supports (height: 100dvh) {
    .lt-pj { --u: min(calc(100vw / 1920), calc(100dvh / 1080)); block-size: 100dvh; }
  }
  .lt-pj:focus { outline: none; }

  /* 頁首 */
  .lt-pj__head { flex: none; display: flex; align-items: center; justify-content: space-between; gap: calc(32 * var(--u)); min-block-size: calc(84 * var(--u)); min-width: 0; padding-inline-end: max(44px, calc(56 * var(--u))); }
  .lt-pj__head-l { display: flex; flex-wrap: wrap; align-items: center; gap: calc(16 * var(--u)) calc(28 * var(--u)); min-width: 0; }
  .lt-pj__title { margin: 0; min-width: 0; font-size: calc(44 * var(--u)); line-height: 1.2; font-weight: 900; letter-spacing: .02em; color: var(--pj-ink); overflow-wrap: anywhere; }
  .lt-pj__h { margin: 0; display: flex; min-width: 0; font-size: inherit; }
  .lt-pj__pill {
    display: inline-flex; align-items: center; max-inline-size: 100%; border-radius: var(--cs-radius-pill);
    background: var(--pj-tone, var(--cs-primary)); color: var(--pj-tone-ink, #fff); font-weight: 900; letter-spacing: .06em;
    white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
  }
  .lt-pj__pill--head { block-size: calc(84 * var(--u)); padding: 0 calc(40 * var(--u)); font-size: calc(48 * var(--u)); }
  .lt-pj__progress { margin: 0; display: flex; align-items: center; font-size: calc(28 * var(--u)); font-weight: 700; color: var(--pj-muted); white-space: nowrap; }
  .lt-pj__part::before { content: '·'; content: '·' / ''; margin-inline: calc(14 * var(--u)); }

  /* 中間 */
  .lt-pj__main { flex: 1 1 auto; min-block-size: 0; min-width: 0; display: flex; }
  .lt-pj__hero { flex: 1; min-width: 0; min-block-size: 0; display: flex; align-items: center; justify-content: center; gap: calc(96 * var(--u)); }
  .lt-pj__hero-text {
    flex: 1 1 0; min-width: 0; max-inline-size: calc(1240 * var(--u)); container-type: inline-size;
    display: flex; flex-direction: column; align-items: center; gap: calc(16 * var(--u)); text-align: center;
  }
  .lt-pj__congrats { margin: 0; font-size: calc(40 * var(--u)); line-height: 1.2; font-weight: 800; letter-spacing: .3em; color: var(--pj-tone-text, var(--cs-cyan-700)); }
  .lt-pj__name {
    margin: 0; max-inline-size: 100%; font-size: clamp(calc(40 * var(--u)), calc(100cqi / var(--lt-len, 3)), calc(260 * var(--u)));
    line-height: 1.05; font-weight: 900; letter-spacing: .06em; color: var(--pj-ink); overflow-wrap: anywhere;
  }
  .lt-pj__extra { margin: 0; min-block-size: calc(86 * var(--u)); max-inline-size: 100%; font-size: calc(72 * var(--u)); line-height: 1.2; font-weight: 700; letter-spacing: .08em; color: var(--pj-muted); overflow-wrap: anywhere; }
  .lt-pj__extra.is-wait { visibility: hidden; }
  .lt-pj__hero-text.is-landed .lt-pj__congrats, .lt-pj__hero-text.is-landed .lt-pj__extra, .lt-pj__hero-text.is-landed .lt-pj__cell-extra { animation: lt-pj-pop .4s ease-out both; }
  .lt-pj__hero-text.is-landed .lt-pj__name, .lt-pj__hero-text.is-landed .lt-pj__cell-name { animation: lt-pj-land .35s ease-out both; }
  @keyframes lt-pj-pop { from { opacity: 0; transform: scale(.9); } to { opacity: 1; transform: scale(1); } }
  @keyframes lt-pj-land { from { transform: scale(1.05); } to { transform: scale(1); } }

  /* 角色墊淺色圓底 */
  .lt-pj__mascot-circle { display: flex; align-items: center; justify-content: center; inline-size: calc(440 * var(--u)); block-size: calc(440 * var(--u)); flex: none; border-radius: 50%; background: var(--cs-blue-50); }
  .lt-pj__mascot-circle.is-wait { inline-size: calc(480 * var(--u)); block-size: calc(480 * var(--u)); }
  .lt-pj__mascot-circle.is-small { inline-size: calc(300 * var(--u)); block-size: calc(300 * var(--u)); }
  .lt-pj__mascot { inline-size: 82%; block-size: 82%; object-fit: contain; }
  .lt-pj__mascot.is-float { animation: lt-pj-float 3.2s ease-in-out infinite; }
  @keyframes lt-pj-float { 0%, 100% { transform: translateY(0); } 50% { transform: translateY(calc(-14 * var(--u))); } }

  /* 滾動的名字（RevealReel） */
  .lt-reel.lt-pj__reel { --lt-reel-h: calc(286 * var(--u)); --lt-reel-max: calc(260 * var(--u)); --lt-reel-min: calc(24 * var(--u)); color: var(--pj-ink); }
  .lt-pj__reel .lt-reel__item { letter-spacing: .06em; }
  .lt-pj__reel .lt-reel__strip.is-rolling { animation-timing-function: cubic-bezier(.1, .7, .14, 1); }
  .lt-reel.lt-pj__reel--cell { --lt-reel-max: min(var(--pj-cell-max, calc(80 * var(--u))), 54cqb); --lt-reel-h: min(calc(var(--pj-cell-max, calc(80 * var(--u))) * 1.25), 90cqb); --lt-reel-min: calc(22 * var(--u)); }

  /* 一次好幾位 */
  .lt-pj__hero.is-batch { gap: calc(64 * var(--u)); }
  .lt-pj__hero.is-batch .lt-pj__hero-text { align-self: stretch; justify-content: center; min-block-size: 0; }
  .lt-pj__hero.is-full .lt-pj__hero-text { max-inline-size: none; }
  .lt-pj__hero.is-batch .lt-pj__congrats { flex: none; }
  /* 每一列最高 220u；放不下時全部的列一起變矮，字跟著格子縮（.lt-pj__cell-in 是 size container），不會超出這一區 */
  .lt-pj__batch {
    --pj-row-gap: calc(20 * var(--u));
    flex: 0 1 calc(var(--pj-rows, 1) * 220 * var(--u) + (var(--pj-rows, 1) - 1) * var(--pj-row-gap)); min-block-size: 0;
    inline-size: 100%; margin: 0; padding: 0; list-style: none; display: grid; gap: var(--pj-row-gap);
    grid-template-columns: repeat(var(--pj-cols, 3), minmax(0, 1fr)); grid-template-rows: repeat(var(--pj-rows, 1), minmax(0, 1fr));
  }
  .lt-pj__batch.is-dense { --pj-row-gap: calc(12 * var(--u)); }
  .lt-pj__cell {
    position: relative; min-width: 0; min-block-size: 0; padding: max(calc(30 * var(--u)), calc(6 * var(--u) + 12px)) calc(24 * var(--u)) calc(14 * var(--u)); display: flex;
    border: 2px solid var(--pj-tone, var(--cs-primary)); border-radius: calc(20 * var(--u)); background: var(--pj-card-bg);
    box-shadow: 0 calc(4 * var(--u)) 0 var(--pj-tone, var(--cs-primary));
  }
  .lt-pj__batch.is-dense .lt-pj__cell { padding: max(calc(28 * var(--u)), calc(6 * var(--u) + 12px)) calc(14 * var(--u)) calc(6 * var(--u)); border-radius: calc(14 * var(--u)); }
  /* size container 放在沒有 padding、border 的內層：Safari 16.6 以前的 cqb 會把 padding、border 也算進去 */
  .lt-pj__cell-in { flex: 1; min-width: 0; container-type: size; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: calc(4 * var(--u)); }
  .lt-pj__cell-slot { position: absolute; inset-block-start: calc(6 * var(--u)); inset-inline-start: calc(14 * var(--u)); font-family: var(--cs-font-en); font-size: max(11px, calc(22 * var(--u))); line-height: 1; font-weight: 800; color: var(--pj-tone-text, var(--cs-cyan-700)); }
  .lt-pj__cell-name {
    max-inline-size: 100%; font-size: clamp(calc(22 * var(--u)), calc(100cqi / var(--lt-len, 3)), min(var(--pj-cell-max, calc(80 * var(--u))), 54cqb));
    line-height: 1.15; font-weight: 900; letter-spacing: .06em; color: var(--pj-ink); overflow-wrap: anywhere;
    /* 三十個字以上的顯示名稱最多兩行，後面用刪節號；主持台有完整的名字 */
    flex: none; display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 2; overflow: hidden;
  }
  .lt-pj__cell-extra { flex: none; max-inline-size: 100%; font-size: clamp(calc(18 * var(--u)), 20cqb, calc(var(--pj-cell-max, calc(80 * var(--u))) * .36)); line-height: 1.3; font-weight: 700; color: var(--pj-muted); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .lt-pj__pager { flex: none; margin: 0; display: flex; align-items: center; justify-content: center; min-block-size: var(--cs-size-tap); font-size: calc(28 * var(--u)); font-weight: 800; color: var(--pj-muted); }
  .lt-pj__key.lt-pj__page { font-size: max(15px, calc(28 * var(--u))); font-weight: 800; }

  /* 下方：這個獎的得獎者、獎項順序。格子照 4 欄（獎項卡 5 欄）算寬度；列太多時這一區自己捲動（最多約 3 列、獎項卡 2 列） */
  .lt-pj__bottom { flex: none; min-width: 0; display: flex; flex-direction: column; gap: calc(14 * var(--u)); }
  .lt-pj__sub { margin: 0; display: flex; flex-wrap: wrap; align-items: baseline; gap: 0 calc(16 * var(--u)); font-size: calc(24 * var(--u)); line-height: 1.4; font-weight: 800; color: var(--pj-muted); }
  .lt-pj__slots, .lt-pj__cards {
    --pj-gap: calc(20 * var(--u));
    position: relative; margin: 0; padding: 0 0 calc(8 * var(--u)); list-style: none; display: grid; overflow-y: auto; overscroll-behavior: contain;
    grid-template-columns: repeat(var(--pj-cols, 4), calc((100% - (var(--pj-track, 4) - 1) * var(--pj-gap)) / var(--pj-track, 4)));
  }
  .lt-pj__slots:focus-visible, .lt-pj__cards:focus-visible { outline: var(--cs-size-focus-ring) solid var(--cs-primary); outline-offset: 4px; }
  .lt-pj__slots { gap: calc(12 * var(--u)) var(--pj-gap); max-block-size: calc(3 * 72 * var(--u) + 2 * 12 * var(--u) + 8 * var(--u)); }
  .lt-pj__cards { gap: var(--pj-gap); max-block-size: calc(2 * 104 * var(--u) + var(--pj-gap) + 8 * var(--u)); }
  .lt-pj__slot {
    --pj-slot-h: calc(92 * var(--u));
    box-sizing: border-box; block-size: var(--pj-slot-h); min-width: 0; padding: 0 calc(24 * var(--u));
    display: flex; align-items: center; gap: calc(16 * var(--u));
    border: 2px solid var(--pj-card-line); border-radius: calc(20 * var(--u)); background: var(--pj-card-bg); box-shadow: 0 calc(4 * var(--u)) 0 var(--pj-card-shadow);
  }
  .lt-pj__slot.is-latest { border-color: var(--pj-tone, var(--cs-primary)); box-shadow: 0 calc(4 * var(--u)) 0 var(--pj-tone, var(--cs-primary)); }
  .lt-pj__slot.is-empty { background: transparent; box-shadow: none; border-style: dashed; border-color: var(--pj-empty-line); }
  .lt-pj__slot.is-pending { border-color: var(--pj-tone, var(--cs-primary)); }
  .lt-pj__slot-n { flex: none; font-family: var(--cs-font-en); font-size: calc(26 * var(--u)); font-weight: 800; color: var(--pj-tone-text, var(--cs-cyan-700)); }
  .lt-pj__slot.is-empty .lt-pj__slot-n { color: var(--pj-empty-text); }
  .lt-pj__slot-name { flex: 0 1 auto; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: calc(38 * var(--u)); font-weight: 800; color: var(--pj-ink); }
  .lt-pj__slot-extra { flex: 0 10 auto; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: calc(24 * var(--u)); font-weight: 500; color: var(--pj-muted); }
  .lt-pj__slot-wait { font-size: calc(26 * var(--u)); font-weight: 700; color: var(--pj-empty-text); white-space: nowrap; }
  .lt-pj__slots.is-m .lt-pj__slot { --pj-slot-h: calc(72 * var(--u)); padding: 0 calc(18 * var(--u)); gap: calc(12 * var(--u)); border-radius: calc(16 * var(--u)); }
  .lt-pj__slots.is-m .lt-pj__slot-name { font-size: calc(32 * var(--u)); }
  .lt-pj__slots.is-m .lt-pj__slot-n, .lt-pj__slots.is-m .lt-pj__slot-wait { font-size: calc(22 * var(--u)); }
  .lt-pj__slots.is-m .lt-pj__slot-extra { font-size: calc(20 * var(--u)); }
  .lt-pj__empty-line { margin: 0; font-size: calc(26 * var(--u)); color: var(--pj-empty-text); }

  .lt-pj__card-li { display: flex; min-width: 0; }
  .lt-pj__card {
    box-sizing: border-box; flex: 1; inline-size: 100%; block-size: calc(104 * var(--u)); min-width: 0; margin: 0; padding: 0 calc(24 * var(--u));
    display: flex; flex-direction: column; align-items: stretch; justify-content: center; gap: calc(6 * var(--u));
    border: 2px solid var(--pj-card-line); border-radius: calc(20 * var(--u)); background: var(--pj-card-bg); box-shadow: 0 calc(4 * var(--u)) 0 var(--pj-card-shadow);
    color: var(--pj-ink); font: inherit; text-align: start;
  }
  .lt-pj__card.is-btn { cursor: pointer; }
  .lt-pj__card.is-btn:hover { background: var(--pj-hover); }
  .lt-pj__card.is-btn[aria-disabled='true'] { cursor: not-allowed; }
  .lt-pj__card.is-btn[aria-current] { cursor: default; }
  .lt-pj__card.is-done { background: transparent; box-shadow: none; border-color: var(--pj-done-line); }
  .lt-pj__card.is-current { border-color: var(--pj-tone, var(--cs-primary)); box-shadow: 0 calc(4 * var(--u)) 0 var(--pj-tone, var(--cs-primary)); }
  .lt-pj__card-name { display: flex; align-items: center; gap: calc(12 * var(--u)); min-width: 0; font-size: calc(30 * var(--u)); font-weight: 800; color: var(--pj-ink); white-space: nowrap; }
  .lt-pj__card-label { min-width: 0; overflow: hidden; text-overflow: ellipsis; }
  .lt-pj__card-paren { font-size: calc(22 * var(--u)); font-weight: 700; color: var(--pj-muted); }
  .lt-pj__card.is-done .lt-pj__card-name, .lt-pj__card.is-done .lt-pj__card-status { color: var(--pj-empty-text); }
  .lt-pj__dot { inline-size: calc(14 * var(--u)); block-size: calc(14 * var(--u)); min-inline-size: 8px; min-block-size: 8px; flex: none; border-radius: 50%; background: var(--pj-tone, var(--cs-primary)); }
  .lt-pj__card-status { display: flex; align-items: center; gap: calc(8 * var(--u)); min-width: 0; font-size: calc(22 * var(--u)); font-weight: 500; color: var(--pj-muted); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .lt-pj__card.is-done .lt-pj__card-status { font-weight: 700; }
  .lt-pj__card.is-current .lt-pj__card-status { font-weight: 700; color: var(--pj-tone-text, var(--cs-link)); }
  .lt-pj__check { inline-size: calc(22 * var(--u)); block-size: calc(22 * var(--u)); min-inline-size: 12px; min-block-size: 12px; flex: none; }
  .lt-pj__bonus { flex: none; padding: 0 calc(10 * var(--u)); border-radius: var(--cs-radius-pill); background: var(--cs-yellow-100); color: var(--cs-yellow-800); font-size: calc(18 * var(--u)); font-weight: 700; letter-spacing: 0; }

  /* 等待 */
  .lt-pj__wait-text { flex: 0 1 calc(1000 * var(--u)); min-width: 0; container-type: inline-size; display: flex; flex-direction: column; align-items: flex-start; gap: calc(24 * var(--u)); }
  .lt-pj__ready { margin: 0; font-size: calc(56 * var(--u)); line-height: 1.2; font-weight: 800; letter-spacing: .12em; color: var(--pj-muted); }
  .lt-pj__wait-h { margin: 0; display: flex; flex-wrap: wrap; align-items: center; gap: calc(16 * var(--u)) calc(28 * var(--u)); max-inline-size: 100%; font-size: inherit; }
  .lt-pj__pill--big { padding: calc(30 * var(--u)) calc(72 * var(--u)); font-size: min(calc(150 * var(--u)), calc((100cqi - 144 * var(--u)) / var(--lt-len, 3))); line-height: 1; }
  .lt-pj__wait-quota { font-size: calc(72 * var(--u)); font-weight: 800; color: var(--pj-ink); white-space: nowrap; }
  .lt-pj__left { margin: 0; display: flex; flex-wrap: wrap; align-items: center; gap: calc(16 * var(--u)); font-size: calc(44 * var(--u)); font-weight: 700; color: var(--pj-muted); }
  .lt-pj__left-icon { inline-size: calc(52 * var(--u)); block-size: calc(52 * var(--u)); flex: none; }
  .lt-pj__left-n { font-family: var(--cs-font-mono); font-size: calc(64 * var(--u)); font-weight: 700; color: var(--pj-ink); }
  .lt-pj__preview { margin: 0; font-size: calc(26 * var(--u)); color: var(--pj-muted); }
  .lt-pj__done-h { margin: 0; font-size: min(calc(110 * var(--u)), calc(100cqi / 7.4)); line-height: 1.15; font-weight: 900; color: var(--pj-ink); }

  /* 角落 */
  .lt-pj__foot { flex: none; display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: calc(8 * var(--u)) calc(24 * var(--u)); }
  .lt-pj__warn { flex: 1 1 100%; margin: 0; padding: calc(8 * var(--u)) calc(20 * var(--u)); border-radius: calc(12 * var(--u)); background: var(--cs-yellow-100); color: var(--cs-yellow-800); font-size: max(14px, calc(22 * var(--u))); font-weight: 700; }
  .lt-pj__brand { margin: 0; display: flex; align-items: baseline; gap: calc(12 * var(--u)); font-size: max(13px, calc(22 * var(--u))); color: var(--pj-muted); }
  .lt-pj__brand-name { font-weight: 800; }
  .lt-pj__url { font-family: var(--cs-font-en); font-weight: 700; }
  .lt-pj__keys { margin: 0; display: flex; flex-wrap: wrap; align-items: center; gap: calc(8 * var(--u)) calc(12 * var(--u)); }
  .lt-pj__key {
    display: inline-flex; align-items: center; gap: 8px; min-block-size: var(--cs-size-tap); padding: 0 10px;
    border: 0; border-radius: 10px; background: transparent; color: var(--pj-muted); font: inherit; font-size: max(13px, calc(18 * var(--u))); font-weight: 500; cursor: pointer;
  }
  .lt-pj__key:hover { color: var(--pj-ink); background: var(--pj-hover); }
  .lt-pj__key[aria-disabled='true'] { opacity: .6; cursor: progress; }
  .lt-pj__go { min-block-size: 52px; padding-inline: 28px; font-size: max(18px, calc(26 * var(--u))); }
  .lt-pj__kbd { font-family: var(--cs-font-mono); font-size: max(12px, calc(15 * var(--u))); font-weight: 700; line-height: 1.4; padding: 1px 10px; border: 2px solid currentColor; border-radius: 8px; }
  .lt-pj__kbd--text { font-family: var(--cs-font-sans); }

  .lt-pj__close {
    position: absolute; z-index: 3;
    inset-block-start: max(8px, calc(12 * var(--u)), env(safe-area-inset-top, 0px)); inset-inline-end: max(8px, calc(12 * var(--u)), env(safe-area-inset-right, 0px));
    display: flex; align-items: center; justify-content: center; inline-size: max(44px, calc(56 * var(--u))); block-size: max(44px, calc(56 * var(--u))); padding: 0;
    border: 0; border-radius: 50%; background: transparent; color: var(--pj-faint); cursor: pointer;
  }
  .lt-pj__close:hover { color: var(--pj-ink); background: var(--pj-hover); }
  .lt-pj__close svg { inline-size: max(22px, calc(28 * var(--u))); block-size: max(22px, calc(28 * var(--u))); }

  .lt-pj__msg {
    position: absolute; inset-inline-start: 50%; inset-block-start: calc(150 * var(--u)); z-index: 2; transform: translateX(-50%);
    margin: 0; inline-size: max-content; max-inline-size: calc(100% - 64px); padding: calc(18 * var(--u)) calc(36 * var(--u));
    border-radius: var(--cs-radius-pill); background: var(--cs-gray-900); color: #fff; text-align: center;
    font-size: max(16px, calc(32 * var(--u))); font-weight: 800; line-height: 1.4; box-shadow: 0 8px 24px rgb(3 22 51 / .3);
  }

  /* 直式螢幕（手機） */
  .lt-pj.is-portrait {
    --u: min(calc(100vw / 760), calc(100vh / 1350));
    padding-block-start: max(calc(40 * var(--u)), 16px, env(safe-area-inset-top, 0px));
    padding-inline: max(16px, env(safe-area-inset-left, 0px)) max(16px, env(safe-area-inset-right, 0px));
    gap: calc(24 * var(--u));
  }
  @supports (height: 100dvh) {
    .lt-pj.is-portrait { --u: min(calc(100vw / 760), calc(100dvh / 1350)); }
  }
  .lt-pj.is-portrait .lt-pj__head { flex-wrap: wrap; gap: calc(12 * var(--u)) calc(20 * var(--u)); }
  .lt-pj.is-portrait .lt-pj__hero { flex-direction: column; gap: calc(28 * var(--u)); }
  .lt-pj.is-portrait .lt-pj__hero.is-batch { gap: calc(24 * var(--u)); }
  .lt-pj.is-portrait .lt-pj__hero-text { flex: none; inline-size: 100%; max-inline-size: none; }
  .lt-pj.is-portrait .lt-pj__hero.is-batch .lt-pj__hero-text { flex: 0 1 auto; block-size: 100%; }
  /* 高度不夠時（名字折行、小手機）先縮吉祥物，再縮名字：不要讓「恭喜」往上疊到進度那一行 */
  .lt-pj.is-portrait .lt-pj__mascot-circle { flex: 0 1 auto; min-block-size: 0; aspect-ratio: 1; inline-size: auto; block-size: calc(260 * var(--u)); }
  .lt-pj.is-portrait .lt-pj__mascot-circle.is-wait { block-size: calc(300 * var(--u)); }
  .lt-pj.is-portrait .lt-pj__mascot-circle.is-small { block-size: calc(180 * var(--u)); }
  .lt-pj.is-portrait .lt-pj__name { font-size: clamp(calc(40 * var(--u)), min(calc(92cqi / var(--lt-len, 3)), 9.5dvh), calc(260 * var(--u))); }
  .lt-pj.is-portrait .lt-pj__extra { min-block-size: 0; font-size: calc(52 * var(--u)); }
  .lt-pj.is-portrait .lt-pj__wait-text { flex: none; inline-size: 100%; align-items: center; text-align: center; }
  .lt-pj.is-portrait .lt-pj__wait-h, .lt-pj.is-portrait .lt-pj__left { justify-content: center; }
  .lt-pj.is-portrait .lt-pj__cards { grid-template-columns: repeat(2, minmax(0, 1fr)); max-block-size: calc(2 * 120 * var(--u) + var(--pj-gap) + 8 * var(--u)); }
  .lt-pj.is-portrait .lt-pj__card { block-size: calc(120 * var(--u)); }
  .lt-pj.is-portrait .lt-pj__slots { grid-template-columns: repeat(var(--pj-cols, 2), minmax(0, 1fr)); max-block-size: calc(4 * 72 * var(--u) + 3 * 12 * var(--u) + 8 * var(--u)); }
  .lt-pj.is-portrait .lt-pj__foot { justify-content: center; }
  .lt-pj.is-portrait .lt-pj__keys { justify-content: center; inline-size: 100%; }
  .lt-pj.is-portrait .lt-pj__go { flex: 1 1 100%; margin-block-end: var(--cs-shadow-depth); }

  @media (prefers-reduced-motion: reduce) {
    .lt-pj__mascot.is-float,
    .lt-pj__hero-text.is-landed .lt-pj__congrats, .lt-pj__hero-text.is-landed .lt-pj__extra, .lt-pj__hero-text.is-landed .lt-pj__cell-extra,
    .lt-pj__hero-text.is-landed .lt-pj__name, .lt-pj__hero-text.is-landed .lt-pj__cell-name { animation: none; }
  }
}
</style>
