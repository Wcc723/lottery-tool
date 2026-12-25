// node --test src/features/teams/state.test.mjs：範例、按「開始分組」、只重分一組、保存與讀回（state.mjs）
import { test, describe } from 'node:test'
import assert from 'node:assert/strict'
import {
  DEFAULT_COUNT, DEFAULT_SIZE, SAMPLE_PLANS, fromSaved, parseRoster, placeholderText, redrawResult, resultGroups, runSplit, sampleList,
  sampleState, savedResult, toSaved,
} from './state.mjs'
import { refFor, valueOf } from './groups.mjs'
import { sampleTextFor } from './messages.fixture.mjs'

const ZH = sampleTextFor('zh-tw')
const EN = sampleTextFor('en')
const zhState = () => sampleState('zh-tw', ZH.sample, ZH.parse, ZH.dupLabel)
const enState = () => sampleState('en', EN.sample, EN.parse, EN.dupLabel)
const groupOf = (/** @type {string[][]} */ groups, /** @type {string} */ id) => groups.findIndex((g) => g.includes(id))

/**
 * 測試用的三條條件（範例名單第幾個人，0 起算；原本放在範例裡，站長 2026-12-03 拿掉範例條件後搬到這裡）：
 * 不同組 3 人、依班級平均分、同一組 5 人（分 6 組時放不下，分 5 組放得下）
 * @param {import('./state.mjs').TeamsState} s @returns {import('./state.mjs').TeamsRule[]}
 */
function testRules(s) {
  const people = parseRoster(s.listText, ZH.parse).people
  const refs = (/** @type {number[]} */ idx) => idx.map((i) => refFor(people[i], people))
  return [
    { id: 'r1', kind: 'apart', names: refs([2, 6, 15]) },
    { id: 'r2', kind: 'balance', column: '班級', col: null },
    { id: 'r3', kind: 'together', names: refs([5, 12, 14, 13, 11]) },
  ]
}

describe('範例', () => {
  test('zh：24 個一看就是假的名字、班級一欄，條件預設是空的，範例結果完全隨機', () => {
    const s = zhState()
    const parsed = parseRoster(s.listText, ZH.parse)
    assert.equal(parsed.count, 24)
    assert.deepEqual(parsed.columns, ['姓名', '班級'])
    assert.ok(parsed.people.every((p) => /^用戶 [A-Z]{1,2}$/.test(p.name)), '名字都是用戶 A 這種')
    assert.deepEqual(parsed.duplicates, [], '分組的範例不放同名')
    assert.equal(parsed.people[0].extra['班級'], '甲班')
    assert.equal(parsed.people[1].extra['班級'], '乙班')
    assert.deepEqual(s.rules, [], '不放範例條件（站長 2026-12-03）')
    assert.equal(s.sample, 'zh-tw')
    assert.equal(s.count, SAMPLE_PLANS['zh-tw'].groups)
    const r = s.result
    assert.ok(r)
    if (!r) return
    assert.equal(r.sample, true)
    assert.deepEqual(r.off, [])
    assert.deepEqual(r.applied, [])
    assert.deepEqual(r.groups.map((g) => g.length), [4, 4, 4, 4, 4, 4])
    assert.equal(r.nameLabel, '姓名')
    assert.deepEqual(r.columns, ['班級'])
    assert.deepEqual(zhState(), s, '固定種子：每次（SSR 與瀏覽器）算出一樣的結果')
  })

  test('en：25 個 Student、Homeroom 一欄，提示字也是假名字', () => {
    const s = enState()
    const parsed = parseRoster(s.listText, EN.parse)
    assert.equal(parsed.count, 25)
    assert.deepEqual(parsed.columns, ['Name', 'Homeroom'])
    assert.equal(parsed.people[0].name, 'Student A')
    assert.equal(parsed.people[24].name, 'Student Y')
    assert.deepEqual(s.rules, [])
    assert.deepEqual(s.result?.groups.map((g) => g.length), [5, 4, 4, 4, 4, 4])
    assert.deepEqual(s.result?.off, [])
    assert.equal(placeholderText(EN.sample), 'Student A\nStudent B\nStudent C')
    assert.equal(placeholderText(ZH.sample), '用戶 A\n用戶 B\n用戶 C')
    assert.ok(!sampleList(EN.sample, 3).includes('\r'))
  })
})

