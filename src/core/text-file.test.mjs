// node --test src/core/text-file.test.mjs：名單檔的種類判斷與解碼
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { ACCEPT, decodeBytes, encodingOf, fileKind, firstFileOf, readTextFile } from './text-file.mjs'

test('fileKind：副檔名優先，沒有副檔名才看 MIME', () => {
  assert.equal(fileKind('名單.csv', ''), 'text')
  assert.equal(fileKind('LIST.TSV', ''), 'text')
  assert.equal(fileKind('a.txt', 'application/octet-stream'), 'text')
  assert.equal(fileKind('尾牙.xlsx', ''), 'excel')
  assert.equal(fileKind('a.numbers', ''), 'excel')
  assert.equal(fileKind('貼上', 'text/plain'), 'text')
  assert.equal(fileKind('photo.png', 'image/png'), 'other')
  assert.equal(fileKind(undefined, undefined), 'other')
})

test('ACCEPT 列文字檔與 Excel 的副檔名', () => {
  for (const ext of ['.csv', '.tsv', '.txt', '.xlsx']) assert.ok(ACCEPT.split(',').includes(ext), ext)
})

test('decodeBytes：UTF-8（含 BOM）、UTF-16 LE／BE、Big5', () => {
  const utf8 = new TextEncoder().encode('用戶 A,部門 1')
  assert.equal(decodeBytes(utf8), '用戶 A,部門 1')
  assert.equal(decodeBytes(new Uint8Array([0xef, 0xbb, 0xbf, ...utf8])), '用戶 A,部門 1')
  const le = Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from('用戶 B', 'utf16le')])
  assert.equal(decodeBytes(le), '用戶 B')
  const be = Buffer.from(le.subarray(2)).swap16()
  assert.equal(decodeBytes(Buffer.concat([Buffer.from([0xfe, 0xff]), be])), '用戶 B')
  // 「用戶」的 Big5 是 A5 CE A4 E1
  assert.equal(decodeBytes(new Uint8Array([0xa5, 0xce, 0xa4, 0xe1])), '用戶')
})

test('firstFileOf：files 優先，再看 items，沒有就是 null', () => {
  const f = { name: 'a.csv' }
  assert.equal(firstFileOf({ files: [f], items: [] }), f)
  assert.equal(firstFileOf({ files: [], items: [{ kind: 'string' }, { kind: 'file', getAsFile: () => f }] }), f)
  assert.equal(firstFileOf({ files: [], items: [] }), null)
  assert.equal(firstFileOf(null), null)
})

test('readTextFile：讀得到文字；Excel、圖片、空檔、太大都回原因', async () => {
  const file = (parts, name, type = '') => Object.assign(new Blob(parts, { type }), { name })
  assert.deepEqual(await readTextFile(file(['用戶 A\n用戶 B'], 'a.csv')), { ok: true, text: '用戶 A\n用戶 B' })
  assert.deepEqual(await readTextFile(file(['x'], 'a.xlsx')), { ok: false, reason: 'excel' })
  assert.deepEqual(await readTextFile(file(['x'], 'a.png', 'image/png')), { ok: false, reason: 'type' })
  assert.deepEqual(await readTextFile(file([], 'a.txt')), { ok: false, reason: 'empty' })
  assert.deepEqual(await readTextFile(file(['  \n'], 'a.txt')), { ok: false, reason: 'empty' })
  const big = { name: 'a.csv', type: '', size: 6 * 1024 * 1024, arrayBuffer: async () => new ArrayBuffer(0) }
  assert.deepEqual(await readTextFile(big), { ok: false, reason: 'tooBig' })
})

test('英文頁：歐美 Windows 的 Excel 存的 CSV（windows-1252），有重音符號的名字不會變亂碼', async () => {
  const names = ['Sofía Muñoz', 'Zoë Peña', 'José Núñez', 'Jürgen Müller']
  const bytes = Uint8Array.from(names.join('\n'), (c) => c.charCodeAt(0)) // 這幾個字在 windows-1252 跟 Latin-1 一樣，一字一位元組
  const file = Object.assign(new Blob([bytes]), { name: 'staff.csv' })
  assert.deepEqual(await readTextFile(file, encodingOf('en')), { ok: true, text: names.join('\n') })
  assert.equal(encodingOf('zh-tw'), 'big5')
  assert.equal(decodeBytes(new Uint8Array([0xa5, 0xce, 0xa4, 0xe1]), encodingOf('zh-tw')), '用戶', '中文頁照舊')
})

test('讀不到的檔案（只在雲端、選好後被移走）：回原因，不是沒反應', async () => {
  const gone = { name: 'a.csv', type: 'text/csv', size: 10, arrayBuffer: async () => { throw new DOMException('x', 'NotReadableError') } }
  assert.deepEqual(await readTextFile(gone), { ok: false, reason: 'unreadable' })
})
