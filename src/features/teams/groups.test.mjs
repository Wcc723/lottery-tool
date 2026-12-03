// node --test src/features/teams/groups.test.mjs：分組演算法（原型 test/teams.test.mjs 的邏輯測試，名字換成假資料）。
// 句子的測試在 text.test.mjs，範例與保存在 state.test.mjs；畫面的操作在 scripts/e2e/teams.e2e.mjs
import { test, describe } from 'node:test'
import assert from 'node:assert/strict'
import { parse } from '../../lib/names.mjs'
import { seeded, withSource } from '../../lib/rng.mjs'
import {
  balanceStats, canPack, check, columnsOf, duplicateNames, groupSizes, labelsFor, matchColumn, redraw, refFor, resolveRules, split,
} from './groups.mjs'
import { SAMPLE_PLANS, sampleList } from './state.mjs'
import { sampleTextFor } from './messages.fixture.mjs'

/** @typedef {import('../../lib/names.mjs').Person} Person */

/** P1…Pn，可以多一欄 @param {number} n @param {string} [column] @param {(i: number) => unknown} [valueFn] @returns {Person[]} */
function makePeople(n, column, valueFn) {
  return Array.from({ length: n }, (_, k) => {
    const i = k + 1
    /** @type {Record<string, string>} */
    const extra = {}
    if (column && valueFn) extra[column] = String(valueFn(i))
    return { id: `p${i}`, name: `P${i}`, extra }
  })
}
const ids = (/** @type {Person[][]} */ groups) => groups.map((g) => g.map((p) => p.id))
const groupIndexOf = (/** @type {Person[][]} */ groups, /** @type {string} */ id) => groups.findIndex((g) => g.some((p) => p.id === id))
/** @param {any} res @param {Person[]} people @param {number[]} [sizes] */
function assertPartition(res, people, sizes) {
  assert.ok(!('error' in res), `沒有錯誤：${JSON.stringify(res.error)}`)
  assert.deepEqual(res.groups.flat().map((/** @type {Person} */ p) => p.id).sort(), people.map((p) => p.id).sort(), '每個人剛好一次')
  if (sizes) assert.deepEqual(res.groups.map((/** @type {Person[]} */ g) => g.length), sizes)
}
/** @param {Person[][]} groups @param {string} column */
const countsBy = (groups, column) => groups.map((g) => {
  /** @type {Record<string, number>} */
  const c = {}
  for (const p of g) c[p.extra[column]] = (c[p.extra[column]] || 0) + 1
  return c
})

/** 範例名單（用戶 A…、甲班乙班；Student A…、Room A、Room B） @param {'zh-tw' | 'en'} code */
function sample(code) {
  const s = sampleTextFor(code)
  const people = parse(sampleList(s.sample, SAMPLE_PLANS[code].count), s.parse).people
  return { people, column: s.sample.column }
}
/** 第 i 個人（0 起算）的 id @param {Person[]} people @param {number[]} idx */
const idsAt = (people, idx) => idx.map((i) => people[i].id)
/**
 * 測試用的條件（範例名單第幾個人，0 起算；照設計稿 TeamsZh、TeamsEn 的位置）。原本是範例的條件，
 * 站長 2026-12-03 拿掉範例條件後只留在測試：zh 不同組 3 人、同一組 5 人；en 同一組 6 人
 */
const RULE_PLANS = {
  'zh-tw': { apart: [2, 6, 15], together: [5, 12, 14, 13, 11] },
  en: { together: [12, 18, 4, 16, 8, 20] },
}

