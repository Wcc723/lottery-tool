// node --test src/lib/sample.test.mjs：範例資料的編號
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { columnLabel, fill, sampleGroup, sampleHandle, sampleNames } from './sample.mjs'

test('columnLabel 照試算表欄名', () => {
  assert.deepEqual([0, 1, 25, 26, 27, 51, 52, 701, 702].map(columnLabel), ['A', 'B', 'Z', 'AA', 'AB', 'AZ', 'BA', 'ZZ', 'AAA'])
  assert.throws(() => columnLabel(-1))
  assert.throws(() => columnLabel(1.5))
})

test('fill 只換有給的佔位符', () => {
  assert.equal(fill('用戶 {x}', { x: 'A' }), '用戶 A')
  assert.equal(fill('{x} of {n}', { x: 'B' }), 'B of {n}')
})

test('sampleNames：總數剛好、用戶 C 與用戶 F 各兩個，其他都不重複', () => {
  const names = sampleNames(128, '用戶 {x}')
  assert.equal(names.length, 128)
  assert.equal(names[0], '用戶 A')
  const count = (n) => names.filter((x) => x === n).length
  assert.equal(count('用戶 C'), 2)
  assert.equal(count('用戶 F'), 2)
  assert.equal(new Set(names).size, 126)
  assert.ok(names.includes('用戶 AA'))
  assert.deepEqual(sampleNames(5, 'User {x}', { repeat: [] }), ['User A', 'User B', 'User C', 'User D', 'User E'])
  assert.deepEqual(sampleNames(3, 'Student {x}'), ['Student A', 'Student B', 'Student C'], '太短時不放重複的')
  assert.deepEqual(sampleNames(0, 'x {x}'), [])
})

test('sampleGroup 部門 1 到 4 輪流；sampleHandle 全小寫', () => {
  assert.deepEqual([0, 1, 2, 3, 4].map((i) => sampleGroup(i, '部門 {n}')), ['部門 1', '部門 2', '部門 3', '部門 4', '部門 1'])
  assert.deepEqual([0, 1, 26].map(sampleHandle), ['@user_a', '@user_b', '@user_aa'])
})
