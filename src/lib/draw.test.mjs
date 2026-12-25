// node --test src/lib/draw.test.mjs：抽獎引擎（原型 core.test.mjs 的 LD.draw 與 2026-12-02 的修正）。
// 範例名單是假的：用戶 A、用戶 B…（用戶 C、用戶 F 各兩個），部門 1 到 4。顯示用的字由測試給一份繁中的 DrawStrings
import { test, afterEach } from 'node:test'
import assert from 'node:assert/strict'
import * as draw from './draw.mjs'
import { int, resetSource, seeded, setSource, withSource } from './rng.mjs'
import { parse } from './names.mjs'
import { csvStringify } from './csv.mjs'
import { sampleGroup, sampleNames } from './sample.mjs'

/** @type {import('./draw.mjs').DrawStrings} */
const ZH = {
  untitledPrize: '未命名獎項',
  quickPrize: '抽籤',
  bonusPrize: '加碼獎',
  csv: {
    prize: '獎項', slot: '順序', time: '時間', status: '狀態', note: '備註', won: '得獎', absent: '不在場',
    name: (mode) => (mode === 'numbers' ? '號碼' : mode === 'comments' ? '帳號' : '姓名'),
    absentNote: ({ replacement, putBack }) => `${replacement ? `不在場，由「${replacement}」補上` : '不在場，沒有人補上'}；${putBack ? '放回名單' : '不放回'}`,
    replacesNote: ({ name }) => `重抽，補「${name}」`,
  },
  text: {
    title: ({ title }) => `${title} 得獎名單`,
    line: ({ prize, list }) => `${prize}：${list}`,
    quick: '抽出',
    withExtra: ({ name, extra }) => `${name}（${extra}）`,
    separator: '、',
  },
}

const SAMPLE = ['姓名,部門', ...sampleNames(128, '用戶 {x}').map((n, i) => `${n},${sampleGroup(i, '部門 {n}')}`)].join('\n')
const PRIZES = [
  { id: 'p1', name: '參加獎', quota: 20, color: 'green' },
  { id: 'p2', name: '三獎', quota: 5, color: 'cyan' },
  { id: 'p3', name: '二獎', quota: 3, color: 'indigo' },
  { id: 'p4', name: '頭獎', quota: 1, color: 'orange' },
  { id: 'p5', name: '特別獎', quota: 1, color: 'pink' },
]

/**
 * @param {{ seed?: number, people?: import('./names.mjs').Person[], prizes?: import('./draw.mjs').PrizeInput[],
 *   options?: { noRepeat?: boolean, absentExcluded?: boolean }, unit?: import('./draw.mjs').Unit }} [opts]
 */
function setup(opts = {}) {
  setSource(seeded(opts.seed || 42))
  const people = opts.people || parse(SAMPLE).people
  return draw.create({ title: '年終抽獎', people, prizes: opts.prizes || PRIZES, options: opts.options || {}, showLabel: '部門', unit: opts.unit, mode: 'list' })
}
afterEach(() => resetSource())
/** @param {number} n */
const people = (n) => Array.from({ length: n }, (_, i) => ({ id: `x${i}`, name: `用戶 ${i}`, extra: {} }))
/** 狀態（撤銷紀錄以外）的副本 @param {import('./draw.mjs').DrawEvent} ev */
const state = (ev) => { const c = JSON.parse(JSON.stringify(ev)); delete c.undoStack; return c }

test('名額照設定、跨獎項不重複得獎', () => {
  const ev = setup()
  assert.equal(draw.drawNext(ev, 100).length, 20)
  assert.equal(draw.drawNext(ev, 1).length, 0, '這個獎滿了')
  assert.equal(draw.progress(ev).full, true)
  for (let i = 1; i < 5; i++) {
    draw.nextPrize(ev)
    while (draw.drawNext(ev, 1).length) { /* 一次抽一位 */ }
  }
  const won = ev.records.filter((r) => r.status === 'won')
  assert.equal(won.length, 30)
  assert.equal(new Set(won.map((r) => r.personId)).size, 30)
  assert.deepEqual(draw.winnersByPrize(ev).map((g) => g.won), [20, 5, 3, 1, 1])
  assert.equal(draw.nextPrize(ev), null)
  const g = draw.progress(ev)
  assert.equal(g.done, true)
  assert.equal(g.prizeCount, 5)
  assert.equal(g.totalWon, 30)
  assert.equal(draw.nextPrize(ev), null, '抽完了再按也不會怎樣')
})

