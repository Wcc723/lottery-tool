// 換座位給人看的字怎麼組：座位在哪（第幾排第幾位、Row 1, seat 2）、複製成文字、CSV 的列。純函式，src/features/seats/text.test.mjs。
// 字一律由呼叫端（SeatsTool 從 messages/seats）傳進來，這裡只決定順序與組法。
//
// 各語系讀座位表的習慣不同（conventions）：
//   - 台灣的教室說「第 3 排第 2 位」：排是從講台往後的一直排（排長收一排的作業），位是那一排從講台數來第幾個。
//     所以 zh-tw 的工具列是「排數」「每排幾位」，複製成文字一排一行、從講台往後列，CSV 先排後位。
//   - 英文的座位表說 Row 1, seat 2：row 是橫的一列，第 1 列靠講台。工具列是 Rows、Columns，複製成文字一列一行、照畫面的方向。
//   - 姓、名合成一個名字（「Smith, John」→ John Smith）只有英文名冊會用；中文名單的「王, 小明」不合併。
// 模型本身一律是 row（從講台往後）× col（從左邊），見 seats.mjs。
import { index, nameMap, pos } from './seats.mjs'

/** @typedef {import('./seats.mjs').SeatState} SeatState */
/** @typedef {'row' | 'col'} Axis 'row'：一列是橫的（英文）；'col'：一排是直的（繁中） */

/** @type {Record<string, { axis: Axis, joinNames: boolean }>} */
const CONVENTIONS = {
  'zh-tw': { axis: 'col', joinNames: false },
}
const DEFAULT_CONVENTION = Object.freeze({ axis: /** @type {Axis} */ ('row'), joinNames: true })

/**
 * 這個語系怎麼讀座位表
 * @param {string} code 語系代碼
 * @returns {{ axis: Axis, joinNames: boolean }}
 */
export const conventions = (code) => CONVENTIONS[code] ?? DEFAULT_CONVENTION

/**
 * 第 i 個座位在這個語系叫第幾排（line）第幾位（pos）。axis 'row'：line 是第幾列、pos 是那一列第幾個；
 * axis 'col'：line 是第幾排（從左邊數）、pos 是那一排從講台數來第幾個
 * @param {number} i
 * @param {number} cols
 * @param {Axis} axis
 */
export function linePos(i, cols, axis) {
  const p = pos(i, cols)
  return axis === 'col' ? { line: p.col, pos: p.row } : { line: p.row, pos: p.col }
}

/**
 * 某一排（或一列）的座位索引，照這個語系的順序：axis 'col' 從講台往後；axis 'row' 從左到右
 * @param {SeatState} state
 * @param {number} line 1 起算
 * @param {Axis} axis
 */
export function lineSeats(state, line, axis) {
  if (axis === 'col') return Array.from({ length: state.rows }, (_, r) => index(r + 1, line, state.cols))
  return Array.from({ length: state.cols }, (_, c) => index(line, c + 1, state.cols))
}

/**
 * @typedef {object} TextStrings 複製成文字用的字（messages/seats 的 text.*）
 * @property {string} title 第一行，例如「三年二班座位表」
 * @property {string} [date] 有就接在標題後面（head 組）
 * @property {(title: string, date: string) => string} [head] 標題加日期，預設「title, date」
 * @property {string} front 講台那一行（axis 'row' 依講台位置放最上或最下；axis 'col' 放在標題下面，說明一排從講台往後數）
 * @property {string} empty 空位
 * @property {(n: number, list: string) => string} line 一排（一列）：「第 1 排：…」「Row 1: …」
 * @property {string} sep 名字之間：「、」「, 」
 * @property {(list: string) => string} unseated 還沒有座位的人那一行
 * @property {Axis} axis
 * @property {Record<string, string>} [names] id → 顯示名字（同名已加編號）；不給用 nameMap 的預設
 */

/**
 * 複製成文字：一排（一列）一行
 * @param {SeatState} state
 * @param {TextStrings} s
 * @returns {string}
 */
export function toText(state, s) {
  const names = s.names ?? nameMap(state.students)
  const head = s.date ? (s.head ? s.head(s.title, s.date) : `${s.title}, ${s.date}`) : s.title
  /** @type {string[]} */
  const lines = [head]
  /** @param {number[]} seatList */
  const list = (seatList) => seatList.map((i) => { const id = state.seats[i]; return id ? names[id] : s.empty }).join(s.sep)
  if (s.axis === 'col') {
    lines.push(s.front)
    for (let c = 1; c <= state.cols; c++) lines.push(s.line(c, list(lineSeats(state, c, 'col'))))
  } else {
    const bottom = state.front === 'bottom'
    const rows = Array.from({ length: state.rows }, (_, r) => r + 1)
    if (bottom) rows.reverse()
    else lines.push(s.front)
    for (const r of rows) {
      const seatList = lineSeats(state, r, 'row')
      if (bottom) seatList.reverse()
      lines.push(s.line(r, list(seatList)))
    }
    if (bottom) lines.push(s.front)
  }
  if (state.unseated.length) lines.push(s.unseated(state.unseated.map((id) => names[id]).join(s.sep)))
  return lines.join('\n')
}

/**
 * @typedef {object} CsvStrings 匯出 CSV 用的字（messages/seats 的 csv.*）
 * @property {[string, string, string, string]} header 排（列）、位、姓名、固定
 * @property {string} yes 固定那一欄的值
 * @property {Axis} axis
 * @property {Record<string, string>} [names]
 */

/**
 * CSV 的列：表頭，然後每個座位一列（axis 'col' 先排後位、axis 'row' 先列後位，空位的名字是空的），最後是還沒有座位的人。
 * 排、位是數字（lib/csv.mjs 不會在數字前面加 '）
 * @param {SeatState} state
 * @param {CsvStrings} s
 * @returns {(string | number)[][]}
 */
export function csvRows(state, s) {
  const names = s.names ?? nameMap(state.students)
  const pinned = new Set(state.pinned)
  /** @type {(string | number)[][]} */
  const rows = [[...s.header]]
  const lineTotal = s.axis === 'col' ? state.cols : state.rows
  for (let line = 1; line <= lineTotal; line++) {
    lineSeats(state, line, s.axis).forEach((i, k) => {
      const id = state.seats[i]
      rows.push([line, k + 1, id ? names[id] : '', id && pinned.has(id) ? s.yes : ''])
    })
  }
  for (const id of state.unseated) rows.push(['', '', names[id], ''])
  return rows
}

/**
 * 幾個名字接成一句：「A、B 和 C」「A, B and C」。join 是兩個以上時最後一個前面的字
 * @param {readonly string[]} list
 * @param {{ sep: string, last: string }} words
 */
export function joinList(list, words) {
  if (list.length < 2) return list.join('')
  return list.slice(0, -1).join(words.sep) + words.last + list[list.length - 1]
}
