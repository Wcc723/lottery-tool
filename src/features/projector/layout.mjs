// 投影畫面的純邏輯（原型 views/projector.js 第 26 到 113 行）：得獎者格子怎麼排、一次好幾位時的格子、
// 空白鍵現在做什麼、抽完之後停在揭曉還是等待。沒有 DOM、沒有顯示用的字（字在訊息檔 projector.*）。src/features/projector/layout.test.mjs。
// 畫面尺寸一律用 --u（1920 × 1080 時是 1px），直式螢幕（手機）另一套排法：portrait 參數。
// 揭曉、等待、全部抽完都是同一個淺色底（站長 2026-12-03「投影不要一下暗、一下亮」），原本深色畫面用的亮色表拿掉了。
import * as draw from '../../lib/draw.mjs'

/** @typedef {import('../../lib/draw.mjs').DrawEvent} DrawEvent */
/** @typedef {import('../../lib/draw.mjs').DrawRecord} DrawRecord */
/** @typedef {import('../../lib/draw.mjs').PrizeGroup} PrizeGroup */

/** 一次抽好幾位時最多畫幾格，其他的說「還有 N 位」 */
export const BATCH_MAX = 40

/** 投影的揭曉節奏（比主持台慢一點，全場看得到名字滾動） */
export const PROJECTOR_ROLL = Object.freeze({ ms: 2600, msMany: 2200, start: 150, step: 70, cap: 1000, tail: 200 })

/** 名額超過這個數，或不限名額，就改成照時間列出得獎者（不畫空格） */
export const SLOTS_MAX = 60
/** 照時間列的時候最多列幾位（最新的），其他的看結果 */
export const RECENT_MAX = 500

/**
 * @typedef {object} SlotLayout 揭曉畫面下方這個獎的得獎者
 * @property {'slots' | 'recent'} mode slots：每個名額一格（空的寫「待抽」）；recent：照時間列出得獎者（不限名額、名額太多）
 * @property {number} cols 一列幾格（名額比一列少時只畫名額那麼多格）
 * @property {number} track 格子寬度照幾欄算：橫式 4 欄、直式 2 欄，名字才放得下（站長 2026-12-03「文字寬度不夠」）
 * @property {'l' | 'm'} size 只有一列時用大格子
 * @property {number} max recent 時最多列幾位
 * 列太多時這一區自己捲動（ProjectorScreen 的 .lt-pj__slots），最新的那幾位自動捲進畫面
 */

/**
 * @param {number | null | undefined} quota
 * @param {boolean} [portrait]
 * @returns {SlotLayout}
 */
export function slotLayout(quota, portrait = false) {
  const track = portrait ? 2 : 4
  if (quota == null || quota < 1 || quota > SLOTS_MAX) return { mode: 'recent', cols: track, track, size: 'm', max: RECENT_MAX }
  const cols = Math.min(quota, track)
  return { mode: 'slots', cols, track, size: !portrait && quota <= track ? 'l' : 'm', max: quota }
}

/**
 * 等待畫面下方的獎項卡：一列幾張（多的換行，這一區自己捲動）
 * @param {number} count
 * @param {boolean} [portrait]
 * @returns {{ cols: number, track: number }}
 */
export function cardGrid(count, portrait = false) {
  const track = portrait ? 2 : 5
  return { cols: Math.max(1, Math.min(count, track)), track: portrait ? 2 : Math.max(Math.min(count, track), 4) }
}

/**
 * 一次抽出 k 位時的格子：cols 欄、rows 列、名字字級上限 maxU（--u 的倍數）、要不要放角色、格子要不要擠一點
 * @param {number} k
 * @param {boolean} [portrait]
 * @returns {{ cols: number, rows: number, maxU: number, mascot: boolean, dense: boolean }}
 */
export function batchLayout(k, portrait = false) {
  if (portrait) {
    const cols = k <= 1 ? 1 : 2
    const rows = Math.ceil(Math.min(k, BATCH_MAX) / cols)
    return { cols, rows, maxU: rows <= 1 ? 110 : rows <= 2 ? 84 : rows <= 4 ? 60 : 40, mascot: k <= 2, dense: rows >= 5 }
  }
  const cols = k <= 3 ? k : k <= 4 ? 2 : k <= 6 ? 3 : k <= 12 ? 4 : k <= 20 ? 5 : k <= 30 ? 6 : 8
  const rows = Math.ceil(Math.min(k, BATCH_MAX) / cols)
  const maxU = rows <= 1 ? (k <= 2 ? 150 : 120) : rows === 2 ? 110 : rows === 3 ? 80 : rows === 4 ? 56 : 40
  return { cols, rows, maxU, mascot: k <= 6, dense: rows >= 4 }
}

