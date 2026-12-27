// node --test src/features/lottery/session.test.mjs：首頁共用狀態的純函式（原型 core.test.mjs 的 LD.session 能不靠 DOM 測的部分）。
// 會動的部分（use-session.ts：事件、保存、主持台開關）由 e2e 測
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import * as draw from '../../lib/draw.mjs'
import { parse } from '../../lib/names.mjs'
import { seeded, withSource } from '../../lib/rng.mjs'
import {
  LIMITS, SAMPLE_SIZE, aheadOf, defaults, drawCount, eventConfig, fromSaved, isHomeMode, mergeSaved, newPrize, otherList, parseList, peopleFor, poolInfo,
  sampleList, samplePrizes, hiddenLabelsFor, shortAfterDraw, showLabelFor, toSaved,
} from './session.mjs'

/** @type {import('./session.mjs').SampleText} */
const ZH = { person: '用戶 {x}', group: '部門 {n}', nameHeader: '姓名', groupHeader: '部門', title: '年終抽獎', prizes: ['參加獎', '三獎', '二獎', '頭獎', '特別獎'] }
const col = (/** @type {number} */ i) => `第 ${i + 1} 欄`
const fresh = () => {
  const setup = defaults(ZH)
  return { setup, parsed: parseList(setup, col) }
}

test('預設值：128 人的假名單（姓名、部門，用戶 C 與用戶 F 各兩個）、五個獎、年終抽獎', () => {
  const { setup, parsed } = fresh()
  assert.equal(setup.title, '年終抽獎')
  assert.equal(parsed.count, SAMPLE_SIZE)
  assert.deepEqual(parsed.columns, ['姓名', '部門'])
  assert.equal(parsed.people[0].name, '用戶 A')
  assert.equal(parsed.people[0].extra['部門'], '部門 1')
  assert.deepEqual(parsed.duplicates.map((d) => d.name).sort(), ['用戶 C', '用戶 F'])
  assert.deepEqual(setup.prizes.map((p) => [p.name, p.quota, p.color]), [
    ['參加獎', 20, 'green'], ['三獎', 5, 'cyan'], ['二獎', 3, 'indigo'], ['頭獎', 1, 'orange'], ['特別獎', 1, 'pink'],
  ])
  assert.deepEqual(setup.options, { noRepeat: true, absentExcluded: false, batch: 'one' })
  assert.deepEqual(setup.range, { from: 1, to: 40, excludeText: '' })
  assert.equal(showLabelFor('list', setup, parsed), '部門')
  assert.deepEqual(poolInfo('list', setup, parsed, []), { count: 128, entries: 128, unit: 'person', valid: true })
  assert.notEqual(defaults(ZH).prizes, setup.prizes, '每次都是新的物件')
  assert.ok(!sampleList(ZH).includes('\r'), '輸入框用 \\n')
})

test('訊息檔裡的範例字：每個有首頁的語系都解析得出 128 人與表頭（Neon 改字時要維持表頭是 names.mjs 認得的字）', () => {
  for (const code of ['zh-tw', 'en']) {
    const read = (/** @type {string} */ f) => JSON.parse(readFileSync(new URL(`../../i18n/messages/${f}/${code}.json`, import.meta.url), 'utf8'))
    const tool = read('tool')
    const home = read('home')
    const s = home.session.sample
    /** @type {import('./session.mjs').SampleText} */
    const text = { person: tool.sample.person, group: tool.sample.group, nameHeader: s.nameHeader, groupHeader: s.groupHeader, title: s.title,
      prizes: [s.prizes.participation, s.prizes.third, s.prizes.second, s.prizes.first, s.prizes.special] }
    const setup = defaults(text)
    const parsed = parseList(setup, col)
    assert.equal(parsed.count, SAMPLE_SIZE, code)
    assert.deepEqual(parsed.header, [s.nameHeader, s.groupHeader], `${code} 的表頭要被認出來`)
    assert.equal(parsed.duplicates.length, 2, code)
    assert.equal(setup.prizes.length, 5, code)
    assert.ok(setup.prizes.every((p) => p.name), code)
  }
})

