// node --test src/lib/persist.test.mjs：自動保存的格式與比對
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { PERSIST_PREFIX, decodeSaved, encodeSaved, fingerprint, sameAsBaseline } from './persist.mjs'

test('key 的開頭', () => {
  assert.equal(PERSIST_PREFIX, 'cs-lottery-tool-')
})

test('encodeSaved 與 decodeSaved 來回一樣', () => {
  const now = new Date('2026-12-03T06:05:00Z')
  const raw = encodeSaved(2, { items: ['用戶 A'], n: 3 }, now)
  assert.deepEqual(JSON.parse(raw), { v: 2, savedAt: '2026-12-03T06:05:00.000Z', data: { items: ['用戶 A'], n: 3 } })
  assert.deepEqual(decodeSaved(raw, 2), { data: { items: ['用戶 A'], n: 3 }, savedAt: '2026-12-03T06:05:00.000Z' })
})

test('decodeSaved：版本不合、壞掉的字串、不是物件都回 null', () => {
  assert.equal(decodeSaved(encodeSaved(1, {}), 2), null)
  assert.equal(decodeSaved('{', 1), null)
  assert.equal(decodeSaved('null', 1), null)
  assert.equal(decodeSaved('[1]', 1), null)
  assert.equal(decodeSaved('{"v":1}', 1), null, '沒有 data')
  assert.equal(decodeSaved('', 1), null)
  assert.equal(decodeSaved(null, 1), null)
  assert.deepEqual(decodeSaved('{"v":1,"data":null}', 1), { data: null, savedAt: null }, 'data 是 null 交給 load() 判斷')
})

test('fingerprint 與 sameAsBaseline', () => {
  const a = fingerprint({ list: ['用戶 A', '用戶 B'], event: null })
  assert.equal(a, fingerprint({ list: ['用戶 A', '用戶 B'], event: null }))
  assert.ok(sameAsBaseline(a, fingerprint({ list: ['用戶 A', '用戶 B'], event: null })))
  assert.ok(!sameAsBaseline(a, fingerprint({ list: ['用戶 A'], event: null })))
  assert.ok(!sameAsBaseline(null, a), '沒有記指紋時一律要寫')
  const loop = {}
  loop.self = loop
  assert.equal(fingerprint(loop), null)
  assert.ok(!sameAsBaseline(a, null))
})
