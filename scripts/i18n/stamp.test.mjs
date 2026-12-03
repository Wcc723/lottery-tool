// 這裡蓋的章只在記憶體裡的假訊息檔上，不寫任何真的檔案。
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileKeyStates } from './plan.mjs'
import { parseStampArgs, rebaseFiles, reviewerProblem, stampFile } from './stamp.mjs'
import { fixtureConfig } from '../audit/fixture.mjs'

const AT = '2026-11-04'
const config = fixtureConfig({ reviewers: { 'zh-tw': [{ id: 'casper', native: true }], ja: [{ id: 'jp', native: true }, { id: 'casper', native: false }], en: [{ id: 'casper', native: false }], 'zh-cn': [{ id: 'casper', native: false }] } })
const meta = () => ({ updatedAt: null, firstReviewedAt: null, factualKeys: [], review: {}, rebases: [] })
const source = { $meta: meta(), h1: '標題', lead: '說明' }
const ja = { $meta: meta(), h1: '見出し', lead: '説明文' }
const states = (file, src, code) => fileKeyStates(file, src, code, 'zh-tw')

test('reviewerProblem：不在 reviewers、required 語系不是母語都不能蓋', () => {
  assert.equal(reviewerProblem(config, 'ja', 'jp'), null)
  assert.match(reviewerProblem(config, 'ja', 'nobody'), /不在/)
  assert.match(reviewerProblem(config, 'zh-cn', 'casper'), /母語/)
  assert.equal(reviewerProblem(config, 'ja', 'casper'), null, 'ja 是 ai-cross（0010）')
  assert.equal(reviewerProblem(config, 'en', 'casper'), null)
})

test('stampFile：全部蓋完變 ok、寫 firstReviewedAt；--keys 只蓋部分時不寫', () => {
  const partial = stampFile(ja, source, { code: 'ja', config, by: 'jp', at: AT, keys: ['h1'] })
  assert.deepEqual(states(partial, source, 'ja'), { h1: 'ok', lead: 'unreviewed' })
  assert.equal(partial.$meta.firstReviewedAt, null)
  const full = stampFile(partial, source, { code: 'ja', config, by: 'jp', at: AT })
  assert.deepEqual(states(full, source, 'ja'), { h1: 'ok', lead: 'ok' })
  assert.equal(full.$meta.firstReviewedAt, AT)
  assert.equal(Object.keys(full)[0], '$meta')
  // 原物件不變
  assert.deepEqual(ja.$meta.review, {})
})

test('stampFile：正本的紀錄 s 是 null；--updated 寫 updatedAt；不認得的 key 丟錯；蓋不了的人丟錯', () => {
  const src = stampFile(source, null, { code: 'zh-tw', config, by: 'casper', at: AT, updated: true })
  assert.equal(src.$meta.review.h1.s, null)
  assert.equal(src.$meta.updatedAt, AT)
  assert.throws(() => stampFile(ja, source, { code: 'ja', config, by: 'jp', at: AT, keys: ['nope'] }))
  assert.throws(() => stampFile(ja, source, { code: 'zh-cn', config, by: 'casper', at: AT }))
})

test('原文改了變 outdated；正本審稿人 rebase 之後回到 ok、留紀錄；譯文改過的不 rebase', () => {
  const stamped = stampFile(ja, source, { code: 'ja', config, by: 'jp', at: AT })
  const changed = { ...source, lead: '說明。' }
  assert.equal(states(stamped, changed, 'ja').lead, 'outdated')
  const out = rebaseFiles(new Map([['ja', stamped]]), changed, { key: 'lead', by: 'casper', at: AT, reason: '標點', config })
  const next = out.get('ja')
  assert.equal(states(next, changed, 'ja').lead, 'ok')
  assert.deepEqual(next.$meta.rebases, [{ key: 'lead', by: 'casper', at: AT, reason: '標點' }])
  const edited = { ...stamped, lead: '別の説明' }
  assert.equal(rebaseFiles(new Map([['ja', edited]]), changed, { key: 'lead', by: 'casper', at: AT, reason: '標點', config }).size, 0)
})

test('rebaseFiles：要正本的審稿人、要寫 reason、正本要有這個 key', () => {
  const files = new Map([['ja', ja]])
  assert.throws(() => rebaseFiles(files, source, { key: 'lead', by: 'jp', at: AT, reason: 'x', config }))
  assert.throws(() => rebaseFiles(files, source, { key: 'lead', by: 'casper', at: AT, reason: '', config }))
  assert.throws(() => rebaseFiles(files, source, { key: 'nope', by: 'casper', at: AT, reason: 'x', config }))
})

test('parseStampArgs：蓋章要 --locale，rebase 要 --key', () => {
  assert.deepEqual(parseStampArgs(['--page', 'about', '--locale', 'ja', '--by', 'jp', '--keys', 'h1,lead', '--updated']).keys, ['h1', 'lead'])
  assert.equal(parseStampArgs(['--rebase', '--page', 'about', '--key', 'h1', '--by', 'casper', '--reason', '錯字']).rebase, true)
  assert.throws(() => parseStampArgs(['--page', 'about', '--by', 'jp']))
  assert.throws(() => parseStampArgs(['--rebase', '--page', 'about', '--by', 'casper']))
  assert.throws(() => parseStampArgs(['--page', 'about', '--locale', 'ja', '--by', 'jp', '--at', '11/4']))
})

test('蓋章日期用 UTC：台灣時間 11-05 早上 7 點半（UTC 11-04 23:30）蓋的章是 2026-11-04，跟 plan 的 today 一致', async () => {
  const { todayUtc } = await import('./plan.mjs')
  const tz = process.env.TZ
  try {
    process.env.TZ = 'Asia/Taipei'
    assert.equal(todayUtc(new Date('2026-11-04T23:30:00Z')), '2026-11-04')
  } finally {
    if (tz === undefined) delete process.env.TZ
    else process.env.TZ = tz
  }
  // stamp.mjs 不能自己用本機日期（toLocaleDateString、getDate 這類）
  const src = readFileSync(new URL('./stamp.mjs', import.meta.url), 'utf8')
  assert.ok(!/toLocaleDateString|getDate\(|getMonth\(|getFullYear\(/.test(src))
  assert.match(src, /today = todayUtc\(\)/)
})
