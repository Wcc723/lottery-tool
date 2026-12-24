// node --test src/features/projector/layout.test.mjs：投影畫面的純邏輯（原型 test/host.test.mjs 的 projector lib 那一段）。
// 名單是假的：用戶 A、用戶 B…
import { test, afterEach } from 'node:test'
import assert from 'node:assert/strict'
import * as draw from '../../lib/draw.mjs'
import { resetSource, seeded, setSource } from '../../lib/rng.mjs'
import {
  BATCH_MAX, BATCH_MAX_PORTRAIT, BATCH_MAX_SHORT, BATCH_WITH_LIST, RECENT_MAX, SLOTS_MAX, batchLayout, batchPage, canPickCards, cardGrid, cardStatus, kindAfter, pickAction, primaryFor, recentWinners, screenKind,
  slotItems, slotLayout, splitParen,
} from './layout.mjs'

afterEach(() => resetSource())

const LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'
/** @param {{ n?: number, prizes?: any[] }} [opts] */
function makeEvent(opts = {}) {
  const people = Array.from({ length: opts.n ?? 12 }, (_, i) => ({ id: `r${i + 2}`, name: `用戶 ${LETTERS[i]}`, extra: { 部門: `部門 ${(i % 3) + 1}` } }))
  return draw.create({
    title: '年終抽獎', people, mode: 'list', showLabel: '部門',
    prizes: opts.prizes ?? [{ id: 'a', name: '三獎', quota: 3, color: 'cyan' }, { id: 'b', name: '頭獎', quota: 1, color: 'orange' }],
  })
}

test('slotLayout：格子照 4 欄（直式 2 欄）算寬度，名字放得下；名額太多或不限名額照時間列', () => {
  assert.deepEqual(slotLayout(3), { mode: 'slots', cols: 3, track: 4, size: 'l', max: 3 })
  assert.deepEqual(slotLayout(4), { mode: 'slots', cols: 4, track: 4, size: 'l', max: 4 })
  assert.deepEqual(slotLayout(20), { mode: 'slots', cols: 4, track: 4, size: 'm', max: 20 })
  assert.equal(slotLayout(SLOTS_MAX).mode, 'slots')
  assert.deepEqual(slotLayout(SLOTS_MAX + 1), { mode: 'recent', cols: 4, track: 4, size: 'm', max: RECENT_MAX })
  assert.equal(slotLayout(null).mode, 'recent')
  assert.deepEqual(slotLayout(5, true), { mode: 'slots', cols: 2, track: 2, size: 'm', max: 5 })
  assert.deepEqual(slotLayout(1, true), { mode: 'slots', cols: 1, track: 2, size: 'm', max: 1 })
})

test('cardGrid、batchLayout', () => {
  assert.deepEqual(cardGrid(3), { cols: 3, track: 4 })
  assert.deepEqual(cardGrid(12), { cols: 5, track: 5 })
  assert.deepEqual(cardGrid(5, true), { cols: 2, track: 2 })
  const one = batchLayout(3)
  assert.deepEqual([one.cols, one.rows], [3, 1])
  const many = batchLayout(20)
  assert.deepEqual([many.cols, many.rows, many.mascot], [5, 4, false])
  assert.ok(many.maxU < one.maxU)
  assert.equal(batchLayout(100).rows, 5, `最多 ${BATCH_MAX} 格`)
  assert.equal(batchLayout(3, true).cols, 2)
  assert.equal(batchLayout(1, true).mascot, true)
})

test('batchLayout、batchPage：超過一頁就換頁，每個人剛好出現一次；超過 6 位整個畫面給這一批', () => {
  for (const [portrait, short, max] of /** @type {[boolean, boolean, number][]} */ ([[false, false, BATCH_MAX], [true, false, BATCH_MAX_PORTRAIT], [false, true, BATCH_MAX_SHORT]])) {
    for (const k of [1, 2, 6, 7, 10, 11, 12, 40, 41, 50, 200, 999]) {
      const lay = batchLayout(k, portrait, short)
      assert.ok(lay.size <= max)
      if (short) assert.ok(lay.rows <= 3, '很矮的螢幕最多 3 列')
      assert.ok(lay.cols * lay.rows >= lay.size, '一頁放得下 size 格')
      assert.equal(lay.full, k > BATCH_WITH_LIST)
      const seen = Array.from({ length: lay.pages }, (_, i) => batchPage(k, i, lay)).flatMap(({ from, to }) => Array.from({ length: to - from }, (_, i) => from + i))
      assert.deepEqual(seen, Array.from({ length: k }, (_, i) => i), `${k} 位`)
    }
  }
  const lay = batchLayout(200)
  assert.deepEqual(batchPage(200, 5, lay), { page: 0, from: 0, to: 40 }, '最後一頁之後回到第一頁')
  assert.deepEqual(batchPage(200, -1, lay), { page: 4, from: 160, to: 200 }, '第一頁往前到最後一頁')
})

