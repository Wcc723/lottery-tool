/**
 * 轉盤頁的狀態（WheelTool 一個實例一份，用 provide／inject 給子元件；不放模組層級，vite-ssg 每條路由重建 app）。
 *
 *   - state：wheel.mjs 的 WheelState（reactive）。一打開是空的轉盤（站長 2026-12-10「不要預設範例，也不需要預設清單」），
 *     SSR 與 hydration 都畫空的；掛載後才還原 localStorage
 *   - 保存（站長 2026-12-03「預設就會保存進度，然後可以點擊清除進度」）：composables/use-persist.ts 自動存，key cs-lottery-tool-wheel；
 *     跟一開始一樣（空的）時不寫。「清除進度」（SaveBar）刪掉存檔、轉盤回到空的。
 *     「儲存」是使用者自己命名的多份（composables/use-saves.ts，key cs-lottery-tool-wheel-saves），兩邊用同一組 save、load。
 *     存整份 state（項目、庫存、紀錄、選項）；版本 1，讀回來的每個欄位由 wheel.mjs 的 sanitizeState 驗
 *   - 轉動：結果先由 startSpin 決定，再用 requestAnimationFrame 轉到停的角度；系統設定減少動態效果時不轉，直接公布。
 *     curRot 是畫面上現在的角度（每一格都變），state.rot 只在停下時寫
 *   - 字一律從 messages/wheel 來；給報讀器的用 composables/use-announce.ts，畫面上的提示放 notice（各區自己顯示）
 *   - 轉到一半離開頁面（換頁、關分頁）照樣記下結果
 *   - 音效（use-wheel-sound.ts，站長 2026-12-10）：按「轉」時 unlock，每一格動畫看指針下的扇區換了就喀一聲，停下時一聲；
 *     轉到一半離開頁面（finishNow）不出聲
 *   - 項目欄空的時候的大輸入框（WheelItems）：quickAdd 照「貼上清單」的規則加進來（一律權重 1）；它把輸入框登記在 quickField，
 *     轉盤上沒有任何項目時按「轉」，焦點跳過去
 */
import { computed, inject, nextTick, onBeforeUnmount, onMounted, provide, reactive, ref, shallowRef, watch, type InjectionKey } from 'vue'
import { useI18n } from '../../i18n'
import { usePersist } from '../../composables/use-persist'
import { useSaves } from '../../composables/use-saves'
import { announce } from '../../composables/use-announce'
import { prefersReducedMotion } from '../../composables/use-reduced-motion'
import { csvFilename, csvStringify } from '../../lib/csv.mjs'
import { downloadCsv } from '../../core/download'
import { track } from '../../core/track.mjs'
import * as W from './wheel.mjs'
import type { LabelLayout, LastResult, Sector, SpinPlan, WheelItem, WheelState } from './wheel.mjs'
import { useWheelSound } from './use-wheel-sound'
import { provideWheelStage } from './stage-store'

/** 提示留在畫面上多久 */
const NOTICE_MS = 4200

export interface Notice { text: string; kind: 'info' | 'warn'; id: number }

const KEY: InjectionKey<WheelStore> = Symbol('lt-wheel')

