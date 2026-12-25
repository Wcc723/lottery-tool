import { test } from 'node:test'
import assert from 'node:assert/strict'
import { CHECKS, runAudit } from './index.mjs'
import { liveSite, previewSite, rootEnSite, skeletonSite } from './fixture.mjs'

test('J1 到 J34 加 J36、J37 每條剛好登記一次（J35 是 src-scan.test.mjs）', () => {
  const ids = CHECKS.map((c) => c.id)
  assert.deepEqual(ids, [...Array.from({ length: 34 }, (_, i) => `J${i + 1}`), 'J36', 'J37'])
})

test('三個 stage 的基準網站全部通過', () => {
  for (const site of [skeletonSite(), previewSite(), liveSite()]) {
    const r = runAudit(site.ctx)
    assert.deepEqual(r.errors, [], `${site.stage}：\n${r.errors.join('\n')}`)
  }
})

test('依 stage 跑：J28、J29、J30、J32 只在 live', () => {
  const liveOnly = ['J28', 'J29', 'J30', 'J32']
  assert.ok(liveOnly.every((id) => runAudit(liveSite().ctx).ran.includes(id)))
  for (const site of [skeletonSite(), previewSite()]) {
    const { ran } = runAudit(site.ctx)
    assert.ok(liveOnly.every((id) => !ran.includes(id)), site.stage)
    assert.ok(ran.includes('J23') && ran.includes('J34'))
  }
})

test('檢查本身丟錯也算失敗', () => {
  const r = runAudit(skeletonSite().ctx, [{ id: 'JX', stages: ['skeleton'], run: () => { throw new Error('boom') } }])
  assert.equal(r.errors.length, 1)
  assert.match(r.errors[0], /^JX：檢查本身出錯/)
})

test('{ errors, warnings } 形式的結果分開收', () => {
  const r = runAudit(skeletonSite().ctx, [{ id: 'JY', stages: ['skeleton'], run: () => ({ errors: ['e'], warnings: ['w'] }) }])
  assert.deepEqual(r, { errors: ['e'], warnings: ['w'], ran: ['JY'] })
})

test('根語系是 en 的工具（音效庫的形狀）：skeleton、preview 的基準網站全部通過', () => {
  for (const stage of ['skeleton', 'preview']) {
    const site = rootEnSite(stage)
    const r = runAudit(site.ctx)
    assert.deepEqual(r.errors, [], `${stage}：\n${r.errors.join('\n')}`)
  }
})
