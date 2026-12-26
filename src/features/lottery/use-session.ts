/**
 * 抽獎狀態（build-plan 第 6 節、第 16 節）：名單、號碼、留言抽出來的帳號、獎項、選項、進行中的開獎。
 * 首頁（名單抽獎、號碼 1 到 N）與留言抽獎頁（/lottery-tool/comments/，2026-12-03 從首頁的 #comments 搬出來）用同一套：
 * 名單面板、結果、手機底部列，主持控制台，投影畫面，留言抽獎都讀寫這一份。每個 app instance 一份（照 src/i18n/index.ts），
 * 不放模組層級：vite-ssg 每條路由重建 app，放模組層級會讓 SSR 的頁互相污染。純函式在 session.mjs，抽獎引擎在 lib/draw.mjs。
 *
 * ── 取得 ──────────────────────────────────────────────────────────────
 *   const session = useSession()          // 任何元件的 setup 裡呼叫，同一個 app 拿到同一份
 * 第一個呼叫的元件掛載後（onMounted）才讀 localStorage 還原，SSR 與 hydration 一律是預設值（範例名單），不會 mismatch。
 * session 是 reactive 物件：在 template 直接用 session.pool.count、v-model="session.setup.title"。不要解構（會失去響應）。
 * 哪一頁看 useI18n().page（session.page）：
 *   'draw'      首頁。自動保存 cs-lottery-tool-draw、「儲存」cs-lottery-tool-draw-saves，範例是年終抽獎的名單與五個獎項
 *   'comments'  留言抽獎頁。自動保存 cs-lottery-tool-comments、「儲存」cs-lottery-tool-comments-saves，模式固定 'comments'，
 *               範例獎項是得獎者、備取（prizes.commentsSample）、活動名稱 comments.sample.title、沒有名單文字；
 *               留言抽獎的規則設定經 attachExtra() 跟著同一份自動保存與「儲存」（舊的只有規則的存檔讀到就當沒存過、刪掉）
 *
 * ── 狀態（可以直接改的）─────────────────────────────────────────────
 *   session.mode                      'list' | 'numbers' | 'comments'。HomePage 從 useModeHash 同步：
 *                                     watch(mode, (m) => { session.mode = m }, { immediate: true })。不存，網址的 #hash 說了算。
 *                                     留言抽獎頁一開始就是 'comments'，不改
 *   session.setup.title               活動名稱
 *   session.setup.listText            名單輸入框
 *   session.setup.listOptions         { nameCol: number|null, header: 'auto'|true|false, showCol: string|null（'' 不顯示） }
 *   session.setup.range               { from, to, excludeText }（號碼 1 到 N）
 *   session.setup.prizes              [{ id, name, quota, color }]，由小到大；加獎項用 session.newPrize() 做出來再 push
 *   session.setup.quickCount          沒設獎項時每按一次抽幾位
 *   session.setup.options             { noRepeat, absentExcluded, batch: 'one'|'all' }
 *   session.commentsPeople            留言抽獎交出來的帳號 Person[]：整個換掉（= newList），不要 push；不存
 *
 * ── 只能讀的（衍生）──────────────────────────────────────────────────
 *   session.event        DrawEvent | null（lib/draw.mjs）：進行中或最後一場。只透過下面的動作改；查詢直接呼叫 lib/draw.mjs
 *                        （winnersByPrize(session.event)…）。事件物件是 markRaw 的，改了會換 session.rev，要跟著變的 computed 讀 rev
 *   session.rev          事件每變一次加一
 *   session.ui           { hostOpen, projector: 'closed'|'reveal'|'waiting', rolling }：主持台開著、投影畫面、揭曉動畫進行中
 *   session.parsed       名單的解析結果（lib/names.mjs 的 ParseResult：columns、nameCol、duplicates、count…）
 *   session.people       這個模式要抽的名單 Person[]
 *   session.pool         { count, entries, unit: 'person'|'number', valid }
 *   session.showLabel    名字旁邊顯示的欄名（部門…）或 null
 *   session.hiddenLabels 因為是電話這類個資，預設沒有顯示的欄
 *   session.progress     lib/draw.mjs 的 Progress 或 null（沒有事件）
 *   session.perPress     按一次抽幾位（空白鍵、「抽下一位」、投影都用這個數）；都抽完了是 0
 *   session.canUndo、session.undoPreview（UndoInfo | null，按鈕的 title 用 session.undoText(session.undoPreview)）
 *   session.restored     掛載時還原了這台裝置自動保存的進度（首頁顯示「繼續開獎」）；清除進度後變回 false
 *   session.saved        這台裝置現在有自動保存的進度（「清除進度」鈕可以只在這時出現）
 *   session.storageBlocked  瀏覽器不讓存（顯示 tool.storage.blocked）
 *   session.page         'draw' | 'comments'（見上面「取得」）
 *   session.saves        「儲存」的多份存檔（composables/use-saves.ts，key cs-lottery-tool-<session.page>-saves），直接給 SaveBar：
 *                        <SaveBar :saves="session.saves" :blocked="session.storageBlocked" @clear="session.clearSaved()" />
 *
 * ── 動作 ──────────────────────────────────────────────────────────────
 *   startEvent()                      用現在的模式、名單、獎項開一場新的，打開主持台；沒人可以抽回 null
 *   drawNext(count = perPress)        抽，回新的紀錄 DrawRecord[]（名額滿了或名單不夠時比較少或 []）
 *   markAbsent(drawId, { putBack?, redraw? })   不在場重抽，回 { absent, replacement } 或 null
 *   insertBonus({ name?, quota?, color? })      在目前的獎後面插加碼獎，回 Prize
 *   nextPrize()                       換下一個獎，回新的目前獎項或 null（改抽過的獎抽完回到原本輪到的獎，lib/draw.mjs 的 peekNext）
 *   selectPrize(prizeId)              直接改抽某個獎（點開獎順序的那一項，主持台與投影都用），回新的目前獎項；名額滿了或本來就是目前的獎回 null
 *   undo()                            撤銷上一步，回 UndoInfo 或 null；顯示用 session.undoText(info)
 *   openHost()、endEvent()（「結束並看結果」：關主持台與投影，留著結果）、resetResults()（整場丟掉）
 *   openProjector(kind?)、closeProjector()；kind 不給：目前的獎有人得獎是 'reveal'，否則 'waiting'
 *   setRolling(on)                    主持台的揭曉動畫開始、停下（手機底部列在動畫中不能按）
 *   newPrize(name?, quota?)           新獎項物件（名稱不重複、下一個顏色），還沒加進去
 *   resetSetup()                      設定回到預設（範例名單與獎項），不動事件與保存
 *   clearSaved()                      「清除進度」：刪掉這一頁的自動保存（cs-lottery-tool-<session.page>），設定回到預設、
 *                                     丟掉事件、關主持台與投影、attachExtra 的部分也重設，送 'cleared'。「儲存」的各份、別頁的進度都不動
 *   saveNow()                         馬上自動保存一次（平常會自己存：掛載後一律自動保存，站長 2026-12-03）
 *   snapshot()、applySnapshot(data)   「儲存」用：現在的設定與事件（跟自動保存同一種資料）、載入一份（取代畫面，送 'loaded'）
 *   attachExtra({ save, load, reset }) 這一頁另外要跟著存的東西（留言抽獎的規則設定），放在存檔的 extra 欄位：自動保存、「儲存」、
 *                                     「清除進度」都一起處理。在 setup 裡、掛載前呼叫一次（自動保存開始時要把它算進一開始的樣子）
 *
 * ── 事件 ──────────────────────────────────────────────────────────────
 *   const off = session.on('changed', (p) => …)，或在元件裡 useSessionEvent('changed', fn)（卸載時自動取消）
 *   'started'   { event }                        startEvent 之後
 *   'changed'   ChangedPayload                   每個抽獎動作之後：action 'draw'|'markAbsent'|'insertBonus'|'nextPrize'|'selectPrize'|'undo'、
 *                                                records（新抽出的人或補上的人）、short（名單不夠抽，不只是獎滿了）、
 *                                                absent（markAbsent 那筆）、prize（insertBonus、nextPrize、selectPrize 的獎）、undone（undo 的 UndoInfo）
 *   'ended'     { event }                        endEvent 之後（首頁捲到結果）
 *   'reset'     {}                               resetResults 丟掉了一場
 *   'restored'  { event }                        掛載時還原了自動保存的進度
 *   'loaded'    { event }                        applySnapshot 載入了「儲存」的一份（主持台關著；有事件時可以顯示「繼續開獎」）
 *   'cleared'   {}                               clearSaved 之後（畫面已回到預設）
 *   'saveFailed' {}                              自動保存寫不進去（一次，直到下次寫成功）
 *
 * ── 文字（訊息檔 messages/home 的 session.*）─────────────────────────
 *   session.strings                   lib/draw.mjs 的 DrawStrings（exportRows、resultText 用的字）
 *   session.prizeName(prize)          獎項顯示的名稱（空白的用「未命名獎項」「抽籤」「加碼獎」）
 *   session.undoText(info)            「撤銷：三獎抽出的「用戶 C」」
 *   session.resultText()              複製得獎名單的文字
 *   session.csvRows()、session.exportCsv()   CSV 的列、直接存檔（lottery-tool-<session.page>-<時間>.csv，加 BOM，公式注入已處理）
 *   session.columnLabel(i)            沒有表頭時第 i 欄的名稱「第 1 欄」
 */
