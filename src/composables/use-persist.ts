/**
 * 自動保存進度（build-plan 第 6 節；站長 2026-12-03「『這台裝置保存進度』預設直接存」）：掛載後一律把狀態寫進 localStorage，
 * 不用勾選；使用者按「清除進度」（components/SaveBar.vue）才刪掉。使用者自己命名、存多份的「儲存」是另一個機制（use-saves.ts）。
 *
 *   - key 一律是 cs-lottery-tool-<name>：首頁 draw、轉盤 wheel、是非轉盤 yesno、分組 teams、座位 seats、留言抽獎頁 comments（PERSIST_NAMES）。
 *     根語系（zh-tw）以外的語系多一段語系代碼，例如 cs-lottery-tool-en-draw：各語系的進度分開存，英文頁不會讀到繁中頁存的範例
 *     （站長 2026-12-06，lib/persist.mjs 的 persistKeyFor）。opts.locale 一定要給
 *     comments 在 2026-12-03 之前只存留言規則（那時留言抽獎在首頁），之後存整頁（抽獎設定與事件加規則），舊資料讀到就當沒存過、刪掉
 *   - 存的內容是 { v, savedAt, data }（lib/persist.mjs）；v 跟傳進來的 version 不合、或 load() 回 false，就當沒存過，並刪掉那個 key
 *   - 只在 onMounted 之後讀寫，全部包 try/catch：無痕視窗、停用網站資料、額度滿了時照常能用，blocked 變 true，
 *     介面顯示 tool.storage.blocked（「瀏覽器不讓網頁存資料…」）
 *   - 寫入 debounce 400 ms；換頁或切到背景（pagehide、visibilitychange）時把等著的那次馬上寫掉
 *   - 畫面跟一開始（掛載時、或清除進度重設後）一樣時不寫，已經寫的 key 也刪掉：清除進度後不會馬上又把範例寫回去，
 *     只看看範例、沒動過的人也不會留下存檔
 *   - 同一頁開兩個分頁：另一個分頁存了新的進度，這裡馬上跟著換（storage 事件、切回這個分頁、上一頁回來時都看一次），寫之前也先看一次。
 *     以前舊分頁改一個字就把自己的舊內容整份寫回去，另一個分頁抽出的得獎人全部不見（2026-12-25）。
 *     記著最後一次讀到或寫進去的內容（known）和那時的資料（synced）：存檔跟 known 不一樣就是別人改過，畫面跟 synced 一樣就是這裡沒動過
 *   - 只碰 cs-lottery-tool- 開頭的 key：舊版工具留下的資料一律不讀、不刪、不提示（站長 2026-12-02）
 *
 * 用法（在元件 setup 裡呼叫）：
 *   const persist = usePersist('wheel', {
 *     locale: i18n.locale,                                    // 這頁的語系，決定 key
 *     version: 1,
 *     save: () => ({ items: items.value, log: log.value }),   // 要存的純 JSON
 *     load: (data) => { const ok = sanitize(data); if (ok) apply(ok); return !!ok },   // 讀回來的東西可能被改過，自己驗
 *     watch: () => [items.value, log.value],                  // 這些變了就排一次寫入（deep）；不給就看 save()
 *     onClear: () => resetToStart(),                          // 「清除進度」刪掉存檔之後，把畫面重設（回範例或清空）
 *   })
 *   <SaveBar :saves="saves" :blocked="persist.blocked.value" @clear="persist.clear()" />   // 見 components/SaveBar.vue
 *
 * lifecycle: 'manual' 時不掛 onMounted、onBeforeUnmount，由呼叫端自己 start()、stop()（use-session.ts 用：整個 app 一份）。
 */
import { computed, getCurrentInstance, onBeforeUnmount, onMounted, readonly, ref, watch, type Ref, type WatchStopHandle } from 'vue'
import { PERSIST_PREFIX, decodeSaved, encodeSaved, fingerprint, persistKeyFor, sameAsBaseline } from '../lib/persist.mjs'

export { PERSIST_PREFIX }
export const PERSIST_NAMES = ['draw', 'wheel', 'yesno', 'teams', 'seats', 'comments'] as const
export type PersistName = (typeof PERSIST_NAMES)[number]
export const SAVE_DELAY = 400

export const persistKey = (name: PersistName, locale: string): string => persistKeyFor(name, locale)

