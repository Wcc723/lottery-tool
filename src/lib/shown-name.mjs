// 名單把電話跟名字寫在同一格（「王小明 0912345678」）：開獎台、投影、得獎名單、複製的文字只顯示「王小明」（總管 2026-12-27 定）。
// 只改畫面上怎麼寫：名單怎麼讀、抽到誰、存檔、匯出的檔都是原本那一格。
// 藏掉以後會變成一樣的（兩個王小明靠電話分）、或那一格只有電話，才寫末三碼「王小明 •••678」，不能分不出是誰，也不能空白。
// 只藏電話、信箱、身分證字號。工號、分機、座位、戶號、日期不藏：主辦人靠它認人
// 整格只有號碼、沒有名字的（抽會員編號、發票）：號碼就是要念出來的那個，只是「長得像」電話、證號的照原樣寫（2026-12-27）

import { validId } from './private-column.mjs'

/** 一定有這些才值得看：信箱的 @，或夠長的一串數字（換成半形再看） */
const MAYBE = /@|(?:\d[-\s().]*){7}/
/** 前面黏著中文名字的只拿英文那段；@ 前面就是中文的整段算 */
const MAIL = /(?:[\w.+%'-]+|[^\s<>()（）,，;；/|:：@]*[^\s\x00-\x7f])@[\w-]+(?:\.[\w-]+)+/g
/** 前面不能還是數字。不用往回看的寫法，舊 iPhone 讀不進去：第一個括號是前面那個字，要還回去 */
const HEAD = '(^|[^\\d+(])'
/** 後面可以用橫線接分機、桌號：02-2345-6789-123、0912-345-678-12號桌，那一段留著 */
const EXT = '(?!\\d|\\.\\d|-\\d(?!\\d{0,4}(?![-\\d])|\\d{2,3}-\\d{1,2}-))'
const phone = (/** @type {string} */ s) => new RegExp(`${HEAD}(${s})${EXT}`, 'gi')
/** 國碼後面的數字可以用空格隔開，碰到日期、時間就停：+886 912 345 678 2026-01-01 */
const STOP = '(?!\\s+(?:(?:19|20)\\d{2}[-/.年]|\\d{1,4}(?:[:/]\\d|\\s*[號桌樓排組班]|[a-z])))'
/** 不用看別人就知道是電話 */
const SURE = [
  // +886 有幾碼是固定的：後面接的桌號、日期、分機不會被吃掉
  '\\(?\\+\\s?886\\)?[-\\s.]*(?:\\(?0\\)?[-\\s.]*)?\\(?(?:[249](?:[-\\s.()]{0,3}\\d){8}|[35-8](?:[-\\s.()]{0,3}\\d){7})',
  '\\(?\\+\\s?(?:65|85[23])\\)?(?:[-\\s]{0,2}\\d){8}', // 新加坡、香港、澳門都是八碼
  '\\(0[1-9]\\d{0,2}\\)\\s?\\d{3,4}[-\\s.]?\\d{3,4}', // (02)2345-6789
  '0[1-9]\\d{0,2}[-\\s.]\\s?\\d{3,4}[-\\s.]?\\d{4}', // 02-2345-6789、090-1234-5678
  '0(?:[24]\\d|[35-8])[2-9]\\d{6}', // 0223456789、032345678：市話沒打橫線，02、04 後面八碼，其他七碼
  '0(?:37|82|89)[-\\s.]\\s?\\d{3}[-\\s.]?\\d{3}', // 苗栗、金門、台東只有六碼
  '\\(?\\+\\s?1[-\\s.)]*\\(?[2-9]\\d{2}\\)?[-\\s.]{0,2}\\d{3}[-\\s.]{0,2}\\d{4}', // +1 (415) 555-0134
  '1[3-9]\\d[-\\s]?\\d{4}[-\\s]?\\d{4}', // 138 1234 5678
  // 「小芳 +1 0912…」的 +1 是要參加，不是國碼：國碼 1 後面不會接 0
  `\\(?\\+(?!\\d[\\s(]+0)\\s?\\d{1,3}(?:${STOP}[-\\s().]{0,3}\\d){6,12}`, // +886 912 345 678、(+886)912-345-678
  '886[-\\s]?9\\d{2}[-\\s]?\\d{3}[-\\s]?\\d{3}',
  '\\(?09(?:[-\\s.()]{0,3}\\d){8}', // 0912-345-678、0912 - 345 - 678、0912-34-5678
  '(?:1[-\\s.])?\\(?[2-9]\\d{2}\\)?[-\\s./]\\s?\\d{3}[-\\s.]\\d{4}', // (555) 123-4567、503/555-0163
  '\\([2-9]\\d{2}\\)\\s?\\d{3}[-\\s.]?\\d{4}', // (206)555-0153
  '0[5-9]0[-\\s]?\\d{4}[-\\s]?\\d{4}', // 日本手機 09012345678
].map(phone)
/** 一整串數字，跟編號長得一樣：開頭每個人不一樣的才是電話，2026000123、2026000124 是編號 */
const BARE = phone('0[2-8]\\d{7,8}|9\\d{8}|1?[2-9]\\d{2}[2-9]\\d{6}')
/** 編號裡的年月：2019030127、2612250077 */
/** 只有台灣的寫法：市話、被 Excel 吃掉 0 的手機 */
const BARE_TW = phone('0[2-8]\\d{7,8}|9\\d{8}')
const DATED = /^(?:(?:19|20)\d{2}(?:0[1-9]|1[0-2])|2\d(?:0[1-9]|1[0-2])(?:0[1-9]|[12]\d|3[01]))/
const TW_ID = /(^|[^\da-z])([a-z][a-d1289]\d{8})(?!\d)/gi
/** 「電話：」「Tel:」。英文前面不能還是英文：David 的 id 不是 */
const WORD = /(?:(?:行動|公司|住家|[聯連][絡繫])?電話(?:號碼|番号)?|手機(?:號碼)?|行動|市話|門號|[聯連][絡繫]方式|[☎📞📱]\ufe0f?|携帯(?:電話|番号)?|電子郵件|電子信箱|信箱|郵件|メール(?:アドレス)?|身[分份]證(?:字號|編號|號碼|號)?|居留證(?:號碼|號)?|(?:統一)?證號|(^|[^a-z])(?:(?:tel|phone|mobile|cell|e-?mail|mail|id)\s*(?:no\.?)?|[cmtw]\s*(?=[:：])))\s*[:：.]?\s*$/iu
/** 寫明是電話的，沒有區碼也算：「電話 2345-6789」 */
const NAMED = new RegExp(`((?:電話|手機|市話|(?:^|[^a-z])(?:tel|phone|mobile|cell))\\s*(?:號碼)?\\s*[:.]?\\s*)(\\d{7,11}|\\d{3,4}[-\\s.]\\d{3,4}(?:[-\\s.]\\d{4})?)${EXT}`, 'gi')
/** 前面寫明是電話、身分證 */
const OWN = /(?:電話|手機|市話|門號|携帯|身[分份]證|居留證|統一證號|(?:^|[^a-z])(?:tel|phone|mobile|cell))[^\d]{0,8}$/i
/** 前面寫明是工號、票號：長得再像電話也不是 */
const CODE = /(?:工號|員編|學號|編號|代號|代碼|戶號|票號|票券|單號|序號|座號|座位|桌號|卡號|(?:員工|會員|學生|客戶)\s*(?:id|no\.?|[證卡號])|統編|發票|車牌|[貨訂運提保]單|番号|(?:抽獎|抽選|摸彩)[券卷號]|(?:^|[^a-z])(?:emp(?:loyee)?|staff|student|member|badge|seat|table|ticket|order|invoice|no)\.?(?:\s*(?:id|no\.?|number))?)(?:號碼|[號碼])?[\s:.#([【「<]*$/i
/** 主辦人自己遮過的：0912-345-***。只有一個星號的不是（0912345678 *2 是抽兩次） */
const MASK = /^[-\s.]*(?:[*●○•]{2,}|x{2,})/i
const SEP = '[\\s\\-‐-―−/／|｜,，、;；:：_]*'
const HOLE = '\u0000'

/** 全形的數字、英文、符號換成半形，長度不變，位置才對得回去 @param {string} s */
const half = (s) => s.replace(/[！-～]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xfee0)).replace(/　/g, ' ').replace(/[‐-―−]/g, '-')
const digits = (/** @type {string} */ s) => s.replace(/\D/g, '')

/** @typedef {{ key: string, tail: string, max: number }} Tail key：是哪一支電話、哪一個信箱；tail：末幾碼從這裡拿；max：最多露幾個字 */
/** @typedef {{ from: number, to: number, guess: string, tails: Tail[] }} Span guess：只是長得像，沒有寫明的：「bare」電話、「id」證號 */
/** @typedef {{ bare: boolean, tw: boolean, us: boolean, ids: boolean, idcard: boolean, serial: boolean, heads: Map<string, number> }} Ctx tw、us、idcard：欄名寫了電話、身分證 */

/** 號碼前面寫明是什麼：'own' 電話、身分證；'code' 工號、票號；沒寫是空字串 @param {string} s @param {number} at */
const label = (s, at) => { const b = s.slice(Math.max(0, at - 24), at); return OWN.test(b) ? 'own' : CODE.test(b) ? 'code' : '' }

/** 開頭是不是每個人都不一樣。人很多時一定會撞到，有 500 種就夠了 @param {string[]} heads */
const varied = (heads) => new Set(heads).size > Math.min(heads.length / 2, 500)

/** @param {RegExp} re @param {string} s @param {boolean} [serial] 這份名單前面編了 01、02、03 @returns {{ at: number, text: string }[]} 第二個括號那一段；「(0912345678)」前面的括號不是號碼的 */
const found = (re, s, serial = false) => [...s.matchAll(re)].flatMap((m) => {
  const open = m[2][0] === '(' && !m[2].includes(')') ? 1 : 0, at = m.index + m[1].length + open
  // 前面黏著英文：Kevin0912345678 是名字，TEL0912345678 是標籤，單號 A0912345678、EMP0912345678 不是電話
  const stuck = /[a-z]+$/i.exec(s.slice(Math.max(0, at - 20), at))?.[0]
  if (stuck && !/[a-z]{2}/.test(stuck) && !/^(?:tel|phone|mobile|mob|cell)$/i.test(stuck)) return []
  // 「2026-09-12 100001」是日期加流水號；「01 20230145 王小明」是序號加工號，都不是電話
  if (/^\d{1,2}(?!\d)/.test(m[2]) && /(?:^|[^-\d.])(?:(?:19|20)\d{2}|1\d{2})[-./](?:\d{1,2}[-./])?$/.test(s.slice(Math.max(0, at - 9), at))) return []
  if (serial && !at && /^0\d\s+\d{7,8}$/.test(m[2])) return []
  return [{ at, text: m[2].slice(open) }]
})

/** 信箱寫 @ 前面的；兩個人 @ 前面一樣才寫後面的（gmail、yahoo），後面也有人一樣就合起來看 @param {string} text @returns {Tail[]} */
function mailTails(text) {
  const [own, host] = text.toLowerCase().split('@'), site = host.replace(/\.com$/, '')
  return [{ key: `${own}@`, tail: own, max: own.length }, { key: host, tail: site, max: site.length }, { key: `${own}@${host}`, tail: `${own}@${site}`, max: own.length + site.length }]
}
/** @param {string} text @returns {Tail} */
function phoneTail(text) {
  const num = digits(text).replace(/^8860?(?=\d{8,9}$)/, '0').replace(/^(?=9\d{8}$)/, '0') // +886 912…、Excel 吃掉開頭 0 的 912… 跟 0912… 是同一支
  return { key: num, tail: num, max: num.length - 2 }
}
/** @param {string} text @returns {Tail} */
const idTail = (text) => ({ key: text.toLowerCase(), tail: digits(text), max: 7 })

/** @param {string} s 換成半形的一格 @param {Ctx} ctx @returns {Span[]} */
function spansOf(s, ctx) {
  /** @type {Span[]} */
  const out = []
  /** @param {number} at @param {string} text @param {string} guess @param {...Tail} tails */
  const add = (at, text, guess, ...tails) => {
    if (!out.some((x) => at < x.to && x.from < at + text.length)) out.push({ from: at, to: at + text.length, guess: label(s, at) === 'own' ? '' : guess, tails })
  }
  const keep = (/** @type {number} */ at, /** @type {string} */ text) => {
    return (digits(text).length < 10 && MASK.test(s.slice(at + text.length, at + text.length + 8))) || label(s, at) === 'code'
  }
  for (const m of s.matchAll(MAIL)) if (!/[*●○•]/.test(s[m.index - 1] ?? '')) {
    add(m.index, m[0], '', ...mailTails(m[0]))
  }
  for (const re of [...SURE, NAMED, ...(ctx.bare ? [BARE] : ctx.tw ? [BARE_TW] : [])]) {
    for (const { at, text } of found(re, s, ctx.serial)) {
      if (keep(at, text)) continue
      add(at, text, re === BARE || re === BARE_TW ? 'bare' : '', phoneTail(text))
    }
  }
  // 欄名寫了有電話，這一格卻沒有台灣的電話：像美國電話的就是它
  if (ctx.us && !ctx.bare && !out.some((x) => /^\d+$/.test(x.tails[0].key))) for (const { at, text } of found(BARE, s, ctx.serial)) if (!keep(at, text)) add(at, text, 'bare', phoneTail(text))
  // 學號、工號也是一個英文加九碼：寫明是身分證的、整份多半對得上檢查碼的、自己對得上而且開頭跟別人不一樣的才藏
  const cards = found(TW_ID, s)
  for (const { at, text } of cards) if (!keep(at, text) && (ctx.ids || (ctx.idcard && cards.length === 1) || label(s, at) === 'own' || (validId(text) && ctx.heads.get(text.slice(0, 4)) === 1))) add(at, text, 'id', idTail(text))
  return out.sort((a, b) => a.from - b.from)
}

/** @param {string} raw @param {Ctx} ctx @returns {{ rest: string, guess: string, tails: Tail[] } | null} guess：整格沒有名字、號碼也只是猜的 */
function split(raw, ctx) {
  const spans = spansOf(half(raw), ctx)
  if (!spans.length) return null
  let s = '', at = 0
  for (const x of spans) {
    const before = raw.slice(at, x.from)
    s += before.replace(WORD, (_, c) => c ?? '') + HOLE
    at = x.to
  }
  s += raw.slice(at)
  const pair = new RegExp(`[(（<＜[【「]${SEP}${HOLE}(?:${SEP}${HOLE})*${SEP}[)）>＞\\]】」]`, 'g')
  s = s.replace(pair, HOLE).replace(new RegExp(`(${SEP})${HOLE}(?:${SEP}${HOLE})*${SEP}`, 'g'), (all, gap, i) => {
    const left = s[i - 1], right = s[i + all.length]
    return !left || !right || /[(（<＜[【「]/.test(left) || /[)）>＞\]】」]/.test(right) ? '' : gap || ' '
  })
  const rest = s.trim()
  return { rest, guess: /\p{L}/u.test(rest) || spans.some((x) => !x.guess) ? '' : spans[0].guess, tails: spans.flatMap((x) => x.tails) }
}

/** 同名的這幾個人，每個人挑最少人寫的那一種 @template {Tail & { tails: Tail[] }} T @param {T[]} g */
function rarest(g) {
  /** 這一種有幾個不同的人寫 @type {Map<string, Set<string>>} */
  const used = new Map()
  for (const { tails } of g) { const me = tails.map((t) => t.key).sort().join(); for (const { key } of tails) { const set = used.get(key); if (set) set.add(me); else used.set(key, new Set([me])) } }
  const count = (/** @type {Tail} */ t) => used.get(t.key)?.size ?? 0
  for (const p of g) Object.assign(p, p.tails.reduce((a, b) => (count(b) < count(a) ? b : a)))
}

const same = (/** @type {string} */ s) => s.replace(/\s+/g, '').toLowerCase()

/**
 * 名單上每一格在大螢幕上怎麼寫。只回有藏東西的，其他照原本的字
 * @param {readonly string[]} names 整份名單：要跟別人比，才知道是編號還是電話、會不會變成一樣的
 * @param {string | null} [header] 這一欄的欄名：「手機」就藏，「會員編號」就照原樣
 * @returns {Map<string, string>}
 */
export function shownNames(names, header = '') {
  const all = [...new Set(names)], some = all.filter((n) => MAYBE.test(half(n))), out = new Map()
  if (!some.length) return out
  const halves = some.map(half)
  // 寫明是什麼的不用猜，也不拿來猜別人的
  const plain = (/** @type {RegExp} */ re) => halves.flatMap((s) => found(re, s).flatMap((x) => (label(s, x.at) ? [] : [x.text])))
  // 好幾個人寫同一支（公司總機）只算一支：編號不會重複
  const bare = [...new Set(plain(BARE))], ids = plain(TW_ID), heads = new Map()
  for (const x of ids) heads.set(x.slice(0, 4), (heads.get(x.slice(0, 4)) ?? 0) + 1)
  const codes = all.filter((n) => /^[A-Z]{0,4}-?\d[-\s\d]{5,}$/.test(half(n).trim())).length
  const listed = codes > all.length / 2
  // 整欄都是號碼、欄名又寫了是手機、身分證，就不用再看長得像不像（開頭一樣、檢查碼對不上的也藏）。只有一欄時欄名常常沒認出來，會是第一格
  const title = half(header || (names[0].length <= 12 && !/\d/.test(names[0]) ? names[0] : '')).trim(), own = listed && OWN.test(title)
  // 名字和號碼寫在同一格：「姓名+手機」只管電話、「姓名+身分證」只管證號，工號留著。欄名也寫了工號，或只是第一格的暱稱像欄名（小手機），就只認台灣的電話
  const wrote = (/** @type {RegExp} */ re) => OWN.test(title) && re.test(title), coded = /工號|員編|[學編代序座桌卡]號|代碼|(?:emp(?:loyee)?|staff|student|member|badge)\s*(?:id|no|num|#)/i.test(title)
  const tel = wrote(/電話|手機|市話|門號|携帯|tel|phone|mobile|cell/i), idcard = wrote(/證/), sure = !!header || /姓名|名字|name/i.test(title)
  const ctx = { tw: tel, us: tel && sure, idcard, bare: own || !(tel && coded) && ((tel && sure) || varied(bare.map((x) => x.slice(-10, -4))) && bare.filter((x) => DATED.test(x)).length < bare.length / 2), ids: own || (idcard && !coded) || ids.filter(validId).length > ids.length / 2, serial: halves.some((s) => /^01\s/.test(s)), heads }
  /** @type {Map<string, Tail & { rest: string, tails: Tail[], n: number }>} */
  const parts = new Map()
  const cut = some.map((raw) => ({ raw, p: split(raw, ctx) }))
  // 整格只有號碼、又只是猜的：欄名說了算。沒說的，名單過半是名字就照樣藏（那一格是忘了寫名字）；
  // 過半是號碼，要整份都是 0 開頭或 9 開頭九碼（Excel 吃掉 0）才當電話，幾乎每一格都是一個英文加九碼、又多半對得上檢查碼才當證號（發票的字軌剛好對得上的只有幾張）
  const phones = cut.every(({ p }) => p?.guess !== 'bare' || /^(?:0\d{8,9}|9\d{8})$/.test(p.tails[0].key.replace(/^0(?=9\d{8}$)/, '')))
  const hide = own ? { bare: true, id: true } : CODE.test(title) ? { bare: tel, id: idcard } : { bare: !listed || phones, id: !listed || (ctx.ids && ids.length >= codes * 0.9) }
  for (const { raw, p } of cut) {
    if (p && (!p.guess || hide[/** @type {'bare' | 'id'} */ (p.guess)])) parts.set(raw, { ...p, ...p.tails[0], n: /\p{L}/u.test(p.rest) ? 0 : 3 })
  }
  if (!parts.size) return out
  // 同名的人一格寫了好幾種（公司電話、手機、信箱）：每個人挑最少人寫的那一種，公司電話一樣就看手機
  /** @type {Map<string, (Tail & { tails: Tail[] })[]>} */
  const groups = new Map()
  for (const p of parts.values()) { const k = p.n ? '' : same(p.rest), g = groups.get(k); if (g) g.push(p); else groups.set(k, [p]) }
  for (const g of groups.values()) {
    rarest(g)
  }
  const text = (/** @type {string} */ raw) => {
    const p = parts.get(raw)
    return !p ? raw : p.n ? `${p.rest} •••${p.tail.slice(-p.n)}`.trim() : p.rest
  }
  /** 同一個人填兩次、電話寫法不一樣（0912-345-678、0912345678）：多寫幾碼也分不開，不用寫 */
  const who = (/** @type {string} */ raw) => { const p = parts.get(raw); return p ? `${same(p.rest)}${HOLE}${p.key}` : raw }
  // 藏完一樣的，從末三碼開始寫，還一樣就多一碼
  for (;;) {
    /** @type {Map<string, Set<string>>} */
    const seen = new Map()
    for (const raw of all) { const k = same(text(raw)), set = seen.get(k); if (set) set.add(who(raw)); else seen.set(k, new Set([who(raw)])) }
    const more = [...parts].filter(([raw, p]) => p.n < Math.max(3, p.max) && (seen.get(same(text(raw)))?.size ?? 0) > 1)
    if (!more.length) break
    for (const [, p] of more) p.n = p.n ? p.n + 1 : 3
  }
  for (const raw of parts.keys()) out.set(raw, text(raw))
  return out
}

/** 放在另一欄的一格：電話、信箱、證號各有哪幾種末幾碼。地址、生日不拿來分人 @param {string} cell @returns {Tail[]} */
function cellTails(cell) {
  const s = half(cell).trim(), mail = s.match(MAIL)
  if (mail) return mailTails(mail[0])
  if (/^[a-z][a-d1289]\d{8}$/i.test(s)) return [idTail(s)]
  // 「手機：0912…」「TEL 02-…」：前面的字不看。寫了兩支的看第一支
  const num = /^[^\d+(]{0,8}([+(]?\d[-\d\s().]{5,})/.exec(s)?.[1] ?? ''
  if (/^(?:\d{2,4}[-.]\d{1,2}[-.]\d{1,2}(?!\d)|(?:19|20)\d\d(?:0[1-9]|1[0-2])(?:0[1-9]|[12]\d|3[01])\s*$)/.test(num)) return [] // 日期
  // 分機不算：末三碼要是電話的
  const own = /^(\(?0\d{1,3}\)?[-\s.]?\d{3,4}[-\s.]?\d{3,4})[-\s]+\d{1,5}\s*$/.exec(num)?.[1] ?? num
  return digits(own).length < 7 ? [] : [phoneTail(own)]
}

/**
 * 名字一樣、畫面上看起來一樣的幾個人，電話放在另一欄、又不上大螢幕：寫末三碼「•••678」，還一樣就多一碼（2026-12-27）
 * @param {readonly (readonly string[])[]} rows 每個人沒有顯示的那幾欄，電話、信箱、證號
 * @returns {string[]} 每個人名字後面要加什麼。沒有電話的、同一支電話的是空字串：分不開就不要寫
 */
export function tellApart(rows) {
  const people = rows.map((cells) => { const tails = cells.flatMap(cellTails); return { tails, key: '', tail: '', max: 0, n: 3 } })
  const known = people.filter((p) => p.tails.length)
  if (!known.length) return rows.map(() => '')
  rarest(known)
  if (known.length === people.length && new Set(known.map((p) => p.key)).size < 2) return rows.map(() => '')
  for (;;) {
    /** @type {Map<string, Set<string>>} */
    const seen = new Map()
    for (const p of known) { const k = p.tail.slice(-p.n), set = seen.get(k); if (set) set.add(p.key); else seen.set(k, new Set([p.key])) }
    const more = known.filter((p) => p.n < p.max && (seen.get(p.tail.slice(-p.n))?.size ?? 0) > 1)
    if (!more.length) break
    for (const p of more) p.n++
  }
  return people.map((p) => (p.tails.length ? `•••${p.tail.slice(-p.n)}` : ''))
}
