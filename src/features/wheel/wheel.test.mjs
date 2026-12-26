// node --test src/features/wheel/wheel.test.mjs：轉盤的純邏輯（原型 test/wheel.test.mjs 的 wheel logic 移植；
// 畫面的部分改成 scripts/e2e/wheel.e2e.mjs）。顯示用的字不在 wheel.mjs，這裡測結構化的回傳值
import { test, afterEach } from 'node:test'
import assert from 'node:assert/strict'
import * as W from './wheel.mjs'
import { resetSource, seeded, setSource } from '../../lib/rng.mjs'
import { csvStringify } from '../../lib/csv.mjs'

afterEach(() => resetSource())

const near = (a, b, eps = 1e-6) => Math.abs(a - b) < eps
/** @returns {import('./wheel.mjs').WheelItem} */
const it = (name, weight, stock = null, extra = {}) => ({ id: `x-${name}`, name, weight, stock, color: 'green', out: false, ...extra })
// 測試用的攤位轉盤（設計稿 Wheel.dc.html 的 5 個獎品：名稱、顏色、權重、庫存）。畫面一打開是空的（站長 2026-12-10 拿掉範例），
// 這份只在測試裡用；指針停在帆布袋，跟設計稿一樣
/** @type {[string, import('../../lib/palette.mjs').ToneKey, number, number | null][]} */
const STALL_ITEMS = [['杯子', 'indigo', 1, 3], ['帆布袋', 'orange', 2, 4], ['貼紙', 'green', 5, 17], ['再轉一次', 'pink', 2, null], ['謝謝參加', 'cyan', 4, null]]
// 紀錄 7 筆：[時, 分, 秒, 第幾個項目, 轉完剩幾份]
const STALL_LOG = [[14, 28, 30, 2, 19], [14, 29, 2, 4, null], [14, 29, 47, 2, 18], [14, 30, 21, 3, null], [14, 30, 55, 4, null], [14, 31, 40, 2, 17], [14, 32, 8, 1, 4]]
const stall = (now = new Date(2027, 0, 15, 15, 0, 0)) => {
  const s = W.emptyState()
  s.items = STALL_ITEMS.map(([name, color, weight, stock]) => W.makeItem(s, name, color, weight, stock))
  s.rot = W.mod360(-W.sectors(W.wheelEntries(s))[1].mid)
  for (const [h, m, sec, index, left] of STALL_LOG) {
    const d = new Date(now.getTime())
    d.setHours(h, m, sec, 0)
    const x = s.items[index]
    s.log.push({ id: W.nextId(s, 'l'), at: d.toISOString(), itemId: x.id, name: x.name, color: x.color, left })
  }
  return s
}
/** 貼上 1 到 n（第一個轉到指針下） */
const numbers = (n) => {
  const s = W.emptyState()
  W.pasteItems(s, W.parseBulk(Array.from({ length: n }, (_, i) => String(i + 1)).join('\n')))
  return s
}
const ZH_CSV = { header: ['第幾轉', '時間', '結果', '剩幾份'], unlimited: '不限' }

test('扇區角度照權重（設計稿：1、2、5、2、4）', () => {
  const secs = W.sectors([it('杯子', 1), it('帆布袋', 2), it('貼紙', 5), it('再轉一次', 2), it('謝謝參加', 4)])
  ;[1, 2, 5, 2, 4].forEach((w, i) => assert.ok(near(secs[i].sweep, w / 14 * 360), `sector ${i}`))
  assert.equal(secs[0].start, 0)
  assert.equal(secs[4].end, 360)
  for (let i = 1; i < secs.length; i++) assert.ok(near(secs[i].start, secs[i - 1].end))
  assert.ok(near(secs[1].mid, 51.428571, 1e-5))
  assert.ok(near(secs[1].sweep, 2 * secs[0].sweep), '權重 2 剛好是權重 1 的兩倍')
  // 不合的權重算 1
  assert.deepEqual(W.sectors([it('a', 0), it('b', 'x'), it('c', 2)]).map((s) => s.weight), [1, 1, 2])
})

