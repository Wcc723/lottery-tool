// 留言抽獎的解析（原型 views/comments.js 第 10 到 480 行移植）：把 Instagram、Threads、Facebook 電腦版「整頁選取、複製」貼上的文字，
// 整理成一則一則的留言 { account, display, text, time }。只讀使用者貼上的文字：不登入、不連帳號、不抓網頁。
// 純函式，src/features/comments/parse.test.mjs（真實格式的貼上樣本在 fixtures/pastes.mjs，只給測試用）。
//
// 這裡的中文與英文字（回覆、讚、已驗證、查看翻譯、Reply、Verified…）是平台介面上的字，用來辨認哪一行是帳號、時間、按鈕，
// 是解析規則，不是文案：不進訊息檔、不給 Neon 改。平台改了介面用字，就在這裡補。
//
// 三個平台貼上來長得不一樣：
//   Instagram：帳號 / [已驗證] / 留言（可以好幾行）/ 「3 週 讚 2 個 回覆」（一行或拆成好幾行）/ [查看翻譯]；
//              也有時間在前面的版型（帳號 / 3週 或「帳號 • 2週」/ 留言 / 讚 N 個 / 回覆）。貼文的說明文字在第一則有「回覆」的留言前面
//   Threads：  帳號 / [已驗證] [作者] / 時間（4天、3d、11/28/24）/ 內容 / 計數（讚、回覆、轉發，只有數字）；原文在「回覆」或「查看動態」標題前面
//   Facebook： 「最相關／所有留言／最新」之後，每則是 [頭號粉絲] / 顯示名稱（可以有空白）/ [作者] / 內容 / [心情數] / 「4天 讚 回覆 分享」
//              （一行或好幾行、任何順序，也有「讚 · 回覆 · 3 天」）。標記朋友是沒有 @ 的名字，所以標記規則不適用

/** @typedef {'ig' | 'threads' | 'fb'} Platform */

/**
 * @typedef {object} Line 整理過的一行
 * @property {string} raw 去掉零寬字元、統一空白後的原文
 * @property {string} n 比對用：NFKC（全形轉半形）加小寫
 */

/**
 * @typedef {object} CommentRecord 一則留言
 * @property {string} account Instagram、Threads 是小寫的帳號（沒有 `@`，寫成裸的 @ 會被 TS 當成新的 JSDoc 標籤）；Facebook 是顯示名稱
 * @property {string} display 畫面上顯示的：＠帳號，或 Facebook 的名稱
 * @property {string} text 留言內容（保留換行）
 * @property {string} time 時間（比對用的形式，例如「3週」「2d」），可能是空字串
 */

/**
 * @typedef {object} Analysis analyze() 的結果
 * @property {Platform} platform
 * @property {CommentRecord[]} records 去掉重複貼到的之後
 * @property {number} merged 重複貼到、合併掉的則數
 * @property {number} skippedPost 略過的貼文原文（不算留言）
 * @property {number} lines 非空白的行數
 */

/** @typedef {{ account: string, text: string, time: string, reply: boolean }} RawRecord */
/** @typedef {{ records: RawRecord[], posts: RawRecord[] }} Parsed 留言，和略過的貼文原文 */
/** @typedef {{ ok: boolean, time?: string | null, reply?: boolean, count?: number, likeOnly?: boolean }} MetaScan */
/** @typedef {{ re: RegExp, kind: string }} Token */

/** @type {readonly Platform[]} */
export const PLATFORMS = ['ig', 'threads', 'fb']

/** @param {unknown} p @returns {p is Platform} */
export const isPlatform = (p) => PLATFORMS.includes(/** @type {Platform} */ (p))

const ZW_RE = /[\u200B-\u200F\u202A-\u202E\u2060-\u2064\u2066-\u2069\uFEFF\u00AD]/g
const SPACE_RE = /[\u00A0\u1680\u2000-\u200A\u202F\u205F\u3000\t\f\v]/g

/** 去掉零寬字元、各種空白換成一般空白、連續空白合併 @param {unknown} s */
export const cleanLine = (s) => String(s).replace(ZW_RE, '').replace(SPACE_RE, ' ').replace(/ {2,}/g, ' ').trim()

/** 比對用的形式：NFKC（全形轉半形）加小寫 @param {unknown} s */
export function norm(s) {
  let t = String(s == null ? '' : s)
  try { t = t.normalize('NFKC') } catch { /* 舊瀏覽器 */ }
  return t.toLowerCase()
}

/** 換行換成空白 @param {unknown} s */
export const oneLine = (s) => String(s == null ? '' : s).replace(/\s*\n\s*/g, ' ').trim()

/** 一個一個字（emoji、罕用字不會被切成兩半） @param {unknown} s */
export const chars = (s) => Array.from(String(s))

/** @param {readonly string[]} words @returns {Record<string, true>} */
function setOf(words) {
  /** @type {Record<string, true>} */
  const o = Object.create(null)
  for (const w of words) o[norm(w)] = true
  return o
}
/** @param {readonly RegExp[]} list @param {string} s */
const matchAny = (list, s) => list.some((re) => re.test(s))

/**
 * 切成行：統一換行、去掉空白行
 * @param {unknown} text
 * @returns {Line[]}
 */
export function prepLines(text) {
  /** @type {Line[]} */
  const out = []
  for (const r of String(text == null ? '' : text).replace(/\r\n?/g, '\n').split('\n')) {
    const raw = cleanLine(r)
    if (raw) out.push({ raw, n: norm(raw) })
  }
  return out
}

// ── 帳號（Instagram、Threads） ──────────────────────────────────────