import {
  computed, effectScope, getCurrentInstance, markRaw, onBeforeUnmount, onMounted, reactive, readonly, ref, shallowRef, toRaw,
  triggerRef, type App,
} from 'vue'
import { useI18n } from '../../i18n'
import * as draw from '../../lib/draw.mjs'
import type { DrawEvent, DrawRecord, DrawStrings, Prize, Progress, UndoInfo } from '../../lib/draw.mjs'
import type { ParseResult, Person } from '../../lib/names.mjs'
import { csvFilename, csvStringify } from '../../lib/csv.mjs'
import { downloadCsv } from '../../core/download'
import { trackDraw } from '../../core/track.mjs'
import { usePersist } from '../../composables/use-persist'
import type { ConfirmOptions } from './home-ui'
import { useSaves, type Saves } from '../../composables/use-saves'
import {
  SESSION_VERSION, defaults, drawCount as perPressOf, eventConfig, fromSaved, mergeSaved, newPrize as makePrize, parseList, peopleFor, poolInfo,
  hiddenLabelsFor, shortAfterDraw, showLabelFor, toSaved,
  type HomeMode, type PoolInfo, type SampleText, type SetupPrize, type SetupState,
} from './session.mjs'
import { commentsSamplePrizes } from './setup.mjs'

export type { HomeMode, PoolInfo, SetupPrize, SetupState }
export type ProjectorKind = 'reveal' | 'waiting'
/** 哪一頁的抽獎：首頁 'draw'、留言抽獎頁 'comments'（也是自動保存、「儲存」、CSV 檔名用的名稱） */
export type SessionPage = 'draw' | 'comments'