test('停下的角度落在選中的扇區裡，一律往前轉，先轉滿整圈', () => {
  const secs = W.sectors([it('a', 1), it('b', 3), it('c', 1), it('d', 7)])
  for (let i = 0; i < 400; i++) {
    const sec = secs[i % secs.length]
    const cur = (i * 37.3) % 720 - 200
    const u = 0.12 + 0.76 * ((i * 0.618) % 1)
    const turns = 5 + (i % 3)
    const t = W.targetRotation(cur, sec, { turns, u })
    assert.ok(t.rot >= cur + 360 * turns - 1e-9, '至少往前轉滿整圈')
    assert.ok(t.rot < cur + 360 * (turns + 1) + 1e-9)
    const a = W.angleUnderPointer(t.rot)
    assert.ok(a >= sec.start - 1e-7 && a <= sec.end + 1e-7, `angle ${a} in [${sec.start}, ${sec.end}]`)
    assert.equal(W.readingAt(secs, t.rot), sec.name)
  }
})

test('pick 先決定結果，照權重，只在還有庫存的項目裡選', () => {
  const items = [it('送完', 50, 0), it('拿掉', 50, null, { out: true }), it('沒名字', 50, null, { name: '  ' }), it('A', 1, 3), it('B', 3)]
  setSource(seeded(7))
  const counts = { A: 0, B: 0 }
  for (let i = 0; i < 8000; i++) {
    const p = W.pick(items)
    assert.ok(p && (p.item.name === 'A' || p.item.name === 'B'), `never ${p?.item.name}`)
    counts[p.item.name]++
    assert.equal(W.activeItems(items)[p.index], p.item, 'index 是在 activeItems 裡的位置')
  }
  const ratio = counts.B / counts.A
  assert.ok(ratio > 2.6 && ratio < 3.4, `B 應該是 A 的 3 倍左右，實際 ${ratio}`)
  assert.equal(W.pick([it('x', 1, 0)]), null)
})

test('startSpin 結果先定、指針會停在那一格；finishSpin 才記錄', () => {
  const s = stall()
  setSource(seeded(3))
  const before = s.log.length
  const plan = W.startSpin(s)
  assert.ok(plan)
  assert.equal(s.log.length, before, '轉完之前不記錄')
  assert.ok(plan.to >= plan.from + 360 * 5, '至少轉 5 圈')
  assert.ok(plan.duration >= W.SPIN_MS && plan.duration < W.SPIN_MS + 700)
  const secs = W.sectors(W.wheelEntries(s))
  assert.equal(secs[plan.index].id, plan.itemId, 'index 對得到扇區')
  assert.equal(W.readingAt(secs, plan.to), W.findItem(s, plan.itemId)?.name)
  const entry = W.finishSpin(s, plan, new Date(2027, 0, 15, 15, 1, 0))
  assert.equal(s.log.length, before + 1)
  assert.equal(entry?.itemId, plan.itemId)
  assert.ok(s.rot >= 0 && s.rot < 360)
  assert.equal(W.readingAt(W.sectors(W.wheelEntries(s)), s.rot), entry?.name, '停下之後指針在結果上')
  // 沒有項目
  assert.equal(W.startSpin(W.emptyState()), null)
})

test('拿掉再轉：先把上一次的結果拿掉再決定', () => {
  const s = W.emptyState()
  W.pasteItems(s, W.parseBulk('是\n否'))
  setSource(seeded(11))
  const p1 = W.startSpin(s)
  W.finishSpin(s, p1, new Date())
  const first = s.last?.itemId
  assert.equal(W.canSpinAgain(s), true)
  const p2 = W.startSpin(s, { removeLast: true })
  assert.ok(p2)
  assert.notEqual(p2.itemId, first, '拿掉的不會再中')
  assert.equal(W.findItem(s, first)?.out, true)
  W.finishSpin(s, p2, new Date())
  assert.equal(W.canSpinAgain(s), false, '只剩一個就不能再拿掉')
})

