// AI 的審稿章（workspace 決策 0027）接到這支工具之後：開放的語系都能蓋、隱私權、條款、授權頁蓋不了、頁面不會說是母語者審過。
// 章的規則正本與完整測試在 workspace 的 shared/shell/i18n/messages.mjs
import { test } from 'node:test'
import assert from 'node:assert/strict'
import config from '../../src/tool.config.mjs'
import { reviewProblems } from './check.mjs'
import { reviewGate, showReviewedNote, validateConfig } from './plan.mjs'
import { aiStampProblem } from '../../src/shared/shell/i18n/messages.mjs'
import { parseStampArgs, stampFile } from './stamp.mjs'

// 站長的章只拿來對照：正本不是 casper 登記的語系（init-tool 的 --source ja、zh-cn）也要能跑
const withOwner = (code) => ({ ...config, reviewers: { ...config.reviewers, [code]: [{ id: 'casper', native: true }, { id: 'ai-cross', native: false }] } })

const file = { $meta: { updatedAt: null, firstReviewedAt: null, review: {}, rebases: [] }, h1: 'x' }
const stamp = (code, id, extra = {}) => stampFile(file, file, { code, config, id, page: id, by: 'ai-cross', ai: ['gemini', 'codex'], at: '2026-12-23', ...extra })
const shows = (code, f) => showReviewedNote({ ...config, hideReviewedNote: [] }, code, [f])

test('AI 的章：開放的語系都能蓋，紀錄寫是哪兩家；頁面不出現「譯文經母語人士審閱」', () => {
  for (const code of config.locales) {
    const f = stamp(code, 'home')
    assert.deepEqual(f.$meta.review.h1.ai, ['gemini', 'codex'])
    assert.deepEqual(reviewProblems({ file: f, code, id: 'home', config }), [], code)
    assert.equal(shows(code, f), false, code)
    // 站長（母語）的章混了一個 AI 的章也不出
    const mixed = { ...f, $meta: { ...f.$meta, review: { ...f.$meta.review, lead: { ...f.$meta.review.h1, by: 'casper', ai: undefined } } } }
    assert.equal(shows(code, mixed), false, code)
    // 登記處寫錯成 native: true：設定檢查會擋，聲明也不出
    const wrong = { ...config, hideReviewedNote: [], reviewers: { ...config.reviewers, [code]: [{ id: 'ai-cross', native: true }] } }
    assert.equal(showReviewedNote(wrong, code, [f]), false, code)
    assert.match(validateConfig(wrong).join(), /AI 不是母語者/, code)
  }
})

test('AI 的章：隱私權、條款、授權頁蓋不了，手寫進檔案也過不了檢查；少一家也不行', () => {
  const code = config.sourceLocale
  for (const id of ['privacy', 'terms', 'license']) {
    assert.throws(() => stamp(code, id), /只有站長能定稿/, id)
    assert.match(reviewProblems({ file: stamp(code, 'home'), code, id, config }).join(), /只有站長能定稿/, id)
    const own = withOwner(code)
    assert.deepEqual(reviewProblems({ file: stamp(code, id, { by: 'casper', ai: null, config: own }), code, id, config: own }), [], id)
  }
  assert.throws(() => stamp(code, 'home', { ai: ['codex'] }), /兩家不同公司/)
})

test('設定裡的法務頁都認得出來：type 是 legal，或網址是隱私權、條款、授權', () => {
  for (const p of config.pages.filter((x) => x.type === 'legal' || /(^|\/)(privacy|terms|licen[cs]e|legal)/.test(x.path ?? ''))) {
    assert.match(aiStampProblem({ by: 'ai-cross', ai: ['gemini', 'codex'] }, p.id) ?? '', /只有站長能定稿/, `${p.id} 是法務頁，id 要改成認得出來的字（shared 的 LEGAL_ID）`)
  }
})

test('上線閘門：要母語審稿人的語系（zh-cn）收 AI 的章，少了另一家就擋', () => {
  const home = config.pages.find((p) => p.path === '').id
  const native = [{ id: 'casper', native: false }, { id: 'ai-cross', native: false }]
  const c = { ...config, locales: ['zh-cn'], reviewers: { ...config.reviewers, 'zh-cn': native } }
  const row = (locale) => ({ page: home, locale, state: 'ok', generate: true })
  const gate = (review) => reviewGate({
    config: c, single: false, entries: [{ page: home, locale: 'zh-cn', state: 'ok' }], states: [row('zh-cn'), row(config.sourceLocale)],
    shellStates: { 'zh-cn': { state: 'ok', keys: {} } }, files: (id) => (id === home ? { ...file, $meta: { ...file.$meta, review } } : null),
  })
  const rec = { by: 'ai-cross', at: '2026-12-23', s: null, c: 'x', ai: ['gemini', 'codex'] }
  assert.deepEqual(gate({ h1: rec }), [])
  assert.match(gate({ h1: { ...rec, ai: ['codex'] } }).join(), /要母語審稿人/)
  assert.match(gate({ h1: { ...rec, by: 'casper', ai: undefined } }).join(), /要母語審稿人/)
})

test('i18n:stamp 的 --ai', () => {
  assert.deepEqual(parseStampArgs(['--page', 'home', '--locale', 'en', '--by', 'ai-cross', '--ai', 'gemini, codex', '--keys', 'h1']).ai, ['gemini', 'codex'])
  assert.throws(() => parseStampArgs(['--rebase', '--page', 'home', '--key', 'h1', '--by', 'casper', '--ai', 'gemini,codex', '--reason', 'x']), /AI 不能 rebase/)
})
