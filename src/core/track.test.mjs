// node --test src/core/track.test.mjs：GA4 事件的 helper（有 window.gtag 才送、丟例外吞掉、參數只放程式自己的值）。
// 假 window 是純物件，只比對呼叫的參數（字串與小物件），不拿 DOM 或大物件進 assert
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { DRAW_SOURCES, PLAIN_EVENTS, send, track, trackDraw } from './track.mjs'

/** 裝一個假 window（gtag 給 null 就是沒有 gtag），跑完拿掉；回傳 gtag 收到的參數 */
function withWindow(gtag, fn) {
  const calls = []
  const had = Object.prototype.hasOwnProperty.call(globalThis, 'window')
  const before = globalThis.window
  globalThis.window = gtag === null ? {} : { gtag: (...args) => { calls.push(args); if (gtag === 'throw') throw new Error('gtag 壞了') } }
  try { fn() } finally {
    if (had) globalThis.window = before
    else delete globalThis.window
  }
  return calls
}

test('沒有 window（SSR、Node）：不丟錯、什麼都不做', () => {
  assert.equal(typeof globalThis.window, 'undefined')
  assert.doesNotThrow(() => send('lottery_spin', {}))
  assert.doesNotThrow(() => track('lottery_spin'))
  assert.doesNotThrow(() => trackDraw('list'))
})

test('有 window 但沒有 gtag（本機、preview）：不送、不丟錯', () => {
  const calls = withWindow(null, () => {
    track('lottery_spin')
    trackDraw('numbers')
  })
  assert.deepEqual(calls, [])
})

test('不帶參數的事件：gtag 收到 event、事件名、空物件', () => {
  const calls = withWindow('ok', () => {
    for (const name of PLAIN_EVENTS) track(name)
  })
  assert.deepEqual(calls, [
    ['event', 'lottery_spin', {}],
    ['event', 'teams_split', {}],
    ['event', 'lottery_export_csv', {}],
  ])
})

test('track 不認得的事件名不送', () => {
  const calls = withWindow('ok', () => { track('lottery_whatever') })
  assert.deepEqual(calls, [])
})

test('lottery_draw 帶 trigger（這場開獎的 mode）', () => {
  const calls = withWindow('ok', () => {
    for (const s of DRAW_SOURCES) trackDraw(s)
  })
  assert.deepEqual(calls, [
    ['event', 'lottery_draw', { trigger: 'list' }],
    ['event', 'lottery_draw', { trigger: 'numbers' }],
    ['event', 'lottery_draw', { trigger: 'comments' }],
  ])
  // GA4 會把這些名字的事件參數當成流量來源（12-04 的 source 把工作階段來源蓋成 list、numbers、comments）
  for (const [, , params] of calls) {
    for (const key of Object.keys(params)) assert.ok(!['source', 'medium', 'campaign', 'term', 'content'].includes(key), key)
  }
})

test('lottery_draw 的 mode 不是已知的值時不帶 trigger（不把別的字送進 GA）', () => {
  const calls = withWindow('ok', () => {
    trackDraw('用戶 A')
    trackDraw(undefined)
  })
  assert.deepEqual(calls, [
    ['event', 'lottery_draw', {}],
    ['event', 'lottery_draw', {}],
  ])
})

test('gtag 丟例外時吞掉，不影響呼叫端', () => {
  let after = false
  const calls = withWindow('throw', () => {
    track('teams_split')
    trackDraw('list')
    after = true
  })
  assert.equal(after, true)
  assert.equal(calls.length, 2)
})

test('window.gtag 不是函式時不送、不丟錯', () => {
  globalThis.window = { gtag: 'not a function' }
  try {
    assert.doesNotThrow(() => track('lottery_spin'))
    assert.doesNotThrow(() => trackDraw('list'))
  } finally {
    delete globalThis.window
  }
})