test('applyResult 扣庫存、記一筆、送完的扇區留到下次轉之前', () => {
  const s = W.emptyState()
  s.items = [W.makeItem(s, '帆布袋', 'orange', 2, 1), W.makeItem(s, '謝謝參加', 'cyan', 4, null)]
  const e1 = W.applyResult(s, s.items[0].id, new Date(2027, 0, 15, 14, 32, 8))
  assert.equal(e1?.left, 0)
  assert.equal(s.items[0].stock, 0)
  assert.equal(W.isActive(s.items[0]), false, '送完就離開轉盤')
  assert.equal(s.ghostId, s.items[0].id, '但下次轉之前還畫成灰色扇區')
  assert.deepEqual(W.wheelEntries(s).map((x) => [x.item.name, x.spent]), [['帆布袋', true], ['謝謝參加', false]])
  assert.deepEqual(W.resultMeta(s.last), { kind: 'left', n: 0 })
  const e2 = W.applyResult(s, s.items[1].id, new Date())
  assert.equal(e2?.left, null)
  assert.equal(s.ghostId, null)
  assert.deepEqual(W.resultMeta(s.last), { kind: 'unlimited' })
  assert.deepEqual(W.logStats(s.log), { count: 2, given: 1 })
  // 抽中自動移除
  s.options.autoRemove = true
  W.applyResult(s, s.items[1].id, new Date())
  assert.equal(s.items[1].out, true)
  assert.equal(s.ghostId, s.items[1].id)
  assert.deepEqual(W.itemsStats(s.items), { count: 2, left: 0, sold: 1, out: 1 })
  assert.equal(W.applyResult(s, 'nope', new Date()), null)
})

test('超過 100 個扇區：不寫字，指針下方顯示指到哪一個', () => {
  const s = numbers(120)
  assert.equal(s.items.length, 120)
  const secs = W.sectors(W.wheelEntries(s))
  assert.equal(W.readingAt(secs, s.rot), '1', '貼上之後第一個在指針下')
  const t = W.targetRotation(0, secs[86], { u: 0.5 })
  assert.equal(W.readingAt(secs, t.rot), '87')
  assert.deepEqual(W.describeWheel(secs, t.rot), { kind: 'many', count: 120, at: '87' })
  assert.equal(W.LABEL_LIMIT, 100)
  assert.deepEqual(W.resultMeta({ itemId: 'x', name: '87', color: 'green', left: null, at: '' }), { kind: 'unlimited' })
})

test('扇區上的字：設計稿的直排、數字正著寫、長字沿半徑、太窄不寫', () => {
  const a = W.labelLayout('帆布袋', 360 / 7)
  assert.equal(a.mode, 'stack')
  if (a.mode === 'stack') {
    assert.deepEqual([a.size, a.y, a.step], [18, -132, 21], '跟設計稿一樣（18 px、y -132、間距 21）')
    assert.deepEqual(a.chars, ['帆', '布', '袋'])
  }
  assert.equal(W.labelLayout('謝謝參加', 360 * 4 / 14).mode, 'stack')
  assert.equal(W.labelLayout('40', 9).mode, 'tangent')
  const long = W.labelLayout('Pepperoni pizza with extra cheese', 30)
  assert.equal(long.mode, 'radial')
  if (long.mode === 'radial') {
    assert.equal(long.truncated, true)
    assert.match(long.text, /…$/)
  }
  assert.equal(W.labelLayout('用戶 A', 0.5).mode, 'none')
  assert.equal(W.labelLayout('', 90).mode, 'none')
  const sizes = W.uniformLabels([W.labelLayout('1', 9), W.labelLayout('40', 9)]).map((l) => (l.mode === 'none' ? 0 : l.size))
  assert.equal(sizes[0], sizes[1], '整個轉盤同一種寫法用同一個字級')
  assert.equal(W.labelsDropped([long]), true)
  assert.equal(W.labelsDropped([a]), false)
})

test('報讀器的說明：從指針那格起順時針列出', () => {
  const s = stall()
  const secs = W.sectors(W.wheelEntries(s))
  assert.deepEqual(W.describeWheel(secs, s.rot), { kind: 'list', count: 5, names: ['帆布袋', '貼紙', '再轉一次', '謝謝參加', '杯子'], more: false, at: '帆布袋' })
  assert.deepEqual(W.describeWheel([], 0), { kind: 'empty' })
  const n40 = numbers(40)
  const d = W.describeWheel(W.sectors(W.wheelEntries(n40)), n40.rot)
  assert.equal(d.kind === 'list' && d.names.length, 30)
  assert.equal(d.kind === 'list' && d.more, true)
})

test('機會的百分比與寫法', () => {
  const s = stall()
  const pct = W.chances(s.items)
  assert.deepEqual(s.items.map((x) => W.chancePct(pct[x.id])), [7, 14, 36, 14, 29].map((n) => ({ kind: 'pct', n })))
  assert.deepEqual(W.chancePct(0), { kind: 'zero' })
  assert.deepEqual(W.chancePct(0.4), { kind: 'tiny' })
})

