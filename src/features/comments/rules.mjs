// 留言抽獎的規則（原型 views/comments.js 第 482 到 575 行移植）：一人一次或每則各算、必須包含關鍵字、排除帳號、至少標記幾位朋友，
// 把解析出來的留言分成符合資格與被刷掉的，再交給抽獎（use-session.ts 的 commentsPeople）。純函式，src/features/comments/rules.test.mjs。
//
// 被刷掉的原因與備註都是結構化的資料（reason、note），顯示的字由介面從訊息檔組（comments.result.*），這裡不放文案。
// 判斷順序：排除帳號優先，其次關鍵字，再來標記人數，最後才看是不是同一個人的第二則（一人一次時）。
// Facebook 的標記朋友是沒有 @ 的名字，認不出來，而且 Facebook 的粉專活動規定不能要求標記朋友，所以 Facebook 不檢查標記人數。
import { accountKey, chars, displayOf, isPlatform, norm, oneLine, validHandle } from './parse.mjs'

/** @typedef {import('./parse.mjs').Platform} Platform */
/** @typedef {import('./parse.mjs').CommentRecord} CommentRecord */
/** @typedef {import('../../lib/names.mjs').Person} Person */
/** @typedef {'dup' | 'kw' | 'ex' | 'tag'} Reason 重複（一人一次時同帳號第二則起）、沒有關鍵字、在排除名單、標記不夠 */

/**
 * @typedef {object} Rules
 * @property {Platform} [platform]
 * @property {boolean} [each] true：每則各算；false：一人一次
 * @property {string | string[]} [keywords] 逗號、頓號、分號、換行分開
 * @property {'any' | 'all'} [keywordMode] 好幾個關鍵字時：有一個就算、全部都要有
 * @property {string | string[]} [exclude] 排除的帳號（Instagram、Threads 也可以用空白分開；Facebook 的名字有空白，只用逗號類分開）
 * @property {number} [minTags] 至少標記幾位（Facebook 不檢查）
 */

/**
 * @typedef {{ type: 'quote', text: string } | { type: 'tags', got: number, need: number } | { type: 'nth', n: number } | null} RejectNote
 * 被刷掉的備註：沒有關鍵字時是留言的開頭（text 空字串表示沒有文字）、標記不夠時是標了幾位要幾位、重複時是同帳號第幾則
 */

/**
 * @typedef {object} Eligible 符合資格的一則
 * @property {string} account
 * @property {string} key accountKey()：同一個人的判斷
 * @property {string} display
 * @property {string} text
 * @property {string} time
 * @property {number} nth 這個帳號的第幾則（1 起算）
 * @property {number} index 在 records 裡的位置
 */

/**
 * @typedef {object} Rejected 被刷掉的一則
 * @property {string} account
 * @property {string} display
 * @property {Reason} reason
 * @property {RejectNote} note
 * @property {number} index
 */

/**
 * @typedef {object} RulesResult
 * @property {Platform} platform
 * @property {boolean} each
 * @property {number} total 貼到幾則
 * @property {Eligible[]} eligible
 * @property {Rejected[]} rejected
 * @property {Record<Reason, number>} counts
 * @property {number} people 符合資格的人數（不重複的帳號）
 */

/** 被刷掉的原因，照畫面上列的順序 @type {readonly Reason[]} */
export const REASONS = ['dup', 'kw', 'ex', 'tag']
/** 標記人數的上限 */
export const MAX_TAGS = 10
/** 沒有關鍵字時備註顯示留言開頭的幾個字 */
export const QUOTE_LENGTH = 40

/**
 * 切開名單：逗號、頓號、分號、換行（spaces 為 true 時空白也算）
 * @param {unknown} v 字串或陣列
 * @param {boolean} [spaces]
 * @returns {string[]}
 */
export function splitList(v, spaces = false) {
  if (Array.isArray(v)) return v.map((x) => String(x).trim()).filter(Boolean)
  const re = spaces ? /[,，、;；\n\r\s]+/ : /[,，、;；\n\r]+/
  return String(v == null ? '' : v).split(re).map((x) => x.trim()).filter(Boolean)
}

/**
 * 關鍵字：比對用的形式（全形轉半形、小寫），去掉重複
 * @param {unknown} v
 * @returns {string[]}
 */
