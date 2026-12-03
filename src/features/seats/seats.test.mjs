// 換座位的模型（seats.mjs）。原型 test/seats.test.mjs 的 seats logic 移植，範例名字換成假資料（Student A…、用戶 A…）。
import { test } from 'node:test'
import assert from 'node:assert/strict'
import * as L from './seats.mjs'
import { seeded, withSource, setSource, resetSource } from '../../lib/rng.mjs'

const EN = 'Student {x}'
const ZH = '用戶 {x}'
/** @param {import('./seats.mjs').SeatState} s @param {number} row @param {number} col */
const nameAt = (s, row, col) => {
  const id = s.seats[L.index(row, col, s.cols)]
  return id ? s.students.find((x) => x.id === id)?.name ?? null : null
}
/** @param {import('./seats.mjs').SeatState} s */
const pinnedNames = (s) => {
  const names = L.nameMap(s.students)
  return L.pinnedList(s).map((p) => `${names[p.id]}@${p.row},${p.col}`)
}
const idOf = (s, name) => s.students.find((x) => x.name === name)?.id

test('範例班級：5 × 6、25 人、第 1 列固定兩位，名字一看就是假的', () => {
  const s = L.sampleState(EN)
  assert.equal(L.isValid(s), true)
  assert.deepEqual([s.rows, s.cols, s.front], [5, 6, 'top'])
  assert.deepEqual(L.counts(s), { seats: 30, students: 25, seated: 25, empty: 5, unseated: 0, pinned: 2 })
  assert.deepEqual(pinnedNames(s), ['Student B@1,2', 'Student S@1,5'])
  assert.equal(nameAt(s, 1, 1), 'Student I')
  assert.equal(nameAt(s, 5, 5), 'Student H')
  const empties = s.seats.map((id, i) => (id ? null : `${L.pos(i, 6).row},${L.pos(i, 6).col}`)).filter(Boolean)
  assert.deepEqual(empties, ['3,6', '4,1', '4,6', '5,3', '5,6'])
  assert.deepEqual(L.sampleNames(EN).slice(0, 3), ['Student A', 'Student B', 'Student C'])
  assert.equal(new Set(L.sampleNames(EN)).size, L.SAMPLE_SIZE, '範例名單不重複')
  const zh = L.sampleState(ZH)
  assert.equal(nameAt(zh, 1, 2), '用戶 B')
  assert.equal(zh.students.length, 25)
})

test('講台在下面：整張表轉過來', () => {
  assert.deepEqual(L.displayOrder(2, 3, 'top'), [0, 1, 2, 3, 4, 5])
  assert.deepEqual(L.displayOrder(2, 3, 'bottom'), [5, 4, 3, 2, 1, 0])
  assert.deepEqual(L.displayPos(1, 1, 5, 6, 'top'), { row: 1, col: 1 })
  assert.deepEqual(L.displayPos(1, 1, 5, 6, 'bottom'), { row: 5, col: 6 })
  assert.deepEqual(L.displayPos(5, 2, 5, 6, 'bottom'), { row: 1, col: 5 })
  for (const front of /** @type {const} */ (['top', 'bottom'])) {
    L.displayOrder(4, 3, front).forEach((i, k) => {
      const p = L.pos(i, 3)
      assert.deepEqual(L.displayPos(p.row, p.col, 4, 3, front), { row: Math.floor(k / 3) + 1, col: (k % 3) + 1 })
    })
  }
})

test('隨機換座位：固定的人不動，每個人剛好出現一次', () => {
  let s = L.sampleState(EN)
  setSource(seeded(7))
  try {
    const firstSeat = new Set()
    for (let k = 0; k < 40; k++) {
      s = L.shuffle(s)
      assert.equal(L.isValid(s), true)
      assert.deepEqual(pinnedNames(s), ['Student B@1,2', 'Student S@1,5'])
      assert.equal(L.counts(s).seated, 25)
      firstSeat.add(nameAt(s, 1, 1))
    }
    assert.ok(firstSeat.size > 5, '沒固定的人真的會換')
  } finally {
    resetSource()
  }
})