test('people 與 poolInfo 跟著模式：號碼跳過、留言每則各算、範圍太大回空的', () => {
  const { setup, parsed } = fresh()
  setup.range = { from: 1, to: 40, excludeText: '7, 23' }
  assert.equal(peopleFor('numbers', setup, parsed, []).length, 38)
  assert.deepEqual(poolInfo('numbers', setup, parsed, []), { count: 38, entries: 38, unit: 'number', valid: true })
  const comments = [{ id: 'c-a', name: '@user_a', extra: {} }, { id: 'c-a#2', name: '@user_a', extra: {} }, { id: 'c-b', name: '@user_b', extra: {} }]
  assert.equal(peopleFor('comments', setup, parsed, comments).length, 3)
  assert.deepEqual(poolInfo('comments', setup, parsed, comments), { count: 2, entries: 3, unit: 'person', valid: true })
  setup.options.noRepeat = false
  assert.equal(poolInfo('comments', setup, parsed, comments).count, 3, '關掉不重複得獎時算筆數')
  setup.range = { from: 1, to: 999999, excludeText: '' }
  assert.equal(peopleFor('numbers', setup, parsed, []).length, 0, '範圍太大不丟錯，回空的')
  assert.equal(poolInfo('numbers', setup, parsed, []).valid, false)
  setup.range = { from: '５', to: 1, excludeText: '' }
  assert.deepEqual(poolInfo('numbers', setup, parsed, []), { count: 0, entries: 0, unit: 'number', valid: false })
  assert.equal(isHomeMode('numbers'), true)
  assert.equal(isHomeMode('wheel'), false)
})

test('showLabel：指定的欄、空字串不顯示、只有名單模式有', () => {
  const { setup, parsed } = fresh()
  setup.listOptions.showCol = ''
  assert.equal(showLabelFor('list', setup, parsed), null)
  setup.listOptions.showCol = '不存在'
  assert.equal(showLabelFor('list', setup, parsed), '部門')
  assert.equal(showLabelFor('numbers', setup, parsed), null)
})

test('eventConfig：名單有表頭時 nameLabel 是表頭的字；號碼的 unit 是 number；事件裡沒有顯示用的字', () => {
  const { setup, parsed } = fresh()
  const list = draw.create(eventConfig('list', setup, parsed, []))
  assert.equal(list.nameLabel, '姓名')
  assert.equal(list.unit, 'person')
  assert.equal(list.mode, 'list')
  assert.equal(list.showLabel, '部門')
  assert.equal(list.people.length, 128)
  assert.equal(list.prizes.length, 5)
  const nums = draw.create(eventConfig('numbers', setup, parsed, []))
  assert.equal(nums.unit, 'number')
  assert.equal(nums.nameLabel, null)
  assert.equal(nums.showLabel, null)
  setup.listText = '用戶 A\n用戶 B'
  assert.equal(eventConfig('list', setup, parseList(setup, col), []).nameLabel, null, '沒有表頭')
  setup.prizes = []
  assert.equal(draw.create(eventConfig('list', setup, parseList(setup, col), [])).prizes[0].implicit, true)
})

test('drawCount：一次一位、這個獎剩下的全部、沒設獎項用 quickCount、抽完是 0', () => {
  const { setup, parsed } = fresh()
  assert.equal(drawCount(null, setup), 1)
  const ev = withSource(seeded(1), () => {
    const e = draw.create(eventConfig('list', setup, parsed, []))
    draw.drawNext(e, 1)
    return e
  })
  assert.equal(drawCount(ev, setup), 1)
  setup.options.batch = 'all'
  assert.equal(drawCount(ev, setup), 19)
  setup.prizes = []
  setup.quickCount = 3
  const quick = draw.create(eventConfig('list', setup, parsed, []))
  assert.equal(drawCount(quick, setup), 3)
  const one = draw.create({ people: [{ id: 'a', name: 'A', extra: {} }], prizes: [{ name: 'X', quota: 1 }] })
  draw.drawNext(one, 1); draw.nextPrize(one)
  assert.equal(drawCount(one, setup), 0)
})