const HANDLE_ONLY = /^@?([a-z0-9._]{1,30})$/
/** 合法的帳號：至少一個英文字母、不以點開頭或結尾、沒有連續的點 @param {string | null | undefined} h */
export const validHandle = (h) => !!h && /[a-z]/.test(h) && h.charAt(0) !== '.' && h.charAt(h.length - 1) !== '.' && !h.includes('..')
const SUFFIX_LATIN = /(?:\s*[·•・]\s*|\s+)(verified|author|creator|follow|following)$/
const SUFFIX_CJK = /\s*(?:[·•・]\s*)?(已驗證|作者|創作者|追蹤|正在追蹤)$/
const FOLLOW_WORDS = setOf(['追蹤', '正在追蹤', 'follow', 'following'])
const AUTHOR_WORDS = setOf(['作者', '創作者', 'author', 'creator'])

/**
 * 「user_a」「＠user_a」「my.shop 已驗證」「my.shop • 追蹤」→ { handle, follow, author }；不是帳號回 null
 * @param {string} n 比對用的形式（norm 過）
 * @returns {{ handle: string, follow: boolean, author: boolean } | null}
 */
export function handleInfo(n) {
  let s = n
  let follow = false
  let author = false
  for (let k = 0; k < 3; k++) {
    const m = SUFFIX_LATIN.exec(s) || SUFFIX_CJK.exec(s)
    if (!m || m.index === 0) break
    if (FOLLOW_WORDS[m[1]]) follow = true
    if (AUTHOR_WORDS[m[1]]) author = true
    s = s.slice(0, m.index)
  }
  s = s.replace(/\s*[·•・]$/, '')
  const h = HANDLE_ONLY.exec(s)
  if (!h || !validHandle(h[1])) return null
  return { handle: h[1], follow, author }
}

// ── 時間與按鈕 ───────────────────────────────────────────────────────

const T_REL_ZH = '\\d+\\s*(?:秒鐘|秒|分鐘|分|小時|天|日|週|周|星期|個月|月|年)前?'
const T_REL_EN = '\\d+\\s*(?:seconds?|secs?|s|minutes?|mins?|months?|mo|m|hours?|hrs?|h|days?|d|weeks?|wks?|w|years?|yrs?|y)(?:\\s+ago)?'
const T_NOW = '剛剛|剛才|昨天|前天|just now|yesterday|now'
const T_DATE = [
  '\\d{4}\\s*年\\s*\\d{1,2}\\s*月\\s*\\d{1,2}\\s*日',
  '\\d{1,2}\\s*月\\s*\\d{1,2}\\s*日',
  '\\d{4}[-/.]\\d{1,2}[-/.]\\d{1,2}',
  '\\d{1,2}/\\d{1,2}/\\d{2,4}',
  '(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\\.?\\s*\\d{1,2}(?:\\s*,?\\s*\\d{4})?',
  '\\d{1,2}\\s+(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\\.?(?:\\s+\\d{4})?',
].join('|')
const T_CLOCK = '(?:at\\s*)?(?:上午|下午|中午|晚上|凌晨)?\\s*\\d{1,2}:\\d{2}(?:\\s*[ap]\\.?m\\.?)?'

/** @param {readonly (readonly [string, string])[]} list @returns {Token[]} */
const mkTokens = (list) => list.map(([src, kind]) => ({ re: new RegExp(`^(?:${src})`, 'i'), kind }))

const IG_TOKENS = mkTokens([
  ['讚\\s*[\\d,.]+\\s*萬?\\s*個', 'like'], ['[\\d,.]+\\s*萬?\\s*個讚', 'like'], ['[\\d,.]+\\s*[km]?\\s*likes?', 'like'],
  [T_REL_ZH, 'time'], [T_NOW, 'time'], [T_REL_EN, 'time'],
  ['回覆', 'reply'], ['reply', 'reply'],
  ['查看翻譯', 'other'], ['see translation', 'other'], ['已編輯', 'other'], ['edited', 'other'],
  ['已置頂', 'other'], ['置頂', 'other'], ['pinned', 'other'],
  ['作者說讚', 'other'], ['創作者說讚', 'other'], ['liked by (?:the )?(?:author|creator)', 'other'],
])
const FB_TOKENS = mkTokens([
  [T_DATE, 'time'], [T_REL_ZH, 'time'], [T_NOW, 'time'], [T_REL_EN, 'time'], [T_CLOCK, 'time'],
  ['讚', 'likeWord'], ['like', 'likeWord'], ['回覆', 'reply'], ['reply', 'reply'], ['分享', 'share'], ['share', 'share'],
  ['已編輯', 'other'], ['edited', 'other'], ['查看翻譯', 'other'], ['see translation', 'other'], ['查看原文', 'other'], ['see original', 'other'],
])
const TH_TOKENS = mkTokens([
  [T_DATE, 'time'], [T_REL_ZH, 'time'], [T_NOW, 'time'], [T_REL_EN, 'time'], ['已編輯', 'other'], ['edited', 'other'],
])
const SEP_RE = /^[\s·•・|,，、:：]+/

/**
 * 這一行是不是整行都是時間、讚、回覆這類字
 * @param {string} n 比對用的形式
 * @param {readonly Token[]} tokens
 * @returns {MetaScan}
 */
function scanTokens(n, tokens) {
  let s = n
  /** @type {MetaScan} */
  const f = { ok: false, time: null, reply: false, count: 0, likeOnly: true }
  for (let guard = 0; guard < 40; guard++) {
    const sep = SEP_RE.exec(s)
    if (sep) s = s.slice(sep[0].length)
    if (!s) break
    let hit = false
    for (const tk of tokens) {
      const m = tk.re.exec(s)
      if (!m || !m[0].length) continue
      if (tk.kind === 'time' && !f.time) f.time = m[0]
      if (tk.kind === 'reply') f.reply = true
      if (tk.kind !== 'likeWord') f.likeOnly = false
      f.count = (f.count ?? 0) + 1
      s = s.slice(m[0].length)
      hit = true
      break
    }
    if (!hit) return { ok: false }
  }
  f.ok = (f.count ?? 0) > 0 && !s
  return f
}