export function keywordsOf(v) {
  /** @type {Record<string, true>} */
  const seen = {}
  return splitList(v).map((k) => norm(k).trim()).filter((k) => {
    if (!k || seen[k]) return false
    seen[k] = true
    return true
  })
}

/**
 * 留言裡標記了哪些帳號（不重複、不算自己、不算排除的帳號；結尾的句點不是帳號的一部分）
 * @param {unknown} text
 * @param {string} [selfKey] 留言者的 accountKey
 * @param {Record<string, boolean> | null} [excluded]
 * @returns {string[]}
 */
export function mentionsOf(text, selfKey = '', excluded = null) {
  const t = norm(text)
  const re = /(^|[^a-z0-9._@])@([a-z0-9._]{1,30})/g
  /** @type {Record<string, true>} */
  const seen = {}
  /** @type {string[]} */
  const out = []
  let m
  while ((m = re.exec(t))) {
    const h = m[2].replace(/\.+$/, '')
    if (!validHandle(h) || h === selfKey || (excluded && excluded[h]) || seen[h]) continue
    seen[h] = true
    out.push(h)
  }
  return out
}

/**
 * 留言的開頭（一行、最多 max 個字，超過接 …）；沒有文字是空字串
 * @param {unknown} text
 * @param {number} [max]
 */
export function excerpt(text, max = QUOTE_LENGTH) {
  const s = oneLine(text)
  const c = chars(s)
  return c.length > max ? `${c.slice(0, max).join('')}…` : s
}

/**
 * 套用規則
 * @param {readonly CommentRecord[] | readonly { account: string, text: string, display?: string, time?: string }[]} records
 * @param {Rules} [rules]
 * @returns {RulesResult}
 */
export function applyRules(records, rules = {}) {
  const platform = isPlatform(rules.platform) ? rules.platform : 'ig'
  const each = !!rules.each
  const kws = keywordsOf(rules.keywords)
  const all = rules.keywordMode === 'all'
  /** @type {Record<string, boolean>} */
  const ex = Object.create(null)
  for (const a of splitList(rules.exclude, platform !== 'fb')) {
    const k = accountKey(a)
    if (k) ex[k] = true
  }
  const minTags = platform === 'fb' ? 0 : Math.max(0, Math.min(MAX_TAGS, Math.floor(Number(rules.minTags) || 0)))
  /** @type {Record<string, number>} */
  const seen = Object.create(null)
  /** @type {Record<string, boolean>} */
  const counted = Object.create(null)
  /** @type {Eligible[]} */
  const eligible = []
  /** @type {Rejected[]} */
  const rejected = []
  /** @type {Record<Reason, number>} */
  const counts = { dup: 0, kw: 0, ex: 0, tag: 0 }
  let people = 0
  const list = records ?? []
  list.forEach((r, i) => {
    const key = accountKey(r.account)
    if (!key) return
    const nth = (seen[key] = (seen[key] || 0) + 1)
    const display = r.display || displayOf(r.account, platform)
    const t = norm(r.text)
    /** @type {Reason | null} */
    let reason = null
    /** @type {RejectNote} */
    let note = null
    if (ex[key]) {
      reason = 'ex'
    } else if (kws.length && !(all ? kws.every((k) => t.includes(k)) : kws.some((k) => t.includes(k)))) {
      reason = 'kw'
      note = { type: 'quote', text: excerpt(r.text) }
    } else if (minTags > 0) {
      const got = mentionsOf(r.text, key, ex).length
      if (got < minTags) { reason = 'tag'; note = { type: 'tags', got, need: minTags } }
    }
    if (!reason && !each && counted[key]) { reason = 'dup'; note = { type: 'nth', n: nth } }
    if (reason) {
      counts[reason]++
      rejected.push({ account: r.account, display, reason, note, index: i })
      return
    }
    if (!counted[key]) { counted[key] = true; people++ }
    eligible.push({ account: r.account, key, display, text: r.text, time: r.time || '', nth, index: i })
  })
  return { platform, each, total: list.length, eligible, rejected, counts, people }
}