describe('每組幾人', () => {
  test('分組數：人數盡量平均，大的組在前', () => {
    const sizes = (/** @type {number} */ n, /** @type {unknown} */ count) => {
      const r = groupSizes(n, { mode: 'count', count })
      return 'error' in r ? r.error.code : r.sizes
    }
    assert.deepEqual(sizes(24, 6), [4, 4, 4, 4, 4, 4])
    assert.deepEqual(sizes(25, 6), [5, 4, 4, 4, 4, 4])
    assert.deepEqual(sizes(25, 4), [7, 6, 6, 6])
    assert.equal(sizes(24, 1), 'bad-count')
    assert.equal(sizes(24, 30), 'too-many-groups')
    assert.equal(/** @type {number[]} */ (sizes(24, '６')).length, 6, '全形數字')
  })

  test('分每組幾人：剩幾個人加進第 1、2 組，剩太多就自成一組', () => {
    const s = (/** @type {number} */ n, /** @type {number} */ size) => groupSizes(n, { mode: 'size', size })
    const ok = (/** @type {ReturnType<typeof s>} */ r) => { if ('error' in r) throw new Error(r.error.code); return r }
    assert.deepEqual(ok(s(24, 4)).sizes, [4, 4, 4, 4, 4, 4])
    assert.deepEqual(ok(s(25, 4)).sizes, [5, 4, 4, 4, 4, 4])
    assert.equal(ok(s(25, 4)).kind, 'join')
    assert.deepEqual(ok(s(26, 4)).sizes, [5, 5, 4, 4, 4, 4])
    assert.deepEqual(ok(s(27, 4)).sizes, [4, 4, 4, 4, 4, 4, 3])
    assert.equal(ok(s(27, 4)).kind, 'extra')
    assert.deepEqual(ok(s(8, 3)).sizes, [3, 3, 2])
    const err = (/** @type {ReturnType<typeof s>} */ r) => ('error' in r ? r.error.code : null)
    assert.equal(err(s(24, 25)), 'size-too-big')
    assert.equal(err(s(24, 24)), 'one-group')
    assert.equal(err(s(24, 1)), 'bad-size')
  })
})

