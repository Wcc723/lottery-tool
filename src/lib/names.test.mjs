// node --test src/lib/names.test.mjs：名單解析與號碼範圍（原型 core.test.mjs 的 LD.names）。範例名字一律是假的（build-plan 第 9 節）
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { MAX_RANGE, fromRange, isHeaderCell, isNameHeader, parse, parseDelimited, parseExclude, rangeCount, toInt } from './names.mjs'
import { sampleGroup, sampleNames } from './sample.mjs'

/** 介面傳的欄名（訊息檔 session.column） */
const zh = { defaultLabel: (/** @type {number} */ i) => `第 ${i + 1} 欄` }
const en = { defaultLabel: (/** @type {number} */ i) => `Column ${i + 1}` }
/** @param {import('./names.mjs').ParseResult} r */
const names = (r) => r.people.map((p) => p.name)

test('CRLF、CR、LF 的換行', () => {
  assert.deepEqual(names(parse('用戶 A\r\n用戶 B\r\n用戶 C')), ['用戶 A', '用戶 B', '用戶 C'])
  assert.deepEqual(names(parse('a\rb\rc')), ['a', 'b', 'c'])
  assert.deepEqual(names(parse('a\nb\n')), ['a', 'b'])
})

test('有引號的 CSV：欄位裡的逗號、換行、兩個雙引號', () => {
  const r = parse('姓名,備註\r\n"用戶, A","說 ""嗨""\n第二行"\r\n用戶 B,ok', zh)
  assert.equal(r.mode, 'csv')
  assert.deepEqual(r.header, ['姓名', '備註'])
  assert.deepEqual(names(r), ['用戶, A', '用戶 B'])
  assert.equal(r.people[0].extra['備註'], '說 "嗨"\n第二行')
  assert.equal(r.people[1].extra['備註'], 'ok')
})

test('Excel 複製的 TSV，有表頭', () => {
  const r = parse('姓名\t部門\t員編\n用戶 A\t部門 1\tA001\n用戶 B\t部門 2\tA002\n', zh)
  assert.equal(r.mode, 'tsv')
  assert.equal(r.nameCol, 0)
  assert.deepEqual(r.columns, ['姓名', '部門', '員編'])
  assert.deepEqual(r.people[1], { id: 'r2', name: '用戶 B', extra: { '部門': '部門 2', '員編': 'A002' } })
})

test('名字不在第一欄時看表頭找', () => {
  const r = parse('部門,姓名\n部門 1,用戶 A\n部門 3,用戶 C', zh)
  assert.equal(r.nameCol, 1)
  assert.deepEqual(names(r), ['用戶 A', '用戶 C'])
  assert.equal(r.people[0].extra['部門'], '部門 1')
})

test('英文表頭（Name, Grade）', () => {
  const r = parse('Name, Grade\nStudent A, 6\nStudent B, 7', en)
  assert.deepEqual(r.header, ['Name', 'Grade'])
  assert.deepEqual(names(r), ['Student A', 'Student B'])
  assert.equal(r.people[0].extra.Grade, '6')
})

test('一欄的名單，有表頭與沒表頭；沒表頭的欄名由呼叫端給', () => {
  const a = parse('用戶 A\n用戶 B', zh)
  assert.equal(a.header, null)
  assert.deepEqual(a.columns, ['第 1 欄'])
  assert.deepEqual(names(a), ['用戶 A', '用戶 B'])
  const b = parse('姓名\n用戶 A\n用戶 B', zh)
  assert.deepEqual(b.header, ['姓名'])
  assert.deepEqual(names(b), ['用戶 A', '用戶 B'])
  assert.deepEqual(parse('User A\nUser B', en).columns, ['Column 1'])
  assert.deepEqual(parse('User A\nUser B').columns, ['#1'], '沒傳 defaultLabel 時是中性的 #1')
})

test('一行用逗號或「、」隔開的名字', () => {
  assert.deepEqual(names(parse('用戶 A, 用戶 B, 用戶 C')), ['用戶 A', '用戶 B', '用戶 C'])
  assert.deepEqual(names(parse('用戶 A、用戶 B、用戶 C')), ['用戶 A', '用戶 B', '用戶 C'])
  assert.deepEqual(names(parse('用戶 A，用戶 B；用戶 C')), ['用戶 A', '用戶 B', '用戶 C'])
  assert.equal(parse('用戶 A、用戶 B').mode, 'list')
  assert.deepEqual(names(parse('用戶 A、用戶 B\n用戶 C')), ['用戶 A', '用戶 B', '用戶 C'])
})

test('表頭判斷：資料列不會被當成表頭', () => {
  const r = parse('用戶 A,部門 1\n用戶 B,部門 2', zh)
  assert.equal(r.header, null)
  assert.equal(r.count, 2)
  assert.deepEqual(r.columns, ['第 1 欄', '第 2 欄'])
  const h = parse('員工姓名,所屬部門\n用戶 A,部門 1', zh)
  assert.deepEqual(h.header, ['員工姓名', '所屬部門'])
  assert.equal(h.nameCol, 0)
  const only = parse('姓名,部門', zh)
  assert.equal(only.count, 0)
  assert.deepEqual(only.columns, ['姓名', '部門'])
  assert.equal(isHeaderCell('姓名：'), true)
  assert.equal(isHeaderCell('用戶 A'), false)
  assert.equal(isNameHeader('Student Name'), true)
  assert.equal(isNameHeader('Grade'), false)
})

test('介面的覆寫：header 與 nameCol', () => {
  const text = '姓名,部門\n用戶 A,部門 1'
  assert.equal(parse(text, { header: false }).count, 2)
  const byCol = parse(text, { nameCol: 1 })
  assert.deepEqual(names(byCol), ['部門 1'])
  assert.equal(byCol.people[0].extra['姓名'], '用戶 A')
  assert.equal(parse('用戶 A,部門 1', { header: true }).count, 0)
})

