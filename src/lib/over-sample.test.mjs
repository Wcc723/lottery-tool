import { test } from 'node:test'
import assert from 'node:assert/strict'
import { overSample } from './over-sample.mjs'

const event = (key, text) => { const e = { stopped: false, preventDefault() { this.stopped = true } }; e[key] = { getData: (kind) => (kind === 'text/plain' ? text : '') }; return e }
const run = (e, isSample) => { const got = []; return { done: overSample(e, isSample, (t) => got.push(t)), got, stopped: e.stopped } }

test('框裡還是範例：貼上、拖進來的字整段換掉範例，擋掉瀏覽器自己的貼法', () => {
  for (const key of ['clipboardData', 'dataTransfer']) assert.deepEqual(run(event(key, '王小明\n李小華'), true), { done: true, got: ['王小明\n李小華'], stopped: true })
})

test('已經是自己的名單、貼的不是字：照瀏覽器平常的貼法', () => {
  assert.deepEqual(run(event('clipboardData', '王小明'), false), { done: false, got: [], stopped: false })
  assert.deepEqual(run(event('clipboardData', ''), true), { done: false, got: [], stopped: false })
  const locked = { preventDefault() { throw new Error('不該擋') }, clipboardData: { getData() { throw new Error('讀不到') } } }
  assert.equal(overSample(locked, true, () => { throw new Error('不該換') }), false)
  assert.equal(overSample({ preventDefault() {}, dataTransfer: null }, true, () => {}), false)
})