/** 這一頁另外要跟著存的東西（留言抽獎的規則設定），見檔頭的 attachExtra */
export interface SessionExtra {
  /** 要存的資料（純 JSON） */
  save(): unknown
  /** 套回存過的資料；舊存檔沒有這一份時 data 是 undefined，自己決定回到預設 */
  load(data: unknown): void
  /** 「清除進度」之後回到一開始 */
  reset(): void
  /** 開始抽獎前：還在等著整理的名單先整理好 */
  settle?(): void
  /** 使用者動了活動名稱（貼上一模一樣的字也算） */
  titleEdited?(): void
  /** 框裡是自動放的範例，使用者還沒動過（留言不存檔，重新整理後會變回範例） */
  isSample?(): boolean
  /** 框裡是範例，而且不是使用者自己選的（換過平台也算） */
  autoSample?(): boolean
  /** 使用者說了要用範例抽 */
  acceptSample?(): void
}

export interface SessionUi {
  /** 主持控制台開著 */
  hostOpen: boolean
  /** 投影畫面：關著、揭曉、等待 */
  projector: 'closed' | ProjectorKind
  /** 主持台的揭曉動畫進行中 */
  rolling: boolean
}

/** sync：另一個分頁抽了、撤了，這裡跟著換成最新的 */
export type DrawAction = 'draw' | 'markAbsent' | 'insertBonus' | 'nextPrize' | 'selectPrize' | 'undo' | 'sync'

export interface ChangedPayload {
  action: DrawAction
  /** 新抽出的人（draw），或補上的人（markAbsent）；其他動作是 [] */
  records: DrawRecord[]
  /** 名單不夠抽了（不只是這個獎滿了） */
  short: boolean
  /** markAbsent：標成不在場的那筆 */
  absent: DrawRecord | null
  /** insertBonus：插入的獎；nextPrize、selectPrize：新的目前獎項（都抽完了是 null） */
  prize: Prize | null
  /** undo：撤銷了什麼 */
  undone: UndoInfo | null
  event: DrawEvent
}

export interface SessionEvents {
  started: { event: DrawEvent }
  changed: ChangedPayload
  ended: { event: DrawEvent }
  reset: Record<string, never>
  restored: { event: DrawEvent | null }
  loaded: { event: DrawEvent | null }
  cleared: Record<string, never>
  saveFailed: Record<string, never>
}

