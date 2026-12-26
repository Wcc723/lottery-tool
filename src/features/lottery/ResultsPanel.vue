<script setup lang="ts">
/**
 * 得獎名單（Main、MobileReady 設計稿）：照獎項分組，進行中的獎用列表（時間、名字、部門、不在場、重抽），抽完的獎用小方塊，
 * 多的收起來；上面有已抽幾名、複製、匯出 CSV、撤銷上一次。
 * 開獎前一律是空的（站長 2026-12-03「得獎名單的範例預設先移除」）：桌機是空狀態，手機列出獎項的開獎順序（先開哪一個）。
 */
import { computed, reactive, useId, useTemplateRef } from 'vue'
import { useI18n } from '../../i18n'
import * as draw from '../../lib/draw.mjs'
import type { DrawRecord, PrizeGroup } from '../../lib/draw.mjs'
import { formatTime } from '../../lib/format.mjs'
import { toneStyle } from '../../lib/palette.mjs'
import CopyButton from '../../components/CopyButton.vue'
import { MASCOT } from '../../components/brand.mjs'
import { useSession, useSessionEvent } from './use-session'
import { useHomeUi } from './home-ui'
import { CHIP_LIMIT, ROW_LIMIT, eventLive, groupsWithRecords, resultMeta, tileStatus } from './setup.mjs'
import HomeIcon from './HomeIcon.vue'

const emit = defineEmits<{ continue: [] }>()
const i18n = useI18n()
const { t } = i18n
const session = useSession()
const ui = useHomeUi()
const heading = useTemplateRef<HTMLHeadingElement>('heading')
const ids = { heading: useId(), why: useId() }

const expanded = reactive<Record<string, boolean>>({})
const resetExpanded = () => { for (const k of Object.keys(expanded)) delete expanded[k] }
useSessionEvent('started', resetExpanded)
useSessionEvent('loaded', resetExpanded)
useSessionEvent('cleared', resetExpanded)

const ev = computed(() => { void session.rev; return session.event })
const progress = computed(() => session.progress)
const groups = computed<PrizeGroup[]>(() => { void session.rev; return ev.value ? groupsWithRecords(ev.value) : [] })
const hasRecords = computed(() => groups.value.length > 0)
const undoTitle = computed(() => (session.undoPreview ? session.undoText(session.undoPreview) : ''))
const live = computed(() => { void session.rev; return eventLive(session.event) && !session.ui.hostOpen })

const metaText = computed(() => {
  const m = resultMeta(progress.value, session.setup.prizes)
  if (m.key === 'none') return t('results.meta.none')
  if (m.key === 'count') return t('results.meta.count', { n: m.won })
  return t('results.meta.quota', { n: m.won, total: m.total })
})

const time = (at: string) => formatTime(at, i18n.locale)
const extraOf = (r: DrawRecord) => (ev.value ? draw.extraText(ev.value, r) : '')
const nameOf = (r: DrawRecord) => (ev.value ? draw.nameText(ev.value, r) : '')
const keyOf = (g: PrizeGroup) => g.prize.id
function tile(g: PrizeGroup) {
  const done = !!progress.value?.done
  const st = tileStatus(g, done)
  const asList = st.current || g.prize.implicit
  const limit = asList ? ROW_LIMIT : CHIP_LIMIT
  const open = !!expanded[keyOf(g)] || g.records.length <= limit
  return {
    st, asList, limit,
    tone: g.prize.implicit ? 'blue' : g.prize.color,
    name: session.prizeName(g.prize),
    status: t(`results.status.${st.key}`, { n: st.won, quota: st.quota }),
    records: open ? g.records : g.records.slice(0, limit),
    hidden: g.records.length - limit,
  }
}
const tiles = computed(() => groups.value.map((g) => ({ g, ...tile(g) })))

/** 手機、沒有得獎者：列出開獎順序 */
const plan = computed(() => session.setup.prizes.map((p, i) => ({
  id: p.id, name: p.name.trim() || t('session.prize.untitled'), quota: p.quota, first: i === 0, style: toneStyle(p.color),
})))