test('位置照抽出的順序是 1 到名額；同一次按鈕同一個 batch', () => {
  const ev = setup()
  draw.drawNext(ev, 3)
  draw.drawNext(ev, 2)
  assert.deepEqual(ev.records.map((r) => r.slot), [1, 2, 3, 4, 5])
  assert.deepEqual(ev.records.map((r) => r.batch), [1, 1, 1, 2, 2])
})

test('名單不夠時抽出比較少的筆數', () => {
  const ev = setup({ people: people(3), prizes: [{ id: 'a', name: 'A', quota: 5 }] })
  assert.equal(draw.drawNext(ev, 5).length, 3)
  assert.equal(draw.drawNext(ev, 1).length, 0)
  const g = draw.progress(ev)
  assert.equal(g.eligibleCount, 0)
  assert.equal(g.remainingQuota, 2)
})

test('關掉不重複得獎：同一個人可以再得獎', () => {
  const ev = setup({ people: people(2), prizes: [{ name: 'A', quota: 2 }, { name: 'B', quota: 2 }], options: { noRepeat: false } })
  draw.drawNext(ev, 2); draw.nextPrize(ev); draw.drawNext(ev, 2)
  assert.equal(ev.records.length, 4)
  assert.equal(new Set(ev.records.map((r) => r.personId)).size, 2)
})

test('不在場：重抽一位補上、互相連結、記進 log，不放回的人之後不會再被抽到', () => {
  const ev = setup()
  const [rec] = draw.drawNext(ev, 1)
  const res = /** @type {NonNullable<ReturnType<typeof draw.markAbsent>>} */ (draw.markAbsent(ev, rec.id, { putBack: false }))
  assert.equal(res.absent.status, 'absent')
  assert.equal(res.absent.putBack, false)
  assert.ok(res.replacement)
  assert.equal(res.absent.replacedBy, res.replacement.id)
  assert.equal(res.replacement.replaces, rec.id)
  assert.equal(res.replacement.slot, rec.slot)
  assert.notEqual(res.replacement.personId, rec.personId)
  assert.ok(ev.absentIds.includes(rec.personId))
  assert.equal(draw.eligible(ev).some((p) => p.id === rec.personId), false)
  draw.nextPrize(ev)
  assert.equal(draw.eligible(ev).some((p) => p.id === rec.personId), false, '不放回：之後的獎也不能抽')
  assert.equal(draw.lastAction(ev)?.type, 'next')
  assert.equal(ev.log[1].type, 'absent')
  assert.equal(draw.markAbsent(ev, rec.id), null, '已經是不在場')
})

test('不在場放回名單：這個獎不再抽，之後的獎可以抽', () => {
  const ev = setup()
  const [rec] = draw.drawNext(ev, 1)
  draw.markAbsent(ev, rec.id, { putBack: true })
  assert.equal(ev.absentIds.length, 0)
  assert.equal(draw.eligible(ev).some((p) => p.id === rec.personId), false)
  draw.nextPrize(ev)
  assert.equal(draw.eligible(ev).some((p) => p.id === rec.personId), true)
})

test('不在場的預設跟著 options.absentExcluded', () => {
  const a = setup({ options: { absentExcluded: true } })
  const [r1] = draw.drawNext(a, 1)
  assert.equal(draw.markAbsent(a, r1.id)?.absent.putBack, false)
  const b = setup()
  const [r2] = draw.drawNext(b, 1)
  assert.equal(draw.markAbsent(b, r2.id)?.absent.putBack, true)
  const c = setup()
  const [r3] = draw.drawNext(c, 1)
  assert.equal(draw.markAbsent(c, r3.id, { redraw: false })?.replacement, null, 'redraw: false 不重抽')
})

test('不在場但沒人可以補：沒有 replacement', () => {
  const ev = setup({ people: people(1), prizes: [{ name: 'A', quota: 1 }] })
  const [rec] = draw.drawNext(ev, 1)
  const res = draw.markAbsent(ev, rec.id)
  assert.equal(res?.replacement, null)
  assert.equal(draw.progress(ev).won, 0)
})

