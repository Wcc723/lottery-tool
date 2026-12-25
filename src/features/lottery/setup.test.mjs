// node --test src/features/lottery/setup.test.mjs：首頁設定畫面的純函式（原型 main.test.mjs 的 lib 測試，範例名字換成用戶 A…）。
// 畫面上的操作（貼上、匯入、拖曳、開始抽獎、手機分頁）由 scripts/e2e/lottery.e2e.mjs 測
import { test } from 'node:test'
import assert from 'node:assert/strict'
import * as draw from '../../lib/draw.mjs'
import { MAX_RANGE, parse } from '../../lib/names.mjs'
import { defaults, parseList, showLabelFor } from './session.mjs'
import {
  DUP_LIMIT, MAX_PICK, canAdjustColumns, clampInt, columnNote, commentsSamplePrizes, dropIndex,
  eventLive, groupsWithRecords, isSamplePrizes, listSwapped, newList, oldEvent, phoneBar, preview, prizeSummary, quotaTotal, rangeInfo, reorder, resultMeta,
  sameName, setupStale, shiftOf, skippedRows, tileStatus, validate,
} from './setup.mjs'

/** @type {import('./session.mjs').SampleText} */
const ZH = { person: '用戶 {x}', group: '部門 {n}', nameHeader: '姓名', groupHeader: '部門', title: '年終抽獎', prizes: ['參加獎', '三獎', '二獎', '頭獎', '特別獎'] }
const col = (/** @type {number} */ i) => `第 ${i + 1} 欄`
const fresh = () => {
  const setup = defaults(ZH)
  const parsed = parseList(setup, col)
  return { setup, parsed, show: showLabelFor('list', setup, parsed) }
}
const nameOf = (/** @type {{ name: string }} */ p) => p.name || '未命名獎項'

test('clampInt 與 quotaTotal', () => {
  assert.equal(clampInt('7', 1, 99), 7)
  assert.equal(clampInt(0, 1, 99), 1)
  assert.equal(clampInt(500, 1, 99), 99)
  assert.equal(clampInt('abc', 1, 99), 1)
  assert.equal(quotaTotal([{ quota: 20 }, { quota: '5' }, { quota: null }, { quota: -3 }]), 25)
})

test('prizeSummary：沒獎項、可重複、剩幾位、名額比名單多', () => {
  const prizes = defaults(ZH).prizes
  assert.deepEqual(prizeSummary({ prizes: [], pool: 128, noRepeat: true, quickCount: 3 }), { kind: 'none', pick: 3 })
  assert.deepEqual(prizeSummary({ prizes: [], pool: 128, noRepeat: true, quickCount: 500 }), { kind: 'none', pick: MAX_PICK })
  assert.deepEqual(prizeSummary({ prizes, pool: 128, noRepeat: true, quickCount: 1 }), { kind: 'left', n: 5, total: 30, pool: 128, left: 98 })
  assert.deepEqual(prizeSummary({ prizes, pool: 128, noRepeat: false, quickCount: 1 }), { kind: 'repeat', n: 5, total: 30, pool: 128 })
  assert.deepEqual(prizeSummary({ prizes, pool: 20, noRepeat: true, quickCount: 1 }), { kind: 'over', n: 5, total: 30, pool: 20, over: 10 })
  assert.deepEqual(prizeSummary({ prizes, pool: 30, noRepeat: true, quickCount: 1 }), { kind: 'left', n: 5, total: 30, pool: 30, left: 0 })
})

test('columnNote、canAdjustColumns：範例兩欄、一行一位、只有表頭一欄', () => {
  const { parsed, show } = fresh()
  assert.deepEqual(columnNote(parsed, show), { kind: 'columns', cols: 2, name: '姓名', show: '部門' })
  assert.deepEqual(columnNote(parsed, null), { kind: 'columns', cols: 2, name: '姓名', show: null })
  assert.ok(canAdjustColumns(parsed))
  const lines = parse('用戶 A\n用戶 B', { defaultLabel: col })
  assert.equal(columnNote(lines, null), null)
  assert.ok(!canAdjustColumns(lines))
  const withHeader = parse('姓名\n用戶 A\n用戶 B', { defaultLabel: col })
  assert.deepEqual(columnNote(withHeader, null), { kind: 'header', name: '姓名' })
  assert.ok(canAdjustColumns(withHeader))
  assert.equal(columnNote(parse('', { defaultLabel: col }), null), null)
  assert.equal(columnNote(null, null), null)
})

