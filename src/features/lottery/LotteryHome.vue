<script setup lang="ts">
/**
 * 抽獎工具卡的本體（ToolCard 的 slot）：設定、選項、開始抽獎、得獎名單、手機的分頁與開獎列。
 * 首頁（名單抽獎、號碼 1 到 N）與留言抽獎頁（mode="comments"，pages/CommentsPage.vue）都用這一個。
 * Main、Mobile、MobileReady 設計稿；原型 views/main.js。
 *
 * 版面：
 *   桌機（640px 以上）：左「1 抽獎名單」（名單、號碼，或留言抽獎的 slot）、右「2 獎項」，下面是選項列、動作列、得獎名單
 *   手機：上面是「名單、獎項、結果」分頁（CSS 依 data-phone-tab 藏其他面板），最後是開獎列（PhoneBar，不固定在視窗底部）
 *   主持台開著（session.ui.hostOpen）：設定與結果收起來，放 host slot（主持控制台，手機也有自己的大按鈕，開獎列不出現）
 *   留言抽獎：comments slot 放在左欄；桌機（split）時 commentsSide 放獎項下面、commentsEnd 放動作列後面
 *
 * 這裡管的流程：開始抽獎（先檢查、上一場有結果時先問）、繼續開獎、投影模式、改過設定的提醒、
 * 上次自動保存的進度（一律自動保存，站長 2026-12-03；寫不進去時提示一次）、開獎結束後捲到得獎名單。
 * 確認框與畫面提示由這裡提供給子元件（home-ui.ts）。字在 messages/home 的 list、numbers、prizes、draw、results；
 * 留言抽獎頁經 tool.config.mjs 的 messagesFrom 帶上 prizes、draw、results，左欄標題與動作列那句用自己的 comments.*
 */
import { computed, nextTick, provide, ref, useId, useTemplateRef, watch } from 'vue'
import { useI18n } from '../../i18n'
import { announce } from '../../composables/use-announce'
import { prefersReducedMotion } from '../../composables/use-reduced-motion'
import { useSession, useSessionEvent } from './use-session'
import type { HomeMode } from './session.mjs'
import type { Person } from '../../lib/names.mjs'
import { HOME_UI, homeSamples, usePhoneQuery, type ChooseOptions, type ConfirmOptions, type HomeUi, type PhoneTab, type ToastKind } from './home-ui'
import { eventLive, listSwapped, oldEvent, rangeInfo, samePeople, sampleOf, setupStale, validate, type Validation } from './setup.mjs'
import ListSource from './ListSource.vue'
import NumbersSource from './NumbersSource.vue'
import PrizeEditor from './PrizeEditor.vue'
import DrawOptions from './DrawOptions.vue'
import ResultsPanel from './ResultsPanel.vue'
import PhoneBar from './PhoneBar.vue'
import ConfirmDialog from './ConfirmDialog.vue'
import HomeToast from './HomeToast.vue'
import HomeIcon from './HomeIcon.vue'

const props = defineProps<{ mode: string }>()
const i18n = useI18n()
const { t } = i18n
const session = useSession()
const root = useTemplateRef<HTMLDivElement>('root')
const confirmDlg = useTemplateRef<InstanceType<typeof ConfirmDialog>>('confirmDlg')
const toast = useTemplateRef<InstanceType<typeof HomeToast>>('toast')
const listSource = useTemplateRef<InstanceType<typeof ListSource>>('listSource')
const numbersSource = useTemplateRef<InstanceType<typeof NumbersSource>>('numbersSource')
const prizeEditor = useTemplateRef<InstanceType<typeof PrizeEditor>>('prizeEditor')
const results = useTemplateRef<InstanceType<typeof ResultsPanel>>('results')

const isPhone = usePhoneQuery()
const phoneTab = ref<PhoneTab>('list')
const samples = homeSamples(t, session.page)
const ui: HomeUi = {
  notify: (text: string, kind?: ToastKind) => toast.value?.show(text, kind),
  confirm: (o: ConfirmOptions) => confirmDlg.value?.ask(o) ?? Promise.resolve(false),
  choose: (o: ChooseOptions) => confirmDlg.value?.choose(o) ?? Promise.resolve(null),
  isPhone,
  phoneTab,
  samples,
}
provide(HOME_UI, ui)

const ids = {
  tabList: useId(), tabPrizes: useId(), tabResults: useId(), panelList: useId(), panelPrizes: useId(), panelOptions: useId(), panelResults: useId(),
  hint: useId(),
}
const mode = computed<HomeMode>(() => (props.mode === 'numbers' || props.mode === 'comments' ? props.mode : 'list'))