describe('分組：每條條件都成立', () => {
  test('沒有條件：分得剛好、每次不一樣，同一個種子結果一樣', () => {
    const people = makePeople(25)
    const run = (/** @type {number} */ seed) => withSource(seeded(seed), () => split(people, { mode: 'count', count: 6 }, []))
    const a = run(1)
    const b = run(2)
    assertPartition(a, people, [5, 4, 4, 4, 4, 4])
    assertPartition(b, people, [5, 4, 4, 4, 4, 4])
    if ('error' in a || 'error' in b) return
    assert.notDeepEqual(ids(a.groups), ids(b.groups))
    const c = run(1)
    assert.ok(!('error' in c))
    if (!('error' in c)) assert.deepEqual(ids(c.groups), ids(a.groups), '同一個種子，同一個結果')
  })

  test('不同組：隨機跑很多次都成立', () => {
    const people = makePeople(24)
    const rules = /** @type {const} */ ([{ kind: 'apart', ids: ['p1', 'p2', 'p3'] }, { kind: 'apart', ids: ['p3', 'p4', 'p5', 'p6', 'p7', 'p8'] }])
    for (let run = 0; run < 150; run++) {
      const res = split(people, { mode: 'count', count: 6 }, [...rules])
      assertPartition(res, people, [4, 4, 4, 4, 4, 4])
      if ('error' in res) return
      for (const r of rules) {
        const gs = r.ids.map((id) => groupIndexOf(res.groups, id))
        assert.equal(new Set(gs).size, gs.length, '不同組的人分在不同組')
      }
    }
  })

  test('同一組：隨機跑很多次都成立（有交集的條件合併）', () => {
    const people = makePeople(24)
    const rules = [{ kind: 'together', ids: ['p1', 'p2'] }, { kind: 'together', ids: ['p2', 'p3'] }, { kind: 'together', ids: ['p10', 'p11', 'p12', 'p13'] }]
    for (let run = 0; run < 150; run++) {
      const res = split(people, { mode: 'size', size: 4 }, /** @type {any} */ (rules))
      assertPartition(res, people, [4, 4, 4, 4, 4, 4])
      if ('error' in res) return
      assert.equal(new Set(['p1', 'p2', 'p3'].map((id) => groupIndexOf(res.groups, id))).size, 1)
      assert.equal(new Set(['p10', 'p11', 'p12', 'p13'].map((id) => groupIndexOf(res.groups, id))).size, 1)
    }
  })

  test('依欄位平均分：甲班乙班各 12 人分 6 組，每組剛好各 2 人', () => {
    const people = makePeople(24, '班級', (i) => (i % 2 ? '甲班' : '乙班'))
    for (let run = 0; run < 120; run++) {
      const res = split(people, { mode: 'count', count: 6 }, [{ kind: 'balance', column: '班級' }])
      assertPartition(res, people)
      if ('error' in res) return
      for (const c of countsBy(res.groups, '班級')) assert.deepEqual(c, { 甲班: 2, 乙班: 2 })
      assert.equal(res.balance?.uniform, true)
      assert.equal(res.balance?.maxSpread, 0)
    }
  })

  test('值與組的大小不平均時：每個值在各組最多差 1', () => {
    const people = makePeople(25, 'Grade', (i) => 6 + (i % 3))
    const extra = makePeople(31, 'Level', (i) => ['A', 'A', 'B', 'C', 'C', 'C', 'D'][i % 7])
    for (let run = 0; run < 80; run++) {
      const a = split(people, { mode: 'count', count: 6 }, [{ kind: 'balance', column: 'Grade' }])
      assertPartition(a, people, [5, 4, 4, 4, 4, 4])
      if (!('error' in a)) assert.ok((a.balance?.maxSpread ?? 9) <= 1, `差 ${a.balance?.maxSpread}`)
      const b = split(extra, { mode: 'size', size: 4 }, [{ kind: 'balance', column: 'Level' }])
      assertPartition(b, extra)
      if (!('error' in b)) assert.ok((b.balance?.maxSpread ?? 9) <= 1, `差 ${b.balance?.maxSpread}`)
    }
  })

  test('三種條件一起（範例名單、做得到的版本）跑很多次都成立', () => {
    const { people, column } = sample('zh-tw')
    const plan = RULE_PLANS['zh-tw']
    /** @type {any[]} */
    const rules = [
      { kind: 'apart', ids: idsAt(people, plan.apart) },
      { kind: 'balance', column },
      { kind: 'together', ids: idsAt(people, [5, 12, 13]) },
      { kind: 'together', ids: idsAt(people, [0, 1]) },
    ]
    for (let run = 0; run < 100; run++) {
      const res = split(people, { mode: 'count', count: 6 }, rules)
      assertPartition(res, people, [4, 4, 4, 4, 4, 4])
      if ('error' in res) return
      assert.equal(new Set(rules[0].ids.map((/** @type {string} */ id) => groupIndexOf(res.groups, id))).size, 3)
      assert.equal(new Set(rules[2].ids.map((/** @type {string} */ id) => groupIndexOf(res.groups, id))).size, 1)
      assert.equal(new Set(rules[3].ids.map((/** @type {string} */ id) => groupIndexOf(res.groups, id))).size, 1)
      assert.ok((res.balance?.maxSpread ?? 9) <= 1)
    }
  })

  test('大班（400 人分 40 組）也很快', () => {
    const people = makePeople(400, 'Team', (i) => `T${i % 5}`)
    /** @type {any[]} */
    const rules = [{ kind: 'balance', column: 'Team' }, { kind: 'apart', ids: ['p1', 'p2', 'p3', 'p4'] }, { kind: 'together', ids: ['p5', 'p6', 'p7'] }]
    const t0 = Date.now()
    const res = split(people, { mode: 'count', count: 40 }, rules)
    assertPartition(res, people)
    if (!('error' in res)) assert.ok((res.balance?.maxSpread ?? 9) <= 1)
    assert.ok(Date.now() - t0 < 5000, `花了 ${Date.now() - t0} ms`)
  })
})

