// 「儲存」：使用者按儲存時另外存一份、自己命名，可以存多份（站長 2026-12-03「用戶按儲存則可以儲存多個並獨立命名」）。
// 跟自動保存（lib/persist.mjs、composables/use-persist.ts）分開：自動保存只有一份、一直蓋掉；這裡每份各自留著，直到使用者刪掉。
// 純函式，src/lib/saves.test.mjs；讀寫 localStorage 在 composables/use-saves.ts，畫面在 components/SaveBar.vue。
//
// key：cs-lottery-tool-<頁>-saves（頁是 draw、wheel、teams、seats、comments），根語系以外多一段語系：cs-lottery-tool-en-draw-saves
// （各語系分開，跟自動保存一樣，lib/persist.mjs 的 persistKeyFor）。內容 { v: 1, items: SaveEntry[] }，新的在前面。
// 每份的 data 是那頁自動保存用的同一種資料（各頁 usePersist 的 save()），v 是那頁的資料版本；載入時由那頁的 load() 再驗。

import { persistKeyFor } from './persist.mjs'
import { getLocale } from '../shared/shell/i18n/locales.mjs'

/** 存檔清單本身的格式版本 */
export const SAVES_VERSION = 1
/** 每頁最多幾份 */
export const MAX_SAVES = 20
/** 名稱最多幾個字（照字元算，emoji 算一個） */
export const MAX_SAVE_NAME = 40
/** 有「儲存」的頁：首頁 draw、轉盤 wheel、分組 teams、座位 seats、留言抽獎 comments（2026-12-03 有自己的頁之後才有） */
export const SAVE_NAMES = /** @type {const} */ (['draw', 'wheel', 'teams', 'seats', 'comments'])

/**
 * @typedef {{ id: string, name: string, savedAt: string, v: number, data: unknown }} SaveEntry
 * @typedef {{ id: string, name: string, savedAt: string }} SaveMeta 列表用（不帶 data）
 */

/**
 * @param {string} name 頁：SAVE_NAMES 其中一個
 * @param {string} locale 語系代碼（根語系的 key 沒有語系段）
 */
export const savesKey = (name, locale) => `${persistKeyFor(name, locale)}-saves`

/**
 * 名稱：去掉控制字元、連續空白收成一個、頭尾空白拿掉、最多 MAX_SAVE_NAME 個字。整理完是空的回 ''（呼叫端用預設名稱）
 * @param {unknown} name
 * @returns {string}
 */