test('同一個種子結果一樣；座位不夠時多的人沒有座位', () => {
  const s = L.resize(L.sampleState(EN), 4, 5).state
  const a = withSource(seeded(3), () => L.shuffle(s))
  const b = withSource(seeded(3), () => L.shuffle(s))
  assert.deepEqual(a, b)
  assert.equal(L.isValid(a), true)
  assert.equal(a.unseated.length, 5)
  assert.equal(L.counts(a).seated, 20)
  const all = L.setPin(L.setPin(L.clearRoster(s), 'x', true), 'y', true)
  assert.deepEqual(L.shuffle(all).seats, all.seats, '空名單換座位不會壞')
})

test('改列數：原位保留、前面的空位先補、座位沒了的人取消固定', () => {
  const s0 = L.sampleState(EN)
  const narrower = L.resize(s0, 5, 4)
  assert.equal(L.isValid(narrower.state), true)
  assert.deepEqual(narrower.unpinned.map((id) => s0.students.find((x) => x.id === id)?.name), ['Student S'])
  assert.deepEqual(pinnedNames(narrower.state), ['Student B@1,2'])
  assert.equal(nameAt(narrower.state, 1, 1), 'Student I')
  assert.equal(nameAt(narrower.state, 4, 1), 'Student S', '最前面的空位先坐')
  assert.equal(L.counts(narrower.state).seats, 20)
  assert.equal(narrower.state.unseated.length, 5)

  const wider = L.resize(narrower.state, 6, 6)
  assert.equal(wider.state.unseated.length, 0, '沒座位的人坐到新的座位')
  assert.equal(L.isValid(wider.state), true)
  assert.equal(nameAt(wider.state, 1, 2), 'Student B')
  assert.equal(L.resize(s0, 0, 99).state.rows, 1)
  assert.equal(L.resize(s0, 0, 99).state.cols, L.MAX_COLS)
  assert.equal(L.resize(s0, '１２', 'abc').state.rows, 12, '全形數字也收；不是數字就不變')
  assert.equal(L.resize(s0, '１２', 'abc').state.cols, 6)
})

test('換名單：名字還在就留在原位，拿掉的留下空位，新名字從前面坐', () => {
  const s0 = L.sampleState(EN)
  const names = L.sampleNames(EN).filter((n) => n !== 'Student I' && n !== 'Student B').concat(['Student Z', 'Student C'])
  const r = L.applyRoster(s0, names)
  const s = r.state
  assert.equal(L.isValid(s), true)
  assert.equal(s.students.length, 25)
  assert.equal(nameAt(s, 1, 1), 'Student Z', '第一個空位是第 1 列第 1 個（Student I 走了）')
  assert.equal(nameAt(s, 1, 2), 'Student C', '第二位 Student C 坐下一個空位')
  assert.equal(nameAt(s, 5, 2), 'Student C', '原本的 Student C 留在原位')
  assert.deepEqual(pinnedNames(s), ['Student S@1,5'], 'Student B 的固定跟著他離開')
  assert.equal(r.added.length, 2)
  const shown = Object.values(L.nameMap(s.students)).filter((n) => n.startsWith('Student C'))
  assert.deepEqual(shown.sort(), ['Student C', 'Student C (2)'])
  const zhShown = L.nameMap([{ id: 'a', name: '用戶 A' }, { id: 'b', name: '用戶 A' }], (n, k) => `${n}（${k}）`)
  assert.deepEqual(Object.values(zhShown), ['用戶 A', '用戶 A（2）'])

  const full = L.applyRoster(L.emptyState(1, 2), ['A', 'B', 'C'])
  assert.deepEqual(full.state.unseated.length, 1, '坐滿了就沒有座位')
  assert.equal(L.isValid(full.state), true)
})

