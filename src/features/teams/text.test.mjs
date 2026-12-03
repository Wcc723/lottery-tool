// node --test src/features/teams/text.test.mjs：分組的句子，用兩個語系的訊息檔實際組一次（原型 teams.test.mjs 的文字測試）。
// 也檢查每個問題的句子都組得出來、沒有破折號、沒有 ASCII 雙引號、沒有漏掉的佔位符
import { test, describe } from 'node:test'
import assert from 'node:assert/strict'
import { parse } from '../../lib/names.mjs'
import { balanceStats } from './groups.mjs'
import { SAMPLE_PLANS, sampleList } from './state.mjs'
import {
  appliedLine, balanceDesc, footText, joinList, joinPlain, metaText, offLine, problemText, summaryText, toCsvRows, toText,
} from './text.mjs'
import { loadMessages, sampleTextFor } from './messages.fixture.mjs'

const zh = loadMessages('zh-tw').t
const en = loadMessages('en').t

/** @param {'zh-tw' | 'en'} code */
function sample(code) {
  const s = sampleTextFor(code)
  const people = parse(sampleList(s.sample, SAMPLE_PLANS[code].count), s.parse).people
  return { people, column: s.sample.column }
}

/** 句子裡不該出現的東西：破折號、ASCII 雙引號、沒代入的佔位符、missing */
function assertClean(/** @type {string} */ s, /** @type {string} */ where) {
  assert.ok(!/[—–―⸺]/.test(s), `${where} 有破折號：${s}`)
  assert.ok(!s.includes('"'), `${where} 有 ASCII 雙引號：${s}`)
  assert.ok(!/\{[a-zA-Z_]\w*\}/.test(s), `${where} 有沒代入的佔位符：${s}`)
  assert.ok(!/undefined|NaN|missing/.test(s), `${where}：${s}`)
}

describe('步進器下面那一句', () => {
  test('zh：分幾組、每組幾人、剩下的人', () => {
    assert.equal(summaryText(zh, 24, { mode: 'count', count: 6 }), '24 人分成 6 組，每組剛好 4 人。')
    assert.equal(summaryText(zh, 24, { mode: 'size', size: 4 }), '每組 4 人，24 人剛好分成 6 組。')
    assert.equal(summaryText(zh, 24, { mode: 'count', count: 5 }), '24 人分成 5 組：4 組 5 人，1 組 4 人。')
    assert.equal(summaryText(zh, 25, { mode: 'size', size: 4 }), '每組 4 人，25 人分成 6 組，多出的 1 人加進第 1 組。')
    assert.equal(summaryText(zh, 26, { mode: 'size', size: 4 }), '每組 4 人，26 人分成 6 組，多出的 2 人分別加進第 1 到 2 組。')
    assert.equal(summaryText(zh, 24, { mode: 'size', size: 5 }), '每組 5 人，24 人分成 5 組，最後一組 4 人。')
    assert.equal(summaryText(zh, 5, { mode: 'count', count: 6 }), '名單只有 5 人，分不出 6 組。')
    assert.equal(summaryText(zh, 24, { mode: 'size', size: 30 }), '名單只有 24 人，不夠每組 30 人。')
    assert.equal(summaryText(zh, 0, { mode: 'count', count: 6 }), '貼上名單後，這裡會說明怎麼分。')
    assert.equal(summaryText(zh, 1, { mode: 'count', count: 6 }), '名單至少要 2 人才能分組。')
  })

  test('en：單複數照數字', () => {
    assert.equal(summaryText(en, 24, { mode: 'count', count: 6 }), '24 students split into 6 groups of 4.')
    assert.equal(summaryText(en, 25, { mode: 'count', count: 6 }), '25 students split into 6 groups: 5 groups of 4 and 1 group of 5.')
    assert.equal(summaryText(en, 25, { mode: 'size', size: 4 }), '25 students split into 6 groups of 4. The extra student joins Group 1.')
    assert.equal(summaryText(en, 27, { mode: 'size', size: 4 }), '27 students split into 7 groups of up to 4. The last group has 3.')
    assert.equal(summaryText(en, 24, { mode: 'size', size: 24 }), 'With groups of 24, everyone ends up in one group. Choose a smaller group size.')
  })
})

