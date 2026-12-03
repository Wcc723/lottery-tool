// 分組的演算法（原型 views/teams.js 第 141 到 610 行，加名單與條件的對照 611 到 680 行）。純函式，沒有 DOM，groups.test.mjs。
//
// 這裡不放任何顯示用的字：條件做不到時回結構化的問題 { rule, code, data, fix }，句子由 text.mjs 用訊息檔組。
// 同名的人在畫面上要加（1）（2），那個格式由呼叫端傳（dupLabel），預設是「名字 (1)」。
//
// 用法：
//   const people = parse(listText).people                           // lib/names.mjs，[{ id, name, extra }]
//   const rules = resolveRules(stored, people, dupLabel)             // 存起來的條件（用名字記人）→ 用 id 記人
//   const chk = check(people, { mode: 'count', count: 6, labels }, rules)   // 哪幾條做不到、為什麼
//   const res = split(people, { mode: 'count', count: 6 }, rules)    // { groups, sizes, split, balance } 或 { error }
//   const again = redraw(res.groups, 2, rules)                       // 只重分第 3 組：{ groups, moved, total }
//
// 條件：
//   { kind: 'apart', ids }     這幾位分在不同組
//   { kind: 'together', ids }  這幾位同一組（有交集的條件會合併成一個單位）
//   { kind: 'balance', column } 依一欄平均分（一次只能一條）
// 每一條都要在結果裡成立；做不到的條件一定回報是哪一條（rule 是它的索引），不會默默丟掉。
import { int, pickWeighted, shuffle } from '../../lib/rng.mjs'
import { toInt } from '../../lib/names.mjs'

/** @typedef {import('../../lib/names.mjs').Person} Person */
/** @typedef {'count' | 'size'} SplitMode */
/** @typedef {{ mode?: SplitMode, count?: unknown, size?: unknown }} SplitOptions */
/** @typedef {{ mode: 'count', count: number } | { mode: 'size', size: number }} Fix 一鍵改好的設定 */

/**
 * @typedef {object} Problem 一條條件或整體設定做不到的原因（句子由 text.mjs 組）
 * @property {number} rule 條件的索引；-1 是整體設定（人太少、組數不合）
 * @property {ProblemCode} code
 * @property {Record<string, any>} data 組句子用的數字與名字
 * @property {Fix | null} fix 有一鍵改好的設定時才有
 */
/**
 * @typedef {'empty' | 'too-few-people' | 'bad-count' | 'bad-size' | 'too-many-groups' | 'size-too-big' | 'one-group'
 *   | 'together-too-big' | 'together-pack' | 'apart-too-many' | 'conflict' | 'too-few-names' | 'balance-column'
 *   | 'balance-duplicate' | 'unsatisfiable' | 'unknown-rule'} ProblemCode
 */

/**
 * @typedef {object} GroupSizes
 * @property {SplitMode} mode
 * @property {number} n 人數
 * @property {number[]} sizes 每組人數，大的在前
 * @property {number} count 組數
 * @property {number} base 分組數時每組的基本人數；分每組幾人時是 size
 * @property {number} extra 多出來的人數
 * @property {'exact' | 'uneven' | 'join' | 'extra'} kind exact 剛好；uneven 分組數時有幾組多一人；join 多的人加進前幾組；extra 多的人自成最後一組
 * @property {number} [size] 分每組幾人時的人數
 */

/** @typedef {{ kind: 'apart' | 'together', ids: string[], missing?: string[] } | { kind: 'balance', column: string }} Rule 給 check、split 用的條件 */
/** @typedef {{ name: string, nth: number }} NameRef 存起來的條件用名字記人：nth 是同名的人裡的第幾個（照名單順序，0 起算） */
/** @typedef {{ kind: 'apart' | 'together', names: NameRef[] } | { kind: 'balance', column: string, col?: number | null }} StoredRule */
/** @typedef {{ kind: 'apart' | 'together', ids: string[], missing: string[] } | { kind: 'balance', column: string }} ResolvedRule */

/**
 * @typedef {object} BalanceStats 一欄在各組的人數
 * @property {string} column
 * @property {string[]} values 照名單出現的順序
 * @property {Record<string, number>[]} per 每組各值的人數
 * @property {Record<string, number>} spread 每個值在各組最多減最少
 * @property {number} maxSpread
 * @property {boolean} exact 每個值在每組一樣多
 * @property {boolean} uniform exact，而且每個值的人數也一樣（例如每組甲班 2、乙班 2）
 * @property {boolean} numeric 每個值都是數字（座號、年級）
 * @property {{ value: string, min: number, max: number } | null} worst 差最多的那個值
 */