test('顏色照 v4 的順序，相鄰不同色、最後一個不跟第一個同色', () => {
  assert.deepEqual(W.colorCycle(3), ['green', 'cyan', 'indigo'])
  for (let n = 2; n < 30; n++) {
    const c = W.colorCycle(n)
    assert.notEqual(c[n - 1], c[0], `n = ${n}`)
    for (let i = 1; i < n; i++) assert.notEqual(c[i], c[i - 1])
  }
  const next = W.nextColor([{ color: 'green' }, { color: 'cyan' }])
  assert.ok(next !== 'cyan' && next !== 'green')
  assert.equal(W.nextColor([]), 'green')
})

test('貼上清單：一行一個、頓號、Excel 與 CSV 只讀名稱，一律權重 1、不限份數（站長 2026-12-10「單一權重」）', () => {
  const one = (name) => ({ name, weight: 1, stock: null })
  assert.deepEqual(W.parseBulk('牛肉麵\n水餃\r\n\n便當'), ['牛肉麵', '水餃', '便當'].map(one))
  assert.deepEqual(W.parseBulk('吃飯、睡覺、打東東'), ['吃飯', '睡覺', '打東東'].map(one))
  assert.deepEqual(W.parseBulk('現金 1,000 元\n現金 500 元\n再抽一次'), ['現金 1,000 元', '現金 500 元', '再抽一次'].map(one), '千分位逗號不切')
  assert.deepEqual(W.parseBulk('$1,000\n$500\n$200\n$100'), ['$1,000', '$500', '$200', '$100'].map(one))
  assert.deepEqual(W.parseBulk('NT$1,000\nNT$2,000'), ['NT$1,000', 'NT$2,000'].map(one), '每一行都有逗號')
  assert.deepEqual(W.parseBulk('$1,000,$500,$200'), ['$1,000', '$500', '$200'].map(one), '同一行也用逗號隔開')
  assert.deepEqual(W.parseBulk('現金 1,000 元,2,000 元'), ['現金 1,000 元', '2,000 元'].map(one), '分隔的逗號後面接著金額')
  assert.deepEqual(W.parseBulk('$1,000,2,000 元,5,1,000 元'), ['$1,000', '2,000 元', '5', '1,000 元'].map(one))
  assert.deepEqual(W.parseBulk('獎項\n"$1,000"\n"$2,000"'), ['$1,000', '$2,000'].map(one), 'CSV 有引號：表頭、引號都不上轉盤')
  assert.deepEqual(W.parseBulk('獎項,份數\n"現金 $1,000",1\n安慰獎,5'), ['現金 $1,000', '安慰獎'].map(one))
  assert.deepEqual(W.parseBulk('101,102,103'), ['101', '102', '103'].map(one), '沒有貨幣的字：照樣是三個')
  assert.deepEqual(W.parseBulk('帆布袋, 2, 5\n貼紙, 5, 20\n謝謝參加, 4'), ['帆布袋', '貼紙', '謝謝參加'].map(one), 'CSV 的數字欄不當權重、庫存')
  assert.deepEqual(W.parseBulk('名稱,權重,庫存\n杯子,1,3'), [one('杯子')], '表頭認得出來，不當項目')
  assert.deepEqual(W.parseBulk('座號,姓名\n1,用戶 A\n2,用戶 B'), ['用戶 A', '用戶 B'].map(one), '有「姓名」表頭就讀那一欄')
  assert.deepEqual(W.parseBulk('杯子\t2\t9999999\n貼紙\t5\t3'), ['杯子', '貼紙'].map(one), 'Excel 複製的欄位只讀第一欄')
  assert.deepEqual(W.parseBulk('帆布袋, 2, 5'), ['帆布袋', '2', '5'].map(one), '一行用逗號隔開就是三個項目')
  assert.deepEqual(W.parseBulk('1, 2, 3').map((x) => x.name), ['1', '2', '3'])
  assert.equal(W.parseBulk('x'.repeat(W.MAX_NAME + 5))[0].name.length, W.MAX_NAME)
  assert.deepEqual(W.parseBulk('   '), [])
})

