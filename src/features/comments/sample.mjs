// 留言抽獎的範例（原型 views/comments.js 第 644 到 919 行改寫）：打開「留言抽獎」時框裡先放一段假的貼上內容，讓人看得到解析、
// 規則與被刷掉的名單長什麼樣子（得獎公告不放範例，抽完才出現：站長 2026-12-03「得獎名單的範例預設先移除」）。一看就是假的（站長 2026-12-02）：帳號是 @user_a、@user_b…（lib/sample.mjs 的 sampleHandle），
// Facebook 的名字是 tool.sample.person（用戶 A、用戶 B…），粉專是訊息檔的「範例小舖」。原型的真實感帳號與名字（真實格式的貼上樣本）
// 只留在測試的 fixtures/pastes.mjs。
//
// 留言內容、貼文說明、店家與小編的回覆是訊息檔 comments.sample.* 的字（Neon 可以改寫），用 SampleCopy 傳進來；
// 時間、讚、回覆、查看翻譯、已驗證、最相關這類是平台介面的字（parse.mjs 認得的），寫在這裡，不是文案。
// 規則：plus、again 每一則都要有關鍵字 SAMPLE_KEYWORD（「聖誕快樂」），other、店家與小編的回覆都不能有（sample.test.mjs 讀訊息檔檢查），
// 不然範例的「符合資格」「被刷掉」就不對了。標記朋友由這裡在句尾接 @帳號（Facebook 接名字），訊息檔裡不寫佔位符。
//
// 一樣的輸入一定產生一樣的文字（固定種子的 LCG），SSR 與瀏覽器一致。純函式，src/features/comments/sample.test.mjs。
import { columnLabel, fill, sampleHandle } from '../../lib/sample.mjs'

/** @typedef {import('./parse.mjs').Platform} Platform */

/**
 * @typedef {object} SampleCopy 範例的字（訊息檔 comments.sample.* 與 tool.sample.person）
 * @property {string} person Facebook 的名字樣式「用戶 {x}」
 * @property {string} shopName Facebook 粉專的名稱
 * @property {string} staffName Facebook 小編的名字
 * @property {string} post 貼文的說明文字（Threads、Facebook 的原文）
 * @property {readonly string[]} plus 參加的留言，都有 SAMPLE_KEYWORD
 * @property {readonly string[]} again 同一個人再留一次，都有 SAMPLE_KEYWORD
 * @property {readonly string[]} other 沒有 SAMPLE_KEYWORD 的留言（會被「必須包含關鍵字」刷掉）
 * @property {string} shopNote 店家自己的留言
 * @property {string} shopThanks 店家回覆參加者（句首接 ＠帳號）
 * @property {string} staffNote 小編的提醒
 */

/**
 * @typedef {object} Sample
 * @property {string} text 貼上框裡的文字
 * @property {number | null} total 「貼文顯示 N 則」的範例數字；Threads 不顯示總數是 null
 * @property {string} exclude 範例的排除帳號
 */

/**
 * 範例預設的關鍵字，預先填進「必須包含關鍵字」。用中文詞，一看就知道是留言裡要出現的字、不是數字欄位
 * （站長 2026-12-03 說原本的 +1 看起來像數值；Neon 定案，workspace docs/research/2026-12-01-lottery-tool/copy/r1203-naming/final.json）
 */
export const SAMPLE_KEYWORD = '聖誕快樂'
/** 店家與小編的帳號（Instagram、Threads） */
export const SHOP_HANDLE = 'my.shop'
export const STAFF_HANDLE = 'my.staff'
/** 「貼文顯示 N 則」的範例數字：Instagram 貼得比較不全（示範覆蓋率提醒），Facebook 差不多都貼到了 */
export const SAMPLE_TOTAL = /** @type {const} */ ({ ig: 450, threads: null, fb: 27 })

/** 固定種子的亂數（同一個種子永遠同一串） @param {number} seed */
export function lcg(seed) {
  let s = seed >>> 0
  /** @param {number} n 回 0 到 n-1 */
  return (n) => {
    s = (Math.imul(s, 1103515245) + 12345) >>> 0
    return (s >>> 8) % n
  }
}

/** 第 i 個範例帳號（沒有 @）：user_a、user_b… @param {number} i */
export const handleAt = (i) => sampleHandle(i).replace(/^@/, '')

/** 陣列裡第 i 個（超過就從頭輪）；空陣列回 '' @param {readonly string[]} list @param {number} i @returns {string} */
const at = (list, i) => (list.length ? list[((i % list.length) + list.length) % list.length] : '')