test('shortAfterDraw：名單不夠抽才算，獎滿了不算', () => {
  const ev = draw.create({ people: [{ id: 'a', name: 'A', extra: {} }, { id: 'b', name: 'B', extra: {} }, { id: 'c', name: 'C', extra: {} }], prizes: [{ name: 'X', quota: 5 }] })
  assert.equal(shortAfterDraw(ev, 2, draw.drawNext(ev, 2).length), false)
  assert.equal(shortAfterDraw(ev, 2, draw.drawNext(ev, 2).length), true)
  const full = draw.create({ people: [{ id: 'a', name: 'A', extra: {} }, { id: 'b', name: 'B', extra: {} }], prizes: [{ name: 'X', quota: 1 }] })
  draw.drawNext(full, 1)
  assert.equal(shortAfterDraw(full, 1, draw.drawNext(full, 1).length), false)
})

test('newPrize：名稱重複接數字、下一個顏色、id 不重複', () => {
  const prizes = samplePrizes(['參加獎', '三獎'])
  const p = newPrize(prizes, { name: '三獎' })
  assert.deepEqual(p, { id: 'p3', name: '三獎 2', quota: 1, color: 'indigo' })
  const q = newPrize([...prizes, p, { ...p, id: 'p4', name: '三獎 3' }], { name: '三獎', quota: 5000 })
  assert.equal(q.name, '三獎 4')
  assert.equal(q.id, 'p5')
  assert.equal(q.quota, LIMITS.quota)
})

test('保存與還原：來回一樣，事件的撤銷紀錄只留 20 步', () => {
  const { setup, parsed } = fresh()
  setup.title = '春酒'
  setup.options.batch = 'all'
  const ev = draw.create(eventConfig('list', setup, parsed, []))
  while (draw.drawNext(ev, 1).length) { /* 參加獎 20 位 */ }
  draw.nextPrize(ev)
  for (let i = 0; i < 4; i++) draw.drawNext(ev, 1)
  const saved = JSON.parse(JSON.stringify(toSaved(setup, ev)))
  assert.equal(saved.event.undo.length, 20)
  assert.equal(ev.undoStack.length, 25, '原本的事件不動')
  const back = fromSaved(saved, defaults(ZH))
  assert.ok(back)
  assert.deepEqual(back.setup, setup)
  assert.equal(back.event?.records.length, 24)
  assert.deepEqual(back.event?.undoStack, JSON.parse(JSON.stringify(ev.undoStack.slice(-20))), '重新整理以前的 20 步都能撤銷')
  assert.equal(back.event?.index, 1)
  assert.equal(draw.isEvent(back.event), true)
  assert.equal(fromSaved(JSON.parse(JSON.stringify(toSaved(setup, null))), defaults(ZH))?.event, null)
})

test('還原時不合的欄位用預設值，不是物件回 null，壞掉的事件丟掉', () => {
  const base = defaults(ZH)
  assert.equal(fromSaved(null, base), null)
  assert.equal(fromSaved('x', base), null)
  assert.equal(fromSaved({ event: null }, base), null, '沒有 setup')
  const r = fromSaved({
    setup: {
      title: 42, listText: 'x'.repeat(LIMITS.listText + 1), quickCount: 'abc',
      listOptions: { nameCol: -1, header: 'maybe', showCol: '', sides: 'left' },
      range: { from: { bad: 1 }, to: '５０', excludeText: 7 },
      prizes: [{ id: 'a', name: '頭獎', quota: 0, color: 'gold' }, null, { name: 3 }, { id: 'a', name: '二獎', quota: '2', color: 'red' }],
      options: { noRepeat: 'no', absentExcluded: true, batch: 'many' },
    },
    event: { v: 1, unit: '人' },
  }, base)
  assert.ok(r)
  assert.equal(r.setup.title, '年終抽獎')
  assert.equal(r.setup.listText, base.listText)
  assert.equal(r.setup.quickCount, 1)
  assert.deepEqual(r.setup.listOptions, { nameCol: null, header: 'auto', showCol: '', sides: 'auto' })
  assert.deepEqual(r.setup.range, { from: 1, to: '５０', excludeText: '' })
  assert.deepEqual(r.setup.prizes, [{ id: 'a', name: '頭獎', quota: 1, color: 'green' }, { id: 'a-2', name: '二獎', quota: 2, color: 'red' }])
  assert.deepEqual(r.setup.options, { noRepeat: true, absentExcluded: true, batch: 'one' })
  assert.equal(r.event, null)
  const many = (/** @type {number} */ n) => fromSaved({ setup: { prizes: Array.from({ length: n }, (_, i) => ({ id: `p${i}`, name: `獎 ${i + 1}`, quota: 1 })) } }, base)?.setup.prizes.map((p) => p.name)
  assert.deepEqual([many(101)?.length, many(101)?.at(-1)], [101, '獎 101'], '超過 100 項也讀得回來，不會變回範例的獎項')
  assert.equal(fromSaved({ setup: { prizes: [{ name: 'x'.repeat(300) }] } }, base)?.setup.prizes[0].name.length, LIMITS.prizeName, '名稱太長是截短，不是整項不見')
  assert.equal(many(LIMITS.prizes + 1)?.length, LIMITS.prizes, '真的太多只留前面的，不整份丟掉')
})