test('貼上清單：像表頭的字也是項目（手機、一年級、業務部門），CSV 只讀名稱，隨手用逗號打好幾行每一格都是項目', () => {
  const names = (t) => W.parseBulk(t).map((x) => x.name)
  assert.deepEqual(names('手機\n耳機\n行動電源'), ['手機', '耳機', '行動電源'], '頭獎是手機，不能被當成表頭吃掉')
  assert.deepEqual(names('手機、耳機、行動電源'), ['手機', '耳機', '行動電源'])
  assert.deepEqual(names('手機'), ['手機'])
  assert.deepEqual(names('一年級\n二年級\n三年級'), ['一年級', '二年級', '三年級'])
  assert.deepEqual(names('業務部門\n研發部門'), ['業務部門', '研發部門'])
  assert.deepEqual(names('A公司,B公司,C公司'), ['A公司', 'B公司', 'C公司'])
  assert.deepEqual(names('牛肉麵, 水餃\n拉麵, 咖哩飯'), ['牛肉麵', '水餃', '拉麵', '咖哩飯'], '逗號後面有空格：隨手打的清單，每一格都是項目')
  assert.deepEqual(names('牛肉麵,水餃\n拉麵,咖哩飯,炒飯'), ['牛肉麵', '水餃', '拉麵', '咖哩飯', '炒飯'], '每行數量不同：也是隨手打的清單')
  assert.deepEqual(names('"Lee, Ann",Sales\n"Wu, Bo",HR'), ['Lee, Ann', 'Wu, Bo'], '引號裡的逗號不算')
  assert.deepEqual(names('"Lee ""Ann, A""",Sales\n"Wu, Bo",HR'), ['Lee "Ann, A"', 'Wu, Bo'], '引號裡還有引號也一樣')
  assert.deepEqual(names('16" 螢幕, 鍵盤\n滑鼠, 24" 螢幕'), ['16" 螢幕', '鍵盤', '滑鼠', '24" 螢幕'], '英吋符號不是 CSV 的引號')
  assert.deepEqual(names('用戶 A,業務部\n用戶 B,行銷部\n用戶 C,業務部'), ['用戶 A', '用戶 B', '用戶 C'], '沒有表頭的 CSV：部門不能上轉盤')
  assert.deepEqual(names('"用戶 A",業務部,台北\n"用戶 B",,台中'), ['用戶 A', '用戶 B'], '有引號、有空格子也一樣')
  assert.deepEqual(names('1,用戶 A,業務部\n2,用戶 B,行銷部'), ['用戶 A', '用戶 B'], '第一欄是座號：讀第一個有字的欄')
  assert.deepEqual(names('用戶 A,業務部'), ['用戶 A', '業務部'], '只有一行還是照逗號切')
  assert.deepEqual(W.readBulk('牛肉麵,水餃\n拉麵,咖哩飯').all?.map((x) => x.name), ['牛肉麵', '水餃', '拉麵', '咖哩飯'], '分不出來：另外給每一格都當項目的樣子')
  for (const t of ['名稱,權重\n杯子,1', '1,用戶 A\n2,用戶 B', '牛肉麵, 水餃\n拉麵, 咖哩飯', '杯子\n貼紙']) assert.equal(W.readBulk(t).all, null, t)
  assert.deepEqual(names('1,2,3\n4,5'), ['1', '2', '3', '4', '5'], '號碼打好幾行、每行數量不同：每個都是項目')
  assert.deepEqual(names('杯子,帆布袋\n貼紙\n謝謝參加'), ['杯子', '帆布袋', '貼紙', '謝謝參加'], '少數幾行有半形逗號也切')
  assert.deepEqual(names('王小明，李大華\n陳小美'), ['王小明', '李大華', '陳小美'])
  assert.deepEqual(names('Name,Team\nUser A,Red\nUser B,Blue'), ['User A', 'User B'], '英文表頭')
  assert.deepEqual(names('座號\t姓名\n1\t用戶 A'), ['用戶 A'], 'Excel 的表頭')
  assert.deepEqual(names('1,用戶 A\n2,用戶 B'), ['用戶 A', '用戶 B'], '沒有表頭：一欄字、一欄數字，讀字那一欄')
  assert.deepEqual(names('用戶 A\t業務部\n用戶 B\t研發部'), ['用戶 A', '用戶 B'], 'Excel 的欄位一律讀第一欄')
  assert.deepEqual(names('1\n2\n3'), ['1', '2', '3'])
  assert.deepEqual(names('權重,庫存\n2,5'), ['2'], '整列都是表頭字也當表頭')
})