/** 範例的排除帳號 @param {Platform} platform @param {SampleCopy} copy */
export const sampleExclude = (platform, copy) => (platform === 'fb' ? `${copy.shopName}, ${copy.staffName}` : `@${SHOP_HANDLE}, @${STAFF_HANDLE}`)

/**
 * 排除帳號是空的、或是某個平台的範例值：換平台、換成自己的留言時跟著換掉（使用者自己打的不動）
 * @param {unknown} v
 * @param {SampleCopy} copy
 */
export function isSampleExclude(v, copy) {
  const s = String(v == null ? '' : v).trim()
  if (!s) return true
  return /** @type {Platform[]} */ (['ig', 'threads', 'fb']).some((p) => sampleExclude(p, copy) === s)
}

// ── Instagram：約 300 則、235 人，示範貼不全、重複、沒有關鍵字、排除帳號 ─────────

const IG_NEW = 232
const IG_AGAIN = 44
const IG_OTHER = 16
const IG_EX = 2

/** @param {SampleCopy} copy */
export function sampleIg(copy) {
  const rnd = lcg(20271224)
  /** @type {string[]} */
  const out = []
  /** @param {string} handle @param {string} text @param {string} meta @param {{ verified?: boolean, after?: string }} [extra] */
  const block = (handle, text, meta, extra = {}) => {
    out.push(handle)
    if (extra.verified) out.push('已驗證')
    out.push(text, meta)
    if (extra.after) out.push(extra.after)
  }
  // 被標記的朋友也是假帳號：從比留言的人多一些的範圍裡挑
  const pool = Array.from({ length: 420 }, (_, i) => handleAt(i))
  let nextNew = 0
  const newHandle = () => pool[nextNew++]
  const mention = () => `@${pool[rnd(pool.length)]}`
  /** 有時候標記一兩位朋友 @param {string} t */
  const withTags = (t) => {
    const r = rnd(10)
    return r < 3 ? `${t} ${mention()}` : r < 4 ? `${t} ${mention()} ${mention()}` : t
  }

  // 開頭六則：設計稿上的示範（參加、參加、沒有關鍵字、店家自己、同一人第二則、參加）
  const [a, b, c, d] = [newHandle(), newHandle(), newHandle(), newHandle()]
  /** @type {Record<string, string[]>} */
  const used = { [a]: [], [b]: [], [d]: [] }
  const opening = [
    [a, `${at(copy.plus, 0)} @${b} @${c}`, '3 天　回覆'],
    [b, at(copy.plus, 1), '3 天　回覆'],
    [c, at(copy.other, 0), '2 天　回覆'],
    [SHOP_HANDLE, copy.shopNote, '2 天　回覆'],
    [a, at(copy.again, 0), '1 天　回覆'],
    [d, `${at(copy.plus, 2)} @${pool[60]}`, '1 天　回覆'],
  ]
  for (const [h, t, m] of opening) {
    block(h, t, m)
    used[h]?.push(t)
  }
  const eligible = [a, b, d]

  /** 同一個人不會留兩則一模一樣的 @param {readonly string[]} list @param {string} account @param {boolean} tags */
  const pickUnused = (list, account, tags) => {
    const u = (used[account] ??= [])
    for (let tries = 0; tries < 20; tries++) {
      const t = tags ? withTags(at(list, rnd(list.length))) : at(list, rnd(list.length))
      if (u.includes(t)) continue
      u.push(t)
      return t
    }
    const f = `${at(list, 0)} ${mention()} ${mention()}`
    u.push(f)
    return f
  }

  /** @type {('new' | 'again' | 'other' | 'ex')[]} */
  const events = [
    ...Array(IG_NEW).fill('new'), ...Array(IG_AGAIN).fill('again'), ...Array(IG_OTHER).fill('other'), ...Array(IG_EX).fill('ex'),
  ]
  for (let k = events.length - 1; k > 0; k--) {
    const j = rnd(k + 1)
    ;[events[k], events[j]] = [events[j], events[k]]
  }
  let verifiedLeft = 3
  let collapsedLeft = 5
  let exIdx = 0
  let prev = b
  const N = events.length
  for (let k = 0; k < N; k++) {
    const time = k < 250 ? `${18 - Math.floor((k * 18) / 250)} 小時` : `${55 - Math.floor(((k - 250) * 54) / (N - 250))} 分鐘`
    const likes = rnd(5) === 0 ? `讚 ${1 + rnd(12)} 個　` : ''
    const type = events[k]
    let account
    let text
    /** @type {{ verified?: boolean, after?: string }} */
    let extra = {}
    if (type === 'new') {
      account = newHandle()
      text = pickUnused(copy.plus, account, true)
      eligible.push(account)
      if (verifiedLeft > 0 && rnd(40) === 0) { extra = { verified: true }; verifiedLeft-- }
    } else if (type === 'again') {
      account = eligible[rnd(eligible.length)]
      text = pickUnused(copy.again, account, rnd(4) === 0)
    } else if (type === 'other') {
      account = rnd(10) < 6 ? newHandle() : eligible[rnd(eligible.length)]
      text = pickUnused(copy.other, account, rnd(3) === 0)
    } else {
      account = exIdx++ === 0 ? SHOP_HANDLE : STAFF_HANDLE
      text = `@${prev} ${account === SHOP_HANDLE ? copy.shopThanks : copy.staffNote}`
    }
    // 外文留言下面會多一行「查看翻譯」
    if (/[A-Za-z]{4,}/.test(text.replace(/@[\w.]+/g, ''))) extra = { ...extra, after: '查看翻譯' }
    block(account, text, `${time}　${likes}回覆`, extra)
    if (type === 'ex') out.push('隱藏回覆')
    else if (type === 'new' && collapsedLeft > 0 && rnd(45) === 0) { out.push(`查看全部 ${2 + rnd(3)} 則回覆`); collapsedLeft-- }
    prev = account
  }
  out.push('載入更多留言')
  return out.join('\n')
}