test('加碼獎插在目前的獎後面；沒命名存空字串，顯示用 bonusPrize', () => {
  const ev = setup()
  draw.nextPrize(ev) // 三獎
  const bonus = draw.insertBonus(ev, { name: '加碼一', quota: 2 })
  assert.deepEqual(ev.prizes.map((p) => p.name), ['參加獎', '三獎', '加碼一', '二獎', '頭獎', '特別獎'])
  assert.equal(bonus.bonus, true)
  assert.equal(bonus.quota, 2)
  assert.equal(bonus.color, 'purple', '第一個還沒用過的顏色')
  assert.equal(draw.current(ev)?.name, '三獎')
  draw.nextPrize(ev)
  assert.equal(draw.current(ev)?.id, bonus.id)
  const blank = draw.insertBonus(ev, { name: '  ' })
  assert.equal(blank.name, '')
  assert.equal(draw.prizeName(blank, ZH), '加碼獎')
})

test('都抽完了再插加碼獎，事件重新開始', () => {
  const ev = setup({ prizes: [{ name: 'A', quota: 1 }] })
  draw.drawNext(ev, 1); draw.nextPrize(ev)
  assert.equal(draw.progress(ev).done, true)
  draw.insertBonus(ev, { name: '加碼' })
  assert.equal(draw.current(ev)?.name, '加碼')
})

test('撤銷每一種動作都回到完全一樣的狀態，回傳結構化的說明', () => {
  const ev = setup()
  assert.equal(draw.canUndo(ev), false)
  assert.equal(draw.undo(ev), null)
  assert.equal(draw.peekUndo(ev), null)

  let before = state(ev)
  const drawn = draw.drawNext(ev, 3)
  const peek = draw.peekUndo(ev)
  assert.deepEqual(peek, { type: 'draw', prize: ev.prizes[0], names: drawn.map((r) => r.name), unit: 'person' })
  assert.deepEqual(draw.undo(ev), peek)
  assert.deepEqual(state(ev), before)

  const [one] = draw.drawNext(ev, 1)
  before = state(ev)
  draw.markAbsent(ev, one.id, { putBack: false })
  assert.deepEqual(draw.undo(ev), { type: 'absent', name: one.name })
  assert.deepEqual(state(ev), before)
  assert.equal(ev.records[0].status, 'won')

  before = state(ev)
  draw.insertBonus(ev, { name: '加碼一', quota: 1 })
  const info = draw.undo(ev)
  assert.equal(info?.type, 'bonus')
  assert.equal(info?.type === 'bonus' && info.prize?.name, '加碼一')
  assert.deepEqual(state(ev), before)

  before = state(ev)
  draw.nextPrize(ev)
  const back = draw.undo(ev)
  assert.equal(back?.type === 'next' && back.prize?.name, '參加獎')
  assert.deepEqual(state(ev), before)

  // 一連串動作一步一步撤銷，回到最開始
  const fresh = setup()
  const start = state(fresh)
  draw.drawNext(fresh, 2)
  draw.markAbsent(fresh, fresh.records[0].id)
  draw.insertBonus(fresh, { name: 'B' })
  draw.nextPrize(fresh)
  draw.drawNext(fresh, 1)
  let n = 0
  while (draw.undo(fresh)) n++
  assert.equal(n, 5)
  assert.deepEqual(state(fresh), start)
})

test('進度：第 2 項／共 5 項、三獎 2／5 名、還剩 106 人可抽', () => {
  const ev = setup()
  draw.drawNext(ev, 20)
  draw.nextPrize(ev)
  draw.drawNext(ev, 1)
  draw.drawNext(ev, 1)
  const g = draw.progress(ev)
  assert.equal(g.prizeIndex, 2)
  assert.equal(g.prizeCount, 5)
  assert.equal(g.prize?.name, '三獎')
  assert.equal(g.won, 2)
  assert.equal(g.quota, 5)
  assert.equal(g.remainingQuota, 3)
  assert.equal(g.eligibleCount, 106)
  assert.equal(g.totalWon, 22)
  assert.equal(g.totalQuota, 30)
  assert.equal(g.unit, 'person')
})