// ── 檢查與狀態 ──
const validation = computed<Validation>(() => validate({
  mode: mode.value, count: session.pool.count, rangeError: mode.value === 'numbers' ? rangeInfo(session.setup.range).error : null, prizes: session.setup.prizes,
}))
/** 留言抽獎：貼的留言不存檔，重新整理後框裡是自動放回的範例。這時的名單不算數，不能拿來比、也不能拿來蓋掉自己那一場 */
const sampleShown = computed(() => mode.value === 'comments' && session.commentsSample && session.broughtBack)
const changed = computed(() => {
  void session.rev
  const ev = session.event
  return !!ev && !session.ui.hostOpen && setupStale(ev, session.setup, mode.value, sampleShown.value ? ev.people : session.people)
})
/** 之前開的那一場（還沒抽完）怎麼辦：接著開、照畫面上的設定重開、先問 */
const old = computed(() => { void session.rev; return oldEvent(session.event, changed.value, sampleShown.value, session.people) })
// 要重開的那一場當成沒開過：不出現「繼續開獎」和「改過的設定不會套用到這一場」
const live = computed(() => { void session.rev; return eventLive(session.event) && old.value !== 'replace' })
const canContinue = computed(() => live.value && !session.ui.hostOpen)
const stale = computed(() => canContinue.value && changed.value)
const whyShown = ref(false)
const whyText = computed(() => (whyShown.value && !validation.value.ok ? t(validation.value.key) : ''))
watch(() => validation.value.ok, (ok) => { if (ok) whyShown.value = false })
const restoredHidden = ref(false)
/** 自動保存一律開著，重新整理就會還原：只在還原了一場沒抽完的開獎時提一句（有「繼續開獎」可以按），其他時候不多說 */
const showRestored = computed(() => session.restored && canContinue.value && !restoredHidden.value)
const prizeHint = computed(() => (mode.value === 'comments' && session.setup.prizes.length
  ? t('prizes.hintComments', { n: session.setup.prizes.length, total: session.setup.prizes.reduce((s, p) => s + p.quota, 0) })
  : t('prizes.hint')))
/** 留言抽獎的那句（要錄影就開投影模式）與左欄標題是留言抽獎頁自己的字（messages/comments），只在留言模式用 */
const actHint = computed(() => t(mode.value === 'comments' ? 'comments.pool.recordHint' : 'draw.hint'))
/** 左欄標題：名單模式「抽獎名單」、號碼模式「號碼範圍」（站長 2026-12-07 把「誰來抽」改成「抽獎名單」後，號碼模式不能再共用，下面寫的是不用打名單） */
const sourceH2 = computed(() => t(mode.value === 'comments' ? 'comments.h2' : mode.value === 'numbers' ? 'numbers.h2' : 'list.h2'))
/** 留言抽獎在桌機分兩欄（輸入與規則在左、整理結果與公告在獎項下面、聲明在最後），手機疊成一欄 */
const split = computed(() => !isPhone.value)

// ── 手機的分頁 ──
const TABS: PhoneTab[] = ['list', 'prizes', 'results']
const tabIds: Record<PhoneTab, string> = { list: ids.tabList, prizes: ids.tabPrizes, results: ids.tabResults }
const tabControls: Record<PhoneTab, string> = {
  list: ids.panelList, prizes: `${ids.panelPrizes} ${ids.panelOptions}`, results: ids.panelResults,
}
const tabLabel = (tab: PhoneTab) => (tab === 'list' ? t(`draw.tabs.${mode.value}`) : t(`draw.tabs.${tab}`))
const tabCount = (tab: PhoneTab) => {
  void session.rev
  const n = tab === 'list' ? session.pool.count : tab === 'prizes' ? session.setup.prizes.length : session.progress?.totalWon ?? 0
  return n > 0 ? i18n.n(n) : ''
}
/** 手機才是分頁：tabpanel 的 role 與名稱只在手機加（桌機三塊都看得到，不是分頁） */
const panel = (tab: PhoneTab) => (isPhone.value ? { role: 'tabpanel', 'aria-labelledby': tabIds[tab] } : {})
async function setTab(tab: PhoneTab, focus = false) {
  phoneTab.value = tab
  if (!focus) return
  await nextTick()
  root.value?.querySelector<HTMLButtonElement>(`#${CSS.escape(tabIds[tab])}`)?.focus()
}
function onTabKey(e: KeyboardEvent, tab: PhoneTab) {
  const i = TABS.indexOf(tab)
  const n = TABS.length
  const j = e.key === 'ArrowLeft' ? (i + n - 1) % n : e.key === 'ArrowRight' ? (i + 1) % n : e.key === 'Home' ? 0 : e.key === 'End' ? n - 1 : -1
  if (j < 0) return
  e.preventDefault()
  void setTab(TABS[j], true)
}

