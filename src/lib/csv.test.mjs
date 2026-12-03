// node --test src/lib/csv.test.mjs：CSV 組字（原型 core.test.mjs 的 LD.csvStringify）與公式注入的處理
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { BOM, csvCell, csvFilename, csvStringify, withBom } from './csv.mjs'
import { parseDelimited } from './names.mjs'

test('RFC 4180 的引號與 CRLF', () => {
  const csv = csvStringify([['a', 'b'], ['c,d', 'e"f'], ['g\nh', null], [' x', 3]])
  assert.equal(csv, 'a,b\r\n"c,d","e""f"\r\n"g\nh",\r\n" x",3')
  assert.equal(csvStringify([]), '')
  assert.equal(csvStringify(null), '')
})

test('跟 names.parseDelimited 來回一樣', () => {
  const rows = [['姓名', '備註'], ['用戶, A', '說 "嗨"\n第二行']]
  assert.deepEqual(parseDelimited(csvStringify(rows), ','), rows)
})

test('公式注入：字串開頭是 = + - @ Tab CR 前面加單引號，數字不加', () => {
  assert.equal(csvCell('=HYPERLINK("http://x","y")'), `"'=HYPERLINK(""http://x"",""y"")"`)
  assert.equal(csvCell('+886'), "'+886")
  assert.equal(csvCell('-2+3+cmd'), "'-2+3+cmd")
  assert.equal(csvCell('@user_a'), "'@user_a")
  assert.equal(csvCell('\t=1'), `'\t=1`)
  assert.equal(csvCell('=1,2'), `"'=1,2"`, '加了單引號之後照樣加雙引號')
  assert.equal(csvCell(-5), '-5', '數字型別不處理')
  assert.equal(csvCell('用戶 A'), '用戶 A')
  assert.equal(csvCell('a=b'), 'a=b', '只看開頭')
  assert.equal(csvCell('@user_a', { guard: false }), '@user_a')
  assert.equal(csvStringify([['@user_a', 1]]), "'@user_a,1")
})

test('BOM 與檔名', () => {
  assert.equal(BOM, '﻿')
  assert.equal(withBom('a,b'), '﻿a,b')
  assert.equal(withBom(withBom('a')), '﻿a', '不重複加')
  const d = new Date(2027, 0, 15, 19, 41, 58)
  assert.equal(csvFilename('draw', d), 'lottery-tool-draw-20270115-1941.csv')
  assert.equal(csvFilename('Teams Result', d), 'lottery-tool-teams-result-20270115-1941.csv')
  assert.match(csvFilename('', d), /^lottery-tool-export-/)
})
