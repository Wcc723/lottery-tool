// 換座位的純邏輯（原型 views/seats.js 第 12 到 357 行移植）：座位表的模型、隨機換座位、固定、互換、改排數、換名單、
// 存檔的驗證。沒有 DOM，也沒有顯示用的字（座位標籤、複製成文字、CSV 在 text.mjs，字由呼叫端從 messages/seats 傳）。
// 測試：src/features/seats/seats.test.mjs。
//
// 模型 SeatState：{ rows, cols, front: 'top' | 'bottom', students: [{ id, name }], seats: (id | null)[], pinned: id[], unseated: id[] }
//   - seats 是 rows × cols 個座位，一列一列排（row-major）；第 1 列（row 1）最靠講台，每列第 1 個（col 1）在講台朝上時的左邊
//   - 每位學生剛好在一個地方：某個座位，或 unseated（座位不夠時還沒有座位的人）
//   - pinned 是學生 id：固定跟著學生走，換座位時固定的人留在原位；只有坐著的人能固定
//   - front 只影響畫法：'bottom' 把整張表轉 180 度，看起來跟站在講台看全班一樣
// 名字只當文字用，畫面一律 {{ }} 插值，不當 HTML。
//
// 用法：
//   const s0 = sampleState(t('tool.sample.student'))     // 範例：25 人、5 × 6、兩位固定（用戶 A、用戶 B…，第 9 節）
//   const s1 = shuffle(s0)                              // 亂數來自 lib/rng.mjs（測試用 withSource(seeded(7), …)）
//   const { state, unpinned } = resize(s1, 4, 6)        // 少一列：座位沒了的人改坐前面的空位，固定取消
//   const { state, added } = applyRoster(s1, names)     // 換名單：還在名單上的人留在原位
import { shuffle as shuffleList } from '../../lib/rng.mjs'
import { normalizeDigits, parse } from '../../lib/names.mjs'
import { columnLabel, fill } from '../../lib/sample.mjs'

export const MAX_ROWS = 12
export const MAX_COLS = 12
/** 名單最多幾人：再多畫面會太長（12 × 12 是 144 個座位），多的不收，名單對話框會說 */
export const MAX_STUDENTS = 300
/** 一個名字最多幾個字（存檔時截掉） */
export const MAX_NAME = 80
/** 名單原文最多幾個字（存檔時截掉） */
export const MAX_TEXT = 20000
export const MAX_CLASS_NAME = 80
/** localStorage cs-lottery-tool-seats 的資料版本（use-persist 的 version） */
export const SAVE_VERSION = 1

/** @typedef {'top' | 'bottom'} Front */
/** @typedef {{ id: string, name: string }} Student */
/**
 * @typedef {object} SeatState
 * @property {number} rows 列數（從講台往後數），1 到 MAX_ROWS
 * @property {number} cols 每列幾個座位，1 到 MAX_COLS
 * @property {Front} front 講台畫在上面或下面
 * @property {Student[]} students 名單順序
 * @property {(string | null)[]} seats rows × cols，row-major
 * @property {string[]} pinned 固定的學生 id
 * @property {string[]} unseated 還沒有座位的學生 id
 */

/** @param {number} n @returns {null[]} */
const nulls = (n) => Array.from({ length: n }, () => null)
/** @param {readonly string[]} list */
const toSet = (list) => new Set(list)
/**
 * @param {SeatState} s
 * @param {Partial<SeatState>} patch
 * @returns {SeatState}
 */
const copy = (s, patch) => ({ rows: s.rows, cols: s.cols, front: s.front, students: s.students, seats: s.seats, pinned: s.pinned, unseated: s.unseated, ...patch })

/**
 * 輸入框的值 → 1 到 max 的整數（全形數字也收）；不是數字回 fallback
 * @param {unknown} v
 * @param {number} max
 * @param {number} fallback
 */
export function clampDim(v, max, fallback) {
  const n = Number.parseInt(normalizeDigits(String(v ?? '')).trim(), 10)
  if (!Number.isFinite(n)) return fallback
  return Math.max(1, Math.min(max, n))
}