function createWheelStore() {
  const i18n = useI18n()
  const { t } = i18n

  const state = reactive<WheelState>(W.emptyState())
  /** 畫面上現在的角度（轉動中每一格都變） */
  const curRot = ref(state.rot)
  const spinning = ref(false)
  const notice = ref<Notice | null>(null)
  /** 項目欄空的時候的大輸入框（WheelItems 登記）：沒有項目時按「轉」，焦點跳過去 */
  const quickField = ref<HTMLElement | null>(null)
  const sound = useWheelSound(i18n.locale)

  let plan: SpinPlan | null = null
  let raf = 0
  let t0 = 0
  let noticeTimer: ReturnType<typeof setTimeout> | undefined
  let noticeSeq = 0
  /** 轉動中指針下的扇區（換了就喀一聲） */
  let tickIdx = -1

  /* ---------- 衍生 ---------- */

  const entries = computed(() => W.wheelEntries(state))
  const secs = computed<Sector[]>(() => W.sectors(entries.value))
  const many = computed(() => secs.value.length > W.LABEL_LIMIT)
  const layouts = computed<LabelLayout[]>(() => (many.value ? [] : W.uniformLabels(secs.value.map((s) => W.labelLayout(s.name, s.sweep)))))
  /** 扇區太窄或字被截斷：指針下方顯示指到哪一個 */
  const showReading = computed(() => secs.value.length > 0 && (many.value || W.labelsDropped(layouts.value)))
  const reading = computed(() => (showReading.value ? W.readingAt(secs.value, curRot.value) : ''))
  const chances = computed(() => W.chances(state.items))
  const stats = computed(() => W.itemsStats(state.items))
  const logStats = computed(() => W.logStats(state.log))
  const hasItems = computed(() => W.canSpin(state))
  const canSpin = computed(() => !spinning.value && hasItems.value)
  const canAgain = computed(() => !spinning.value && W.canSpinAgain(state))
  const stockLeft = computed(() => stats.value.left)
  /** 有項目的權重不是 1：清單上才顯示每個的機率 */
  const weighted = computed(() => state.items.some((it) => !it.out && W.weightOf(it) !== 1))
  /** 畫面上有使用者自己的東西（載入一份存檔前要先問）：不是空的 */
  const hasData = computed(() => state.items.length > 0 || state.log.length > 0)

  /* ---------- 字 ---------- */

  /** 項目的名稱；空白的用「第 N 個項目」（aria-label） */
  function displayName(it: WheelItem): string {
    const name = W.nameOf(it)
    return name || t('items.untitled', { n: state.items.indexOf(it) + 1 })
  }
  const leftText = (left: number | null) => (left == null ? t('log.unlimited') : t('log.left', { n: left }))
  const itemsSummary = computed(() => {
    const s = stats.value
    if (!s.count) return t('items.summary.empty')
    const parts = [t('items.summary.count', { n: s.count })]
    if (s.left != null) parts.push(t('items.summary.left', { n: s.left }))
    if (s.sold) parts.push(t('items.summary.sold', { n: s.sold }))
    if (s.out) parts.push(t('items.summary.out', { n: s.out }))
    return parts.join(t('items.summary.separator'))
  })
  const logSummary = computed(() => {
    const s = logStats.value
    if (!s.count) return t('log.summary.empty')
    return s.given ? t('log.summary.given', { n: s.count, given: s.given }) : t('log.summary.count', { n: s.count })
  })
  function resultMetaText(last: LastResult | null): string {
    const m = W.resultMeta(last)
    if (!m) return ''
    if (m.kind === 'left') return t('result.left', { n: m.n })
    return t('result.unlimited')
  }
  function pctText(id: string): string {
    const p = W.chancePct(chances.value[id] ?? 0)
    if (p.kind === 'zero') return t('items.pct', { n: 0 })
    if (p.kind === 'tiny') return t('items.pctTiny')
    return t('items.pct', { n: p.n })
  }
  /** 轉盤的 aria-label：照停著的角度（轉動中不每一格改） */
  const ariaLabel = computed(() => {
    const d = W.describeWheel(secs.value, state.rot)
    if (d.kind === 'empty') return t('stage.ariaEmpty')
    if (d.kind === 'many') return t('stage.ariaMany', { n: d.count, at: d.at })
    const names = d.names.join(t('stage.separator'))
    return t(d.more ? 'stage.ariaListMore' : 'stage.ariaList', { n: d.count, names, at: d.at })
  })

  /* ---------- 提示 ---------- */

  function tell(text: string, kind: Notice['kind'] = 'info', opts: { assertive?: boolean } = {}) {
    clearTimeout(noticeTimer)
    noticeSeq += 1
    notice.value = { text, kind, id: noticeSeq }
    noticeTimer = setTimeout(() => { notice.value = null }, NOTICE_MS)
    announce(text, { assertive: opts.assertive ?? kind === 'warn' })
  }

  /* ---------- 保存 ---------- */

  /** 轉到一半要換掉整份狀態（載入、清除進度）：動畫停掉，這一轉不算 */
  function dropSpin() {
    if (!plan) return
    cancelAnimationFrame(raf)
    plan = null
    spinning.value = false
  }
  const save = () => W.toSaved(state)
  function load(data: unknown): boolean {
    const s = W.sanitizeState(data)
    if (!s) return false
    dropSpin()
    oneColumn.value = null // 換了一份：項目的 id 會重複，提示不能留著
    Object.assign(state, s)
    curRot.value = s.rot
    return true
  }
  /** 清除進度之後：回到空的轉盤 */
  function reset() {
    dropSpin()
    clearTimeout(noticeTimer)
    notice.value = null
    Object.assign(state, W.emptyState())
    curRot.value = state.rot
  }

  const persist = usePersist<WheelState>('wheel', {
    locale: i18n.locale,
    version: 1,
    save,
    load,
    // 大輸入框裡有還沒加進去的字：先不換，換了框會收起來，打的字就沒了
    busy: () => spinning.value || !!(quickField.value as HTMLTextAreaElement | null)?.value?.trim(),
    watch: () => state,
    onError: () => tell(t('notices.saveFailed'), 'warn'),
    onClear: reset,
  })
  const saves = useSaves('wheel', { locale: i18n.locale, version: 1, save, load })

  /* ---------- 轉動 ---------- */

  function noItemsText() {
    return state.items.length ? t('notices.allGone') : t('notices.noItems')
  }

  function reveal(p: SpinPlan) {
    const entry = W.finishSpin(state, p, new Date())
    curRot.value = state.rot
    if (!entry) return
    announce(entry.left != null ? t('live.resultLeft', { name: entry.name, n: entry.left }) : t('live.result', { name: entry.name }))
  }

  /** 指針下的扇區編號（喀聲用） */
  const indexAt = (rot: number) => W.sectorIndexAt(secs.value, W.angleUnderPointer(rot))

  function step(now: number) {
    if (!plan) return
    const k = (now - t0) / plan.duration
    curRot.value = plan.from + (plan.to - plan.from) * W.easeOut(k)
    if (k >= 1) {
      finishNow()
      sound.end()
      return
    }
    const idx = indexAt(curRot.value)
    if (idx !== tickIdx) {
      tickIdx = idx
      sound.tick(now)
    }
    raf = requestAnimationFrame(step)
  }

  /** 轉到一半要收尾（離開頁面、卸載）：直接停在結果 */
  function finishNow() {
    if (!plan) return
    cancelAnimationFrame(raf)
    const p = plan
    plan = null
    spinning.value = false
    reveal(p)
  }

  function spin(opts: { removeLast?: boolean } = {}) {
    if (spinning.value) return
    if (opts.removeLast && !W.canSpinAgain(state)) return
    // 右邊那欄姓名還沒說要不要算：先回答，不轉（攤位模式、全螢幕開著時外面是 inert，焦點不會動，看得到這句提醒）
    if (askSides.value) {
      tell(t('tool.sides.must'), 'warn')
      sidesNote.value?.focus()
      return
    }
    const p = W.startSpin(state, opts)
    if (!p) {
      tell(noItemsText(), 'warn')
      // 一個項目都沒有：焦點跳到項目欄的大輸入框（攤位模式、全螢幕開著時外面是 inert，focus 不會動）
      if (!state.items.length) quickField.value?.focus()
      return
    }
    // 按「轉」是使用者手勢：這時才建 AudioContext（iOS Safari 要這樣才有聲音）
    sound.unlock()
    oneColumn.value = null
    // 真的開始轉才送（正在轉、沒有項目、全部送完都在上面擋掉）；轉盤鈕、攤位模式、空白鍵、「拿掉再轉」都經過這裡，一次只送一筆
    track('lottery_spin')
    if (prefersReducedMotion() || typeof requestAnimationFrame !== 'function') {
      reveal(p)
      sound.end()
      return
    }
    plan = p
    spinning.value = true
    curRot.value = p.from
    tickIdx = indexAt(p.from)
    t0 = performance.now()
    raf = requestAnimationFrame(step)
  }

  /* ---------- 改項目（轉動中一律不理：扇區不能在動畫底下變） ---------- */

  const busy = () => spinning.value

  /** 新項目的顏色（對話框打開時先選好） */
  const newItemColor = () => W.newItemColor(state)
  /** 對話框按「完成」：id 是 null 時新增。滿了回 null（並提示） */
  function saveItem(id: string | null, fields: Parameters<typeof W.saveItem>[2]): WheelItem | null {
    if (busy()) return null
    const it = W.saveItem(state, id, fields)
    if (!it) {
      if (!id) tell(t('notices.maxItems', { max: W.MAX_ITEMS }), 'warn')
      return null
    }
    oneColumn.value = null
    announce(t(id ? 'live.updated' : 'live.added', { name: it.name }))
    return it
  }
  function removeItem(id: string) {
    if (busy()) return null
    const it = W.findItem(state, id)
    const label = it ? W.nameOf(it) : ''
    const removed = W.removeItem(state, id)
    if (removed) announce(label ? t('live.deleted', { name: label }) : t('live.deletedUntitled'))
    return removed
  }
  function toggle(name: keyof WheelState['options']) {
    if (busy()) return
    state.options[name] = !state.options[name]
  }
  /** 剛貼上的只取了表格的一欄：項目清單上面有一行提示，可以改成每一格都是項目。轉了、改了項目、換了一份就收起來 */
  const oneColumn = shallowRef<{ ids: string[]; all: W.BulkRow[] } | null>(null)
  const oneColumnOn = computed(() => !!oneColumn.value && !spinning.value && oneColumn.value.ids.every((id) => state.items.some((it) => it.id === id)))
  function paste(text: string, append: boolean) {
    if (busy()) return { ok: false as const, reason: 'busy' as const, count: 0 }
    const read = W.readBulk(text)
    const r = W.pasteItems(state, read.rows, { append })
    if (r.ok) {
      curRot.value = state.rot
      // 每一格都加會超過上限的，一定是真的表格：不提
      const all = !read.who && read.all && state.items.length - r.added + read.all.length <= W.MAX_ITEMS ? read.all : null
      oneColumn.value = all ? { ids: state.items.slice(-r.added).map((it) => it.id), all } : null
      // 右邊還有一欄姓名：存在 state 裡，重新整理後還在。接著貼第二份的，兩份的右邊一起問
      const was = append ? state.ask : null
      const right = read.who && read.all ? read.all.slice(read.rows.length) : []
      state.ask = right.length ? { right: [...(was?.right ?? []), ...right], who: [...new Set([...(was?.who ?? []), ...(read.who ?? [])])] } : was
      // 等「貼上清單」的對話框關掉再播報：寫在關掉的對話框裡，報讀器念不到
      void nextTick(() => announce(t('live.pasted', { n: r.added }) + (right.length ? ` ${t('tool.sides.ask')}` : all ? ` ${t('items.oneColumn.note')}` : '')))
    }
    return r
  }
  /** 給 SidesNote 用的樣子；項目全部清掉就不用問了 */
  const askSides = computed(() => (state.ask && state.items.length ? { n: 2, on: false, ask: true, who: state.ask.who, more: state.ask.right.length } : null))
  // 清空、刪到一個都不剩：上一份的右邊不能留到下一份
  watch(() => state.items.length, (n) => { if (!n) state.ask = null })
  /** 提問框（WheelItems 登記），沒回答就按「轉」時帶過去 */
  const sidesNote = shallowRef<{ focus: () => void } | null>(null)
  function answerSides(sides: 'all' | 'first') {
    const o = state.ask
    if (busy() || !o) return
    if (sides === 'all') {
      if (state.items.length + o.right.length > W.MAX_ITEMS) { tell(t('notices.maxItems', { max: W.MAX_ITEMS }), 'warn'); return }
      W.pasteItems(state, o.right, { append: true })
      curRot.value = state.rot
    }
    state.ask = null
    announce(t('tool.sides.live', { n: state.items.length }))
  }
  /** 「改成每格都加入」：剛加的那幾個換成每一格 */
  function useEveryCell() {
    const o = oneColumn.value
    if (busy() || !o || !oneColumnOn.value) return
    const others = state.items.filter((it) => !o.ids.includes(it.id))
    // 之後又加了項目，放不下了就不動
    if (others.length + o.all.length > W.MAX_ITEMS) { oneColumn.value = null; tell(t('notices.maxItems', { max: W.MAX_ITEMS }), 'warn'); return }
    state.items = others
    W.pasteItems(state, o.all, { append: true })
    curRot.value = state.rot
    oneColumn.value = null
    announce(t('items.oneColumn.live', { n: state.items.length }))
  }
  /** 項目欄空的時候的大輸入框：照「貼上清單」的規則（一律權重 1），空的轉盤直接加進來 */
  function quickAdd(text: string) {
    persist.catchUp(true) // 剛才沒換的現在補，加在最新的後面
    const r = paste(text, true)
    // 補進來之後放不下：大輸入框已經收起來，原因寫在提示裡
    if (!r.ok && r.reason === 'tooMany' && state.items.length) tell(t('notices.maxItems', { max: W.MAX_ITEMS }), 'warn')
    return r
  }
  function clearItems() {
    if (busy()) return
    W.clearItems(state)
    curRot.value = state.rot
    announce(t('live.itemsCleared'))
  }
  function restore(id: string) {
    if (busy()) return
    const it = W.restoreItem(state, id)
    if (it) announce(t('live.restored', { name: W.nameOf(it) || t('items.removed.noName') }))
  }
  function restoreAll() {
    if (busy()) return
    W.restoreAll(state)
    announce(t('live.restoredAll'))
  }
  function clearLog() {
    state.log = []
    tell(t('notices.logCleared'))
  }
  function exportCsv() {
    if (!state.log.length) { tell(t('notices.nothingToExport')); return }
    const rows = W.csvRows(state.log, {
      header: [t('log.csv.index'), t('log.csv.time'), t('log.csv.result'), t('log.csv.left')],
      unlimited: t('log.csv.unlimited'),
    })
    downloadCsv(csvStringify(rows), csvFilename('wheel'))
    track('lottery_export_csv')
  }

  /* ---------- 生命週期 ---------- */

  const onPageHide = () => {
    if (!plan) return
    finishNow()
    persist.saveNow()
  }
  // usePersist 的 onMounted 先註冊：這裡跑的時候已經讀過存檔
  // 轉盤上有項目了才抓音檔（空的轉盤不抓）；usePersist 的 onMounted 先跑，這裡看得到還原後的項目
  watch(hasItems, (v) => { if (v) sound.prepare() })
  onMounted(() => {
    if (hasItems.value) sound.prepare()
    window.addEventListener('pagehide', onPageHide)
  })
  onBeforeUnmount(() => {
    window.removeEventListener('pagehide', onPageHide)
    clearTimeout(noticeTimer)
    if (plan) {
      finishNow()
      persist.saveNow()
    }
  })

  return {
    state, curRot, spinning, notice, quickField, sound,
    secs, many, layouts, showReading, reading, chances, stats, logStats, hasItems, canSpin, canAgain, stockLeft, weighted, hasData,
    itemsSummary, logSummary, ariaLabel,
    displayName, leftText, resultMetaText, pctText,
    persist, saves, tell,
    spin, newItemColor, saveItem, removeItem, toggle, paste, oneColumnOn, useEveryCell, askSides, answerSides, sidesNote, quickAdd, clearItems,
    restore, restoreAll, clearLog, exportCsv,
  }
}

export type WheelStore = ReturnType<typeof createWheelStore>

/** WheelTool 的 setup 裡呼叫一次：建立這一頁的轉盤狀態，給子元件 */
export function provideWheel(): WheelStore {
  const store = createWheelStore()
  provide(KEY, store)
  provideWheelStage(store)
  return store
}

/** 子元件拿 WheelTool 建好的那一份 */
export function useWheel(): WheelStore {
  const store = inject(KEY)
  if (!store) throw new Error('useWheel() 要在 WheelTool 裡面的元件呼叫')
  return store
}