test('沒設獎項：一項不限名額的 implicit 獎；號碼的 unit 存 key，事件裡沒有顯示用的字', () => {
  const ev = setup({ people: people(40), prizes: [], unit: 'number' })
  assert.equal(ev.prizes.length, 1)
  assert.equal(ev.prizes[0].implicit, true)
  assert.equal(ev.prizes[0].quota, null)
  assert.equal(ev.prizes[0].name, '')
  assert.equal(ev.unit, 'number')
  assert.equal(ev.nameLabel, null)
  assert.equal(draw.prizeName(ev.prizes[0], ZH), '抽籤')
  draw.drawNext(ev, 3)
  const g = draw.progress(ev)
  assert.equal(g.won, 3)
  assert.equal(g.eligibleCount, 37)
  assert.equal(g.remainingQuota, null)
  assert.equal(g.totalQuota, null)
  assert.equal(draw.drawNext(ev, 100).length, 37)
  const info = draw.undo(ev)
  assert.equal(info?.type === 'draw' && info.prize?.implicit, true)
  assert.equal(info?.type === 'draw' && info.unit, 'number')
  assert.equal(draw.create({ prizes: [{ name: '  ' }] }).prizes[0].name, '', '空白的獎名存空字串')
  assert.equal(draw.prizeName(draw.create({ prizes: [{ name: '' }] }).prizes[0], ZH), '未命名獎項')
})

test('onlyImplicit：沒設獎項的一場抽完了也算（結束畫面不提獎項）；有獎項或插了加碼獎就不算', () => {
  const quick = setup({ prizes: [] })
  assert.equal(draw.onlyImplicit(quick), true)
  assert.equal(draw.progress(quick).onlyImplicit, true)
  draw.drawNext(quick, 4)
  draw.nextPrize(quick)
  const done = draw.progress(quick)
  assert.equal(done.done, true)
  assert.equal(done.implicit, false, '抽完了沒有目前的獎')
  assert.equal(done.onlyImplicit, true)
  assert.equal(done.prizeCount, 1, '隱藏的那一項還是算一項，所以總結不能用 prizeCount')
  assert.equal(done.totalWon, 4)
  const prized = setup()
  assert.equal(draw.onlyImplicit(prized), false)
  assert.equal(draw.progress(prized).onlyImplicit, false)
  const single = setup({ prizes: [{ name: '頭獎', quota: 1 }] })
  assert.equal(draw.onlyImplicit(single), false, '只設一個獎也要寫獎項')
  const bonus = setup({ prizes: [] })
  draw.insertBonus(bonus, { name: '加碼', quota: 1 })
  assert.equal(draw.onlyImplicit(bonus), false)
  assert.equal(draw.progress(bonus).onlyImplicit, false)
})

test('exportRows：表頭、不在場與重抽的備註、時間格式；resultText', () => {
  const ev = setup()
  const [rec] = draw.drawNext(ev, 1)
  const res = draw.markAbsent(ev, rec.id, { putBack: false })
  const rows = draw.exportRows(ev, ZH)
  assert.deepEqual(rows[0], ['獎項', '順序', '姓名', '部門', '時間', '狀態', '備註'])
  assert.equal(rows.length, 3)
  assert.equal(rows[1][0], '參加獎')
  assert.equal(rows[1][1], 1)
  assert.equal(rows[1][2], rec.name)
  assert.equal(rows[1][3], rec.extra['部門'])
  assert.match(String(rows[1][4]), /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/)
  assert.equal(rows[1][5], '不在場')
  assert.equal(rows[1][6], `不在場，由「${res?.replacement?.name}」補上；不放回`)
  assert.equal(rows[2][5], '得獎')
  assert.equal(rows[2][6], `重抽，補「${rec.name}」`)
  assert.equal(rows[2][1], 1, '補上的人接同一個位置')
  assert.ok(csvStringify(rows).startsWith('獎項,順序,姓名,部門,時間,狀態,備註\r\n參加獎,1,'))
  assert.equal(draw.extraText(ev, rec), rec.extra['部門'])
  const text = draw.resultText(ev, ZH)
  assert.ok(text.startsWith('年終抽獎 得獎名單\n參加獎：'))
  assert.ok(text.includes(`${res?.replacement?.name}（${res?.replacement?.extra['部門']}）`))
  assert.ok(!text.includes(rec.name + '（'), '不在場的人不列在得獎名單')
})

test('exportRows 的名字欄：有表頭用表頭的字，沒有就照模式；沒設獎項的結果行用 quick', () => {
  const numbers = draw.create({ people: people(5), mode: 'numbers', unit: 'number' })
  assert.equal(draw.exportRows(numbers, ZH)[0][2], '號碼')
  const named = draw.create({ people: people(5), mode: 'list', nameLabel: '員工姓名' })
  assert.equal(draw.exportRows(named, ZH)[0][2], '員工姓名')
  draw.drawNext(numbers, 2)
  assert.match(draw.resultText(numbers, ZH), /^抽出：用戶 \d、用戶 \d$/)
})

