/**
 * 留言抽獎的狀態（/lottery-tool/comments/，只有 zh-tw；2026-12-03 從首頁的 #comments 搬到自己的頁）：貼上的文字、平台、規則、
 * 解析與整理結果、符合資格的名單預覽、得獎公告，以及把符合資格的帳號交給抽獎（use-session.ts 的 session.commentsPeople，
 * 沒有另外的「用這些帳號抽獎」按鈕）。
 * 每個 app instance 一份（照 use-session.ts），不放模組層級；CommentsPage、CommentsPanel、CommentsResult、CommentsAnnouncement、
 * CommentsDisclaimer 在 setup 裡呼叫 useComments() 拿到同一份，所以頁面可以把它們放在不同欄（桌機照設計稿：整理結果與
 * 公告在右欄獎項下面）。
 *
 * ── 隱私與保存（這是做的人決定的，build-plan 第 6 節） ─────────────────────────────
 *   貼上的原文、解析出來的帳號與留言、被刷掉的名單、「貼文顯示 N 則」都是別人的帳號與留言：一律不存，關掉頁面就沒了。
 *   規則設定（平台、計算方式、關鍵字、排除帳號、標記人數、展開與遮帳號的選擇，rules.mjs 的 toSettings）經 session.attachExtra
 *   跟這頁的抽獎設定放在同一份自動保存（cs-lottery-tool-comments 的 extra）與「儲存」（cs-lottery-tool-comments-saves）裡，
 *   掛載後自動保存（站長 2026-12-03「預設直接存」）；這頁的「清除進度」連規則一起回到一開始（範例留言、預設規則）。
 *   2026-12-03 之前這個 key 只存規則設定，讀到時 use-session.ts 不收（沒有 setup），usePersist 刪掉那個 key（第 6 節）。
 *   開始抽獎後，抽獎引擎的事件裡有符合資格的帳號與留言內容（名單快照，CSV 會多一欄「留言」），跟著同一份自動保存。
 *   帳號、留言都不放進網址或 GA 事件。
 *
 * ── 解析的時機 ────────────────────────────────────────────────────
 *   貼上、拖進來、按範例、清空、換平台：馬上重新整理；在框裡打字：停 220 ms 才整理（大段文字每個字都整理會卡）。
 *   建立時（SSR 與 hydration 一樣）就把範例整理出來的帳號交給 session，畫面一開始就是「抽獎名單 235 人」；
 *   掛載後（onMounted）才開始跟著變動交給 session、讀保存的設定，SSR 與 hydration 不碰 localStorage。
 *   CommentsPage 在自己的 setup 先呼叫 useComments()，工具卡裡的元件畫出來時名單已經交好了
 */
import { computed, effectScope, getCurrentInstance, nextTick, onMounted, reactive, ref, shallowRef, watch, type App, type ComputedRef } from 'vue'
import { useI18n, type MessageValue } from '../../i18n'
import { useSession, type Session } from '../lottery/use-session'
import { analyze, suggest, isPlatform, type Analysis, type Platform } from './parse.mjs'
import {
  MAX_TAGS, applyRules, breakdown, eligibleAccounts, fromSettings, keywordsOf, pasteIntoList, peopleSignature, poolCount, summary,
  toPeople, toSettings, type EligibleAccount, type Reason, type RejectNote, type RulesResult,
} from './rules.mjs'
import { SAMPLE_KEYWORD, isSampleExclude, sample as buildSample, type Sample, type SampleCopy } from './sample.mjs'
import { eventAnnouncement, stamp, announcementText, shownNames, type Announcement } from './announce.mjs'
import type { Person } from '../../lib/names.mjs'

export type { Platform }
export { MAX_TAGS }

/** 打字後停多久才重新整理 */
export const PARSE_DELAY = 220

export interface CommentsState {
  platform: Platform
  /** 貼上框的文字 */
  text: string
  /** 框裡是範例（貼上、拖進來會整段換掉，不是接在後面） */
  isSample: boolean
  /** 「貼文顯示 N 則」輸入框的字 */
  total: string
  each: boolean
  keywords: string
  /** 關鍵字是範例預填的，使用者沒動過那個輸入框（打一樣的字也算動過，CommentsPanel 的 @input） */
  keywordsAuto: boolean
  /** 活動名稱是範例帶進來的、使用者沒改過 */
  titleAuto: boolean
  keywordMode: 'any' | 'all'
  exclude: string
  minTags: number
  /** 被刷掉的名單展開 */
  open: boolean
  /** 公告遮住部分帳號 */
  masked: boolean
}