export interface PersistOptions<T> {
  /** 這頁的語系（useI18n().locale）：根語系的 key 沒有語系段，其他語系各自一個 key */
  locale: string
  /** 資料格式的版本；讀回來的 v 不同就當沒存過。預設 1 */
  version?: number
  /** 要存的東西（純 JSON：只有物件、陣列、字串、數字、布林、null） */
  save: () => T
  /** 把讀回來的 data 套回畫面；data 不能用時回 false（那個 key 會被刪掉） */
  load: (data: unknown) => boolean
  /** 這些值變了就排一次寫入（deep watch）。不給就 watch save() 的結果 */
  watch?: () => unknown
  /** 毫秒，預設 400 */
  delay?: number
  /** 寫入失敗（之前是成功的）時呼叫一次，直到下次寫成功 */
  onError?: () => void
  /** clear() 刪掉存檔之後呼叫：把畫面重設。重設造成的變動不會又寫回去（跟重設後的樣子一樣就不寫） */
  onClear?: () => void
  /**
   * 另一個分頁存了新的進度，跟這裡的合成一份：base 是兩邊上次一樣的時候，只有一邊改過的用改過的那一邊。不能用回 false。
   * 不給時：這裡沒動過就整份 load()，動過就留自己的（有對話框開著也先不換，框裡選的人可能已經不在了）
   */
  merge?: (theirs: unknown, base: unknown) => boolean
  /** 現在不能換（動畫播到一半、正在拖）；做完由呼叫端叫 catchUp() */
  busy?: () => boolean
  /** 這裡正在開獎：另一個分頁按「清除進度」時不跟著清 */
  inUse?: () => boolean
  /** 'component'（預設）：掛在呼叫的元件上；'manual'：呼叫端自己 start()、stop() */
  lifecycle?: 'component' | 'manual'
}

export interface Persist {
  /** 自動保存在運作：掛載了、而且瀏覽器沒擋。SSR 與掛載前一律 false */
  active: Readonly<Ref<boolean>>
  /** 最近一次讀寫被瀏覽器擋下來（顯示 tool.storage.blocked） */
  blocked: Readonly<Ref<boolean>>
  /** 掛載時讀到了存過的資料，而且 load() 收下了（首頁用來顯示「繼續開獎」）。clear() 之後變回 false */
  restored: Readonly<Ref<boolean>>
  /** 這台裝置現在有這頁的存檔（key 在）。「清除進度」鈕可以只在有存檔時出現 */
  saved: Readonly<Ref<boolean>>
  /** 「清除進度」：刪掉 key、呼叫 onClear 讓頁面重設；之後照常自動保存。刪得掉回 true */
  clear: () => boolean
  /** 馬上寫（還沒掛載時什麼都不做、回 false）。true 表示真的寫進去了（或畫面跟一開始一樣、不必寫） */
  saveNow: () => boolean
  /** 另一個分頁改過存檔就跟著換 */
  catchUp: (force?: boolean) => void
  /** 排一次 debounce 的寫入；watch 會自己呼叫，資料不在 watch 範圍時手動叫 */
  schedule: () => void
  /**
   * 把現在的樣子當作「一開始」：跟它一樣就不寫。掛載後才換範例的頁用（例如轉盤在手機換成另一組範例），
   * 換完呼叫一次，只看範例的人就不會留下存檔。讀回了存檔（restored）時不要呼叫
   */
  markPristine: () => void
  /** lifecycle 'manual' 用：讀回存過的資料、開始 watch。重複呼叫沒事 */
  start: () => void
  /** lifecycle 'manual' 用：停止 watch，等著的那次馬上寫掉 */
  stop: () => void
}

function storage(): Storage | null {
  try { return typeof window !== 'undefined' ? window.localStorage : null } catch { return null }
}