/** @typedef {{ groups: Person[][], sizes: number[], split: GroupSizes, balance: BalanceStats | null }} SplitResult */

const uniq = (/** @type {any[]} */ arr) => {
  const seen = new Set()
  return arr.filter((x) => { const k = String(x); if (seen.has(k)) return false; seen.add(k); return true })
}
const sum = (/** @type {number[]} */ arr) => arr.reduce((s, x) => s + x, 0)
const range = (/** @type {number} */ n) => Array.from({ length: n }, (_, i) => i)
const isNumeric = (/** @type {unknown} */ v) => /^-?\d+(\.\d+)?$/.test(String(v))

/** 一個人在某一欄的值（去掉前後空白，沒有就是空字串） @param {Person | null | undefined} p @param {string} column */
export function valueOf(p, column) {
  const v = p?.extra ? p.extra[column] : ''
  return v == null ? '' : String(v).trim()
}

/** 名單裡除了名字以外的欄（照出現的順序） @param {readonly Person[]} people @returns {string[]} */
export function columnsOf(people) {
  /** @type {string[]} */
  const cols = []
  for (const p of people ?? []) for (const k of Object.keys(p.extra ?? {})) if (!cols.includes(k)) cols.push(k)
  return cols
}

// ── 每組幾人 ───────────────────────────────────────────────────────────────

/**
 * 分組數：每組人數最多差一人，大的在前。分每組幾人：剩幾個人時加進第 1、2…組（en 設計稿「多的一人加進第 1 組」）；
 * 剩太多（比組數多，或超過半組）就自成人數少一點的最後一組。
 * @param {number} n
 * @param {SplitOptions} [options]
 * @returns {GroupSizes | { mode: SplitMode, error: { code: ProblemCode, data: Record<string, number> } }}
 */
export function groupSizes(n, options = {}) {
  const mode = options.mode === 'size' ? 'size' : 'count'
  /** @type {number[]} */
  const sizes = []
  if (mode === 'count') {
    const g = toInt(options.count)
    if (!(g >= 2)) return { mode, error: { code: 'bad-count', data: { g } } }
    if (g > n) return { mode, error: { code: 'too-many-groups', data: { n, g } } }
    const base = Math.floor(n / g)
    const r = n % g
    for (let i = 0; i < g; i++) sizes.push(base + (i < r ? 1 : 0))
    return { mode, n, sizes, count: g, base, extra: r, kind: r ? 'uneven' : 'exact' }
  }
  const s = toInt(options.size)
  if (!(s >= 2)) return { mode, error: { code: 'bad-size', data: { s } } }
  if (s > n) return { mode, error: { code: 'size-too-big', data: { n, s } } }
  const gg = Math.floor(n / s)
  const rr = n - gg * s
  /** @type {GroupSizes['kind']} */
  let kind
  if (rr === 0) { kind = 'exact'; for (let i = 0; i < gg; i++) sizes.push(s) }
  else if (rr <= gg && rr * 2 <= s) { kind = 'join'; for (let i = 0; i < gg; i++) sizes.push(s + (i < rr ? 1 : 0)) }
  else { kind = 'extra'; for (let i = 0; i < gg; i++) sizes.push(s); sizes.push(rr) }
  if (sizes.length < 2) return { mode, error: { code: 'one-group', data: { n, s } } }
  return { mode, n, sizes, count: sizes.length, size: s, base: s, extra: rr, kind }
}

// ── 條件檢查 ───────────────────────────────────────────────────────────────

const makeUF = (/** @type {number} */ n) => range(n)
/** @param {number[]} p @param {number} x */
function find(p, x) { while (p[x] !== x) { p[x] = p[p[x]]; x = p[x] } return x }
/** @param {number[]} p @param {number} a @param {number} b */
function union(p, a, b) { a = find(p, a); b = find(p, b); if (a !== b) p[b] = a }

/**
 * 這些單位（同一組的人綁在一起）放得進這些組嗎？一個人的單位最後一定補得進去。
 * 回溯加對稱剪枝；步數用完還沒結論時回 true（交給 split 實際試）
 * @param {number[]} unitSizes
 * @param {number[]} caps
 */