export type CoverageNote = 'threads' | 'low' | 'ok' | 'over' | 'fill'

export interface RejectedRow { key: string; display: string; reason: Reason; tag: string; note: string }

export interface AnnouncementLine { name: string; color: string; text: string }

export interface AnnouncementDisplay {
  title: string
  sub: string
  foot: string
  lines: AnnouncementLine[]
  /** 複製用的純文字（依現在的遮帳號選擇） */
  text: string
}

export interface CommentsStore {
  readonly state: CommentsState
  /** 平台的單位：留言、回覆 */
  readonly unit: string
  readonly platformName: string
  /** 停下來之後真正拿去整理的文字有沒有字 */
  readonly hasText: boolean
  readonly analysis: Analysis
  readonly result: RulesResult
  readonly suggestion: Platform | null
  readonly keywordCount: number
  readonly coverage: { got: number; valid: boolean; pct: number; note: CoverageNote }
  /** 「符合資格」：count 是人數（一人一次）或則數（每則各算），byEntries 表示是則數 */
  readonly summary: { count: number; byEntries: boolean; unit: string; sub: string }
  readonly breakdownText: string
  readonly rejectedRows: RejectedRow[]
  /**
   * 符合資格的名單預覽（主辦人自己看，帳號不遮）：一個帳號一列，照第一次出現的順序，count 是符合資格的則數
   * （每則各算時就是抽中機會的份數）。打開預覽才會算（computed 用到才跑）
   */
  readonly eligibleAccounts: EligibleAccount[]
  /** 交給抽獎的名單（session.commentsPeople） */
  readonly people: Person[]
  readonly poolText: string
  /** 這場留言抽獎的得獎公告；還沒有人得獎是 null（不放範例） */
  readonly announcement: AnnouncementDisplay | null

  setPlatform(p: Platform): void
  input(text: string): void
  replaceWith(text: string): void
  loadSample(): void
  clear(): void
  stepTags(delta: number): void
  pasteExclude(start: number, end: number, pasted: string): boolean
  flush(): void
}

type T = ReturnType<typeof useI18n>['t']
type TM = ReturnType<typeof useI18n>['tm']

const strings = (v: MessageValue | undefined): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [])

/** 訊息檔 → 範例要用的字 */
function sampleCopy(t: T, tm: TM): SampleCopy {
  return {
    person: t('tool.sample.person'),
    shopName: t('comments.sample.shopName'),
    staffName: t('comments.sample.staffName'),
    post: t('comments.sample.post'),
    plus: strings(tm('comments.sample.plus')),
    again: strings(tm('comments.sample.again')),
    other: strings(tm('comments.sample.other')),
    shopNote: t('comments.sample.shopNote'),
    shopThanks: t('comments.sample.shopThanks'),
    staffNote: t('comments.sample.staffNote'),
  }
}

function noteText(t: T, note: RejectNote): string {
  if (!note) return ''
  if (note.type === 'quote') return note.text ? t('comments.result.notes.quote', { text: note.text }) : t('comments.result.notes.noText')
  if (note.type === 'tags') return t('comments.result.notes.tags', { got: note.got, need: note.need })
  return t('comments.result.notes.nth', { n: note.n })
}

/** 被刷掉的名單最多列幾則（太長的名單畫面會卡） */
export const MAX_ROWS = 500

interface Internal { store: CommentsStore; start: () => void }
const stores = new WeakMap<App, Internal>()