test('排除號碼超過 1 萬字元：重新整理讀得回來，可以抽的一樣多', () => {
  const excludeText = Array.from({ length: 2500 }, (_, i) => i + 1).join(',')
  assert.ok(excludeText.length > 10_000)
  const setup = { ...defaults(ZH), mode: 'numbers', range: { from: 1, to: 5000, excludeText } }
  const back = fromSaved(JSON.parse(JSON.stringify(toSaved(setup, null))), defaults(ZH)).setup
  assert.ok(back.range.excludeText === excludeText)
  const people = peopleFor('numbers', back, { people: [] }, []).map((p) => Number(p.name))
  assert.deepEqual([people.length, Math.min(...people)], [2500, 2501])
})

test('排除的區間合計超過 10 萬個：該跳過的一個都不在名單裡，畫面的個數一樣', () => {
  const setup = { ...defaults(ZH), range: { from: 150000, to: 160000, excludeText: '1-155000' } }
  const people = peopleFor('numbers', setup, { people: [] }, []).map((p) => Number(p.name))
  assert.deepEqual([people.length, Math.min(...people), Math.max(...people)], [5000, 155001, 160000])
  assert.equal(poolInfo('numbers', setup, { count: 0 }, []).count, 5000)
  assert.equal(poolInfo('numbers', { ...setup, range: { ...setup.range, from: 1 } }, { count: 0 }, []).valid, false)
})

test('範例名單也能整份照原型流程抽：一場、撤銷、名字都不是真名', () => {
  const { setup, parsed } = fresh()
  const ev = withSource(seeded(9), () => {
    const e = draw.create(eventConfig('list', setup, parsed, []))
    draw.drawNext(e, 20)
    return e
  })
  assert.ok(ev.records.every((r) => /^用戶 [A-Z]+$/.test(r.name)))
  assert.equal(parse(sampleList(ZH)).count, 128)
})

test('兩個分頁都改過：得獎人多的、後來重開的那一場留著，沒抽過的不蓋掉抽過的', () => {
  const ev = (/** @type {number} */ n, at = '2026-12-25T10:00:00.000Z') => /** @type {any} */ ({ createdAt: at, records: Array(n).fill({}) })
  const later = '2026-12-25T11:00:00.000Z'
  assert.equal(aheadOf(ev(2), ev(1)), true); assert.equal(aheadOf(ev(1), ev(1)), false); assert.equal(aheadOf(ev(1), ev(2)), false)
  assert.equal(aheadOf(ev(1), null), true); assert.equal(aheadOf(ev(1), ev(0, later)), true); assert.equal(aheadOf(null, ev(1)), false); assert.equal(aheadOf(ev(0, later), ev(1)), false)
  assert.equal(aheadOf(ev(1, later), ev(3)), true, '那邊是後來重開的'); assert.equal(aheadOf(ev(3), ev(1, later)), false, '這裡是後來重開的')
})

