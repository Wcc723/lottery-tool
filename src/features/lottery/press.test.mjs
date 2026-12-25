import { test } from 'node:test'
import assert from 'node:assert/strict'
import { HOLD_MS, holdPress, tooSoon } from './press.mjs'

test('換獎之後半秒內的那一下不算，過了就照常；沒換獎不擋', () => {
  assert.equal(tooSoon(0), false)
  holdPress(1000)
  assert.equal(tooSoon(1120), true)
  assert.equal(tooSoon(1000 + HOLD_MS - 1), true)
  assert.equal(tooSoon(1000 + HOLD_MS), false)
})
