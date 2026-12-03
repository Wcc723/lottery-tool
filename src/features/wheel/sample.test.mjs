// node --test src/features/wheel/sample.test.mjs：轉盤的範例（設計稿的填好狀態）。名稱讀訊息檔，確認訊息檔的 key 都在
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import * as W from './wheel.mjs'
import { sampleState, STALL_ITEMS } from './sample.mjs'

const MSG = JSON.parse(readFileSync(new URL('../../i18n/messages/wheel/zh-tw.json', import.meta.url), 'utf8'))
const stallName = (k) => MSG.sample.stall[k]
const foodName = (k) => MSG.presets.food.items[k]

test('訊息檔有每個範例項目與預設項目的名稱', () => {
  for (const [key] of STALL_ITEMS) assert.equal(typeof stallName(key), 'string', `sample.stall.${key}`)
  for (const preset of W.PRESET_ORDER) {
    assert.equal(typeof MSG.presets[preset].label, 'string', `presets.${preset}.label`)
    for (const [key] of W.PRESETS[preset].items ?? []) assert.equal(typeof MSG.presets[preset].items[key], 'string', `presets.${preset}.items.${key}`)
  }
})

test('攤位轉獎品的範例跟 Wheel.dc.html 一樣', () => {
  const s = sampleState('stall', stallName)
  assert.equal(s.sample, 'stall')
  assert.deepEqual(s.items.map((x) => x.color), ['indigo', 'orange', 'green', 'pink', 'cyan'])
  assert.deepEqual(s.items.map((x) => x.weight), [1, 2, 5, 2, 4])
  assert.deepEqual(s.items.map((x) => x.stock), [3, 4, 17, null, null])
  assert.deepEqual(W.itemsStats(s.items), { count: 5, left: 24, sold: 0, out: 0 })
  assert.equal(s.log.length, 0, '範例不放轉過的紀錄（站長 2026-12-03）')
  assert.equal(s.last, null)
  const secs = W.sectors(W.wheelEntries(s))
  assert.equal(W.readingAt(secs, s.rot), s.items[1].name, '帆布袋在指針下')
})

test('手機的吃什麼範例', () => {
  const s = sampleState('food', foodName)
  assert.equal(s.sample, 'food')
  assert.equal(s.preset, 'food')
  assert.equal(s.items.length, 12)
  assert.equal(s.log.length, 0)
  assert.equal(s.last, null)
  assert.equal(W.readingAt(W.sectors(W.wheelEntries(s)), s.rot), s.items[0].name)
})

test('範例存了再讀回來一樣', () => {
  for (const kind of /** @type {const} */ (['stall', 'food'])) {
    const s = sampleState(kind, kind === 'stall' ? stallName : foodName)
    assert.deepEqual(W.sanitizeState(JSON.parse(JSON.stringify(W.toSaved(s)))), W.toSaved(s), kind)
  }
})