describe('做不到的條件一定說是哪一條，不會默默丟掉', () => {
  test('同一組的人比一組還多：回報那一條、給一鍵改好的組數，改了就做得到', () => {
    const { people, column } = sample('zh-tw')
    const plan = RULE_PLANS['zh-tw']
    /** @type {any[]} */
    const rules = [{ kind: 'apart', ids: idsAt(people, plan.apart) }, { kind: 'balance', column }, { kind: 'together', ids: idsAt(people, plan.together) }]
    const res = split(people, { mode: 'count', count: 6 }, rules)
    assert.ok('error' in res)
    if (!('error' in res)) return
    assert.equal(res.error.rule, 2)
    assert.equal(res.error.code, 'together-too-big')
    assert.deepEqual(res.error.data, { k: 5, g: 6, s: 0, max: 4, even: true, mode: 'count', fix: { mode: 'count', count: 5 } })
    assert.deepEqual(res.error.fix, { mode: 'count', count: 5 })
    const ok = split(people, { mode: 'count', count: 5 }, rules)
    assertPartition(ok, people, [5, 5, 5, 5, 4])
    if (!('error' in ok)) assert.equal(new Set(rules[2].ids.map((/** @type {string} */ id) => groupIndexOf(ok.groups, id))).size, 1)
  })

  test('en 範例：6 人同一組、25 人分 6 組；分每組幾人時改建議每組人數', () => {
    const { people } = sample('en')
    const rules = [{ kind: 'together', ids: idsAt(people, RULE_PLANS.en.together) }]
    const chk = check(people, { mode: 'count', count: 6 }, /** @type {any} */ (rules))
    assert.equal(chk.problems.length, 1)
    assert.deepEqual(chk.problems[0].data, { k: 6, g: 6, s: 0, max: 5, even: false, mode: 'count', fix: { mode: 'count', count: 4 } })
    const s = check(people, { mode: 'size', size: 4 }, /** @type {any} */ (rules)).problems[0]
    assert.deepEqual(s.fix, { mode: 'size', size: 6 })
  })

  test('不同組的人比組數多', () => {
    const people = makePeople(12)
    const res = split(people, { mode: 'count', count: 3 }, [{ kind: 'apart', ids: ['p1', 'p2', 'p3', 'p4'] }])
    assert.ok('error' in res)
    if (!('error' in res)) return
    assert.equal(res.error.code, 'apart-too-many')
    assert.equal(res.error.rule, 0)
    assert.equal(res.error.data.m, 4)
    assert.equal(res.error.data.g, 3)
    assert.deepEqual(res.error.fix, { mode: 'count', count: 4 })
    const bySize = check(people, { mode: 'size', size: 4 }, [{ kind: 'apart', ids: ['p1', 'p2', 'p3', 'p4'] }]).problems[0]
    assert.deepEqual(bySize.fix, { mode: 'size', size: 3 }, '分每組幾人時，建議小一點的每組人數')
  })

  test('同兩個人又要同組又要不同組：回報後面那一條', () => {
    const people = makePeople(12)
    const a = check(people, { mode: 'count', count: 3 }, [{ kind: 'together', ids: ['p1', 'p2'] }, { kind: 'apart', ids: ['p1', 'p2', 'p5'] }])
    assert.equal(a.problems.length, 1)
    assert.equal(a.problems[0].rule, 1)
    assert.equal(a.problems[0].code, 'conflict')
    assert.deepEqual(a.problems[0].data, { a: 'P1', b: 'P2' })
    const b = check(people, { mode: 'count', count: 3, labels: { p1: '一號', p2: '二號' } }, [{ kind: 'apart', ids: ['p1', 'p2'] }, { kind: 'together', ids: ['p3', 'p2', 'p1'] }])
    assert.equal(b.problems[0].rule, 1)
    assert.deepEqual(b.problems[0].data, { a: '一號', b: '二號' }, '問題裡的名字用 labels')
    // 串起來：p1-p2 同組、p2-p3 同組，p1 與 p3 就是同一個單位
    const c = check(people, { mode: 'count', count: 3 }, [{ kind: 'together', ids: ['p1', 'p2'] }, { kind: 'together', ids: ['p2', 'p3'] }, { kind: 'apart', ids: ['p1', 'p3'] }])
    assert.equal(c.problems[0].rule, 2)
    assert.equal(c.problems[0].code, 'conflict')
  })

  test('同一組的條件加起來放不進這些組', () => {
    const people = makePeople(8)
    /** @type {any[]} */
    const rules = [{ kind: 'together', ids: ['p1', 'p2', 'p3'] }, { kind: 'together', ids: ['p4', 'p5', 'p6'] }, { kind: 'together', ids: ['p7', 'p8'] }]
    const res = split(people, { mode: 'count', count: 2 }, rules)
    assert.ok('error' in res)
    if ('error' in res) {
      assert.equal(res.error.code, 'together-pack')
      assert.equal(res.error.rule, 2)
    }
    assert.equal(canPack([3, 3, 1, 1], [4, 4]), true)
    assert.equal(canPack([3, 3, 2], [4, 4]), false)
    assert.equal(canPack([3, 3, 2, 2, 2], [6, 6]), true)
  })

  test('只有放在一起才做不到的不同組條件：試出來並指出是哪一條', () => {
    const people = makePeople(6)
    /** @type {any[]} */
    const rules = [{ kind: 'apart', ids: ['p1', 'p2'] }, { kind: 'apart', ids: ['p2', 'p3'] }, { kind: 'apart', ids: ['p1', 'p3'] }]
    const res = split(people, { mode: 'count', count: 2, tries: 60 }, rules)
    assert.ok('error' in res)
    if ('error' in res) {
      assert.equal(res.error.code, 'unsatisfiable')
      assert.equal(res.error.rule, 2)
    }
  })

  test('名單裡沒有的人、沒有的欄、整體的錯誤', () => {
    const people = makePeople(10, 'Grade', (i) => i % 2)
    const chk = check(people, { mode: 'count', count: 2 }, [
      { kind: 'apart', ids: ['p1', 'nobody'], missing: ['Bob'] },
      { kind: 'balance', column: 'Gender' },
      { kind: 'balance', column: 'Grade' },
      { kind: 'balance', column: 'Grade' },
    ])
    assert.deepEqual(chk.problems.map((p) => [p.rule, p.code]), [[0, 'too-few-names'], [1, 'balance-column'], [3, 'balance-duplicate']])
    assert.deepEqual(chk.problems[0].data, { missing: ['Bob'] })
    assert.deepEqual(chk.ok, [2])
    const noCols = check(makePeople(4), { mode: 'count', count: 2 }, [{ kind: 'balance', column: '班級' }])
    assert.deepEqual(noCols.problems[0].data, { column: '班級', hasColumns: false })
    const code = (/** @type {ReturnType<typeof split>} */ r) => ('error' in r ? [r.error.code, r.error.rule] : null)
    assert.deepEqual(code(split([], { mode: 'count', count: 2 }, [])), ['empty', -1])
    assert.deepEqual(code(split(makePeople(1), { mode: 'count', count: 2 }, [])), ['too-few-people', -1])
    assert.deepEqual(code(split(makePeople(5), { mode: 'count', count: 6 }, [])), ['too-many-groups', -1])
  })
})

