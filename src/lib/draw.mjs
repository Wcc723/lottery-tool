// 抽獎引擎（原型 core/draw.js 移植）：多獎項依序開獎、不重複得獎、不在場重抽、插入加碼獎、換下一個獎項、直接改抽某個獎、撤銷。沒有 DOM。
// 一場開獎是一個純 JSON 的事件物件，可以存進 localStorage 再還原（features/lottery/use-session.ts）。src/lib/draw.test.mjs。
//
// 事件裡不放顯示用的字（原型存了「抽籤」「人」「姓名」，換語系就錯）：
//   - 獎項名稱是使用者打的字。沒命名的獎、沒設獎項時的那一項、沒命名的加碼獎都存空字串加旗標（implicit、bonus），
//     顯示時一律用 prizeName(prize, strings)
//   - unit 存 key：'person'（名單、留言）或 'number'（號碼）；mode 是 'list' | 'numbers' | 'comments'
//   - nameLabel 是名單表頭裡名字那一欄的字（使用者的資料），沒有表頭就是 null，CSV 改用 strings.csv.name(mode)
//   - 撤銷回傳結構化的 UndoInfo，文字由呼叫端組（use-session.ts 的 undoText）
// CSV 列（exportRows）與複製用的文字（resultText）吃呼叫端給的 DrawStrings（從訊息檔組，use-session.ts 的 strings 就是一份）。
//
// 規則：開了不重複得獎，得過獎的人之後不會再被抽到；不在場的人這個獎不會再被抽到；不放回（putBack: false）整場都不會再被抽到，
// 放回名單（putBack: true）之後的獎還能抽。撤銷保留最近 100 步。一萬人也是瞬間抽完。
// 開獎順序（站長 2026-12-03「可以點開獎順序直接切換要抽哪一個獎」）：獎項的排列不會變，index 指向目前的獎，可以是任何一項。
//   - nextPrize 把目前的獎記進 closed（換過的獎），往後找第一個還沒完成的獎（名額滿了或在 closed 裡的算完成），找到最後再從頭找
//   - selectPrize 直接改抽某個獎（名額滿了的不行）；從正常順序跳出去時記下 resumeId（原本輪到的那個獎），
//     抽完指定的獎、按下一個獎項時回到 resumeId 那裡接著照順序（指定的獎後面緊接著插入的加碼獎先抽）
//   - 2026-12-03 以前存的事件沒有 closed、resumeId：照當時的規則，目前之前的獎都算換過了（closedIds）
// 同一個人可以有好幾筆（貼上留言每則各算：c-amy、c-amy#2）：personKey 相同的算同一個人，不重複得獎、不在場、不放回都看人不看筆，
// 一次按鈕不會抽出同一個人的兩筆，progress().eligibleCount 在不重複得獎時算人數。
//
// 介面只透過 use-session.ts 的動作改事件（才會觸發 changed 事件與保存）；查詢可以直接對 session.event 呼叫。
import * as rng from './rng.mjs'
import { PALETTE_ORDER, nextTone } from './palette.mjs'
import { fmtDateTime } from './format.mjs'
import { isPlaceOrBirth, isPrivateLabel } from './private-column.mjs'
import { shownNames, tellApart } from './shown-name.mjs'

/** @typedef {import('./names.mjs').Person} Person */
/** @typedef {import('./palette.mjs').ToneKey} ToneKey */
/** @typedef {'person' | 'number'} Unit 'person'：名單、留言（還剩幾人）；'number'：號碼 1 到 N（還剩幾個號碼） */
/** @typedef {'list' | 'numbers' | 'comments'} DrawMode */

/**
 * @typedef {object} Prize
 * @property {string} id
 * @property {string} name 使用者打的名稱；空字串時顯示用 prizeName()
 * @property {number | null} quota 名額；null 是不限（沒設獎項時的那一項）
 * @property {string} color 色票的 key（lib/palette.mjs）
 * @property {boolean} bonus 開獎中插入的加碼獎
 * @property {boolean} implicit 沒設獎項時自動產生的那一項
 */

/**
 * @typedef {object} PrizeInput 設定畫面的獎項（create 會整理成 Prize）
 * @property {string} [id]
 * @property {string} [name]
 * @property {number | string | null} [quota]
 * @property {string} [color]
 * @property {boolean} [bonus]
 */

/**
 * @typedef {object} DrawRecord 抽出的一筆
 * @property {string} id d1、d2…
 * @property {string} prizeId
 * @property {string} personId
 * @property {string} personKey 同一個人的 key（personKey()）
 * @property {string} name
 * @property {Record<string, string>} extra
 * @property {string} at ISO 時間
 * @property {'won' | 'absent'} status
 * @property {number} slot 這個獎的第幾位（1 起算）；重抽補上的人接不在場那個人的位置
 * @property {number} batch 同一次按鈕抽出的同一個號碼
 * @property {string} [replaces] 補上的是哪一筆（不在場的那筆的 id）
 * @property {string} [replacedBy] 不在場的這筆由哪一筆補上
 * @property {boolean} [putBack] 不在場時：true 放回名單、false 不放回
 * @property {string} [absentAt]
 */

/**
 * @typedef {{ type: 'draw', at: string, prizeId: string, ids: string[] }
 *   | { type: 'absent', at: string, drawId: string, replacementId: string | null, putBack: boolean }
 *   | { type: 'bonus', at: string, prizeId: string, position: number }
 *   | { type: 'next', at: string, from: number, to: number }
 *   | { type: 'select', at: string, prizeId: string, from: number, to: number }} LogEntry
 */

/**
 * @typedef {object} UndoSnapshot
 * @property {number} index
 * @property {Prize[]} prizes
 * @property {DrawRecord[]} records
 * @property {string[]} absentIds
 * @property {number} seq
 * @property {number} batchSeq
 * @property {number} bonusSeq
 * @property {number} logLength
 * @property {string[]} [closed]
 * @property {string | null} [resumeId]
 */

