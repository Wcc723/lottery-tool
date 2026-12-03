// 換座位的字怎麼組（text.mjs）：各語系的習慣、座位在哪、複製成文字、CSV 的列。範例名字是假資料。
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { conventions, csvRows, joinList, linePos, lineSeats, toText } from './text.mjs'
import { index, resize, sampleState, setFront } from './seats.mjs'
import { csvStringify } from '../../lib/csv.mjs'

const enText = {
  axis: /** @type {const} */ ('row'),
  title: 'Period 3 seating chart',
  front: 'Front of room',
  empty: '(empty)',
  line: (n, list) => `Row ${n}: ${list}`,
  sep: ', ',
  unseated: (list) => `No seat yet: ${list}`,
}
const zhText = {
  axis: /** @type {const} */ ('col'),
  title: '座位表',
  head: (title, date) => `${title}，${date}`,
  front: '每排從講台往後數',
  empty: '（空位）',
  line: (n, list) => `第 ${n} 排：${list}`,
  sep: '、',
  unseated: (list) => `還沒有座位：${list}`,
}

test('各語系的習慣：繁中一排是直的、不合併姓名；英文一列是橫的、合併美式姓名', () => {
  assert.deepEqual(conventions('zh-tw'), { axis: 'col', joinNames: false })
  assert.deepEqual(conventions('en'), { axis: 'row', joinNames: true })
  assert.deepEqual(conventions('xx'), { axis: 'row', joinNames: true })
  // 第 1 列第 2 個（model）：英文 Row 1, seat 2；繁中第 2 排第 1 位
  assert.deepEqual(linePos(index(1, 2, 6), 6, 'row'), { line: 1, pos: 2 })
  assert.deepEqual(linePos(index(1, 2, 6), 6, 'col'), { line: 2, pos: 1 })
  assert.deepEqual(linePos(index(4, 6, 6), 6, 'col'), { line: 6, pos: 4 })
  const s = sampleState('Student {x}')
  assert.deepEqual(lineSeats(s, 2, 'col'), [1, 7, 13, 19, 25], '一排從講台往後')
  assert.deepEqual(lineSeats(s, 2, 'row'), [6, 7, 8, 9, 10, 11])
})

test('複製成文字（英文）：照畫面的方向，講台在上或在下', () => {
  const s = sampleState('Student {x}')
  const top = toText(s, { ...enText, date: 'January 5, 2027' }).split('\n')
  assert.equal(top[0], 'Period 3 seating chart, January 5, 2027')
  assert.equal(top[1], 'Front of room')
  assert.equal(top[2], 'Row 1: Student I, Student B, Student T, Student A, Student S, Student X')
  assert.equal(top[5], 'Row 4: (empty), Student M, Student L, Student V, Student Q, (empty)')
  const bottom = toText(setFront(s, 'bottom'), { ...enText, title: 'Seating chart' }).split('\n')
  assert.equal(bottom[0], 'Seating chart')
  assert.equal(bottom[1], 'Row 5: (empty), Student H, Student E, (empty), Student C, Student J')
  assert.equal(bottom[bottom.length - 1], 'Front of room')
  const small = resize(s, 4, 5).state
  assert.match(toText(small, enText), /^No seat yet: Student /m)
})

test('複製成文字（繁中）：一排一行、從講台往後，講台位置不影響', () => {
  const s = sampleState('用戶 {x}')
  const lines = toText(s, { ...zhText, date: '2027年1月5日' }).split('\n')
  assert.equal(lines[0], '座位表，2027年1月5日')
  assert.equal(lines[1], '每排從講台往後數')
  assert.equal(lines[2], '第 1 排：用戶 I、用戶 P、用戶 N、（空位）、用戶 J')
  assert.equal(lines.length, 2 + 6)
  assert.deepEqual(toText(setFront(s, 'bottom'), zhText).split('\n').slice(1), toText(s, zhText).split('\n').slice(1))
})

test('CSV：英文先列後位、繁中先排後位；沒座位的人放最後；名字的公式開頭被擋', () => {
  const s = sampleState('Student {x}')
  const en = csvRows(s, { axis: 'row', header: ['Row', 'Seat', 'Name', 'Pinned'], yes: 'Yes' })
  assert.deepEqual(en[0], ['Row', 'Seat', 'Name', 'Pinned'])
  assert.deepEqual(en[1], [1, 1, 'Student I', ''])
  assert.deepEqual(en[2], [1, 2, 'Student B', 'Yes'])
  assert.equal(en.length, 31)
  const zh = csvRows(sampleState('用戶 {x}'), { axis: 'col', header: ['排', '位', '姓名', '固定'], yes: '是' })
  assert.deepEqual(zh[1], [1, 1, '用戶 I', ''])
  assert.deepEqual(zh[2], [1, 2, '用戶 P', ''])
  assert.deepEqual(zh[6], [2, 1, '用戶 B', '是'])
  const small = resize(s, 4, 5).state
  const rows = csvRows(small, { axis: 'row', header: ['Row', 'Seat', 'Name', 'Pinned'], yes: 'Yes' })
  assert.equal(rows.length, 1 + 20 + 5)
  assert.deepEqual(rows[rows.length - 1].slice(0, 2), ['', ''])
  const evil = { ...s, students: s.students.map((x, i) => (i === 8 ? { ...x, name: '=HYPERLINK("x")' } : x)) }
  const csv = csvStringify(csvRows(evil, { axis: 'row', header: ['Row', 'Seat', 'Name', 'Pinned'], yes: 'Yes' }))
  assert.match(csv, /\r\n1,1,"'=HYPERLINK\(""x""\)",\r\n/)
})

test('幾個名字接成一句', () => {
  assert.equal(joinList([], { sep: ', ', last: ' and ' }), '')
  assert.equal(joinList(['A'], { sep: ', ', last: ' and ' }), 'A')
  assert.equal(joinList(['A', 'B', 'C'], { sep: ', ', last: ' and ' }), 'A, B and C')
  assert.equal(joinList(['用戶 A', '用戶 B'], { sep: '、', last: '和' }), '用戶 A和用戶 B')
})
