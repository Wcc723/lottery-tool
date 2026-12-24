// 自動保存（composables/use-persist.ts）的純邏輯：存進 localStorage 的格式、讀回來時的檢查、「跟沒動過一樣」的比對。
// 純函式，src/lib/persist.test.mjs。瀏覽器的部分（讀寫 localStorage、debounce、pagehide）在 use-persist.ts。
//
// 格式：{ v, savedAt, data }。v 是各頁自己的資料版本，不合就當沒存過；data 由各頁的 load() 再驗一次（可能被改過）。

/** key 一律這個開頭；舊版工具留下的資料一律不讀、不刪、不提示（站長 2026-12-02） */
export const PERSIST_PREFIX = 'cs-lottery-tool-'

/**
 * 各語系的進度分開存（站長 2026-12-06「英文版的案例，應該用英文的」：共用一個 key 時，在繁中頁抽過、存下來的
 * 範例名單與獎項，英文頁打開會整份讀回來）。根語系（tool.config.mjs 的 rootLocale，測試核對兩邊一樣）的 key
 * 沒有語系段，跟 2026-12-03 上線時一樣，既有的存檔照舊讀得到；其他語系多一段語系代碼：cs-lottery-tool-en-draw。
 */
export const ROOT_KEY_LOCALE = 'zh-tw'

/**
 * key 裡的語系段：根語系是空字串，其他語系是「<代碼>-」
 * @param {string} locale
 */
export const localeSegment = (locale) => (locale === ROOT_KEY_LOCALE ? '' : `${locale}-`)

/**
 * 自動保存的 key：根語系 cs-lottery-tool-<頁>，其他語系 cs-lottery-tool-<語系>-<頁>
 * @param {string} name 頁：draw、wheel、yesno、numpick、teams、seats、comments
 * @param {string} locale
 */
export const persistKeyFor = (name, locale) => `${PERSIST_PREFIX}${localeSegment(locale)}${name}`

/**
 * 存進 localStorage 的字串
 * @param {number} version
 * @param {unknown} data 純 JSON
 * @param {Date} [now]
 * @returns {string}
 */
export function encodeSaved(version, data, now = new Date()) {
  return JSON.stringify({ v: version, savedAt: now.toISOString(), data })
}

/**
 * 讀回來的字串 → { data, savedAt }；不是這個格式、或版本不合回 null（呼叫端刪掉那個 key）
 * @param {string | null | undefined} raw
 * @param {number} version
 * @returns {{ data: unknown, savedAt: string | null } | null}
 */
export function decodeSaved(raw, version) {
  if (typeof raw !== 'string' || !raw) return null
  let saved
  try { saved = JSON.parse(raw) } catch { return null }
  if (!saved || typeof saved !== 'object' || Array.isArray(saved)) return null
  if (saved.v !== version || !('data' in saved)) return null
  return { data: saved.data, savedAt: typeof saved.savedAt === 'string' ? saved.savedAt : null }
}

/**
 * 比對用的指紋：同樣的資料得到同樣的字串。掛載時（還沒讀回存檔）與「清除進度」重設後各記一次，
 * 之後要寫入的資料跟它一樣就不寫（畫面跟一開始一樣，不必留存檔），所以重設畫面不會馬上又把範例寫回去
 * @param {unknown} data
 * @returns {string | null} 不能轉 JSON 時 null（當作跟誰都不一樣）
 */
export function fingerprint(data) {
  try {
    const s = JSON.stringify(data)
    return typeof s === 'string' ? s : null
  } catch {
    return null
  }
}

/**
 * 要寫入的資料是不是跟記下來的指紋一樣（一樣就不寫，存檔也刪掉）
 * @param {string | null} baseline
 * @param {string | null} current fingerprint(data)
 */
export const sameAsBaseline = (baseline, current) => baseline != null && current != null && baseline === current
