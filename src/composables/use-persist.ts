/**
 * 自動保存進度（build-plan 第 6 節；站長 2026-12-03「『這台裝置保存進度』預設直接存」）：掛載後一律把狀態寫進 localStorage，
 * 不用勾選；使用者按「清除進度」（components/SaveBar.vue）才刪掉。使用者自己命名、存多份的「儲存」是另一個機制（use-saves.ts）。
 *
 *   - key 一律是 cs-lottery-tool-<name>：首頁 draw、轉盤 wheel、是非轉盤 yesno、抽號碼 numpick、分組 teams、座位 seats、留言抽獎頁 comments（PERSIST_NAMES）。
 *     根語系（zh-tw）以外的語系多一段語系代碼，例如 cs-lottery-tool-en-draw：各語系的進度分開存，英文頁不會讀到繁中頁存的範例
 *     （站長 2026-12-06，lib/persist.mjs 的 persistKeyFor）。opts.locale 一定要給
 *     comments 在 2026-12-03 之前只存留言規則（那時留言抽獎在首頁），之後存整頁（抽獎設定與事件加規則），舊資料讀到就當沒存過、刪掉
 *   - 存的內容是 { v, savedAt, data }（lib/persist.mjs）；v 跟傳進來的 version 不合、或 load() 回 false，就當沒存過，並刪掉那個 key
 *   - 只在 onMounted 之後讀寫，全部包 try/catch：無痕視窗、停用網站資料、額度滿了時照常能用，blocked 變 true，
 *     介面顯示 tool.storage.blocked（「瀏覽器不讓網頁存資料…」）
 *   - 寫入 debounce 400 ms；換頁或切到背景（pagehide、visibilitychange）時把等著的那次馬上寫掉
 *   - 畫面跟一開始（掛載時、或清除進度重設後）一樣時不寫，已經寫的 key 也刪掉：清除進度後不會馬上又把範例寫回去，
 *     只看看範例、沒動過的人也不會留下存檔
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
export const PERSIST_NAMES = ['draw', 'wheel', 'yesno', 'numpick', 'teams', 'seats', 'comments'] as const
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

  const cancel = () => { if (timer) { clearTimeout(timer); timer = null } }

  function remove(): boolean {
    try {
      const s = storage()
      if (!s) { blocked.value = true; return false }
      s.removeItem(key)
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
      const data = opts.save()
      if (sameAsBaseline(baseline, fingerprint(data))) return saved.value ? remove() : true
      const s = storage()
      if (!s) throw new Error('no storage')
      s.setItem(key, encodeSaved(version, data))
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
      saved.value = true
      restored.value = true
    } else {
      remove()
    }
  }

  const flush = () => { if (timer) write() }
  const onVisibility = () => { if (document.visibilityState === 'hidden') flush() }

  function start() {
    if (started || typeof window === 'undefined') return
    started = true
    mounted.value = true
    // 讀回存檔之前的樣子（SSR 畫的範例）就是「一開始」：沒動過不寫
    try { baseline = fingerprint(opts.save()) } catch { baseline = null }
    read()
    stopWatch = watch(opts.watch ?? opts.save, schedule, { deep: true })
    window.addEventListener('pagehide', flush)
    document.addEventListener('visibilitychange', onVisibility)
  }

  function stop() {
    if (!started) return
    flush()
    stopWatch?.()
    stopWatch = null
    window.removeEventListener('pagehide', flush)
    document.removeEventListener('visibilitychange', onVisibility)
    started = false
    mounted.value = false
  }

  function markPristine() {
    cancel()
    try { baseline = fingerprint(opts.save()) } catch { baseline = null }
  }

  function clear(): boolean {
    cancel()
    restored.value = false
    const ok = remove()
    try { opts.onClear?.() } catch (err) { console.error(err) }
    // 重設之後的樣子當作新的起點：重設觸發的 watch 不會又寫一份
    try { baseline = fingerprint(opts.save()) } catch { baseline = null }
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
    schedule,
    markPristine,
    start,
    stop,
  }
}