// ── 換模式（首頁的名單、號碼）：分頁回到名單。留言抽獎在自己的頁，範例獎項一開始就是那頁的（home-ui.ts） ──
watch(mode, () => {
  phoneTab.value = 'list'
  whyShown.value = false
})

// ── 開始、繼續、投影 ──
function scrollIntoView(el: Element | null | undefined) {
  el?.scrollIntoView({ block: 'start', behavior: prefersReducedMotion() ? 'auto' : 'smooth' })
}
async function showWhy(v: Validation) {
  if (v.ok) return
  whyShown.value = true
  announce(t(v.key), { assertive: true })
  if (v.field === 'prizes') await setTab('prizes')
  else if (v.field !== 'comments') await setTab('list')
  await nextTick()
  if (v.field === 'list') listSource.value?.focus()
  else if (v.field === 'range') numbersSource.value?.focus()
  else if (v.field === 'prizes' && v.prize != null) prizeEditor.value?.focusPrize(v.prize)
}
/** 這一場已經抽出幾位（不算不在場的） */
const wonCount = computed(() => { void session.rev; return session.event?.records.filter((r) => r.status === 'won').length ?? 0 })
/** 設定改過了，舊的那一場還在：抽出過人的，講清楚重新開始會清掉幾位 */
const staleText = computed(() => (!stale.value ? '' : wonCount.value ? t('draw.staleDrawn', { n: wonCount.value }) : t('draw.stale')))
/** 上一場有結果時先問（結果會被清掉） */
async function confirmStartOver() {
  for (;;) {
    const ev = session.event, at = session.rev
    if (!ev || !ev.records.length) return true
    const won = ev.records.filter((r) => r.status === 'won').length
    if (!(await ui.confirm({
      title: t('draw.restart.title'), message: t('draw.restart.message', { n: won }), confirm: t('draw.restart.confirm'), danger: true,
    }))) return false
    if (session.rev === at) return true // 問的時候另一個分頁又抽了：照新的人數再問一次
  }
}
/** 右邊還有一欄姓名、主辦人還沒說要不要算：先帶去回答，不開始（少抽、抽到別人都不行） */
async function sidesOk() {
  if (mode.value !== 'list' || !session.parsed.sides?.ask) return true
  await setTab('list')
  await nextTick()
  await listSource.value?.askSides()
  return false
}
/** 留言抽獎：重新整理後框裡是自動放回的範例，不能拿來開新的一場。先請主辦人把留言再貼一次；只想試玩的可以選用範例抽。
 * 回 null 不開始；不然回一個函式，真的要開始那一刻才叫：選了用範例的到那時才算數，中間按了取消，下次照樣問 */