export function canPack(unitSizes, caps) {
  const items = unitSizes.filter((k) => k > 1).sort((a, b) => b - a)
  if (sum(unitSizes) > sum(caps)) return false
  const rem = caps.slice()
  let steps = 0
  /** @param {number} i @returns {boolean | null} */
  function place(i) {
    if (i === items.length) return true
    if (++steps > 200000) return null
    /** @type {Record<number, boolean>} */
    const tried = {}
    for (let j = 0; j < rem.length; j++) {
      if (rem[j] < items[i] || tried[rem[j]]) continue
      tried[rem[j]] = true
      rem[j] -= items[i]
      const r = place(i + 1)
      rem[j] += items[i]
      if (r !== false) return r
    }
    return false
  }
  return place(0) !== false
}

/** 最大一組還放得下 k 人的最多組數 @param {number} n @param {number} k */
function largestCountFor(n, k) {
  if (k < 2) return n
  let g = Math.ceil(n / (k - 1)) - 1
  while (g >= 2 && Math.ceil(n / g) < k) g--
  return g
}

/** @param {number} n @param {number} k @param {GroupSizes} gs @returns {Fix | null} */
function fixForTogether(n, k, gs) {
  if (gs.mode === 'size') {
    const t = groupSizes(n, { mode: 'size', size: k })
    if (!('error' in t) && Math.max(...t.sizes) >= k) return { mode: 'size', size: k }
  }
  const g = largestCountFor(n, k)
  return g >= 2 ? { mode: 'count', count: g } : null
}

/** @param {number} n @param {number} m @param {GroupSizes} gs @returns {Fix | null} */
function fixForApart(n, m, gs) {
  if (gs.mode === 'size' && gs.size) {
    for (let s = gs.size - 1; s >= 2; s--) {
      const t = groupSizes(n, { mode: 'size', size: s })
      if (!('error' in t) && t.count >= m) return { mode: 'size', size: s }
    }
  }
  return m <= n ? { mode: 'count', count: m } : null
}

/** @param {number} rule @param {ProblemCode} code @param {Record<string, any>} [data] @returns {Problem} */
function problem(rule, code, data = {}) {
  return { rule, code, data, fix: data.fix ?? null }
}

/**
 * @typedef {object} CheckResult
 * @property {Problem | null} error 整體的問題（人太少、組數不合）；條件裡不靠組數的部分照樣檢查
 * @property {Problem[]} problems 每條做不到的條件，照條件順序
 * @property {number[]} ok 成立的條件索引
 * @property {GroupSizes | null} sizes
 */

/**
 * 每條條件照順序、跟排在前面已經成立的條件一起檢查，所以衝突算在後面那一條
 * @param {readonly Person[]} people
 * @param {SplitOptions & { labels?: Record<string, string> }} options labels：id → 畫面上的名字（同名加（1）），問題裡的名字用它
 * @param {readonly (Rule | null | undefined)[]} rules
 * @returns {CheckResult}
 */