describe('開始分組', () => {
  test('做不到的條件拿掉，其他照套用；整體做不到時沒有結果', () => {
    const s = zhState()
    const parsed = parseRoster(s.listText, ZH.parse)
    const rules = testRules(s)
    const six = runSplit({ parsed, rules, split: 'count', count: 6, size: 4, sample: false, dupLabel: ZH.dupLabel })
    const r = six.result
    assert.ok(r)
    if (!r) return
    assert.deepEqual(r.off, ['together'], '分 6 組時同一組那條放不下，先不套用')
    assert.deepEqual(r.applied.map((a) => a.kind), ['apart', 'balance'])
    assert.deepEqual(Object.keys(six.dynamic), [], '放不下是事先就看得出來的，不是分的時候才發現')
    const apart = [2, 6, 15].map((i) => parsed.people[i].id)
    assert.equal(new Set(apart.map((id) => groupOf(r.groups, id))).size, 3, '不同組成立')
    for (const g of resultGroups(r)) assert.equal(g.filter((p) => valueOf(p, '班級') === '甲班').length, 2, '每組甲班 2 人')
    const run = runSplit({ parsed, rules, split: 'count', count: 5, size: 4, sample: false, dupLabel: ZH.dupLabel })
    assert.ok(run.result)
    assert.deepEqual(run.result?.off, [], '分 5 組時同一組那條也放得下')
    assert.equal(run.result?.sample, false)
    const bad = runSplit({ parsed, rules, split: 'count', count: 30, size: 4, sample: false })
    assert.equal(bad.result, null)
    assert.equal(bad.error?.code, 'too-many-groups')
  })

  test('分的時候才發現排不出來的條件：記在 dynamic，用那條的 id', () => {
    const parsed = parseRoster('A\nB\nC\nD\nE\nF', ZH.parse)
    const ref = (/** @type {string} */ name) => ({ name, nth: 0 })
    /** @type {import('./state.mjs').TeamsRule[]} */
    const rules = [
      { id: 'x1', kind: 'apart', names: [ref('A'), ref('B')] },
      { id: 'x2', kind: 'apart', names: [ref('B'), ref('C')] },
      { id: 'x3', kind: 'apart', names: [ref('A'), ref('C')] },
    ]
    const run = runSplit({ parsed, rules, split: 'count', count: 2, size: 4, sample: false })
    assert.ok(run.result)
    assert.deepEqual(Object.keys(run.dynamic), ['x3'])
    assert.equal(run.dynamic.x3.code, 'unsatisfiable')
    assert.equal(run.dynamic.x3.rule, 2)
    assert.deepEqual(run.result?.off, ['apart'])
  })

  test('只重分一組：回新的結果，不動原本的', () => {
    const s = zhState()
    const r = /** @type {NonNullable<typeof s.result>} */ (s.result)
    const before = JSON.stringify(r)
    const out = redrawResult(r, 1)
    assert.equal(JSON.stringify(r), before)
    assert.deepEqual(out.result.groups.flat().sort(), r.groups.flat().sort())
    assert.ok(out.moved > 0)
    assert.equal(out.total, 4)
    assert.equal(out.members.length, 4)
  })
})

describe('保存與讀回', () => {
  test('存了再讀回來一樣（條件換新的 id）', () => {
    const s = zhState()
    s.sample = null
    s.rules = testRules(s)
    s.seq = 7
    const back = fromSaved(JSON.parse(JSON.stringify(toSaved(s))), 'zh-tw')
    assert.ok(back && typeof back === 'object')
    if (!back || typeof back !== 'object') return
    assert.equal(back.listText, s.listText)
    assert.deepEqual(back.rules, s.rules)
    assert.deepEqual(back.result, s.result)
    assert.equal(back.stale, false)
    // 名單改過、還沒重分：重新整理後「設定改過了」的提醒要還在；以前的存檔沒有這一格，當沒改過
    const again = (/** @type {object} */ more) => { const x = fromSaved({ ...JSON.parse(JSON.stringify(toSaved(s))), ...more }, 'zh-tw'); return x && typeof x === 'object' ? x.stale : null }
    s.stale = true
    assert.equal(again({}), true)
    assert.equal(again({ result: null }), false, '沒有結果就沒有過期')
    assert.equal(again({ stale: undefined }), false)
  })

  test('另一個語系原封不動的範例不帶過來；壞掉的資料回 null', () => {
    const zhSaved = JSON.parse(JSON.stringify(toSaved(zhState())))
    assert.equal(fromSaved(zhSaved, 'en'), 'sample')
    assert.ok(typeof fromSaved(zhSaved, 'zh-tw') === 'object')
    assert.equal(fromSaved(null, 'zh-tw'), null)
    assert.equal(fromSaved({ listText: 3 }, 'zh-tw'), null)
    assert.equal(fromSaved('x', 'zh-tw'), null)
  })

  test('每個欄位各自驗：不合的用預設值', () => {
    const back = fromSaved({
      listText: 'A\nB\nC', split: 'weird', count: 1, size: 'x',
      rules: [null, { kind: 'apart', names: [{ name: 'A', nth: -2 }, { name: 3 }, 'B'] }, { kind: 'balance', column: 5, col: 'x' }, { kind: 'nope' }],
      sample: 7, result: { people: [{ id: 'r1', name: 'A', extra: {} }], groups: [['r1', 'r9']] },
    }, 'zh-tw')
    assert.ok(back && typeof back === 'object')
    if (!back || typeof back !== 'object') return
    assert.equal(back.split, 'count')
    assert.equal(back.count, DEFAULT_COUNT)
    assert.equal(back.size, DEFAULT_SIZE)
    assert.deepEqual(back.rules, [
      { id: 'r1', kind: 'apart', names: [{ name: 'A', nth: 0 }] },
      { id: 'r2', kind: 'balance', column: '', col: null },
    ])
    assert.equal(back.sample, null)
    assert.equal(back.result, null, '結果的 id 對不到人就不要')
  })

  test('結果：每個人只出現一次、每組的 id 都對得到人', () => {
    const people = [{ id: 'a', name: 'A', extra: { x: '1', y: 2 } }, { id: 'b', name: 'B', extra: {} }]
    const ok = savedResult({ people, groups: [['a'], ['b']], applied: [{ kind: 'apart', ids: ['a', 'zz'] }, { kind: 'balance', column: 'x' }, { kind: 'bad' }], off: ['together', 'x'], columns: ['x', 1] })
    assert.deepEqual(ok?.people[0].extra, { x: '1' })
    assert.deepEqual(ok?.applied, [{ kind: 'apart', ids: ['a'] }, { kind: 'balance', column: 'x' }])
    assert.deepEqual(ok?.off, ['together'])
    assert.deepEqual(ok?.columns, ['x'])
    assert.equal(savedResult({ people, groups: [['a', 'a'], ['b']] }), null, '重複')
    assert.equal(savedResult({ people, groups: [['a']] }), null, '少了一個人')
    assert.equal(savedResult({ people: [...people, people[0]], groups: [['a'], ['b']] }), null, 'id 重複')
  })
})