export function usePersist<T>(name: PersistName, opts: PersistOptions<T>): Persist {
  const key = persistKey(name, opts.locale)
  const version = opts.version ?? 1
  const delay = opts.delay ?? SAVE_DELAY
  const mounted = ref(false)
  const blocked = ref(false)
  const restored = ref(false)
  const saved = ref(false)
  const active = computed(() => mounted.value && !blocked.value)
  let timer: ReturnType<typeof setTimeout> | null = null
  let failed = false
  let started = false
  let stopWatch: WatchStopHandle | null = null
  /** 一開始（掛載時、或清除進度重設後）的樣子；跟它一樣就不寫 */
  let baseline: string | null = null
  /** 最後一次讀到或寫進去的字串（沒有存檔是 null），和那時畫面的樣子 */
  let known: string | null = null
  let synced: string | null = null

  const cancel = () => { if (timer) { clearTimeout(timer); timer = null } }

  function remove(): boolean {
    try {
      const s = storage()
      if (!s) { blocked.value = true; return false }
      s.removeItem(key)
      known = null
      saved.value = false
      return true
    } catch {
      blocked.value = true
      return false
    }
  }

  function write(): boolean {
    cancel()
    if (!started) return false
    try {
      const s = storage()
      if (!s) throw new Error('no storage')
      // 別的分頁改過就先接過來，再寫合好的
      if (s.getItem(key) !== known) { sync(true); cancel() }
      const data = opts.save()
      const now = fingerprint(data)
      // 這裡沒動過就不用再寫（兩個分頁也才不會輪流觸發）；known 還在、存檔不見了是這裡正在開獎，寫回去
      if (!blocked.value && now != null && now === synced && (known == null || s.getItem(key) != null)) return true
      if (sameAsBaseline(baseline, now)) { synced = now; return saved.value ? remove() : true }
      const text = encodeSaved(version, data)
      s.setItem(key, text)
      known = text
      synced = now
      saved.value = true
      blocked.value = false
      failed = false
      return true
    } catch {
      blocked.value = true
      if (!failed) { failed = true; opts.onError?.() }
      return false
    }
  }
  const saveNow = () => write()

  /** 另一個分頁改過存檔就接過來；force 是正要寫入，不能再等 */
  function sync(force = false) {
    if (!started || (!force && opts.busy?.())) return
    try {
      const s = storage()
      const raw = s?.getItem(key) ?? null
      // 讀不到 localStorage 不等於另一個分頁清掉了
      if (!s || raw === known) return
      const clean = synced != null && fingerprint(opts.save()) === synced
      if (raw == null) {
        // 另一個分頁按了「清除進度」：這裡也清掉，不然下一次改動又整份存回去
        if (opts.inUse?.() || baseline == null || synced == null || (!opts.merge && !clean)) return
        if (opts.merge) opts.merge(JSON.parse(baseline), JSON.parse(synced))
        else if (opts.onClear) opts.onClear()
        else opts.load(JSON.parse(baseline))
        saved.value = false
        restored.value = false
        synced = opts.merge ? baseline : fingerprint(opts.save())
      } else {
        const got = decodeSaved(raw, version)
        if (!got) return
        if (opts.merge && synced != null) { if (!opts.merge(got.data, JSON.parse(synced))) return }
        else if (!clean || (!force && document.querySelector('dialog[open]:not(.lt-stage)')) || !opts.load(got.data)) return
        saved.value = true
        synced = fingerprint(opts.merge ? got.data : opts.save())
      }
      known = raw
      // 換過來的這一份跟重新整理後還原的一樣看待
      if (raw != null && opts.merge) restored.value = true
      // 合出來的跟存檔不一樣（這裡也改過、或舊版的分頁寫進比較舊的）：再存一次
      if (fingerprint(opts.save()) !== synced) schedule()
    } catch { /* 讀不到就當沒這回事：寫入時會再看一次 */ }
  }
  const catchUp = (force = false) => sync(force === true)

  function schedule() {
    if (!started) return
    cancel()
    timer = setTimeout(() => { timer = null; write() }, delay)
  }

  /** 掛載後讀一次；內容不能用就刪掉 */
  function read() {
    let raw: string | null = null
    try {
      const s = storage()
      if (!s) { blocked.value = true; return }
      raw = s.getItem(key)
    } catch {
      blocked.value = true
      return
    }
    if (raw == null) return
    let ok = false
    try {
      const got = decodeSaved(raw, version)
      ok = !!got && opts.load(got.data)
    } catch {
      ok = false
    }
    if (ok) {
      known = raw
      saved.value = true
      restored.value = true
    } else {
      remove()
    }
  }

  const flush = () => { if (timer) write() }
  const onVisibility = () => { if (document.visibilityState === 'hidden') flush(); else catchUp() }
  /** key 是 null：整個 localStorage 被清掉 */
  const onStorage = (e: StorageEvent) => { if (e.key === key || e.key === null) catchUp() }
  const onFocus = () => catchUp()
  const onPageShow = (e: PageTransitionEvent) => { if (e.persisted) catchUp() }

  function start() {
    if (started || typeof window === 'undefined') return
    started = true
    mounted.value = true
    // 讀回存檔之前的樣子（SSR 畫的範例）就是「一開始」：沒動過不寫
    try { baseline = fingerprint(opts.save()) } catch { baseline = null }
    read()
    try { synced = fingerprint(opts.save()) } catch { synced = null }
    stopWatch = watch(opts.watch ?? opts.save, schedule, { deep: true })
    window.addEventListener('pagehide', flush)
    window.addEventListener('storage', onStorage)
    window.addEventListener('pageshow', onPageShow)
    window.addEventListener('focus', onFocus)
    document.addEventListener('visibilitychange', onVisibility)
  }

  function stop() {
    if (!started) return
    flush()
    stopWatch?.()
    stopWatch = null
    window.removeEventListener('pagehide', flush)
    window.removeEventListener('storage', onStorage)
    window.removeEventListener('pageshow', onPageShow)
    window.removeEventListener('focus', onFocus)
    document.removeEventListener('visibilitychange', onVisibility)
    started = false
    mounted.value = false
  }

  function markPristine() {
    cancel()
    try { baseline = synced = fingerprint(opts.save()) } catch { baseline = null }
  }

  function clear(): boolean {
    cancel()
    restored.value = false
    const ok = remove()
    try { opts.onClear?.() } catch (err) { console.error(err) }
    // 重設之後的樣子當作新的起點：重設觸發的 watch 不會又寫一份
    try { baseline = synced = fingerprint(opts.save()) } catch { baseline = null }
    return ok
  }

  if ((opts.lifecycle ?? 'component') === 'component' && getCurrentInstance()) {
    onMounted(start)
    onBeforeUnmount(stop)
  }

  return {
    active,
    blocked: readonly(blocked),
    restored: readonly(restored),
    saved: readonly(saved),
    clear,
    saveNow,
    catchUp,
    schedule,
    markPristine,
    start,
    stop,
  }
}