/**
 * 已經是 1 到 max 的整數（打字時可以直接套用，「12」不會先經過「1」）
 * @param {unknown} v
 * @param {number} max
 */
export function validDim(v, max) {
  const s = normalizeDigits(String(v ?? '')).trim()
  if (!/^\d{1,3}$/.test(s)) return false
  const n = Number.parseInt(s, 10)
  return n >= 1 && n <= max
}

/**
 * 空的座位表
 * @param {number} rows
 * @param {number} cols
 * @returns {SeatState}
 */
export function emptyState(rows, cols) {
  return { rows, cols, front: 'top', students: [], seats: nulls(rows * cols), pinned: [], unseated: [] }
}

/** 第 i 個座位（0 起算）→ 第幾列、第幾個（1 起算） @param {number} i @param {number} cols */
export const pos = (i, cols) => ({ row: Math.floor(i / cols) + 1, col: (i % cols) + 1 })
/** 第幾列、第幾個（1 起算）→ 座位索引 @param {number} row @param {number} col @param {number} cols */
export const index = (row, col, cols) => (row - 1) * cols + (col - 1)

/**
 * 畫面上由左而右、由上而下的座位索引。講台在上：第 1 列在最上面、第 1 個在左邊；
 * 講台在下：整張表轉過來，跟老師站在講台看全班一樣
 * @param {number} rows
 * @param {number} cols
 * @param {Front} front
 * @returns {number[]}
 */
export function displayOrder(rows, cols, front) {
  const n = rows * cols
  return Array.from({ length: n }, (_, k) => (front === 'bottom' ? n - 1 - k : k))
}

/**
 * 某個座位畫在哪裡：從表的左上角數第幾列、第幾個（1 起算）
 * @param {number} row
 * @param {number} col
 * @param {number} rows
 * @param {number} cols
 * @param {Front} front
 */
export function displayPos(row, col, rows, cols, front) {
  return front === 'bottom' ? { row: rows - row + 1, col: cols - col + 1 } : { row, col }
}

/** 下一個新 id 的編號：s1、s2… @param {readonly Student[]} students */
function maxIdNum(students) {
  let m = 0
  for (const s of students) {
    const n = Number.parseInt(String(s.id).replace(/^s/, ''), 10)
    if (n > m) m = n
  }
  return m
}

/**
 * @typedef {object} RosterOptions
 * @property {(i: number) => string} [defaultLabel] 沒有表頭時第 i 欄的名稱（訊息檔的「第 {n} 欄」）
 * @property {boolean} [joinNames] 美式名冊：「Smith, John」或 Last Name、First Name 兩欄合成「John Smith」（text.mjs 的 conventions）
 * @property {string} [nameLabel] joinNames 合併後那一欄的名稱
 * @property {number | null} [nameCol] 指定名字在哪一欄（0 起算）；不給就看表頭
 * @property {'auto' | 'all' | 'first'} [sides] 左右兩排的名冊收不收右邊那排（lib/names.mjs）
 */

/**
 * @typedef {object} Roster
 * @property {string[]} names 名單順序，最多 MAX_STUDENTS 個，每個最多 MAX_NAME 字
 * @property {string[]} columns 每一欄的名稱
 * @property {number} nameCol 名字在哪一欄
 * @property {string[] | null} header
 * @property {{ name: string, count: number }[]} duplicates
 * @property {boolean} joined
 * @property {import('../../lib/names.mjs').ParseResult['sides']} sides
 * @property {number} dropped 超過 MAX_STUDENTS 沒收的人數
 */

/**
 * 貼上的名單（一行一個、Excel 複製的一欄、有表頭的 CSV…）→ 名字
 * @param {unknown} text
 * @param {RosterOptions} [opts]
 * @returns {Roster}
 */
