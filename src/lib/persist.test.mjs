// node --test src/lib/persist.test.mjs：自動保存的格式與比對
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { PERSIST_PREFIX, ROOT_KEY_LOCALE, decodeSaved, encodeSaved, fingerprint, localeSegment, persistKeyFor, sameAsBaseline } from './persist.mjs'
import config from '../tool.config.mjs'

test('key 的開頭', () => {
  assert.equal(PERSIST_PREFIX, 'cs-lottery-tool-')
})

test('各語系分開存：根語系沿用上線時的 key，其他語系多一段語系代碼', () => {
  assert.equal(ROOT_KEY_LOCALE, config.rootLocale)
  assert.equal(persistKeyFor('draw', 'zh-tw'), 'cs-lottery-tool-draw')
  assert.equal(persistKeyFor('teams', 'zh-tw'), 'cs-lottery-tool-teams')
  assert.equal(persistKeyFor('draw', 'en'), 'cs-lottery-tool-en-draw')
  assert.equal(persistKeyFor('seats', 'en'), 'cs-lottery-tool-en-seats')
  assert.equal(localeSegment('zh-tw'), '')
  assert.equal(localeSegment('en'), 'en-')
  for (const code of config.locales ?? []) {
    if (code === config.rootLocale) continue
    assert.notEqual(persistKeyFor('draw', code), persistKeyFor('draw', config.rootLocale), code)
    assert.ok(persistKeyFor('draw', code).startsWith(PERSIST_PREFIX), code)
  }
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