test('一萬人：抽得快、不重複、撤銷紀錄最多 100 步', () => {
  const many = Array.from({ length: 10000 }, (_, i) => ({ id: `e${i}`, name: `用戶 ${i}`, extra: { '部門': `部門 ${i % 4 + 1}` } }))
  const prizes = [{ name: 'A', quota: 60 }, { name: 'B', quota: 25 }, { name: 'C', quota: 10 }, { name: 'D', quota: 4 }, { name: 'E', quota: 1 }]
  const t = performance.now()
  const ev = draw.create({ people: many, prizes })
  for (let i = 0; i < 5; i++) {
    while (draw.drawNext(ev, 1).length) { /* 一次一位 */ }
    draw.nextPrize(ev)
  }
  const ms = performance.now() - t
  assert.equal(ev.records.length, 100)
  assert.equal(new Set(ev.records.map((r) => r.personId)).size, 100)
  assert.ok(ms < 3000, `花了 ${ms}ms`)
  let n = 0
  while (draw.undo(ev)) n++
  assert.equal(n, draw.UNDO_LIMIT, '撤銷紀錄最多 UNDO_LIMIT（100）步')
})

test('quick、sameNameWarnings、pack、isEvent', () => {
  const list = parse(SAMPLE).people
  const a = draw.quick(list, 5, seeded(3))
  const b = draw.quick(list, 5, seeded(3))
  assert.equal(a.length, 5)
  assert.deepEqual(a, b)
  assert.equal(new Set(a.map((p) => p.id)).size, 5)
  const warn = draw.sameNameWarnings(list)
  assert.deepEqual(warn.map((w) => [w.name, w.count]).sort(), [['用戶 C', 2], ['用戶 F', 2]])
  const ev = draw.create({ people: list, prizes: [{ name: 'A', quota: 2 }] })
  draw.drawNext(ev, 2)
  const json = draw.pack(ev, { undoLimit: 0 })
  assert.equal(json.undoStack.length, 0)
  assert.deepEqual(json.undo, [])
  assert.equal(draw.isEvent(json), true)
  assert.equal(draw.isEvent(JSON.parse(JSON.stringify(ev))), true)
  assert.equal(draw.isEvent({}), false)
  assert.equal(draw.isEvent({ ...json, unit: '人' }), false, '舊的原型存法（unit 是中文）不收')
  assert.equal(draw.isEvent({ ...json, index: 99 }), false)
  assert.equal(draw.isEvent({ ...json, records: [{ id: 'd1' }] }), false)
  assert.equal(draw.isEvent({ ...json, people: [null] }), false)
  assert.equal(draw.isEvent({ ...json, nameLabel: { x: 1 } }), false)
})

test('一次按鈕不會抽出同一個人的兩筆，就算關掉不重複得獎（留言每則各算）', () => {
  const list = [{ id: 'c-a', name: '@user_a', extra: {} }, { id: 'c-a#2', name: '@user_a', extra: {} }, { id: 'c-a#3', name: '@user_a', extra: {} }, { id: 'c-b', name: '@user_b', extra: {} }]
  for (let seed = 1; seed <= 100; seed++) {
    setSource(seeded(seed))
    const ev = draw.create({ people: list, prizes: [{ id: 'a', name: '一', quota: 3 }], options: { noRepeat: false } })
    const recs = draw.drawNext(ev, 3)
    assert.equal(recs.length, 2, '兩個人，一次最多兩筆')
    assert.equal(new Set(recs.map((r) => r.personKey)).size, 2, `seed ${seed}`)
    assert.equal(draw.drawNext(ev, 1).length, 1, '不同次按鈕還是可以重複')
  }
})

test('personKey：有 key 用 key，否則 id 去掉結尾的 #n；同 id 的人自動接 #2', () => {
  assert.equal(draw.personKey({ id: 'c-a#2' }), 'c-a')
  assert.equal(draw.personKey({ id: 'x', key: 'k' }), 'k')
  assert.equal(draw.personKey(null), '')
  const ev = draw.create({ people: [{ id: 'c-a', name: '@user_a', extra: {} }, { id: 'c-a', name: '@user_a', extra: {} }] })
  assert.deepEqual(ev.people.map((p) => p.id), ['c-a', 'c-a#2'])
  const g = draw.progress(ev)
  assert.equal(g.eligibleCount, 1, '開了不重複得獎時算人數')
})