/**
 * 「符合資格」那一行的數字：一人一次是人數，每則各算是則數（另外附人數）
 * @param {RulesResult} res
 * @returns {{ num: number, unit: 'people' | 'entries', people: number, entries: number, total: number }}
 */
export function summary(res) {
  return { num: res.each ? res.eligible.length : res.people, unit: res.each ? 'entries' : 'people', people: res.people, entries: res.eligible.length, total: res.total }
}

/**
 * 被刷掉的各原因有幾則（只列大於 0 的，照 REASONS 的順序）
 * @param {RulesResult} res
 * @returns {{ reason: Reason, count: number }[]}
 */
export const breakdown = (res) => REASONS.filter((k) => res.counts[k] > 0).map((reason) => ({ reason, count: res.counts[reason] }))

/**
 * 給抽獎的名單（use-session.ts 的 commentsPeople）：名字是畫面上的帳號，每則各算時同一個人有好幾筆（c-user_a、c-user_a#2），
 * key 讓抽獎引擎知道是同一個人（不重複得獎看人不看筆）。commentLabel 給了就把留言內容放進 extra（CSV 多一欄）
 * @param {RulesResult} res
 * @param {{ commentLabel?: string }} [opts]
 * @returns {Person[]}
 */
export function toPeople(res, opts = {}) {
  /** @type {Record<string, number>} */
  const n = Object.create(null)
  const label = opts.commentLabel
  return res.eligible.map((r) => {
    n[r.key] = (n[r.key] || 0) + 1
    const key = `c-${r.key}`
    return {
      id: n[r.key] > 1 ? `${key}#${n[r.key]}` : key,
      key,
      name: r.display,
      extra: label ? { [label]: oneLine(r.text) } : {},
    }
  })
}

/**
 * 名單的指紋：一樣就不用再交給 session（避免重算）
 * @param {readonly Person[]} people
 */
export const peopleSignature = (people) => people.map((p) => `${p.id}\u0001${p.name}\u0001${Object.values(p.extra ?? {}).join('\u0003')}`).join('\u0002')

/**
 * 抽獎名單有幾筆、幾人
 * @param {readonly Person[]} people
 * @returns {{ entries: number, people: number }}
 */
export function poolCount(people) {
  const keys = new Set(people.map((p) => p.key ?? accountKey(p.name)))
  return { entries: people.length, people: keys.size }
}

/**
 * 在排除帳號欄貼上一串換行分開的帳號（從試算表複製的一欄）：換行變成逗號，前後補好分隔。
 * 輸入框會吃掉換行，所以貼上時自己組。selection 是游標或選取的範圍
 * @param {string} value 欄位原本的字
 * @param {number} start
 * @param {number} end
 * @param {string} pasted
 * @returns {string | null} 新的值；貼的東西沒有換行回 null（照瀏覽器預設貼上）
 */
export function pasteIntoList(value, start, end, pasted) {
  if (!/[\r\n]/.test(pasted)) return null
  let add = pasted.split(/[\r\n]+/).map((x) => x.trim()).filter(Boolean).join(', ')
  const before = value.slice(0, start)
  const after = value.slice(end)
  if (before.trim() && !/[,，、]\s*$/.test(before)) add = `, ${add}`
  if (after.trim() && !/^\s*[,，、]/.test(after)) add = `${add}, `
  return before + add + after
}

// ── 符合資格的名單預覽（站長 2026-12-03「符合資格可以預覽有哪些人符合名單」） ─────────────
// 主辦人自己看的畫面，帳號不遮（公告才遮）。名單可能有幾萬筆：這裡只整理資料，畫面分批畫（CommentsEligibleDialog.vue）。

/**
 * @typedef {object} EligibleAccount 預覽名單的一列
 * @property {string} key accountKey()：同一個人
 * @property {string} display 畫面上的帳號（Instagram、Threads 是 `@帳號`，Facebook 是名字；空白後面接 @ 會被 TypeScript 當成新的 JSDoc 標籤，typedef 就到這裡為止）
 * @property {number} count 這個人符合資格的則數：每則各算時就是抽中機會的份數，一人一次時一律 1
 * @property {string} search 搜尋比對用的字（norm 過的帳號，加上 accountKey）
 */

/**
 * 符合資格的名單，一個帳號一列，照第一次出現的順序
 * @param {RulesResult} res
 * @returns {EligibleAccount[]}
 */
