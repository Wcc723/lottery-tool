// node --test src/features/comments/rules.test.mjs：留言規則、交給抽獎的名單、排除帳號欄的貼上、保存的設定（原型 test/comments.test.mjs 的 rules）。
import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  MAX_TAGS, applyRules, breakdown, eligibleAccounts, excerpt, filterAccounts, fromSettings, keywordsOf, mentionsOf, pasteIntoList,
  peopleSignature, poolCount, splitList, summary, toPeople, toSettings,
} from './rules.mjs'
import { personKey } from '../../lib/draw.mjs'

/** @param {string} account @param {string} text */
const R = (account, text) => ({ account, text })
const LIST = [
  R('user_a', '+1 @user_b @user_c'), R('user_b', '＋１ 想要'), R('user_c', '想要 @user_a'), R('user_a', '+1 again'),
  R('My.Shop', '+1 謝謝'), R('user_d', '+1 @user_d @my.shop @user_e'), R('user_e', '+1 @User_B @user_b.'), R('user_b', '+1 @user_f 抽我'),
]

test('關鍵字不分全形半形、大小寫；一人一次；排除帳號優先', () => {
  const r = applyRules(LIST, { platform: 'ig', keywords: '+1', exclude: '@my.shop, @STAFF' })
  assert.deepEqual(r.eligible.map((x) => [x.account, x.nth]), [['user_a', 1], ['user_b', 1], ['user_d', 1], ['user_e', 1]])
  assert.deepEqual(r.rejected.map((x) => [x.account, x.reason, x.note]), [
    ['user_c', 'kw', { type: 'quote', text: '想要 @user_a' }],
    ['user_a', 'dup', { type: 'nth', n: 2 }],
    ['My.Shop', 'ex', null],
    ['user_b', 'dup', { type: 'nth', n: 2 }],
  ])
  assert.equal(r.people, 4)
  assert.equal(r.total, 8)
  assert.deepEqual(summary(r), { num: 4, unit: 'people', people: 4, entries: 4, total: 8 })
  assert.deepEqual(breakdown(r), [{ reason: 'dup', count: 2 }, { reason: 'kw', count: 1 }, { reason: 'ex', count: 1 }])
})

test('好幾個關鍵字：有一個就算、全部都要有；關鍵字去重複', () => {
  const any = applyRules(LIST, { platform: 'ig', keywords: '+1，想要', each: true })
  assert.equal(any.eligible.length, 8)
  const all = applyRules(LIST, { platform: 'ig', keywords: ['+1', '想要'], keywordMode: 'all', each: true })
  assert.deepEqual(all.eligible.map((x) => x.account), ['user_b'])
  assert.deepEqual(keywordsOf('+1、 想要 ,+1'), ['+1', '想要'])
  assert.deepEqual(keywordsOf(''), [])
  const none = applyRules(LIST, { platform: 'ig', keywords: '  ', each: true })
  assert.equal(none.eligible.length, 8, '沒有關鍵字就不檢查')
})

test('標記：不重複、不算自己、不算排除的帳號，結尾的句點不是帳號；每則各算時的人數', () => {
  assert.deepEqual(mentionsOf('+1 @User_B @user_b. @user_b @user_c mail@x.com', 'user_e'), ['user_b', 'user_c'])
  const r = applyRules(LIST, { platform: 'ig', keywords: '', exclude: 'my.shop', minTags: 2, each: true })
  assert.deepEqual(r.eligible.map((x) => x.account), ['user_a'])
  assert.deepEqual(r.rejected.find((x) => x.account === 'user_d')?.note, { type: 'tags', got: 1, need: 2 })
  assert.deepEqual(r.counts, { dup: 0, kw: 0, ex: 1, tag: 6 })
  assert.deepEqual(summary(r), { num: 1, unit: 'entries', people: 1, entries: 1, total: 8 })
  const capped = applyRules(LIST, { platform: 'ig', minTags: 99 })
  assert.equal(capped.rejected.find((x) => x.reason === 'tag')?.note?.type, 'tags')
  assert.equal(/** @type {{ need: number }} */ (capped.rejected[0].note).need, MAX_TAGS, '標記人數有上限')
})

