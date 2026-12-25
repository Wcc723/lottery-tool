// 主持控制台的純邏輯（原型 views/host.js 第 19 到 146 行），沒有 DOM、沒有顯示用的字：回傳結構化的資料，
// 字由元件從訊息檔 host.* 組（use-host-text.ts）。投影畫面（features/projector）也用這裡的 visualLength、reelStrip、
// rollPlan、lastBatch、revealInfo（同一個負責人；要嚴格分開時搬到 src/lib/，見 build-plan 第 11 節）。src/features/host/reel.test.mjs。
//
// 揭曉一律先決定結果（use-session 的 drawNext、markAbsent），再播滾動的名字；名字只當文字放進畫面（Vue 的插值），不當 HTML。
import * as rng from '../../lib/rng.mjs'
import * as draw from '../../lib/draw.mjs'

/** @typedef {import('../../lib/draw.mjs').DrawEvent} DrawEvent */
/** @typedef {import('../../lib/draw.mjs').DrawRecord} DrawRecord */
/** @typedef {import('../../lib/draw.mjs').Prize} Prize */
/** @typedef {import('../../lib/draw.mjs').PrizeGroup} PrizeGroup */
/** @typedef {'person' | 'number' | 'account'} PoolKind 抽完的是什麼：名單的人、號碼、留言的帳號 */

/** 一個字大約幾個 em 寬（中日韓與全形是 1，拉丁字母比較窄） @param {string} c */
export function charWidth(c) {
  const code = /** @type {number} */ (c.codePointAt(0))
  if (code <= 0x20) return 0.3
  if (code < 0x7F) {
    if (/[A-Z0-9]/.test(c)) return 0.64
    if (/[a-z]/.test(c)) return 0.54
    return 0.4
  }
  if ((code >= 0x1100 && code <= 0x115F) || (code >= 0x2E80 && code <= 0xA4CF) || (code >= 0xAC00 && code <= 0xD7A3)
    || (code >= 0xF900 && code <= 0xFAFF) || (code >= 0xFE30 && code <= 0xFE4F) || (code >= 0xFF00 && code <= 0xFF60)
    || (code >= 0xFFE0 && code <= 0xFFE6) || code >= 0x1F300) return 1
  return 0.62
}

/**
 * 名字畫出來大約幾個 em 寬（含字距），給 CSS 的 --lt-len：font-size 用 calc(100cqi / var(--lt-len)) 把長名字縮到放得下
 * @param {unknown} name
 * @param {number} [spacing] letter-spacing（em）
 */
export function visualLength(name, spacing = 0) {
  const chars = Array.from(String(name ?? ''))
  let n = 0
  for (const c of chars) n += charWidth(c)
  n += (spacing || 0) * chars.length
  return Math.max(1, Math.round(n * 100) / 100)
}

/**
 * 滾動的名字條：n 個名字，最後一個是得獎者；前面的是名單裡的其他人，相鄰兩個不重複
 * @param {readonly string[]} names 這場的名單（名字）
 * @param {string} winner
 * @param {number} n
 * @returns {string[]}
 */
export function reelStrip(names, winner, n) {
  const len = Math.max(1, Math.floor(Number(n) || 1))
  const pool = (names || []).filter((x) => x !== winner)
  if (!pool.length || len === 1) return [winner]
  /** @type {string[]} */
  const out = []
  for (let i = 0; i < len - 1; i++) {
    const prev = out.length ? out[out.length - 1] : null
    let pick = pool[rng.int(pool.length)]
    for (let tries = 0; tries < 8 && pick === prev; tries++) pick = pool[rng.int(pool.length)]
    out.push(pick)
  }
  out.push(winner)
  return out
}

/**
 * 一次揭曉的時間表：每條名字條什麼時候開始滾（一個一個錯開）、滾多久、全部停下來是幾毫秒後
 * @param {number} count 這次揭曉幾位
 * @param {{ ms: number, msMany: number, start: number, step: number, cap: number, tail: number }} opts
 *   主持台 { ms: 1800, msMany: 1500, start: 120, step: 90, cap: 900, tail: 160 }；投影 { ms: 2600, msMany: 2200, start: 150, step: 70, cap: 1000, tail: 200 }
 * @returns {{ ms: number, delays: number[], total: number }}
 */
export function rollPlan(count, opts) {
  const k = Math.max(1, Math.floor(count) || 1)
  const ms = k > 1 ? opts.msMany : opts.ms
  const delays = Array.from({ length: k }, (_, i) => opts.start + Math.min(i * opts.step, opts.cap))
  const total = Math.max(...delays.map((d) => d + ms)) + opts.tail
  return { ms, delays, total }
}

