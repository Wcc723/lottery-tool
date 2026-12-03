// node --test src/lib/format.test.mjs：時間格式（原型 core.test.mjs 的 fmtTime、fmtDateTime、fileStamp）加依語系的版本
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { fileStamp, fmtDateTime, fmtTime, formatDate, formatTime, toDate } from './format.mjs'

const d = new Date(2027, 0, 15, 9, 5, 7)

test('固定格式：fmtTime、fmtDateTime、fileStamp', () => {
  assert.equal(fmtTime(d), '09:05:07')
  assert.equal(fmtDateTime(d), '2027-01-15 09:05:07')
  assert.equal(fileStamp(d), '20270115-0905')
  assert.equal(fmtDateTime(d.toISOString()), '2027-01-15 09:05:07', 'ISO 字串也收')
  assert.ok(toDate(null) instanceof Date)
})

test('依語系：繁中 24 小時制，en 是 Intl 的 medium', () => {
  const evening = new Date(2027, 0, 15, 19, 41, 58)
  assert.equal(formatTime(evening, 'zh-tw'), '19:41:58')
  assert.match(formatTime(evening, 'en'), /^7:41:58\sPM$/u)
  assert.equal(formatDate(evening, 'zh-tw'), '2027年1月15日')
  assert.equal(formatDate(evening, 'en'), 'Jan 15, 2027')
  assert.throws(() => formatTime(evening, 'xx'))
})