export function cleanSaveName(name) {
  const s = String(name ?? '')
    .replace(/[\u0000-\u001f\u007f-\u009f]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
  return Array.from(s).slice(0, MAX_SAVE_NAME).join('').trim()
}

const isValidDate = (s) => typeof s === 'string' && !Number.isNaN(Date.parse(s))

/**
 * localStorage 讀回來的字串 → 存檔清單。可能被改過：格式不對的整份丟掉，不合的那一份丟掉，id 重複只留第一份，最多 MAX_SAVES 份
 * @param {string | null | undefined} raw
 * @returns {SaveEntry[]}
 */
export function parseSaves(raw) {
  if (typeof raw !== 'string' || !raw) return []
  let store
  try { store = JSON.parse(raw) } catch { return [] }
  if (!store || typeof store !== 'object' || store.v !== SAVES_VERSION || !Array.isArray(store.items)) return []
  /** @type {SaveEntry[]} */
  const out = []
  const ids = new Set()
  for (const it of store.items) {
    if (out.length >= MAX_SAVES) break
    if (!it || typeof it !== 'object' || Array.isArray(it)) continue
    const id = typeof it.id === 'string' ? it.id : ''
    const name = cleanSaveName(typeof it.name === 'string' ? it.name : '')
    if (!id || id.length > 64 || ids.has(id) || !name || !isValidDate(it.savedAt) || !Number.isInteger(it.v) || !('data' in it)) continue
    ids.add(id)
    out.push({ id, name, savedAt: it.savedAt, v: it.v, data: it.data })
  }
  return out
}

/**
 * 存檔清單 → 寫進 localStorage 的字串
 * @param {SaveEntry[]} items
 */
export const stringifySaves = (items) => JSON.stringify({ v: SAVES_VERSION, items })

/**
 * 加一份（放最前面）。滿了回 error 'full'、名稱是空的回 'name'，清單不變
 * @param {SaveEntry[]} items
 * @param {SaveEntry} entry
 * @param {number} [max]
 * @returns {{ items: SaveEntry[], error: null | 'full' | 'name' }}
 */
export function addSave(items, entry, max = MAX_SAVES) {
  if (items.length >= max) return { items, error: 'full' }
  const name = cleanSaveName(entry.name)
  if (!name) return { items, error: 'name' }
  return { items: [{ ...entry, name }, ...items.filter((x) => x.id !== entry.id)], error: null }
}

/**
 * 改名。找不到那份、或新名稱是空的回 null
 * @param {SaveEntry[]} items
 * @param {string} id
 * @param {unknown} name
 * @returns {SaveEntry[] | null}
 */
export function renameSave(items, id, name) {
  const clean = cleanSaveName(name)
  if (!clean || !items.some((x) => x.id === id)) return null
  return items.map((x) => (x.id === id ? { ...x, name: clean } : x))
}

/**
 * 刪掉一份（找不到就原樣回）
 * @param {SaveEntry[]} items
 * @param {string} id
 */
export const removeSave = (items, id) => items.filter((x) => x.id !== id)

/**
 * @param {SaveEntry[]} items
 * @param {string} id
 * @returns {SaveEntry | null}
 */
export const findSave = (items, id) => items.find((x) => x.id === id) ?? null

/**
 * 列表用：不帶 data
 * @param {SaveEntry[]} items
 * @returns {SaveMeta[]}
 */
export const saveList = (items) => items.map(({ id, name, savedAt }) => ({ id, name, savedAt }))

/**
 * 新的一份的 id：時間加亂數（只用來分辨同一頁的各份，不需要密碼學等級）
 * @param {number} [now]
 * @param {() => number} [random]
 */
export function makeSaveId(now = Date.now(), random = Math.random) {
  const tail = Math.floor(random() * 36 ** 4).toString(36).padStart(4, '0')
  return `s${Math.max(0, Math.floor(now)).toString(36)}${tail}`
}

/** 其他語系用 Intl 的寫法（Dec 3, 2:05 PM） */
const DEFAULT_OPTIONS = { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }
const pad2 = (/** @type {number} */ n) => String(n).padStart(2, '0')

/**
 * 存檔的時間（也是預設名稱）：月、日、時、分；不是今年的加上年份。只在瀏覽器、使用者操作之後呼叫（時區與 ICU 跟 SSR 可能不同）
 * 繁中照設計稿用 24 小時制（12/3 14:05、2025/1/2 09:00），自己組字：ICU 78（Node 22.23 起）的 zh-Hant-TW
 * 在日期與時間之間放的不是一般空白，交給 Intl 結果會跟著執行環境變（2026-12-03 Workers Builds 的測試因此失敗）
 * @param {Date | string | number} d
 * @param {string} code 語系代碼
 * @param {Date} [now]
 */
export function formatSaveTime(d, code, now = new Date()) {
  const date = d instanceof Date ? d : new Date(d)
  if (Number.isNaN(date.getTime())) return ''
  const sameYear = date.getFullYear() === now.getFullYear()
  if (code === 'zh-tw') {
    const day = `${date.getMonth() + 1}/${date.getDate()}`
    return `${sameYear ? '' : `${date.getFullYear()}/`}${day} ${pad2(date.getHours())}:${pad2(date.getMinutes())}`
  }
  const opts = sameYear ? DEFAULT_OPTIONS : { year: 'numeric', ...DEFAULT_OPTIONS }
  return new Intl.DateTimeFormat(getLocale(code).intl, /** @type {Intl.DateTimeFormatOptions} */ (opts)).format(date)
}