test('兩個分頁合成一份：只有一邊改過的用改過的那一邊，撤銷、不在場、換獎也算', () => {
  const at = '2026-12-25T10:00:00.000Z'
  /** @param {number} n @param {Record<string, unknown>} [more] */
  const ev = (n, more = {}) => ({ createdAt: at, records: Array.from({ length: n }, (_, i) => ({ id: `d${i}`, status: 'won' })), index: 0, ...more })
  /** @param {unknown} event @param {Record<string, unknown>} [setup] */
  const one = (event, setup = {}) => /** @type {any} */ ({ setup: { title: '尾牙', listText: '甲\n乙', listOptions: { nameCol: null }, prizes: [1], ...setup }, event, tabs: 1 })
  const base = one(ev(2))
  const merged = (/** @type {any} */ mine, /** @type {any} */ theirs) => mergeSaved(mine, theirs, base)
  assert.equal(merged(one(ev(2), { title: '春酒' }), one(ev(1))).event?.records.length, 1, '那邊撤銷了：這裡只改標題，不把撤掉的人寫回去')
  assert.equal(merged(one(ev(2), { title: '春酒' }), one(ev(1))).setup.title, '春酒')
  assert.equal(merged(one(ev(2)), one(ev(2, { index: 1 }))).event?.index, 1, '那邊換獎了，筆數一樣也要跟')
  assert.equal(merged(one(ev(1)), one(ev(2), { title: '春酒' })).event?.records.length, 1, '這裡撤銷、那邊只改標題')
  assert.equal(merged(one(ev(2)), one(null)).event, null, '那邊清掉了')
  assert.equal(merged(one(ev(3)), one(ev(4))).event?.records.length, 4, '兩邊都抽了：留人多的')
  const both = merged(one(ev(2), { title: '春酒' }), one(ev(2), { listText: '丙\t1', listOptions: { nameCol: 1 } })).setup
  assert.deepEqual([both.title, both.listText, both.listOptions.nameCol], ['春酒', '丙\t1', 1], '改的不是同一格：兩邊都留')
  const list = merged(one(ev(2), { listText: '丁' }), one(ev(2), { listOptions: { nameCol: 1 } })).setup
  assert.deepEqual([list.listText, list.listOptions.nameCol], ['丁', null], '名單和抽哪一欄是一組')
  const show = merged(one(ev(2), { listOptions: { nameCol: null, showCol: -1 } }), one(ev(2), { listText: '甲\n乙\n丙' })).setup
  assert.deepEqual([show.listText, show.listOptions.showCol], ['甲\n乙\n丙', -1], '這裡只改投影顯示哪一欄：那邊新加的人要在')
  const r = (/** @type {Record<string, unknown>} */ x) => one(ev(2), { range: { from: 1, to: 40, skip: '', ...x } })
  assert.deepEqual(mergeSaved(r({ to: 100 }), r({ skip: '5' }), r({})).setup.range, { from: 1, to: 100, skip: '5' }, '一邊改上限、一邊填排除號碼：排除的不能又抽得到')
  const old = one(ev(1)); delete old.tabs
  assert.equal(merged(one(ev(2)), old).event?.records.length, 2, '換版前就開著的分頁寫進舊的：不收')
  assert.deepEqual(mergeSaved({ ...one(ev(2)), extra: { a: 1 } }, { ...one(ev(2)), extra: { a: 2 } }, { ...base, extra: { a: 1 } }).extra, { a: 2 })
})