test('selectPrize：直接改抽某個獎，抽完按下一個獎項回到原本輪到的獎接著照順序', () => {
  const ev = setup()
  const ids = () => ev.prizes.map((p) => p.id)
  const before = ids()
  draw.drawNext(ev, 2) // 參加獎 2／20
  assert.equal(draw.canSelect(ev, 'p1'), false, '目前的獎不用選')
  assert.equal(draw.canSelect(ev, 'p4'), true)
  assert.equal(draw.selectPrize(ev, 'nope'), null)
  const p = draw.selectPrize(ev, 'p4') // 頭獎
  assert.equal(p?.id, 'p4')
  assert.equal(draw.current(ev)?.id, 'p4')
  assert.deepEqual(ids(), before, '排列不變')
  assert.equal(ev.resumeId, 'p1')
  const states = () => draw.winnersByPrize(ev).map((w) => w.state)
  assert.deepEqual(states(), ['upcoming', 'upcoming', 'upcoming', 'current', 'upcoming'], '參加獎沒抽滿，還沒完成')
  assert.equal(draw.peekNext(ev)?.id, 'p1', '抽完頭獎回到參加獎')
  draw.drawNext(ev, 1)
  assert.equal(draw.canSelect(ev, 'p4'), false)
  assert.equal(draw.nextPrize(ev)?.id, 'p1')
  assert.equal(ev.resumeId, null)
  assert.deepEqual(states(), ['current', 'upcoming', 'upcoming', 'done', 'upcoming'])
  assert.equal(draw.canSelect(ev, 'p4'), false, '名額滿了不能選')
  assert.equal(draw.selectPrize(ev, 'p4'), null)
  draw.drawNext(ev, 18)
  assert.equal(draw.nextPrize(ev)?.id, 'p2')
  draw.drawNext(ev, 5)
  assert.equal(draw.nextPrize(ev)?.id, 'p3')
  draw.drawNext(ev, 3)
  assert.equal(draw.peekNext(ev)?.id, 'p5', '頭獎抽過了，跳過')
  assert.equal(draw.nextPrize(ev)?.id, 'p5')
  draw.drawNext(ev, 1)
  assert.equal(draw.peekNext(ev), null, '最後一個')
  assert.equal(draw.nextPrize(ev), null)
  assert.equal(draw.progress(ev).done, true)
})

test('selectPrize：換過但沒抽滿的獎可以回去抽；跳出去兩次還是回到最早輪到的獎；回到原本的獎就算回到順序', () => {
  const ev = setup()
  draw.drawNext(ev, 1)
  draw.nextPrize(ev) // 參加獎只抽 1 位就換
  assert.equal(draw.winnersByPrize(ev)[0].state, 'done')
  assert.equal(draw.canSelect(ev, 'p1'), true, '沒抽滿可以回去')
  draw.selectPrize(ev, 'p1')
  assert.equal(draw.winnersByPrize(ev)[0].state, 'current')
  assert.equal(ev.resumeId, 'p2')
  assert.equal(draw.peekNext(ev)?.id, 'p2')

  const ev2 = setup()
  draw.selectPrize(ev2, 'p3')
  draw.selectPrize(ev2, 'p5')
  assert.equal(ev2.resumeId, 'p1', '第二次跳出去不改原本輪到的獎')
  assert.equal(draw.peekNext(ev2)?.id, 'p1')
  draw.selectPrize(ev2, 'p1')
  assert.equal(ev2.resumeId, null, '回到原本輪到的獎')
  assert.equal(draw.peekNext(ev2)?.id, 'p2')
})

test('selectPrize：跳出去時插的加碼獎接在指定的獎後面先抽，再回到原本輪到的獎', () => {
  const ev = setup()
  draw.selectPrize(ev, 'p3') // 二獎
  const bonus = draw.insertBonus(ev, { name: '加碼', quota: 1 })
  assert.equal(draw.peekNext(ev)?.id, bonus.id)
  assert.equal(draw.nextPrize(ev)?.id, bonus.id)
  assert.equal(ev.resumeId, 'p1', '還沒回到原本的順序')
  assert.equal(draw.nextPrize(ev)?.id, 'p1')
  assert.equal(ev.resumeId, null)
})