async function commentsOk(): Promise<(() => void) | null> {
  if (!session.needComments) return () => {}
  const r = await ui.choose({
    title: t('comments.again.title'), message: t('comments.again.message'), confirm: t('comments.again.confirm'), other: t('comments.again.other'),
  })
  if (r === 'other') return () => session.acceptSample()
  if (r !== 'yes') return null
  await setTab('list')
  await nextTick()
  // 整段選起來：不管用哪一種方式貼，都是換掉範例，不會接在範例中間
  const box = root.value?.querySelector<HTMLTextAreaElement>('[data-lt-comments="paste"]')
  box?.focus()
  box?.select()
  box?.scrollIntoView({ block: 'center' })
  return null
}
/** 看不準哪一欄是姓名時，開始前先問：默默抽下去，抽出來的可能是編號或部門。要去選欄位、取消都回 false */
async function columnOk() {
  for (;;) {
    const p = session.parsed
    if (mode.value !== 'list' || !p.unsure) return true
    const r = await ui.choose({ title: t('list.column.title'), message: t('list.column.message', { sample: sampleOf(p) }), confirm: t('list.column.pick'), other: t('list.column.keep') })
    if (r === 'yes') { await setTab('list'); await nextTick(); await listSource.value?.pickColumn() }
    if (r !== 'other') return false
    // 問的時候另一個分頁又改了名單：照新的再看一次
    if (session.parsed.nameCol === p.nameCol && sampleOf(session.parsed) === sampleOf(p)) session.setup.listOptions = { ...session.setup.listOptions, nameCol: p.nameCol }
  }
}
async function onStart(): Promise<void> {
  session.prepare()
  const go = await commentsOk()
  if (!go) return
  const v = validation.value
  if (!(await sidesOk())) return
  if (!v.ok) return showWhy(v)
  if (!(await columnOk())) return
  if (!(await confirmStartOver())) return
  go()
  if (session.startEvent()) return
  if (session.needComments) return onStart() // 問的時候另一個分頁又存了一次：重新問
  if (await sidesOk()) ui.notify(t('draw.errors.listEmpty'), 'warn')
}
/** 手機底部的按鈕在還不能開始時按：先把剛打的名單整理好，其實可以了就直接開始 */
function onWhy() {
  const was = validation.value.ok
  session.prepare()
  return !was && validation.value.ok ? onStart() : showWhy(validation.value)
}
/** 選過「接著抽舊名單」的是哪一場、哪一份新名單：兩樣都沒變就不重複問 */
let keptOld: { event: string, people: readonly Person[] } | null = null
/** 要接著抽的那一場，名單已經整份換成另一批人 */
const swapped = () => !!session.event && old.value === 'ask' && listSwapped(session.event.people, session.people)
/**
 * 要接著抽舊的那一場之前：名單整份換過就先問要抽哪一份。以前手機的「繼續開獎」不問，抽到的是舊名單的人（2026-12-25）。
 * 只加人、改錯字、改獎項的不問，照舊接著抽。所有會接著抽的按鈕都要先走這裡。
 * 回 'old' 接著抽舊的、'new' 用新名單重開、null 取消
 */
async function whichList(): Promise<'old' | 'new' | null> {
  for (;;) {
    const ev = session.event, at = session.rev, people = session.people
    if (!ev || !swapped() || (keptOld?.event === ev.createdAt && samePeople(keptOld.people, people))) return 'old'
    const r = await ui.choose({
      title: t('draw.swap.title'), message: t('draw.swap.message', { n: ev.records.filter((x) => x.status === 'won').length }),
      confirm: t('draw.swap.fresh'), other: t('draw.swap.keep'), first: { label: t('draw.swap.export'), run: () => { session.exportCsv() } },
    })
    if (r === null) return null
    if (session.rev !== at || !samePeople(people, session.people)) continue // 問的時候另一個分頁又抽了、又換了名單：照新的再問一次
    if (r === 'yes') return 'new'
    keptOld = { event: ev.createdAt, people }
    return 'old'
  }
}
/** 選了「用新名單重新開始」：獎項名額沒填好就先帶去改，舊的那一場不動 */
async function startNew(): Promise<unknown> {
  const go = await commentsOk()
  if (!go || !(await sidesOk())) return null
  if (!validation.value.ok) return void showWhy(validation.value)
  if (!(await columnOk())) return null
  go()
  return session.startEvent() ?? (session.needComments ? startNew() : null)
}
/** 接著開上一場：改過的活動名稱帶進去。重新整理後框裡換回範例時，範例的名稱不能蓋掉自己的；換回範例之後自己又打的名稱要算 */
function reopen() {
  if (!sampleShown.value || session.setup.title !== t('comments.sample.title')) session.syncTitle()
  if (!session.ui.hostOpen) session.openHost()
}
async function onContinue() {
  session.prepare()
  // 「得獎名單」那區的「繼續開獎」還在：要重開的那一場一樣照畫面上的設定
  if (old.value === 'replace') return onStart()
  const which = await whichList()
  if (which === 'new') await startNew()
  else if (which) reopen()
}
async function onProjector(): Promise<void> {
  session.prepare()
  const v = validation.value
  // 抽過人、設定又改過：先問。名單是空的、號碼範圍不對時沒有新的可以開，照舊接著開
  if (live.value && !swapped() && (old.value === 'keep' || !v.ok)) {
    reopen()
    session.openProjector()
    return
  }
  if (live.value && swapped()) {
    const which = await whichList()
    if (which === 'old') { reopen(); session.openProjector() } else if (which && await startNew()) session.openProjector('waiting')
    return
  }
  const go = await commentsOk()
  if (!go) return
  if (!(await sidesOk())) return
  if (!v.ok) return showWhy(v)
  if (!(await columnOk()) || !(await confirmStartOver())) return
  go()
  if (session.startEvent()) session.openProjector('waiting')
  else if (session.needComments) return onProjector()
  else await sidesOk()
}

