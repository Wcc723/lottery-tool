// node --test src/features/numbers/numbers.test.mjs：抽號碼與數字轉盤
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { resetSource, seeded, setSource } from '../../lib/rng.mjs'
import { angleUnderPointer, sectorIndexAt } from '../wheel/wheel.mjs'
import * as N from './numbers.mjs'

const range = (from, to, excludeText = '') => N.checkRange({ from: String(from), to: String(to), excludeText })
const nums = (from, to, ex) => N.numbersOf(range(from, to, ex))
const state = (o = {}) => ({ ...N.emptyState('zh-tw'), ...o })
const seededRun = (seed, fn) => { setSource(seeded(seed)); try { return fn() } finally { resetSource() } }

test('一打開：1 到 10、一次一個、抽過的不再出現；中文先看號碼，其他語系先看轉盤', () => {
  assert.deepEqual(N.emptyState('zh-tw'), { view: 'numbers', from: '1', to: '10', count: '1', excludeText: '', keepOut: true, log: [], rot: 0 })
  assert.equal(N.emptyState('en').view, 'wheel')
  assert.deepEqual(N.numbersOf(N.checkRange(N.emptyState('en'))), [1, 2, 3, 4, 5, 6, 7, 8, 9, 10])
})

test('範圍：跳過、負數、錯誤時沒有號碼；太大的號碼擋下來（不然會一直跑）', () => {
  assert.deepEqual(nums(1, 8, '3, 5-6、99'), [1, 2, 4, 7, 8])
  assert.deepEqual(nums(-2, 2), [-2, -1, 0, 1, 2])
  assert.deepEqual(nums(5, 1), [])
  assert.deepEqual(nums(1, 3, '1-3'), [])
  assert.equal(range('9007199254740992', '9007199254740994').error, 'tooBig')
  assert.equal(range('-99999999999', '5').error, 'tooBig')
  assert.equal(range(1, 200000).error, 'tooMany')
  assert.equal(range(999999990, 999999999).valid, true)
  assert.equal(range('', 5).error, 'missing')
})

test('一次抽幾個：1 到 100', () => {
  for (const [v, n] of [['1', 1], ['100', 100], ['１２', 12], ['0', null], ['101', null], ['', null], ['2.5', null], ['-1', null], [null, null]]) assert.equal(N.checkCount(v), n, String(v))
})

test('抽：同一次不重複、都在範圍裡，不夠就全部抽出來', () => {
  const pool = nums(1, 30, '7')
  for (let i = 0; i < 300; i++) {
    const got = N.draw(pool, 10)
    assert.equal(new Set(got).size, 10)
    assert.ok(got.every((n) => n >= 1 && n <= 30 && n !== 7))
  }
  assert.deepEqual([...N.draw([4, 9], 5)].sort(), [4, 9])
  assert.deepEqual(N.draw([], 3), [])
})

test('每個號碼的機會一樣：1 到 10 抽 20,000 次，每個都在期望值的一成以內', () => {
  seededRun(11, () => {
    const pool = nums(1, 10)
    const hits = new Map()
    for (let i = 0; i < 20000; i++) { const [n] = N.draw(pool, 1); hits.set(n, (hits.get(n) ?? 0) + 1) }
    for (const n of pool) assert.ok(Math.abs((hits.get(n) ?? 0) - 2000) < 200, `${n}：${hits.get(n)}`)
  })
})

test('抽過的不再出現：抽到完剛好每個一次；關掉就一直抽得到全部', () => {
  const all = nums(1, 45, '20-25')
  const s = state()
  while (N.poolOf(all, N.outOf(s)).length) N.record(s, N.draw(N.poolOf(all, N.outOf(s)), 4))
  assert.deepEqual(s.log.flat().sort((a, b) => a - b), all)
  assert.equal(N.lastOf(s).length, all.length % 4 || 4)
  s.keepOut = false
  assert.deepEqual(N.poolOf(all, N.outOf(s)), all)
  // 改範圍不用重來：抽過的照樣不出現，新的號碼進來
  s.keepOut = true
  assert.deepEqual(N.poolOf(nums(44, 48), N.outOf(s)), [46, 47, 48])
})

test('100,000 個號碼一次抽 100 個，抽到完都不重複（紀錄不能先丟掉）', () => {
  const all = nums(1, 100000)
  const s = state()
  const order = N.draw(all, all.length)
  for (let i = 0; i < 99900; i += 100) N.record(s, order.slice(i, i + 100))
  const left = N.poolOf(all, N.outOf(s))
  assert.equal(left.length, 100)
  assert.deepEqual(N.draw(left, 100).sort((a, b) => a - b), order.slice(99900).sort((a, b) => a - b))
})

test('紀錄太多時丟最舊的', () => {
  const s = state()
  for (let i = 0; i < N.MAX_LOG / 100 + 5; i++) N.record(s, Array.from({ length: 100 }, (_, k) => i * 100 + k))
  assert.equal(s.log.flat().length, N.MAX_LOG)
  assert.equal(s.log[0][0], 500)
  N.record(s, [])
  assert.equal(s.log.flat().length, N.MAX_LOG)
})