export function check(people, options = {}, rules = []) {
  people = people ?? []
  const n = people.length
  /** @type {CheckResult} */
  const out = { error: null, problems: [], ok: [], sizes: null }
  /** @type {GroupSizes | null} */
  let gs = null
  if (n < 2) out.error = problem(-1, n ? 'too-few-people' : 'empty', { n })
  else {
    const r = groupSizes(n, options)
    if ('error' in r) out.error = problem(-1, r.error.code, r.error.data)
    else gs = r
  }
  out.sizes = gs
  const sizes = gs ? gs.sizes : null
  const g = sizes ? sizes.length : 0
  const maxSize = sizes ? Math.max(...sizes) : Infinity
  const even = sizes ? Math.min(...sizes) === maxSize : true
  /** @type {Record<string, number>} */
  const index = {}
  people.forEach((p, i) => { index[p.id] = i })
  const label = (/** @type {number} */ i) => options.labels?.[people[i].id] || people[i].name
  let uf = makeUF(n)
  /** @type {number[][]} */
  const apartSets = []
  let hasBalance = false
  const cols = columnsOf(people)

  ;(rules ?? []).forEach((rule, ri) => {
    const kind = rule?.kind
    if (rule && rule.kind === 'balance') {
      if (hasBalance) { out.problems.push(problem(ri, 'balance-duplicate')); return }
      if (!rule.column || !cols.includes(rule.column)) {
        out.problems.push(problem(ri, 'balance-column', { column: rule.column || '', hasColumns: cols.length > 0 }))
        return
      }
      hasBalance = true
      out.ok.push(ri)
      return
    }
    if (!rule || (kind !== 'apart' && kind !== 'together')) { out.problems.push(problem(ri, 'unknown-rule')); return }
    const idx = uniq((rule.ids ?? []).map((id) => index[id]).filter((x) => x != null))
    if (idx.length < 2) { out.problems.push(problem(ri, 'too-few-names', { missing: rule.missing ?? [] })); return }
    /** @type {{ a: string, b: string } | null} */
    let conflict = null
    if (kind === 'apart') {
      if (gs && idx.length > g) {
        out.problems.push(problem(ri, 'apart-too-many', { m: idx.length, g, fix: fixForApart(n, idx.length, gs) }))
        return
      }
      for (let a = 0; a < idx.length && !conflict; a++) {
        for (let b = a + 1; b < idx.length && !conflict; b++) {
          if (find(uf, idx[a]) === find(uf, idx[b])) conflict = { a: label(idx[a]), b: label(idx[b]) }
        }
      }
      if (conflict) { out.problems.push(problem(ri, 'conflict', conflict)); return }
      apartSets.push(idx)
      out.ok.push(ri)
      return
    }
    // together
    const trial = uf.slice()
    for (const i of idx) union(trial, idx[0], i)
    const root0 = find(trial, idx[0])
    let k = 0
    for (let i = 0; i < n; i++) if (find(trial, i) === root0) k++
    if (gs && k > maxSize) {
      out.problems.push(problem(ri, 'together-too-big', { k, g, s: gs.size ?? 0, max: maxSize, even, mode: gs.mode, fix: fixForTogether(n, k, gs) }))
      return
    }
    for (const set of apartSets) {
      for (let a = 0; a < set.length && !conflict; a++) {
        for (let b = a + 1; b < set.length && !conflict; b++) {
          if (find(trial, set[a]) === find(trial, set[b])) conflict = { a: label(set[a]), b: label(set[b]) }
        }
      }
      if (conflict) break
    }
    if (conflict) { out.problems.push(problem(ri, 'conflict', conflict)); return }
    /** @type {Record<number, number>} */
    const unitCount = {}
    for (let i = 0; i < n; i++) { const r = find(trial, i); unitCount[r] = (unitCount[r] || 0) + 1 }
    if (sizes && !canPack(Object.values(unitCount), sizes)) { out.problems.push(problem(ri, 'together-pack', { g })); return }
    uf = trial
    out.ok.push(ri)
  })
  return out
}

// ── 分組 ───────────────────────────────────────────────────────────────────

/**
 * @typedef {object} Unit 綁在一起的人（同一組的條件合併後），沒有條件的人自己一個單位
 * @property {number[]} members people 的索引
 * @property {number} size
 * @property {Record<string, number>} vals 平均分那一欄各值的人數
 */
/**
 * @typedef {object} Model
 * @property {readonly Person[]} people
 * @property {number} n
 * @property {number[]} sizes
 * @property {Unit[]} units
 * @property {number[]} unitOf 每個人在哪個單位
 * @property {number[][]} conflicts 每個單位不能同組的單位（不同組的條件）
 * @property {{ column: string, values: string[], totals: Record<string, number>, target: Record<string, number>[] } | null} balance 每組每個值的目標人數（照組的大小按比例）
 */