export interface Session {
  mode: HomeMode
  readonly setup: SetupState
  commentsPeople: Person[]
  /** 留言抽獎：框裡是自動放的範例留言，還沒動過（attachExtra 的 isSample） */
  readonly commentsSample: boolean
  /** 這台裝置存過的進度或「儲存」的一份套回來過：貼的留言不在裡面，框裡的範例是自動放的。清除進度後變回 false */
  readonly broughtBack: boolean
  /** 留言抽獎：套回來過、框裡又是範例，使用者還沒說要用範例抽。這時不開始新的一場，先請他把留言再貼一次（2026-12-26：重新整理後清掉得獎名單再抽，抽到範例的帳號） */
  readonly needComments: boolean
  readonly event: DrawEvent | null
  readonly rev: number
  readonly ui: Readonly<SessionUi>
  readonly parsed: ParseResult
  readonly people: Person[]
  readonly pool: PoolInfo
  readonly showLabel: string | null
  readonly hiddenLabels: string[]
  readonly progress: Progress | null
  readonly perPress: number
  readonly canUndo: boolean
  readonly undoPreview: UndoInfo | null
  readonly restored: boolean
  /** 這台裝置現在有自動保存的進度 */
  readonly saved: boolean
  readonly storageBlocked: boolean
  readonly strings: DrawStrings
  /** 「儲存」的多份存檔（markRaw，裡面是 ref：saves.items.value），直接傳給 SaveBar */
  readonly saves: Saves
  /** 哪一頁：首頁 'draw'、留言抽獎頁 'comments' */
  readonly page: SessionPage

  /** 開始之前先整理好還在等的名單（要在檢查名單、獎項之前叫） */
  prepare(): void
  /** 使用者選了用範例留言抽：needComments 變回 false */
  acceptSample(): void
  /** 使用者改活動名稱 */
  editTitle(title: string): void
  /** 接著開獎之前把改過的活動名稱帶進這一場 */
  syncTitle(): void
  startEvent(): DrawEvent | null
  drawNext(count?: number): DrawRecord[]
  markAbsent(drawId: string, opts?: { putBack?: boolean; redraw?: boolean }): { absent: DrawRecord; replacement: DrawRecord | null } | null
  insertBonus(cfg?: { name?: string; quota?: number | string | null; color?: string }): Prize | null
  nextPrize(): Prize | null
  /** 直接改抽某個獎（開獎順序的那一項）；不能選（名額滿了、本來就是目前的獎）回 null */
  selectPrize(prizeId: string): Prize | null
  undo(): UndoInfo | null
  openHost(): void
  endEvent(): void
  resetResults(): void
  openProjector(kind?: ProjectorKind): void
  closeProjector(): void
  setRolling(on: boolean): void
  newPrize(name?: string, quota?: number): SetupPrize
  resetSetup(): void
  /** 「清除進度」：刪掉自動保存、畫面回到預設，送 'cleared'。「儲存」的各份不動 */
  clearSaved(): boolean
  saveNow(): boolean
  /** 「儲存」用：現在的設定與事件（純 JSON，跟自動保存同一種資料） */
  snapshot(): unknown
  /** 載入「儲存」的一份：取代設定與事件、關主持台與投影，送 'loaded'。資料不能用回 false（畫面不動） */
  applySnapshot(data: unknown): boolean
  /** 這一頁另外要跟著存的東西（留言抽獎的規則設定）；掛載前呼叫一次，之後再呼叫會換掉 */
  attachExtra(extra: SessionExtra): void

  prizeName(prize: Prize | null | undefined): string
  undoText(info: UndoInfo | null | undefined): string
  /** 撤銷上一步，會拿掉得獎者的先用 ask（畫面上的確認框）問；沒撤是 null */
  askUndo(ask: (o: ConfirmOptions) => Promise<boolean>): Promise<UndoInfo | null>
  resultText(event?: DrawEvent | null): string
  csvRows(event?: DrawEvent | null): (string | number)[][]
  exportCsv(event?: DrawEvent | null): boolean
  columnLabel(index: number): string

  on<K extends keyof SessionEvents>(name: K, fn: (payload: SessionEvents[K]) => void): () => void
}

type T = ReturnType<typeof useI18n>['t']
type Listener = (payload: never) => void

/** 訊息檔 → lib/draw.mjs 要的字 */
function buildStrings(t: T): DrawStrings {
  return markRaw({
    untitledPrize: t('session.prize.untitled'),
    quickPrize: t('session.prize.quick'),
    bonusPrize: t('session.prize.bonus'),
    csv: {
      prize: t('session.csv.prize'),
      slot: t('session.csv.slot'),
      name: (mode) => t(mode === 'numbers' ? 'session.csv.number' : mode === 'comments' ? 'session.csv.account' : 'session.csv.name'),
      time: t('session.csv.time'),
      status: t('session.csv.status'),
      note: t('session.csv.note'),
      won: t('session.csv.won'),
      absent: t('session.csv.absent'),
      absentNote: ({ replacement, putBack }) => t('session.csv.noteJoin', {
        note: replacement ? t('session.csv.absentReplaced', { name: replacement }) : t('session.csv.absentAlone'),
        more: t(putBack ? 'session.csv.putBack' : 'session.csv.notPutBack'),
      }),
      replacesNote: ({ name }) => t('session.csv.replaces', { name }),
    },
    text: {
      title: ({ title }) => t('session.text.title', { title }),
      line: ({ prize, list }) => t('session.text.line', { prize, list }),
      quick: t('session.text.quick'),
      withExtra: ({ name, extra }) => t('session.text.extra', { name, extra }),
      separator: t('session.text.separator'),
    },
  } satisfies DrawStrings)
}