/**
 * @typedef {object} DrawEvent 一場開獎（純 JSON）
 * @property {1} v
 * @property {string} title 活動名稱（投影畫面上方）
 * @property {DrawMode | null} mode
 * @property {Unit} unit
 * @property {string | null} nameLabel 名單表頭裡名字那一欄的字；沒有表頭是 null
 * @property {string | null} showLabel 名字旁邊要顯示哪一欄（部門…）；null 是不顯示
 * @property {1} [shown] showLabel 已經照「電話預設不顯示」看過（features/lottery/session.mjs 的 settled）
 * @property {string} createdAt
 * @property {Person[]} people 開始時的名單快照（之後改設定不影響這一場）
 * @property {Prize[]} prizes 照開獎順序（切換獎項不會改排列）
 * @property {{ noRepeat: boolean, absentExcluded: boolean }} options
 * @property {number} index 目前是第幾個獎（0 起算，可以是任何一項）；等於 prizes.length 是都抽完了
 * @property {string[]} [closed] 換過的獎（nextPrize 離開時記下，名額沒滿也算完成）；沒有這個欄位是舊的存檔，見 closedIds
 * @property {string | null} [resumeId] 用 selectPrize 跳出正常順序時原本輪到的獎；沒跳出去是 null
 * @property {DrawRecord[]} records
 * @property {string[]} absentIds 不放回的人（person key）
 * @property {LogEntry[]} log
 * @property {number} seq
 * @property {number} batchSeq
 * @property {number} bonusSeq
 * @property {UndoSnapshot[]} undoStack
 */

/**
 * @typedef {object} CreateConfig
 * @property {string} [title]
 * @property {readonly Person[]} [people]
 * @property {readonly PrizeInput[]} [prizes] 空的：自動產生一項不限名額的 implicit 獎
 * @property {{ noRepeat?: boolean, absentExcluded?: boolean }} [options] noRepeat 預設 true、absentExcluded 預設 false（不在場預設放回名單）
 * @property {Unit} [unit] 預設 'person'
 * @property {string | null} [nameLabel]
 * @property {string | null} [showLabel]
 * @property {DrawMode | null} [mode]
 */

/**
 * @typedef {object} Progress
 * @property {number} prizeIndex 第幾項（1 起算）；都抽完了是 prizeCount
 * @property {number} prizeCount
 * @property {Prize | null} prize 目前的獎；都抽完了是 null
 * @property {number} won 目前的獎抽出幾位
 * @property {number | null} quota
 * @property {number | null} remainingQuota null 是不限
 * @property {boolean} full 目前的獎名額滿了
 * @property {number} eligibleCount 還能抽的人數（不重複得獎時算人，不算筆數）
 * @property {boolean} done 全部抽完了
 * @property {boolean} implicit 目前是沒設獎項時的那一項
 * @property {boolean} onlyImplicit 整場只有沒設獎項時的那一項（抽完了也是 true）：結束畫面的總結不提獎項
 * @property {number} totalWon
 * @property {number | null} totalQuota null 是有不限名額的獎
 * @property {Unit} unit
 */

/**
 * @typedef {object} PrizeGroup winnersByPrize 的一項
 * @property {Prize} prize
 * @property {number} index
 * @property {DrawRecord[]} records 照時間，含不在場的
 * @property {number} won
 * @property {number | null} quota
 * @property {boolean} full
 * @property {'done' | 'current' | 'upcoming'} state done：名額滿了或換過了（不是目前的獎）；current：目前的獎；upcoming：還沒完成
 * @property {boolean} selectable 可以用 selectPrize 直接改抽（不是目前的獎、名額沒滿）
 */

/**
 * 撤銷的說明（結構化，文字由呼叫端組）。prize 是當下的獎項物件，顯示名稱用 prizeName()
 * @typedef {{ type: 'draw', prize: Prize | null, names: string[], unit: Unit }
 *   | { type: 'absent', name: string }
 *   | { type: 'bonus', prize: Prize | null }
 *   | { type: 'next', prize: Prize | null }
 *   | { type: 'select', prize: Prize | null, from: Prize | null }
 *   | { type: 'unknown' }} UndoInfo
 *   next 的 prize 是撤銷後回到的獎；select 的 prize 是改抽的獎，from 是撤銷後回到的獎（都抽完了是 null）
 */

/**
 * @typedef {object} PrizeNames 獎項沒有名稱時顯示的字
 * @property {string} untitledPrize 使用者沒打名稱的獎：「未命名獎項」
 * @property {string} quickPrize 沒設獎項時的那一項：「抽籤」
 * @property {string} bonusPrize 沒命名的加碼獎：「加碼獎」
 */

/**
 * @typedef {object} CsvStrings exportRows 的表頭與狀態
 * @property {string} prize 「獎項」
 * @property {string} slot 「順序」
 * @property {(mode: DrawMode | null) => string} name 名字欄的表頭（名單沒表頭時）：名單「姓名」、號碼「號碼」、留言「帳號」
 * @property {string} time 「時間」
 * @property {string} status 「狀態」
 * @property {string} note 「備註」
 * @property {string} won 「得獎」
 * @property {string} absent 「不在場」
 * @property {(p: { replacement: string | null, putBack: boolean }) => string} absentNote 「不在場，由「用戶 B」補上；放回名單」，replacement 是 null 表示沒人補上
 * @property {(p: { name: string }) => string} replacesNote 「重抽，補「用戶 A」」
 */

/**
 * @typedef {object} TextStrings resultText（複製得獎名單）的字
 * @property {(p: { title: string }) => string} title 「年終抽獎 得獎名單」
 * @property {(p: { prize: string, list: string }) => string} line 「參加獎：用戶 A、用戶 B」
 * @property {string} quick 沒設獎項時那一行的開頭：「抽出」
 * @property {(p: { name: string, extra: string }) => string} withExtra 「用戶 A（部門 1）」
 * @property {string} separator 名字之間：「、」、「, 」
 */

/** @typedef {PrizeNames & { csv: CsvStrings, text: TextStrings }} DrawStrings */

export const UNDO_LIMIT = 100

const nowISO = () => new Date().toISOString()
/** @template {object} T @param {T | null | undefined} o @returns {T} */
const copyObj = (o) => /** @type {T} */ ({ ...(o ?? {}) })