/** @param {readonly Person[]} people @param {number[]} sizes @param {readonly Rule[]} rules @returns {Model} */
function buildModel(people, sizes, rules) {
  const n = people.length
  /** @type {Record<string, number>} */
  const index = {}
  people.forEach((p, i) => { index[p.id] = i })
  /** @param {Rule} rule */
  const idsOf = (rule) => ('ids' in rule ? uniq((rule.ids ?? []).map((id) => index[id]).filter((x) => x != null)) : [])
  const uf = makeUF(n)
  for (const r of rules ?? []) {
    if (r.kind !== 'together') continue
    const idx = idsOf(r)
    for (const i of idx) union(uf, idx[0], i)
  }
  /** @type {Unit[]} */
  const units = []
  const unitOf = new Array(n)
  /** @type {Record<number, number>} */
  const rootUnit = {}
  for (let i = 0; i < n; i++) {
    const rt = find(uf, i)
    if (rootUnit[rt] == null) { rootUnit[rt] = units.length; units.push({ members: [], size: 0, vals: {} }) }
    const u = rootUnit[rt]
    units[u].members.push(i)
    units[u].size++
    unitOf[i] = u
  }
  /** @type {Record<number, boolean>[]} */
  const conflictSets = units.map(() => ({}))
  for (const r of rules ?? []) {
    if (r.kind !== 'apart') continue
    const us = uniq(idsOf(r).map((pi) => unitOf[pi]))
    for (let a = 0; a < us.length; a++) for (let b = 0; b < us.length; b++) if (a !== b) conflictSets[us[a]][us[b]] = true
  }
  const conflicts = conflictSets.map((set) => Object.keys(set).map(Number))
  /** @type {Model['balance']} */
  let balance = null
  for (const r of rules ?? []) if (r.kind === 'balance' && !balance && r.column) balance = { column: r.column, values: [], totals: {}, target: [] }
  if (balance) {
    const bal = balance
    for (const [pi, p] of people.entries()) {
      const v = valueOf(p, bal.column)
      if (bal.totals[v] == null) { bal.totals[v] = 0; bal.values.push(v) }
      bal.totals[v]++
      const uv = units[unitOf[pi]].vals
      uv[v] = (uv[v] || 0) + 1
    }
    bal.target = sizes.map((sz) => Object.fromEntries(bal.values.map((v) => [v, (bal.totals[v] * sz) / n])))
  }
  return { people, n, sizes, units, unitOf, conflicts, balance }
}

/** @param {number} c @param {number} x @param {number} t */
const sqDelta = (c, x, t) => (c + x - t) * (c + x - t) - (c - t) * (c - t)

/**
 * 一次隨機的排法：大的單位先放，候選組裡挑最接近平均分目標的，再照剩下的位子加權抽。卡住回 null
 * @param {Model} model
 * @param {number} t 第幾次（偶數次另外照衝突數排序）
 * @returns {number[] | null} 單位 → 組
 */
function attempt(model, t) {
  const { units, sizes, conflicts, balance } = model
  const U = units.length
  const g = sizes.length
  const useDegree = t % 2 === 0
  const order = shuffle(range(U)).sort((a, b) => (units[b].size - units[a].size) || (useDegree ? conflicts[b].length - conflicts[a].length : 0))
  const cap = sizes.slice()
  const ug = new Array(U).fill(-1)
  /** @type {Record<string, number>[] | null} */
  const counts = balance ? sizes.map(() => ({})) : null
  for (const k of order) {
    const u = units[k]
    /** @type {number[]} */
    let cands = []
    for (let j = 0; j < g; j++) {
      if (cap[j] < u.size) continue
      if (conflicts[k].some((c) => ug[c] === j)) continue
      cands.push(j)
    }
    if (!cands.length) return null
    if (balance && counts) {
      let best = Infinity
      /** @type {number[]} */
      let bestList = []
      for (const gj of cands) {
        let d = 0
        for (const v in u.vals) d += sqDelta(counts[gj][v] || 0, u.vals[v], balance.target[gj][v])
        if (d < best - 1e-9) { best = d; bestList = [gj] } else if (d <= best + 1e-9) bestList.push(gj)
      }
      cands = bestList
    }
    const pick = cands.length === 1 ? cands[0] : cands[pickWeighted(cands.map((gj) => cap[gj]))]
    ug[k] = pick
    cap[pick] -= u.size
    if (counts) for (const v in u.vals) counts[pick][v] = (counts[pick][v] || 0) + u.vals[v]
  }
  if (balance && counts) improve(model, ug, counts)
  return ug
}

/** 兩個單位對調後，不同組的條件還成立嗎 @param {Model} model @param {number[]} ug @param {number} a @param {number} b */
function swapOk(model, ug, a, b) {
  const ga = ug[a]
  const gb = ug[b]
  for (const c of model.conflicts[a]) if (c !== b && ug[c] === gb) return false
  for (const c of model.conflicts[b]) if (c !== a && ug[c] === ga) return false
  return true
}