export function parseRoster(text, opts = {}) {
  const r = parse(String(text ?? ''), {
    defaultLabel: opts.defaultLabel,
    joinNames: !!opts.joinNames,
    nameLabel: opts.nameLabel,
    nameCol: typeof opts.nameCol === 'number' ? opts.nameCol : null,
    sides: opts.sides,
  })
  const all = r.people.map((p) => p.name.slice(0, MAX_NAME))
  return {
    names: all.slice(0, MAX_STUDENTS),
    columns: r.columns,
    nameCol: r.nameCol,
    header: r.header,
    duplicates: r.duplicates,
    joined: r.joined,
    sides: r.sides,
    dropped: Math.max(0, all.length - MAX_STUDENTS),
  }
}

/**
 * id → 座位上顯示的名字；同名的第二位起接 dup(name, 2)（預設「Student A (2)」，畫面傳訊息檔的 seat.dup）
 * @param {readonly Student[]} students
 * @param {(name: string, n: number) => string} [dup]
 * @returns {Record<string, string>}
 */
export function nameMap(students, dup = (name, n) => `${name} (${n})`) {
  /** @type {Map<string, number>} */
  const seen = new Map()
  /** @type {Record<string, string>} */
  const out = Object.create(null)
  for (const s of students) {
    const k = (seen.get(s.name) ?? 0) + 1
    seen.set(s.name, k)
    out[s.id] = k > 1 ? dup(s.name, k) : s.name
  }
  return out
}

/**
 * 名單加座位圖 → 座位表。layout 每格是名單的索引（0 起算）或 null（空位）；layout 裡沒有的人坐到前面的空位，再沒有就沒座位
 * @param {readonly string[]} names
 * @param {readonly (readonly (number | null)[])[]} layout
 * @param {readonly number[]} [pinnedIdx] 要固定的人（名單索引）
 * @param {Front} [front]
 * @returns {SeatState}
 */
export function fromLayout(names, layout, pinnedIdx = [], front = 'top') {
  const rows = layout.length
  const cols = layout[0]?.length ?? 1
  const students = names.map((name, i) => ({ id: `s${i + 1}`, name }))
  /** @type {Set<number>} */
  const used = new Set()
  /** @type {(string | null)[]} */
  const seats = []
  for (const row of layout) {
    for (let c = 0; c < cols; c++) {
      const k = row[c]
      if (typeof k === 'number' && k >= 0 && k < students.length && !used.has(k)) {
        used.add(k)
        seats.push(students[k].id)
      } else seats.push(null)
    }
  }
  const pinned = pinnedIdx.filter((k) => used.has(k)).map((k) => students[k].id)
  /** @type {string[]} */
  const unseated = []
  students.forEach((s, k) => {
    if (used.has(k)) return
    const f = seats.indexOf(null)
    if (f >= 0) seats[f] = s.id
    else unseated.push(s.id)
  })
  return { rows, cols, front: front === 'bottom' ? 'bottom' : 'top', students, seats, pinned, unseated }
}

/** 範例班級的人數 */
export const SAMPLE_SIZE = 25
/**
 * 範例座位表（設計稿 Seats.dc.html 的排法，名字換成假資料）：5 列 × 6 個，第 1 列靠講台，數字是名單的索引（學生 A 是 0），null 是空位。
 * 看起來像換過一次座位的樣子
 */
export const SAMPLE_LAYOUT = Object.freeze([
  [8, 1, 19, 0, 18, 23],
  [15, 6, 17, 10, 3, 20],
  [13, 24, 22, 5, 14, null],
  [null, 12, 11, 21, 16, null],
  [9, 2, null, 4, 7, null],
])
/** 範例裡固定的兩位（名單索引）：第 1 列的第 2、第 5 個 */
export const SAMPLE_PINNED = Object.freeze([1, 18])

/**
 * 範例名單：pattern 是 messages/tool 的 sample.student（「用戶 {x}」「Student {x}」），不重複
 * @param {string} pattern
 * @returns {string[]}
 */
export const sampleNames = (pattern) => Array.from({ length: SAMPLE_SIZE }, (_, i) => fill(pattern, { x: columnLabel(i) }))

/**
 * 範例座位表
 * @param {string} pattern messages/tool 的 sample.student
 * @returns {SeatState}
 */
export const sampleState = (pattern) => fromLayout(sampleNames(pattern), SAMPLE_LAYOUT, SAMPLE_PINNED, 'top')