const copyText = () => session.resultText()
function onCsv() {
  session.exportCsv()
}
async function onUndo() {
  const info = await session.askUndo(ui.confirm)
  if (info) ui.notify(session.undoText(info))
}
function toggle(g: PrizeGroup) {
  const k = keyOf(g)
  expanded[k] = !expanded[k]
}
async function clearResults() {
  const at = session.rev
  const ok = await ui.confirm({
    title: t('results.clearConfirm.title'), message: t('results.clearConfirm.message'), confirm: t('results.clearConfirm.confirm'), danger: true,
  })
  if (!ok) return
  if (session.rev !== at) return clearResults() // 問的時候另一個分頁又抽了：再問一次
  session.resetResults()
  ui.notify(t('results.live.cleared'))
  focusHeading()
}
function focusHeading() {
  heading.value?.focus()
}
defineExpose({ focusHeading, root: () => heading.value })
</script>

<template>
  <section :class="['lt-res', !hasRecords && 'is-empty', !hasRecords && !session.setup.prizes.length && 'is-noprize']" :aria-labelledby="ids.heading">
    <div class="lt-res__head">
      <h2 :id="ids.heading" ref="heading" class="lt-res__title" tabindex="-1">{{ t('results.h2') }}</h2>
      <span class="lt-res__meta" role="status">{{ metaText }}</span>
      <div class="lt-res__btns">
        <CopyButton :text="copyText" small :disabled="!hasRecords" :aria-describedby="hasRecords ? undefined : ids.why" />
        <button type="button" class="b3d-lite lt-btn-sm" :disabled="!hasRecords" :aria-describedby="hasRecords ? undefined : ids.why" @click="onCsv">
          <HomeIcon name="download" :size="16" />{{ t('tool.common.csv') }}
        </button>
        <button type="button" :class="['b3d-lite', 'lt-btn-sm', !session.canUndo && 'lt-res__undo--off']" :disabled="!session.canUndo" :title="undoTitle || undefined" @click="onUndo">
          <HomeIcon name="undo" :size="16" />{{ t('results.undo') }}
        </button>
        <slot name="actions" />
      </div>
    </div>

    <div v-if="live || hasRecords" class="lt-res__note">
      <button v-if="live" type="button" class="b3d-lite lt-btn-sm" @click="emit('continue')">{{ t('draw.continue') }}</button>
      <button v-if="hasRecords" type="button" class="lt-textbtn lt-textbtn--danger" @click="clearResults">{{ t('results.clear') }}</button>
    </div>

    <div v-if="hasRecords" class="lt-res__grid">
      <div v-for="x in tiles" :key="x.g.prize.id" :class="['lt-res__tile', x.st.current && 'is-current']" :style="toneStyle(x.tone)">
        <div class="lt-res__tile-head">
          <span class="lt-dot" aria-hidden="true" />
          <h3 class="lt-res__prize">{{ x.name }}</h3>
          <span v-if="x.g.prize.bonus" class="lt-badge lt-badge--yellow">{{ t('results.bonus') }}</span>
          <span :class="['lt-res__status', `is-${x.st.key}`]">{{ x.status }}</span>
        </div>
        <ol v-if="x.asList" class="lt-res__rows">
          <li v-for="r in x.records" :key="r.id" :class="['lt-res__row', r.status === 'absent' && 'is-absent']">
            <span class="lt-res__time">{{ time(r.at) }}</span>
            <s v-if="r.status === 'absent'" class="lt-res__name">{{ nameOf(r) }}</s>
            <span v-else class="lt-res__name">{{ nameOf(r) }}</span>
            <span v-if="extraOf(r)" class="lt-res__extra">{{ extraOf(r) }}</span>
            <span v-if="r.status === 'absent'" class="lt-badge lt-badge--red">{{ t('results.absent') }}</span>
            <span v-if="r.replaces" class="lt-badge lt-badge--blue">{{ t('results.redraw') }}</span>
          </li>
        </ol>
        <ul v-else class="lt-res__chips">
          <li
            v-for="r in x.records"
            :key="r.id"
            :class="['lt-res__chip', r.status === 'absent' && 'is-absent']"
            :title="t('results.chipTitle', { n: r.slot, time: time(r.at) })"
          >
            <s v-if="r.status === 'absent'">{{ nameOf(r) }}</s>
            <template v-else>{{ nameOf(r) }}</template>
            <span v-if="extraOf(r)" class="lt-res__chip-sub">{{ extraOf(r) }}</span>
            <span v-if="r.status === 'absent'" class="lt-badge lt-badge--red">{{ t('results.absent') }}</span>
            <span v-if="r.replaces" class="lt-badge lt-badge--blue">{{ t('results.redraw') }}</span>
          </li>
        </ul>
        <button v-if="x.hidden > 0" type="button" class="lt-textbtn lt-res__more" :aria-expanded="expanded[keyOf(x.g)] ? 'true' : 'false'" @click="toggle(x.g)">
          {{ expanded[keyOf(x.g)] ? t('results.less') : t('results.more', { n: x.hidden }) }}
        </button>
      </div>
    </div>
    <template v-else>
      <div class="lt-res__empty">
        <img class="lt-res__mascot" :src="MASCOT.think.src" alt="" width="88" height="88" loading="lazy">
        <p class="lt-res__empty-title">{{ t('results.empty.title') }}</p>
        <p class="lt-res__empty-text">{{ t('results.empty.text') }}</p>
      </div>
      <ol v-if="plan.length" class="lt-res__plan">
        <li v-for="p in plan" :key="p.id" :class="['lt-res__plan-item', p.first && 'is-next']" :style="p.style">
          <span class="lt-dot lt-dot--lg" aria-hidden="true" />
          <span class="lt-res__plan-name">{{ p.name }}</span>
          <span v-if="p.first" class="lt-badge lt-badge--blue">{{ t('results.first') }}</span>
          <span class="lt-res__plan-q">{{ t('results.planQuota', { n: p.quota }) }}</span>
        </li>
      </ol>
      <div v-else class="lt-res__empty-phone">
        <p class="lt-res__empty-title">{{ t('results.empty.title') }}</p>
        <p class="lt-res__empty-text">{{ t('results.empty.text') }}</p>
      </div>
    </template>
    <p :id="ids.why" class="lt-res__why">{{ t('results.why') }}</p>
  </section>
