import { test } from 'node:test'
import assert from 'node:assert/strict'
import { GLOSSARY_FILE, asciiQuoteBanned, checkMessages, filesToCheck, forbiddenWords, hasForbidden, keyProblems, lintProblems, needsInvertedMarks, placeholderProblems, reviewProblems, scriptProblems } from './check.mjs'
import { LOCALES } from '../../src/shared/shell/i18n/locales.mjs'
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { ROOT, messagesFile } from './plan.mjs'
import { TODAY, fixtureConfig, fixtureMessages } from '../audit/fixture.mjs'

const DASH = '\u2014'
const cfg = fixtureConfig()
const meta = () => ({ updatedAt: null, firstReviewedAt: null, factualKeys: [], review: {}, rebases: [] })

test('fixture 的訊息檔在三個 stage 都過', () => {
  for (const env of [{}, { CS_STAGE: 'preview' }]) {
    const m = fixtureMessages()
    const r = checkMessages({ config: cfg, env, readJson: (x) => m.get(x) ?? null, today: TODAY })
    assert.deepEqual(r.errors, [], r.errors.join('\n'))
  }
})

test('filesToCheck：preview 多了 previewLocales；只列該頁打算有的語系', () => {
  assert.equal(filesToCheck(cfg, 'skeleton').filter((f) => f.id === 'guide').length, 1)
  assert.deepEqual(filesToCheck(cfg, 'preview').filter((f) => f.id === 'guide').map((f) => f.code), ['zh-tw', 'ja'])
  assert.equal(filesToCheck(cfg, 'preview').filter((f) => f.id === 'tool').length, 7)
})

test('1. key 對齊：缺、多、空字串、不是字串都失敗', () => {
  const source = { $meta: meta(), h1: '標題', lead: '說明', list: ['a', 'b'] }
  const ok = { $meta: meta(), h1: 'Title', lead: 'Lead', list: ['A', 'B'] }
  const args = { source, code: 'en', id: 'home', config: cfg }
  assert.deepEqual(keyProblems({ ...args, file: ok }), [])
  const { lead, ...noLead } = ok
  assert.ok(keyProblems({ ...args, file: noLead }).some((m) => m.includes('缺 key lead')))
  assert.ok(keyProblems({ ...args, file: { ...ok, extra: 'x' } }).some((m) => m.includes('多了 key extra')))
  assert.ok(keyProblems({ ...args, file: { ...ok, lead: ' ' } }).some((m) => m.includes('空字串')))
  assert.ok(keyProblems({ ...args, file: { ...ok, lead: 3 } }).some((m) => m.includes('字串')))
  assert.ok(keyProblems({ ...args, file: { ...ok, list: ['A'] } }).some((m) => m.includes('list.1')))
})

test('1. $plural 的形式要剛好等於該語系的複數類別', () => {
  const source = { $meta: meta(), n: { $plural: { other: '{n} 字' } } }
  const args = { source, id: 'home', config: cfg }
  assert.deepEqual(keyProblems({ ...args, code: 'en', file: { $meta: meta(), n: { $plural: { one: '{n} character', other: '{n} characters' } } } }), [])
  assert.ok(keyProblems({ ...args, code: 'en', file: { $meta: meta(), n: { $plural: { other: '{n} characters' } } } }).some((m) => m.includes('複數')))
  assert.ok(keyProblems({ ...args, code: 'ko', file: { $meta: meta(), n: { $plural: { one: '{n}', other: '{n}자' } } } }).some((m) => m.includes('複數')))
  assert.deepEqual(keyProblems({ ...args, code: 'es', file: { $meta: meta(), n: { $plural: { one: '{n} carácter', many: '{n} de caracteres', other: '{n} caracteres' } } } }), [])
})

test('1. perLocaleKeys 的前綴照 keys(code) 對，不照正本', () => {
  const config = fixtureConfig({ perLocaleKeys: [{ file: 'tool', prefix: 'metrics', keys: (code) => (code === 'ja' ? ['graphemes', 'genkou'] : ['graphemes', 'han']) }] })
  const source = { $meta: meta(), name: '工具', metrics: { graphemes: '字數', han: '漢字' } }
  const args = { source, id: 'tool', config }
  assert.deepEqual(keyProblems({ ...args, code: 'ja', file: { $meta: meta(), name: 'ツール', metrics: { graphemes: '文字数', genkou: '原稿用紙' } } }), [])
  assert.ok(keyProblems({ ...args, code: 'ja', file: { $meta: meta(), name: 'ツール', metrics: { graphemes: '文字数', han: '漢字' } } }).length)
  // 別的檔案不受影響
  assert.ok(keyProblems({ ...args, id: 'home', code: 'ja', file: { $meta: meta(), name: 'ツール', metrics: { graphemes: '文字数', genkou: '原稿用紙' } } }).length)
})

