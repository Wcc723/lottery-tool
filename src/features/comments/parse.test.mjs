// node --test src/features/comments/parse.test.mjs：留言抽獎的解析（原型 test/comments.test.mjs 的 Instagram、Threads、Facebook 解析）。
// 真實格式的貼上樣本在 fixtures/pastes.mjs（只給測試用）；畫面上的假範例另外在 sample.test.mjs 測。
import { test, describe } from 'node:test'
import assert from 'node:assert/strict'
import { accountKey, analyze, detect, displayOf, handleInfo, metaScan, nameLike, norm, parse, prepLines, suggest, validHandle } from './parse.mjs'
import { applyRules } from './rules.mjs'
import { FB_EN, IG_DESKTOP_EN, IG_DESKTOP_ZH, REALISTIC_EXCLUDE, TH_EN, realisticFb, realisticIg, realisticThreads } from './fixtures/pastes.mjs'

/** @param {string} text @param {import('./parse.mjs').Platform} p */
const recs = (text, p) => parse(text, p).map((r) => [r.account, r.text])

describe('Instagram', () => {
  test('原型的範例（設計稿的數字）：312 則、241 人，重複 48、沒有關鍵字 19、排除 4', () => {
    const a = analyze(realisticIg(), 'ig')
    assert.equal(a.records.length, 312)
    assert.equal(a.merged, 0)
    const once = applyRules(a.records, { platform: 'ig', keywords: '+1', exclude: REALISTIC_EXCLUDE.ig })
    assert.equal(once.people, 241)
    assert.deepEqual(once.counts, { dup: 48, kw: 19, ex: 4, tag: 0 })
    const each = applyRules(a.records, { platform: 'ig', keywords: '+1', exclude: REALISTIC_EXCLUDE.ig, each: true })
    assert.equal(each.eligible.length, 289)
    assert.equal(each.rejected.length, 23)
  })

  test('電腦版中文：導覽、貼文作者、說明文字、已驗證、讚、查看翻譯、頁尾都不是留言', () => {
    const a = analyze(IG_DESKTOP_ZH, 'ig')
    assert.deepEqual(a.records.map((r) => [r.account, r.text, r.time]), [
      ['yiting_c', '+1 想要這組！@xiaoming.w @peishan.tsai', '3週'],
      ['xiaoming.w', '+1\nwow', '3週'],
      ['peishan.tsai', '好可愛 想抽\n😍😍', '2週'],
      ['my.shop', '@peishan.tsai 記得 +1 喔', '2週'],
      ['wow', '', '3天'],
    ])
    assert.equal(a.skippedPost, 1, '貼文的說明文字略過')
    assert.equal(a.records[0].display, '@yiting_c')
  })

  test('電腦版英文：3w、12 likes、Reply、See translation，黏在一起的「2w1 likeReply」', () => {
    assert.deepEqual(recs(IG_DESKTOP_EN, 'ig'), [
      ['amy.teaches', '+1 @mr.lee_class @ms.garcia'],
      ['mr.lee_class', '+1 count me in'],
      ['ms.garcia', 'Love this! @amy.teaches'],
    ])
  })

  test('設計稿的格式、帳號與留言在同一行的舊版型、@標記的人不算留言者', () => {
    const board = 'user_a\n+1 想要這組！@user_b @user_c\n3 天　回覆\nuser_d\n＋1 @user_e 一起\n1 天　回覆'
    assert.deepEqual(recs(board, 'ig'), [['user_a', '+1 想要這組！@user_b @user_c'], ['user_d', '＋1 @user_e 一起']])
    const inline = 'user_a +1 想要\n3週 回覆\nUser.B 已驗證 +1 一起\n2週 讚 3 個 回覆'
    assert.deepEqual(recs(inline, 'ig'), [['user_a', '+1 想要'], ['user.b', '+1 一起']])
    const sticker = 'user_a\n2d Reply\nuser_b\n+1\n1d Reply'
    assert.deepEqual(recs(sticker, 'ig'), [['user_a', ''], ['user_b', '+1']])
  })

  test('時間在前的版型：帳號 / 3週（或「帳號 • 2週」）/ 留言 / 讚 N 個 / 回覆', () => {
    const zh = 'my.shop\n•\n追蹤\nmy.shop\n3週\n🎄 聖誕抽獎 🎄 留言 +1 並標記兩位朋友\nuser_a\n3週\n+1 想要這組！@user_b\n讚 2 個\n回覆\n查看翻譯\n' +
      'user_b • 2週\n+1 @user_a\n回覆\nwow\n1天\nwow\n回覆'
    const a = analyze(zh, 'ig')
    assert.deepEqual(a.records.map((r) => [r.account, r.text, r.time]), [
      ['user_a', '+1 想要這組！@user_b', '3週'], ['user_b', '+1 @user_a', '2週'], ['wow', 'wow', '1天'],
    ])
    assert.equal(a.skippedPost, 1)
    const en = 'user_a\n3w\n+1 @user_b\nuser_b\n2w\n+1 me too\n12 likes'
    assert.deepEqual(recs(en, 'ig'), [['user_a', '+1 @user_b'], ['user_b', '+1 me too']], '沒複製到 Reply 也行')
  })

  test('分幾次貼（前後重疊）：同一則只算一次；同樣的字不同天留的算兩則', () => {
    const part1 = 'user_a\n+1\n3 天　回覆\nuser_b\n+1 想要\n2 天　回覆'
    const part2 = 'user_b\n+1 想要\n2 天　回覆\nuser_c\n+1 🎄\n1 天　回覆'
    const a = analyze(`${part1}\n${part2}`, 'ig')
    assert.deepEqual(a.records.map((r) => r.account), ['user_a', 'user_b', 'user_c'])
    assert.equal(a.merged, 1)
    assert.equal(analyze('user_a\n+1\n3 天　回覆\nuser_a\n+1\n1 天　回覆', 'ig').records.length, 2)
  })

  test('CRLF、不換行空白、零寬字元、全形數字的時間', () => {
    assert.deepEqual(recs('user_a​\r\n+1 想要\r\n３　天　回覆\r\n', 'ig'), [['user_a', '+1 想要']])
  })
})