test('貼上清單：名字裡的 Windows 造字原樣留著，不會變成逗號（U+E000 是造字的第一個位置，罕見姓名常用）', () => {
  const names = (t) => W.parseBulk(t).map((x) => x.name)
  for (const c of ['\uE000', '\uE001', '\uF8FF']) {
    assert.deepEqual(names(`王${c}明\n陳美玲\n林志豪`), [`王${c}明`, '陳美玲', '林志豪'], '一行一個')
    assert.deepEqual(names(`王${c}明、陳美玲、林志豪`), [`王${c}明`, '陳美玲', '林志豪'], '頓號隔開')
    assert.deepEqual(names(`王${c}明,業務部\n陳美玲,行銷部\n林志豪,業務部`), [`王${c}明`, '陳美玲', '林志豪'], 'CSV')
    assert.deepEqual(names(`"王${c}明"\t1\n"陳美玲"\t1`), [`王${c}明`, '陳美玲'], '引號裡、Excel 的欄位')
    assert.deepEqual(names(`王${c}明 1,000 元\n${c},$2,000`), [`王${c}明 1,000 元`, c, '$2,000'], '同一份清單也有金額')
    assert.deepEqual(W.readBulk(`牛${c}麵,水餃\n拉麵,咖哩飯`).all?.map((x) => x.name), [`牛${c}麵`, '水餃', '拉麵', '咖哩飯'], '每一格都當項目')
  }
})

test('編輯項目的欄位檢查：名稱不能空，權重空白算 1，庫存空白是不限', () => {
  assert.deepEqual(W.checkItemDraft({ name: ' 帆布袋 ', weight: '', stock: '' }), { ok: true, value: { name: '帆布袋', weight: 1, stock: null } })
  assert.deepEqual(W.checkItemDraft({ name: '杯子', weight: 3, stock: '0' }), { ok: true, value: { name: '杯子', weight: 3, stock: 0 } })
  assert.deepEqual(W.checkItemDraft({ name: '  ', weight: '0', stock: '-1' }), { ok: false, errors: { name: true, weight: true, stock: true } })
  assert.deepEqual(W.checkItemDraft({ name: 'x', weight: String(W.MAX_WEIGHT + 1), stock: '1.5' }), { ok: false, errors: { weight: true, stock: true } })
  assert.equal(W.checkItemDraft({ name: 'x'.repeat(W.MAX_NAME + 5), weight: '', stock: '' }).value?.name.length, W.MAX_NAME)
})

test('改項目：新增、修改、刪除、貼上（取代或加在後面）、清空、放回', () => {
  const s = stall()
  const color = W.newItemColor(s)
  assert.notEqual(color, s.items[4].color)
  const added = W.saveItem(s, null, { name: '馬克杯', color, weight: 2, stock: 3 })
  assert.ok(added)
  assert.equal(s.items.length, 6)
  assert.deepEqual([added.name, added.color, added.weight, added.stock], ['馬克杯', color, 2, 3])
  const cup = s.items[0]
  s.ghostId = cup.id
  assert.equal(W.saveItem(s, cup.id, { name: '杯子', color: 'nope', weight: 1, stock: null }), cup)
  assert.deepEqual([cup.color, cup.weight, cup.stock], ['indigo', 1, null], '不認得的顏色不換')
  assert.equal(s.ghostId, null, '改了項目，灰色扇區不留')
  assert.equal(W.saveItem(s, 'nope', { name: 'x', color: 'green', weight: 1, stock: null }), null)
  assert.equal(W.removeItem(s, added.id)?.id, added.id)
  assert.equal(W.removeItem(s, 'nope'), null)
  const r1 = W.pasteItems(s, W.parseBulk('限量杯'))
  assert.deepEqual(r1, { ok: true, added: 1 })
  assert.equal(s.log.length, 7, '紀錄留著')
  assert.equal(s.last, null, '取代之後沒有「這次轉到」')
  W.pasteItems(s, W.parseBulk('A\nB'), { append: true })
  assert.deepEqual(s.items.map((x) => x.name), ['限量杯', 'A', 'B'])
  assert.deepEqual(W.pasteItems(s, []), { ok: false, reason: 'empty', count: 0 })
  const many = Array.from({ length: W.MAX_ITEMS }, (_, i) => ({ name: String(i), weight: 1, stock: null }))
  assert.deepEqual(W.pasteItems(s, many, { append: true }), { ok: false, reason: 'tooMany', count: W.MAX_ITEMS })
  s.items[1].out = true
  s.items[2].out = true
  W.restoreItem(s, s.items[1].id)
  assert.deepEqual(s.items.map((x) => x.out), [false, false, true])
  W.restoreAll(s)
  assert.ok(s.items.every((x) => !x.out))
  W.clearItems(s)
  assert.equal(s.items.length, 0)
  assert.equal(s.log.length, 7, '清空項目不清紀錄')
  assert.equal(W.canSpin(s), false)
  // 空的轉盤貼上（項目欄的大輸入框）：加在後面也一樣，第一個在指針下
  const e = W.emptyState()
  assert.deepEqual(W.pasteItems(e, W.parseBulk('A\nB\nC'), { append: true }), { ok: true, added: 3 })
  assert.equal(W.readingAt(W.sectors(W.wheelEntries(e)), e.rot), 'A')
  assert.equal(new Set(e.items.map((x) => x.id)).size, 3, 'id 不重複')
  assert.deepEqual(W.pasteItems(W.emptyState(), many.concat(many.slice(0, 1))), { ok: false, reason: 'tooMany', count: W.MAX_ITEMS + 1 })
  assert.deepEqual(W.pasteItems(W.emptyState(), many), { ok: true, added: W.MAX_ITEMS }, '剛好 1000 個可以')
})

