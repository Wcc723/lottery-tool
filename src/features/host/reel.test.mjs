// node --test src/features/host/reel.test.mjs：主持控制台的純邏輯（原型 test/host.test.mjs 的 host lib 那一段，改成回結構化資料）。
// 名單是假的：用戶 A、用戶 B…，部門 1 到 3
import { test, afterEach } from 'node:test'
import assert from 'node:assert/strict'
import * as draw from '../../lib/draw.mjs'
import { resetSource, seeded, setSource } from '../../lib/rng.mjs'
import {
  absentNoteKey, bonusQuota, bumpQuota, canGoNext, HOST_ROLL, lastBatch, lastPutBack, poolKind, primaryState,
  progressInfo, reelStrip, revealInfo, rollPlan, shortNotice, skippedSlots, unitOf, visualLength,
} from './reel.mjs'

afterEach(() => resetSource())

const LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'
/** @param {{ n?: number, prizes?: any[], unit?: 'person' | 'number', mode?: 'list' | 'numbers' | 'comments' }} [opts] */
function makeEvent(opts = {}) {
  const people = Array.from({ length: opts.n ?? 12 }, (_, i) => ({ id: `r${i + 2}`, name: `用戶 ${LETTERS[i]}`, extra: { 部門: `部門 ${(i % 3) + 1}` } }))
  return draw.create({
    title: '年終抽獎',
    people,
    prizes: opts.prizes ?? [{ id: 'a', name: '三獎', quota: 3, color: 'cyan' }, { id: 'b', name: '頭獎', quota: 1, color: 'orange' }],
    unit: opts.unit ?? 'person',
    mode: opts.mode ?? 'list',
    showLabel: '部門',
  })
}

test('progressInfo：有獎項、沒設獎項、都抽完了', () => {
  setSource(seeded(3))
  const ev = makeEvent()
  draw.drawNext(ev, 2)
  const p = progressInfo(ev)
  assert.equal(p.kind, 'prize')
  if (p.kind !== 'prize') return
  assert.deepEqual([p.index, p.count, p.prize.name, p.won, p.quota, p.left, p.unit], [1, 2, '三獎', 2, 3, 10, 'person'])
  draw.nextPrize(ev); draw.nextPrize(ev)
  assert.deepEqual(progressInfo(ev), { kind: 'done', prizeCount: 2, totalWon: 2, onlyImplicit: false })
  const quick = makeEvent({ prizes: [], unit: 'number', mode: 'numbers' })
  draw.drawNext(quick, 3)
  assert.deepEqual(progressInfo(quick), { kind: 'quick', won: 3, left: 9, unit: 'number' })
  draw.nextPrize(quick)
  assert.deepEqual(progressInfo(quick), { kind: 'done', prizeCount: 1, totalWon: 3, onlyImplicit: true }, '沒設獎項抽完了：只寫共抽出幾名')
})

test('primaryState：抽、獎滿或名單不夠換下一個、最後一個收尾、沒設獎項抽完、全部抽完', () => {
  const ev = makeEvent()
  assert.deepEqual(primaryState(ev, 1), { kind: 'draw', count: 1, short: false, next: null })
  assert.equal(primaryState(ev, 10).count, 3, '不超過剩下的名額')
  draw.drawNext(ev, 3)
  const next = primaryState(ev, 1)
  assert.equal(next.kind, 'next')
  assert.equal(next.next?.name, '頭獎')
  assert.equal(next.short, false)
  assert.equal(canGoNext(ev), true)
  draw.nextPrize(ev)
  assert.equal(canGoNext(ev), false, '最後一個獎由「結束並看結果」收尾')
  draw.drawNext(ev, 1)
  assert.equal(primaryState(ev, 1).kind, 'finish')
  draw.nextPrize(ev)
  assert.equal(primaryState(ev, 0).kind, 'done')

  const short = makeEvent({ n: 2, prizes: [{ id: 'a', name: '三獎', quota: 5, color: 'cyan' }, { id: 'b', name: '頭獎', quota: 1, color: 'orange' }] })
  draw.drawNext(short, 5)
  const s = primaryState(short, 1)
  assert.equal(s.kind, 'next')
  assert.equal(s.short, true)
  assert.deepEqual(shortNotice(short, 1), { kind: 'next', pool: 'person', prize: short.prizes[0], remaining: 3 })

  const quick = makeEvent({ n: 1, prizes: [], unit: 'number', mode: 'numbers' })
  assert.equal(primaryState(quick, 1).kind, 'draw')
  draw.drawNext(quick, 1)
  assert.equal(primaryState(quick, 1).kind, 'empty')
  assert.equal(shortNotice(quick, 1)?.pool, 'number')
  assert.equal(shortNotice(makeEvent(), 1), null, '夠抽時沒有提醒')
})