describe('Threads', () => {
  test('原型的範例：略過原文，28 則回覆、22 人；回覆裡的換行留著，計數拿掉', () => {
    const a = analyze(realisticThreads(), 'threads')
    assert.equal(a.records.length, 28)
    assert.equal(a.skippedPost, 1)
    assert.deepEqual(a.records[0], { account: 'yiting_c', display: '@yiting_c', text: '+1 想要這組！@xiaoming.w', time: '4天' })
    assert.equal(a.records.find((r) => r.account === 'tsunghan_lee')?.text, '+1\n已追蹤 已分享到限動 @weijie.lin')
    assert.equal(applyRules(a.records, { platform: 'threads', keywords: '+1', exclude: REALISTIC_EXCLUDE.threads }).people, 22)
  })

  test('英文介面：同一行的「帳號 3d」、Verified、Author、Edited、Translate、計數', () => {
    const a = analyze(TH_EN, 'threads')
    assert.equal(a.skippedPost, 1)
    assert.deepEqual(a.records.map((r) => [r.account, r.text, r.time]), [
      ['amy.teaches', '+1 @mr.lee_class', '3d'],
      ['mr.lee_class', '+1 @amy.teaches\n@ms.garcia', '2d'],
      ['my.shop', 'Thanks everyone! Winners on Friday', '1d'],
      ['ms.garcia', 'So fun +1', '12h'],
    ])
  })
})

describe('Facebook', () => {
  test('原型的範例：有空白的名字、徽章、心情數、只寫「讚」的留言、貼圖', () => {
    const a = analyze(realisticFb(), 'fb')
    assert.equal(a.records.length, 25)
    const by = (/** @type {string} */ n) => a.records.find((r) => r.account === n)
    assert.equal(by('My Shop 手作小舖')?.text, '謝謝大家參加，週五晚上開獎', '「作者」徽章拿掉')
    assert.equal(by('Yiting Chen')?.text, '+1 Love it', '「讚 · 回覆 · 3 天」那一列')
    assert.equal(by('楊欣怡')?.text, '讚', '只寫「讚」的留言')
    assert.equal(by('邱雅雯')?.text, '', '貼圖沒有文字')
    assert.equal(by('Amy Lin')?.display, 'Amy Lin', 'Facebook 的名字不加 @')
    const r = applyRules(a.records, { platform: 'fb', keywords: '+1', exclude: REALISTIC_EXCLUDE.fb, minTags: 3 })
    assert.equal(r.people, 18, 'Facebook 不檢查標記人數')
    assert.equal(r.counts.tag, 0)
  })

  test('英文介面：Most relevant、Top fan、Follow、Author、Like · Reply · 1d、View all 3 replies', () => {
    assert.deepEqual(recs(FB_EN, 'fb'), [
      ['Amy Garcia', 'Count me in!'],
      ['Mr Lee', 'So excited'],
      ['My Class Page', 'Thanks all'],
      ['Jordan Smith', 'Like'],
      ['Kim Nguyen', ''],
    ])
  })

  test('範例的名字「用戶 A」：中文接空白接英文字母也認得', () => {
    const text = '最相關\n用戶 A\n+1 想要\n4天\n讚\n回覆\n用戶 AB\n+1 用戶 C\n3天讚回覆'
    assert.deepEqual(recs(text, 'fb'), [['用戶 A', '+1 想要'], ['用戶 AB', '+1 用戶 C']])
  })
})

