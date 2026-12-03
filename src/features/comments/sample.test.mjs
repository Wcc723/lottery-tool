// node --test src/features/comments/sample.test.mjs：畫面上的範例（一看就是假的帳號與名字），以及訊息檔裡範例留言的規則。
// 範例的字在留言抽獎頁的 messages/comments/zh-tw.json 的 comments.sample.*（2026-12-03 從 messages/home 搬過來），
// Neon 改寫時要維持：plus、again 都有 SAMPLE_KEYWORD（聖誕快樂），其他都沒有。
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { analyze, detect, norm, suggest } from './parse.mjs'
import { applyRules } from './rules.mjs'
import {
  SAMPLE_KEYWORD, SAMPLE_TOTAL, SHOP_HANDLE, STAFF_HANDLE, handleAt, isSampleExclude, lcg, sample, sampleExclude, sampleFb, sampleIg, sampleThreads,
} from './sample.mjs'

/** @param {string} f */
const read = (f) => JSON.parse(readFileSync(new URL(`../../i18n/messages/${f}/zh-tw.json`, import.meta.url), 'utf8'))
const page = read('comments')
const tool = read('tool')
/** @type {import('./sample.mjs').SampleCopy} */
const COPY = { person: tool.sample.person, ...page.comments.sample }

test('訊息檔的範例留言：參加的都有關鍵字，其他都沒有（Neon 改字時要維持，不然範例的數字就錯了）', () => {
  assert.doesNotMatch(SAMPLE_KEYWORD, /^[\d\s+＋\-.]+$/, '範例關鍵字要是文字，不能看起來像數值（站長 2026-12-03）')
  const kw = norm(SAMPLE_KEYWORD)
  for (const key of ['plus', 'again', 'other']) {
    assert.ok(Array.isArray(COPY[key]) && COPY[key].length >= 6, `comments.sample.${key} 至少 6 句`)
    for (const s of COPY[key]) assert.equal(typeof s, 'string')
  }
  for (const s of [...COPY.plus, ...COPY.again]) assert.ok(norm(s).includes(kw), `「${s}」要有 ${SAMPLE_KEYWORD}`)
  for (const s of [...COPY.other, COPY.shopNote, COPY.shopThanks, COPY.staffNote]) assert.ok(!norm(s).includes(kw), `「${s}」不能有 ${SAMPLE_KEYWORD}`)
  for (const s of [...COPY.plus, ...COPY.again, ...COPY.other]) assert.doesNotMatch(s, /@|\{/, '標記由程式接在句尾，訊息檔不寫 @ 或佔位符')
  for (const key of ['shopName', 'staffName', 'post', 'shopNote', 'shopThanks', 'staffNote']) assert.ok(COPY[key].trim(), key)
  assert.match(COPY.person, /\{x\}/)
})

/** @param {import('./parse.mjs').Platform} p @param {object} [extra] */
function run(p, extra = {}) {
  const s = sample(p, COPY)
  const a = analyze(s.text, p)
  return { s, a, r: applyRules(a.records, { platform: p, keywords: SAMPLE_KEYWORD, exclude: s.exclude, ...extra }) }
}

test('Instagram 範例：300 則、235 人；重複、沒有關鍵字、排除帳號都示範得到；貼不全（低於 90%）', () => {
  const { s, a, r } = run('ig')
  assert.equal(a.records.length, 300)
  assert.equal(a.merged, 0)
  assert.equal(r.people, 235)
  assert.deepEqual(r.counts, { dup: 45, kw: 17, ex: 3, tag: 0 })
  assert.deepEqual(r.rejected.slice(0, 3).map((x) => [x.display, x.reason]), [['@user_c', 'kw'], ['@my.shop', 'ex'], ['@user_a', 'dup']], '設計稿開頭的示範')
  assert.equal(s.total, SAMPLE_TOTAL.ig)
  assert.ok(a.records.length / /** @type {number} */ (s.total) < 0.9, '覆蓋率提醒要出現')
  const each = applyRules(a.records, { platform: 'ig', keywords: SAMPLE_KEYWORD, exclude: s.exclude, each: true })
  assert.ok(each.eligible.length > each.people, '每則各算時則數比人數多')
  const tagged = applyRules(a.records, { platform: 'ig', keywords: SAMPLE_KEYWORD, exclude: s.exclude, minTags: 1 })
  assert.ok(tagged.people > 0 && tagged.people < r.people, '至少標記 1 位時有人被刷掉、也有人留下')
})

test('Threads 範例：略過原文，28 則回覆、22 人；至少標記 1 位剩 21 人', () => {
  const { s, a, r } = run('threads')
  assert.equal(a.records.length, 28)
  assert.equal(a.skippedPost, 1)
  assert.equal(r.people, 22)
  assert.deepEqual(r.counts, { dup: 1, kw: 3, ex: 2, tag: 0 })
  assert.equal(s.total, null)
  assert.equal(run('threads', { minTags: 1 }).r.people, 21)
})

test('Facebook 範例：25 則、18 人，名字是「用戶 A」這種；標記人數不檢查；差不多都貼到了', () => {
  const { s, a, r } = run('fb')
  assert.equal(a.records.length, 25)
  assert.equal(r.people, 18)
  assert.deepEqual(r.counts, { dup: 1, kw: 4, ex: 2, tag: 0 })
  assert.equal(run('fb', { minTags: 3 }).r.people, 18)
  const pct = a.records.length / /** @type {number} */ (s.total)
  assert.ok(pct >= 0.9 && pct <= 1)
  assert.ok(a.records.some((x) => x.text === '讚'), '只寫「讚」的留言')
  assert.ok(a.records.some((x) => x.text === ''), '貼圖')
})

test('範例裡沒有真實感的帳號或名字：Instagram、Threads 只有 @user_*、店家與小編，Facebook 只有用戶 X 與範例小舖', () => {
  for (const p of /** @type {const} */ (['ig', 'threads'])) {
    const { s, a } = run(p)
    for (const r of a.records) assert.match(r.account, /^(user_[a-z]+|my\.shop|my\.staff)$/, `${p}：${r.account}`)
    for (const m of s.text.matchAll(/@([a-z0-9._]+)/g)) assert.match(m[1], /^(user_[a-z]+|my\.shop|my\.staff)$/, `${p} 的標記：${m[1]}`)
  }
  const person = new RegExp(`^${COPY.person.replace('{x}', '[A-Z]+')}$`)
  for (const r of run('fb').a.records) assert.ok(person.test(r.account) || r.account === COPY.shopName || r.account === COPY.staffName, r.account)
  assert.equal(handleAt(0), 'user_a')
  assert.equal(handleAt(26), 'user_aa')
})

test('每個範例都認得出平台；選錯時建議換回來；同樣的輸入一定產生同樣的文字', () => {
  for (const p of /** @type {const} */ (['ig', 'threads', 'fb'])) {
    const text = sample(p, COPY).text
    assert.equal(detect(text)?.best, p)
    assert.equal(suggest(text, p), null)
  }
  assert.equal(suggest(sampleFb(COPY), 'ig'), 'fb')
  assert.equal(suggest(sampleThreads(COPY), 'ig'), 'threads')
  assert.equal(suggest(sampleIg(COPY), 'fb'), 'ig')
  assert.equal(sampleIg(COPY), sampleIg(COPY))
  const r = lcg(42)
  const r2 = lcg(42)
  assert.deepEqual([r(10), r(10), r(10)], [r2(10), r2(10), r2(10)])
})

test('範例的排除帳號：換平台、換成自己的留言時才跟著換，使用者自己打的不動', () => {
  assert.equal(sampleExclude('ig', COPY), `@${SHOP_HANDLE}, @${STAFF_HANDLE}`)
  assert.equal(sampleExclude('fb', COPY), `${COPY.shopName}, ${COPY.staffName}`)
  assert.equal(isSampleExclude('', COPY), true)
  assert.equal(isSampleExclude(sampleExclude('fb', COPY), COPY), true)
  assert.equal(isSampleExclude('@my.real.shop', COPY), false)
})