test('sameName：範例的用戶 C、用戶 F，超過五組時標 more', () => {
  const { parsed, show } = fresh()
  const s = sameName(parsed.duplicates, show)
  assert.ok(s)
  assert.equal(s.count, 2)
  assert.deepEqual([...s.names].sort(), ['用戶 C', '用戶 F'])
  assert.equal(s.more, false)
  assert.equal(s.show, '部門')
  assert.equal(sameName([], show), null)
  const many = Array.from({ length: DUP_LIMIT + 2 }, (_, i) => ({ name: `用戶 ${i}`, count: 2 }))
  const m = sameName(many, null)
  assert.ok(m)
  assert.equal(m.names.length, DUP_LIMIT)
  assert.equal(m.more, true)
  assert.equal(m.show, null)
  assert.deepEqual(preview([1, 2, 3], 2), { shown: [1, 2], more: true })
})

test('rangeInfo：正常、跳過、範圍外、各種錯誤', () => {
  const ok = rangeInfo({ from: 1, to: 40, excludeText: '7, 23, 50' })
  assert.equal(ok.valid, true)
  assert.equal(ok.count, 38)
  assert.deepEqual(ok.skipped, [7, 23])
  assert.equal(ok.outside, 1)
  assert.equal(ok.error, null)
  assert.equal(rangeInfo({ from: '1', to: '40', excludeText: '20-25' }).count, 34)
  assert.equal(rangeInfo({ from: '１', to: '５', excludeText: '' }).count, 5, '全形數字也收')
  assert.equal(rangeInfo({ from: '', to: 40, excludeText: '' }).error, 'missing')
  assert.equal(rangeInfo({ from: 10, to: 1, excludeText: '' }).error, 'order')
  assert.equal(rangeInfo({ from: 1, to: MAX_RANGE + 1, excludeText: '' }).error, 'tooMany')
  assert.equal(rangeInfo({ from: 1, to: MAX_RANGE, excludeText: '' }).valid, true)
  const all = rangeInfo({ from: 1, to: 3, excludeText: '1-3' })
  assert.equal(all.error, 'allSkipped')
  assert.equal(all.count, 0)
  assert.equal(rangeInfo(null).error, 'missing')
  const wide = rangeInfo({ from: 150000, to: 160000, excludeText: '1-155000' })
  assert.deepEqual([wide.count, wide.skipped.length, wide.outside], [5000, 5001, 149999], '排除的區間合計超過 10 萬個也照算')
})

test('validate：號碼錯誤、空名單、留言、名額不對、沒獎項是 quick', () => {
  const prizes = defaults(ZH).prizes
  assert.deepEqual(validate({ mode: 'numbers', count: 0, rangeError: 'order', prizes }), { ok: false, field: 'range', key: 'numbers.errors.order' })
  assert.deepEqual(validate({ mode: 'numbers', count: 0, rangeError: null, prizes }), { ok: false, field: 'range', key: 'draw.errors.numbersEmpty' })
  assert.deepEqual(validate({ mode: 'list', count: 0, rangeError: null, prizes }), { ok: false, field: 'list', key: 'draw.errors.listEmpty' })
  assert.deepEqual(validate({ mode: 'comments', count: 0, rangeError: null, prizes }), { ok: false, field: 'comments', key: 'draw.errors.commentsEmpty' })
  assert.deepEqual(validate({ mode: 'list', count: 5, rangeError: null, prizes: [] }), { ok: true, quick: true })
  assert.deepEqual(validate({ mode: 'list', count: 5, rangeError: null, prizes }), { ok: true, quick: false })
  assert.deepEqual(validate({ mode: 'list', count: 5, rangeError: null, prizes: [{ quota: 3 }, { quota: 0 }] }),
    { ok: false, field: 'prizes', key: 'draw.errors.quota', prize: 1 })
  assert.equal(validate({ mode: 'list', count: 5, rangeError: 'order', prizes }).ok, true, '號碼的錯誤只在號碼模式算')
})

