import { test } from 'node:test'
import assert from 'node:assert/strict'
import { buildPlan } from './plan.mjs'
import { formatReport, reportRows } from './report.mjs'
import { TODAY, fixtureConfig, fixtureMessages, liveSite } from '../audit/fixture.mjs'

test('reportRows：每個「頁 × 語系」一列，外殼字串每語系一列', () => {
  const m = fixtureMessages()
  const plan = buildPlan(fixtureConfig(), { env: {}, readJson: (r) => m.get(r) ?? null, today: TODAY })
  const rows = reportRows(plan)
  assert.equal(rows.filter((r) => r.page === 'shell').length, 2)
  assert.ok(rows.some((r) => r.page === 'home' && r.locale === 'en' && r.state === 'unreviewed' && !r.generate))
  const text = formatReport(plan)
  assert.match(text, /stage skeleton/)
  assert.match(text, /✗ unreviewed/)
})

test('formatReport：審過的顯示 ok', () => {
  assert.match(formatReport(liveSite().plan), /✓ ok/)
})