/**
 * 給測試與除錯用：一行文字在某個平台算不算「時間、讚、回覆」那一行
 * @param {string} line
 * @param {Platform} platform
 */
export const metaScan = (line, platform) => scanTokens(norm(line), platform === 'fb' ? FB_TOKENS : platform === 'threads' ? TH_TOKENS : IG_TOKENS)

/** 比對用的時間：去掉空白與「前」「ago」 @param {string | null | undefined} t */
const normTime = (t) => (t ? norm(t).replace(/\s+/g, '').replace(/前$/, '').replace(/ago$/, '') : '')

// ── 一定不是留言的介面字 ───────────────────────────────────────────────

const NOISE_COMMON = setOf([
  '·', '•', '・', '…', '...', '⋯', '|',
  '已驗證', 'verified', 'meta 已驗證', 'meta verified',
  '載入更多留言', '查看更多留言', '隱藏回覆', '查看回覆', '查看更多回覆', '顯示更多回覆',
  'load more comments', 'view more comments', 'view previous comments', 'hide replies', 'view replies', 'see more replies', 'show more replies',
  '新增留言……', '新增留言...', '新增留言…', '新增留言', '留言……', '撰寫留言……', '撰寫留言...', '撰寫公開留言……',
  'add a comment…', 'add a comment...', 'add a comment', 'write a comment…', 'write a comment...', 'write a public comment…',
  '發佈', '發布', 'post', '傳送', 'send',
  '首頁', '搜尋', '探索', 'reels', '連續短片', '訊息', '通知', '建立', '個人檔案', '更多', '動態', '串文',
  'home', 'search', 'explore', 'messages', 'notifications', 'create', 'profile', 'more',
  'instagram', 'threads', 'facebook', 'messenger', 'marketplace', 'meta', 'also from meta', '來自 meta 的更多應用程式',
  '關於', '部落格', '工作機會', '使用說明', 'api', '隱私', '隱私政策', '使用條款', '條款', '地點', '語言', 'cookie', 'cookie 政策', '回報問題',
  'about', 'blog', 'jobs', 'help', 'privacy', 'privacy policy', 'terms', 'locations', 'language', 'cookies', 'report a problem',
  '繁體中文', '中文(台灣)', 'english', 'english (us)',
  '登入', '註冊', '忘記密碼？', '登入或註冊 threads', '以 instagram 帳號繼續', '使用 instagram 帳號繼續',
  'log in', 'sign up', 'forgot password?', 'log in or sign up for threads', 'continue with instagram',
  '原創音訊', 'original audio', '為你推薦', 'suggested for you', '查看全部', 'see all', '切換', 'switch',
])
const NOISE_RE = [
  /^[-\u2014\u2013_\s]*(?:查看|顯示)(?:全部|另外|其他|另)?\s*[\d,]+\s*則(?:回覆|留言)/,
  /^[-\u2014\u2013_\s]*(?:查看|顯示)?回覆\s*[(（]\s*[\d,]+\s*[)）]$/,
  /^[-\u2014\u2013_\s]*(?:隱藏|收合)(?:所有|全部)?回覆$/,
  /^[-\u2014\u2013_\s]*(?:view|see|show) (?:all |more |previous )?(?:[\d,]+ )?(?:more |previous )?(?:repl(?:y|ies)|comments?)(?: \([\d,]+\))?$/,
  /^[-\u2014\u2013_\s]*hide (?:all )?replies$/,
  /^.{1,60}(?:已回覆|回覆了)\s*[·•]?\s*[\d,]+\s*則回覆$/,
  /^.{1,60} replied\s*[·•]?\s*[\d,]+\s*repl(?:y|ies)$/,
  /和其他\s*[\d,]+\s*人$/,
  /^.{1,60}(?:和|及)其他人(?:都)?說讚$/,
  /^liked by .+/,
  /^[\d,.]+\s*萬?\s*(?:則留言|次分享|個讚|則回覆|次觀看|次播放|人說讚|個心情)$/,
  /^[\d,.]+\s*[km]?\s*(?:comments?|shares?|likes?|replies|views?|plays?|reactions?)$/,
  /^(?:所有心情|all reactions)\s*[:：]?/,
  /^©/,
  /^(?:撰寫|發表)(?:公開)?留言/,
  /^write a (?:public )?comment/,
  /^以.{1,60}的身分(?:留言|回覆)/,
  /^(?:comment|reply|answer) as .+/,
  /^(?:© )?\d{4} (?:instagram|meta|threads)/,
]
const IG_NOISE = setOf(['追蹤', '正在追蹤', 'follow', 'following', '分享', 'share', '儲存', 'save', '讚', 'like'])
const IG_NOISE_RE = [
  /^\d{4}\s*年\s*\d{1,2}\s*月\s*\d{1,2}\s*日$/, /^\d{1,2}\s*月\s*\d{1,2}\s*日$/,
  /^(?:january|february|march|april|may|june|july|august|september|october|november|december) \d{1,2}(?:, \d{4})?$/,
]
const TH_NOISE = setOf(['翻譯', 'translate', '查看翻譯', 'see translation', '已編輯', 'edited', '已轉發', 'reposted', '釘選', 'pinned', '追蹤', 'follow', '讚', 'like', '轉發', 'repost', '分享', 'share'])
const TH_HEADER = setOf(['回覆', 'replies', '查看動態', 'view activity', '活動', 'activity', '熱門', 'top', '最新', 'recent', '相關串文', 'related threads'])
const TH_NAV = setOf(['首頁', '搜尋', '通知', '建立', '個人檔案', 'home', 'search', 'notifications', 'create', 'profile'])
const TH_BADGE = setOf(['作者', 'author', '創作者', 'creator'])
const FB_NOISE = setOf([
  '留言', 'comment', 'comments', '查看更多', 'see more', '影片', 'video', '群組', 'groups', '遊戲', 'gaming', '選單', 'menu',
  '你的捷徑', 'your shortcuts', '搜尋 facebook', 'search facebook', '查看翻譯', 'see translation', '隱藏', 'hide', '所有心情：', 'all reactions:',
])
const FB_SORT = setOf(['最相關', '所有留言', '最新', '最熱門留言', 'most relevant', 'all comments', 'newest', 'top comments'])
/** 貼文和留言中間那一段才有的字 */
const FB_POST_RES = [/^(?:讚\s*)?留言(?:\s*分享)?$|^(?:like\s*)?comment(?:\s*share)?$/, /^(?:所有心情|all reactions)/, /則留言$|^[\d,.]+ ?[km]? comments?$/, /次分享$|^[\d,.]+ ?[km]? shares?$|^(?:分享|share)$/]
/** 這一段是貼文下面那一排：至少有兩種（一則留言裡可能剛好有一行「留言」或「12 則留言」） @param {Line[]} part */
const isFbPost = (part) => FB_POST_RES.filter((re) => part.some((x) => re.test(x.n))).length >= 2
const FB_SORT_DESC = [/^優先顯示/, /^顯示所有留言/, /^show (?:friends'|all|comments)/]
const FB_BADGE = setOf([
  '頭號粉絲', 'top fan', '作者', 'author', '管理員', 'admin', '版主', 'moderator', '新成員', 'new member',
  '快速竄起的粉絲', 'rising fan', '已驗證', 'verified', '追蹤', 'follow', '社群專家', 'group expert', '專家', 'expert',
  '創作者', 'creator', '有價值的回應者', 'valued commenter', '熱門貢獻者', 'top contributor', '版主助理',
])
const COUNT_RE = /^[\d,.]+\s*(?:萬|k|m)?$/i

/** @param {RawRecord} rec @param {MetaScan | null} m */
function applyMeta(rec, m) {
  if (!m) return
  if (m.time && !rec.time) rec.time = normTime(m.time)
  if (m.reply) rec.reply = true
}

// ── Instagram ────────────────────────────────────────────────────────

const INLINE_RE = /^@?([a-z0-9._]{1,30})(?:\s*(?:已驗證|verified))?\s+(\S.*)$/
const HANDLE_TIME_RE = /^@?([a-z0-9._]{1,30})(?:\s*(?:已驗證|verified))?(?:\s*[·•]\s*|\s+)(\S.*)$/

/** @typedef {{ t: string, h?: string, m?: MetaScan }} IgClass */
/** @typedef {{ line: Line, c: IgClass }} IgItem */

/** @param {IgItem[]} seg @returns {RawRecord | null} */
function igRecord(seg) {
  const idx = seg.findIndex((x) => x.c.t === 'handle')
  let account
  let textLines
  if (idx >= 0) {
    account = /** @type {string} */ (seg[idx].c.h)
    textLines = seg.slice(idx + 1).map((x) => x.line.raw)
  } else {
    // 舊的版型把帳號和留言放在同一行
    const m = INLINE_RE.exec(seg[0].line.n)
    if (!m || !validHandle(m[1])) return null
    account = m[1]
    const rest = seg[0].line.raw.replace(/^[@＠]?[A-Za-z0-9._]{1,30}(?:\s*(?:已驗證|Verified|verified))?\s+/, '')
    textLines = [rest, ...seg.slice(1).map((x) => x.line.raw)]
  }
  return { account, text: textLines.join('\n').trim(), time: '', reply: false }
}

/** @param {Line[]} lines @returns {Parsed} */
function parseIg(lines) {
  const n = lines.length
  /** @type {IgClass[]} */
  const cls = new Array(n)
  for (let i = 0; i < n; i++) {
    const l = lines[i]
    if (NOISE_COMMON[l.n] || IG_NOISE[l.n] || matchAny(NOISE_RE, l.n) || matchAny(IG_NOISE_RE, l.n)) { cls[i] = { t: 'noise' }; continue }
    const m = scanTokens(l.n, IG_TOKENS)
    if (m.ok) { cls[i] = { t: (m.time || m.reply) ? 'meta' : 'metaLite', m }; continue }
    const h = handleInfo(l.n)
    if (h) { cls[i] = { t: h.follow ? 'header' : 'handle', h: h.handle }; continue }
    const ht = HANDLE_TIME_RE.exec(l.n)
    if (ht && validHandle(ht[1])) {
      const mt = scanTokens(ht[2], IG_TOKENS)
      if (mt.ok && mt.time && !mt.reply) { cls[i] = { t: 'handleTime', h: ht[1], m: mt }; continue }
    }
    cls[i] = { t: 'text' }
  }
  // 貼文的作者：帳號後面接「追蹤」「Follow」。分幾次貼時每一份都會再出現一次
  /** @type {{ i: number, h: string }[]} */
  const hosts = []
  for (let i = 0; i < n; i++) {
    if (cls[i].t !== 'handle') continue
    let j = i + 1
    while (j < n && (lines[j].n === '·' || lines[j].n === '•' || lines[j].n === '已驗證' || lines[j].n === 'verified')) j++
    if (j < n && FOLLOW_WORDS[lines[j].n]) { hosts.push({ i, h: /** @type {string} */ (cls[i].h) }); cls[i] = { t: 'header' } }
  }
  // 兩種版型：留言在前（帳號 / 留言 / 3 週 讚 2 個 回覆），時間在前（帳號 / 3 週，或「帳號 • 3 週」/ 留言 / 讚 2 個 / 回覆）。
  // tf 是時間在前那種的時間
  /** @type {RawRecord[]} */
  let recs = []
  /** @type {Map<RawRecord, number>} 每一則從第幾行開始 */
  const from = new Map()
  /** @type {Set<RawRecord>} 同一則裡帳號出現兩次：自己的貼文（沒有「追蹤」）、共創貼文。「@自己」是標記，不算 */
  const named = new Set()
  /** @type {IgItem[]} */
  let seg = []
  /** @type {RawRecord | null} */
  let open = null
  /** @type {{ time: string | null | undefined } | null} */
  let tf = null
  /** @param {number} k */
  const nextIsContent = (k) => {
    for (k = k + 1; k < n; k++) {
      const t = cls[k].t
      if (t === 'noise' || t === 'header') continue
      return t === 'text' || t === 'handle'
    }
    return false
  }
  /** @param {MetaScan | null} meta */
  const close = (meta) => {
    const rec = seg.length ? igRecord(seg) : null
    if (rec) {
      from.set(rec, lines.indexOf((seg.find((x) => x.c.t === 'handle') ?? seg[0]).line))
      if (seg.filter((x) => x.c.t === 'handle' && x.c.h === rec.account && !/^[@＠]/.test(x.line.raw.trim())).length > 1) named.add(rec)
    }
    seg = []
    if (rec) {
      if (tf && tf.time) rec.time = normTime(tf.time)
      applyMeta(rec, meta)
      recs.push(rec)
      open = rec
    } else {
      open = null
    }
    tf = null
  }
  /** @param {IgItem} handleItem @param {string | null | undefined} time */
  const startTimeFirst = (handleItem, time) => {
    if (tf && seg.length) close(null)
    seg = [handleItem]
    tf = { time }
    open = null
  }
  for (let i = 0; i < n; i++) {
    const c = cls[i]
    if (c.t === 'noise' || c.t === 'header') continue
    if (c.t === 'handleTime') { startTimeFirst({ line: lines[i], c: { t: 'handle', h: c.h } }, c.m?.time); continue }
    if (c.t === 'meta' && !c.m?.reply && seg.length && seg[seg.length - 1].c.t === 'handle' && nextIsContent(i)) {
      startTimeFirst(/** @type {IgItem} */ (seg.pop()), c.m?.time)
      continue
    }
    if (c.t === 'meta' || c.t === 'metaLite') {
      if (seg.length && c.t === 'meta') close(c.m ?? null)
      else if (!seg.length && open) applyMeta(open, c.m ?? null)
      continue
    }
    seg.push({ line: lines[i], c })
  }
  if (tf && seg.length > 1) close(null)
  // 貼文的說明文字：第一則有「回覆」的之前、自己沒有「回覆」的那幾段
  const first = recs.findIndex((r) => r.reply)
  /** @type {RawRecord[]} */
  const posts = []
  /** @type {RawRecord[]} */
  const same = []
  // 每個「追蹤」後面第一則、同一個帳號的才是貼文；再後面的是主辦自己的回覆
  const at0 = recs.map((r) => from.get(r) ?? 0)
  const owned = new Set(hosts.map((x) => { const k = at0.findIndex((a) => a > x.i); return k >= 0 && at0[k] - x.i <= 8 && recs[k].account === x.h ? recs[k] : null }))
  recs = recs.filter((r, k) => {
    const at = at0[k]
    const mine = !r.reply && (owned.has(r) || (first >= 0 && named.has(r)))
    if (!mine && !(k < first && !r.reply)) return true
    posts.push(r)
    // 在貼文前面的，可能是第一次複製時少選到最後的「回覆」：這裡略過，後面再出現時要算
    if (mine || !hosts.length || at >= hosts[0].i) same.push(r)
    return false
  })
  return { records: recs, posts, same: same.filter((r) => r.text) }
}

// ── Threads ──────────────────────────────────────────────────────────

const INLINE_TIME_RE = /^@?([a-z0-9._]{1,30})(?:\s*(?:已驗證|verified|作者|author))?(?:\s*[·•]\s*|\s+)(\S.*)$/

/** a 比 b 早：「3 天」比「2 小時」早、「12月20日」比「12月21日」早。看不懂的回 false @param {string} a @param {string} b */
function older(a, b) {
  const [x, y] = [ageOf(a), ageOf(b)]
  if (x !== DATE || y !== DATE) return x !== null && y !== null && x > y
  const [p, q] = [dayOf(a), dayOf(b)]
  // 沒寫年份的跨年：「12月30日」比「1月2日」早
  const noYear = p < 400 || q < 400
  return p < q ? !noYear || q - p < 200 : noYear && p - q >= 200
}
const DATE = 6e8
/** @type {[RegExp, number][]} 一單位是幾分鐘 */
const UNITS = [[/^(秒|s)/i, 0], [/^(個月|月(?!\d)|mo)/i, 43200], [/^(分|m)/i, 1], [/^(小時|時|h)/i, 60], [/^(天|日|d)/i, 1440], [/^(週|周|星期|禮拜|w)/i, 10080], [/^(年(?!\d)|y)/i, 525600]]
/** 「3 天」是幾分鐘以前；日期（12月20日、11/28/24）比「幾天前」早；看不懂的回 null @param {string} time */
function ageOf(time) {
  const m = /^(\d+)(.*)$/.exec(time)
  if (!m) return null
  if (/^\d{1,4}[-/.年月]\d/.test(time)) return DATE
  const unit = UNITS.find(([re]) => re.test(m[2]))
  return unit ? Number(m[1]) * unit[1] : null
}
/** 日期排先後用的數字；沒有年份當第 0 年 @param {string} time */
function dayOf(time) {
  const n = (time.match(/\d+/g) ?? []).map(Number)
  const [y, mo, d] = n[0] > 31 ? n : n.length > 2 ? [n[2] % 100 + 2000, n[0], n[1]] : [0, n[0], n[1]]
  return y * 400 + (mo - 1) * 31 + (d ?? 1)
}

/** @param {Line[]} lines @returns {Parsed} */
function parseThreads(lines) {
  const n = lines.length
  /** @type {{ t: string, h?: string, time?: string, author?: boolean }[]} */
  const cls = new Array(n)
  for (let i = 0; i < n; i++) {
    const l = lines[i]
    if (TH_HEADER[l.n]) cls[i] = { t: 'header' }
    else if (NOISE_COMMON[l.n] || TH_NOISE[l.n] || matchAny(NOISE_RE, l.n)) cls[i] = { t: 'noise' }
    else if (TH_BADGE[l.n]) cls[i] = { t: 'badge' }
    else if (COUNT_RE.test(l.n)) cls[i] = { t: 'count' }
    else {
      const m = scanTokens(l.n, TH_TOKENS)
      if (m.ok && m.time) cls[i] = { t: 'time', time: m.time }
      else {
        const h = handleInfo(l.n)
        cls[i] = h ? { t: 'handle', h: h.handle, author: h.author } : { t: 'text' }
      }
    }
  }
  /** @type {{ i: number, t: number, account: string, time: string }[]} */
  const anchors = []
  for (let i = 0; i < n; i++) {
    if (cls[i].t === 'handle') {
      let j = i + 1
      while (j < n && (cls[j].t === 'badge' || cls[j].t === 'noise')) j++
      if (j < n && cls[j].t === 'time') {
        anchors.push({ i, t: j, account: /** @type {string} */ (cls[i].h), time: /** @type {string} */ (cls[j].time) })
        i = j
      }
    } else if (cls[i].t === 'text') {
      const mm = INLINE_TIME_RE.exec(lines[i].n)
      if (mm && validHandle(mm[1])) {
        const ms = scanTokens(mm[2], TH_TOKENS)
        if (ms.ok && ms.time) anchors.push({ i, t: i, account: mm[1], time: ms.time })
      }
    }
  }
  let header = -1
  if (anchors.length) {
    for (let i = anchors[0].i + 1; i < n; i++) if (cls[i].t === 'header') { header = i; break }
  }
  // 「回覆／查看動態」前面最後一則是貼文，再前面是上一層的貼文，都不算留言。
  // 但是第一次只複製到回覆、第二次才整頁複製時，前面那些是真的回覆：以前整批都當成貼文略過，人就不見了（2026-12-25）
  let op = -1
  for (let k = 0; k < anchors.length; k++) if (anchors[k].i < header) op = k
  /** @param {number} a @param {number} b 中間有整排的導覽列 */
  const nav = (a, b) => lines.slice(a, b).some((l, i, all) => TH_NAV[l.n] && TH_NAV[all[i + 1]?.n])
  const page = op >= 0 && lines.slice(0, anchors[0].i).some((l) => TH_NAV[l.n])
  /** @param {number} k */
  const textOf = (k) => lines.slice(anchors[k].t + 1, k + 1 < anchors.length ? anchors[k + 1].i : n).filter((_, j) => cls[anchors[k].t + 1 + j].t === 'text').map((l) => l.n).join('\n')
  /** 貼文後面又出現一次一模一樣的 @param {number} k */
  const twice = (k) => anchors.some((a, j) => j > op && a.account === anchors[k].account && textOf(j) === textOf(k))
  // 上一層的貼文一定比貼文舊，回覆一定比貼文新。分不出來的（都寫「2 天」）看有沒有別的證據：中間有導覽列、前面的人後面又出現而貼文沒有、有兩個以上的人
  const early = anchors.slice(0, Math.max(op, 0)).map((_, k) => k)
  const newer = (/** @type {number} */ k) => older(anchors[op].time, anchors[k].time)
  const maybe = early.filter((k) => anchors[k].account !== anchors[op].account && !older(anchors[k].time, anchors[op].time))
  const again = maybe.length > 0 && (nav(anchors[0].i, anchors[op].i) || maybe.some(newer) || (maybe.some(twice) && !twice(op)) || (!page && maybe.length > 1))
  /** 「作者」標記只出現在主辦的回覆上，不會是貼文 @param {number} k */
  const isAuthor = (k) => { const a = anchors[k]; return a.i === a.t ? /\s(作者|創作者|author|creator)(\s|$)/.test(lines[a.i].n) : !!cls[a.i].author || cls.slice(a.i + 1, a.t).some((c, j) => c.t === 'badge' && AUTHOR_WORDS[lines[a.i + 1 + j].n]) }
  /** 第幾則是貼文，不是留言 @param {number} k */
  const isPost = (k) => k === op || (k < op && !newer(k) && !isAuthor(k) && !(again && maybe.includes(k)))
  /** @type {RawRecord[]} */
  const recs = []
  /** @type {RawRecord[]} */
  const posts = []
  /** @type {RawRecord[]} */
  const same = []
  /** @type {Set<RawRecord>} 後面又有「回覆／查看動態」的：第二份的貼文 */
  const copies = new Set()
  for (let k = 0; k < anchors.length; k++) {
    const a = anchors[k]
    const end = k + 1 < anchors.length ? anchors[k + 1].i : n
    /** @type {{ raw: string, t: string, likes: boolean }[]} */
    const body = []
    let button = false
    for (let j = a.t + 1; j < end; j++) {
      const c = cls[j]
      if (/^(讚|like)$/i.test(lines[j].n)) button = true
      if (c.t === 'noise' || c.t === 'header' || c.t === 'badge') continue
      body.push({ raw: lines[j].raw, t: c.t, likes: button })
    }
    // 最後的數字行是按讚數；整則只寫一個數字（留言猜數字）就留著。「讚」後面的一定是按讚數：只貼圖的留言，不能把 12 個讚當成留言寫 12
    while (body.length && body[body.length - 1].t === 'count' && (body.length > 1 || body[0].likes)) body.pop()
    const rec = { account: a.account, text: body.map((b) => b.raw).join('\n').trim(), time: normTime(a.time), reply: isAuthor(k) }
    if (isPost(k)) { posts.push(rec); if (rec.text || k === op) same.push(rec); continue }
    recs.push(rec)
    if (cls.slice(a.t, end).some((c) => c.t === 'header')) copies.add(rec)
  }
  return { records: recs, posts, same, copies }
}

// ── Facebook ─────────────────────────────────────────────────────────

const FB_NAME_SUFFIX = /\s*[·•]\s*(?:追蹤|follow|作者|author|頭號粉絲|top fan)$/i

/** @typedef {{ raw: string, t: string, like?: boolean }} FbItem */

/** @param {FbItem[]} seg @returns {RawRecord | null} */
function fbRecord(seg) {
  let k = 0
  while (k < seg.length && seg[k].t !== 'text') k++
  if (k >= seg.length) return null
  const name = seg[k].raw.replace(FB_NAME_SUFFIX, '').trim()
  if (!name) return null
  const rest = seg.slice(k + 1).filter((x, idx) => !(x.t === 'badge' && idx === 0))
  /** @type {FbItem[]} */
  const stripped = []
  while (rest.length && (rest[rest.length - 1].t === 'count' || rest[rest.length - 1].t === 'metaLite')) stripped.unshift(/** @type {FbItem} */ (rest.pop()))
  // 整則只有「讚」這個字的留言
  if (!rest.length && stripped.length && stripped[0].t === 'metaLite' && stripped[0].like) rest.push(stripped[0])
  // 整則只寫一個數字的留言（留言猜數字）：第一個數字是內容，後面的才是按讚數
  else if (!rest.length && stripped.length && stripped[0].t === 'count') rest.push(stripped[0])
  return { account: name, text: rest.map((x) => x.raw).join('\n').trim(), time: '', reply: false }
}

/** @param {Line[]} lines @returns {Parsed} */
function parseFb(lines) {
  const n = lines.length
  let start = 0
  for (let i = 0; i < n; i++) if (FB_SORT[lines[i].n]) { start = i + 1; break }
  // 「最相關」前面已經有按鈕寫著「回覆」的留言：第一次只複製到留言，後面才接著整頁複製。以前前面那批人整批不見（2026-12-25）
  if (lines.slice(0, start).some((l) => scanTokens(l.n, FB_TOKENS).reply)) start = 0
  while (start < n && (FB_SORT[lines[start].n] || matchAny(FB_SORT_DESC, lines[start].n))) start++
  /** @type {RawRecord[]} */
  const recs = []
  /** @type {FbItem[]} */
  let seg = []
  /** @type {RawRecord | null} */
  let open = null
  const hasText = () => seg.some((x) => x.t === 'text')
  let closed = start // 上一則留言結束在哪一行
  for (let i = start; i < n; i++) {
    const l = lines[i]
    // 分幾次接著貼：又看到「最相關」，而且跟上一則留言中間有貼文的「所有心情」「12 則留言」「留言」按鈕，這一段是第二份的貼文，不是留言。
    // 以前貼文內文變成可以中獎的人，還把第二份的第一個人蓋掉（2026-12-25）
    if (FB_SORT[l.n] && isFbPost(lines.slice(closed, i))) {
      seg = []
      // 粉專名稱和貼文的時間：沒有「回覆」、沒有字。社團貼文多一行發文的人：貼文一定比每一則留言早，才不會丟掉少選到「回覆」的人
      while (recs.length && !recs[recs.length - 1].reply && !recs[recs.length - 1].time) recs.pop()
      const post = recs[recs.length - 1]
      if (post && !post.reply && (!post.text || recs.every((r) => r === post || older(post.time, r.time)))) recs.pop()
      open = null
      closed = i + 1
      continue
    }
    if (NOISE_COMMON[l.n] || FB_NOISE[l.n] || matchAny(NOISE_RE, l.n) || FB_SORT[l.n] || matchAny(FB_SORT_DESC, l.n)) continue
    if (FB_BADGE[l.n]) { seg.push({ raw: l.raw, t: 'badge' }); continue }
    const m = scanTokens(l.n, FB_TOKENS)
    if (m.ok && (m.time || m.reply)) {
      if (hasText()) {
        const rec = fbRecord(seg)
        seg = []
        if (rec) { applyMeta(rec, m); recs.push(rec); open = rec; if (rec.text || m.reply) closed = i + 1 } else open = null
      } else if (open) {
        applyMeta(open, m)
        if (m.reply) closed = i + 1
        seg = []
      }
      continue
    }
    if (m.ok) {
      // 只有「讚」「分享」：可能是按鈕那一列的一部分，也可能是一則只寫「讚」的留言
      if (!hasText() && open) { seg = []; continue }
      seg.push({ raw: l.raw, t: 'metaLite', like: m.likeOnly })
      continue
    }
    seg.push({ raw: l.raw, t: COUNT_RE.test(l.n) ? 'count' : 'text' })
  }
  return { records: recs, posts: [], same: [] }
}

// ── 共用 ─────────────────────────────────────────────────────────────

/** 比對同一個帳號用的 key：NFKC、小寫、去掉開頭的 @、空白合併 @param {unknown} a */
export const accountKey = (a) => norm(a).replace(/^[@\s]+/, '').replace(/\s+/g, ' ').trim()

/** 畫面上顯示的帳號：Instagram、Threads 是 ＠帳號，Facebook 是名稱 @param {string} account @param {Platform} platform */
export const displayOf = (account, platform) => (platform === 'fb' ? String(account) : `@${String(account).replace(/^@/, '')}`)

/**
 * 分幾次貼會貼到重複的：同一個帳號、同樣的內容、同樣的時間只留第一則
 * @param {RawRecord[]} recs
 */
function dedupe(recs) {
  /** @type {Record<string, true>} */
  const seen = Object.create(null)
  /** @type {RawRecord[]} */
  const out = []
  let merged = 0
  for (const r of recs) {
    const k = `${accountKey(r.account)}\u0001${norm(r.text).replace(/\s+/g, ' ').trim()}\u0001${r.time || ''}`
    if (seen[k]) { merged++; continue }
    seen[k] = true
    out.push(r)
  }
  return { records: out, merged }
}

/** 比對貼文用：去掉空白和「… 更多」 @param {string} s */
const postText = (s) => norm(s).replace(/(?:…|\.{3})\s*(?:更多|more)?$/, '').replace(/\s+/g, '')
/**
 * 分幾次接著貼，每一份都是整頁複製：第二份的貼文長得跟一則留言一樣。
 * 跟略過的貼文同一個帳號、同樣的字才不算留言（可能一份有按「更多」、一份沒有，所以開頭一樣也算），不靠位置猜
 * @param {Line[]} lines @param {Platform} platform @returns {Parsed}
 */
function rawParse(lines, platform) {
  const raw = platform === 'fb' ? parseFb(lines) : platform === 'threads' ? parseThreads(lines) : parseIg(lines)
  const copies = 'copies' in raw ? /** @type {Set<RawRecord>} */ (raw.copies) : null
  const posts = raw.same.map((p) => ({ who: accountKey(p.account), text: postText(p.text), time: p.time }))
  if (!posts.length) return raw
  return { posts: raw.posts, records: raw.records.filter((r) => {
    const t = postText(r.text)
    // 有「回覆」、比貼文新的是主辦自己的留言，就算跟貼文同樣的字也算
    return r.reply || !posts.some((p) => p.who === accountKey(r.account) && !older(p.time, r.time) && (t === p.text || (!(copies && !copies.has(r)) && Math.min(t.length, p.text.length) >= 12 && (t.startsWith(p.text) || p.text.startsWith(t)))))
  }) }
}

/**
 * 解析貼上的文字
 * @param {unknown} text
 * @param {unknown} platform 不認得的當 Instagram
 * @returns {Analysis}
 */
export function analyze(text, platform) {
  const p = isPlatform(platform) ? platform : 'ig'
  const lines = prepLines(text)
  const raw = rawParse(lines, p)
  const d = dedupe(raw.records.filter((r) => accountKey(r.account)))
  return {
    platform: p,
    records: d.records.map((r) => {
      const account = p === 'fb' ? r.account : String(r.account).toLowerCase()
      return { account, display: displayOf(account, p), text: r.text, time: r.time || '' }
    }),
    merged: d.merged,
    skippedPost: new Set(raw.posts.map((p) => accountKey(p.account) + postText(p.text))).size, // 分幾次貼是同一篇貼文，不重複數
    lines: lines.length,
  }
}

/** 只要留言 @param {unknown} text @param {unknown} platform @returns {CommentRecord[]} */
export const parse = (text, platform) => analyze(text, platform).records

/** 像一個顯示名稱，不像一句話：短、沒有 ＠、＋、數字或句子的標點 @param {unknown} s */
export function nameLike(s) {
  const t = String(s)
  return chars(t).length <= 40 && t.split(/\s+/).length <= 5 && !/[@#＋+!！?？。，,:：「」()（）\d]/.test(t)
}

/**
 * 這段貼上的文字像哪個平台：{ best, scores }；沒有字回 null
 * @param {unknown} text
 * @returns {{ best: Platform, scores: Record<Platform, number> } | null}
 */
export function detect(text) {
  const lines = prepLines(text).slice(0, 4000)
  if (!lines.length) return null
  /** @type {Record<Platform, number>} */
  const scores = { ig: 0, threads: 0, fb: 0 }
  for (const p of PLATFORMS) {
    let s = 0
    for (const r of rawParse(lines, p).records) {
      if (!r.text) continue
      const handleLike = /^[a-z0-9._]{1,30}$/.test(norm(r.account))
      if (p === 'fb') s += handleLike ? 0.3 : nameLike(r.account) ? 1 : 0.2
      else if (p === 'ig') s += handleLike ? (r.reply ? 1 : 0.4) : 0
      else s += handleLike ? 1 : 0
    }
    scores[p] = s
  }
  if (lines.some((l) => FB_SORT[l.n])) scores.fb += 3
  if (lines.some((l) => l.n === '查看動態' || l.n === 'view activity')) scores.threads += 3
  const best = [...PLATFORMS].sort((a, b) => scores[b] - scores[a])[0]
  return { best, scores }
}

/**
 * 比現在選的更像的平台；沒有就是 null（分數要明顯比較高才建議）
 * @param {unknown} text
 * @param {Platform} current
 * @returns {Platform | null}
 */
export function suggest(text, current) {
  const d = detect(text)
  if (!d) return null
  const cur = d.scores[current] || 0
  const top = d.scores[d.best]
  return d.best !== current && top >= 3 && top >= cur * 1.5 + 1 ? d.best : null
}
