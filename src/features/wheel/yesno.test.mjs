// node --test src/features/wheel/yesno.test.mjs：是非轉盤
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { resetSource, seeded, setSource } from '../../lib/rng.mjs'
import { angleUnderPointer, sectorIndexAt } from './wheel.mjs'
import * as Y from './yesno.mjs'

const EN = { yes: 'YES', no: 'NO', maybe: 'MAYBE' }

test('格子：每個答案的格數一樣、相鄰兩格不同', () => {
  for (const [mode, n, each] of [['two', 8, 4], ['best', 8, 4], ['maybe', 9, 3]]) {
    const s = Y.slicesOf(mode)
    assert.equal(s.length, n)
    for (const a of Y.answersOf(mode)) assert.equal(s.filter((x) => x === a).length, each)
    s.forEach((a, i) => assert.notEqual(a, s[(i + 1) % n], `${mode} 第 ${i} 格`))
    const secs = Y.yesNoSectors(mode, EN)
    assert.ok(secs.every((x) => Math.abs(x.sweep - 360 / n) < 1e-9))
    assert.equal(new Set(secs.map((x) => x.id)).size, n)
  }
})

test('字：整個轉盤同一個字級，兩個答案時夠大', () => {
  const two = Y.yesNoLabels(Y.yesNoSectors('two', EN))
  assert.equal(new Set(two.map((l) => l.size)).size, 1)
  assert.ok(two[0].size >= 24, `兩個答案的字 ${two[0].size}px`)
  assert.ok(Y.yesNoLabels(Y.yesNoSectors('maybe', EN))[0].size >= 14)
})

test('轉一次：指針停在抽到的那一格，角度往前轉', () => {
  setSource(seeded(7))
  try {
    for (const mode of Y.MODES) {
      const st = Y.emptyState(mode)
      for (let i = 0; i < 200; i++) {
        const p = Y.startSpin(st)
        assert.ok(p.to > p.from + 360 * 3)
        Y.finishSpin(st, p)
        assert.equal(sectorIndexAt(Y.yesNoSectors(mode, EN), angleUnderPointer(st.rot)), p.index)
        assert.equal(Y.slicesOf(mode)[p.index], st.last)
      }
      assert.equal(st.counts.yes + st.counts.no + st.counts.maybe, 200)
      assert.equal(st.recent.length, Y.MAX_RECENT)
      if (mode !== 'maybe') assert.equal(st.counts.maybe, 0)
    }
  } finally { resetSource() }
})

test('機會：兩個答案各約一半，三個答案各約三分之一', () => {
  setSource(seeded(20261223))
  try {
    for (const [mode, share] of [['two', 1 / 2], ['maybe', 1 / 3]]) {
      const st = Y.emptyState(mode)
      for (let i = 0; i < 12000; i++) Y.finishSpin(st, Y.startSpin(st))
      for (const a of Y.answersOf(mode)) assert.ok(Math.abs(st.counts[a] / 12000 - share) < 0.02, `${mode} ${a} ${st.counts[a]}`)
    }
  } finally { resetSource() }
})

test('三戰兩勝：先出現兩次的贏，最多三次，下一轉是新的回合', () => {
  assert.equal(Y.roundWinner([]), null)
  assert.equal(Y.roundWinner(['yes', 'no']), null)
  assert.deepEqual(Y.roundWinner(['no', 'yes', 'no']), { answer: 'no', wins: 2, losses: 1 })
  assert.deepEqual(Y.roundWinner(['yes', 'yes']), { answer: 'yes', wins: 2, losses: 0 })
  const st = Y.emptyState('best')
  for (let round = 0; round < 50; round++) {
    let n = 0
    do { Y.finishSpin(st, Y.startSpin(st)); n += 1 } while (!Y.roundWinner(st.round))
    assert.ok(n === 2 || n === 3)
    assert.equal(st.round.length, n)
  }
})

test('換模式：結果與回合重來，次數留著；同一個模式不動；歸零留著模式', () => {
  const st = Y.emptyState('best')
  Y.finishSpin(st, Y.startSpin(st))
  Y.setMode(st, 'best')
  assert.equal(st.round.length, 1)
  Y.setMode(st, 'maybe')
  assert.deepEqual([st.mode, st.last, st.round, st.recent.length], ['maybe', null, [], 1])
  Y.setMode(st, /** @type {any} */ ('x'))
  assert.equal(st.mode, 'maybe')
  Y.resetTally(st)
  assert.deepEqual(st, Y.emptyState('maybe'))
})

test('存檔：讀回來一樣；壞掉的欄位換成安全的值', () => {
  const st = Y.emptyState('best')
  for (let i = 0; i < 5; i++) Y.finishSpin(st, Y.startSpin(st))
  assert.deepEqual(Y.sanitizeState(JSON.parse(JSON.stringify(st))), st)
  for (const bad of [null, 1, 'x', [], {}, { mode: 'nope' }]) assert.equal(Y.sanitizeState(bad), null)
  const odd = Y.sanitizeState({ mode: 'two', rot: 'x', last: 'no', counts: { yes: -3, no: 2.5, maybe: 1e99 }, recent: ['yes', '<b>', 'no'], round: ['yes'] })
  assert.deepEqual([odd.counts, odd.recent, odd.round, odd.last], [{ yes: 0, no: 0, maybe: 0 }, ['yes', 'no'], [], 'no'])
  assert.equal(Y.yesNoSectors('two', EN)[sectorIndexAt(Y.yesNoSectors('two', EN), angleUnderPointer(odd.rot))].name, 'NO')
  assert.equal(Y.sanitizeState({ mode: 'two', last: 'maybe' }).last, null)
})