describe('做不到的條件怎麼說', () => {
  test('同一組放不下（設計稿的那一條，zh 與 en）', () => {
    const p = { code: /** @type {const} */ ('together-too-big'), data: { k: 5, g: 6, s: 0, max: 4, even: true, mode: 'count' }, fix: /** @type {const} */ ({ mode: 'count', count: 5 }) }
    const z = problemText(zh, p)
    assert.equal(z.title, '5 個人放不進同一組。')
    assert.equal(z.text, '分 6 組時每組只有 4 人。改成分 5 組就放得下，或從這條刪掉 1 位。改好之前這條先不套用。')
    assert.equal(z.fixLabel, '改成分 5 組')
    const e = problemText(en, { code: 'together-too-big', data: { k: 6, g: 6, s: 0, max: 5, even: false, mode: 'count' }, fix: { mode: 'count', count: 4 } })
    assert.equal(e.title, 'These 6 students won’t fit in one group.')
    assert.equal(e.text, 'With 6 groups, the largest group fits 5 students. To fix this, use 4 groups or remove a student. This rule stays off until then.')
    assert.equal(e.fixLabel, 'Use 4 groups')
    assert.equal(e.message, `${e.title} ${e.text}`)
    assert.equal(z.message, `${z.title}${z.text}`)
    const bySize = problemText(en, { code: 'together-too-big', data: { k: 6, g: 6, s: 4, max: 5, even: false, mode: 'size' }, fix: { mode: 'size', size: 6 } })
    assert.equal(bySize.fixLabel, 'Use groups of 6')
    assert.match(bySize.text, /^With groups of 4, the largest group fits 5 students\. To fix this, use groups of 6 or remove a student\./)
  })

  test('不同組的人比組數多、互相衝突、名單裡找不到', () => {
    const a = problemText(zh, { code: 'apart-too-many', data: { m: 4, g: 3 }, fix: { mode: 'count', count: 4 } })
    assert.equal(a.title, '4 個人要分開，但只有 3 組。')
    assert.equal(a.text, '改成分 4 組，或從這條刪掉 1 位。改好之前這條先不套用。')
    const ae = problemText(en, { code: 'apart-too-many', data: { m: 5, g: 3 }, fix: { mode: 'count', count: 5 } })
    assert.equal(ae.message, 'Can’t keep these 5 students apart with only 3 groups. To fix this, use 5 groups or remove 2 students. This rule stays off until then.')
    assert.equal(problemText(zh, { code: 'conflict', data: { a: '用戶 A', b: '用戶 B' } }).title, '用戶 A和用戶 B不能既同組又不同組。')
    assert.match(problemText(en, { code: 'conflict', data: { a: 'Student A', b: 'Student B' } }).title, /Student A and Student B/)
    assert.equal(problemText(en, { code: 'too-few-names', data: { missing: ['Student Z'] } }).text, 'Not on your class list: Student Z. This rule stays off until then.')
    assert.equal(problemText(zh, { code: 'balance-column', data: { column: '', hasColumns: false } }).title, '名單只有姓名一欄。')
    assert.equal(problemText(en, { code: 'balance-column', data: { column: 'Gender', hasColumns: true } }).title, 'Your class list doesn’t have a “Gender” column.')
    assert.equal(problemText(zh, { code: 'balance-duplicate', data: {} }).text, '刪掉另一條之前，這條先不套用。')
  })

  test('每一種問題兩個語系都組得出來，沒有破折號與 ASCII 引號', () => {
    const codes = /** @type {const} */ (['empty', 'too-few-people', 'bad-count', 'bad-size', 'too-many-groups', 'size-too-big', 'one-group', 'together-too-big',
      'together-pack', 'apart-too-many', 'conflict', 'too-few-names', 'balance-column', 'balance-duplicate', 'unsatisfiable', 'unknown-rule'])
    const d = { n: 5, g: 6, s: 4, k: 5, max: 4, m: 7, even: false, mode: 'size', a: 'A', b: 'B', missing: ['C'], column: 'X', hasColumns: true }
    for (const t of [zh, en]) {
      for (const code of codes) {
        for (const fix of [null, { mode: 'count', count: 5 }, { mode: 'size', size: 3 }]) {
          const m = problemText(t, { code, data: d, fix: /** @type {any} */ (fix) })
          assert.ok(m.title, code)
          assertClean(m.message, code)
          if (m.fixLabel) assertClean(m.fixLabel, code)
        }
      }
    }
  })
})