/** 主持台的揭曉節奏 */
export const HOST_ROLL = Object.freeze({ ms: 1800, msMany: 1500, start: 120, step: 90, cap: 900, tail: 160 })

/** 抽完的是什麼（「名單不夠抽」「號碼不夠抽」「帳號不夠抽」） @param {Pick<DrawEvent, 'mode' | 'unit'>} ev @returns {PoolKind} */
export function poolKind(ev) {
  if (ev.mode === 'numbers' || ev.unit === 'number') return 'number'
  return ev.mode === 'comments' ? 'account' : 'person'
}

/** 數量的單位：人（名單、留言）或號碼 @param {Pick<DrawEvent, 'unit'>} ev @returns {'person' | 'number'} */
export const unitOf = (ev) => (ev.unit === 'number' ? 'number' : 'person')

/**
 * @typedef {object} PrimaryState 大按鈕（與空白鍵、Enter）現在做什麼
 * @property {'draw' | 'next' | 'finish' | 'empty' | 'done'} kind
 *   draw 抽；next 這個獎滿了或名單不夠，換下一個獎；finish 沒有別的獎可以換了：跟「結束並看結果」同一件事；empty 沒設獎項而名單抽完了；done 全部抽完
 * @property {number} count draw 時這次抽幾位（不超過剩下的名額與名單）
 * @property {boolean} short 名單不夠抽（不只是獎滿了）
 * @property {Prize | null} next kind 是 next 時下一個獎（draw.peekNext：照開獎順序，改抽過的獎抽完回到原本輪到的獎）
 */

/**
 * @param {DrawEvent} ev
 * @param {number} perPress 按一次抽幾位（session.perPress）
 * @returns {PrimaryState}
 */
export function primaryState(ev, perPress) {
  const g = draw.progress(ev)
  if (g.done) return { kind: 'done', count: 0, short: false, next: null }
  const short = !g.full && g.eligibleCount === 0
  if (g.full || short) {
    const next = draw.peekNext(ev)
    if (next) return { kind: 'next', count: 0, short, next }
    if (g.implicit) return { kind: 'empty', count: 0, short: true, next: null }
    return { kind: 'finish', count: 0, short, next: null }
  }
  const room = g.remainingQuota == null ? Infinity : g.remainingQuota
  const count = Math.max(1, Math.min(Math.floor(perPress) || 1, room, g.eligibleCount))
  return { kind: 'draw', count, short: false, next: null }
}

/**
 * 名單不夠抽時的提醒；夠抽（或全部抽完）回 null
 * @param {DrawEvent} ev
 * @param {number} perPress
 * @returns {{ kind: 'empty' | 'next' | 'finish', pool: PoolKind, prize: Prize | null, remaining: number } | null}
 */
export function shortNotice(ev, perPress) {
  const st = primaryState(ev, perPress)
  if (!st.short || st.kind === 'done' || st.kind === 'draw') return null
  const g = draw.progress(ev)
  return { kind: st.kind, pool: poolKind(ev), prize: g.prize, remaining: g.remainingQuota ?? 0 }
}

/**
 * 換下一個獎時這個獎還空著幾個名額（還有人可以抽才算）；0 是沒有要提醒的
 * @param {DrawEvent} ev
 */
export function skippedSlots(ev) {
  const g = draw.progress(ev)
  if (g.done || g.full || g.eligibleCount <= 0) return 0
  return g.remainingQuota ?? 0
}

/** N 鍵與「下一個獎項」現在能不能用：沒有別的獎可以換時由「結束並看結果」收尾 @param {DrawEvent} ev */
export function canGoNext(ev) {
  const g = draw.progress(ev)
  return !g.done && !g.implicit && !!draw.peekNext(ev)
}

/**
 * 一個獎最近一次按鈕抽出的人（得獎狀態、同一個 batch），照位置排
 * @param {DrawEvent} ev
 * @param {string} prizeId
 * @returns {DrawRecord[]}
 */
export function lastBatch(ev, prizeId) {
  const recs = draw.recordsOf(ev, prizeId).filter((r) => r.status === 'won')
  if (!recs.length) return []
  let b = -Infinity
  for (const r of recs) if (r.batch > b) b = r.batch
  return recs.filter((r) => r.batch === b).sort((x, y) => x.slot - y.slot)
}

/**
 * 不在場那筆的狀態（「已放回名單，已重抽」的 key）
 * @param {Pick<DrawRecord, 'putBack' | 'replacedBy'>} rec
 * @returns {'putBackReplaced' | 'putBackAlone' | 'keptOutReplaced' | 'keptOutAlone'}
 */
