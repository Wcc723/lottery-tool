/**
 * 轉盤頁的狀態（WheelTool 一個實例一份，用 provide／inject 給子元件；不放模組層級，vite-ssg 每條路由重建 app）。
 *
 *   - state：wheel.mjs 的 WheelState（reactive）。SSR 與 hydration 一律是桌機的攤位範例；掛載後才還原 localStorage，
 *     沒存過而且是手機寬度（639px 以下）才換成「吃什麼」的範例，兩邊畫出來的 HTML 一樣，hydration 不會對不上
 *   - 保存（站長 2026-12-03「預設就會保存進度，然後可以點擊清除進度」）：composables/use-persist.ts 自動存，key cs-lottery-tool-wheel；
 *     跟一開始的範例一樣時不寫。「清除進度」（SaveBar）刪掉存檔、轉盤回到一開始的範例（桌機攤位、手機吃什麼）。
 *     「儲存」是使用者自己命名的多份（composables/use-saves.ts，key cs-lottery-tool-wheel-saves），兩邊用同一組 save、load。
 *     存整份 state（項目、庫存、紀錄、選項）；版本 1，讀回來的每個欄位由 wheel.mjs 的 sanitizeState 驗
 *   - 轉動：結果先由 startSpin 決定，再用 requestAnimationFrame 轉到停的角度；系統設定減少動態效果時不轉，直接公布。
 *     curRot 是畫面上現在的角度（每一格都變），state.rot 只在停下時寫
 *   - 字一律從 messages/wheel 來；給報讀器的用 composables/use-announce.ts，畫面上的提示放 notice（各區自己顯示）
 *   - 轉到一半離開頁面（換頁、關分頁）照樣記下結果
 */
import { computed, inject, onBeforeUnmount, onMounted, provide, reactive, ref, type InjectionKey } from 'vue'
import { useI18n } from '../../i18n'
import { usePersist } from '../../composables/use-persist'
import { useSaves } from '../../composables/use-saves'
import { announce } from '../../composables/use-announce'
import { prefersReducedMotion } from '../../composables/use-reduced-motion'
import { csvFilename, csvStringify } from '../../lib/csv.mjs'
import { downloadCsv } from '../../core/download'
import { track } from '../../core/track.mjs'
import * as W from './wheel.mjs'
import type { LabelLayout, LastResult, PresetKey, Sector, SpinPlan, WheelItem, WheelState } from './wheel.mjs'
import { sampleState } from './sample.mjs'

/** 手機版面（跟 lottery.css 的斷點一樣） */
export const PHONE_QUERY = '(max-width: 639px)'
/** 提示留在畫面上多久 */
const NOTICE_MS = 4200

export interface Notice { text: string; kind: 'info' | 'warn'; id: number }

const KEY: InjectionKey<WheelStore> = Symbol('lt-wheel')

export function isPhoneWidth(): boolean {
  try { return typeof window !== 'undefined' && !!window.matchMedia?.(PHONE_QUERY).matches } catch { return false }
}