useSessionEvent('started', () => { restoredHidden.value = true })
useSessionEvent('loaded', () => { restoredHidden.value = true })
useSessionEvent('cleared', () => { whyShown.value = false })
useSessionEvent('saveFailed', () => ui.notify(t('draw.storage.failed'), 'warn'))
watch(() => session.ui.hostOpen, async (open) => {
  if (!open) return
  await nextTick()
  scrollIntoView(root.value?.closest('.lt-card'))
})
useSessionEvent('ended', async () => {
  if (isPhone.value) phoneTab.value = 'results'
  await nextTick()
  const heading = results.value?.root()
  scrollIntoView(heading)
  results.value?.focusHeading()
})
</script>

<template>
  <div ref="root" class="lt-home" :data-phone-tab="phoneTab" :data-host="session.ui.hostOpen ? 'open' : undefined">
    <p v-if="showRestored && !session.ui.hostOpen" class="lt-note lt-home__restored" role="status">
      <HomeIcon name="info" />
      <span class="lt-home__restored-text">{{ t('draw.restored') }}<template v-if="session.needComments">{{ t('comments.again.restored') }}</template></span>
      <button v-if="canContinue" type="button" class="b3d-lite lt-btn-sm" @click="onContinue">{{ t('draw.continue') }}</button>
    </p>

    <!-- 主持台開著時只是藏起來（v-show），名單框、展開的欄位、得獎名單的範例狀態都留著 -->
    <div v-show="!session.ui.hostOpen" class="lt-home__setup">
      <div class="lt-home__tabs" role="tablist" :aria-label="t('draw.tabs.label')">
        <button
          v-for="tab in TABS"
          :id="tabIds[tab]"
          :key="tab"
          type="button"
          role="tab"
          class="lt-home__tab"
          :aria-selected="phoneTab === tab ? 'true' : 'false'"
          :aria-controls="tabControls[tab]"
          :tabindex="phoneTab === tab ? 0 : -1"
          @click="setTab(tab)"
          @keydown="onTabKey($event, tab)"
        >
          <span>{{ tabLabel(tab) }}</span>
          <span v-if="tabCount(tab)" class="lt-home__tab-count">{{ tabCount(tab) }}</span>
        </button>
      </div>

      <div class="lt-home__grid">
        <section :id="ids.panelList" class="lt-home__col" data-panel="list" v-bind="panel('list')">
          <div class="lt-home__step">
            <span class="lt-home__num" aria-hidden="true">1</span>
            <h2 class="lt-home__h2">{{ sourceH2 }}</h2>
          </div>
          <ListSource v-if="mode !== 'comments'" v-show="mode === 'list'" ref="listSource" />
          <NumbersSource v-if="mode === 'numbers'" ref="numbersSource" />
          <slot v-if="mode === 'comments'" name="comments" :split="split" />
        </section>
        <section :id="ids.panelPrizes" class="lt-home__col" data-panel="prizes" v-bind="panel('prizes')">
          <div class="lt-home__step">
            <span class="lt-home__num" aria-hidden="true">2</span>
            <h2 class="lt-home__h2">{{ t('prizes.h2') }}</h2>
            <span class="lt-home__step-hint">{{ prizeHint }}</span>
          </div>
          <PrizeEditor ref="prizeEditor" />
          <slot v-if="mode === 'comments'" name="commentsSide" :split="split" />
        </section>
      </div>

      <DrawOptions :id="ids.panelOptions" data-panel="prizes" />

      <div class="lt-home__actions">
        <div class="lt-home__actrow">
          <button type="button" class="b3d lt-home__start" @click="onStart">{{ t('draw.start') }}</button>
          <button v-if="canContinue" type="button" class="b3d-lite" @click="onContinue">
            <HomeIcon name="play" />{{ t('draw.continue') }}
          </button>
          <button type="button" class="b3d-lite" :aria-describedby="ids.hint" @click="onProjector">
            <HomeIcon name="projector" />{{ t('draw.projector') }}
          </button>
          <span :id="ids.hint" class="lt-home__acthint">{{ actHint }}</span>
        </div>
        <p v-if="whyText" class="lt-note lt-home__why">{{ whyText }}</p>
        <p v-if="staleText" class="lt-home__stale"><HomeIcon name="info" :size="16" /><span>{{ staleText }}</span></p>
      </div>
      <slot v-if="mode === 'comments'" name="commentsEnd" :split="split" />

      <ResultsPanel :id="ids.panelResults" ref="results" data-panel="results" v-bind="panel('results')" @continue="onContinue">
        <template v-if="mode === 'comments'" #actions><slot name="commentsResults" :split="split" /></template>
      </ResultsPanel>

      <PhoneBar :validation="validation" :stale="staleText" @start="onStart" @continue="onContinue" @why="onWhy" />
    </div>

    <slot v-if="session.ui.hostOpen" name="host" />

    <ConfirmDialog ref="confirmDlg" />
    <HomeToast ref="toast" />
  </div>