test('reorder、dropIndex、shiftOf', () => {
  assert.deepEqual(reorder(['a', 'b', 'c', 'd'], 0, 2), ['b', 'c', 'a', 'd'])
  assert.deepEqual(reorder(['a', 'b', 'c', 'd'], 3, 0), ['d', 'a', 'b', 'c'])
  assert.deepEqual(reorder(['a', 'b'], 1, 9), ['a', 'b'])
  assert.deepEqual(reorder(['a', 'b'], 5, 0), ['a', 'b'])
  const mids = [30, 90, 150, 210]
  assert.equal(dropIndex(mids, 0, 30), 0)
  assert.equal(dropIndex(mids, 0, 160), 2)
  assert.equal(dropIndex(mids, 3, 10), 0)
  assert.equal(dropIndex(mids, 1, 400), 3)
  assert.deepEqual([0, 1, 2, 3].map((i) => shiftOf(i, 0, 2)), [0, -1, -1, 0])
  assert.deepEqual([0, 1, 2, 3].map((i) => shiftOf(i, 3, 1)), [0, 1, 1, 0])
  assert.deepEqual([0, 1, 2, 3].map((i) => shiftOf(i, 1, 1)), [0, 0, 0, 0])
})

test('範例獎項：留言抽獎頁是得獎者 3、備取 2；isSamplePrizes 名稱、名額、顏色都沒改才算', () => {
  const sample = defaults(ZH).prizes
  const comments = commentsSamplePrizes(['得獎者', '備取'])
  assert.deepEqual(comments.map((p) => [p.name, p.quota, p.color]), [['得獎者', 3, 'green'], ['備取', 2, 'cyan']])
  assert.equal(isSamplePrizes(sample.map((p) => ({ ...p })), sample), true)
  assert.equal(isSamplePrizes(comments, sample), false)
  const mine = sample.map((p, i) => (i === 0 ? { ...p, quota: 21 } : p))
  assert.equal(isSamplePrizes(mine, sample), false)
  assert.equal(isSamplePrizes([], sample), false)
})

test('newList：整份換掉才重新判斷欄位，改一行、加一行、刪一行都不算', () => {
  const list = '王小明\t業務部\n李小華\t研發部\n陳大文\t人資部'
  assert.equal(newList(list, ''), true)
  assert.equal(newList(list, '張三\t總公司\n李四\t分公司'), true)
  assert.equal(newList(list, `${list}\n林小美\t業務部`), false, '後面加一行')
  assert.equal(newList(list, `林小美\t業務部\n${list}`), false, '前面加一行')
  assert.equal(newList(list, list.replace('李小華', '李曉華')), false, '改中間')
  assert.equal(newList(list, list.replace('王小明', '王曉明')), false, '改第一行')
  assert.equal(newList(list, `${list}\n`), false, '結尾多一個換行')
  assert.equal(newList('101\t王小明', '101\t王小美'), false, '只有一行：改一個字不能把選好的欄位清掉')
})

test('skippedRows：沒算進名單的列要讓人看得到', () => {
  const s = (/** @type {string} */ text) => skippedRows(parse(text))
  assert.deepEqual(skippedRows(null), { titles: null, header: null })
  assert.deepEqual(s('姓名\t部門\n王小明\t業務部'), { titles: null, header: null })
  assert.deepEqual(s('員工\t所屬部門\n王小明\t業務部'), { titles: null, header: null })
  assert.deepEqual(s('2026 尾牙名單\t\n姓名\t部門\n王小明\t業務部').titles, { n: 1, names: ['2026 尾牙名單'], more: false })
  assert.equal(s('張淑\t單位\n李小華\t工廠').header, '張淑', '第一列當成標題、可是沒有名字欄：寫出來讓人看')
})