describe('結果的文字', () => {
  test('複製的文字、CSV、卡片最下面一行、已套用那一句（zh 範例）', () => {
    const { people, column } = sample('zh-tw')
    const groups = [0, 1, 2, 3, 4, 5].map((g) => [0, 1, 2, 3].map((k) => people[g * 4 + k]))
    const labels = Object.fromEntries(people.map((p) => [p.id, p.name]))
    const text = toText(zh, groups, labels).split('\n')
    assert.equal(text[0], '分組結果（6 組，共 24 人）')
    assert.equal(text[1], '第 1 組：用戶 A、用戶 B、用戶 C、用戶 D')
    assert.equal(text.length, 7)
    const rows = toCsvRows(zh, groups, [column], '姓名')
    assert.deepEqual(rows[0], ['組別', '順序', '姓名', '班級'])
    assert.deepEqual(rows[1], ['第 1 組', 1, '用戶 A', '甲班'])
    assert.equal(rows.length, 25)
    assert.deepEqual(toCsvRows(zh, groups, [], '')[0], ['組別', '順序', '姓名'], '沒有表頭時用訊息檔的姓名')
    const stats = balanceStats(groups, column, people)
    assert.equal(footText(zh, groups[0], 0, stats), '甲班 2、乙班 2')
    assert.equal(footText(zh, groups[0], 0, null), '4 人')
    assert.equal(appliedLine(zh, [{ kind: 'apart', labels: ['用戶 C', '用戶 G', '用戶 P'] }, { kind: 'balance', column }], stats),
      '已套用：用戶 C、用戶 G、用戶 P分在不同組，每組甲班、乙班各 2 人。')
    assert.equal(appliedLine(zh, [], null), '沒有設條件，完全隨機分組。')
    assert.equal(balanceDesc(zh, '班級', ['甲班', '乙班']), '每組甲班、乙班人數接近')
    assert.equal(balanceDesc(zh, '座號', ['1', '2', '3', '4', '5']), '每組各座號人數接近')
    assert.equal(offLine(zh, ['together']), '「同一組」那條未套用，原因寫在上面的條件裡。')
    assert.equal(offLine(zh, ['together', 'apart']), '有 2 條條件未套用，原因寫在上面的條件裡。')
    assert.equal(offLine(zh, []), '')
  })

  test('en：清單用 and、單複數、數字欄', () => {
    const { people, column } = sample('en')
    const groups = [people.slice(0, 5), ...[1, 2, 3, 4, 5].map((g) => people.slice(1 + g * 4, 5 + g * 4))]
    const stats = balanceStats(groups, column, people)
    assert.equal(appliedLine(en, [{ kind: 'apart', labels: ['Student L', 'Student F', 'Student N'] }, { kind: 'balance', column }], stats),
      'Rules applied: Student L, Student F, and Student N are kept apart, and Homeroom is spread evenly.')
    assert.equal(appliedLine(en, [{ kind: 'together', labels: ['Student A', 'Student B'] }], null), 'Rules applied: Student A and Student B are kept together.')
    assert.equal(metaText(en, 6, 25), '6 groups, 25 students')
    assert.equal(footText(en, [people[0]], 0, null), '1 student')
    assert.equal(offLine(en, ['together']), 'The “Keep together” rule is off. Check the rules above to fix it.')
    assert.equal(balanceDesc(en, 'Homeroom', ['Room A', 'Room B']), 'Spread Room A and Room B evenly')
    const grade = people.slice(0, 4).map((p, i) => ({ ...p, extra: { Grade: String(8 - i) } }))
    assert.equal(footText(en, grade, 0, balanceStats([grade], 'Grade', grade)), 'Grade: 5, 6, 7, 8')
    assert.equal(toText(en, [people.slice(0, 2), people.slice(2, 4)], {}).split('\n')[1], 'Group 1: Student A, Student B')
  })

  test('清單的接法', () => {
    assert.equal(joinList(en, ['A']), 'A')
    assert.equal(joinList(en, ['A', 'B']), 'A and B')
    assert.equal(joinList(en, ['A', 'B', 'C', 'D']), 'A, B, C, and D')
    assert.equal(joinPlain(en, ['A', 'B', 'C']), 'A, B, C')
    assert.equal(joinList(zh, ['甲', '乙', '丙']), '甲、乙、丙')
    assert.equal(joinList(zh, []), '')
  })
})