test('primaryFor、kindAfter、screenKind', () => {
  setSource(seeded(5))
  const ev = makeEvent()
  assert.deepEqual(primaryFor(null, false), { kind: 'start', fresh: true })
  assert.deepEqual(primaryFor(ev, true), { kind: 'draw', fresh: true })
  const recs = draw.drawNext(ev, 1)
  assert.deepEqual(primaryFor(ev, true), { kind: 'draw', fresh: false })
  assert.equal(primaryFor(ev, false).kind, 'start', '主持台關著：先打開')
  assert.equal(kindAfter({ action: 'draw', records: recs }, ev), 'reveal')
  assert.equal(kindAfter({ action: 'draw', records: [] }, ev), null)
  assert.equal(screenKind(ev, 'reveal', false, true), 'reveal')
  assert.equal(screenKind(ev, 'reveal', false, false), 'waiting', '揭曉但這個獎還沒人：等待畫面')
  assert.equal(screenKind(ev, 'waiting', true, true), 'waiting')
  draw.drawNext(ev, 2)
  assert.equal(primaryFor(ev, true).kind, 'next')
  draw.nextPrize(ev)
  assert.equal(kindAfter({ action: 'nextPrize' }, ev), 'waiting')
  assert.equal(kindAfter({ action: 'selectPrize' }, ev), 'waiting')
  assert.equal(kindAfter({ action: 'undo' }, ev), 'waiting')
  draw.drawNext(ev, 1)
  assert.equal(primaryFor(ev, true).kind, 'finish')
  assert.equal(kindAfter({ action: 'insertBonus' }, ev), 'reveal')
  draw.nextPrize(ev)
  assert.equal(primaryFor(ev, true).kind, 'none')
  assert.equal(primaryFor(ev, false).kind, 'none')
  assert.equal(screenKind(ev, 'reveal', false, false), 'done')

  const quick = makeEvent({ n: 1, prizes: [] })
  draw.drawNext(quick, 1)
  assert.equal(primaryFor(quick, true).kind, 'none', '沒設獎項而名單抽完：沒有下一步')
})

test('canPickCards、pickAction（站長 2026-12-03 第二輪「投影模式切換獎項時，不要直接抽」）：還沒開始、還原的進度、開獎中都能點獎項卡換獎', () => {
  const three = [{ id: 'a', name: '三獎', quota: 3, color: 'cyan' }, { id: 'b', name: '二獎', quota: 2, color: 'green' }, { id: 'c', name: '頭獎', quota: 1, color: 'orange' }]
  // 還沒開始：卡片是用現在的設定算的預覽，第一個獎是目前的獎
  const preview = draw.winnersByPrize(makeEvent({ prizes: three }))
  assert.equal(canPickCards(null, false), true)
  assert.equal(pickAction(null, false, preview[0]), 'none', '目前的獎不用換')
  assert.equal(pickAction(null, false, preview[2]), 'start')
  const ev = makeEvent({ prizes: three })
  const w = () => draw.winnersByPrize(ev)
  assert.equal(pickAction(ev, true, w()[1]), 'select')
  assert.equal(pickAction(ev, false, w()[1]), 'resume', '主持台關著（還原的進度）：先打開主持台')
  // 名額滿了的不能選
  setSource(seeded(3))
  draw.selectPrize(ev, 'c')
  draw.drawNext(ev, 1)
  assert.equal(pickAction(ev, true, w()[2]), 'none')
  assert.equal(pickAction(ev, true, w()[0]), 'select')
  // 全部抽完：主持台開著還能回去抽沒抽滿的獎（照 draw.selectPrize），主持台關著就不是按鈕
  draw.nextPrize(ev)
  draw.nextPrize(ev)
  draw.nextPrize(ev)
  assert.equal(draw.progress(ev).done, true)
  assert.equal(canPickCards(ev, true), true)
  assert.equal(canPickCards(ev, false), false)
  assert.equal(pickAction(ev, false, w()[0]), 'none')
  assert.equal(pickAction(ev, true, w()[0]), 'select')
})

test('換獎項只換獎、不抽：停在那個獎的等待畫面，空白鍵是「開始抽」', () => {
  const three = [{ id: 'a', name: '三獎', quota: 3, color: 'cyan' }, { id: 'b', name: '二獎', quota: 2, color: 'green' }, { id: 'c', name: '頭獎', quota: 1, color: 'orange' }]
  // 還沒開始就點「頭獎」：開始這一場（ProjectorScreen 用 session.startEvent），照卡片的位置改抽同一個獎，沒有人被抽出
  const card = draw.winnersByPrize(makeEvent({ prizes: three }))[2]
  assert.equal(pickAction(null, false, card), 'start')
  const ev = makeEvent({ prizes: three })
  assert.equal(draw.selectPrize(ev, ev.prizes[card.index].id)?.name, '頭獎')
  assert.equal(ev.records.length, 0)
  assert.equal(kindAfter({ action: 'selectPrize' }, ev), 'waiting')
  assert.equal(screenKind(ev, 'waiting', false, false), 'waiting')
  assert.deepEqual(primaryFor(ev, true), { kind: 'draw', fresh: true }, '提示是「開始抽」，按了才抽')
  // 開獎中換回抽過一位的獎：一樣停在等待畫面、不抽
  setSource(seeded(9))
  draw.selectPrize(ev, 'a')
  draw.drawNext(ev, 1)
  draw.selectPrize(ev, 'b')
  const before = ev.records.length
  assert.equal(pickAction(ev, true, draw.winnersByPrize(ev)[0]), 'select')
  draw.selectPrize(ev, 'a')
  assert.equal(ev.records.length, before)
  assert.equal(kindAfter({ action: 'selectPrize' }, ev), 'waiting')
  assert.deepEqual(primaryFor(ev, true), { kind: 'draw', fresh: false })
})