// ── Threads：28 則回覆、22 人，示範標記朋友（第 20 則沒有標記） ─────────────────

/** @typedef {[who: number | 'shop' | 'staff', time: string, kind: 'plus' | 'again' | 'other' | 'shopNote' | 'staffNote', i: number, tags: number[], counts: string[], flag?: 'verified' | 'author' | 'edited']} ThreadsRow */

/** @type {readonly ThreadsRow[]} */
const TH_REPLIES = [
  [0, '4天', 'plus', 0, [1], ['3', '1']],
  [1, '4天', 'plus', 1, [0], ['2']],
  [2, '4天', 'other', 0, [3], ['1'], 'verified'],
  [3, '4天', 'plus', 2, [2], []],
  [4, '3天', 'plus', 3, [5], ['4', '1']],
  ['shop', '3天', 'shopNote', 0, [], ['5'], 'author'],
  [5, '3天', 'plus', 4, [4], []],
  [6, '3天', 'plus', 5, [10], ['2']],
  [7, '3天', 'plus', 6, [9], []],
  [9, '2天', 'plus', 7, [7], ['1']],
  [10, '2天', 'plus', 8, [6], []],
  [0, '2天', 'again', 0, [2], []],
  [11, '2天', 'other', 1, [], []],
  [12, '2天', 'plus', 9, [13, 14], ['3'], 'edited'],
  [13, '2天', 'plus', 10, [12], []],
  [14, '1天', 'plus', 11, [13], []],
  ['staff', '1天', 'staffNote', 0, [], ['6']],
  [15, '1天', 'plus', 12, [16], []],
  [16, '1天', 'plus', 13, [15], ['1']],
  [17, '20小時', 'plus', 0, [], []],
  [18, '18小時', 'plus', 1, [19], ['2']],
  [19, '15小時', 'plus', 2, [18], []],
  [20, '12小時', 'other', 2, [3], []],
  [21, '9小時', 'plus', 3, [22], []],
  [22, '6小時', 'plus', 4, [21], []],
  [23, '3小時', 'plus', 5, [24], ['1']],
  [24, '2小時', 'plus', 6, [23], []],
  [25, '45分鐘', 'plus', 7, [26], []],
]

/** @param {SampleCopy} copy @param {ThreadsRow[2]} kind @param {number} i */
function textOf(copy, kind, i) {
  if (kind === 'shopNote' || kind === 'staffNote') return copy[kind]
  return at(copy[kind], i)
}

/** @param {SampleCopy} copy */
export function sampleThreads(copy) {
  const out = ['首頁', '搜尋', '動態', '個人檔案', '更多', SHOP_HANDLE, '5天', copy.post, '1,024', '286', '32', '18', '回覆', '查看動態']
  for (const [who, time, kind, i, tags, counts, flag] of TH_REPLIES) {
    out.push(who === 'shop' ? SHOP_HANDLE : who === 'staff' ? STAFF_HANDLE : handleAt(who))
    if (flag === 'verified') out.push('已驗證')
    if (flag === 'author') out.push('作者')
    out.push(time)
    if (flag === 'edited') out.push('已編輯')
    const text = textOf(copy, kind, i)
    out.push(tags.length ? `${text} ${tags.map((t) => `@${handleAt(t)}`).join(' ')}` : text)
    out.push(...counts)
  }
  return out.join('\n')
}