</template>

<style>
@layer cs.components {
  .lt-home { display: flex; flex-direction: column; gap: 24px; min-width: 0; }
  .lt-home__restored { display: flex; flex-wrap: wrap; align-items: center; gap: 8px 12px; padding-block-end: calc(14px + var(--cs-shadow-depth)); }
  .lt-home__restored .lt-icon { color: var(--cs-link); }
  .lt-home__restored-text { flex: 1 1 240px; }
  .lt-home__setup { display: contents; }
  .lt-home__tabs { display: none; }
  .lt-home__grid { display: grid; grid-template-columns: minmax(0, 1fr); gap: 28px; }
  .lt-home__col { display: flex; flex-direction: column; gap: 14px; min-width: 0; }
  .lt-home__step { display: flex; flex-wrap: wrap; align-items: center; gap: 6px 10px; }
  .lt-home__num {
    display: inline-flex; align-items: center; justify-content: center; inline-size: 30px; block-size: 30px; border-radius: 50%;
    background: var(--cs-primary); color: #fff; font-family: var(--cs-font-en); font-size: 16px; font-weight: 800;
  }
  .lt-home__h2 { font-size: 22px; }
  .lt-home__step-hint { color: var(--cs-text-2); font-size: 14px; }
  .lt-home__actions { display: flex; flex-direction: column; gap: 12px; }
  .lt-home__actrow { display: flex; flex-wrap: wrap; align-items: center; gap: 14px; padding-block-end: var(--cs-shadow-depth); }
  .lt-home__start { min-block-size: 56px; padding-inline: 32px; font-size: 18px; }
  .lt-home__acthint { flex: 1 1 260px; color: var(--cs-text-2); font-size: 14px; line-height: 1.6; }
  .lt-home__why { background: var(--cs-yellow-50); border: 1px solid var(--cs-yellow-200); }
  .lt-home__stale { display: flex; align-items: center; gap: 6px; color: var(--cs-text-2); font-size: 14px; }

  @media (min-width: 960px) {
    .lt-home__grid { grid-template-columns: minmax(0, 7fr) minmax(0, 5fr); gap: 32px; }
  }

  @media (max-width: 639px) {
    .lt-home { gap: 16px; }
    .lt-home__step { display: none; }
    .lt-home__actions { display: none; }
    .lt-home__tabs {
      position: sticky; inset-block-start: 0; z-index: 4; display: flex; gap: 4px; padding: 4px;
      border-radius: var(--cs-radius-input); background: var(--cs-section);
    }
    .lt-home__tab {
      display: inline-flex; flex: 1; align-items: center; justify-content: center; gap: 6px; min-block-size: var(--cs-size-tap); padding: 0 8px;
      border: 0; border-radius: var(--cs-radius-sm); background: transparent; color: var(--cs-text-2); font: inherit; font-size: 15px; font-weight: 700; cursor: pointer;
    }
    .lt-home__tab[aria-selected='true'] { background: var(--cs-bg); color: var(--cs-text); font-weight: 800; box-shadow: 0 2px 0 var(--cs-line-2); }
    .lt-home__tab-count { color: var(--cs-text-2); font-family: var(--cs-font-mono); font-size: 13px; font-weight: 700; }
    .lt-home[data-phone-tab='list'] [data-panel='prizes'],
    .lt-home[data-phone-tab='list'] [data-panel='results'],
    .lt-home[data-phone-tab='prizes'] [data-panel='list'],
    .lt-home[data-phone-tab='prizes'] [data-panel='results'],
    .lt-home[data-phone-tab='results'] [data-panel='list'],
    .lt-home[data-phone-tab='results'] [data-panel='prizes'] { display: none; }
  }
}
</style>