test('setupStale：名稱、名額、不重複、名單上的人改了才算', () => {
  const { setup, parsed } = fresh()
  const ev = draw.create({ title: setup.title, people: parsed.people, prizes: setup.prizes, options: setup.options, mode: 'list' })
  assert.equal(setupStale(ev, setup, 'list', parsed.people), false)
  assert.equal(setupStale(null, setup, 'list', []), false)
  assert.equal(setupStale(ev, { ...setup, title: '春酒' }, 'list', parsed.people), false, '只改活動名稱：接著開獎時直接換，不用問')
  assert.equal(setupStale(ev, { ...setup, options: { ...setup.options, noRepeat: false } }, 'list', parsed.people), true)
  assert.equal(setupStale(ev, setup, 'numbers', parsed.people), true)
  assert.equal(setupStale(ev, setup, 'list', parsed.people.slice(1)), true)
  const renamed = { ...setup, prizes: setup.prizes.map((p, i) => (i === 1 ? { ...p, name: ' 三獎 ' } : p)) }
  assert.equal(setupStale(ev, renamed, 'list', parsed.people), false, '前後空白不算改')
  const quota = { ...setup, prizes: setup.prizes.map((p, i) => (i === 1 ? { ...p, quota: 6 } : p)) }
  assert.equal(setupStale(ev, quota, 'list', parsed.people), true)
  draw.insertBonus(ev, { name: '加碼' })
  assert.equal(setupStale(ev, setup, 'list', parsed.people), false, '開獎中插的加碼獎不算')
  // 換掉一位、人數沒變：以前只比人數，不會提醒
  const [first, ...rest] = parsed.people
  assert.equal(setupStale(ev, setup, 'list', [{ ...first, name: '新來的人' }, ...rest]), true, '換掉一個人')
  assert.equal(setupStale(ev, setup, 'list', [{ ...first, extra: { 部門: '別的部門' } }, ...rest]), true, '改了部門')
  assert.equal(setupStale(ev, setup, 'list', parsed.people.map((p, k) => ({ ...p, id: `r${k + 9}` }))), false, '列號不同不算')
})

test('oldEvent：舊的那一場接著開、重開、先問', () => {
  const { setup, parsed } = fresh()
  const make = () => draw.create({ title: setup.title, people: parsed.people, prizes: setup.prizes, options: setup.options, mode: 'list' })
  const own = [{ id: 'r1', name: '真員工', extra: {} }]
  const ev = make()
  assert.equal(oldEvent(null, false, false, own), 'keep')
  assert.equal(oldEvent(ev, false, true, parsed.people), 'keep', '沒改過')
  assert.equal(oldEvent(ev, true, false, own), 'replace', '看過範例的投影、還沒抽，換成自己的名單')
  assert.equal(oldEvent(ev, true, true, parsed.people), 'replace', '名單都是範例、只改了獎項')
  draw.drawNext(ev, 1)
  assert.equal(oldEvent(ev, true, false, own), 'ask', '抽過人了')
  draw.undo(ev)
  assert.equal(oldEvent(ev, true, false, own), 'replace', '撤銷到一筆都沒有')
  const mine = draw.create({ title: setup.title, people: own, prizes: setup.prizes, options: setup.options, mode: 'comments' })
  assert.equal(oldEvent(mine, true, true, parsed.people), 'keep', '自己的留言不存檔，重新整理後框裡是範例：不能拿範例蓋掉自己的')
  draw.drawNext(mine, 1)
  assert.equal(oldEvent(mine, true, true, parsed.people), 'keep')
})