test('1. perLocaleKeys 的 locales：列出的語系照正本前綴底下的 key 對，其他語系不能有（抽獎大師首頁的 zh-tw 限定模式）', () => {
  const config = fixtureConfig({ perLocaleKeys: [{ file: 'home', prefix: 'comments', locales: ['zh-tw'] }] })
  const source = { $meta: meta(), h1: '抽獎', comments: { h2: '貼上留言', paste: '貼上' } }
  const args = { source, id: 'home', config }
  // 正本自己（check.mjs 對正本傳 source 等於檔案本身）
  assert.deepEqual(keyProblems({ ...args, code: 'zh-tw', file: source }), [])
  // en 沒有這個前綴才對
  assert.deepEqual(keyProblems({ ...args, code: 'en', file: { $meta: meta(), h1: 'Draw' } }), [])
  assert.ok(keyProblems({ ...args, code: 'en', file: { $meta: meta(), h1: 'Draw', comments: { h2: 'Comments' } } }).some((m) => m.includes('comments.h2')))
  // 別的前綴照常對齊
  assert.ok(keyProblems({ ...args, code: 'en', file: { $meta: meta() } }).some((m) => m.includes('缺 key h1')))
  // 列出的其他語系照正本對
  const two = fixtureConfig({ perLocaleKeys: [{ file: 'home', prefix: 'comments', locales: ['zh-tw', 'ja'] }] })
  assert.ok(keyProblems({ source, id: 'home', config: two, code: 'ja', file: { $meta: meta(), h1: '抽選', comments: { h2: 'コメント' } } }).some((m) => m.includes('缺 key comments.paste')))
})

test('2. 佔位符要跟原文相同；原文沒有的 key 跳過', () => {
  const source = { $meta: meta(), a: '{n} 個字', b: '{author} 製作' }
  const args = { source, code: 'en', id: 'home' }
  assert.deepEqual(placeholderProblems({ ...args, file: { a: '{n} characters', b: 'By {author}', c: '{x}' } }), [])
  assert.ok(placeholderProblems({ ...args, file: { a: '{count} characters', b: 'By {author}' } }).some((m) => m.includes('a')))
  assert.ok(placeholderProblems({ ...args, file: { a: { $plural: { one: 'one character', other: '{n} characters' } }, b: 'By Casper' } }).some((m) => m.includes(' b ')))
})

test('3. lint：U+2014、zh 的 U+2015、ASCII 引號、西文的 ¿ ¡', () => {
  const one = (code, s) => lintProblems({ file: { $meta: meta(), s }, code, id: 'home', glossary: null })
  assert.ok(one('en', `a ${DASH} b`).length)
  assert.ok(one('zh-tw', '甲\u2015乙').length)
  // 登錄表每個語系的 quotes 都不含 ASCII 的 "，所以每個語系都擋（en 用 “ ”）
  for (const { code } of LOCALES) assert.equal(asciiQuoteBanned(code), true, code)
  for (const { code } of LOCALES) assert.ok(one(code, 'x "y" z').length, code)
  assert.deepEqual(one('en', 'Say “hi”'), [])
  assert.ok(one('es', '¿Qué es esto?').length === 0)
  assert.ok(one('es', 'Qué es esto?').length)
  assert.ok(one('es', 'Hola!').length)
  // ¿ ¡ 只看語言碼：其他語系的問號照常
  assert.deepEqual(LOCALES.filter((l) => needsInvertedMarks(l.code)).map((l) => l.code), ['es'])
  assert.deepEqual(one('de', 'Was ist das?'), [])
})

test('3. glossary 禁語：locales、scope title 只查 meta.title、大小寫照原樣、拉丁字母要整個字', () => {
  const glossary = {
    terms: {},
    forbidden: [
      { text: 'AI', scope: 'title', locales: '*', reason: 'title 不寫 AI' },
      { text: '無版權', scope: 'all', locales: ['zh-tw'], reason: '不做版權保證' },
      { text: 'Sie ', scope: 'all', locales: ['de'], reason: '德文用 du' },
    ],
  }
  assert.deepEqual(forbiddenWords(glossary, 'zh-tw').map((w) => w.text), ['AI', '無版權'])
  assert.deepEqual(forbiddenWords(glossary, 'en').map((w) => w.text), ['AI'])
  assert.deepEqual(forbiddenWords(null, 'en'), [])
  const lint = (code, file) => lintProblems({ file: { $meta: meta(), ...file }, code, id: 'home', glossary })
  assert.ok(lint('zh-tw', { lead: '無版權的工具' }).some((m) => m.includes('無版權') && m.includes('不做版權保證')))
  assert.deepEqual(lint('zh-cn', { lead: '無版權的工具' }), [])
  assert.ok(lint('en', { meta: { title: 'AI word counter' } }).length)
  assert.deepEqual(lint('en', { lead: 'No AI here' }), [], 'scope title 不查內文')
  assert.deepEqual(lint('en', { meta: { title: 'MAIL counter' } }), [], 'AI 不算到 MAIL 裡')
  assert.ok(lint('de', { lead: 'Geben Sie Text ein' }).length)
  assert.deepEqual(lint('de', { lead: 'so, wie du sie auf dem Bildschirm siehst' }), [], '小寫的 sie 不是禁語')
  assert.ok(hasForbidden('AI, fast', 'AI'))
  assert.equal(hasForbidden('FAIR', 'AI'), false)
})