test('排除帳號：逗號、頓號、換行、@ 與空白都能分開；Facebook 的名字保留空白', () => {
  const ig = applyRules([R('a.b', '+1'), R('c_d', '+1'), R('e_f', '+1')], { platform: 'ig', exclude: '@A.B\nc_d e_f' })
  assert.equal(ig.eligible.length, 0)
  const fb = applyRules([R('用戶 A', '+1'), R('用戶', '+1'), R('A', '+1')], { platform: 'fb', exclude: '用戶  a、用戶 Z' })
  assert.deepEqual(fb.eligible.map((x) => x.account), ['用戶', 'A'])
  assert.deepEqual(splitList(['  x ', '', 'y']), ['x', 'y'])
  assert.deepEqual(splitList('a b,c', true), ['a', 'b', 'c'])
  assert.deepEqual(splitList('a b,c'), ['a b', 'c'])
})

test('交給抽獎的名單：名字是畫面上的帳號，每則各算時 id 不重複、key 相同；留言內容放進 extra', () => {
  const r = applyRules(LIST, { platform: 'ig', keywords: '+1', exclude: 'my.shop', each: true })
  const people = toPeople(r, { commentLabel: '留言' })
  assert.deepEqual(people.slice(0, 2), [
    { id: 'c-user_a', key: 'c-user_a', name: '@user_a', extra: { 留言: '+1 @user_b @user_c' } },
    { id: 'c-user_b', key: 'c-user_b', name: '@user_b', extra: { 留言: '＋１ 想要' } },
  ])
  assert.equal(new Set(people.map((p) => p.id)).size, people.length)
  const second = people.find((p) => p.id === 'c-user_a#2')
  assert.ok(second)
  assert.equal(personKey(second), 'c-user_a', '抽獎引擎看得出是同一個人')
  assert.deepEqual(toPeople(r)[0].extra, {}, '沒給欄名就不放留言')
  assert.deepEqual(poolCount(people), { entries: 6, people: 4 })
  assert.equal(peopleSignature(people), peopleSignature(toPeople(r, { commentLabel: '留言' })))
  assert.notEqual(peopleSignature(people), peopleSignature(toPeople(r)))
  const fb = toPeople(applyRules([R('用戶 A', '+1')], { platform: 'fb' }))
  assert.deepEqual(fb[0], { id: 'c-用戶 a', key: 'c-用戶 a', name: '用戶 A', extra: {} })
})

test('留言開頭：一行、最多 40 個字，emoji 不會切一半', () => {
  assert.equal(excerpt('好可愛\n想抽'), '好可愛 想抽')
  assert.equal(excerpt(''), '')
  const long = '😍'.repeat(45)
  assert.equal(excerpt(long), `${'😍'.repeat(40)}…`)
})

test('排除帳號欄貼上一欄帳號：換行變逗號，前後補分隔；沒有換行就照瀏覽器預設', () => {
  assert.equal(pasteIntoList('', 0, 0, 'my.shop\nmy.staff\n'), 'my.shop, my.staff')
  assert.equal(pasteIntoList('@a', 2, 2, 'b\nc'), '@a, b, c')
  assert.equal(pasteIntoList('@a, @z', 3, 3, 'b\nc'), '@a,b, c,  @z', '游標在逗號後面：前面不再補逗號，後面補')
  assert.equal(pasteIntoList('x', 0, 1, 'b\r\nc'), 'b, c')
  assert.equal(pasteIntoList('x', 1, 1, 'single'), null)
})

test('符合資格的名單預覽：一個帳號一列、照第一次出現的順序；每則各算時 count 是則數，一人一次都是 1；人數、則數跟 summary 對得上', () => {
  const each = applyRules(LIST, { platform: 'ig', keywords: '+1', each: true })
  const rows = eligibleAccounts(each)
  assert.deepEqual(rows.map((a) => [a.key, a.count]), [['user_a', 2], ['user_b', 2], ['my.shop', 1], ['user_d', 1], ['user_e', 1]])
  assert.equal(rows.length, summary(each).people)
  assert.equal(rows.reduce((s, a) => s + a.count, 0), summary(each).entries)
  assert.equal(rows[0].display, each.eligible[0].display, '帳號照畫面上的樣子，不遮')
  const once = eligibleAccounts(applyRules(LIST, { platform: 'ig', keywords: '+1' }))
  assert.deepEqual(once.map((a) => [a.key, a.count]), [['user_a', 1], ['user_b', 1], ['my.shop', 1], ['user_d', 1], ['user_e', 1]])
  assert.deepEqual(eligibleAccounts(applyRules([], {})), [])
})