describe('平台判斷與小工具', () => {
  test('detect 認得每一種貼上；選錯平台時建議換，選對了不建議', () => {
    assert.equal(detect(realisticIg())?.best, 'ig')
    assert.equal(detect(realisticThreads())?.best, 'threads')
    assert.equal(detect(realisticFb())?.best, 'fb')
    assert.equal(suggest(realisticFb(), 'ig'), 'fb')
    assert.equal(suggest(realisticThreads(), 'fb'), 'threads')
    assert.equal(suggest(realisticThreads(), 'ig'), 'threads')
    assert.equal(suggest(realisticIg(), 'threads'), 'ig')
    assert.equal(suggest(realisticIg(), 'ig'), null)
    assert.equal(detect('   \n '), null)
    assert.equal(suggest('', 'ig'), null)
  })

  test('帳號、時間列、名字的判斷', () => {
    assert.deepEqual(handleInfo(norm('my.shop 已驗證')), { handle: 'my.shop', follow: false, author: false })
    assert.deepEqual(handleInfo(norm('my.shop • 追蹤')), { handle: 'my.shop', follow: true, author: false })
    assert.deepEqual(handleInfo(norm('@User_A')), { handle: 'user_a', follow: false, author: false })
    assert.equal(handleInfo('已追蹤'), null)
    assert.equal(validHandle('.user'), false)
    assert.equal(validHandle('user..a'), false)
    assert.equal(validHandle('12345'), false, '要有英文字母')
    assert.equal(metaScan('3 週 讚 2 個 回覆', 'ig').ok, true)
    assert.equal(metaScan('2w1 likeReply', 'ig').ok, true)
    assert.equal(metaScan('+1 想要', 'ig').ok, false)
    assert.equal(metaScan('讚 · 回覆 · 3 天', 'fb').ok, true)
    assert.equal(nameLike('用戶 A'), true)
    assert.equal(nameLike('+1 想要'), false)
    assert.equal(accountKey('  @User_A '), 'user_a')
    assert.equal(accountKey('用戶  A'), '用戶 a')
    assert.equal(displayOf('user_a', 'ig'), '@user_a')
    assert.equal(displayOf('用戶 A', 'fb'), '用戶 A')
    assert.equal(prepLines('a\r\n\r\n  \nb').length, 2)
  })

  test('不認得的平台當 Instagram；空白輸入沒有留言', () => {
    assert.equal(analyze('user_a\n+1\n1 天　回覆', 'tiktok').platform, 'ig')
    assert.deepEqual(analyze('', 'fb'), { platform: 'fb', records: [], merged: 0, skippedPost: 0, lines: 0 })
  })
})

test('留言猜數字：整則只寫一個數字，內容不能當成按讚數拿掉', () => {
  const fb = recs('王小明\n599\n3天\n讚\n回覆\n李小華\n600\n3天\n讚\n回覆\n張大同\n我猜599\n3天\n讚\n回覆', 'fb')
  assert.deepEqual(fb, [['王小明', '599'], ['李小華', '600'], ['張大同', '我猜599']])
  const th = recs('user_a\n3天\n599\nuser_b\n3天\n600\n12\nuser_c\n3天\n我猜599\n4', 'threads')
  assert.deepEqual(th, [['user_a', '599'], ['user_b', '600'], ['user_c', '我猜599']], '後面的才是按讚數')
  assert.deepEqual(recs('user_a\n3天\n讚\n599\nuser_b\n3天\n600\n讚\n12', 'threads'), [['user_a', ''], ['user_b', '600']], '只貼圖的留言，「讚」後面的是按讚數')
  assert.deepEqual(recs('王小明\n3天\n讚\n回覆\n12\n李小華\n600\n3天\n讚\n回覆\n3', 'fb'), [['王小明', ''], ['李小華', '600']])
})