// ── Facebook：25 則、18 人，示範有空白的名字、徽章、只寫「讚」的留言與貼圖 ─────────

/** @typedef {[who: number | 'shop' | 'staff', kind: 'plus' | 'again' | 'other' | 'shopNote' | 'staffNote' | 'like' | 'sticker', i: number, counts: string[], meta: string[], opts?: { before?: string, badge?: string, after?: 'replies' | 'replied', tag?: number }]} FbRow */

/** @type {readonly FbRow[]} */
const FB_COMMENTS = [
  [0, 'plus', 0, ['2'], ['4天', '讚', '回覆', '分享']],
  [1, 'plus', 1, [], ['4天', '讚', '回覆']],
  [2, 'other', 0, ['1'], ['4天', '讚', '回覆'], { before: '頭號粉絲' }],
  [3, 'plus', 2, [], ['3天讚回覆'], { tag: 4 }],
  ['shop', 'shopNote', 0, ['5'], ['3天', '讚', '回覆'], { badge: '作者' }],
  [4, 'plus', 3, [], ['3天', '讚', '回覆']],
  [5, 'plus', 4, [], ['讚 · 回覆 · 3 天']],
  [0, 'again', 0, [], ['2天', '讚', '回覆']],
  [6, 'plus', 5, ['3'], ['2天', '讚', '回覆']],
  [7, 'plus', 6, [], ['2天', '讚', '回覆']],
  [8, 'other', 1, [], ['2天', '讚', '回覆'], { after: 'replies' }],
  [9, 'plus', 7, [], ['1天', '讚', '回覆']],
  [10, 'plus', 8, ['1'], ['1天', '讚', '回覆']],
  ['staff', 'staffNote', 0, [], ['1天', '讚', '回覆'], { badge: '管理員' }],
  [11, 'plus', 9, [], ['1天', '讚', '回覆']],
  [12, 'plus', 10, [], ['22小時', '讚', '回覆']],
  [13, 'plus', 11, [], ['20小時', '讚', '回覆']],
  [14, 'like', 0, [], ['18小時', '讚', '回覆']],
  [15, 'plus', 12, [], ['15小時', '讚', '回覆']],
  [16, 'plus', 13, ['2'], ['12小時', '讚', '回覆', '已編輯']],
  [17, 'plus', 0, [], ['9小時', '讚', '回覆']],
  [18, 'sticker', 0, [], ['7小時', '讚', '回覆']],
  [19, 'plus', 1, [], ['5小時', '讚', '回覆'], { after: 'replied' }],
  [20, 'plus', 2, [], ['2小時', '讚', '回覆']],
  [21, 'plus', 3, [], ['45分鐘', '讚', '回覆']],
]

/** @param {SampleCopy} copy */
export function sampleFb(copy) {
  /** @param {number} i */
  const person = (i) => fill(copy.person, { x: columnLabel(i) })
  const out = [
    copy.shopName, '5天', copy.post, '所有心情：', '1,024', `你、${person(1)}和其他 1,022 人`, '186 則留言', '32 次分享', '讚', '留言', '分享', '最相關',
  ]
  for (const [who, kind, i, counts, meta, o = {}] of FB_COMMENTS) {
    if (o.before) out.push(o.before)
    out.push(who === 'shop' ? copy.shopName : who === 'staff' ? copy.staffName : person(who))
    if (o.badge) out.push(o.badge)
    if (kind === 'like') out.push('讚')
    else if (kind !== 'sticker') {
      const text = kind === 'shopNote' || kind === 'staffNote' ? copy[kind] : at(copy[kind], i)
      out.push(o.tag != null ? `${text} ${person(o.tag)}` : text)
    }
    out.push(...counts, ...meta)
    if (o.after === 'replies') out.push('查看全部 2 則回覆')
    if (o.after === 'replied') out.push(`${person(1)}已回覆 · 1 則回覆`)
  }
  out.push('查看更多留言', '撰寫留言……')
  return out.join('\n')
}

/**
 * 某個平台的範例
 * @param {Platform} platform
 * @param {SampleCopy} copy
 * @returns {Sample}
 */
export function sample(platform, copy) {
  const text = platform === 'fb' ? sampleFb(copy) : platform === 'threads' ? sampleThreads(copy) : sampleIg(copy)
  return { text, total: SAMPLE_TOTAL[platform], exclude: sampleExclude(platform, copy) }
}