/**
 * 空白鍵（與角落的提示鈕）現在做什麼
 *   start：還沒開始（或主持台關著）：開始抽並抽第一位；draw：抽下一位；next：這個獎滿了，換下一個獎（draw.peekNext）；
 *   finish：沒有別的獎可以換了：換到「全部抽完」的畫面（主持台叫它「結束並看結果」）；none：沒有可以做的
 * fresh：這個獎還沒抽出人（提示寫「開始抽」不是「抽下一位」）
 * @param {DrawEvent | null | undefined} ev
 * @param {boolean} hostOpen
 * @returns {{ kind: 'start' | 'draw' | 'next' | 'finish' | 'none', fresh: boolean }}
 */
export function primaryFor(ev, hostOpen) {
  if (!ev || !hostOpen) {
    if (ev && draw.progress(ev).done) return { kind: 'none', fresh: false }
    return { kind: 'start', fresh: true }
  }
  const g = draw.progress(ev)
  if (g.done) return { kind: 'none', fresh: false }
  const short = !g.full && g.eligibleCount === 0
  if (g.full || short) {
    if (draw.peekNext(ev)) return { kind: 'next', fresh: false }
    if (g.implicit) return { kind: 'none', fresh: false }
    return { kind: 'finish', fresh: false }
  }
  return { kind: 'draw', fresh: g.won === 0 }
}

/**
 * 一個動作之後投影要停在哪個畫面；null 是不換
 * @param {{ action: string, records?: readonly unknown[] }} p use-session 的 changed 事件
 * @param {DrawEvent | null | undefined} ev
 * @returns {'reveal' | 'waiting' | null}
 */
export function kindAfter(p, ev) {
  if (!ev) return null
  const g = draw.progress(ev)
  if ((p.action === 'draw' || p.action === 'markAbsent') && p.records && p.records.length) return 'reveal'
  if (p.action === 'nextPrize' || p.action === 'selectPrize') return 'waiting'
  if (p.action === 'undo' || p.action === 'insertBonus') return !g.done && g.won > 0 ? 'reveal' : 'waiting'
  return null
}

/**
 * 等待畫面的獎項卡是不是按鈕：還沒開始（預覽，ev 是 null）、開獎中、還原的進度（有一場但主持台關著）都是；
 * 只有全部抽完而且主持台關著時不是
 * @param {DrawEvent | null | undefined} ev 進行中的那一場；還沒開始是 null
 * @param {boolean} hostOpen
 */
export function canPickCards(ev, hostOpen) {
  if (!ev) return true
  return hostOpen || !draw.progress(ev).done
}

/**
 * 點等待畫面的獎項卡要做什麼（站長 2026-12-03 第二輪「投影模式切換獎項時，不要直接抽，點擊「開始抽」要先切回頁面」）：
 * 一律只換獎，停在那個獎的等待畫面，不抽；要按「開始抽」（空白鍵）才抽。
 *   start：還沒開始：先開始這一場（不抽），再改抽這個獎
 *   resume：有一場但主持台關著：打開主持台（不抽），再改抽這個獎
 *   select：開獎中：直接改抽這個獎
 *   none：不能選（目前的獎、名額滿了，或 canPickCards 是 false）
 * w 是那張卡（winnersByPrize 的一項；還沒開始時是用現在的設定算的，w.index 對得到開始後那一場的同一個獎）
 * @param {DrawEvent | null | undefined} ev 進行中的那一場；還沒開始是 null
 * @param {boolean} hostOpen
 * @param {Pick<PrizeGroup, 'selectable'>} w
 * @returns {'start' | 'resume' | 'select' | 'none'}
 */
export function pickAction(ev, hostOpen, w) {
  if (!w.selectable || !canPickCards(ev, hostOpen)) return 'none'
  if (!ev) return 'start'
  return hostOpen ? 'select' : 'resume'
}

