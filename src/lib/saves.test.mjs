// node --test src/lib/saves.test.mjs：使用者按「儲存」存的各份
import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  MAX_SAVES, MAX_SAVE_NAME, SAVES_VERSION, addSave, cleanSaveName, findSave, formatSaveTime, makeSaveId, parseSaves, removeSave,
  renameSave, saveList, savesKey, stringifySaves,
} from './saves.mjs'

const entry = (id, name = `存檔 ${id}`, extra = {}) => ({ id, name, savedAt: '2026-12-03T06:05:00.000Z', v: 1, data: { list: ['用戶 A'] }, ...extra })

test('key：根語系沿用上線時的 key，其他語系多一段語系代碼', () => {
  assert.equal(savesKey('wheel', 'zh-tw'), 'cs-lottery-tool-wheel-saves')
  assert.equal(savesKey('draw', 'zh-tw'), 'cs-lottery-tool-draw-saves')
  assert.equal(savesKey('draw', 'en'), 'cs-lottery-tool-en-draw-saves')
  assert.equal(savesKey('teams', 'en'), 'cs-lottery-tool-en-teams-saves')
})

test('cleanSaveName：控制字元、連續空白、長度', () => {
  assert.equal(cleanSaveName('  年終\n抽獎  \t第二場 '), '年終 抽獎 第二場')
  assert.equal(cleanSaveName(''), '')
  assert.equal(cleanSaveName('   '), '')
  assert.equal(cleanSaveName(null), '')
  assert.equal(cleanSaveName('a'.repeat(100)).length, MAX_SAVE_NAME)
  assert.equal(Array.from(cleanSaveName('🎉'.repeat(50))).length, MAX_SAVE_NAME, 'emoji 照一個字算，不切半')
})

test('stringifySaves 與 parseSaves 來回一樣', () => {
  const items = [entry('a'), entry('b')]
  assert.deepEqual(parseSaves(stringifySaves(items)), items)
  assert.equal(JSON.parse(stringifySaves(items)).v, SAVES_VERSION)
})

test('parseSaves：壞掉的整份丟掉，不合的那一份丟掉', () => {
  assert.deepEqual(parseSaves(null), [])
  assert.deepEqual(parseSaves('{'), [])
  assert.deepEqual(parseSaves('[]'), [])
  assert.deepEqual(parseSaves(JSON.stringify({ v: 99, items: [entry('a')] })), [], '清單格式版本不合')
  const raw = JSON.stringify({
    v: SAVES_VERSION,
    items: [
      entry('a'),
      entry('a', '重複的 id'),
      entry('', '沒有 id'),
      entry('c', '   '),
      entry('d', '時間壞了', { savedAt: 'x' }),
      entry('e', '版本不是整數', { v: '1' }),
      { id: 'f', name: '沒有 data', savedAt: '2026-12-03T06:05:00.000Z', v: 1 },
      'x',
      entry('g', '  名稱  會整理 '),
    ],
  })
  const out = parseSaves(raw)
  assert.deepEqual(out.map((x) => x.id), ['a', 'g'])
  assert.equal(out[1].name, '名稱 會整理')
  const many = JSON.stringify({ v: SAVES_VERSION, items: Array.from({ length: 30 }, (_, i) => entry(`s${i}`)) })
  assert.equal(parseSaves(many).length, MAX_SAVES)
})

test('addSave：新的放最前面、滿了不加、名稱空的不加', () => {
  let items = []
  for (let i = 0; i < MAX_SAVES; i++) {
    const r = addSave(items, entry(`s${i}`))
    assert.equal(r.error, null)
    items = r.items
  }
  assert.equal(items[0].id, `s${MAX_SAVES - 1}`)
  const full = addSave(items, entry('x'))
  assert.equal(full.error, 'full')
  assert.equal(full.items, items)
  assert.equal(addSave([], entry('x', '  ')).error, 'name')
  assert.equal(addSave([], entry('x', ' 第一場 ')).items[0].name, '第一場')
})

test('renameSave、removeSave、findSave、saveList', () => {
  const items = [entry('a'), entry('b')]
  const renamed = renameSave(items, 'b', ' 新名字 ')
  assert.equal(findSave(renamed, 'b').name, '新名字')
  assert.equal(findSave(items, 'b').name, '存檔 b', '原本的清單不變')
  assert.equal(renameSave(items, 'zz', '新名字'), null)
  assert.equal(renameSave(items, 'a', '   '), null)
  assert.deepEqual(removeSave(items, 'a').map((x) => x.id), ['b'])
  assert.deepEqual(removeSave(items, 'zz').map((x) => x.id), ['a', 'b'])
  assert.equal(findSave(items, 'zz'), null)
  assert.deepEqual(saveList(items)[0], { id: 'a', name: '存檔 a', savedAt: '2026-12-03T06:05:00.000Z' })
})

test('makeSaveId：開頭是 s、同一毫秒靠亂數分開', () => {
  const a = makeSaveId(1764741900000, () => 0)
  const b = makeSaveId(1764741900000, () => 0.5)
  assert.match(a, /^s[0-9a-z]+$/)
  assert.notEqual(a, b)
  assert.ok(a.length <= 64)
})

test('formatSaveTime：繁中 24 小時制、en 照 Intl、不是今年加年份', () => {
  const now = new Date(2026, 11, 3, 15, 0)
  const d = new Date(2026, 11, 3, 14, 5)
  assert.equal(formatSaveTime(d, 'zh-tw', now), '12/3 14:05')
  assert.equal(formatSaveTime(d, 'en', now), 'Dec 3, 2:05 PM')
  assert.match(formatSaveTime(new Date(2025, 0, 2, 9, 0), 'zh-tw', now), /^2025\/1\/2 09:00$/)
  assert.match(formatSaveTime(new Date(2025, 0, 2, 9, 0), 'en', now), /2025/)
  assert.equal(formatSaveTime('x', 'en', now), '')
})
