// node --test src/lib/rng.test.mjs：亂數（原型 core.test.mjs 的 LD.rng）
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { float, int, pickWeighted, sample, sampleIndexes, seeded, shuffle, withSource } from './rng.mjs'

test('int 落在 [0, n) 而且是整數', () => {
  for (const n of [1, 2, 3, 7, 10, 1000, 2 ** 31, 2 ** 32]) {
    for (let i = 0; i < 500; i++) {
      const v = int(n)
      assert.ok(Number.isInteger(v) && v >= 0 && v < n, `int(${n}) 給了 ${v}`)
    }
  }
})

test('int 拒絕不合法的 n', () => {
  for (const n of [0, -1, NaN, 2 ** 32 + 1]) assert.throws(() => int(n), { name: 'RangeError' })
})

test('int 用拒絕取樣：超過界線的值會重抽', () => {
  // 2^32 % 3 === 1，所以 n = 3 時 0xFFFFFFFF 是唯一要丟掉的值
  const seq = [0xFFFFFFFF, 5]
  const v = withSource(() => /** @type {number} */ (seq.shift()), () => int(3))
  assert.equal(v, 2)
  assert.equal(seq.length, 0)
})

test('int 大致平均', () => {
  const counts = new Array(6).fill(0)
  for (let i = 0; i < 60000; i++) counts[int(6)]++
  for (const c of counts) assert.ok(c > 9300 && c < 10700, `有一格是 ${c}，離 10000 太遠`)
})

test('float 在 [0, 1)', () => {
  for (let i = 0; i < 1000; i++) {
    const f = float()
    assert.ok(f >= 0 && f < 1)
  }
})

test('shuffle 回排列過的副本；sample 回不重複的元素', () => {
  const arr = Array.from({ length: 50 }, (_, i) => i)
  const s = shuffle(arr)
  assert.deepEqual([...s].sort((a, b) => a - b), arr)
  assert.deepEqual(arr, Array.from({ length: 50 }, (_, i) => i), '原本的陣列不動')
  const k = sample(arr, 20)
  assert.equal(k.length, 20)
  assert.equal(new Set(k).size, 20)
  assert.equal(sample(arr, 999).length, 50, 'k 超過就全部')
  assert.equal(sample([], 3).length, 0)
  assert.deepEqual(shuffle(null), [])
  assert.equal(new Set(sampleIndexes(1e9, 5)).size, 5, 'n 很大也只取 k 個')
})

test('pickWeighted 照權重，權重 0 不會被選到', () => {
  const counts = [0, 0, 0]
  for (let i = 0; i < 30000; i++) counts[pickWeighted([1, 0, 3])]++
  assert.equal(counts[1], 0)
  const ratio = counts[2] / counts[0]
  assert.ok(ratio > 2.7 && ratio < 3.3, `比例 ${ratio}`)
  assert.throws(() => pickWeighted([0, 0]), { name: 'RangeError' })
  assert.throws(() => pickWeighted([1, -1]), { name: 'RangeError' })
  assert.throws(() => pickWeighted([]), { name: 'RangeError' })
})

test('固定種子每次結果一樣，withSource 跑完換回 crypto', () => {
  const a = withSource(seeded(7), () => shuffle([1, 2, 3, 4, 5, 6, 7, 8]))
  const b = withSource(seeded(7), () => shuffle([1, 2, 3, 4, 5, 6, 7, 8]))
  assert.deepEqual(a, b)
  assert.throws(() => withSource(seeded(1), () => { throw new Error('x') }))
  const c = Array.from({ length: 8 }, () => int(1000))
  const d = Array.from({ length: 8 }, () => int(1000))
  assert.notDeepEqual(c, d, '丟錯之後也換回了 crypto')
})