test('互換、指定座位、固定', () => {
  const s0 = L.sampleState(EN)
  const b = L.index(1, 2, 6)
  const t = L.index(1, 3, 6)
  const empty = L.index(4, 1, 6)
  const sw = L.swap(s0, b, t)
  assert.equal(nameAt(sw, 1, 3), 'Student B')
  assert.deepEqual(pinnedNames(sw), ['Student B@1,3', 'Student S@1,5'], '固定跟著學生走')

  const tId = /** @type {string} */ (s0.seats[t])
  const p = L.place(s0, tId, empty, { pin: true })
  assert.equal(nameAt(p.state, 4, 1), 'Student T')
  assert.equal(nameAt(p.state, 1, 3), null)
  assert.deepEqual(pinnedNames(p.state), ['Student B@1,2', 'Student S@1,5', 'Student T@4,1'])
  assert.equal(p.displaced, null)

  const q = L.place(s0, tId, b, { pin: true })
  assert.equal(nameAt(q.state, 1, 2), 'Student T')
  assert.equal(nameAt(q.state, 1, 3), 'Student B', 'Student B 換到 Student T 原本的座位')
  assert.deepEqual(pinnedNames(q.state), ['Student T@1,2', 'Student S@1,5'], '被換走的人取消固定')
  assert.equal(q.displacedTo, t)

  const small = L.resize(s0, 4, 5).state
  const waiting = small.unseated[0]
  const r = L.place(small, waiting, 0, { pin: false })
  assert.equal(L.isValid(r.state), true)
  assert.equal(r.state.seats[0], waiting)
  assert.ok(r.state.unseated.includes(/** @type {string} */ (small.seats[0])), '原本坐那裡的人沒有座位了')
  assert.equal(r.displacedTo, -1)

  assert.deepEqual(pinnedNames(L.setPin(s0, /** @type {string} */ (s0.seats[b]), false)), ['Student S@1,5'])
  assert.equal(L.setPin(small, waiting, true).pinned.includes(waiting), false, '只有坐著的人能固定')
  assert.equal(L.setFront(s0, 'bottom').front, 'bottom')
  assert.equal(L.setFront(s0, 'left').front, 'top')
  const same = L.place(s0, idOf(s0, 'Student I'), 0, { pin: true })
  assert.equal(same.displaced, null, '坐回自己的座位只是固定')
  assert.ok(same.state.pinned.includes(idOf(s0, 'Student I')))
})

test('貼上名單：一行一個、表頭、指定欄、美式姓名、太長的名單', () => {
  const parsed = L.parseRoster('Name, Grade\nStudent A, 6\nStudent B, 7', { joinNames: true })
  assert.deepEqual(parsed.names, ['Student A', 'Student B'])
  assert.deepEqual(parsed.columns, ['Name', 'Grade'])
  assert.deepEqual(L.parseRoster('Smith, John\nDoe, Jane', { joinNames: true }).names, ['John Smith', 'Jane Doe'])
  assert.equal(L.parseRoster('Last Name\tFirst Name\nSmith\tJohn', { joinNames: true, nameLabel: 'Name' }).joined, true)
  const commas = L.parseRoster('王, 小明\n陳, 小華', { joinNames: false })
  assert.deepEqual(commas.names, ['王', '陳'], '中文名單不合併姓名：當成兩欄，名字欄由使用者選')
  assert.equal(commas.columns.length, 2)
  const zh = L.parseRoster('座號\t姓名\n1\t用戶 A\n2\t用戶 B', { defaultLabel: (i) => `第 ${i + 1} 欄` })
  assert.deepEqual(zh.names, ['用戶 A', '用戶 B'], '表頭「姓名」那一欄是名字')
  const noHeader = L.parseRoster('1\t用戶 A\n2\t用戶 B', { defaultLabel: (i) => `第 ${i + 1} 欄` })
  assert.deepEqual(noHeader.names, ['1', '2'])
  assert.deepEqual(noHeader.columns, ['第 1 欄', '第 2 欄'])
  assert.deepEqual(L.parseRoster('1\t用戶 A\n2\t用戶 B', { nameCol: 1 }).names, ['用戶 A', '用戶 B'], '使用者選名字在第 2 欄')
  const many = L.parseRoster(Array.from({ length: L.MAX_STUDENTS + 5 }, (_, i) => `S${i}`).join('\n'))
  assert.equal(many.names.length, L.MAX_STUDENTS)
  assert.equal(many.dropped, 5)
  assert.equal(L.parseRoster('x'.repeat(200)).names[0].length, L.MAX_NAME)
  assert.deepEqual(L.parseRoster('').names, [])
})