/** @param {Model} model @param {Record<string, number>[]} counts @param {number[]} ug @param {number} a @param {number} b */
function swapDelta(model, counts, ug, a, b) {
  const ua = model.units[a].vals
  const ub = model.units[b].vals
  const ga = ug[a]
  const gb = ug[b]
  const tg = /** @type {NonNullable<Model['balance']>} */ (model.balance).target
  let d = 0
  for (const v of new Set([...Object.keys(ua), ...Object.keys(ub)])) {
    const diff = (ub[v] || 0) - (ua[v] || 0)
    if (!diff) continue
    d += sqDelta(counts[ga][v] || 0, diff, tg[ga][v]) + sqDelta(counts[gb][v] || 0, -diff, tg[gb][v])
  }
  return d
}

/** @param {Model} model @param {Record<string, number>[]} counts @param {number[]} ug @param {number} a @param {number} b */
function applySwap(model, counts, ug, a, b) {
  const ga = ug[a]
  const gb = ug[b]
  const ua = model.units[a].vals
  const ub = model.units[b].vals
  for (const v in ua) { counts[ga][v] -= ua[v]; counts[gb][v] = (counts[gb][v] || 0) + ua[v] }
  for (const v in ub) { counts[gb][v] -= ub[v]; counts[ga][v] = (counts[ga][v] || 0) + ub[v] }
  ug[a] = gb
  ug[b] = ga
}

/**
 * 平均分的微調：一樣大的單位在組之間對調，只要離每組目標更近、又不違反不同組的條件。先隨機抽，再整輪掃（小班）
 * @param {Model} model @param {number[]} ug @param {Record<string, number>[]} counts
 */
function improve(model, ug, counts) {
  const { units } = model
  const U = units.length
  if (U < 2) return
  /** @type {Record<number, number[]>} */
  const bySize = {}
  units.forEach((u, k) => { (bySize[u.size] = bySize[u.size] || []).push(k) })
  const maxIter = 3000 + 80 * U
  const patience = 30 * U + 200
  let idle = 0
  for (let it = 0; it < maxIter && idle < patience; it++) {
    const a = int(U)
    const list = bySize[units[a].size]
    const b = list[int(list.length)]
    if (ug[a] === ug[b]) { idle++; continue }
    if (swapDelta(model, counts, ug, a, b) < -1e-9 && swapOk(model, ug, a, b)) { applySwap(model, counts, ug, a, b); idle = 0 } else idle++
  }
  if (U > 600) return
  for (let pass = 0; pass < 40; pass++) {
    let changed = false
    const order = shuffle(range(U))
    for (const p of order) {
      for (const q of bySize[units[p].size]) {
        if (q === p || ug[q] === ug[p]) continue
        if (swapDelta(model, counts, ug, p, q) < -1e-9 && swapOk(model, ug, p, q)) { applySwap(model, counts, ug, p, q); changed = true }
      }
    }
    if (!changed) break
  }
}

/**
 * 一欄在各組的人數。order 決定值的順序（照名單第一次出現）
 * @param {readonly (readonly Person[])[]} groups
 * @param {string | null | undefined} column
 * @param {readonly Person[]} [order]
 * @returns {BalanceStats | null}
 */
export function balanceStats(groups, column, order) {
  if (!column) return null
  /** @type {string[]} */
  const values = []
  for (const p of order ?? groups.flat()) { const v = valueOf(p, column); if (!values.includes(v)) values.push(v) }
  const per = groups.map((gr) => {
    /** @type {Record<string, number>} */
    const c = Object.fromEntries(values.map((v) => [v, 0]))
    for (const p of gr) { const v = valueOf(p, column); c[v] = (c[v] || 0) + 1 }
    return c
  })
  /** @type {Record<string, number>} */
  const spread = {}
  let maxSpread = 0
  /** @type {BalanceStats['worst']} */
  let worst = null
  for (const v of values) {
    const arr = per.map((c) => c[v] || 0)
    const mn = Math.min(...arr)
    const mx = Math.max(...arr)
    spread[v] = mx - mn
    if (mx - mn > maxSpread) { maxSpread = mx - mn; worst = { value: v, min: mn, max: mx } }
  }
  const exact = maxSpread === 0
  const uniform = exact && values.length > 0 && per.length > 0 && values.every((v) => per[0][v] === per[0][values[0]])
  const numeric = values.length > 0 && values.every(isNumeric)
  return { column, values, per, spread, maxSpread, exact, uniform, numeric, worst }
}