</template>

<style>
@layer cs.components {
  .lt-res { display: flex; flex-direction: column; gap: 16px; min-width: 0; padding-block-start: 24px; border-block-start: var(--cs-size-border) solid var(--cs-line); }
  .lt-res__head { display: flex; flex-wrap: wrap; align-items: center; gap: 12px; }
  .lt-res__title { font-size: 22px; }
  .lt-res__title:focus { outline: none; }
  .lt-res__title:focus-visible { outline: var(--cs-size-focus-ring) solid var(--cs-primary); outline-offset: var(--cs-size-focus-offset); }
  .lt-res__meta { color: var(--cs-text-2); font-size: 14px; }
  .lt-res__btns { display: flex; flex-wrap: wrap; gap: 8px; margin-inline-start: auto; padding-block-end: var(--cs-shadow-depth); }
  .lt-res__btns button:disabled { border-color: var(--cs-line); background: var(--cs-section); color: var(--cs-mute); box-shadow: none; cursor: not-allowed; }
  .lt-res__note { display: flex; flex-wrap: wrap; align-items: center; gap: 6px 12px; color: var(--cs-text-2); font-size: 14px; padding-block-end: var(--cs-shadow-depth); }
  .lt-res__grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(420px, 100%), 1fr)); align-items: start; gap: 16px; }
  .lt-res__tile {
    display: flex; flex-direction: column; gap: 12px; min-width: 0; padding: 16px 18px;
    border: var(--cs-size-border) solid var(--cs-line); border-radius: var(--cs-radius-tile); background: var(--cs-bg);
  }
  .lt-res__tile.is-current { gap: 10px; border-color: var(--cs-subtle); background: var(--cs-gray-50); }
  .lt-res__tile-head { display: flex; flex-wrap: wrap; align-items: center; gap: 6px 10px; }
  .lt-res__prize { font-size: 17px; overflow-wrap: anywhere; }
  .lt-res__status { color: var(--cs-text-2); font-size: 14px; font-weight: 700; }
  .lt-res__status.is-full { color: var(--cs-green-600); }
  .lt-res__status.is-current { color: var(--cs-link); }
  .lt-res__rows { display: flex; flex-direction: column; gap: 6px; margin: 0; padding: 0; list-style: none; font-size: 15px; }
  .lt-res__row { display: flex; flex-wrap: wrap; align-items: center; gap: 4px 12px; min-block-size: 36px; }
  .lt-res__row.is-absent { color: var(--cs-mute); }
  .lt-res__time { font-family: var(--cs-font-mono); font-size: 13px; color: var(--cs-text-2); }
  .lt-res__name { min-width: 0; font-weight: 700; overflow-wrap: anywhere; }
  .lt-res__extra { color: var(--cs-text-2); font-size: 13px; }
  .lt-res__chips { display: flex; flex-wrap: wrap; gap: 8px; margin: 0; padding: 0; list-style: none; }
  .lt-res__chip {
    display: inline-flex; flex-wrap: wrap; align-items: center; gap: 4px 8px; max-inline-size: 100%; padding: 6px 12px;
    border: 1px solid var(--lt-tone-line); border-radius: var(--cs-radius-pill); background: var(--lt-tone-soft); color: var(--cs-text);
    font-size: 15px; font-weight: 700; overflow-wrap: anywhere;
  }
  .lt-res__chip.is-absent { border-color: var(--cs-line); background: var(--cs-section); color: var(--cs-text-2); }
  .lt-res__chip-sub { color: var(--cs-text-2); font-size: 13px; font-weight: 500; }
  .lt-res__more { align-self: flex-start; padding-inline: 0; }
  .lt-res__empty { display: flex; flex-direction: column; align-items: center; gap: 6px; padding: 16px; text-align: center; }
  .lt-res__mascot { inline-size: 88px; block-size: 88px; }
  .lt-res__empty-title { font-size: 17px; font-weight: 700; }
  .lt-res__empty-text { max-inline-size: 34em; color: var(--cs-text-2); font-size: 15px; line-height: 1.7; }
  .lt-res__plan, .lt-res__empty-phone { display: none; }
  .lt-res__why {
    position: absolute; inline-size: 1px; block-size: 1px; margin: -1px; padding: 0; overflow: hidden; clip-path: inset(50%); white-space: nowrap; border: 0;
  }

  @media (max-width: 639px) {
    .lt-res { gap: 12px; padding-block-start: 0; border: 0; }
    /* 抽完會捲到這個標題：讓開黏在上緣的分頁列 */
    .lt-res__title { font-size: 18px; scroll-margin-block-start: 64px; }
    .lt-res__btns { flex: 1 1 100%; display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 10px; margin-inline-start: 0; }
    .lt-res__btns button { min-block-size: 48px; font-size: 16px; }
    .lt-res__undo--off { display: none; }
    .lt-res__btns .lt-res__announce { grid-column: 1 / -1; order: -1; }
    .lt-res.is-noprize .lt-res__btns { display: none; }
    .lt-res__empty { display: none; }
    .lt-res__plan { display: flex; flex-direction: column; gap: 8px; margin: 0; padding: 0; list-style: none; }
    .lt-res__empty-phone { display: flex; flex-direction: column; gap: 4px; }
    .lt-res__plan-item {
      display: flex; align-items: center; gap: 10px; min-block-size: 52px; padding: 8px 14px;
      border: var(--cs-size-border) solid var(--cs-line); border-radius: var(--cs-radius-tile); background: var(--cs-bg);
    }
    .lt-res__plan-item.is-next { border-color: var(--cs-subtle); background: var(--cs-gray-50); }
    .lt-res__plan-name { min-width: 0; font-size: 16px; font-weight: 700; overflow-wrap: anywhere; }
    .lt-res__plan-q { flex: none; margin-inline-start: auto; color: var(--cs-text-2); font-family: var(--cs-font-mono); font-size: 15px; font-weight: 700; }
    .lt-res.is-empty .lt-res__why {
      position: static; inline-size: auto; block-size: auto; margin: 0; overflow: visible; clip-path: none; white-space: normal;
      color: var(--cs-text-2); font-size: 13px; line-height: 1.7;
    }
    .lt-res.is-noprize .lt-res__why { display: none; }
    .lt-res__tile { padding: 14px; }
  }
}
</style>