export function eligibleAccounts(res) {
  /** @type {Map<string, EligibleAccount>} */
  const byKey = new Map()
  for (const r of res.eligible) {
    const row = byKey.get(r.key)
    if (row) row.count++
    else byKey.set(r.key, { key: r.key, display: r.display, count: 1, search: `${norm(r.display)}\n${r.key}` })
  }
  return [...byKey.values()]
}

/**
 * 在預覽名單裡找帳號：不分大小寫、全形半形，開頭的 @ 可有可無，前後空白不算；空的回整份
 * @param {readonly EligibleAccount[]} list
 * @param {unknown} query
 * @returns {readonly EligibleAccount[]}
 */
export function filterAccounts(list, query) {
  const q = norm(query).trim().replace(/^[@＠]+/, '')
  if (!q) return list
  return list.filter((a) => a.search.includes(q))
}

// ── 保存的設定 ───────────────────────────────────────────────────────
// 只存規則設定（平台、計算方式、關鍵字、排除帳號、標記人數、被刷掉的名單展開與否、遮帳號），跟留言抽獎頁的抽獎設定放在同一份
// 自動保存與「儲存」裡（use-session.ts 的 attachExtra）。不存貼上的留言原文、被刷掉的名單、「貼文顯示 N 則」：
// 那些是別人的帳號與留言（use-comments.ts 的檔頭）。

/**
 * @typedef {object} CommentSettings
 * @property {Platform} platform
 * @property {boolean} each
 * @property {string} keywords
 * @property {boolean} [keywordsAuto] 關鍵字是範例預填的、使用者沒改過；沒有這個欄位的是 2026-12-24 以前的存檔
 * @property {boolean} [titleAuto] 活動名稱是範例帶進來的、使用者沒改過；以前的存檔沒有這個欄位
 * @property {'any' | 'all'} keywordMode
 * @property {string} exclude
 * @property {number} minTags
 * @property {boolean} open 被刷掉的名單展開
 * @property {boolean} masked 公告遮住部分帳號
 */

/** 讀回來的字串上限：超過就不收那個欄位 */
export const SETTINGS_LIMITS = { keywords: 500, exclude: 20_000 }

/**
 * 要存的設定（純 JSON）
 * @param {CommentSettings} s
 * @returns {CommentSettings}
 */
export const toSettings = (s) => ({
  platform: s.platform, each: !!s.each, keywords: String(s.keywords), keywordMode: s.keywordMode === 'all' ? 'all' : 'any',
  exclude: String(s.exclude), minTags: s.minTags, open: !!s.open, masked: !!s.masked,
  keywordsAuto: !!s.keywordsAuto, titleAuto: !!s.titleAuto,
})

/**
 * 讀回來的設定（可能被改過）：每個欄位各自驗，不合的不收；整個不是物件回 null
 * @param {unknown} data
 * @returns {Partial<CommentSettings> | null}
 */
export function fromSettings(data) {
  if (!data || typeof data !== 'object' || Array.isArray(data)) return null
  const d = /** @type {Record<string, unknown>} */ (data)
  /** @type {Partial<CommentSettings>} */
  const out = {}
  if (isPlatform(d.platform)) out.platform = d.platform
  if (typeof d.each === 'boolean') out.each = d.each
  if (typeof d.keywords === 'string' && d.keywords.length <= SETTINGS_LIMITS.keywords) out.keywords = d.keywords
  if (d.keywordMode === 'any' || d.keywordMode === 'all') out.keywordMode = d.keywordMode
  if (typeof d.exclude === 'string' && d.exclude.length <= SETTINGS_LIMITS.exclude) out.exclude = d.exclude
  if (typeof d.minTags === 'number' && Number.isFinite(d.minTags)) out.minTags = Math.max(0, Math.min(MAX_TAGS, Math.floor(d.minTags)))
  if (typeof d.open === 'boolean') out.open = d.open
  if (typeof d.masked === 'boolean') out.masked = d.masked
  if (typeof d.keywordsAuto === 'boolean') out.keywordsAuto = d.keywordsAuto
  if (typeof d.titleAuto === 'boolean') out.titleAuto = d.titleAuto
  return out
}