export function absentNoteKey(rec) {
  return `${rec.putBack ? 'putBack' : 'keptOut'}${rec.replacedBy ? 'Replaced' : 'Alone'}`
}

/**
 * @typedef {{ kind: 'done', prizeCount: number, totalWon: number, onlyImplicit: boolean }
 *   | { kind: 'quick', won: number, left: number, unit: 'person' | 'number' }
 *   | { kind: 'prize', index: number, count: number, prize: Prize, won: number, quota: number | null, left: number, unit: 'person' | 'number' }} ProgressInfo
 */

/**
 * 進度列（「第 2 項／共 5 項 · 三獎 2／5 名 · 還剩 106 人可抽」）要的數字
 * 都抽完了：onlyImplicit（沒設獎項的一場）只寫共抽出幾名，不寫「1 個獎項都抽完了」
 * @param {DrawEvent} ev
 * @returns {ProgressInfo}
 */
export function progressInfo(ev) {
  const g = draw.progress(ev)
  if (g.done || !g.prize) return { kind: 'done', prizeCount: g.prizeCount, totalWon: g.totalWon, onlyImplicit: g.onlyImplicit }
  const unit = unitOf(ev)
  if (g.quota == null) return { kind: 'quick', won: g.won, left: g.eligibleCount, unit }
  return { kind: 'prize', index: g.prizeIndex, count: g.prizeCount, prize: g.prize, won: g.won, quota: g.quota, left: g.eligibleCount, unit }
}

/**
 * @typedef {object} RevealInfo 一次揭曉要播報什麼（字由 use-host-text.ts 組）
 * @property {'none' | 'replacement' | 'many' | 'one' | 'quick'} kind
 *   replacement 不在場重抽補上；many 一次好幾位；one 某個獎的第幾位；quick 沒設獎項時的那一項
 * @property {Prize | null} prize
 * @property {number} slot 第幾位（one）
 * @property {number} count 幾位（many）
 * @property {{ name: string, extra: string }[]} people 名字與旁邊顯示的欄（部門…）
 * @property {string | null} absent 不在場那位的名字（replacement）
 */

/**
 * @param {DrawEvent} ev
 * @param {readonly DrawRecord[]} recs 這次抽出或補上的人
 * @param {string | null} [replacementOf] 不在場那位的名字
 * @returns {RevealInfo}
 */
export function revealInfo(ev, recs, replacementOf = null) {
  const sorted = [...(recs || [])].sort((a, b) => a.slot - b.slot)
  const prize = sorted.length ? draw.prizeById(ev, sorted[0].prizeId) : null
  const people = sorted.map((r) => ({ name: r.name, extra: draw.extraText(ev, r) }))
  const base = { prize, slot: sorted[0]?.slot ?? 0, count: sorted.length, people, absent: replacementOf ?? null }
  if (!sorted.length) return { ...base, kind: 'none' }
  if (replacementOf) return { ...base, kind: 'replacement' }
  if (sorted.length > 1) return { ...base, kind: 'many' }
  return { ...base, kind: prize && !prize.implicit ? 'one' : 'quick' }
}

/** 插入加碼獎的名額：1 到 999 的整數，其他回 null @param {unknown} value */
export function bonusQuota(value) {
  const s = String(value ?? '').trim()
  if (!/^\d+$/.test(s)) return null
  const n = Number(s)
  return n >= 1 && n <= 999 ? n : null
}

/** 加碼獎名額的 − ＋ 鈕：在 1 到 999 之間 @param {unknown} value @param {number} delta */
export function bumpQuota(value, delta) {
  const n = Math.floor(Number(value)) || 1
  return Math.max(1, Math.min(999, n + delta))
}

/**
 * 按「不在場，重抽」時預設選哪一個：同一場照上一次選的，第一次照設定（預設放回名單）。
 * 以前每次都回到「放回名單」：離職的人選過不放回，下一位又要重選，漏選就會再被抽到（2026-12-25）
 * @param {Pick<DrawEvent, 'log' | 'options'>} ev
 * @returns {boolean} true 放回名單
 */
export function lastPutBack(ev) {
  // 看紀錄的順序，不看時間：同一毫秒、電腦時鐘往回調都不會挑錯；撤銷會把那一筆拿掉
  for (let i = ev.log.length - 1; i >= 0; i--) {
    const a = ev.log[i]
    if (a.type === 'absent') return !!a.putBack
  }
  return !ev.options.absentExcluded
}
