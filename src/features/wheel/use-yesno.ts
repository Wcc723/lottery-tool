/**
 * 是非轉盤頁的狀態（YesNoTool 一個實例一份）。規則在 yesno.mjs，轉盤的畫面是 WheelStage（stage-store.ts），音效跟轉盤頁同一組、同一個開關。
 *
 *   - 進度自動保存（composables/use-persist.ts，key cs-lottery-tool-yesno）：模式、次數、最近 10 次、三戰兩勝轉到第幾次；歸零就刪掉
 *   - 轉動：結果先由 startSpin 決定，再用 requestAnimationFrame 轉過去；減少動態效果時不轉，直接公布。轉到一半離開頁面照樣記下結果
 */
import { computed, nextTick, onBeforeUnmount, onMounted, reactive, ref, type Ref } from 'vue'
import { useI18n } from '../../i18n'
import { usePersist } from '../../composables/use-persist'
import { announce } from '../../composables/use-announce'
import { prefersReducedMotion } from '../../composables/use-reduced-motion'
import { track } from '../../core/track.mjs'
import { angleUnderPointer, easeOut, readingAt, sectorIndexAt } from './wheel.mjs'
import * as Y from './yesno.mjs'
import type { Answer, Mode, YesNoPlan, YesNoState } from './yesno.mjs'
import { useWheelSound } from './use-wheel-sound'
import { provideWheelStage } from './stage-store'

/** resultEl 是結果框：轉完時不在畫面裡就捲到看得到（手機的第一屏放不下） */
export function useYesNo(resultEl: Readonly<Ref<HTMLElement | null>>) {
  const i18n = useI18n()
  const { t } = i18n
  const state = reactive<YesNoState>(Y.emptyState())
  const curRot = ref(state.rot)
  const spinning = ref(false)
  const sound = useWheelSound(i18n.locale)

  let plan: YesNoPlan | null = null
  let raf = 0
  let t0 = 0
  let tickIdx = -1

  const names = computed<Record<Answer, string>>(() => ({ yes: t('answers.yes'), no: t('answers.no'), maybe: t('answers.maybe') }))
  const answers = computed(() => Y.answersOf(state.mode))
  const secs = computed(() => Y.yesNoSectors(state.mode, names.value))
  const layouts = computed(() => Y.yesNoLabels(secs.value))
  const winner = computed(() => (state.mode === 'best' && !spinning.value ? Y.roundWinner(state.round) : null))
  /** 三戰兩勝還沒分出勝負：下一次是第幾次。一次都還沒轉時是 0 */
  const nextInRound = computed(() => (state.mode === 'best' && !spinning.value && !winner.value && state.round.length ? state.round.length + 1 : 0))
  /** 還沒有結果、轉動中不說指針停在哪（起始角度在兩格的交界） */
  const ariaLabel = computed(() => t(state.last && !spinning.value ? 'stage.ariaAt' : 'stage.aria', {
    n: secs.value.length, names: answers.value.map((a) => names.value[a]).join(t('stage.separator')), at: readingAt(secs.value, state.rot),
  }))
  const hasTally = computed(() => state.recent.length > 0)
  /** 統計列哪些答案：這個模式有的，加上之前別的模式轉到過的（次數不會換模式就不見） */
  const tallied = computed(() => Y.ANSWERS.filter((a) => answers.value.includes(a) || state.counts[a] > 0))

  // 比 usePersist 早註冊：卸載時先記下轉到一半的結果，usePersist 的 onBeforeUnmount 才寫得到
  onBeforeUnmount(() => {
    window.removeEventListener('pagehide', onPageHide)
    onPageHide()
  })

  function dropSpin() {
    cancelAnimationFrame(raf)
    plan = null
    spinning.value = false
  }
  const persist = usePersist<YesNoState>('yesno', {
    locale: i18n.locale,
    version: 1,
    save: () => ({ ...state, counts: { ...state.counts }, recent: [...state.recent], round: [...state.round] }),
    load: (data) => {
      const s = Y.sanitizeState(data)
      if (!s) return false
      if (plan) dropSpin()
      Object.assign(state, s)
      curRot.value = s.rot
      return true
    },
    busy: () => spinning.value,
    watch: () => state,
  })

  function reveal(p: YesNoPlan) {
    Y.finishSpin(state, p)
    curRot.value = state.rot
    const w = winner.value
    const said = w ? t('live.win', { answer: names.value[w.answer], a: w.wins, b: w.losses }) : t('live.result', { name: names.value[p.answer] })
    announce(nextInRound.value ? `${said} ${t('result.round', { n: nextInRound.value })}` : said)
  }
  function finishNow() {
    if (!plan) return
    const p = plan
    dropSpin()
    reveal(p)
  }
  /** 只捲剛好看得到的距離（block: nearest），「轉」還在畫面上，可以接著按。轉動中已經捲去看別的地方就不拉回來 */
  function showResult() {
    void nextTick(() => {
      const el = resultEl.value
      const wheel = el?.previousElementSibling?.getBoundingClientRect()
      if (!el || !wheel || wheel.bottom < 0 || wheel.top > window.innerHeight) return
      el.scrollIntoView({ block: 'nearest', behavior: prefersReducedMotion() ? 'auto' : 'smooth' })
    })
  }
  const indexAt = (rot: number) => sectorIndexAt(secs.value, angleUnderPointer(rot))
  function step(now: number) {
    if (!plan) return
    const k = (now - t0) / plan.duration
    curRot.value = plan.from + (plan.to - plan.from) * easeOut(k)
    if (k >= 1) {
      finishNow()
      sound.end()
      showResult()
      return
    }
    const idx = indexAt(curRot.value)
    if (idx !== tickIdx) {
      tickIdx = idx
      sound.tick(now)
    }
    raf = requestAnimationFrame(step)
  }
  function spin() {
    if (spinning.value) return
    // 按「轉」是使用者手勢：這時才建 AudioContext
    sound.unlock()
    track('lottery_spin')
    const p = Y.startSpin(state)
    if (prefersReducedMotion() || typeof requestAnimationFrame !== 'function') {
      reveal(p)
      sound.end()
      showResult()
      return
    }
    plan = p
    spinning.value = true
    curRot.value = p.from
    tickIdx = indexAt(p.from)
    t0 = performance.now()
    raf = requestAnimationFrame(step)
  }

  /** 轉動中不理：格子不能在動畫底下變 */
  function setMode(mode: Mode) {
    if (spinning.value) return
    Y.setMode(state, mode)
    curRot.value = state.rot
  }
  function reset() {
    if (spinning.value || !hasTally.value) return
    Y.resetTally(state)
    curRot.value = state.rot
    announce(t('live.reset'))
  }

  function onPageHide() {
    if (!plan) return
    finishNow()
    persist.saveNow()
  }
  onMounted(() => {
    sound.prepare()
    window.addEventListener('pagehide', onPageHide)
  })
  provideWheelStage({
    state, curRot, secs, layouts, ariaLabel, spin,
    many: ref(false), showReading: ref(false), reading: ref(''), canSpin: computed(() => !spinning.value),
  })

  return { state, spinning, sound, names, tallied, winner, nextInRound, hasTally, persist, spin, setMode, reset }
}
