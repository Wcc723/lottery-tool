// node --test src/lib/list-locale.test.mjs：日文的表頭、編碼、範圍號；沒列的語系（zh-tw、en）結果一個字都不變
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { listLocale } from './list-locale.mjs'
import { isHeaderCell, isNameHeader, parse, parseExclude } from './names.mjs'
import { decodeBytes, readTextFile } from '../core/text-file.mjs'
import { parseBulk } from '../features/wheel/wheel.mjs'

const ja = listLocale('ja')
const words = ja.words
/** @param {string} text */
const jaNames = (text) => parse(text, { words, defaultLabel: (i) => `${i + 1}列目` }).people.map((p) => p.name)
/** @param {string} text */
const bulk = (text) => parseBulk(text, ja).map((x) => x.name)

test('只有日文有自己的規則；其他語系、認不得的字都是 undefined', () => {
  assert.ok(ja)
  for (const code of ['zh-tw', 'en', '', null, undefined, 'constructor', '__proto__']) assert.equal(listLocale(code), undefined, String(code))
})

test('日文名單：第一列是「氏名」「名前」「社員番号」這類就不算在名單裡，名字那一欄自動選對', () => {
  assert.deepEqual(jaNames('名前\n参加者A\n参加者B'), ['参加者A', '参加者B'])
  assert.deepEqual(jaNames('お名前\n参加者A\n参加者B'), ['参加者A', '参加者B'])
  assert.deepEqual(jaNames('参加者\n参加者A\n参加者B'), ['参加者A', '参加者B'])
  const r = parse('社員番号\t部署\t氏名\n0001\t営業部\t参加者A\n0002\t総務部\t参加者B', { words })
  assert.deepEqual(r.header, ['社員番号', '部署', '氏名'])
  assert.equal(r.nameCol, 2)
  assert.deepEqual(r.people.map((p) => [p.name, p.extra['部署']]), [['参加者A', '営業部'], ['参加者B', '総務部']])
  assert.deepEqual(parse('氏名,ふりがな,クラス\n生徒A,せいとA,1組', { words }).people.map((p) => p.name), ['生徒A'])
  // 拉丁字母的表頭照舊
  assert.deepEqual(jaNames('Name,Email\nA,a@example.com'), ['A'])
})

test('日文名單：第一列就是要抽的那一筆時不能被當成表頭吃掉', () => {
  for (const first of ['Aチーム', '営業部門', '1年1組', '山田組', '第1班', '中央支店', '名取', '組田', '窓側の席']) {
    assert.deepEqual(jaNames(`${first}\n参加者B\n参加者C`), [first, '参加者B', '参加者C'], first)
  }
  assert.equal(isHeaderCell('チーム', words), true)
  assert.equal(isHeaderCell('Aチーム', words), false)
  assert.equal(isNameHeader('保護者氏名', words), true)
  assert.equal(isNameHeader('部署', words), false)
  assert.equal(isHeaderCell('とても長い見出しの出席番号', words), false, '超過 10 個字不是表頭')
})

test('日文轉盤：CSV、試算表的「景品」「在庫」列拿掉，讀景品那一欄；一行一個時不猜表頭', () => {
  assert.deepEqual(bulk('景品,在庫\nお菓子の詰め合わせ,3\nはずれ,10'), ['お菓子の詰め合わせ', 'はずれ'])
  assert.deepEqual(bulk('番号\t名前\n1\t参加者A\n2\t参加者B'), ['参加者A', '参加者B'])
  assert.deepEqual(bulk('賞品\nはずれ'), ['賞品', 'はずれ'])
  assert.deepEqual(bulk('モノマネ、早口言葉、一発ギャグ'), ['モノマネ', '早口言葉', '一発ギャグ'])
})

test('Shift_JIS 的 CSV（日本的 Excel）讀得對；UTF-8 不受影響', async () => {
  // 「氏名\n参加者」的 Shift_JIS
  const sjis = new Uint8Array([0x8e, 0x81, 0x96, 0xbc, 0x0a, 0x8e, 0x51, 0x89, 0xc1, 0x8e, 0xd2])
  assert.equal(decodeBytes(sjis, ja.encoding), '氏名\n参加者')
  assert.equal(decodeBytes(new TextEncoder().encode('氏名'), ja.encoding), '氏名')
  const file = Object.assign(new Blob([sjis]), { name: '名簿.csv' })
  assert.deepEqual(await readTextFile(file, ja.encoding), { ok: true, text: '氏名\n参加者' })
})

test('日文輸入法的波浪號 〜（U+301C）也是範圍', () => {
  assert.deepEqual(parseExclude('7、20〜22'), [7, 20, 21, 22])
  assert.deepEqual(parseExclude('７，２０～２２'), [7, 20, 21, 22])
})

test('繁中與英文：不傳 words、fallback 時跟以前一樣', () => {
  // 日文的字在繁中不是表頭（以前就不是），繁中的表頭字照舊
  for (const w of ['氏名', '名前', '部署', '社員番号', 'クラス']) assert.equal(isHeaderCell(w), false, w)
  for (const w of ['姓名', '員工姓名', '部門', '座號', 'Name', 'Department']) assert.equal(isHeaderCell(w), true, w)
  assert.deepEqual(parse('姓名,部門\n用戶 A,部門 1').people.map((p) => p.name), ['用戶 A'])
  assert.deepEqual(parseBulk('景品,在庫\n杯子,3').map((x) => x.name), ['景品', '在庫', '杯子', '3'], '不認得日文的表頭，照舊每一格都是項目')
  assert.equal(decodeBytes(new Uint8Array([0xa5, 0xce, 0xa4, 0xe1])), '用戶')
})