/**
 * 現在畫哪一個畫面：done 全部抽完（深色）、reveal 揭曉（淺色）、waiting 等待（深色）
 * @param {DrawEvent} ev
 * @param {'closed' | 'reveal' | 'waiting'} wanted session.ui.projector
 * @param {boolean} rolling 揭曉動畫進行中
 * @param {boolean} hasBatch 目前的獎有人得獎
 * @returns {'reveal' | 'waiting' | 'done'}
 */
export function screenKind(ev, wanted, rolling, hasBatch) {
  if (draw.progress(ev).done) return 'done'
  if (wanted === 'reveal' && (rolling || hasBatch)) return 'reveal'
  return 'waiting'
}

/**
 * @typedef {'doneFull' | 'donePartial' | 'doneOpen' | 'currentFresh' | 'currentFreshOpen' | 'currentGoing' | 'currentGoingOpen' | 'upcoming' | 'upcomingOpen'} CardStatusKey
 */

/**
 * 等待畫面獎項卡的狀態（字是訊息檔 projector.order.status.<key>）。還沒輪到但已經抽過幾位的（改抽別的獎之前抽的）跟換過的一樣寫抽了幾位
 * @param {PrizeGroup} w
 * @returns {{ key: CardStatusKey, won: number, quota: number | null, done: boolean, next: boolean }}
 */
export function cardStatus(w) {
  const { won, quota } = w
  const open = quota == null
  /** @type {CardStatusKey} */
  let key
  if (w.state === 'done') key = !open && won >= /** @type {number} */ (quota) ? 'doneFull' : open ? 'doneOpen' : 'donePartial'
  else if (w.state === 'current') key = won === 0 ? (open ? 'currentFreshOpen' : 'currentFresh') : (open ? 'currentGoingOpen' : 'currentGoing')
  else if (won > 0) key = open ? 'doneOpen' : 'donePartial'
  else key = open ? 'upcomingOpen' : 'upcoming'
  return { key, won, quota, done: w.state === 'done', next: w.state === 'current' }
}

/**
 * 「特別獎（老闆加碼）」拆成 ['特別獎', '（老闆加碼）']，括號裡的字可以排小一點（照 ProjectorWaiting 設計稿）
 * @param {unknown} name
 * @returns {[string, string]}
 */
export function splitParen(name) {
  const s = String(name ?? '')
  const m = /^(.*\S)\s*([（(][^（()）]*[)）])$/.exec(s)
  return m ? [m[1], m[2]] : [s, '']
}

/**
 * 不限名額或名額太多時照時間列出得獎者（最新的 max 位）：照時間，同一次照位置；hide 是揭曉動畫還沒停的那幾筆
 * @param {readonly DrawRecord[]} records 這個獎的紀錄（含不在場的）
 * @param {number} max
 * @param {ReadonlySet<string>} [hide]
 * @returns {DrawRecord[]}
 */
export function recentWinners(records, max, hide = new Set()) {
  return records
    .filter((r) => r.status === 'won' && !hide.has(r.id))
    .sort((a, b) => (a.at < b.at ? -1 : a.at > b.at ? 1 : a.slot - b.slot))
    .slice(-max)
}

/**
 * 每個名額一格：已經有人的放那筆紀錄，滾動中的那幾格是 pending（寫「抽獎中」）
 * @param {number} quota
 * @param {readonly DrawRecord[]} records 這個獎的紀錄（含不在場的）
 * @param {ReadonlySet<string>} [hide] 揭曉動畫還沒停的那幾筆
 * @returns {{ slot: number, record: DrawRecord | null, pending: boolean }[]}
 */
export function slotItems(quota, records, hide = new Set()) {
  /** @type {Map<number, DrawRecord>} */
  const bySlot = new Map()
  /** @type {Set<number>} */
  const pending = new Set()
  for (const r of records) {
    if (r.status !== 'won') continue
    if (hide.has(r.id)) pending.add(r.slot)
    else bySlot.set(r.slot, r)
  }
  return Array.from({ length: Math.max(0, quota) }, (_, i) => {
    const slot = i + 1
    return { slot, record: bySlot.get(slot) ?? null, pending: pending.has(slot) }
  })
}