/**
 * 隨機換座位：固定的人不動，其他人隨機坐空位；人比座位多時，誰沒有座位也是隨機的
 * @param {SeatState} state
 * @returns {SeatState}
 */
export function shuffle(state) {
  const pinnedSet = new Set(state.pinned.filter((id) => state.seats.includes(id)))
  const seats = state.seats.map((id) => (id && pinnedSet.has(id) ? id : null))
  /** @type {number[]} */
  const free = []
  seats.forEach((id, i) => { if (!id) free.push(i) })
  const movers = shuffleList(state.students.filter((s) => !pinnedSet.has(s.id)).map((s) => s.id))
  const order = shuffleList(free)
  /** @type {string[]} */
  const unseated = []
  movers.forEach((id, k) => {
    if (k < order.length) seats[order[k]] = id
    else unseated.push(id)
  })
  return copy(state, { seats, unseated, pinned: state.pinned.filter((id) => pinnedSet.has(id)) })
}

/**
 * 改列數、每列幾個：座位還在的人留在原位（同一列、同一個），座位沒了的人改坐前面的空位，再沒有就沒座位；
 * 固定的人座位沒了，固定也取消（unpinned 列出這些人）
 * @param {SeatState} state
 * @param {unknown} rows
 * @param {unknown} cols
 * @returns {{ state: SeatState, unpinned: string[] }}
 */
export function resize(state, rows, cols) {
  const r = clampDim(rows, MAX_ROWS, state.rows)
  const c = clampDim(cols, MAX_COLS, state.cols)
  /** @type {(string | null)[]} */
  const seats = nulls(r * c)
  /** @type {string[]} */
  const displaced = []
  state.seats.forEach((id, i) => {
    if (!id) return
    const p = pos(i, state.cols)
    if (p.row <= r && p.col <= c) seats[index(p.row, p.col, c)] = id
    else displaced.push(id)
  })
  const gone = toSet(displaced)
  const unpinned = state.pinned.filter((id) => gone.has(id))
  const pinned = state.pinned.filter((id) => !gone.has(id))
  /** @type {string[]} */
  const unseated = []
  for (const id of [...displaced, ...state.unseated]) {
    const f = seats.indexOf(null)
    if (f >= 0) seats[f] = id
    else unseated.push(id)
  }
  return { state: copy(state, { rows: r, cols: c, seats, pinned, unseated }), unpinned }
}

/**
 * 換一份名單：原本就在座位表上的名字留在原位（連同固定），拿掉的名字留下空位，
 * 新名字從講台前面的空位坐起，坐滿了就沒有座位（added 是新名字的 id）
 * @param {SeatState} state
 * @param {readonly string[]} names
 * @returns {{ state: SeatState, added: string[] }}
 */
export function applyRoster(state, names) {
  const pool = state.students
  /** @type {Set<string>} */
  const taken = new Set()
  let next = maxIdNum(pool)
  /** @type {string[]} */
  const added = []
  const students = names.map((name) => {
    const hit = pool.find((p) => !taken.has(p.id) && p.name === name)
    if (hit) {
      taken.add(hit.id)
      return { id: hit.id, name }
    }
    next += 1
    added.push(`s${next}`)
    return { id: `s${next}`, name }
  })
  const keep = toSet(students.map((s) => s.id))
  const seats = state.seats.map((id) => (id && keep.has(id) ? id : null))
  const unseated = state.unseated.filter((id) => keep.has(id))
  const pinned = state.pinned.filter((id) => keep.has(id) && seats.includes(id))
  for (const id of added) {
    const f = seats.indexOf(null)
    if (f >= 0) seats[f] = id
    else unseated.push(id)
  }
  return { state: copy(state, { students, seats, pinned, unseated }), added }
}

/**
 * 兩個座位互換（任一個可以是空位）；固定跟著學生走
 * @param {SeatState} state
 * @param {number} i
 * @param {number} j
 * @returns {SeatState}
 */