test('4. 書寫系統：繁中混簡體、日文有諺文、英文有漢字都失敗', () => {
  const one = (code, s) => scriptProblems({ file: { $meta: meta(), s }, code, id: 'home' })
  assert.ok(one('zh-tw', '这个工具').length)
  assert.ok(one('ja', 'テスト한국').length)
  assert.ok(one('en', 'Count 字數').length)
  assert.deepEqual(one('ja', 'テスト'), [])
  // 短字串不看虛詞（Characters (no spaces) 的 no 不算西文）；長字串照看
  assert.deepEqual(one('en', 'Characters (no spaces)'), [])
  assert.ok(one('en', 'el texto de la página que se cuenta por la herramienta').some((m) => m.includes('function-words')))
})

test('5. 審稿紀錄：by 要在 reviewers；required 語系要母語；紀錄與 $meta 的格式', () => {
  const config = fixtureConfig({ reviewers: { 'zh-tw': [{ id: 'casper', native: true }], ja: [{ id: 'jp', native: true }, { id: 'casper', native: false }], 'zh-cn': [{ id: 'casper', native: false }] } })
  const rec = (by) => ({ by, at: TODAY, s: 'abc', c: 'def' })
  const one = (code, review, extra = {}) => reviewProblems({ file: { $meta: { ...meta(), review, ...extra }, h1: 'x' }, code, id: 'home', config })
  assert.deepEqual(one('ja', { h1: rec('jp') }), [])
  assert.ok(one('ja', { h1: rec('nobody') }).some((m) => m.includes('不在 reviewers')))
  assert.ok(one('zh-cn', { h1: rec('casper') }).some((m) => m.includes('母語')))
  assert.deepEqual(one('ja', { h1: rec('casper') }), [], 'ja 是 ai-cross（0010）')
  assert.ok(one('ja', { h1: { by: 'jp' } }).some((m) => m.includes('格式')))
  assert.ok(one('ja', {}, { factualKeys: ['h1'] }).some((m) => m.includes('factualKeys')))
  assert.ok(one('ja', {}, { updatedAt: '11/04' }).some((m) => m.includes('updatedAt')))
  assert.ok(one('ja', {}, { status: 'ok' }).some((m) => m.includes('status')))
  assert.ok(reviewProblems({ file: { h1: 'x' }, code: 'ja', id: 'home', config }).some((m) => m.includes('缺 $meta')))
})

test('checkMessages：缺正本、skeleton 帶進 plan 的錯；preview 不看審稿紀錄', () => {
  const m = fixtureMessages()
  m.delete(messagesFile('about', 'zh-tw'))
  const r = checkMessages({ config: cfg, env: {}, readJson: (x) => m.get(x) ?? null, today: TODAY })
  assert.ok(r.errors.some((e) => e.includes('缺正本')))
  const m2 = fixtureMessages()
  const rel = messagesFile('home', 'en')
  m2.set(rel, { ...m2.get(rel), $meta: { ...m2.get(rel).$meta, review: { h1: { by: 'nobody', at: TODAY, s: 'a', c: 'b' } } } })
  assert.deepEqual(checkMessages({ config: cfg, env: { CS_STAGE: 'preview' }, readJson: (x) => m2.get(x) ?? null, today: TODAY }).errors, [])
  assert.ok(checkMessages({ config: cfg, env: {}, readJson: (x) => m2.get(x) ?? null, today: TODAY }).errors.some((e) => e.includes('nobody')))
  // preview 在 CI 裡跑要擋（J34）
  const ci = checkMessages({ config: cfg, env: { CS_STAGE: 'preview', CI: 'true' }, readJson: (x) => m2.get(x) ?? null, today: TODAY })
  assert.ok(ci.errors.some((e) => e.includes('CI')))
})

test('src/i18n/glossary.json 的形狀 check.mjs 讀得懂（沒有這個檔就跳過）', (t) => {
  const file = join(ROOT, GLOSSARY_FILE)
  if (!existsSync(file)) return t.skip('沒有 glossary.json')
  const g = JSON.parse(readFileSync(file, 'utf8'))
  assert.ok(Array.isArray(g.forbidden ?? []), 'forbidden 要是陣列')
  for (const f of g.forbidden ?? []) {
    assert.equal(typeof f.text, 'string', JSON.stringify(f))
    assert.ok(f.text.length > 0, JSON.stringify(f))
    assert.ok(['title', 'all'].includes(f.scope), `scope 要是 title 或 all：${JSON.stringify(f)}`)
    assert.ok(f.locales === '*' || (Array.isArray(f.locales) && f.locales.length > 0), `locales 要是 '*' 或語系陣列：${JSON.stringify(f)}`)
  }
})