test('selectPrize：都抽完了還能回去補沒抽滿的獎，抽完就結束；撤銷回到完全一樣的狀態', () => {
  const ev = setup({ prizes: [{ id: 'a', name: 'A', quota: 2 }, { id: 'b', name: 'B', quota: 1 }] })
  draw.drawNext(ev, 1)
  draw.nextPrize(ev)
  draw.drawNext(ev, 1)
  draw.nextPrize(ev)
  assert.equal(draw.progress(ev).done, true)
  assert.equal(draw.canSelect(ev, 'b'), false)
  const before = state(ev)
  assert.equal(draw.selectPrize(ev, 'a')?.id, 'a')
  assert.equal(draw.progress(ev).done, false)
  assert.equal(ev.resumeId, null, '本來就抽完了，沒有要回去的地方')
  const peek = draw.peekUndo(ev)
  assert.equal(peek?.type, 'select')
  assert.equal(peek?.type === 'select' && peek.prize?.id, 'a')
  assert.equal(peek?.type === 'select' && peek.from, null)
  assert.deepEqual(draw.undo(ev), peek)
  assert.deepEqual(state(ev), before)

  draw.selectPrize(ev, 'a')
  draw.drawNext(ev, 1)
  assert.equal(draw.peekNext(ev), null)
  draw.nextPrize(ev)
  assert.equal(draw.progress(ev).done, true)
})

test('舊的存檔沒有 closed、resumeId：目前之前的獎算換過了，可以照常抽、換、撤銷', () => {
  const ev = setup({ prizes: [{ id: 'a', name: 'A', quota: 3 }, { id: 'b', name: 'B', quota: 1 }, { id: 'c', name: 'C', quota: 1 }] })
  draw.drawNext(ev, 1)
  draw.nextPrize(ev)
  const old = JSON.parse(JSON.stringify(ev))
  delete old.closed
  delete old.resumeId
  for (const s of old.undoStack) { delete s.closed; delete s.resumeId }
  assert.equal(draw.isEvent(old), true)
  assert.equal(draw.isEvent({ ...old, closed: [1] }), false)
  assert.equal(draw.isEvent({ ...old, resumeId: 3 }), false)
  assert.deepEqual(draw.winnersByPrize(old).map((w) => w.state), ['done', 'current', 'upcoming'])
  assert.equal(draw.peekNext(old)?.id, 'c')
  draw.selectPrize(old, 'a')
  assert.deepEqual(old.closed, [])
  assert.equal(old.resumeId, 'b')
  draw.undo(old)
  assert.deepEqual(old.closed, ['a'])
  assert.equal(draw.undo(old)?.type, 'next', '舊的撤銷紀錄也能用')
  assert.deepEqual(old.closed, [])
  assert.equal(draw.current(old)?.id, 'a')
})

test('pack、unpack：任何順序的動作存檔再讀回來，每一步撤銷都跟沒存過一樣', () => {
  for (let seed = 1; seed <= 40; seed++) {
    withSource(seeded(seed), () => {
      const ev = setup()
      for (let i = 0; i < 30; i++) {
        const k = int(10)
        const won = ev.records.filter((r) => r.status === 'won')
        if (k < 5) draw.drawNext(ev, 1 + int(3))
        else if (k < 7 && won.length) draw.markAbsent(ev, won[int(won.length)].id, { putBack: int(2) === 1, redraw: int(3) > 0 })
        else if (k === 7) draw.insertBonus(ev, { quota: 1 + int(2) })
        else if (k === 8) draw.undo(ev)
        else draw.nextPrize(ev)
      }
      const saved = JSON.parse(JSON.stringify(draw.pack(ev)))
      assert.equal(draw.isEvent(saved), true)
      assert.deepEqual(saved.undoStack, [], '更早的程式讀到也能用')
      const back = draw.unpack(saved)
      assert.deepEqual(back, JSON.parse(JSON.stringify(ev)), `seed ${seed}`)
      while (draw.canUndo(ev)) {
        assert.deepEqual(draw.undo(back), draw.undo(ev))
        assert.deepEqual(state(back), state(ev))
      }
      assert.equal(draw.canUndo(back), false)
    })
  }
})