test('2026-12-30 電話預設不上大螢幕：輪到下一個不是個資的欄；自己選過的照舊；匯出的名單照樣有', () => {
  const run = (/** @type {string} */ listText, /** @type {string | null} */ showCol = null) => {
    const setup = defaults(ZH)
    Object.assign(setup, { listText }); setup.listOptions.showCol = showCol
    const parsed = parseList(setup, col)
    return { setup, parsed, got: [showLabelFor('list', setup, parsed), hiddenLabelsFor('list', setup, parsed)] }
  }
  const two = '姓名\t電話\n王小明\t0912345678\n林志豪\t0922345678', bare = '王小明\t0912345678\n林志豪\t0922345678', three = '姓名\t電話\t部門\n王小明\t0912345678\t業務部\n林志豪\t0922345678\t研發部'
  assert.deepEqual([run(two).got, run(bare).got, run(three).got], [[null, ['電話']], [null, ['第 2 欄']], ['部門', ['電話']]])
  assert.deepEqual([run(two, '電話').got, run(three, '電話').got, run(two, '').got], [['電話', []], ['電話', []], [null, []]])
  assert.deepEqual(run('姓名\t部門\t電話\n王小明\t業務部\t0912345678').got, ['部門', []], '本來就輪不到電話的，不用多寫一行')
  const { setup, parsed } = run(two), ev = draw.create(eventConfig('list', setup, parsed, []))
  assert.deepEqual([ev.showLabel, ev.people[0].extra], [null, { 電話: '0912345678' }])
  // 以前開始、照預設顯示電話的場次：接著抽就不再顯示。自己選的照舊
  const back = (/** @type {string | null} */ showCol, /** @type {string} */ showLabel, shown = {}) => fromSaved({ setup: { ...setup, listOptions: { ...setup.listOptions, showCol } }, event: { ...draw.pack(ev), showLabel, ...shown } }, defaults(ZH))?.event?.showLabel
  assert.deepEqual([back(null, '電話'), back('電話', '電話')], [null, '電話'])
  assert.equal(back(null, '電話', { shown: 1 }), '電話', '這一版開始的場次，會顯示電話的都是自己選的：之後換了名單、重新整理也照舊')
  assert.equal(toSaved(setup, ev).event?.shown, 1)
  // 舊版接著抽再存：記號跟著場次，還在
  const kept = draw.pack(draw.unpack({ ...draw.pack(ev), showLabel: '電話', shown: 1 }))
  assert.equal(fromSaved({ setup, event: kept }, defaults(ZH))?.event?.showLabel, '電話')
  // 舊分頁照預設顯示著電話、又多抽一位；這邊同時在設定選了電話（是給下一場的）：這一場還是不顯示
  const picked = { ...setup, listOptions: { ...setup.listOptions, showCol: '電話' } }, old = { ...draw.pack(ev), showLabel: '電話' }
  const more = { ...old, records: [{ id: 'r1' }] }
  assert.equal(mergeSaved(toSaved(picked, ev), /** @type {any} */ ({ setup, event: more, tabs: 1 }), /** @type {any} */ ({ setup, event: old, tabs: 1 })).event?.showLabel, null)
  const dept = draw.create({ ...eventConfig('list', setup, run(three).parsed, []), showLabel: '部門' })
  assert.equal(fromSaved({ setup, event: draw.pack(dept) }, defaults(ZH))?.event?.showLabel, '部門')
})

test('2026-12-27 電話藏起來以後，旁邊不會換成薪資、眷屬、別人的名字；部門、班級、工號照樣放', () => {
  const show = (/** @type {string} */ head, /** @type {string[]} */ cells, /** @type {string | null} */ showCol = null) => {
    const setup = defaults(ZH), names = ['王小明', '林志豪'], phones = ['0912345678', '0922345678']
    setup.listText = `${head}\n${names.map((n, i) => `${n}\t${phones[i]}\t${cells[i]}`).join('\n')}`; setup.listOptions.showCol = showCol
    const parsed = parseList(setup, col)
    return [showLabelFor('list', setup, parsed), hiddenLabelsFor('list', setup, parsed)]
  }
  for (const [label, ...cells] of [['薪資', '52000', '61000'], ['眷屬', '李小華', '陳美玲'], ['緊急聯絡人', '李小華', '陳美玲'], ['部門主管', '李小華', '陳美玲'], ['備註', '吃素', '會晚到'], ['Salary', '52000', '61000'],
    ['同組', '小美、小華', '阿德'], ['加班', '有', '沒有'], ['薪資組', '52000', '61000'], ['編號', '1234', '0922345111'], ['部門', '業務部', 'a@b.com']]) {
    assert.deepEqual(show(`姓名\t電話\t${label}`, cells), [null, ['電話']], label)
    assert.deepEqual(show(`姓名\t電話\t${label}`, cells, label), [label, []], `${label}：自己選的照他選的`)
  }
  for (const label of ['部門', '服務單位', '組別', '班級', '桌號', '工號', '員工編號', 'Department', 'Employee ID']) assert.deepEqual(show(`姓名\t電話\t${label}`, ['A01', 'B02']), [label, ['電話']], label)
  // 第一欄本來就不是個資的，跟以前一樣，不看欄名
  const setup = defaults(ZH); setup.listText = '姓名\t備註\t電話\n王小明\t吃素\t0912345678\n林志豪\t會晚到\t0922345678'
  assert.equal(showLabelFor('list', setup, parseList(setup, col)), '備註')
})