test('同名與空白列', () => {
  const r = parse('用戶 A\n\n  \n用戶 B\n用戶 A\n')
  assert.equal(r.count, 3)
  assert.equal(r.skippedBlank, 2)
  assert.deepEqual(r.duplicates, [{ name: '用戶 A', count: 2 }])
  assert.equal(parse('').count, 0)
  assert.equal(parse('   \n \n').mode, 'empty')
  assert.equal(parse(null).mode, 'empty')
})

test('id 照列號、BOM 不算', () => {
  const a = parse('﻿用戶 A\n用戶 B').people
  const b = parse('用戶 A\n用戶 B').people
  assert.deepEqual(a, b)
  assert.deepEqual(a.map((p) => p.id), ['r1', 'r2'])
})

test('引號沒關上不會吃掉整份名單', () => {
  const r = parse('a,"b\nc,d', zh)
  assert.deepEqual(names(r), ['a', 'c'])
  assert.equal(r.people[0].extra['第 2 欄'], '"b')
})

test('範例名單的樣子：128 人、用戶 C 與用戶 F 各兩個', () => {
  const text = ['姓名,部門', ...sampleNames(128, '用戶 {x}').map((n, i) => `${n},${sampleGroup(i, '部門 {n}')}`)].join('\n')
  const r = parse(text, zh)
  assert.equal(r.count, 128)
  assert.deepEqual(r.columns, ['姓名', '部門'])
  assert.deepEqual(r.duplicates.map((d) => d.name).sort(), ['用戶 C', '用戶 F'])
})

test('一萬行很快', () => {
  const text = ['姓名,部門', ...Array.from({ length: 10000 }, (_, i) => `用戶 ${i},部門 ${i % 9}`)].join('\r\n')
  const t = performance.now()
  const r = parse(text)
  assert.equal(r.count, 10000)
  assert.ok(performance.now() - t < 1000)
})

test('一行有引號的 CSV：引號裡的逗號不切', () => {
  assert.deepEqual(names(parse('"User, A",User B')), ['User, A', 'User B'])
  assert.deepEqual(names(parse('甲、乙，丙')), ['甲', '乙', '丙'])
  assert.deepEqual(names(parse('User A, User B, User C')), ['User A', 'User B', 'User C'])
})

test('joinNames（美式名冊）：「Last, First」與 Last Name／First Name 兩欄合成一個名字', () => {
  const opts = { ...en, joinNames: true, nameLabel: 'Name' }
  /** @param {string} t */
  const joined = (t) => names(parse(t, opts))
  assert.deepEqual(joined('Doe, Jane\nRoe, Rick\nDoe, Ann'), ['Jane Doe', 'Rick Roe', 'Ann Doe'])
  assert.deepEqual(joined('Last Name\tFirst Name\tGrade\nDoe\tJane\t5\nRoe\tRick\t5'), ['Jane Doe', 'Rick Roe'])
  const r = parse('Last Name,First Name\nDoe,Jane', opts)
  assert.equal(r.joined, true)
  assert.deepEqual(r.columns, ['Name'])
  assert.deepEqual(parse('Last Name,First Name\nDoe,Jane', { joinNames: true }).columns, ['First Name'], '沒給 nameLabel 沿用 First Name 那欄')
  assert.deepEqual(names(parse('Doe, Jane\nRoe, Rick', en)), ['Doe', 'Roe'], '沒開選項不合併')
  assert.deepEqual(joined('用戶 A,部門 1\n用戶 B,部門 2'), ['用戶 A', '用戶 B'], '名字加部門不是姓與名')
  assert.deepEqual(joined('Name, Grade\nStudent A, 6'), ['Student A'])
})

test('fromRange 跳過號碼；rangeCount', () => {
  assert.deepEqual(fromRange(1, 5, [2, 4]).map((p) => p.name), ['1', '3', '5'])
  assert.deepEqual(fromRange(1, 2), [{ id: 'n1', name: '1', extra: {} }, { id: 'n2', name: '2', extra: {} }])
  assert.equal(fromRange('１', '３').length, 3)
  assert.equal(fromRange(5, 1).length, 0)
  assert.equal(fromRange('a', 3).length, 0)
  assert.throws(() => fromRange(1, MAX_RANGE + 1), { name: 'RangeError' })
  assert.equal(rangeCount(1, 40, [7, 23, 99]), 38)
  assert.equal(rangeCount(5, 1), -1)
  assert.equal(toInt('１２'), 12)
  assert.ok(Number.isNaN(toInt('1.5')))
})

test('parseExclude 很寬容', () => {
  assert.deepEqual(parseExclude('3, 7, 10-12'), [3, 7, 10, 11, 12])
  assert.deepEqual(parseExclude('３、７，10～12；15 到 16'), [3, 7, 10, 11, 12, 15, 16])
  assert.deepEqual(parseExclude('10 - 12, abc, 7, 7'), [7, 10, 11, 12])
  assert.deepEqual(parseExclude('12-10'), [10, 11, 12])
  assert.deepEqual(parseExclude(''), [])
  assert.deepEqual(parseExclude(null), [])
})

test('parseDelimited 回原始的列；引號沒關上回 null', () => {
  assert.deepEqual(parseDelimited('a,"b,c"\r\nd,e'), [['a', 'b,c'], ['d', 'e']])
  assert.equal(parseDelimited('a,"b'), null)
  assert.deepEqual(parseDelimited('a\tb', '\t'), [['a', 'b']])
})