describe('只重分一組、同名、條件對照', () => {
  test('只重分一組：換進新的人，條件與平均分照樣成立，別組只換跟這組對調的人', () => {
    const { people, column } = sample('zh-tw')
    /** @type {any[]} */
    const rules = [{ kind: 'apart', ids: idsAt(people, RULE_PLANS['zh-tw'].apart) }, { kind: 'balance', column }]
    for (let run = 0; run < 40; run++) {
      const base = split(people, { mode: 'count', count: 6 }, rules)
      if ('error' in base) throw new Error(base.error.code)
      const gi = run % 6
      const out = redraw(base.groups, gi, rules)
      assert.deepEqual(out.groups.map((g) => g.length), base.groups.map((g) => g.length))
      assert.deepEqual(out.groups.flat().map((p) => p.id).sort(), people.map((p) => p.id).sort())
      const before = new Set(base.groups[gi].map((p) => p.id))
      const stayed = out.groups[gi].filter((p) => before.has(p.id)).length
      assert.equal(stayed, 4 - out.moved)
      assert.ok(out.moved >= 3, `這組大部分換掉了（換了 ${out.moved}）`)
      assert.deepEqual(countsBy(out.groups, column), countsBy(base.groups, column))
      assert.equal(new Set(rules[0].ids.map((/** @type {string} */ id) => groupIndexOf(out.groups, id))).size, 3)
      const changedElsewhere = base.groups.reduce((acc, g, j) => (j === gi ? acc : acc + g.filter((p, k) => out.groups[j][k].id !== p.id).length), 0)
      assert.equal(changedElsewhere, out.moved)
    }
  })

  test('同一組的單位能換時整個一起換', () => {
    const people = makePeople(12)
    /** @type {any[]} */
    const rules = [{ kind: 'together', ids: ['p1', 'p2'] }, { kind: 'together', ids: ['p3', 'p4'] }]
    for (let run = 0; run < 30; run++) {
      const base = split(people, { mode: 'count', count: 3 }, rules)
      if ('error' in base) throw new Error(base.error.code)
      const out = redraw(base.groups, groupIndexOf(base.groups, 'p1'), rules)
      assert.equal(groupIndexOf(out.groups, 'p1'), groupIndexOf(out.groups, 'p2'))
      assert.equal(groupIndexOf(out.groups, 'p3'), groupIndexOf(out.groups, 'p4'))
    }
  })

  test('同名的人加（1）（2），條件照名字與第幾個對回來；第二個離開名單時回報不見，不改綁第一個', () => {
    const dup = (/** @type {string} */ name, /** @type {number} */ n) => `${name}（${n}）`
    const parsed = parse('姓名\n用戶 C\n用戶 A\n用戶 C', {})
    assert.deepEqual(Object.values(labelsFor(parsed.people, dup)), ['用戶 C（1）', '用戶 A', '用戶 C（2）'])
    assert.equal(Object.values(labelsFor(parsed.people))[2], '用戶 C (2)', '預設格式')
    assert.deepEqual(duplicateNames(parsed.people), ['用戶 C'])
    const second = parsed.people[2]
    assert.deepEqual(refFor(second, parsed.people), { name: '用戶 C', nth: 1 })
    const res = resolveRules([{ kind: 'apart', names: [{ name: '用戶 C', nth: 1 }, { name: '用戶 A', nth: 0 }, { name: '用戶 Z', nth: 0 }] }], parsed.people, { dupLabel: dup })[0]
    assert.ok(res.kind === 'apart')
    if (res.kind !== 'apart') return
    assert.deepEqual(res.ids, [second.id, parsed.people[1].id])
    assert.deepEqual(res.missing, ['用戶 Z'])
    const after = parse('姓名\n用戶 C\n用戶 A', {})
    const gone = resolveRules([{ kind: 'apart', names: [{ name: '用戶 C', nth: 1 }, { name: '用戶 A', nth: 0 }] }], after.people, { dupLabel: dup })[0]
    assert.ok(gone.kind === 'apart' && gone.missing[0] === '用戶 C（2）' && gone.ids.length === 1 && gone.ids[0] === after.people[1].id)
  })

  test('平均分的欄：有同名的欄就用；沒有表頭時照位置找回（第 2 欄 → Column 2）', () => {
    assert.equal(matchColumn('班級', null, ['姓名', '班級'], true), '班級')
    assert.equal(matchColumn('第 2 欄', 1, ['Column 1', 'Column 2'], false), 'Column 2')
    assert.equal(matchColumn('班級', 1, ['姓名', '座號'], true), '班級', '有表頭時不照位置改綁別的欄')
    assert.equal(matchColumn('', null, ['姓名'], true), '')
    const people = parse('用戶 A,1\n用戶 B,2', { defaultLabel: (i) => `Column ${i + 1}` }).people
    assert.deepEqual(columnsOf(people), ['Column 2'])
    const r = resolveRules([{ kind: 'balance', column: '第 2 欄', col: 1 }], people, { columns: ['Column 1', 'Column 2'], hasHeader: false })
    assert.deepEqual(r, [{ kind: 'balance', column: 'Column 2' }])
  })

  test('balanceStats：每組的人數、差多少、數字欄', () => {
    const people = makePeople(8, '座號', (i) => i)
    const groups = [people.slice(0, 4), people.slice(4)]
    const st = balanceStats(groups, '座號', people)
    assert.ok(st)
    assert.equal(st?.numeric, true)
    assert.equal(st?.values.length, 8)
    assert.equal(balanceStats(groups, null), null)
  })
})