test('2026-12-30 兩個分頁：一邊選投影加電話，另一邊整份換成別的名單，新名單照預設不顯示；只改幾個人的照他選的', () => {
  const at = (/** @type {string} */ listText, /** @type {string | null} */ showCol) => { const setup = defaults(ZH); Object.assign(setup, { listText }); setup.listOptions.showCol = showCol; return toSaved(setup, null) }
  const A = '姓名\t電話\n王小明\t0912345678\n林志豪\t0922345678', B = '姓名\t電話\n陳美玲\t0933345678\n張雅婷\t0944345678', base = at(A, null)
  assert.equal(mergeSaved(at(A, '電話'), at(B, null), base).setup.listOptions.showCol, null)
  assert.equal(mergeSaved(at(B, null), at(A, '電話'), base).setup.listOptions.showCol, null)
  assert.equal(mergeSaved(at(A, '電話'), at(`${A}\n吳淑芬\t0955345678`, null), base).setup.listOptions.showCol, '電話')
})

test('2026-12-30 換了一批人：沒有欄名時第一位也要算；只改一行、只加人的不算', () => {
  const A = '王小明\t0912345678\n林志豪\t0922345678\n陳美玲\t0933345678', head = '姓名\t電話\n'
  assert.equal(otherList(A, '張雅婷\t0944345678\n吳淑芬\t0955345678\n陳美玲\t0933345678'), true)
  assert.equal(otherList(head + A, `${head}張雅婷\t0944345678\n吳淑芬\t0955345678`), true)
  assert.equal(otherList(head + A, head + A.replace('王小明', '王曉明')), false)
  assert.equal(otherList(`${head}王小明\t0912345678`, `${head}王曉明\t0912345678`), false)
  assert.equal(otherList(A, `${A}\n張雅婷\t0944345678\n吳淑芬\t0955345678`), false)
})

test('2026-12-30 兩個分頁：一邊撤銷，另一邊讀回來再存、又改了名單：撤銷的人不能被寫回來', () => {
  const setup = defaults(ZH); setup.listText = '姓名\t電話\n王小明\t0912345678\n林志豪\t0922345678\n陳美玲\t0933345678'
  const json = (/** @type {any} */ x) => JSON.parse(JSON.stringify(x))
  const event = draw.create(eventConfig('list', setup, parseList(setup, col), []))
  draw.drawNext(event, 1); draw.drawNext(event, 1)
  const base = json(toSaved(setup, event)), other = fromSaved(base, defaults(ZH))
  assert.ok(other?.event)
  // 另一邊只是讀回來再存，內容一模一樣：連順序都要一樣，不然會被當成改過
  assert.equal(JSON.stringify(toSaved(setup, other.event).event), JSON.stringify(base.event))
  draw.undo(event)
  const more = { ...setup, listText: `${setup.listText}\n吳淑芬\t0955345678` }
  const out = mergeSaved(json(toSaved(more, other.event)), json(toSaved(setup, event)), base)
  assert.deepEqual([out.event?.records.length, out.setup.listText], [1, more.listText])
  // 記號放在別的位置的存檔也一樣
  const moved = (/** @type {any} */ d) => { const { shown, ...rest } = d.event; return { ...d, event: { ...rest, shown } } }
  assert.equal(mergeSaved(json(toSaved(more, other.event)), moved(json(toSaved(setup, event))), moved(base)).event?.records.length, 1)
})
