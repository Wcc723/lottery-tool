/**
 * 抽號碼與數字轉盤頁的狀態（NumbersTool 一個實例一份）。規則在 numbers.mjs，同一份狀態兩種畫面：滾動的號碼、轉盤。
 *
 *   - 結果一律先由 numbers.mjs 的 draw 決定，再播動畫；減少動態效果時不播，直接公布。播到一半離開頁面照樣記下結果
 *   - 轉盤用 WheelStage（跟轉盤頁、是非轉盤頁同一個，stage-store.ts），滾動的號碼用主持台的 RevealReel，音效跟轉盤頁同一組、同一個開關
 *   - 進度自動保存（composables/use-persist.ts，key cs-lottery-tool-numpick）
 *   - 事件：轉盤送 lottery_spin，號碼送 lottery_draw（trigger=numbers，跟首頁的號碼模式同一個值，哪一頁用 pagePath 分）；不送號碼
 */
import { computed, nextTick, onBeforeUnmount, onMounted, reactive, ref, shallowRef, type Ref } from 'vue'
import { useI18n } from '../../i18n'
import { sample } from '../../lib/rng.mjs'
import { usePersist } from '../../composables/use-persist'
import { announce } from '../../composables/use-announce'
import { prefersReducedMotion } from '../../composables/use-reduced-motion'
import { track, trackDraw } from '../../core/track.mjs'
import { reelStrip, rollPlan } from '../host/reel.mjs'
import { LABEL_LIMIT, angleUnderPointer, easeOut, labelsDropped, mod360, readingAt, sectorIndexAt } from '../wheel/wheel.mjs'
import { useWheelSound } from '../wheel/use-wheel-sound'
import { provideWheelStage } from '../wheel/stage-store'
import * as N from './numbers.mjs'
import type { NumberSpin, NumbersRange, NumbersState, View } from './numbers.mjs'

/** 滾動的號碼：一個 1.6 秒，好幾個錯開停下來，總共不超過 2.5 秒 */
const ROLL = { ms: 1600, msMany: 1300, start: 60, step: 80, cap: 800, tail: 120 }
/** 一條滾動的號碼有幾個；很多條一起滾時短一點，手機才順 */
const stripLength = (count: number) => (count <= 10 ? 18 : 8)

/** 畫面上的一個號碼：num 是 null 表示還沒公布；strip 是正在滾的那一條 */
export interface Ball { num: number | null; strip: string[] | null; delay: number }
/** 正在抽的這一次 */
interface Run { nums: number[]; view: View; each: number[]; i: number }