test('listSwapped：整份換成另一批人才算，加人、拿掉人、改錯字不算', () => {
  const of = (/** @type {string} */ s) => s.split(' ').filter(Boolean).map((name) => ({ name }))
  const old = of('甲 乙 丙 丁 戊 己')
  for (const [now, want, why] of /** @type {[string, boolean, string][]} */ ([
    ['子 丑 寅 卯', true, '全部換掉'], ['甲 子 丑 寅 卯 辰', true, '只有一個人剛好也在'], ['甲 乙 丙 丁 戊 己', false, '沒改'], ['己 戊 丁 丙 乙 甲', false, '只換順序'],
    ['甲 乙 丙 丁 戊 己 庚 辛 壬 癸 子 丑 寅 卯', false, '加了很多人'], ['甲 乙', false, '拿掉四個人'], ['甲 乙 丙丙 丁 戊 己', false, '改一個錯字'], ['甲 乙 丙 子 丑 寅', false, '換掉一半：不確定，照舊不問'], ['', false, '清空了'],
  ])) assert.equal(listSwapped(old, of(now)), want, why)
  assert.equal(listSwapped(of('甲 甲 甲 甲'), of('甲 乙 丙 丁')), true, '同名的一個只對一個')
  const big = Array.from({ length: 100000 }, (_, i) => ({ name: `員工${i}` }))
  assert.equal(listSwapped(big, big.map((p) => ({ name: `來賓${p.name}` }))), true)
})

/** @param {Partial<Parameters<typeof phoneBar>[0]>} over */
const bar = (over = {}) => {
  const { setup } = fresh()
  return phoneBar({
    event: null, hostOpen: false, prizes: setup.prizes, quickCount: 1, count: 128, mode: 'list',
    validation: { ok: true, quick: false }, batch: 'one', stale: false, ...over,
  }, nameOf)
}

test('phoneBar：還沒開始（有獎項、沒獎項、號碼、空名單）', () => {
  const a = bar()
  assert.equal(a.action, 'start')
  assert.equal(a.tone, 'green')
  assert.deepEqual(a.name, { key: 'prizePlan', params: { prize: '參加獎', quota: 20 } })
  assert.deepEqual(a.sub, { key: 'current', params: { i: 1, n: 5 } })
  assert.deepEqual(a.count, { key: 'left', unit: 'person', n: 128 })
  const b = bar({ prizes: [], quickCount: 3, mode: 'numbers', count: 40 })
  assert.equal(b.dashed, true)
  assert.deepEqual(b.name, { key: 'quick.number', params: { n: 3 } })
  assert.deepEqual(b.count, { key: 'left', unit: 'number', n: 40 })
  const c = bar({ count: 0, validation: { ok: false, field: 'list', key: 'draw.errors.listEmpty' } })
  assert.equal(c.disabled, true)
  assert.equal(c.why, 'draw.errors.listEmpty')
  assert.deepEqual(c.count, { key: 'pool', unit: 'person', n: 0 })
})

test('phoneBar：開獎中（抽下一位、一次抽完、換下一個獎、最後一個、繼續開獎、全部抽完）', () => {
  const { setup, parsed } = fresh()
  const ev = draw.create({ title: 't', people: parsed.people.slice(0, 30), prizes: [{ name: '三獎', quota: 2, color: 'cyan' }, { name: '頭獎', quota: 1, color: 'orange' }], mode: 'list' })
  assert.equal(bar({ event: ev, hostOpen: true }).action, 'draw')
  assert.deepEqual(bar({ event: ev, hostOpen: true }).label, { key: 'drawOne' })
  assert.deepEqual(bar({ event: ev, hostOpen: true, batch: 'all' }).label, { key: 'drawBatch', params: { n: 2 } })
  assert.deepEqual(bar({ event: ev, hostOpen: true }).name, { key: 'prizeLive', params: { prize: '三獎', won: 0, quota: 2 } })
  draw.drawNext(ev, 2)
  const full = bar({ event: ev, hostOpen: true })
  assert.equal(full.action, 'next')
  assert.deepEqual(full.sub, { key: 'full' })
  const cont = bar({ event: ev, hostOpen: false, stale: true })
  assert.equal(cont.action, 'continue')
  assert.equal(cont.stale, true)
  draw.nextPrize(ev)
  draw.drawNext(ev, 1)
  assert.equal(bar({ event: ev, hostOpen: true }).action, 'end', '最後一個獎抽滿了')
  draw.nextPrize(ev)
  const done = bar({ event: ev, hostOpen: true })
  assert.equal(done.action, 'end')
  assert.deepEqual(done.name, { key: 'allDone' })
  assert.deepEqual(done.sub, { key: 'doneSub', params: { prizes: 2, n: 3 } })
  assert.equal(bar({ event: ev, hostOpen: false }).action, 'start', '抽完了、主持台關著：重新開始')
  void setup
})