function createWheelStore() {
  const i18n = useI18n()
  const { t } = i18n
  const stallName = (k: string) => t(`sample.stall.${k}`)
  const presetName = (preset: string) => (k: string) => t(`presets.${preset}.items.${k}`)

  const state = reactive<WheelState>(sampleState('stall', stallName))
  /** 畫面上現在的角度（轉動中每一格都變） */
  const curRot = ref(state.rot)
  const spinning = ref(false)
  const notice = ref<Notice | null>(null)

  let plan: SpinPlan | null = null
  let raf = 0
  let t0 = 0
  let noticeTimer: ReturnType<typeof setTimeout> | undefined
  let noticeSeq = 0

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
  /** 畫面上有使用者自己的東西（載入一份存檔前要先問）：不是沒動過的範例，也不是空的 */
  const hasData = computed(() => !state.sample && (state.items.length > 0 || state.log.length > 0))

  /* ---------- 字 ---------- */

  function presetLabel(key: PresetKey, n?: number | null): string {
    return key === 'numbers' ? t('presets.numbers.name', { n: n ?? state.numbersN }) : t(`presets.${key}.label`)
  }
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
    if (m.kind === 'preset') return presetLabel(m.preset, m.n)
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
  /** 一開始的範例：桌機攤位、手機吃什麼（SSR 與 hydration 一律是攤位，手機掛載後才換） */
  const startState = (): WheelState => (isPhoneWidth() ? sampleState('food', presetName('food')) : sampleState('stall', stallName))
  const save = () => W.toSaved(state)
  function load(data: unknown): boolean {
    const s = W.sanitizeState(data)
    if (!s) return false
    dropSpin()
    Object.assign(state, s)
    curRot.value = s.rot
    return true
  }
  /** 清除進度之後：回到一開始的範例 */
  function reset() {
    dropSpin()
    clearTimeout(noticeTimer)
    notice.value = null
    Object.assign(state, startState())
    curRot.value = state.rot
  }

  const persist = usePersist<WheelState>('wheel', {
    locale: i18n.locale,
    version: 1,
    save,
    load,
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

  function step(now: number) {
    if (!plan) return
    const k = (now - t0) / plan.duration
    curRot.value = plan.from + (plan.to - plan.from) * W.easeOut(k)
    if (k >= 1) { finishNow(); return }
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
    const p = W.startSpin(state, opts)
    if (!p) { tell(noItemsText(), 'warn'); return }
    // 真的開始轉才送（正在轉、沒有項目、全部送完都在上面擋掉）；轉盤鈕、攤位模式、空白鍵、「拿掉再轉」都經過這裡，一次只送一筆
    track('lottery_spin')
    if (prefersReducedMotion() || typeof requestAnimationFrame !== 'function') {
      reveal(p)
      return
    }
    plan = p
    spinning.value = true
    curRot.value = p.from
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
  function applyPreset(key: PresetKey, n?: number) {
    if (busy()) return
    W.applyPreset(state, key, { name: presetName(key), n })
    curRot.value = state.rot
    announce(t('live.preset', { name: presetLabel(key), n: state.items.length }))
  }
  function paste(rows: ReturnType<typeof W.parseBulk>, append: boolean) {
    if (busy()) return { ok: false as const, reason: 'busy' as const, count: 0 }
    const r = W.pasteItems(state, rows, { append })
    if (r.ok) {
      curRot.value = state.rot
      announce(t('live.pasted', { n: r.added }))
    }
    return r
  }
  function clearItems() {
    if (busy()) return
    W.clearItems(state)
    curRot.value = state.rot
    announce(t('live.itemsCleared'))
  }
  function clearSample() {
    if (busy()) return
    W.clearSample(state)
    curRot.value = state.rot
    announce(t('live.sampleCleared'))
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
  onMounted(() => {
    if (!persist.restored.value && isPhoneWidth()) {
      Object.assign(state, sampleState('food', presetName('food')))
      curRot.value = state.rot
      // 換成手機的範例也算「一開始」：只看範例的人不留下存檔
      persist.markPristine()
    }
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
    state, curRot, spinning, notice,
    secs, many, layouts, showReading, reading, chances, stats, logStats, hasItems, canSpin, canAgain, stockLeft, weighted, hasData,
    itemsSummary, logSummary, ariaLabel,
    presetLabel, displayName, leftText, resultMetaText, pctText,
    persist, saves, tell,
    spin, newItemColor, saveItem, removeItem, toggle, applyPreset, paste, clearItems, clearSample,
    restore, restoreAll, clearLog, exportCsv,
  }
}

export type WheelStore = ReturnType<typeof createWheelStore>

/** WheelTool 的 setup 裡呼叫一次：建立這一頁的轉盤狀態，給子元件 */
export function provideWheel(): WheelStore {
  const store = createWheelStore()
  provide(KEY, store)
  return store
}

/** 子元件拿 WheelTool 建好的那一份 */
export function useWheel(): WheelStore {
  const store = inject(KEY)
  if (!store) throw new Error('useWheel() 要在 WheelTool 裡面的元件呼叫')
  return store
}