test('cardStatus：已完成、進行中、接下來', () => {
  setSource(seeded(9))
  const ev = makeEvent({ prizes: [
    { id: 'a', name: '三獎', quota: 3, color: 'cyan' }, { id: 'b', name: '二獎', quota: 2, color: 'indigo' }, { id: 'c', name: '頭獎', quota: 1, color: 'orange' },
  ] })
  draw.drawNext(ev, 3)
  let w = draw.winnersByPrize(ev)
  assert.equal(cardStatus(w[0]).key, 'currentGoing')
  assert.equal(cardStatus(w[1]).key, 'upcoming')
  draw.nextPrize(ev)
  w = draw.winnersByPrize(ev)
  assert.deepEqual(cardStatus(w[0]), { key: 'doneFull', won: 3, quota: 3, done: true, next: false })
  assert.deepEqual(cardStatus(w[1]), { key: 'currentFresh', won: 0, quota: 2, done: false, next: true })
  draw.drawNext(ev, 1)
  draw.nextPrize(ev)
  assert.equal(cardStatus(draw.winnersByPrize(ev)[1]).key, 'donePartial')
  const quick = makeEvent({ prizes: [] })
  assert.equal(cardStatus(draw.winnersByPrize(quick)[0]).key, 'currentFreshOpen')

  // 二獎抽了一位就改抽頭獎：二獎還沒完成，寫抽了幾位；頭獎抽完，下一步是換回二獎（peekNext）
  const ev2 = makeEvent({ prizes: [
    { id: 'a', name: '三獎', quota: 3, color: 'cyan' }, { id: 'b', name: '二獎', quota: 2, color: 'indigo' }, { id: 'c', name: '頭獎', quota: 1, color: 'orange' },
  ] })
  draw.selectPrize(ev2, 'b')
  draw.drawNext(ev2, 1)
  draw.selectPrize(ev2, 'c')
  w = draw.winnersByPrize(ev2)
  assert.equal(w[1].state, 'upcoming')
  assert.equal(cardStatus(w[1]).key, 'donePartial')
  assert.equal(w[1].selectable, true)
  draw.drawNext(ev2, 1)
  assert.equal(primaryFor(ev2, true).kind, 'next')
  assert.equal(draw.peekNext(ev2)?.id, 'a', '回到原本輪到的三獎')
  assert.equal(draw.winnersByPrize(ev2)[2].selectable, false, '頭獎抽滿了')
})

test('splitParen 把最後的（…）分出來，照 ProjectorWaiting', () => {
  assert.deepEqual(splitParen('特別獎（加碼）'), ['特別獎', '（加碼）'])
  assert.deepEqual(splitParen('Grand prize (bonus)'), ['Grand prize', '(bonus)'])
  assert.deepEqual(splitParen('三獎'), ['三獎', ''])
  assert.deepEqual(splitParen('（加碼）'), ['（加碼）', ''], '只有括號的名字不拆')
  assert.deepEqual(splitParen(null), ['', ''])
})

test('slotItems、recentWinners：滾動中的那幾格是 pending，不在場的不算', () => {
  setSource(seeded(13))
  const ev = makeEvent({ prizes: [{ id: 'a', name: '三獎', quota: 5, color: 'cyan' }] })
  const first = draw.drawNext(ev, 2)
  const rolling = draw.drawNext(ev, 1)
  const res = draw.markAbsent(ev, first[0].id, { putBack: true, redraw: false })
  assert.ok(res)
  const hide = new Set(rolling.map((r) => r.id))
  const items = slotItems(5, draw.recordsOf(ev, 'a'), hide)
  assert.equal(items.length, 5)
  assert.equal(items[first[0].slot - 1].record, null, '不在場、沒人補上：空格')
  assert.equal(items[first[1].slot - 1].record?.id, first[1].id)
  assert.equal(items[rolling[0].slot - 1].pending, true)
  assert.equal(items[rolling[0].slot - 1].record, null)
  assert.deepEqual(recentWinners(draw.recordsOf(ev, 'a'), 10, hide).map((r) => r.id), [first[1].id])
  assert.equal(recentWinners(draw.recordsOf(ev, 'a'), 10).length, 2)
})
