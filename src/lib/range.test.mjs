// node --test src/lib/range.test.mjs：號碼範圍的檢查。正常、跳過、每種錯誤在 features/lottery/setup.test.mjs（同一個函式），這裡補沒測到的
import { test } from 'node:test'
import assert from 'node:assert/strict'
import * as setup from '../features/lottery/setup.mjs'
import { rangeInfo } from './range.mjs'

test('首頁的 setup.mjs 用的是同一個函式', () => {
  assert.equal(setup.rangeInfo, rangeInfo)
})

test('負數、同一個數字、小數', () => {
  assert.equal(rangeInfo({ from: '-3', to: '3', excludeText: '' }).count, 7)
  assert.equal(rangeInfo({ from: 5, to: 5, excludeText: '' }).count, 1)
  assert.equal(rangeInfo({ from: '1.5', to: 5, excludeText: '' }).error, 'missing')
  assert.equal(rangeInfo({ from: 5, to: 5, excludeText: '5' }).error, 'allSkipped')
})