/**
 * @param {PrizeInput | null | undefined} p
 * @param {number} i
 * @param {Record<string, boolean>} usedIds
 * @returns {Prize}
 */
function normalizePrize(p, i, usedIds) {
  let id = p && p.id != null && String(p.id) !== '' ? String(p.id) : `p${i + 1}`
  const base = id
  let k = 2
  while (usedIds[id]) { id = `${base}-${k}`; k++ }
  usedIds[id] = true
  const quota = p && p.quota != null && p.quota !== '' ? Math.max(0, Math.floor(Number(p.quota) || 0)) : null
  return {
    id,
    name: String(p?.name ?? '').trim(),
    quota,
    color: p?.color || PALETTE_ORDER[i % PALETTE_ORDER.length],
    bonus: !!p?.bonus,
    implicit: false,
  }
}

/**
 * 這筆屬於誰：有 p.key 用 key，否則是 id 去掉結尾的 #<n>（c-amy#2 → c-amy）
 * @param {{ id?: unknown, key?: unknown } | null | undefined} p
 * @returns {string}
 */
export function personKey(p) {
  if (!p) return ''
  if (p.key != null && String(p.key) !== '') return String(p.key)
  return String(p.id ?? '').replace(/#\d+$/, '')
}
/** @param {DrawRecord} r */
const recordKey = (r) => (r.personKey != null ? r.personKey : String(r.personId).replace(/#\d+$/, ''))

/**
 * 新的一場
 * @param {CreateConfig} [cfg]
 * @returns {DrawEvent}
 */
export function create(cfg = {}) {
  /** @type {Record<string, boolean>} */
  const usedPeople = Object.create(null)
  const people = (cfg.people ?? []).map((p, i) => {
    let id = p && p.id != null ? String(p.id) : `x${i + 1}`
    const base = id
    let k = 2
    while (usedPeople[id]) { id = `${base}#${k}`; k++ }
    usedPeople[id] = true
    /** @type {Person} */
    const person = { id, name: String(p?.name ?? ''), extra: copyObj(p?.extra) }
    if (p && p.key != null && String(p.key) !== '') person.key = String(p.key)
    return person
  })
  /** @type {Record<string, boolean>} */
  const usedIds = Object.create(null)
  let prizes = (cfg.prizes ?? []).map((p, i) => normalizePrize(p, i, usedIds))
  if (!prizes.length) prizes = [{ id: 'quick', name: '', quota: null, color: 'blue', bonus: false, implicit: true }]
  const o = cfg.options ?? {}
  return {
    v: 1,
    title: String(cfg.title ?? ''),
    mode: cfg.mode ?? null,
    unit: cfg.unit === 'number' ? 'number' : 'person',
    nameLabel: cfg.nameLabel || null,
    showLabel: cfg.showLabel || null,
    createdAt: nowISO(),
    people,
    prizes,
    options: { noRepeat: o.noRepeat !== false, absentExcluded: !!o.absentExcluded },
    index: 0,
    closed: [],
    resumeId: null,
    records: [],
    absentIds: [],
    log: [],
    seq: 0,
    batchSeq: 0,
    bonusSeq: 0,
    undoStack: [],
  }
}

// ── 查詢 ─────────────────────────────────────────────────────────────

/**
 * 獎項顯示的名稱：使用者打的字；空白時依種類用 strings 的字
 * @param {Prize | null | undefined} prize
 * @param {PrizeNames} strings
 */
export function prizeName(prize, strings) {
  if (!prize) return ''
  if (prize.name) return prize.name
  if (prize.implicit) return strings.quickPrize
  return prize.bonus ? strings.bonusPrize : strings.untitledPrize
}

/**
 * 整場只有沒設獎項時自動產生的那一項（插了加碼獎就不是）：抽完了的總結寫「共抽出 N 名」，不寫「1 個獎項」
 * @param {DrawEvent} ev
 */
export const onlyImplicit = (ev) => ev.prizes.length === 1 && !!ev.prizes[0].implicit

/** 目前的獎；都抽完了是 null @param {DrawEvent | null | undefined} ev @returns {Prize | null} */
export const current = (ev) => (ev && ev.prizes[ev.index]) || null
/** @param {DrawEvent} ev @param {string} id @returns {Prize | null} */
export const prizeById = (ev, id) => ev.prizes.find((p) => p.id === id) ?? null
/** @param {DrawEvent} ev @param {string} id @returns {DrawRecord | null} */
export const findRecord = (ev, id) => ev.records.find((r) => r.id === id) ?? null
/** 這個獎的紀錄（照時間，含不在場的） @param {DrawEvent} ev @param {string} prizeId */
export const recordsOf = (ev, prizeId) => ev.records.filter((r) => r.prizeId === prizeId)
/** @param {DrawEvent} ev @param {string} prizeId */
function wonCount(ev, prizeId) {
  let n = 0
  for (const r of ev.records) if (r.prizeId === prizeId && r.status === 'won') n++
  return n
}

/**
 * 換過的獎（prize id）。舊的存檔沒有 closed：照當時只能往後換的規則，目前之前的獎都算換過了
 * @param {Pick<DrawEvent, 'closed' | 'prizes' | 'index'>} ev
 * @returns {string[]}
 */
function closedIds(ev) {
  return Array.isArray(ev.closed) ? ev.closed : ev.prizes.slice(0, Math.min(ev.index, ev.prizes.length)).map((p) => p.id)
}
/** 名額滿了 @param {DrawEvent} ev @param {Prize} p */
const isFull = (ev, p) => p.quota != null && wonCount(ev, p.id) >= p.quota
/** 完成了：名額滿了，或換過了 @param {DrawEvent} ev @param {Prize} p */
const isDone = (ev, p) => isFull(ev, p) || closedIds(ev).includes(p.id)

/**
 * 換下一個獎時會到第幾項（不改事件）；都完成了回 prizes.length。
 * 從 resumeId（跳出正常順序前輪到的獎）或目前的下一項開始往後找第一個沒完成的，找到最後再從頭找；目前的獎不算。
 * 跳出正常順序時，緊接在目前的獎後面的加碼獎先抽（插加碼獎時說「這個獎抽完就輪到它」）
 * @param {DrawEvent} ev
 * @returns {number}
 */
function nextIndex(ev) {
  const n = ev.prizes.length
  const from = ev.index
  const open = (/** @type {number} */ i) => i !== from && !isDone(ev, ev.prizes[i])
  let start = from + 1
  if (ev.resumeId != null) {
    const after = ev.prizes[from + 1]
    if (after && after.bonus && open(from + 1)) return from + 1
    const r = ev.prizes.findIndex((p) => p.id === ev.resumeId)
    if (r >= 0) start = r
  }
  for (let k = 0; k < n; k++) {
    const i = (start + k) % n
    if (open(i)) return i
  }
  return n
}

/**
 * 按「下一個獎項」會換到哪個獎（不改事件）；都抽完了、或沒有別的獎可以換（這是最後一個）回 null
 * @param {DrawEvent | null | undefined} ev
 * @returns {Prize | null}
 */
export function peekNext(ev) {
  if (!ev || ev.index >= ev.prizes.length) return null
  return ev.prizes[nextIndex(ev)] ?? null
}

/**
 * 這個獎可以直接改抽：有這個獎、不是目前的獎、名額沒滿（換過但沒抽滿的可以回去抽）
 * @param {DrawEvent | null | undefined} ev
 * @param {string} prizeId
 */
export function canSelect(ev, prizeId) {
  if (!ev) return false
  const i = ev.prizes.findIndex((p) => p.id === prizeId)
  return i >= 0 && i !== ev.index && !isFull(ev, ev.prizes[i])
}

/**
 * 不能抽的人（person key）：不放回的、開了不重複得獎時得過獎的、這個獎不在場的。prizeId 是 null：之後任何一個獎
 * @param {DrawEvent} ev
 * @param {string | null} prizeId
 */
function excludedSet(ev, prizeId) {
  // absentIds 存的是 person key，直接比。舊存檔可能存成筆的 id（c-amy#2），名單裡沒有這個 key 才去掉結尾；
  // 一律去掉的話，帳號本來就叫「小明 #2」的人擋不住，還會擋到「小明」（2026-12-25）
  const ids = ev.absentIds.map(String)
  const keys = ids.some((id) => /#\d+$/.test(id)) ? new Set(ev.people.map(personKey)) : null
  const s = new Set(ids.map((id) => (!keys || keys.has(id) ? id : id.replace(/#\d+$/, ''))))
  for (const r of ev.records) {
    if (r.status === 'won' && ev.options.noRepeat) s.add(recordKey(r))
    if (r.status === 'absent' && prizeId != null && r.prizeId === prizeId) s.add(recordKey(r))
  }
  return s
}

/**
 * 這個獎還能抽的名單（筆）
 * @param {DrawEvent} ev
 * @param {string | null} prizeId
 * @returns {Person[]}
 */
export function pool(ev, prizeId) {
  const ex = excludedSet(ev, prizeId)
  return ev.people.filter((p) => !ex.has(personKey(p)))
}

/** @param {readonly Person[]} list */
function hasSharedKeys(list) {
  const seen = new Set()
  for (const p of list) {
    const k = personKey(p)
    if (seen.has(k)) return true
    seen.add(k)
  }
  return false
}

/**
 * 抽 n 筆，一次最多每個人一筆（不管有沒有開不重複得獎）：先平均選一筆，再把這個人的其他筆拿掉，所以筆數多的人機會比較大
 * @param {readonly Person[]} list
 * @param {number} n
 * @returns {Person[]}
 */
function sampleByKey(list, n) {
  if (!hasSharedKeys(list)) return rng.sample(list, n)
  let left = list.slice()
  /** @type {Person[]} */
  const out = []
  while (out.length < n && left.length) {
    const pick = left[rng.int(left.length)]
    out.push(pick)
    const k = personKey(pick)
    left = left.filter((p) => personKey(p) !== k)
  }
  return out
}

/** @param {readonly Person[]} list */
const distinctKeys = (list) => new Set(list.map(personKey)).size
/** 「還剩 N 人可抽」：不重複得獎時算人，不算筆 @param {DrawEvent} ev @param {readonly Person[]} list */
const countLeft = (ev, list) => (ev.options.noRepeat ? distinctKeys(list) : list.length)

/** 目前的獎還能抽的名單 @param {DrawEvent} ev */
export function eligible(ev) {
  const p = current(ev)
  return pool(ev, p ? p.id : null)
}

/** @param {DrawEvent} ev */
function totals(ev) {
  let won = 0
  let quota = 0
  let unlimited = false
  for (const p of ev.prizes) {
    won += wonCount(ev, p.id)
    if (p.quota == null) unlimited = true
    else quota += p.quota
  }
  return { won, quota: unlimited ? null : quota }
}

/**
 * 目前的進度（主持台的進度列：第 2 項／共 5 項 · 三獎 2／5 名 · 還剩 106 人可抽）
 * @param {DrawEvent} ev
 * @returns {Progress}
 */
export function progress(ev) {
  const p = current(ev)
  const t = totals(ev)
  const base = { prizeCount: ev.prizes.length, onlyImplicit: onlyImplicit(ev), totalWon: t.won, totalQuota: t.quota, unit: ev.unit }
  if (!p) {
    return { ...base, prizeIndex: ev.prizes.length, prize: null, won: 0, quota: 0, remainingQuota: 0, full: true,
      eligibleCount: countLeft(ev, pool(ev, null)), done: true, implicit: false }
  }
  const won = wonCount(ev, p.id)
  return {
    ...base,
    prizeIndex: ev.index + 1,
    prize: p,
    won,
    quota: p.quota,
    remainingQuota: p.quota == null ? null : Math.max(0, p.quota - won),
    full: p.quota != null && won >= p.quota,
    eligibleCount: countLeft(ev, pool(ev, p.id)),
    done: false,
    implicit: !!p.implicit,
  }
}

/**
 * 每個獎一項，照開獎順序
 * @param {DrawEvent} ev
 * @returns {PrizeGroup[]}
 */
export function winnersByPrize(ev) {
  const closed = closedIds(ev)
  return ev.prizes.map((p, i) => {
    const records = recordsOf(ev, p.id)
    const won = records.filter((r) => r.status === 'won').length
    const full = p.quota != null && won >= p.quota
    return {
      prize: p, index: i, records, won, quota: p.quota, full,
      state: i === ev.index ? 'current' : full || closed.includes(p.id) ? 'done' : 'upcoming',
      selectable: i !== ev.index && !full,
    }
  })
}

/** 名字旁邊要顯示的那一欄（部門…）；沒有就是 '' @param {DrawEvent} ev @param {DrawRecord | Person | null | undefined} rec */
export function extraText(ev, rec) {
  if (!rec || !ev.showLabel) return ''
  return (rec.extra && rec.extra[ev.showLabel]) || ''
}

/** 每一份名單、顯示哪一欄算一次就好 @type {WeakMap<readonly Person[], Map<string, Map<string, string>>>} */
const shownBy = new WeakMap()
/** 每個人（id）在畫面上怎麼寫 @param {DrawEvent} ev @returns {Map<string, string>} */
function shownIn(ev) {
  const label = ev.showLabel || ''
  let by = shownBy.get(ev.people)
  if (!by) shownBy.set(ev.people, by = new Map())
  let map = by.get(label)
  if (map) return map
  by.set(label, map = new Map())
  const names = shownNames(ev.people.map((p) => p.name), ev.nameLabel)
  /** 看起來一樣的人 @type {Map<string, Person[]>} */
  const twins = new Map()
  for (const p of ev.people) {
    const name = names.get(p.name) ?? p.name, key = `${name}\n${p.extra?.[label] ?? ''}`, same = twins.get(key)
    map.set(p.id, name)
    if (same) same.push(p); else twins.set(key, [p])
  }
  const groups = [...twins.values()].filter((g) => g.length > 1)
  if (!groups.length) return map
  // 名字、顯示的那一欄都一樣，電話又藏起來了：現場分不出是哪一位
  const hidden = Object.keys(ev.people[0]?.extra ?? {}).filter((l) => l !== label && !isPlaceOrBirth(l) && isPrivateLabel(l, ev.people))
  if (hidden.length) for (const g of groups) tellApart(g.map((p) => hidden.map((l) => p.extra?.[l] ?? ''))).forEach((tail, i) => { if (tail) map?.set(g[i].id, `${map.get(g[i].id)} ${tail}`) })
  return map
}
/**
 * 名字在畫面上怎麼寫：跟電話、信箱、身分證字號寫在同一格的，只寫名字；同名、電話在另一欄又沒顯示的，加末三碼（lib/shown-name.mjs）。
 * 畫面、播報、複製的文字都用這個；存檔、匯出、比對是不是同一個人用原本的 name
 * @param {DrawEvent} ev
 * @param {{ name: string, id?: string, personId?: string } | null | undefined} who 名單上的人，或得獎紀錄
 */
export function nameText(ev, who) {
  const name = who?.name ?? ''
  if (ev.mode === 'numbers' || ev.mode === 'comments') return name
  // 紀錄的 id 是第幾筆得獎，personId 才是人
  return shownIn(ev).get(who?.personId ?? who?.id ?? '') ?? shownNames([name], ev.nameLabel).get(name) ?? name
}

/** 最後一步 @param {DrawEvent | null | undefined} ev @returns {LogEntry | null} */
export const lastAction = (ev) => (ev && ev.log.length ? ev.log[ev.log.length - 1] : null)

// ── 撤銷 ─────────────────────────────────────────────────────────────

/** 舊的存檔補上 closed、resumeId（改事件之前呼叫） @param {DrawEvent} ev */
function ensureOrder(ev) {
  if (!Array.isArray(ev.closed)) ev.closed = closedIds(ev).slice()
  if (typeof ev.resumeId !== 'string') ev.resumeId = null
}

/** @param {DrawEvent} ev */
function snapshot(ev) {
  ensureOrder(ev)
  ev.undoStack.push({
    index: ev.index,
    prizes: ev.prizes.map(copyObj),
    records: ev.records.map(copyObj),
    absentIds: ev.absentIds.slice(),
    seq: ev.seq,
    batchSeq: ev.batchSeq,
    bonusSeq: ev.bonusSeq,
    logLength: ev.log.length,
    closed: closedIds(ev).slice(),
    resumeId: ev.resumeId ?? null,
  })
  if (ev.undoStack.length > UNDO_LIMIT) ev.undoStack.splice(0, ev.undoStack.length - UNDO_LIMIT)
}

/**
 * 一步的說明（撤銷之前算，獎項與紀錄都還在）
 * @param {DrawEvent} ev
 * @param {LogEntry | undefined} entry
 * @returns {UndoInfo}
 */
function describe(ev, entry) {
  if (!entry) return { type: 'unknown' }
  if (entry.type === 'draw') {
    const p = prizeById(ev, entry.prizeId)
    const names = entry.ids.map((id) => nameText(ev, findRecord(ev, id)))
    return { type: 'draw', prize: p, names, unit: ev.unit }
  }
  if (entry.type === 'absent') return { type: 'absent', name: nameText(ev, findRecord(ev, entry.drawId)) }
  if (entry.type === 'bonus') return { type: 'bonus', prize: prizeById(ev, entry.prizeId) }
  if (entry.type === 'next') return { type: 'next', prize: ev.prizes[entry.from] ?? null }
  if (entry.type === 'select') return { type: 'select', prize: prizeById(ev, entry.prizeId), from: ev.prizes[entry.from] ?? null }
  return { type: 'unknown' }
}

/** @param {DrawEvent | null | undefined} ev */
export const canUndo = (ev) => !!(ev && ev.undoStack.length)

/** undo() 會撤銷什麼（不真的撤銷）；沒有可以撤銷的回 null @param {DrawEvent | null | undefined} ev @returns {UndoInfo | null} */
export function peekUndo(ev) {
  if (!ev || !canUndo(ev)) return null
  return describe(ev, ev.log[ev.undoStack[ev.undoStack.length - 1].logLength])
}

/**
 * 撤銷上一步（任何一種），回到完全一樣的狀態。回傳撤銷了什麼；沒有可以撤銷的回 null
 * @param {DrawEvent} ev
 * @returns {UndoInfo | null}
 */
export function undo(ev) {
  if (!canUndo(ev)) return null
  const s = ev.undoStack[ev.undoStack.length - 1]
  const info = describe(ev, ev.log[s.logLength])
  ev.undoStack.pop()
  ev.index = s.index
  ev.prizes = s.prizes
  ev.records = s.records
  ev.absentIds = s.absentIds
  ev.seq = s.seq
  ev.batchSeq = s.batchSeq
  ev.bonusSeq = s.bonusSeq
  ev.log.length = s.logLength
  ev.closed = Array.isArray(s.closed) ? s.closed : closedIds({ prizes: s.prizes, index: s.index })
  ev.resumeId = typeof s.resumeId === 'string' ? s.resumeId : null
  return info
}

// ── 改事件的動作 ─────────────────────────────────────────────────────

/** @param {DrawEvent} ev @param {Prize} prize @param {number} n */
function freeSlots(ev, prize, n) {
  const held = new Set()
  for (const r of ev.records) if (r.prizeId === prize.id && r.status === 'won') held.add(r.slot)
  /** @type {number[]} */
  const out = []
  for (let s = 1; out.length < n; s++) if (!held.has(s)) out.push(s)
  return out
}

/**
 * 目前的獎抽 count 位。不會超過剩下的名額或名單；不夠時回比較少的筆數（或 []）
 * @param {DrawEvent} ev
 * @param {number} [count] 預設 1
 * @returns {DrawRecord[]}
 */
export function drawNext(ev, count = 1) {
  const p = current(ev)
  if (!p) return []
  count = Math.max(1, Math.floor(Number(count) || 1))
  const room = p.quota == null ? Infinity : Math.max(0, p.quota - wonCount(ev, p.id))
  const pl = pool(ev, p.id)
  let n = Math.min(count, room, distinctKeys(pl))
  if (n <= 0) return []
  snapshot(ev)
  const picked = sampleByKey(pl, n)
  n = picked.length
  const slots = freeSlots(ev, p, n)
  const at = nowISO()
  const batch = ++ev.batchSeq
  /** @type {DrawRecord[]} */
  const recs = picked.map((person, i) => ({
    id: `d${++ev.seq}`, prizeId: p.id, personId: person.id, personKey: personKey(person), name: person.name,
    extra: copyObj(person.extra), at, status: 'won', slot: slots[i], batch,
  }))
  ev.records.push(...recs)
  ev.log.push({ type: 'draw', at, prizeId: p.id, ids: recs.map((r) => r.id) })
  return recs
}

/**
 * 得獎者不在場：標成不在場，預設同一個獎、同一個位置重抽一位
 * @param {DrawEvent} ev
 * @param {string} drawId 不在場的那筆紀錄
 * @param {{ putBack?: boolean, redraw?: boolean }} [opts] putBack 預設 !options.absentExcluded（true 放回名單、false 整場不再抽）；redraw 預設 true
 * @returns {{ absent: DrawRecord, replacement: DrawRecord | null } | null} 那筆不是得獎狀態時回 null；沒人可以補時 replacement 是 null
 */
export function markAbsent(ev, drawId, opts = {}) {
  let r = findRecord(ev, drawId)
  if (!r || r.status !== 'won') return null
  const putBack = opts.putBack != null ? !!opts.putBack : !ev.options.absentExcluded
  const redraw = opts.redraw !== false
  snapshot(ev)
  r = /** @type {DrawRecord} */ (findRecord(ev, drawId))
  const at = nowISO()
  r.status = 'absent'
  r.absentAt = at
  r.putBack = putBack
  const key = recordKey(r)
  if (!putBack && !ev.absentIds.includes(key)) ev.absentIds.push(key)
  /** @type {DrawRecord | null} */
  let replacement = null
  if (redraw) {
    const pl = pool(ev, r.prizeId)
    if (pl.length) {
      const person = pl[rng.int(pl.length)]
      replacement = {
        id: `d${++ev.seq}`, prizeId: r.prizeId, personId: person.id, personKey: personKey(person), name: person.name,
        extra: copyObj(person.extra), at, status: 'won', slot: r.slot, batch: ++ev.batchSeq, replaces: r.id,
      }
      r.replacedBy = replacement.id
      ev.records.push(replacement)
    }
  }
  ev.log.push({ type: 'absent', at, drawId: r.id, replacementId: replacement ? replacement.id : null, putBack })
  return { absent: r, replacement }
}

/**
 * 在目前的獎後面插入加碼獎（都抽完了就加在最後，變成目前的獎）
 * @param {DrawEvent} ev
 * @param {{ name?: string, quota?: number | string | null, color?: string }} [cfg] name 空白存 ''（顯示用 strings.bonusPrize）；quota 預設 1
 * @returns {Prize}
 */
export function insertBonus(ev, cfg = {}) {
  const name = String(cfg.name ?? '').trim()
  const quota = cfg.quota != null && cfg.quota !== '' ? Math.max(1, Math.floor(Number(cfg.quota) || 1)) : 1
  snapshot(ev)
  const color = cfg.color || nextTone(ev.prizes.map((p) => p.color))
  /** @type {Prize} */
  const prize = { id: `b${++ev.bonusSeq}`, name, quota, color, bonus: true, implicit: false }
  const at = Math.min(ev.index + 1, ev.prizes.length)
  ev.prizes.splice(at, 0, prize)
  ev.log.push({ type: 'bonus', at: nowISO(), prizeId: prize.id, position: at })
  return prize
}

/**
 * 換到下一個獎：目前的獎記成換過了（名額沒滿也算），照開獎順序往後找第一個沒完成的（peekNext）。
 * 用 selectPrize 跳出去的，回到原本輪到的獎接著抽。回傳新的目前獎項；都抽完了（或本來就抽完了）回 null
 * @param {DrawEvent} ev
 * @returns {Prize | null}
 */
export function nextPrize(ev) {
  if (ev.index >= ev.prizes.length) return null
  snapshot(ev)
  const from = ev.index
  const to = nextIndex(ev)
  const closed = /** @type {string[]} */ (ev.closed)
  const id = ev.prizes[from].id
  if (!closed.includes(id)) closed.push(id)
  // 跳出去之後先抽緊接在後面的加碼獎：還沒回到原本的順序，resumeId 留著
  const detourBonus = ev.resumeId != null && to === from + 1 && !!ev.prizes[to]?.bonus && ev.prizes[to].id !== ev.resumeId
  if (!detourBonus) ev.resumeId = null
  ev.index = to
  ev.log.push({ type: 'next', at: nowISO(), from, to })
  return current(ev)
}

/**
 * 直接改抽某個獎（點開獎順序的那一項）。名額滿了、找不到、本來就是目前的獎回 null（事件不動）。
 * 換過但沒抽滿的獎可以回去抽（從 closed 拿掉）。從正常順序跳出去時記下原本輪到的獎（resumeId），抽完這個獎按下一個獎項就回到那裡；
 * 跳回原本輪到的獎就算回到正常順序。都抽完了再改抽，抽完就結束
 * @param {DrawEvent} ev
 * @param {string} prizeId
 * @returns {Prize | null} 新的目前獎項
 */
export function selectPrize(ev, prizeId) {
  if (!canSelect(ev, prizeId)) return null
  snapshot(ev)
  const to = ev.prizes.findIndex((p) => p.id === prizeId)
  const from = ev.index
  const p = ev.prizes[to]
  const cur = current(ev)
  if (ev.resumeId == null && cur) ev.resumeId = cur.id
  if (ev.resumeId === p.id) ev.resumeId = null
  ev.closed = /** @type {string[]} */ (ev.closed).filter((id) => id !== p.id)
  ev.index = to
  ev.log.push({ type: 'select', at: nowISO(), prizeId: p.id, from, to })
  return p
}

// ── 匯出 ─────────────────────────────────────────────────────────────

/** 名單裡出現過的其他欄位，照出現順序 @param {DrawEvent} ev */
function extraLabels(ev) {
  /** @type {string[]} */
  const labels = []
  for (const p of ev.people) for (const k of Object.keys(p.extra ?? {})) if (!labels.includes(k)) labels.push(k)
  return labels
}

/**
 * CSV 的列：[表頭, …資料列]，交給 lib/csv.mjs 的 csvStringify。時間欄是 'YYYY-MM-DD HH:MM:SS'（本地時間）
 * 表頭：獎項、順序、名字（nameLabel 或 strings.csv.name(mode)）、名單的其他欄、時間、狀態、備註
 * @param {DrawEvent} ev
 * @param {DrawStrings} strings
 * @returns {(string | number)[][]}
 */
export function exportRows(ev, strings) {
  const c = strings.csv
  const labels = extraLabels(ev)
  /** @type {(string | number)[][]} */
  const rows = [[c.prize, c.slot, ev.nameLabel || c.name(ev.mode), ...labels, c.time, c.status, c.note]]
  for (const p of ev.prizes) {
    for (const r of recordsOf(ev, p.id)) {
      let note = ''
      if (r.status === 'absent') {
        const rep = r.replacedBy ? findRecord(ev, r.replacedBy) : null
        note = c.absentNote({ replacement: rep ? rep.name : null, putBack: !!r.putBack })
      } else if (r.replaces) {
        note = c.replacesNote({ name: findRecord(ev, r.replaces)?.name ?? '' })
      }
      rows.push([prizeName(p, strings), r.slot, r.name, ...labels.map((l) => (r.extra && r.extra[l]) || ''),
        fmtDateTime(r.at), r.status === 'won' ? c.won : c.absent, note])
    }
  }
  return rows
}

/**
 * 「複製得獎名單」的文字：第一行是活動名稱（有的話），之後一個獎一行，沒人得獎的獎不列
 * @param {DrawEvent} ev
 * @param {DrawStrings} strings
 * @returns {string}
 */
export function resultText(ev, strings) {
  const s = strings.text
  /** @type {string[]} */
  const lines = []
  if (ev.title) lines.push(s.title({ title: ev.title }))
  for (const g of winnersByPrize(ev)) {
    const names = g.records.filter((r) => r.status === 'won').map((r) => {
      const x = extraText(ev, r)
      return x ? s.withExtra({ name: nameText(ev, r), extra: x }) : nameText(ev, r)
    })
    if (!names.length) continue
    lines.push(s.line({ prize: g.prize.implicit && !g.prize.name ? s.quick : prizeName(g.prize, strings), list: names.join(s.separator) }))
  }
  return lines.join('\n')
}

// ── 保存與還原 ───────────────────────────────────────────────────────

/**
 * 存檔裡的一步撤銷：跟 UndoSnapshot 一樣，只是不存整份 records。撤銷紀錄都是現在這場的「之前」，得獎紀錄只會往後加，
 * 所以記「那時有幾筆」（count）加上跟現在不一樣的那幾筆（changed，例如後來標成不在場的）就能還原
 * @typedef {Omit<UndoSnapshot, 'records'> & { count: number, changed: [number, DrawRecord][] }} SavedUndo
 */
/** 存檔裡的一場：undoStack 是空的，撤銷紀錄在 undo @typedef {DrawEvent & { undo?: SavedUndo[] }} SavedEvent */

/** 同一筆而且沒被改過（extra 跟著 personId，不用比） @param {DrawRecord | undefined} a @param {DrawRecord} b */
const sameRecord = (a, b) => !!a && a.id === b.id && a.personId === b.personId && a.name === b.name && a.prizeId === b.prizeId && a.at === b.at
  && a.status === b.status && a.slot === b.slot && a.batch === b.batch && a.replaces === b.replaces && a.replacedBy === b.replacedBy
  && a.putBack === b.putBack && a.absentAt === b.absentAt

/**
 * 可以 JSON.stringify 的副本，存 localStorage 用；撤銷紀錄只留最近 undoLimit 步。讀回來先 isEvent 再 unpack。
 * 撤銷紀錄不重複存得獎名單（2026-12-24）：以前每一步都存整份，五千人名單抽到一千位時存檔就到 450 萬字元，
 * 超過瀏覽器的上限（Chrome 約 520 萬、Safari 約 260 萬字元），重新整理會退回比較早的進度、抽過的人又抽得到。
 * undoStack 留空陣列：更早的程式讀到新的存檔也能用，只是不能撤銷重新整理以前的步驟
 * @param {DrawEvent} ev
 * @param {{ undoLimit?: number }} [opts]
 * @returns {SavedEvent}
 */
export function pack(ev, opts = {}) {
  const limit = opts.undoLimit ?? UNDO_LIMIT
  const steps = limit > 0 ? ev.undoStack.slice(-limit) : []
  const undo = steps.map(({ records, ...step }) => {
    /** @type {[number, DrawRecord][]} */
    const changed = []
    records.forEach((r, i) => { if (!sameRecord(ev.records[i], r)) changed.push([i, r]) })
    return { ...step, count: records.length, changed }
  })
  return JSON.parse(JSON.stringify({ ...ev, undoStack: [], undo }))
}

/**
 * pack 存的一場（先過 isEvent）→ 可以接著抽、可以撤銷的事件。2026-12-24 以前的存檔沒有 undo，undoStack 照用；
 * undo 壞掉時只丟掉撤銷紀錄，得獎名單照樣留著
 * @param {SavedEvent} saved
 * @returns {DrawEvent}
 */
export function unpack(saved) {
  const { undo, ...ev } = saved
  // undoStack 有東西：更早的程式接著抽過（它會把看不懂的 undo 原樣留著），undo 已經過期，照 undoStack
  if (!Array.isArray(undo) || ev.undoStack.length) return ev
  const ints = /** @type {const} */ (['index', 'seq', 'batchSeq', 'bonusSeq', 'logLength', 'count'])
  const ok = undo.every((s) => isObj(s) && ints.every((k) => Number.isInteger(s[k]) && s[k] >= 0) && Array.isArray(s.prizes) && Array.isArray(s.absentIds)
    && Array.isArray(s.changed) && s.changed.every((c) => Array.isArray(c) && Number.isInteger(c[0]) && isObj(c[1]))
    && s.count <= ev.records.length)
  if (!ok) return { ...ev, undoStack: [] }
  return {
    ...ev,
    undoStack: undo.map(({ count, changed, ...step }) => {
      const records = ev.records.slice(0, count).map(copyObj)
      for (const [i, r] of changed) if (i < count) records[i] = r
      return { ...step, records }
    }),
  }
}

const isObj = (/** @type {unknown} */ x) => !!x && typeof x === 'object' && !Array.isArray(x)
const isStr = (/** @type {unknown} */ x) => typeof x === 'string'

/**
 * 看起來是 create() 做出來的事件（localStorage 讀回來的東西可能被改過或寫到一半）。
 * 檢查到每一筆名單、獎項、紀錄的欄位型別；不合就整場不用
 * @param {unknown} x
 * @returns {x is DrawEvent}
 */
export function isEvent(x) {
  if (!isObj(x)) return false
  const e = /** @type {Record<string, unknown>} */ (x)
  if (e.v !== 1 || (e.unit !== 'person' && e.unit !== 'number')) return false
  if (!Array.isArray(e.people) || !Array.isArray(e.prizes) || !Array.isArray(e.records) || !Array.isArray(e.undoStack)
    || !Array.isArray(e.log) || !Array.isArray(e.absentIds)) return false
  if (!Number.isInteger(e.index) || /** @type {number} */ (e.index) < 0 || /** @type {number} */ (e.index) > e.prizes.length) return false
  if (!isStr(e.title) || !isObj(e.options)) return false
  for (const k of ['nameLabel', 'showLabel', 'mode']) if (e[k] != null && !isStr(e[k])) return false
  for (const k of ['seq', 'batchSeq', 'bonusSeq']) if (!Number.isInteger(e[k])) return false
  if (!e.people.every((p) => isObj(p) && isStr(p.id) && isStr(p.name) && isObj(p.extra))) return false
  if (!e.prizes.every((p) => isObj(p) && isStr(p.id) && isStr(p.name) && (p.quota === null || Number.isInteger(p.quota)) && isStr(p.color))) return false
  if (!e.records.every((r) => isObj(r) && isStr(r.id) && isStr(r.prizeId) && isStr(r.name) && (r.status === 'won' || r.status === 'absent')
    && Number.isInteger(r.slot) && isObj(r.extra))) return false
  if (!e.absentIds.every(isStr)) return false
  // 2026-12-03 加的欄位，舊的存檔沒有（closedIds、ensureOrder 補）
  if (e.closed != null && !(Array.isArray(e.closed) && e.closed.every(isStr))) return false
  if (e.resumeId != null && !isStr(e.resumeId)) return false
  return true
}

// ── 不用事件的小工具 ─────────────────────────────────────────────────

/**
 * 不設獎項、只抽一次：count 個不同的人（每個人最多一筆），回副本
 * @param {readonly Person[]} people
 * @param {number} count
 * @param {import('./rng.mjs').Source} [source] 給固定種子的來源（示範、測試）
 * @returns {Person[]}
 */
export function quick(people, count, source) {
  const run = () => sampleByKey(people ?? [], Math.max(0, Math.floor(Number(count) || 0)))
    .map((p) => ({ id: p.id, name: p.name, extra: copyObj(p.extra) }))
  return source ? rng.withSource(source, run) : run()
}

/**
 * 同名同姓：出現超過一次的名字 [{ name, count, people }]（介面提醒「有 2 組同名，確定是不同人嗎」）
 * @param {readonly Person[]} people
 * @returns {{ name: string, count: number, people: Person[] }[]}
 */
export function sameNameWarnings(people) {
  /** @type {Map<string, Person[]>} */
  const map = new Map()
  for (const p of people ?? []) {
    const k = String(p.name).trim()
    const list = map.get(k)
    if (list) list.push(p)
    else map.set(k, [p])
  }
  /** @type {{ name: string, count: number, people: Person[] }[]} */
  const out = []
  map.forEach((list, name) => { if (list.length > 1) out.push({ name, count: list.length, people: list }) })
  return out
}