function createStore(session: Session, t: T, tm: TM): Internal {
  const scope = effectScope(true)
  return scope.run(() => {
    const copy = sampleCopy(t, tm)
    const sampleTitle = t('comments.sample.title')
    const samples = new Map<Platform, Sample>()
    const sampleOf = (p: Platform) => {
      let s = samples.get(p)
      if (!s) samples.set(p, (s = buildSample(p, copy)))
      return s
    }

    /** 一開始的樣子：Instagram 範例留言、預設規則（掛載時，以及「清除進度」之後） */
    const initial = (): CommentsState => {
      const first = sampleOf('ig')
      return {
        platform: 'ig', text: first.text, isSample: true, total: String(first.total ?? ''),
        each: false, keywords: SAMPLE_KEYWORD, keywordsAuto: true, titleAuto: true, keywordMode: 'any', exclude: first.exclude, minTags: 0, open: true, masked: true,
      }
    }
    const state = reactive<CommentsState>(initial())
    /** 使用者動過框裡的留言或平台（自己按「範例」也算）。重新整理後自動放回來的範例不算 */
    const touched = ref(false)
    /** 使用者自己選了用範例抽（按「載入範例」，或開始抽獎前選「用範例」）。換平台不算：框裡還是自動放的範例 */
    const picked = ref(false)
    /** 真正拿去整理的文字（打字時晚 220 ms 跟上） */
    const parsedText = ref(state.text)
    let timer: ReturnType<typeof setTimeout> | null = null
    const flush = () => {
      if (timer) { clearTimeout(timer); timer = null }
      parsedText.value = state.text
    }

    const unit = computed(() => t(`comments.unit.${state.platform}`))
    const platformName = computed(() => t(`comments.platform.${state.platform}`))
    const hasText = computed(() => parsedText.value.trim() !== '')
    const analysis = shallowRef<Analysis>(analyze(parsedText.value, state.platform))
    /**
     * 換成使用者自己的留言之後，範例預填的關鍵字就拿掉，不看留言裡有沒有這幾個字：留著會把沒寫到的人都刷掉，
     * 店家自己回一句「聖誕快樂」時名單甚至只剩店家（2026-12-24 體驗巡檢）。使用者自己設過的關鍵字照舊
     */
    const dropSampleKeyword = () => {
      if (state.isSample || !state.keywordsAuto || !analysis.value.records.length) return
      state.keywords = ''
      state.keywordsAuto = false
    }
    watch([parsedText, () => state.platform], ([text, p]) => { analysis.value = analyze(text, p); dropSampleKeyword() })
    const suggestion = computed(() => (state.isSample || !hasText.value ? null : suggest(parsedText.value, state.platform)))
    const result = computed(() => applyRules(analysis.value.records, {
      platform: state.platform, each: state.each, keywords: state.keywords, keywordMode: state.keywordMode, exclude: state.exclude, minTags: state.minTags,
    }))
    const keywordCount = computed(() => keywordsOf(state.keywords).length)

    const coverage = computed(() => {
      const got = analysis.value.records.length
      if (state.platform === 'threads') return { got, valid: false, pct: 0, note: 'threads' as const }
      const total = Math.floor(Number(state.total))
      const valid = String(state.total).trim() !== '' && Number.isFinite(total) && total > 0
      if (!valid) return { got, valid, pct: 0, note: 'fill' as const }
      const pct = Math.round((got / total) * 100)
      return { got, valid, pct, note: pct < 90 ? 'low' as const : pct <= 100 ? 'ok' as const : 'over' as const }
    })

    const summaryView = computed(() => {
      const s = summary(result.value)
      return {
        count: s.num,
        byEntries: s.unit === 'entries',
        unit: s.unit === 'people' ? t('comments.result.people') : t('comments.result.entries', { unit: unit.value }),
        sub: s.unit === 'people'
          ? t('comments.result.subOnce', { total: s.total, unit: unit.value })
          : t('comments.result.subEach', { people: s.people, total: s.total }),
      }
    })
    const breakdownText = computed(() => {
      const parts = breakdown(result.value).map(({ reason, count }) => t('comments.result.breakdownItem', { reason: t(`comments.result.reasons.${reason}`), n: count }))
      const list = parts.length ? t('comments.result.breakdown', { list: parts.join(t('comments.result.separator')) }) : ''
      return result.value.each ? list + t('comments.result.eachNote') : list
    })
    const rejectedRows = computed<RejectedRow[]>(() => result.value.rejected.slice(0, MAX_ROWS).map((r) => ({
      key: `${r.index}`, display: r.display, reason: r.reason, tag: t(`comments.result.reasons.${r.reason}`), note: noteText(t, r.note),
    })))
    const eligible = computed(() => eligibleAccounts(result.value))

    const commentLabel = t('comments.column.comment')
    const people = computed(() => toPeople(result.value, { commentLabel }))
    const poolText = computed(() => {
      const c = poolCount(session.commentsPeople)
      return c.entries !== c.people ? t('comments.pool.entries', { entries: c.entries, people: c.people }) : t('comments.pool.people', { n: c.people })
    })

    const quickName = t('comments.announce.quick')
    /** 只有這場是留言抽獎、而且有人得獎了才有公告；還沒抽不放範例（站長 2026-12-03「得獎名單的範例預設先移除」） */
    const rawAnnouncement = computed<Announcement | null>(() => {
      void session.rev
      const ev = session.event
      if (!ev || ev.mode !== 'comments') return null
      return eventAnnouncement(ev, { prizeName: (p) => (p.implicit && !p.name ? quickName : session.prizeName(p)) })
    })
    const announcement: ComputedRef<AnnouncementDisplay | null> = computed(() => {
      const a = rawAnnouncement.value
      if (!a) return null
      const title = a.title ? t('comments.announce.title', { title: a.title }) : t('comments.announce.titlePlain')
      const sub = a.quota == null ? t('comments.announce.sub', { won: a.won }) : t('comments.announce.subOf', { won: a.won, quota: a.quota })
      const count = a.entries !== a.people
        ? t('comments.announce.footEntries', { entries: a.entries, unit: unit.value, people: a.people })
        : t('comments.announce.footPeople', { people: a.people })
      const when = stamp(a.at)
      const foot = when ? t('comments.announce.footWhen', { count, when }) : t('comments.announce.footEnd', { count })
      const separator = t('comments.announce.separator')
      const line = ({ name, list }: { name: string; list: string }) => t('comments.announce.line', { name, list })
      return {
        title,
        sub,
        foot,
        lines: a.groups.map((g) => ({ name: g.name, color: g.color, text: line({ name: g.name, list: shownNames(g.names, state.masked).join(separator) }) })),
        text: announcementText({ title, groups: a.groups, foot }, { masked: state.masked, line, separator }),
      }
    })

    // ── 動作 ──
    function applySample(p: Platform) {
      const s = sampleOf(p)
      state.text = s.text
      state.total = s.total == null ? '' : String(s.total)
      if (isSampleExclude(state.exclude, copy)) state.exclude = s.exclude
    }
    function setPlatform(p: Platform) {
      if (!isPlatform(p) || p === state.platform) return
      touched.value = true
      state.platform = p
      if (state.isSample) applySample(p)
      flush()
    }
    /**
     * 框裡從範例換成使用者自己的留言：跟著範例預填的東西一起拿掉（留言總數、排除的小編帳號、活動名稱；關鍵字等留言讀好了在
     * dropSampleKeyword 拿掉）。留著的話，總數會跳出假的「貼不全」、公告第一行會是範例的活動名稱。使用者自己改過的不動
     */
    function leaveSample() {
      if (!state.isSample) return
      state.isSample = false
      const total = sampleOf(state.platform).total
      if (total != null && state.total === String(total)) state.total = ''
      if (isSampleExclude(state.exclude, copy)) state.exclude = ''
      if (state.titleAuto && session.setup.title === sampleTitle) session.setup.title = ''
    }
    function input(text: string) {
      touched.value = true
      state.text = text
      leaveSample()
      if (timer) clearTimeout(timer)
      timer = setTimeout(flush, PARSE_DELAY)
    }
    function replaceWith(text: string) {
      touched.value = true
      state.text = String(text)
      // 範例還在時先填好的總數是這篇貼文的，留著；已經是自己的留言又換一篇，上一篇的總數就清掉
      if (!state.isSample) state.total = ''
      leaveSample()
      if (isSampleExclude(state.exclude, copy)) state.exclude = ''
      flush()
    }
    function loadSample() {
      touched.value = true
      picked.value = true
      state.isSample = true
      if (!state.keywords.trim()) { state.keywords = SAMPLE_KEYWORD; state.keywordsAuto = true }
      if (!session.setup.title.trim()) { session.setup.title = sampleTitle; state.titleAuto = true }
      applySample(state.platform)
      flush()
    }
    function clear() {
      touched.value = true
      state.text = ''
      leaveSample()
      state.total = ''
      flush()
    }
    function stepTags(delta: number) {
      if (state.platform === 'fb') return
      state.minTags = Math.max(0, Math.min(MAX_TAGS, state.minTags + delta))
    }
    function pasteExclude(start: number, end: number, pasted: string) {
      const v = pasteIntoList(state.exclude, start, end, pasted)
      if (v == null) return false
      state.exclude = v
      return true
    }

    /** 「清除進度」之後：畫面回到一開始（範例留言、預設規則）。貼上的留言本來就不存，這裡一起清掉 */
    function resetAll() {
      Object.assign(state, initial())
      touched.value = false
      picked.value = false
      flush()
    }

    /**
     * 存過的規則套回來（自動保存還原、或載入「儲存」的一份）。貼上的留言不在存檔裡：框裡是範例時跟著平台換範例，
     * 自己貼的留言照舊留著。讀不出來（舊存檔沒有這一份）就不動
     */
    function loadRules(data: unknown) {
      picked.value = false
      const s = fromSettings(data)
      if (!s) return
      const platformChanged = s.platform != null && s.platform !== state.platform
      // 2026-12-24 以前的存檔沒記關鍵字是不是範例的：剛好是範例那幾個字就當成範例的，換成自己的留言時才會拿掉
      Object.assign(state, s, { keywordsAuto: s.keywordsAuto ?? s.keywords === SAMPLE_KEYWORD, titleAuto: s.titleAuto === true })
      if (state.isSample) {
        if (platformChanged) {
          const smp = sampleOf(state.platform)
          state.text = smp.text
          state.total = smp.total == null ? '' : String(smp.total)
        }
        if (isSampleExclude(state.exclude, copy)) state.exclude = sampleOf(state.platform).exclude
      }
      flush()
      // 載入的一份是範例的關鍵字、框裡是自己的留言：留言沒變時 analysis 不會重算，這裡補看一次。
      // 等 nextTick：載入也可能換平台，要用新平台整理好的留言來看
      void nextTick(dropSampleKeyword)
    }

    // ── 保存：規則設定跟這頁的抽獎設定放在同一份（session.attachExtra），自動保存、「儲存」、「清除進度」都由 session 處理 ──
    /** 開始抽獎前：打字還沒滿 220 ms、名單還是上一份（甚至是範例）的，先整理好再抽 */
    function settle() {
      if (!timer) return
      flush()
      analysis.value = analyze(parsedText.value, state.platform)
      dropSampleKeyword()
      session.commentsPeople = people.value
    }
    session.attachExtra({ save: () => toSettings(state), load: loadRules, reset: resetAll, settle, titleEdited: () => { state.titleAuto = false }, isSample: () => state.isSample && !touched.value, autoSample: () => state.isSample && !picked.value, acceptSample: () => { picked.value = true } })
    // 範例整理出來的帳號建立時就交給抽獎（SSR 與 hydration 算出來的一樣），一開始就看得到「抽獎名單 235 人」
    session.commentsPeople = people.value

    const store = reactive({
      state,
      unit,
      platformName,
      hasText,
      analysis,
      result,
      suggestion,
      keywordCount,
      coverage,
      summary: summaryView,
      breakdownText,
      rejectedRows,
      eligibleAccounts: eligible,
      people,
      poolText,
      announcement,
      setPlatform,
      input,
      replaceWith,
      loadSample,
      clear,
      stepTags,
      pasteExclude,
      flush,
    }) as unknown as CommentsStore

    let started = false
    function start() {
      if (started) return
      started = true
      scope.run(() => {
        // 符合資格的帳號自己進抽獎名單；session 那邊被換掉（全部重來）時再交一次，名單永遠跟畫面上的整理結果一樣
        const sync = () => {
          const sig = peopleSignature(people.value)
          if (peopleSignature(session.commentsPeople) !== sig) session.commentsPeople = people.value
        }
        watch([people, () => session.commentsPeople], sync, { immediate: true })
      })
    }
    return { store, start }
  }) as Internal
}

/** 這個 app 的留言抽獎狀態；在元件的 setup 裡呼叫 */
export function useComments(): CommentsStore {
  const inst = getCurrentInstance()
  if (!inst) throw new Error('useComments() 要在元件的 setup 裡呼叫')
  // 先拿 session：它的 onMounted（讀保存的抽獎進度）排在這裡的前面
  const session = useSession()
  const app = inst.appContext.app
  let internal = stores.get(app)
  if (!internal) {
    const { t, tm } = useI18n()
    internal = createStore(session, t, tm)
    stores.set(app, internal)
  }
  onMounted(internal.start)
  return internal.store
}