test('poolKind、unitOf：名單、號碼、留言', () => {
  assert.deepEqual([poolKind({ mode: 'numbers', unit: 'number' }), poolKind({ mode: 'comments', unit: 'person' }), poolKind({ mode: 'list', unit: 'person' })], ['number', 'account', 'person'])
  assert.deepEqual([unitOf({ unit: 'number' }), unitOf({ unit: 'person' })], ['number', 'person'])
})

test('skippedSlots：換下一個獎時還空著、而且還有人可抽的名額', () => {
  const ev = makeEvent()
  draw.drawNext(ev, 1)
  assert.equal(skippedSlots(ev), 2)
  draw.drawNext(ev, 2)
  assert.equal(skippedSlots(ev), 0, '滿了')
  const short = makeEvent({ n: 1, prizes: [{ id: 'a', name: '三獎', quota: 3, color: 'cyan' }] })
  draw.drawNext(short, 1)
  assert.equal(skippedSlots(short), 0, '沒人可抽就不提醒')
})

test('reelStrip 停在得獎者，前面的名字相鄰不重複', () => {
  setSource(seeded(7))
  const names = ['用戶 A', '用戶 B', '用戶 C', '用戶 D', '用戶 E']
  const strip = reelStrip(names, '用戶 E', 16)
  assert.equal(strip.length, 16)
  assert.equal(strip[15], '用戶 E')
  assert.ok(strip.slice(0, 15).every((n) => n !== '用戶 E'))
  for (let i = 1; i < 15; i++) assert.notEqual(strip[i], strip[i - 1])
  assert.deepEqual(reelStrip(['用戶 E'], '用戶 E', 10), ['用戶 E'])
  assert.deepEqual(reelStrip(names, '用戶 A', 1), ['用戶 A'])
})

test('rollPlan：一個一個錯開，最後一條停下再加尾巴', () => {
  assert.deepEqual(rollPlan(1, HOST_ROLL), { ms: 1800, delays: [120], total: 120 + 1800 + 160 })
  const many = rollPlan(3, HOST_ROLL)
  assert.equal(many.ms, 1500)
  assert.deepEqual(many.delays, [120, 210, 300])
  assert.equal(many.total, 300 + 1500 + 160)
  assert.equal(rollPlan(40, HOST_ROLL).delays.at(-1), 120 + 900, '錯開有上限')
})

test('visualLength：中文一個字 1，拉丁字母比較窄，含字距', () => {
  assert.equal(visualLength('用戶甲'), 3)
  assert.equal(visualLength('用戶甲', 0.06), 3.18)
  assert.ok(visualLength('User Alpha') < 'User Alpha'.length)
  assert.ok(visualLength('User Alpha') > 5)
  assert.equal(visualLength(''), 1)
  assert.equal(visualLength(null), 1)
})