const SAMPLE_PRIZE_KEYS = ['participation', 'third', 'second', 'first', 'special'] as const

/** 範例資料的字：名字與分組的樣式在 messages/tool 的 sample.*，其他在 messages/home 的 session.sample.* */
function sampleText(t: T): SampleText {
  return {
    person: t('tool.sample.person'),
    group: t('tool.sample.group'),
    nameHeader: t('session.sample.nameHeader'),
    groupHeader: t('session.sample.groupHeader'),
    title: t('session.sample.title'),
    prizes: SAMPLE_PRIZE_KEYS.map((k) => t(`session.sample.prizes.${k}`)),
  }
}

interface Internal { session: Session; start: () => void }
const stores = new WeakMap<App, Internal>()

function createSession(t: T, page: SessionPage, locale: string): Internal {
  const scope = effectScope(true)
  return scope.run(() => {
    const sample = sampleText(t)
    const strings = buildStrings(t)
    const columnLabel = (i: number) => t('session.column', { n: i + 1 })
    /**
     * 一開始的設定（第一次打開、「清除進度」）。留言抽獎頁：範例獎項是得獎者、備取，活動名稱照範例貼文，
     * 沒有名單文字（這頁抽的是留言整理出來的帳號，名單框不出現）
     */
    const base = (): SetupState => (page === 'comments'
      ? {
          ...defaults(sample),
          title: t('comments.sample.title'),
          listText: '',
          prizes: commentsSamplePrizes([t('prizes.commentsSample.winners'), t('prizes.commentsSample.backup')]),
        }
      : defaults(sample))

    const mode = ref<HomeMode>(page === 'comments' ? 'comments' : 'list')
    const setup = reactive(base()) as SetupState
    const extra = shallowRef<SessionExtra | null>(null)
    const commentsPeople = shallowRef<Person[]>([])
    const eventRef = shallowRef<DrawEvent | null>(null)
    const rev = ref(0)
    const applied = ref(false)
    const ui = reactive<SessionUi>({ hostOpen: false, projector: 'closed', rolling: false })

    const listeners = new Map<keyof SessionEvents, Set<Listener>>()
    function on<K extends keyof SessionEvents>(name: K, fn: (payload: SessionEvents[K]) => void) {
      let set = listeners.get(name)
      if (!set) listeners.set(name, (set = new Set()))
      set.add(fn as Listener)
      return () => { set.delete(fn as Listener) }
    }
    function emit<K extends keyof SessionEvents>(name: K, payload: SessionEvents[K]) {
      for (const fn of [...(listeners.get(name) ?? [])]) {
        try { (fn as (p: SessionEvents[K]) => void)(payload) } catch (err) { console.error(err) }
      }
    }
    const bump = () => { rev.value++; triggerRef(eventRef) }

    const parsed = computed(() => parseList(setup, columnLabel))
    const people = computed(() => peopleFor(mode.value, setup, parsed.value, commentsPeople.value))
    const pool = computed(() => poolInfo(mode.value, setup, parsed.value, commentsPeople.value))
    const showLabel = computed(() => showLabelFor(mode.value, setup, parsed.value))
    const hiddenLabels = computed(() => hiddenLabelsFor(mode.value, setup, parsed.value))
    const progress = computed(() => { void rev.value; return eventRef.value ? draw.progress(eventRef.value) : null })
    const perPress = computed(() => { void rev.value; return perPressOf(eventRef.value, setup) })
    const canUndo = computed(() => { void rev.value; return draw.canUndo(eventRef.value) })
    const undoPreview = computed(() => { void rev.value; return draw.peekUndo(eventRef.value) })

    /** 要存的東西：設定與事件，加上 attachExtra 的那一份（extra 欄位） */
    function snapshot() {
      const data = toSaved(toRaw(setup), eventRef.value)
      return extra.value ? { ...data, extra: extra.value.save() } : data
    }
    /**
     * 存過的資料套回來（自動保存還原、或「儲存」的一份）；不能用回 false，畫面不動。
     * 留言抽獎頁的 key 以前只存規則設定（沒有 setup），fromSaved 不收，usePersist 會當沒存過並刪掉（build-plan 第 6 節）
     */
    function apply(data: unknown): boolean {
      const r = fromSaved(data, base())
      if (!r) return false
      Object.assign(setup, r.setup)
      eventRef.value = r.event ? markRaw(r.event) : null
      applied.value = true
      Object.assign(ui, { hostOpen: false, projector: 'closed', rolling: false })
      extra.value?.load((data as { extra?: unknown }).extra)
      bump()
      return true
    }
    /** 清除進度：設定回到預設、丟掉事件，attachExtra 的部分也回到一開始（留言抽獎交來的名單跟著它重算） */
    function resetAll() {
      Object.assign(setup, base())
      eventRef.value = null
      applied.value = false
      Object.assign(ui, { hostOpen: false, projector: 'closed', rolling: false })
      extra.value?.reset()
      bump()
    }

    /** 另一個分頁存了新的進度：合成一份（mergeSaved），只換真的不一樣的。主持台、投影開著的不關，直接停在最新的結果 */
    function merge(theirs: unknown, was: unknown): boolean {
      if (!fromSaved(theirs, base())) return false
      type Saved = ReturnType<typeof mergeSaved>
      const mine = JSON.parse(JSON.stringify(snapshot())) as Saved
      const out = mergeSaved(mine, theirs as Saved, was as Saved)
      const r = fromSaved(out, base())
      if (!r) return false
      const differs = (a: unknown, b: unknown) => JSON.stringify(a) !== JSON.stringify(b)
      for (const k of Object.keys(r.setup) as (keyof typeof r.setup)[]) if (differs(r.setup[k], mine.setup[k])) Object.assign(setup, { [k]: r.setup[k] })
      if (extra.value && differs(out.extra, mine.extra)) extra.value.load(out.extra)
      if (!differs(out.event, mine.event)) return true
      eventRef.value = r.event ? markRaw(r.event) : null
      if (!eventRef.value) Object.assign(ui, { hostOpen: false, projector: 'closed', rolling: false })
      bump()
      if (eventRef.value) emit('changed', { action: 'sync', records: [], short: false, absent: null, prize: null, undone: null, event: eventRef.value })
      else emit('reset', {})
      return true
    }
    /** 動這一場之前先看另一個分頁有沒有動過：有的話換成最新的、這一下不算，不會兩邊各抽一位只留一位 */
    const upToDate = () => { const at = rev.value; persist.catchUp(); return rev.value === at }

    const persist = usePersist(page, {
      locale,
      version: SESSION_VERSION,
      lifecycle: 'manual',
      save: snapshot,
      watch: () => [setup, rev.value, extra.value?.save()],
      load(data) {
        if (!apply(data)) return false
        emit('restored', { event: eventRef.value })
        return true
      },
      merge,
      busy: () => ui.rolling,
      inUse: () => ui.hostOpen || ui.projector !== 'closed',
      onClear: resetAll,
      onError: () => emit('saveFailed', {}),
    })
    /** 載入「儲存」的一份 */
    function applySnapshot(data: unknown): boolean {
      if (!apply(data)) return false
      persist.saveNow()
      emit('loaded', { event: eventRef.value })
      return true
    }
    const saves = markRaw(useSaves(page, { locale, version: SESSION_VERSION, save: snapshot, load: applySnapshot }))
    function clearSaved() {
      const ok = persist.clear()
      emit('cleared', {})
      return ok
    }

    /** 動作做完：事件有變才換 rev（觸發保存與 computed），一律送 changed */
    function changed(ev: DrawEvent, did: boolean, payload: Partial<ChangedPayload> & { action: DrawAction }) {
      // 馬上存，不等 400 毫秒：另一個分頁這時也抽的話，兩邊才接得起來
      if (did) { bump(); persist.saveNow() }
      emit('changed', { records: [], short: false, absent: null, prize: null, undone: null, event: ev, ...payload })
    }

    const broughtBack = computed(() => applied.value || persist.restored.value)
    const needComments = computed(() => mode.value === 'comments' && broughtBack.value && (extra.value?.autoSample?.() ?? false))
    /** 檢查能不能開始之前先叫：打字還沒整理完的名單先整理好，不然會拿上一份名單來判斷 */
    const prepare = () => { extra.value?.settle?.() }
    function editTitle(title: string) {
      setup.title = title
      extra.value?.titleEdited?.()
    }
    /** 接著開獎之前：活動名稱改過就換成新的，得獎名單不動。畫面上是範例、或名稱清空了就留著原來的 */
    function syncTitle() {
      const ev = eventRef.value
      if (!ev || !setup.title.trim() || ev.title === setup.title) return
      ev.title = setup.title
      bump()
    }
    function startEvent() {
      prepare()
      // 右邊那欄姓名還沒說要不要算：不管從哪裡按的都不開始。畫面先問（LotteryHome 的 sidesOk），這裡是最後一道
      // 留言抽獎框裡是自動放回的範例也一樣（LotteryHome 的 commentsOk）
      if (!people.value.length || (mode.value === 'list' && parsed.value.sides?.ask) || needComments.value) return null
      const ev = markRaw(draw.create(eventConfig(mode.value, setup, parsed.value, commentsPeople.value)))
      eventRef.value = ev
      ui.hostOpen = true
      bump()
      persist.saveNow()
      emit('started', { event: ev })
      return ev
    }
    function drawNext(count?: number) {
      const fresh = upToDate()
      const ev = eventRef.value
      if (!ev || !fresh) return []
      const n = count ?? perPressOf(ev, setup)
      const records = draw.drawNext(ev, n)
      // GA 的 lottery_draw：真的抽出人才送。主持台、投影、手機底部列、空白鍵都經過這裡，一次只送一筆；
      // 首頁的名單、號碼是 #hash 分的（pagePath 分不出來），所以帶這場開獎自己的 mode（ev.mode）當 trigger 參數：
      // 開獎中切分頁、從沒有 hash 的網址還原或「繼續開獎」時，網址的 mode 跟這場不同。舊存檔沒有 mode 才退回目前分頁。
      // 不在場重抽、撤銷不送
      if (records.length > 0) trackDraw(ev.mode ?? mode.value)
      changed(ev, records.length > 0, { action: 'draw', records, short: shortAfterDraw(ev, n, records.length) })
      return records
    }
    function markAbsent(drawId: string, opts: { putBack?: boolean; redraw?: boolean } = {}) {
      const fresh = upToDate()
      const ev = eventRef.value
      if (!ev || !fresh) return null
      const res = draw.markAbsent(ev, drawId, opts)
      if (!res) return null
      changed(ev, true, {
        action: 'markAbsent', records: res.replacement ? [res.replacement] : [], absent: res.absent,
        short: !res.replacement && opts.redraw !== false,
      })
      return res
    }
    function insertBonus(cfg: { name?: string; quota?: number | string | null; color?: string } = {}) {
      const fresh = upToDate()
      const ev = eventRef.value
      if (!ev || !fresh) return null
      const prize = draw.insertBonus(ev, cfg)
      changed(ev, true, { action: 'insertBonus', prize })
      return prize
    }
    function nextPrize() {
      const fresh = upToDate()
      const ev = eventRef.value
      if (!ev || !fresh) return null
      const before = ev.index
      const prize = draw.nextPrize(ev)
      changed(ev, ev.index !== before, { action: 'nextPrize', prize })
      return prize
    }
    function selectPrize(prizeId: string) {
      const fresh = upToDate()
      const ev = eventRef.value
      if (!ev || !fresh) return null
      const prize = draw.selectPrize(ev, prizeId)
      if (prize) changed(ev, true, { action: 'selectPrize', prize })
      return prize
    }
    function undo() {
      const fresh = upToDate()
      const ev = eventRef.value
      if (!ev || !fresh) return null
      const info = draw.undo(ev)
      if (info) changed(ev, true, { action: 'undo', undone: info })
      return info
    }
    function openHost() {
      if (eventRef.value && !ui.hostOpen) ui.hostOpen = true
    }
    function closeProjector() {
      ui.projector = 'closed'
    }
    function endEvent() {
      const ev = eventRef.value
      if (!ev) return
      Object.assign(ui, { hostOpen: false, projector: 'closed', rolling: false })
      emit('ended', { event: ev })
    }
    function resetResults() {
      const had = !!eventRef.value
      eventRef.value = null
      Object.assign(ui, { hostOpen: false, projector: 'closed', rolling: false })
      bump()
      if (had) emit('reset', {})
    }
    function openProjector(kind?: ProjectorKind) {
      if (kind !== 'reveal' && kind !== 'waiting') {
        const g = progress.value
        kind = g && !g.done && g.won > 0 ? 'reveal' : 'waiting'
      }
      ui.projector = kind
    }

    const prizeName = (prize: Prize | null | undefined) => draw.prizeName(prize, strings)
    function undoText(info: UndoInfo | null | undefined) {
      if (!info) return ''
      switch (info.type) {
        case 'draw': {
          const name = info.names[0] ?? ''
          const n = info.names.length
          if (!info.prize || info.prize.implicit) return t(n > 1 ? 'session.undo.quickMany' : 'session.undo.quick', { name, n })
          return t(n > 1 ? 'session.undo.drawMany' : 'session.undo.draw', { prize: prizeName(info.prize), name, n })
        }
        case 'absent': return t('session.undo.absent', { name: info.name })
        case 'bonus': return t('session.undo.bonus', { prize: prizeName(info.prize) })
        case 'next': return t('session.undo.next', { prize: prizeName(info.prize) })
        case 'select': return info.from ? t('session.undo.select', { prize: prizeName(info.from) }) : t('session.undo.selectDone')
        default: return t('session.undo.other')
      }
    }
    /**
     * 撤銷。會拿掉得獎者的先問（ask 是所在畫面的確認框），問的時候名單又變了就不做：問的是哪一位，撤的就是哪一位
     */
    async function askUndo(ask: (o: ConfirmOptions) => Promise<boolean>): Promise<UndoInfo | null> {
      const o = undoConfirm()
      const at = rev.value
      if (o && (!(await ask(o)) || rev.value !== at)) return null
      return undo()
    }
    /**
     * 撤銷之前要不要先問：會拿掉得獎者的（抽出、不在場重抽）要，撤了沒有重做可救；只換獎項、插入加碼獎的不問。
     * 主持台、投影、得獎名單的撤銷（按鈕與 Z 鍵）都先看這個（2026-12-24：不能一個鍵就改掉得獎名單）
     */
    function undoConfirm(): ConfirmOptions | null {
      const info = undoPreview.value
      if (info?.type !== 'draw' && info?.type !== 'absent') return null
      return { title: t('host.actions.undo'), message: undoText(info), confirm: t('host.actions.undo'), danger: true }
    }
    const resultText = (ev: DrawEvent | null = eventRef.value) => (ev ? draw.resultText(ev, strings) : '')
    const csvRows = (ev: DrawEvent | null = eventRef.value) => (ev ? draw.exportRows(ev, strings) : [])
    function exportCsv(ev: DrawEvent | null = eventRef.value) {
      if (!ev) return false
      downloadCsv(csvStringify(draw.exportRows(ev, strings)), csvFilename(page))
      return true
    }

    const session: Session = reactive({
      mode,
      setup,
      commentsPeople,
      commentsSample: computed(() => extra.value?.isSample?.() ?? false),
      broughtBack,
      needComments,
      acceptSample: () => { extra.value?.acceptSample?.() },
      event: eventRef,
      rev,
      ui: readonly(ui),
      parsed,
      people,
      pool,
      showLabel,
      hiddenLabels,
      progress,
      perPress,
      canUndo,
      undoPreview,
      restored: computed(() => persist.restored.value),
      saved: computed(() => persist.saved.value),
      storageBlocked: computed(() => persist.blocked.value),
      strings,
      saves,
      page,
      prepare,
      editTitle,
      syncTitle,
      startEvent,
      drawNext,
      markAbsent,
      insertBonus,
      nextPrize,
      selectPrize,
      undo,
      openHost,
      endEvent,
      resetResults,
      openProjector,
      closeProjector,
      setRolling: (on: boolean) => {
        const done = ui.rolling && !on
        ui.rolling = on
        if (done) persist.catchUp() // 揭曉到一半時沒換的，現在補
      },
      newPrize: (name?: string, quota?: number) => makePrize(setup.prizes, { name: name ?? t('session.prize.new'), quota }),
      resetSetup: () => {
        Object.assign(setup, base())
        commentsPeople.value = []
      },
      clearSaved,
      saveNow: persist.saveNow,
      snapshot,
      applySnapshot,
      attachExtra: (x: SessionExtra) => { extra.value = markRaw(x) },
      prizeName,
      undoText,
      askUndo,
      resultText,
      csvRows,
      exportCsv,
      columnLabel,
      on,
    })

    let started = false
    const start = () => {
      if (started) return
      started = true
      scope.run(() => persist.start())
    }
    return { session, start }
  }) as Internal
}

/** 這個 app 的抽獎狀態；在元件的 setup 裡呼叫 */
export function useSession(): Session {
  const inst = getCurrentInstance()
  if (!inst) throw new Error('useSession() 要在元件的 setup 裡呼叫')
  const app = inst.appContext.app
  let internal = stores.get(app)
  if (!internal) {
    const i18n = useI18n()
    internal = createSession(i18n.t, i18n.page === 'comments' ? 'comments' : 'draw', i18n.locale)
    stores.set(app, internal)
  }
  const { start } = internal
  onMounted(start)
  return internal.session
}

/** 訂閱 session 的事件，元件卸載時自動取消 */
export function useSessionEvent<K extends keyof SessionEvents>(name: K, fn: (payload: SessionEvents[K]) => void): void {
  const off = useSession().on(name, fn)
  onBeforeUnmount(off)
}