test('isValid 擋下壞掉的存檔；validDim 只收 1 到 max 的整數', () => {
  const s = L.sampleState(EN)
  assert.equal(L.isValid(null), false)
  assert.equal(L.isValid({ ...s, rows: 99 }), false)
  assert.equal(L.isValid({ ...s, rows: 5.5 }), false)
  assert.equal(L.isValid({ ...s, front: 'left' }), false)
  assert.equal(L.isValid({ ...s, seats: s.seats.slice(1) }), false)
  assert.equal(L.isValid({ ...s, seats: [s.seats[0], ...s.seats.slice(1).map(() => s.seats[0])] }), false)
  assert.equal(L.isValid({ ...s, pinned: ['nobody'] }), false)
  assert.equal(L.isValid({ ...s, unseated: [s.seats[0]] }), false)
  const missing = s.seats.slice()
  missing[0] = null
  assert.equal(L.isValid({ ...s, seats: missing }), false, '沒座位的人要在 unseated')
  assert.equal(L.isValid({ ...s, students: [...s.students, { id: 's1', name: 'Dup' }] }), false)
  assert.equal(L.validDim('12', 12), true)
  assert.equal(L.validDim('１２', 12), true)
  assert.equal(L.validDim('13', 12), false)
  assert.equal(L.validDim('0', 12), false)
  assert.equal(L.validDim('', 12), false)
  assert.equal(L.clampDim('', 12, 5), 5)
})

test('存檔：toSaved 與 fromSaved 來回一樣，壞的資料回 null，其他欄位用預設值', () => {
  const s = L.shuffle(L.sampleState(ZH))
  const saved = L.toSaved(s, { text: '用戶 A\n用戶 B', nameCol: 1, className: '三年二班', example: true })
  const back = L.fromSaved(JSON.parse(JSON.stringify(saved)))
  assert.ok(back)
  assert.deepEqual(back.state, s)
  assert.equal(back.text, '用戶 A\n用戶 B')
  assert.equal(back.nameCol, 1)
  assert.equal(back.className, '三年二班')
  assert.equal(back.example, true)
  assert.equal(L.fromSaved(null), null)
  assert.equal(L.fromSaved({}), null)
  assert.equal(L.fromSaved({ state: { rows: 3 } }), null)
  assert.equal(L.fromSaved({ state: { ...saved.state, seats: saved.state.seats.slice(2) } }), null)
  const loose = L.fromSaved({ state: saved.state, text: 5, nameCol: -1, className: 'x'.repeat(200), example: 'yes' })
  assert.ok(loose)
  assert.equal(loose.text, s.students.map((x) => x.name).join('\n'), '名單原文不合就從座位表的名單組')
  assert.equal(loose.nameCol, null)
  assert.equal(loose.className.length, L.MAX_CLASS_NAME)
  assert.equal(loose.example, false)
  const spaced = JSON.parse(JSON.stringify(saved))
  spaced.state.students[0].name = '   '
  assert.equal(L.fromSaved(spaced), null, '名字只有空白就不收')
})