test('跳過的號碼：分隔、範圍、全形、負數都讀得到，看不懂的說出來', () => {
  const read = (t) => N.parseSkip(t)
  assert.deepEqual(read('3、7, 20-25  ３０；1~2').ranges, [[3, 3], [7, 7], [20, 25], [30, 30], [1, 2]])
  assert.deepEqual(read('20 到 25, 9-7, 4 to 6').ranges, [[20, 25], [7, 9], [4, 6]])
  assert.deepEqual(read('-3, -5--2').ranges, [[-3, -3], [-5, -2]])
  assert.deepEqual(read('2 -3').ranges, [[2, 2], [-3, -3]], '空格加負號是另一個號碼')
  assert.deepEqual(read('2 - 3, 5- 7, 1 - -1').ranges, [[2, 3], [5, 7], [-1, 1]])
  assert.deepEqual(read('7, abc, 2.5, 1-2-3'), { ranges: [[7, 7]], unread: ['abc', '2.5', '1-2-3'] })
  assert.deepEqual(read(''), { ranges: [], unread: [] })
  assert.deepEqual(range(-5, 5, '-3, 2').skipped, [-3, 2])
  assert.deepEqual(range(1, 5, '1-999999999999').error, 'allSkipped')
  assert.deepEqual(range(1, 5, '4, x').unread, ['x'])
})

test('點號碼牌：點一下加、再點一下拿掉，連續三個以上才合併，讀回來一樣', () => {
  assert.equal(N.formatSkip([[7, 8], [3, 3], [20, 21], [22, 22]], ', '), '3, 7, 8, 20-22')
  assert.equal(N.formatSkip([], ', '), '')
  let text = ''
  for (const n of [5, 3, 4, 9]) text = N.toggleSkip(text, n, '、')
  assert.equal(text, '3-5、9')
  assert.deepEqual(range(1, 10, text).skipped, [3, 4, 5, 9])
  assert.equal(N.toggleSkip(text, 4, '、'), '3、5、9')
  assert.equal(N.toggleSkip('-4, -3', -2, ', '), '-4--2')
  assert.deepEqual(range(-5, 5, '-4--2').skipped, [-4, -3, -2])
  assert.equal(N.toggleSkip('20-25', 4, ', '), '4, 20-25', '範圍外打好的留著')
  assert.equal(N.toggleSkip('abc 4', 7, ', '), '4, 7, abc', '看不懂的也留著')
  const typo = N.toggleSkip('1....3', 5, ', ')
  assert.deepEqual(N.parseSkip(typo), { ranges: [[5, 5]], unread: ['1....3'] }, '打錯的字點完號碼牌還是打錯的字')
  assert.equal(N.toggleSkip('1-100000, 3-9', 5, ', '), '1-4, 6-100000', '重疊的範圍一起拿掉')
})

test('號碼牌：60 張以內才畫，全部跳過也要畫；跳過、抽過、這次抽到分得出來', () => {
  assert.equal(N.hasBoard(range(1, 60)), true)
  assert.equal(N.hasBoard(range(0, 60)), false)
  assert.equal(N.hasBoard(range(-1, 5)), true)
  assert.equal(N.hasBoard(range(5, 1)), false)
  assert.equal(N.hasBoard(range(1, 3, '1-3')), true)
  const s = state({ log: [[1], [4, 2]] })
  assert.deepEqual(N.boardOf(range(1, 5, '3'), N.outOf(s), N.lastOf(s)), [
    { num: 1, state: 'out', hit: false }, { num: 2, state: 'out', hit: true }, { num: 3, state: 'skipped', hit: false },
    { num: 4, state: 'out', hit: true }, { num: 5, state: 'in', hit: false },
  ])
  assert.deepEqual(N.recentOf(s, 10), [4, 2, 1], '新的一批在前面，批次裡照抽出的順序')
  assert.deepEqual(N.recentOf(s, 2), [4, 2])
})

test('轉盤上的號碼：之前抽過的拿掉，最近一次的留著變灰；轉動中格子不變', () => {
  const all = nums(1, 6)
  const s = state({ log: [[1], [4, 2]] })
  assert.deepEqual(N.wheelNumbers(all, s), { nums: [2, 3, 4, 5, 6], spent: new Set([4, 2]) })
  assert.deepEqual(N.wheelNumbers(all, s, []), { nums: [3, 5, 6], spent: new Set() })
  assert.deepEqual(N.wheelNumbers(all, s, [5]), { nums: [3, 5, 6], spent: new Set([5]) })
  s.keepOut = false
  assert.deepEqual(N.wheelNumbers(all, s), { nums: all, spent: new Set() })
  assert.deepEqual(N.wheelNumbers(all, s, [5]), { nums: all, spent: new Set([5]) })
})