export function swap(state, i, j) {
  const seats = state.seats.slice()
  const t = seats[i]
  seats[i] = seats[j]
  seats[j] = t
  return copy(state, { seats })
}

/**
 * 讓某位學生坐第 i 個座位（從別的座位，或從沒有座位的名單）。原本坐那裡的人換到這位學生原來的座位；
 * 這位學生原本沒有座位時，那個人就變成沒有座位。被換走的人取消固定。opts.pin 把這位學生固定在第 i 個座位
 * @param {SeatState} state
 * @param {string} id
 * @param {number} i
 * @param {{ pin?: boolean }} [opts]
 * @returns {{ state: SeatState, displaced: string | null, displacedTo: number | null }} displacedTo：被換走的人坐到哪（-1 是沒有座位）
 */
export function place(state, id, i, opts = {}) {
  const seats = state.seats.slice()
  let unseated = state.unseated.slice()
  let pinned = state.pinned.slice()
  const from = seats.indexOf(id)
  const occupant = seats[i]
  /** @type {number | null} */
  let displacedTo = null
  if (from !== i) {
    if (from >= 0) {
      seats[from] = occupant || null
      displacedTo = occupant ? from : null
    } else {
      unseated = unseated.filter((x) => x !== id)
      if (occupant) {
        unseated.push(occupant)
        displacedTo = -1
      }
    }
    seats[i] = id
    if (occupant) pinned = pinned.filter((x) => x !== occupant)
  }
  if (opts.pin && !pinned.includes(id)) pinned.push(id)
  return { state: copy(state, { seats, unseated, pinned }), displaced: from !== i ? occupant : null, displacedTo }
}

/**
 * 固定或取消固定（只有坐著的人能固定）
 * @param {SeatState} state
 * @param {string} id
 * @param {boolean} on
 * @returns {SeatState}
 */
export function setPin(state, id, on) {
  const pinned = state.pinned.filter((x) => x !== id)
  if (on && state.seats.includes(id)) pinned.push(id)
  return copy(state, { pinned })
}

/** @param {SeatState} state @param {unknown} front @returns {SeatState} */
export const setFront = (state, front) => copy(state, { front: front === 'bottom' ? 'bottom' : 'top' })

/** 名單清空（列數不變） @param {SeatState} state @returns {SeatState} */
export const clearRoster = (state) => copy(state, { students: [], seats: nulls(state.rows * state.cols), pinned: [], unseated: [] })

/**
 * 固定的人，照座位順序
 * @param {SeatState} state
 * @returns {{ id: string, index: number, row: number, col: number }[]}
 */
export function pinnedList(state) {
  const set = toSet(state.pinned)
  /** @type {{ id: string, index: number, row: number, col: number }[]} */
  const out = []
  state.seats.forEach((id, i) => {
    if (id && set.has(id)) out.push({ id, index: i, ...pos(i, state.cols) })
  })
  return out
}

/** 座位、學生、坐著、空位、沒座位、固定各幾個 @param {SeatState} state */
export function counts(state) {
  const seated = state.seats.filter(Boolean).length
  const total = state.rows * state.cols
  return { seats: total, students: state.students.length, seated, empty: total - seated, unseated: state.unseated.length, pinned: state.pinned.length }
}

/**
 * 模型的每一條規則都成立（存檔讀回來、測試用）
 * @param {unknown} value
 * @returns {value is SeatState}
 */