/** @param {Model} model @param {number[]} ug @param {GroupSizes} gs @returns {SplitResult} */
function finish(model, ug, gs) {
  /** @type {Person[][]} */
  const groups = model.sizes.map(() => [])
  model.units.forEach((u, k) => { for (const pi of u.members) groups[ug[k]].push(model.people[pi]) })
  const shuffled = groups.map((gr) => shuffle(gr))
  const column = model.balance ? model.balance.column : null
  return { groups: shuffled, sizes: model.sizes.slice(), split: gs, balance: balanceStats(shuffled, column, model.people) }
}

/** @param {readonly Person[]} people @param {number[]} sizes @param {readonly Rule[]} rules @param {number} tries */
function trySplit(people, sizes, rules, tries) {
  const model = buildModel(people, sizes, rules)
  for (let t = 0; t < tries; t++) {
    const ug = attempt(model, t)
    if (ug) return { model, ug }
  }
  return null
}

/**
 * 分組。每條條件都要在結果裡成立；做不到的條件回報是哪一條，不會默默丟掉
 * @param {readonly Person[]} people
 * @param {SplitOptions & { tries?: number, labels?: Record<string, string> }} options tries：隨機排法最多試幾次（預設 300）
 * @param {readonly Rule[]} rules
 * @returns {SplitResult | { error: Problem }}
 */
export function split(people, options = {}, rules = []) {
  people = people ?? []
  rules = rules ?? []
  const chk = check(people, options, rules)
  if (chk.error) return { error: chk.error }
  if (chk.problems.length) return { error: chk.problems[0] }
  const gs = /** @type {GroupSizes} */ (chk.sizes)
  const tries = options.tries || 300
  const res = trySplit(people, gs.sizes, rules, tries)
  if (res) return finish(res.model, res.ug, gs)
  // 排不出來：不同組的條件（加上綁在一起的單位）互相卡住。一條一條加回去，第一條讓它失敗的就是兇手
  /** @type {Rule[]} */
  let base = rules.filter((r) => r.kind !== 'apart')
  let culprit = -1
  for (let i = 0; i < rules.length; i++) {
    if (rules[i].kind !== 'apart') continue
    const next = [...base, rules[i]]
    if (trySplit(people, gs.sizes, next, 80)) base = next
    else { culprit = i; break }
  }
  if (culprit < 0) for (let i = rules.length - 1; i >= 0; i--) if (rules[i].kind === 'apart') { culprit = i; break }
  return { error: problem(culprit, 'unsatisfiable') }
}

/**
 * 只重分一組：那一組的每個單位，跟別組一樣大、條件允許的單位隨機對調（平均分時只跟同樣組成的對調），別組其他人不動
 * @param {readonly (readonly Person[])[]} groups
 * @param {number} gi
 * @param {readonly Rule[]} [rules] 結果當時套用的條件
 * @returns {{ groups: Person[][], moved: number, total: number }}
 */
export function redraw(groups, gi, rules = []) {
  const people = groups.flat()
  const sizes = groups.map((gr) => gr.length)
  const model = buildModel(people, sizes, rules ?? [])
  const ug = model.units.map((u) => {
    const p = people[u.members[0]]
    return groups.findIndex((gr) => gr.includes(p))
  })
  const sig = (/** @type {number} */ k) => {
    const v = model.units[k].vals
    return Object.keys(v).sort().map((key) => `${key}:${v[key]}`).join('|')
  }
  const mine = shuffle(range(model.units.length).filter((k) => ug[k] === gi))
  /** @type {Record<number, boolean>} */
  const moved = {}
  /** @type {Map<string, Person>} */
  const replace = new Map()
  let count = 0
  const total = groups[gi] ? groups[gi].length : 0
  for (const a of mine) {
    const ua = model.units[a]
    /** @type {number[]} */
    const cands = []
    for (let b = 0; b < model.units.length; b++) {
      if (ug[b] === gi || ug[b] < 0 || moved[b] || model.units[b].size !== ua.size) continue
      if (model.balance && sig(a) !== sig(b)) continue
      if (!swapOk(model, ug, a, b)) continue
      cands.push(b)
    }
    if (!cands.length) continue
    const pick = cands[int(cands.length)]
    const ub = model.units[pick]
    for (let i = 0; i < ua.size; i++) {
      const pa = people[ua.members[i]]
      const pb = people[ub.members[i]]
      replace.set(pa.id, pb)
      replace.set(pb.id, pa)
    }
    const ga = ug[a]
    ug[a] = ug[pick]
    ug[pick] = ga
    moved[a] = true
    moved[pick] = true
    count += ua.size
  }
  return { groups: groups.map((gr) => gr.map((p) => replace.get(p.id) ?? p)), moved: count, total }
}