test('預覽名單的搜尋：不分大小寫與全形半形，開頭的 @ 可有可無；空白回整份；Facebook 的名字可以有空白', () => {
  const rows = eligibleAccounts(applyRules(LIST, { platform: 'ig', keywords: '+1' }))
  const keys = (q) => filterAccounts(rows, q).map((a) => a.key)
  assert.deepEqual(keys('USER_'), ['user_a', 'user_b', 'user_d', 'user_e'])
  assert.deepEqual(keys('@my.shop'), ['my.shop'])
  assert.deepEqual(keys('＠ＭＹ'), ['my.shop'], '全形')
  assert.deepEqual(keys('  user_d '), ['user_d'])
  assert.deepEqual(keys('zzz'), [])
  assert.equal(filterAccounts(rows, ''), rows, '空的回整份（同一個陣列，不重算）')
  assert.equal(filterAccounts(rows, '   '), rows)
  assert.equal(filterAccounts(rows, undefined), rows)
  const fb = eligibleAccounts(applyRules([R('用戶 A', '聖誕快樂'), R('用戶 B', '聖誕快樂'), R('用戶 A', '聖誕快樂 再一次')], { platform: 'fb', each: true }))
  assert.deepEqual(fb.map((a) => [a.display, a.count]), [['用戶 A', 2], ['用戶 B', 1]])
  assert.deepEqual(filterAccounts(fb, '用戶 b').map((a) => a.display), ['用戶 B'])
})

test('保存的設定：只有規則；讀回來的每個欄位各自驗，不合的不收', () => {
  const s = toSettings({ platform: 'fb', each: true, keywords: '+1', keywordMode: 'all', exclude: '範例小舖', minTags: 2, open: false, masked: true })
  assert.deepEqual(Object.keys(s).sort(), ['each', 'exclude', 'keywordMode', 'keywords', 'keywordsAuto', 'masked', 'minTags', 'open', 'platform', 'titleAuto'])
  assert.deepEqual(fromSettings(JSON.parse(JSON.stringify(s))), s)
  const auto = toSettings({ ...s, keywords: '聖誕快樂', keywordsAuto: true })
  assert.equal(fromSettings(JSON.parse(JSON.stringify(auto)))?.keywordsAuto, true, '範例預填的關鍵字存檔後還認得')
  assert.equal(fromSettings(JSON.parse(JSON.stringify(toSettings({ ...s, keywords: '聖誕快樂' }))))?.keywordsAuto, false, '自己打一樣的字，存檔後也認得是自己打的')
  assert.equal('keywordsAuto' in (fromSettings({ keywords: '聖誕快樂' }) ?? {}), false, '以前的存檔沒有這個欄位')
  assert.equal(fromSettings(null), null)
  assert.equal(fromSettings([]), null)
  assert.deepEqual(fromSettings({ platform: 'tiktok', each: 'yes', keywords: ['x'], keywordMode: 'some', minTags: 50, open: 1, masked: false }), {
    minTags: MAX_TAGS, masked: false,
  })
  assert.deepEqual(fromSettings({ minTags: -3.7 }), { minTags: 0 })
  const keywords = Array.from({ length: 120 }, (_, i) => `關鍵字${i}`).join(', ')
  assert.ok(keywords.length > 500)
  assert.deepEqual(fromSettings({ keywords }), { keywords }, '關鍵字再長也讀得回來：少了它，沒寫關鍵字的也抽得到')
  const exclude = Array.from({ length: 3000 }, (_, i) => `user_${i}`).join('\n')
  assert.ok(exclude.length > 20_000)
  assert.deepEqual(fromSettings({ exclude }), { exclude }, '排除帳號再長也讀得回來：少了它，排除的人又抽得到')
  assert.deepEqual(fromSettings({ minTags: Number.NaN, text: '貼上的原文' }), {}, '原文不在設定裡，就算有也不收')
})
