/**
 * 「儲存」：使用者自己命名、可以存多份（站長 2026-12-03「用戶按儲存則可以儲存多個並獨立命名」）。畫面在 components/SaveBar.vue，
 * 純邏輯（格式、檢查、名稱）在 lib/saves.mjs。跟自動保存（use-persist.ts）分開：自動保存只有一份、一直蓋掉；這裡每份留著直到刪掉。
 *
 *   - key：cs-lottery-tool-<name>-saves（draw、wheel、teams、seats、comments；根語系以外多一段語系，cs-lottery-tool-en-draw-saves），每頁最多 MAX_SAVES（20）份，新的在前面
 *   - 每份的 data 用那頁自動保存的同一個 save()、load()（各頁 usePersist 的那兩個），version 也一樣：讀回來由 load() 驗
 *   - 不掛 lifecycle：只在使用者操作時讀寫（打開對話框時 refresh()），SSR 與 hydration 不碰 localStorage
 *   - 每次改動都先重讀一次再寫（別的分頁可能也改過），寫不進去回 'failed'（多半是空間滿了），拿不到 localStorage 回 'blocked'
 *
 * 用法（在元件 setup 裡呼叫，跟 usePersist 用同一組 save、load）：
 *   const saves = useSaves('wheel', { version: 1, save, load })
 *   <SaveBar :saves="saves" :blocked="persist.blocked.value" @clear="persist.clear()" />
 */
import { computed, readonly, shallowRef, type ComputedRef, type Ref } from 'vue'
import {
  MAX_SAVES, SAVE_NAMES, addSave, findSave, makeSaveId, parseSaves, removeSave, renameSave, saveList, savesKey, stringifySaves,
  type SaveEntry, type SaveMeta,
} from '../lib/saves.mjs'

export { MAX_SAVES, SAVE_NAMES }
export type { SaveMeta }
export type SaveName = (typeof SAVE_NAMES)[number]
/**
 * 'ok'；'full' 滿了；'name' 名稱是空的；'missing' 那份不見了（別的分頁刪了）；'invalid' 那份讀不出來（格式或版本不合，load() 不收）；
 * 'failed' 寫不進去（多半是空間滿了）；'blocked' 瀏覽器不讓網頁存資料
 */
export type SaveResult = 'ok' | 'full' | 'name' | 'missing' | 'invalid' | 'failed' | 'blocked'

export interface SavesOptions<T> {
  /** 這頁的語系（useI18n().locale）：跟自動保存一樣，根語系以外的語系各自一個 key */
  locale: string
  /** 那頁資料的版本（跟 usePersist 的 version 一樣）；存的時候記下來，載入時不合就是 'invalid'。預設 1 */
  version?: number
  /** 要存的東西（純 JSON），跟 usePersist 的 save 一樣 */
  save: () => T
  /** 把存的 data 套回畫面；不能用時回 false。跟 usePersist 的 load 一樣（會取代目前的畫面） */
  load: (data: unknown) => boolean
}

export interface Saves {
  readonly name: SaveName
  /** 每頁最多幾份 */
  readonly max: number
  /** 這頁存的各份（新的在前面），refresh() 之後才有。SSR 與還沒打開過是 [] */
  items: Readonly<Ref<readonly SaveMeta[]>>
  /** 最近一次讀寫被瀏覽器擋下來 */
  blocked: Readonly<Ref<boolean>>
  /** 已經存滿 */
  full: ComputedRef<boolean>
  /** 重讀清單（打開對話框時呼叫）。只在瀏覽器 */
  refresh: () => void
  /** 把現在的畫面存成新的一份。name 先用 lib/saves.mjs 的 cleanSaveName 整理過，空的回 'name' */
  add: (name: string) => SaveResult
  /** 載入那一份（取代目前的畫面）。'ok' 之後畫面已換掉，自動保存會跟著寫 */
  load: (id: string) => SaveResult
  rename: (id: string, name: string) => SaveResult
  remove: (id: string) => SaveResult
}

function storage(): Storage | null {
  try { return typeof window !== 'undefined' ? window.localStorage : null } catch { return null }
}

export function useSaves<T>(name: SaveName, opts: SavesOptions<T>): Saves {
  const key = savesKey(name, opts.locale)
  const version = opts.version ?? 1
  const items = shallowRef<readonly SaveMeta[]>([])
  const blocked = shallowRef(false)

  /** 讀整份清單；拿不到 localStorage 回 null */
  function readAll(): SaveEntry[] | null {
    try {
      const s = storage()
      if (!s) { blocked.value = true; return null }
      const list = parseSaves(s.getItem(key))
      blocked.value = false
      items.value = saveList(list)
      return list
    } catch {
      blocked.value = true
      return null
    }
  }

  function writeAll(list: SaveEntry[]): SaveResult {
    try {
      const s = storage()
      if (!s) { blocked.value = true; return 'blocked' }
      if (list.length) s.setItem(key, stringifySaves(list))
      else s.removeItem(key)
      blocked.value = false
      items.value = saveList(list)
      return 'ok'
    } catch (err) {
      // 額度滿了是 QuotaExceededError；Safari 無痕或停用網站資料是 SecurityError
      if (err instanceof DOMException && err.name === 'SecurityError') { blocked.value = true; return 'blocked' }
      return 'failed'
    }
  }

  function add(label: string): SaveResult {
    const list = readAll()
    if (!list) return 'blocked'
    let data: unknown
    try { data = JSON.parse(JSON.stringify(opts.save())) } catch { return 'failed' }
    const r = addSave(list, { id: makeSaveId(), name: label, savedAt: new Date().toISOString(), v: version, data })
    if (r.error) return r.error
    return writeAll(r.items)
  }

  function load(id: string): SaveResult {
    const list = readAll()
    if (!list) return 'blocked'
    const entry = findSave(list, id)
    if (!entry) return 'missing'
    if (entry.v !== version) return 'invalid'
    try {
      return opts.load(entry.data) ? 'ok' : 'invalid'
    } catch {
      return 'invalid'
    }
  }

  function rename(id: string, label: string): SaveResult {
    const list = readAll()
    if (!list) return 'blocked'
    if (!findSave(list, id)) return 'missing'
    const next = renameSave(list, id, label)
    return next ? writeAll(next) : 'name'
  }

  function remove(id: string): SaveResult {
    const list = readAll()
    if (!list) return 'blocked'
    if (!findSave(list, id)) return 'missing'
    return writeAll(removeSave(list, id))
  }

  return {
    name,
    max: MAX_SAVES,
    items: readonly(items) as Readonly<Ref<readonly SaveMeta[]>>,
    blocked: readonly(blocked),
    full: computed(() => items.value.length >= MAX_SAVES),
    refresh: () => { readAll() },
    add,
    load,
    rename,
    remove,
  }
}