// ── 名單與條件的對照 ───────────────────────────────────────────────────────

/** @typedef {(name: string, n: number) => string} DupLabel 同名的第 n 個（1 起算）在畫面上的寫法，例如「用戶 A（2）」 */
/** @type {DupLabel} */
export const defaultDupLabel = (name, n) => `${name} (${n})`

/**
 * 畫面上的名字：同名的人照名單順序加（1）（2）
 * @param {readonly Person[]} people
 * @param {DupLabel} [dupLabel]
 * @returns {Record<string, string>} id → 名字
 */
export function labelsFor(people, dupLabel = defaultDupLabel) {
  /** @type {Record<string, number>} */
  const count = {}
  /** @type {Record<string, number>} */
  const seen = {}
  /** @type {Record<string, string>} */
  const out = {}
  for (const p of people) count[p.name] = (count[p.name] || 0) + 1
  for (const p of people) {
    if (count[p.name] > 1) {
      seen[p.name] = (seen[p.name] || 0) + 1
      out[p.id] = dupLabel(p.name, seen[p.name])
    } else out[p.id] = p.name
  }
  return out
}

/** 名單裡重複的名字（照第二次出現的順序） @param {readonly Person[]} people @returns {string[]} */
export function duplicateNames(people) {
  /** @type {Record<string, number>} */
  const count = {}
  /** @type {string[]} */
  const list = []
  for (const p of people) { count[p.name] = (count[p.name] || 0) + 1; if (count[p.name] === 2) list.push(p.name) }
  return list
}

/** 存起來的條件怎麼記這個人：名字加同名裡的第幾個 @param {Person} person @param {readonly Person[]} people @returns {NameRef} */
export function refFor(person, people) {
  let nth = 0
  for (const p of people) {
    if (p === person || p.id === person.id) break
    if (p.name === person.name) nth++
  }
  return { name: person.name, nth }
}

/**
 * 平均分那一欄：名單裡有同名的欄就用；沒有表頭時欄名是「第 2 欄」這類預設字，換語系或改了字就照位置（col）找回來
 * @param {string} column
 * @param {number | null | undefined} col 存條件時那一欄的位置（只有預設欄名才記）
 * @param {readonly string[]} columns 名單的全部欄名（含名字那一欄），parse 的 columns
 * @param {boolean} hasHeader
 */
export function matchColumn(column, col, columns, hasHeader) {
  if (!column && col == null) return ''
  if (column && columns.includes(column)) return column
  if (!hasHeader && Number.isInteger(col) && /** @type {number} */ (col) >= 0 && /** @type {number} */ (col) < columns.length) return columns[/** @type {number} */ (col)]
  return column || ''
}

/**
 * 存起來的條件 → 給 check、split 用的條件。同名的第二個人離開名單時，條件回報他不見了，不會改綁到第一個人
 * @param {readonly (StoredRule | null | undefined)[]} rules
 * @param {readonly Person[]} people
 * @param {{ dupLabel?: DupLabel, columns?: readonly string[], hasHeader?: boolean }} [opts] columns、hasHeader 是 parse 的結果（找回預設欄名用）
 * @returns {ResolvedRule[]}
 */
export function resolveRules(rules, people, opts = {}) {
  const dupLabel = opts.dupLabel ?? defaultDupLabel
  const columns = opts.columns ?? columnsOf(people)
  return (rules ?? []).filter((r) => !!r).map((r) => {
    const rule = /** @type {StoredRule} */ (r)
    if (rule.kind === 'balance') return { kind: 'balance', column: matchColumn(rule.column, rule.col, columns, opts.hasHeader ?? true) }
    /** @type {string[]} */
    const ids = []
    /** @type {string[]} */
    const missing = []
    for (const ref of rule.names ?? []) {
      const same = people.filter((p) => p.name === ref.name)
      const nth = ref.nth || 0
      if (!same.length) { missing.push(ref.name); continue }
      if (nth >= same.length) { missing.push(dupLabel(ref.name, nth + 1)); continue }
      const p = same[nth]
      if (!ids.includes(p.id)) ids.push(p.id)
    }
    return { kind: rule.kind, ids, missing }
  })
}