test('扇區：每格一樣大、拿掉幾個之後顏色不變、相鄰不同色', () => {
  const all = nums(1, 10)
  const full = N.numberSectors(all, { nums: all, spent: new Set() })
  assert.ok(full.every((x) => Math.abs(x.sweep - 36) < 1e-9))
  full.forEach((x, i) => assert.notEqual(x.color, full[(i + 1) % 10].color, `第 ${i} 格`))
  const some = N.numberSectors(all, { nums: [2, 5, 9], spent: new Set([5]) })
  assert.deepEqual(some.map((x) => [x.name, x.color, x.spent]), [['2', full[1].color, false], ['5', full[4].color, true], ['9', full[8].color, false]])
})

test('字：整個轉盤同一種寫法、同一個字級；10 格、30 格夠大，60 格還看得到，1000 格不寫', () => {
  const labels = (a, b) => { const all = nums(a, b); return N.numberLabels(N.numberSectors(all, { nums: all, spent: new Set() }), all) }
  for (const [a, b, mode, min] of [[7, 7, 'tangent', 44], [1, 2, 'tangent', 44], [1, 10, 'tangent', 40], [1, 30, 'radial', 26], [1, 45, 'radial', 18], [1, 60, 'radial', 14], [1, 100, 'radial', 9], [-5, 5, 'tangent', 36]]) {
    const l = labels(a, b)
    assert.deepEqual([...new Set(l.map((x) => x.mode))], [mode], `${a} 到 ${b}`)
    assert.equal(new Set(l.map((x) => x.size)).size, 1)
    assert.ok(l[0].size >= min, `${a} 到 ${b} 的字 ${l[0].size}`)
  }
  assert.ok(labels(1, 1000).every((x) => x.mode === 'none'))
  assert.deepEqual(N.numberLabels([], []), [])
})

test('倒過來會看錯的號碼加底線：只有對方也在範圍裡才加', () => {
  const marked = (a, b) => { const all = nums(a, b); const has = new Set(all); return all.filter((n) => N.looksTurned(n, has)) }
  assert.deepEqual(marked(1, 10), [6, 9])
  assert.deepEqual(marked(1, 8), [])
  assert.deepEqual(marked(1, 45), [6, 9])
  assert.deepEqual(marked(1, 100), [6, 9, 16, 18, 19, 61, 66, 68, 81, 86, 89, 91, 98, 99])
  assert.deepEqual(marked(-9, -6), [])
  const all = nums(1, 10)
  const l = N.numberLabels(N.numberSectors(all, { nums: all, spent: new Set() }), all)
  assert.deepEqual(l.map((x) => ('under' in x && x.under) === true), all.map((n) => n === 6 || n === 9))
})

test('轉到指定的號碼：指針停在那一格，角度往前轉；連抽好幾個時每次比較短', () => {
  seededRun(3, () => {
    let rot = N.START_ROT
    for (const n of [1, 2, 3, 7, 60, 1000]) {
      const all = nums(1, n)
      const secs = N.numberSectors(all, { nums: all, spent: new Set() })
      for (let i = 0; i < 100; i++) {
        const [num] = N.draw(all, 1)
        const p = N.spinTo(all, num, rot, i % 2 ? 1 : 5)
        assert.ok(p.to >= p.from + (i % 2 ? 1440 : 360))
        rot = p.to % 360
        assert.equal(secs[sectorIndexAt(secs, angleUnderPointer(rot))].name, String(num))
      }
    }
    for (let k = 2; k <= N.SPIN_EACH_MAX; k++) assert.ok(N.spinMs(k) * k <= 7500, `${k} 個總共 ${N.spinMs(k) * k} 毫秒`)
  })
})

test('存檔：讀得回來；被改過的欄位用預設，不能用的整份不要', () => {
  const s = state({ view: 'wheel', to: '45', count: '3', excludeText: '7', keepOut: false, log: [[3, 1, 9]], rot: 123.5 })
  assert.deepEqual(N.sanitizeState(JSON.parse(JSON.stringify(N.toSaved(s))), 'zh-tw'), s)
  for (const bad of [null, 1, 'x', {}, { log: 'x' }]) assert.equal(N.sanitizeState(bad, 'en'), null)
  assert.deepEqual(N.sanitizeState({ log: [[1, 1, 2.5, 'x', 2], [], 'x', [1e12]], view: 'z', from: 3, to: 'x'.repeat(50), keepOut: 'no', rot: 'NaN' }, 'en'), { ...N.emptyState('en'), log: [[1, 2]] })
})

test('同一段貼一千次也只展開一次；改過的存檔，欄位顯示得了的才留', () => {
  const t0 = performance.now()
  assert.equal(range(1, 100000, Array(1000).fill('1-99999').join(',')).count, 1)
  assert.ok(performance.now() - t0 < 500, '重疊的範圍沒有先接起來')
  const s = N.sanitizeState({ log: [], from: '１', to: '1.5', count: ' 3 ' }, 'en')
  assert.deepEqual([s.from, s.to, s.count], ['1', '', '3'])
  const longest = Array.from({ length: 99999 }, (_, i) => String(-999999999 + i)).join(', ')
  assert.equal(range(-999999999, -999900000, longest).count, 1, '最長的清單也放得下')
  assert.deepEqual(range(1, 5, '1'.padEnd(N.MAX_SKIP_TEXT, ' ')).unread, ['…'], '到上限就不能當成完整的')
})