/** stageEl 是舞台的外框：抽完時不在畫面裡就捲到看得到 */
export function useNumbers(stageEl: Readonly<Ref<HTMLElement | null>>) {
  const i18n = useI18n()
  const { t } = i18n
  const state = reactive<NumbersState>(N.emptyState(i18n.locale))
  const curRot = ref(state.rot)
  const run = shallowRef<Run | null>(null)
  /** 轉盤這一次已經停過的號碼 */
  const stopped = shallowRef<number[]>([])
  const strips = shallowRef<string[][]>([])
  const rollMs = ref(0)
  const rollDelays = shallowRef<number[]>([])
  /** 「全部放回」之前的紀錄：可以復原，直到下一次抽 */
  const undoLog = shallowRef<number[][] | null>(null)
  const sound = useWheelSound(i18n.locale)

  let spinPlan: NumberSpin | null = null
  let raf = 0
  let t0 = 0
  let tickIdx = -1

  const busy = computed(() => run.value !== null)
  const range = computed(() => N.checkRange(state))
  /** 範圍打到一半不對時，畫面留著上一個對的 */
  const shown = computed<NumbersRange>((old) => (range.value.valid || !old ? range.value : old))
  const count = computed(() => N.checkCount(state.count))
  const all = computed(() => N.numbersOf(shown.value))
  const out = computed(() => N.outOf(state))
  const pool = computed(() => N.poolOf(all.value, out.value))
  const last = computed(() => N.lastOf(state))
  const drawn = computed(() => state.log.flat())
  /** 這次會抽幾個：不夠就全部 */
  const willDraw = computed(() => Math.min(count.value ?? 1, pool.value.length))

  const wheel = computed(() => N.wheelNumbers(all.value, state, run.value?.view === 'wheel' ? stopped.value : null))
  const tooManyForWheel = computed(() => wheel.value.nums.length > N.WHEEL_MAX)
  /** 真正畫的是哪一種：太多號碼時轉盤畫不下，改用號碼 */
  const view = computed<View>(() => (state.view === 'wheel' && !tooManyForWheel.value ? 'wheel' : 'numbers'))
  const secs = computed(() => (view.value === 'wheel' ? N.numberSectors(all.value, wheel.value) : []))
  const many = computed(() => secs.value.length > LABEL_LIMIT)
  const layouts = computed(() => (many.value ? [] : N.numberLabels(secs.value, all.value)))
  const showReading = computed(() => secs.value.length > 0 && (many.value || labelsDropped(layouts.value)))
  const reading = computed(() => (showReading.value ? readingAt(secs.value, curRot.value) : ''))
  /** 指針停著的號碼是不是這次抽到的（改過範圍之後就不是了；起始位置在兩格的交界，不算停在哪一個） */
  const pointed = computed(() => {
    if (state.rot === N.START_ROT) return null
    const at = readingAt(secs.value, state.rot)
    return !busy.value && last.value.some((n) => String(n) === at) ? at : null
  })
  const ariaLabel = computed(() => t(pointed.value === null ? 'stage.aria' : 'stage.ariaAt', { n: secs.value.length, at: pointed.value ?? '' }))

  const board = computed(() => (N.hasBoard(shown.value) ? N.boardOf(shown.value, out.value, last.value) : []))
  const canDraw = computed(() => !busy.value && range.value.valid && count.value !== null && pool.value.length > 0)
  /** 範圍對，但號碼都抽完了：提示旁邊放「全部放回」 */
  const exhausted = computed(() => !busy.value && range.value.valid && !pool.value.length && drawn.value.length > 0)
  /** 現在為什麼抽不了 */
  const problem = computed(() => {
    if (range.value.error) return t(`errors.${range.value.error}`, { max: range.value.error === 'tooBig' ? N.MAX_NUMBER : range.value.max })
    if (count.value === null) return t('errors.count', { max: N.MAX_COUNT })
    return pool.value.length ? '' : t('notice.empty')
  })
  /** 抽得了，但要先知道的事 */
  const notice = computed(() => {
    if (problem.value) return ''
    if (count.value !== null && count.value > pool.value.length) return t('notice.short', { n: pool.value.length })
    return state.view === 'wheel' && tooManyForWheel.value ? t('notice.big', { max: N.WHEEL_MAX }) : ''
  })

  const balls = computed<Ball[]>(() => {
    const r = run.value
    if (!r) return last.value.map((num) => ({ num, strip: null, delay: 0 }))
    if (r.view === 'numbers') return r.nums.map((_, i) => ({ num: null, strip: strips.value[i], delay: rollDelays.value[i] }))
    return r.nums.map((_, i) => ({ num: stopped.value[i] ?? null, strip: null, delay: 0 }))
  })

  // 比 usePersist 早註冊：卸載時先記下抽到一半的結果，usePersist 的 onBeforeUnmount 才寫得到
  onBeforeUnmount(() => {
    window.removeEventListener('pagehide', onPageHide)
    onPageHide()
  })

  function dropRun() {
    cancelAnimationFrame(raf)
    run.value = null
    spinPlan = null
    stopped.value = []
    strips.value = []
  }
  const persist = usePersist<NumbersState>('numpick', {
    locale: i18n.locale,
    version: 1,
    save: () => N.toSaved(state),
    load: (data) => {
      const s = N.sanitizeState(data, i18n.locale)
      if (!s) return false
      dropRun()
      Object.assign(state, s)
      curRot.value = s.rot
      return true
    },
    watch: () => state,
  })

  const list = (nums: readonly number[]) => nums.join(t('separator'))

  /** 公布：記進紀錄、念出來 */
  function finish() {
    const r = run.value
    if (!r) return
    if (r.view === 'wheel') {
      // 正在轉最後一個：停在算好的角度。還沒輪到最後一個就收尾（離開頁面、減少動態效果）：指針直接停到它那一格
      const p = spinPlan && r.i === r.each.length - 1 ? spinPlan : N.spinTo(wheel.value.nums, r.each[r.each.length - 1], state.rot, 1)
      state.rot = mod360(p.to)
    }
    dropRun()
    N.record(state, r.nums)
    curRot.value = state.rot
    announce(`${t('live.result', { list: list(r.nums) })}${state.keepOut ? ` ${t('left', { n: pool.value.length })}` : ''}`)
  }
  /** 只捲剛好看得到的距離；抽的時候已經捲去看別的地方就不拉回來 */
  function showResult() {
    void nextTick(() => {
      const box = stageEl.value?.getBoundingClientRect()
      if (!box || box.bottom < 0 || box.top > window.innerHeight) return
      stageEl.value?.querySelector('[data-np-result]')?.scrollIntoView({ block: 'nearest', behavior: prefersReducedMotion() ? 'auto' : 'smooth' })
    })
  }
  function done() {
    finish()
    sound.end()
    showResult()
  }

  /* ---------- 轉盤：一個一個轉過去 ---------- */
  const indexAt = (rot: number) => sectorIndexAt(secs.value, angleUnderPointer(rot))
  function startSpin(now: number) {
    const r = run.value
    if (!r) return
    spinPlan = N.spinTo(wheel.value.nums, r.each[r.i], state.rot, r.each.length)
    curRot.value = spinPlan.from
    tickIdx = indexAt(spinPlan.from)
    t0 = now
  }
  function stepWheel(now: number) {
    const r = run.value
    if (!r || !spinPlan) return
    const k = (now - t0) / spinPlan.duration
    curRot.value = spinPlan.from + (spinPlan.to - spinPlan.from) * easeOut(k)
    const idx = indexAt(curRot.value)
    if (idx !== tickIdx) { tickIdx = idx; sound.tick(now) }
    if (k >= 1) {
      if (r.i === r.each.length - 1) { done(); return }
      state.rot = mod360(spinPlan.to)
      stopped.value = r.each.slice(0, r.i + 1)
      r.i += 1
      startSpin(now)
    }
    raf = requestAnimationFrame(stepWheel)
  }

  /* ---------- 號碼：一條一條往上滾，停在抽到的號碼（RevealReel） ---------- */
  function startReels(nums: readonly number[]) {
    const names = sample(pool.value, 200).map(String)
    const n = stripLength(nums.length)
    const p = rollPlan(nums.length, ROLL)
    strips.value = nums.map((x) => reelStrip(names, String(x), n))
    rollMs.value = p.ms
    rollDelays.value = p.delays
    t0 = performance.now()
    const step = (now: number) => {
      if (!run.value) return
      if (now - t0 >= p.total) { done(); return }
      const idx = Math.floor(easeOut((now - t0 - ROLL.start) / p.ms) * (n - 1))
      if (idx !== tickIdx) { tickIdx = idx; sound.tick(now) }
      raf = requestAnimationFrame(step)
    }
    tickIdx = 0
    raf = requestAnimationFrame(step)
  }

  function draw() {
    if (busy.value) return
    // 按按鈕是使用者手勢：這時才建 AudioContext
    sound.unlock()
    if (!canDraw.value || count.value === null) { announce(problem.value, { assertive: true }); return }
    const nums = N.draw(pool.value, count.value)
    const v = view.value
    if (v === 'wheel') track('lottery_spin')
    else trackDraw('numbers')
    undoLog.value = null
    run.value = { nums, view: v, each: nums.length <= N.SPIN_EACH_MAX ? nums : nums.slice(0, 1), i: 0 }
    if (prefersReducedMotion() || typeof requestAnimationFrame !== 'function') { done(); return }
    if (v === 'numbers') { startReels(nums); return }
    startSpin(performance.now())
    raf = requestAnimationFrame(stepWheel)
  }

  /* ---------- 設定：抽的時候都不理，號碼不能在動畫底下變 ---------- */
  /** 轉盤上的號碼變了：指針指著的不是這次抽到的，就轉回兩格的交界 */
  function rest() {
    if (secs.value.length && pointed.value === null) state.rot = N.START_ROT
    curRot.value = state.rot
  }
  function set(patch: Partial<Pick<NumbersState, 'view' | 'from' | 'to' | 'count' | 'excludeText' | 'keepOut'>>) {
    if (busy.value) return
    Object.assign(state, patch)
    rest()
  }
  const toggleSkip = (n: number) => set({ excludeText: N.toggleExclude(state.excludeText, n, t('separator')) })
  function putBack() {
    if (busy.value || !state.log.length) return
    undoLog.value = state.log.map((b) => [...b])
    state.log = []
    rest()
    announce(t('live.reset'))
  }
  function undo() {
    if (busy.value || !undoLog.value) return
    state.log = undoLog.value
    undoLog.value = null
    rest()
    announce(t('live.undone'))
  }

  function onPageHide() {
    if (!run.value) return
    finish()
    persist.saveNow()
  }
  onMounted(() => {
    sound.prepare()
    window.addEventListener('pagehide', onPageHide)
  })
  provideWheelStage({ state, curRot, secs, layouts, ariaLabel, spin: draw, many, showReading, reading, canSpin: canDraw })

  return {
    state, range, count, busy, view, pool, last, drawn, balls, rollMs, board, willDraw, canDraw, exhausted, problem, notice, undoLog, sound, persist, list,
    draw, set, toggleSkip, putBack, undo,
  }
}

export type NumbersStore = ReturnType<typeof useNumbers>