export function isValid(value) {
  const s = /** @type {SeatState} */ (value)
  if (!s || typeof s !== 'object') return false
  if (!(Number.isInteger(s.rows) && s.rows >= 1 && s.rows <= MAX_ROWS)) return false
  if (!(Number.isInteger(s.cols) && s.cols >= 1 && s.cols <= MAX_COLS)) return false
  if (s.front !== 'top' && s.front !== 'bottom') return false
  if (!Array.isArray(s.students) || !Array.isArray(s.seats) || !Array.isArray(s.pinned) || !Array.isArray(s.unseated)) return false
  if (s.seats.length !== s.rows * s.cols || s.students.length > MAX_STUDENTS) return false
  /** @type {Map<string, number>} 0 = 還沒出現、1 = 坐著、2 = 沒座位 */
  const ids = new Map()
  for (const st of s.students) {
    if (!st || typeof st.id !== 'string' || typeof st.name !== 'string' || !st.name || ids.has(st.id)) return false
    ids.set(st.id, 0)
  }
  for (const id of s.seats) {
    if (id === null) continue
    if (typeof id !== 'string' || ids.get(id) !== 0) return false
    ids.set(id, 1)
  }
  for (const id of s.unseated) {
    if (typeof id !== 'string' || ids.get(id) !== 0) return false
    ids.set(id, 2)
  }
  for (const v of ids.values()) if (v === 0) return false
  const seenPin = new Set()
  for (const id of s.pinned) {
    if (ids.get(id) !== 1 || seenPin.has(id)) return false
    seenPin.add(id)
  }
  return true
}

/**
 * @typedef {object} SeatsSaved localStorage 的 data（use-persist 包成 { v, savedAt, data }）
 * @property {SeatState} state
 * @property {string} text 名單原文（編輯名單時放回輸入框）
 * @property {number | null} nameCol 使用者選的名字欄
 * @property {'auto' | 'all' | 'first'} sides 左右兩排的名冊收不收右邊那排
 * @property {string} className 列印標題的班級名稱
 * @property {boolean} example 存的還是範例
 */

/**
 * 要存的資料（純 JSON）
 * @param {SeatState} state
 * @param {{ text?: string, nameCol?: number | null, sides?: 'auto' | 'all' | 'first', className?: string, example?: boolean }} [extra]
 * @returns {SeatsSaved}
 */
export function toSaved(state, extra = {}) {
  return {
    state: {
      rows: state.rows, cols: state.cols, front: state.front,
      students: state.students.map((s) => ({ id: s.id, name: s.name })),
      seats: state.seats.slice(), pinned: state.pinned.slice(), unseated: state.unseated.slice(),
    },
    text: String(extra.text ?? '').slice(0, MAX_TEXT),
    nameCol: typeof extra.nameCol === 'number' ? extra.nameCol : null,
    sides: extra.sides ?? 'auto',
    className: String(extra.className ?? '').slice(0, MAX_CLASS_NAME),
    example: !!extra.example,
  }
}

/**
 * 讀回來的資料可能被改過：逐欄驗，座位表不合規則就整份不要（回 null，use-persist 會刪掉那個 key）；其他欄位不合就用預設值
 * @param {unknown} data
 * @returns {SeatsSaved | null}
 */
export function fromSaved(data) {
  if (!data || typeof data !== 'object') return null
  const d = /** @type {Record<string, unknown>} */ (data)
  const raw = /** @type {Record<string, unknown> | null} */ (d.state && typeof d.state === 'object' ? d.state : null)
  if (!raw) return null
  const students = Array.isArray(raw.students)
    ? raw.students.map((x) => (x && typeof x === 'object' ? { id: x.id, name: typeof x.name === 'string' ? x.name.trim().slice(0, MAX_NAME) : x.name } : x))
    : raw.students
  const state = {
    rows: raw.rows, cols: raw.cols, front: raw.front, students,
    seats: Array.isArray(raw.seats) ? raw.seats.slice() : raw.seats,
    pinned: Array.isArray(raw.pinned) ? raw.pinned.slice() : raw.pinned,
    unseated: Array.isArray(raw.unseated) ? raw.unseated.slice() : raw.unseated,
  }
  if (!isValid(state)) return null
  const nameCol = typeof d.nameCol === 'number' && Number.isInteger(d.nameCol) && d.nameCol >= 0 && d.nameCol < 100 ? d.nameCol : null
  return {
    state,
    text: typeof d.text === 'string' ? d.text.slice(0, MAX_TEXT) : state.students.map((s) => s.name).join('\n'),
    nameCol,
    sides: d.sides === 'all' || d.sides === 'first' ? d.sides : 'auto',
    className: typeof d.className === 'string' ? d.className.slice(0, MAX_CLASS_NAME) : '',
    example: d.example === true,
  }
}