test('一打開是空的轉盤（站長 2026-12-10 拿掉範例與預設清單）', () => {
  const s = W.emptyState()
  assert.deepEqual(Object.keys(s).sort(), ['ask', 'ghostId', 'items', 'last', 'log', 'options', 'rot', 'seq'])
  assert.equal(W.canSpin(s), false)
  assert.deepEqual(W.describeWheel(W.sectors(W.wheelEntries(s)), s.rot), { kind: 'empty' })
  assert.deepEqual(W.toSaved(s), s, '存的欄位跟狀態一樣')
})

test('對帳的 CSV：表頭由呼叫端給，不限寫字，名稱的公式開頭會被擋', () => {
  const s = stall()
  const rows = W.csvRows(s.log, ZH_CSV)
  assert.deepEqual(rows[0], ['第幾轉', '時間', '結果', '剩幾份'])
  assert.deepEqual(rows[1], [1, '2027-01-15 14:28:30', '貼紙', 19])
  assert.deepEqual(rows[2], [2, '2027-01-15 14:29:02', '謝謝參加', '不限'])
  assert.equal(rows.length, 8)
  s.log.push({ id: 'l99', at: new Date(2027, 0, 15, 15, 0, 0).toISOString(), itemId: 'x', name: '=1+1', color: 'green', left: null })
  assert.match(csvStringify(W.csvRows(s.log, ZH_CSV)), /\r\n8,2027-01-15 15:00:00,'=1\+1,不限$/)
})

test('讀回來的資料逐欄驗', () => {
  assert.equal(W.sanitizeState(null), null)
  assert.equal(W.sanitizeState({ items: 'x', log: [] }), null)
  assert.equal(W.sanitizeState({ items: [], log: {} }), null)
  const s = W.sanitizeState({
    seq: 1,
    items: [{ id: 'i9', name: '杯子', weight: -3, stock: '4', color: 'nope' }, { id: 'i9', name: 7, weight: 5000, stock: null, color: 'cyan', out: 1 }, null],
    log: [{ id: 'l12', at: 'not a date', name: 'x' }, { id: 'l13', at: '2027-01-15T06:32:08.000Z', itemId: 'i9', name: '杯子', left: 3, color: 'red' }],
    last: { itemId: 'i9', name: '杯子', color: 'x', left: 3, at: '2027-01-15T06:32:08.000Z', preset: 'nope', n: 9 },
    rot: 'x', options: { autoRemove: 1, boothHold: false, adv: true }, preset: 'food', numbersN: 1, sample: 'stall', ghostId: 'zz',
  })
  assert.ok(s)
  assert.equal(s.items.length, 2)
  assert.equal(s.items[0].weight, 1)
  assert.equal(s.items[0].stock, 4)
  assert.notEqual(s.items[0].color, 'nope')
  assert.notEqual(s.items[1].id, 'i9', '重複的 id 換掉')
  assert.equal(s.items[1].weight, 999)
  assert.equal(s.items[1].name, '7')
  assert.equal(s.items[1].out, true)
  assert.equal(s.log.length, 1)
  assert.equal(s.log[0].color, 'red')
  assert.equal(s.last?.color, 'blue')
  assert.equal(s.rot, 0)
  assert.deepEqual(Object.keys(s.last ?? {}).sort(), ['at', 'color', 'itemId', 'left', 'name'], '12-10 以前 last 裡的 preset、n 不讀')
  assert.deepEqual(Object.keys(s).sort(), ['ask', 'ghostId', 'items', 'last', 'log', 'options', 'rot', 'seq'], '12-10 以前的 preset、numbersN、sample 不讀')
  assert.equal(s.ghostId, null, '不存在的項目不當灰色扇區')
  assert.deepEqual(s.options, { autoRemove: true }, '舊的 boothHold、adv 不讀')
  assert.ok(s.seq >= 100000, '新 id 不會跟存過的撞')
  // 12-10 以前沒動過的範例（項目名稱跟範例一樣）：項目拿掉，紀錄與選項留著；改過名稱的照舊讀回來
  const at = '2027-01-15T06:32:08.000Z'
  const oldStall = W.sanitizeState({
    sample: 'stall', items: STALL_ITEMS.map(([name, color, weight, stock], i) => ({ id: `i${i + 1}`, name, color, weight, stock })),
    log: [{ id: 'l6', at, itemId: 'i2', name: '帆布袋', color: 'orange', left: 3 }], last: { itemId: 'i2', name: '帆布袋', color: 'orange', left: 3, at },
    rot: 40, ghostId: 'i2', options: { autoRemove: true }, seq: 6,
  })
  assert.deepEqual([oldStall?.items.length, oldStall?.last, oldStall?.ghostId, oldStall?.rot, oldStall?.log.length, oldStall?.options.autoRemove], [0, null, null, 0, 1, true])
  const oldFood = W.sanitizeState({ sample: 'food', preset: 'food', items: [{ id: 'i1', name: '牛肉麵' }, { id: 'i2', name: '水餃' }], log: [] })
  assert.equal(oldFood?.items.length, 0)
  const mine = W.sanitizeState({ sample: 'stall', items: [{ id: 'i1', name: '杯子' }, { id: 'i2', name: '馬克杯' }], log: [] })
  assert.deepEqual(mine?.items.map((x) => x.name), ['杯子', '馬克杯'], '改過名稱的是自己的攤位')
  const chosen = W.sanitizeState({ preset: 'food', items: [{ id: 'i1', name: '牛肉麵' }], log: [] })
  assert.equal(chosen?.items.length, 1, '自己選的預設清單（不是範例）照舊讀回來')
  // 存了再讀回來一樣
  const round = stall()
  assert.deepEqual(W.sanitizeState(JSON.parse(JSON.stringify(W.toSaved(round)))), W.toSaved(round))
})

test('扇區的 path 用設計稿的幾何（正上方起順時針）、減速曲線', () => {
  assert.equal(W.arcPath(0, 90, 100), 'M0 0L0 -100A100 100 0 0 1 100 0Z')
  assert.equal(W.arcPath(-25.714285714, 25.714285714, 172), 'M0 0L-74.63 -154.97A172 172 0 0 1 74.63 -154.97Z')
  assert.match(W.arcPath(0, 270, 50), /A50 50 0 1 1/)
  assert.equal(W.easeOut(0), 0)
  assert.equal(W.easeOut(1), 1)
  assert.equal(W.mod360(-0), 0)
  assert.equal(W.mod360(-90), 270)
  assert.equal(W.mod360(720.5), 0.5)
})

test('右邊那欄還沒回答的存得起來、讀得回來，人數不截；沒有項目就不留', () => {
  const s = W.emptyState(), right = Array.from({ length: W.MAX_ITEMS + 1 }, (_, i) => ({ name: `R${i}`, weight: 1, stock: null }))
  W.pasteItems(s, [{ name: '王小明', weight: 1, stock: null }], { append: false }); s.ask = { right, who: right.map((x) => x.name) }
  assert.deepEqual(W.sanitizeState(W.toSaved(s))?.ask, s.ask)
  assert.equal(W.sanitizeState({ ...W.toSaved(s), items: [] })?.ask, null)
  assert.equal(W.sanitizeState({ ...W.toSaved(s), ask: { right: 1 } })?.ask, null)
  assert.equal(W.sanitizeState({ ...W.toSaved(s), ask: undefined })?.ask, null)
})
