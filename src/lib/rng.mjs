// 亂數：crypto.getRandomValues 加拒絕取樣，每個值的機率一樣。原型 core/rng.js 原樣移植（LD.rng 改成具名匯出）。
// 結果先決定，再播動畫：抽獎、轉盤、分組、換座位都先用這裡算出結果，動畫只負責揭曉。
// 測試與示範可以換成固定種子的來源：withSource(seeded(42), () => shuffle(list))。純函式，src/lib/rng.test.mjs。
//
// 用法：
//   import { int, shuffle, sample, pickWeighted, seeded, withSource } from '../lib/rng.mjs'
//   int(6)                 0 到 5
//   float()                [0, 1)，53 位元
//   shuffle(list)          Fisher-Yates，回新陣列，不動原本的
//   sample(list, k)        k 個不重複的元素（list 比 k 短就全部），順序隨機；sampleIndexes(n, k) 回索引
//   pickWeighted([1, 0, 3]) 依權重選索引（轉盤的扇形），權重 >= 0、至少一個 > 0

/** @typedef {() => number} Source 回傳 0 到 2^32 - 1 的整數 */

const TWO32 = 4294967296
/** @type {Uint32Array | null} */
let buf = null
let pos = 0

/** @type {Source} */
function cryptoSource() {
  const c = globalThis.crypto
  if (!c || typeof c.getRandomValues !== 'function') throw new Error('rng：這個環境沒有 crypto.getRandomValues')
  if (!buf) { buf = new Uint32Array(256); pos = buf.length }
  if (pos >= buf.length) { c.getRandomValues(buf); pos = 0 }
  return buf[pos++]
}

/** @type {Source} */
let source = cryptoSource
const u32 = () => source() >>> 0

/**
 * [0, n) 的整數，拒絕取樣：超過 n 的整數倍的值重抽，每個值的機率完全一樣
 * @param {number} n 1 到 2^32
 * @returns {number}
 */
export function int(n) {
  n = Math.floor(Number(n))
  if (!(n >= 1) || n > TWO32) throw new RangeError('rng.int：n 要是 1 到 2^32 的整數')
  if (n === 1) return 0
  const limit = TWO32 - (TWO32 % n)
  let x
  do { x = u32() } while (x >= limit)
  return x % n
}

/** [0, 1) 的浮點數，53 位元 @returns {number} */
export function float() {
  const a = u32() >>> 5
  const b = u32() >>> 6
  return (a * 67108864 + b) / 9007199254740992
}

/**
 * Fisher-Yates 洗牌，回新陣列
 * @template T
 * @param {ArrayLike<T> | null | undefined} arr
 * @returns {T[]}
 */
export function shuffle(arr) {
  const a = Array.from(arr ?? [])
  for (let i = a.length - 1; i > 0; i--) {
    const j = int(i + 1)
    const t = a[i]; a[i] = a[j]; a[j] = t
  }
  return a
}

/**
 * [0, n) 裡 k 個不重複的索引：部分 Fisher-Yates 加稀疏 Map，O(k)，n 很大也不用建整個陣列
 * @param {number} n
 * @param {number} k
 * @returns {number[]}
 */
export function sampleIndexes(n, k) {
  k = Math.max(0, Math.min(Math.floor(k), n))
  /** @type {Map<number, number>} */
  const swapped = new Map()
  const out = new Array(k)
  for (let i = 0; i < k; i++) {
    const j = i + int(n - i)
    const vj = swapped.has(j) ? /** @type {number} */ (swapped.get(j)) : j
    const vi = swapped.has(i) ? /** @type {number} */ (swapped.get(i)) : i
    swapped.set(j, vi)
    out[i] = vj
  }
  return out
}

/**
 * k 個不重複的元素（arr 比 k 短就全部），順序隨機
 * @template T
 * @param {readonly T[] | null | undefined} arr
 * @param {number} k
 * @returns {T[]}
 */
export function sample(arr, k) {
  const list = arr ?? []
  return sampleIndexes(list.length, k).map((i) => list[i])
}

/**
 * 依權重選一個索引：機率 = 權重 / 總和。權重要是有限、>= 0，至少一個 > 0；權重 0 的永遠不會被選到
 * @param {readonly number[]} weights
 * @returns {number}
 */
export function pickWeighted(weights) {
  if (!weights || !weights.length) throw new RangeError('rng.pickWeighted：權重是空的')
  let total = 0
  for (const v of weights) {
    const w = Number(v)
    if (!Number.isFinite(w) || w < 0) throw new RangeError('rng.pickWeighted：權重要是有限的數字、>= 0')
    total += w
  }
  if (!(total > 0)) throw new RangeError('rng.pickWeighted：至少要有一個權重 > 0')
  const r = float() * total
  let acc = 0
  let lastPositive = -1
  for (let j = 0; j < weights.length; j++) {
    const w = Number(weights[j])
    if (w <= 0) continue
    lastPositive = j
    acc += w
    if (r < acc) return j
  }
  return lastPositive
}

/**
 * mulberry32：固定種子的 uint32 來源，給測試與示範動畫（同一個種子每次結果一樣）
 * @param {number} seed
 * @returns {Source}
 */
export function seeded(seed) {
  let a = (seed >>> 0) || 1
  return () => {
    a = (a + 0x6D2B79F5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return (t ^ (t >>> 14)) >>> 0
  }
}

/**
 * 暫時換成 src 跑 fn，跑完（包括丟錯）換回原本的來源
 * @template R
 * @param {Source} src
 * @param {() => R} fn
 * @returns {R}
 */
export function withSource(src, fn) {
  const prev = source
  source = src
  try { return fn() } finally { source = prev }
}

/** 換掉亂數來源（測試用）；不給就回到 crypto @param {Source | null} [src] */
export function setSource(src) { source = src || cryptoSource }

/** 回到 crypto 來源 */
export function resetSource() { source = cryptoSource }