test('unpack：以前的存檔（undoStack 裡是整份紀錄）照用；undo 壞掉只丟撤銷，得獎名單留著', () => {
  const ev = setup()
  draw.drawNext(ev, 2)
  draw.drawNext(ev, 1)
  const old = JSON.parse(JSON.stringify(ev))
  assert.deepEqual(draw.unpack(old), old)
  assert.equal(draw.undo(draw.unpack(old))?.type, 'draw')
  const saved = draw.pack(ev)
  for (const undo of [[null], [{}], [{ ...saved.undo[0], count: 99 }], [{ ...saved.undo[0], changed: [[0, null]] }]]) {
    const back = draw.unpack({ ...saved, undo })
    assert.deepEqual(back.undoStack, [])
    assert.equal(back.records.length, 3)
  }
})

test('五千人名單、人人有獎：存檔小於 240 萬字元（Safari 的上限約 260 萬），以前的存法超過 600 萬', () => {
  const people = Array.from({ length: 5000 }, (_, i) => ({ id: `r${i + 1}`, name: `用戶 ${i + 1}`, extra: { 部門: `部門 ${(i % 40) + 1}`, 員編: `E${String(i + 1).padStart(5, '0')}` } }))
  const ev = draw.create({ people, prizes: Array.from({ length: 5 }, (_, i) => ({ name: `獎 ${i + 1}`, quota: 999 })) })
  do { draw.drawNext(ev, 999) } while (draw.nextPrize(ev))
  assert.equal(new Set(ev.records.map((r) => r.personId)).size, 4995)
  assert.ok(JSON.stringify(ev).length > 6_000_000)
  const chars = JSON.stringify(draw.pack(ev, { undoLimit: 20 })).length
  assert.ok(chars < 2_300_000, `${chars}`)
})

test('pack／unpack：退回舊程式接著抽、再換回新程式，撤銷只退最後一步', () => {
  setSource(seeded(11))
  const ev = draw.create({ people: Array.from({ length: 9 }, (_, i) => ({ id: `r${i}`, name: `用戶 ${i}`, extra: {} })), mode: 'list', prizes: [{ id: 'a', name: '獎', quota: 9, color: 'cyan' }] })
  draw.drawNext(ev, 1)
  // 舊程式：讀進來（undoStack 是空的、undo 原樣留著）、再抽一位、整包存回去
  const old = JSON.parse(JSON.stringify(draw.pack(ev)))
  draw.drawNext(old, 1)
  assert.equal(old.undoStack.length, 1)
  const back = draw.unpack(JSON.parse(JSON.stringify(old)))
  assert.equal(back.records.length, 2)
  draw.undo(back)
  assert.equal(back.records.length, 1, '只退掉最後那一位')
  assert.equal(back.records[0].id, ev.records[0].id)
})

test('帳號本來就叫「小明 #2」：標了不放回就抽不到，也不會誤擋「小明」；舊存檔存成筆的 id 照樣認得', () => {
  const p = (/** @type {string} */ key, n = 1) => ({ id: n > 1 ? `${key}#${n}` : key, key, name: key.slice(2), extra: {} })
  /** @type {import('./draw.mjs').PrizeInput[]} */
  const prizes = [{ id: 'a', name: '一', quota: 1, color: 'cyan' }, { id: 'b', name: '二', quota: 1, color: 'cyan' }]
  const start = (/** @type {any[]} */ people) => draw.create({ people, mode: 'comments', prizes, options: { noRepeat: true, absentExcluded: true } })
  const left = (/** @type {import('./draw.mjs').DrawEvent} */ ev) => draw.pool(ev, null).map((x) => x.id)
  for (const who of ['c-小明 #2', 'c-小明#2', 'c-小明']) {
    const ev = start([p('c-小明 #2'), p('c-小明#2'), p('c-小明'), p('c-小華')])
    ev.absentIds.push(who)
    assert.deepEqual(left(ev), ['c-小明 #2', 'c-小明#2', 'c-小明', 'c-小華'].filter((x) => x !== who), who)
  }
  // 同一個人好幾筆：一起擋；舊存檔記的是「c-amy#2」這一筆，也一起擋
  for (const who of ['c-amy', 'c-amy#2']) {
    const ev = start([p('c-amy'), p('c-amy', 2), p('c-bob')])
    ev.absentIds.push(who)
    assert.deepEqual(left(ev), ['c-bob'], who)
  }
})