test('lastBatch、absentNoteKey、revealInfo', () => {
  setSource(seeded(11))
  const ev = makeEvent({ prizes: [{ id: 'a', name: '三獎', quota: 5, color: 'cyan' }] })
  draw.drawNext(ev, 1)
  const batch = draw.drawNext(ev, 3)
  assert.deepEqual(lastBatch(ev, 'a').map((r) => r.id).sort(), batch.map((r) => r.id).sort())
  assert.deepEqual(lastBatch(ev, 'a').map((r) => r.slot), [2, 3, 4])
  const many = revealInfo(ev, batch)
  assert.equal(many.kind, 'many')
  assert.equal(many.count, 3)
  assert.equal(many.prize?.name, '三獎')

  const res = draw.markAbsent(ev, batch[0].id, { putBack: false })
  assert.ok(res && res.replacement)
  if (!res || !res.replacement) return
  assert.deepEqual(lastBatch(ev, 'a').map((r) => r.id), [res.replacement.id])
  assert.equal(absentNoteKey(res.absent), 'keptOutReplaced')
  assert.equal(absentNoteKey({ putBack: true }), 'putBackAlone')
  const rep = revealInfo(ev, [res.replacement], res.absent.name)
  assert.equal(rep.kind, 'replacement')
  assert.equal(rep.absent, res.absent.name)
  assert.deepEqual(rep.people, [{ name: res.replacement.name, extra: res.replacement.extra.部門 }])
  const one = revealInfo(ev, [res.replacement])
  assert.equal(one.kind, 'one')
  assert.equal(one.slot, res.replacement.slot)
  assert.equal(revealInfo(ev, []).kind, 'none')

  const quick = makeEvent({ prizes: [] })
  assert.equal(revealInfo(quick, draw.drawNext(quick, 1)).kind, 'quick')
})

test('primaryState、canGoNext：改抽別的獎之後，抽完換回原本輪到的獎', () => {
  const ev = makeEvent({ prizes: [
    { id: 'a', name: '參加獎', quota: 2, color: 'green' }, { id: 'b', name: '三獎', quota: 1, color: 'cyan' }, { id: 'c', name: '頭獎', quota: 1, color: 'orange' },
  ] })
  draw.selectPrize(ev, 'c')
  draw.drawNext(ev, 1)
  const st = primaryState(ev, 1)
  assert.equal(st.kind, 'next')
  assert.equal(st.next?.id, 'a', '回到參加獎，不是排在頭獎後面的')
  assert.equal(canGoNext(ev), true)
  draw.nextPrize(ev)
  draw.drawNext(ev, 2)
  assert.equal(primaryState(ev, 1).next?.id, 'b')
  draw.nextPrize(ev)
  draw.drawNext(ev, 1)
  assert.equal(canGoNext(ev), false, '頭獎抽過了，三獎是最後一個')
  assert.equal(primaryState(ev, 1).kind, 'finish')
})

test('bonusQuota、bumpQuota：1 到 999 的整數', () => {
  assert.equal(bonusQuota('3'), 3)
  assert.equal(bonusQuota(' 12 '), 12)
  for (const bad of ['0', '1000', '1.5', '-2', '', 'abc', null]) assert.equal(bonusQuota(bad), null, String(bad))
  assert.equal(bumpQuota('1', -1), 1)
  assert.equal(bumpQuota('998', 5), 999)
  assert.equal(bumpQuota('x', 1), 2)
})

test('不在場的預設：同一場照上一次選的，第一次照設定；看操作順序，不看時間', () => {
  const ev = (/** @type {any[]} */ log, absentExcluded = false) => /** @type {any} */ ({ log, options: { absentExcluded } })
  assert.equal(lastPutBack(ev([])), true); assert.equal(lastPutBack(ev([], true)), false)
  const out = { type: 'absent', at: '2026-12-25T10:05:00.000Z', putBack: false }, back = { type: 'absent', at: '2026-12-25T10:00:00.000Z', putBack: true }
  assert.equal(lastPutBack(ev([out, { type: 'draw' }])), false, '上一位選了不放回')
  assert.equal(lastPutBack(ev([out, back, { type: 'next' }])), true, '電腦時鐘往回調過，還是照最後一次操作')
})