test('phoneBar：沒設獎項的一場（抽 N 人、名單抽光了）與號碼不夠抽', () => {
  const { parsed } = fresh()
  const quick = draw.create({ people: parsed.people.slice(0, 3), prizes: [], mode: 'list' })
  const q = bar({ event: quick, hostOpen: true, prizes: [], quickCount: 2 })
  assert.equal(q.dashed, true)
  assert.deepEqual(q.label, { key: 'drawQuick.person', params: { n: 2 } })
  draw.drawNext(quick, 3)
  const used = bar({ event: quick, hostOpen: true, prizes: [] })
  assert.equal(used.action, 'end')
  assert.deepEqual(used.sub, { key: 'used.list' })
  draw.nextPrize(quick)
  const quickDone = bar({ event: quick, hostOpen: true, prizes: [] })
  assert.equal(quickDone.action, 'end')
  assert.deepEqual(quickDone.name, { key: 'allDoneQuick' }, '沒設獎項：不寫「All prizes drawn」')
  assert.deepEqual(quickDone.sub, { key: 'doneSubQuick', params: { n: 3 } }, '沒設獎項：不寫「1 個獎項」')
  const nums = draw.create({ people: [{ id: 'n1', name: '1', extra: {} }], prizes: [{ name: '獎', quota: 3 }, { name: '大獎', quota: 1 }], unit: 'number', mode: 'numbers' })
  draw.drawNext(nums, 1)
  const short = bar({ event: nums, hostOpen: true, mode: 'numbers' })
  assert.deepEqual(short.sub, { key: 'short.numbers' })
  assert.equal(short.action, 'next')
  assert.equal(short.count.unit, 'number')
})

test('resultMeta 與 tileStatus', () => {
  const { setup, parsed } = fresh()
  assert.deepEqual(resultMeta(null, setup.prizes), { key: 'quota', won: 0, total: 30 })
  assert.deepEqual(resultMeta(null, []), { key: 'none' })
  const ev = draw.create({ people: parsed.people, prizes: [{ name: 'A', quota: 2 }, { name: 'B', quota: 3 }], mode: 'list' })
  draw.drawNext(ev, 2)
  assert.deepEqual(resultMeta(draw.progress(ev), setup.prizes), { key: 'quota', won: 2, total: 5 })
  const groups = draw.winnersByPrize(ev)
  assert.equal(tileStatus(groups[0], false).key, 'full')
  draw.nextPrize(ev)
  draw.drawNext(ev, 1)
  const g2 = draw.winnersByPrize(ev)
  assert.deepEqual(tileStatus(g2[1], false), { key: 'current', won: 1, quota: 3, current: true })
  draw.nextPrize(ev)
  assert.equal(tileStatus(draw.winnersByPrize(ev)[1], true).key, 'short')
  const quick = draw.create({ people: parsed.people, prizes: [] })
  draw.drawNext(quick, 2)
  assert.deepEqual(resultMeta(draw.progress(quick), []), { key: 'count', won: 2 })
  assert.equal(tileStatus(draw.winnersByPrize(quick)[0], false).key, 'implicit')
  assert.equal(groupsWithRecords(ev).length, 2)
  assert.equal(eventLive(ev), false)
  assert.equal(eventLive(quick), true)
  assert.equal(eventLive(null), false)
})
