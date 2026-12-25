import test from 'node:test'
import assert from 'node:assert/strict'
import { analyze } from './parse.mjs'

// 頁面寫「可以分幾次接著貼在最下面，同一則只算一次」。照著做時（2026-12-25 正式站），第二份的貼文內文和主辦變成可以中獎的人，
// Facebook 第二份的第一個人不見。這裡把每一種版型 × 每一種重疊 × 從哪裡開始複製都走一遍，標準答案是「貼過的人，一人一則」

/** @typedef {{ p: string, nav: string[], post: string[], foot: string[], c: (u: string, i: number) => string[] }} Layout */
/** @type {Record<string, Layout>} */
const LAYOUTS = {
  'Instagram 整頁': { p: 'ig', nav: ['Instagram', '首頁', '搜尋', '探索', 'Reels', '訊息', '通知', '建立', '個人檔案', '更多'], post: ['my.shop', '已驗證', '•', '追蹤', '台北市信義區', 'my.shop', '聖誕抽獎！留言 +1 並標記朋友', '3 週'], foot: ['載入更多留言', '1,234 個讚', '11月28日', '新增留言……', '發佈', 'Meta', '關於', '© 2026 Instagram from Meta'], c: (u, i) => [u, `+1 我是${u}`, `${i + 2} 天`, ...(i % 3 ? [] : ['讚 2 個']), '回覆', ...(i % 4 ? [] : ['查看翻譯'])] },
  'Instagram 時間在前': { p: 'ig', nav: ['首頁', '搜尋', '探索'], post: ['my.shop', '•', '追蹤', 'my.shop', '3 週', '聖誕抽獎！留言 +1 並標記朋友'], foot: ['新增留言……'], c: (u, i) => [u, `${i + 2} 天`, `+1 我是${u}`, '讚 2 個', '回覆'] },
  Threads: { p: 'threads', nav: ['首頁', '搜尋'], post: ['my.shop', '2週', '聖誕抽獎！回覆 +1 並標記朋友', '1,024', '286', '回覆', '查看動態'], foot: ['登入或註冊 Threads'], c: (u, i) => [u, `${i + 2}天`, `+1 我是${u}`, '3'] },
  'Threads 英文': { p: 'threads', nav: ['Home', 'Search'], post: ['my.shop', '11/28/24', 'Holiday giveaway: reply +1 and tag a friend', '1.2K', '286', 'Replies', 'View activity'], foot: ['Log in or sign up for Threads'], c: (u, i) => [`${u} ${i + 2}d`, `+1 it's ${u}`, '2'] },
  Facebook: { p: 'fb', nav: ['Facebook'], post: ['我的小店', '5天 ·', '聖誕抽獎！留言 +1 就能參加', '所有心情：', '54', '12 則留言', '讚', '留言', '分享', '最相關'], foot: ['查看更多留言', '撰寫留言……'], c: (u, i) => [u, `+1 我是${u}`, ...(i % 2 ? ['3'] : []), `${i + 2}天`, '讚', '回覆', '分享'] },
  'Facebook 英文': { p: 'fb', nav: ['Facebook'], post: ['My Class Page', '2d ·', 'Giveaway! Comment below to enter.', 'All reactions:', '54', '12 comments', 'Like', 'Comment', 'Share', 'Most relevant'], foot: ['Write a comment…'], c: (u, i) => [u, `+1 count me in, ${u}`, `Like · Reply · ${i + 1}d`] },
}
const HANDLES = ['anna_1', 'bob_2', 'cat_3', 'dora_4', 'eva_5', 'finn_6', 'gina_7', 'hugo_8', 'iris_9', 'jack_10']
const ZH = ['王小明', '李小華', '陳大文', '林佳蓉', '張雅婷', '黃詩涵', '吳承翰', '鄭宇翔', '許雅筑', '周家瑋'], EN = ['Amy Lin', 'Bob Wu', 'Dora Ho', 'Eva Ko', 'Finn Reed', 'Gina Cole', 'Hugo Park', 'Iris Moss', 'Jack Yeh', 'Kim Lee']
/** 每一份貼第幾則到第幾則：全是新的、整頁再複製一次（含第一份）、前後重疊、三份 @type {[number, number][][]} */
const PARTS = [[[0, 2], [2, 4]], [[0, 2], [0, 4]], [[0, 3], [2, 5]], [[0, 1], [1, 2]], [[0, 1], [1, 5]], [[0, 5], [5, 6]], [[0, 3], [3, 6], [6, 9]], [[0, 3], [0, 6], [0, 9]], [[0, 4], [3, 7], [6, 10]]]
/** 從哪裡開始複製：整頁、從貼文、貼文中間、只有留言 @param {Layout} l @param {string} from */
const lead = (l, from) => (from === '整頁' ? [...l.nav, ...l.post] : from === '貼文' ? l.post : from === '貼文中間' ? l.post.slice(-Math.max(3, Math.floor(l.post.length / 2))) : [])

for (const [name, l] of Object.entries(LAYOUTS)) for (const names of l.p === 'fb' ? [ZH, EN] : [HANDLES]) test(`分幾次貼：${name}（${names[0]}…）`, () => {
  for (const parts of PARTS) for (const first of ['整頁', '貼文', '留言']) for (const from of ['整頁', '貼文', '貼文中間', '留言']) for (const foot of [true, false]) {
    if (first === '留言' && from === '貼文中間') continue // 兩份都沒有完整的貼文，分不出來哪一則是貼文，要靠「排除帳號」
    const text = parts.map(([s, e], k) => [...lead(l, k ? from : first), ...names.slice(s, e).flatMap((u, i) => l.c(u, s + i)), ...(foot ? l.foot : [])].join('\n')).join('\n')
    const want = [...new Set(parts.flatMap(([s, e]) => names.slice(s, e)))].sort()
    const got = analyze(text, l.p).records
    const where = `${JSON.stringify(parts)} 第一份從${first}、後面從${from}${foot ? '、有頁尾' : ''}`
    assert.deepEqual(got.map((r) => r.account).sort(), want, where)
    assert.ok(got.every((r) => r.text.startsWith('+1') && !r.text.includes('\n')), `${where}：${JSON.stringify(got.map((r) => r.text))}`)
  }
})

test('主辦自己的留言還在：只有跟貼文一模一樣的才不算', () => {
  const l = LAYOUTS['Instagram 整頁']
  const once = [...l.nav, ...l.post, ...l.c('anna_1', 0), ...l.c('my.shop', 1)].join('\n')
  assert.deepEqual(analyze(`${once}\n${once}`, 'ig').records.map((r) => r.account), ['anna_1', 'my.shop'])
})

// 另一家 AI 審這次修正時找到的貼法：只貼一次、留言內容剛好像按鈕或平台的字，人一個都不能少
/** @type {[string, string, string, string][]} */
const REAL = [
  ['IG 只留言區', 'ig', 'user_a⏎2 天⏎參加聖誕抽獎⏎祝大家聖誕快樂⏎@friend_1⏎好想抽到⏎1 個讚⏎回覆⏎user_b⏎1 天⏎參加聖誕抽獎⏎祝大家聖誕快樂⏎@friend_2⏎回覆', 'user_a,user_b'],
  ['Threads 短文', 'threads', 'shop⏎5 小時⏎聖誕抽獎+1⏎12⏎回覆⏎user_a⏎2 小時⏎聖誕抽獎+1⏎3⏎user_b⏎1 小時⏎聖誕抽獎+1', 'user_a,user_b'],
  ['FB 兩份無導覽', 'fb', '某某手作甜點⏎5 小時⏎聖誕抽獎活動開始啦！留言 +1 就抽蛋糕⏎所有心情：⏎50⏎20則留言⏎最相關⏎王小明⏎+1 好想吃⏎2 小時⏎讚⏎回覆⏎某某手作甜點⏎5 小時⏎聖誕抽獎活動開始啦！留言 +1 就抽蛋糕⏎所有心情：⏎50⏎20則留言⏎最相關⏎陳大文⏎+1⏎1 小時⏎讚⏎回覆', '王小明,陳大文'],
  ['FB 留言有平台名', 'fb', '最相關⏎王小明⏎+1⏎2小時⏎讚⏎回覆⏎林小華⏎最常滑⏎Instagram⏎Threads⏎1小時⏎讚⏎回覆⏎陳大文⏎+1⏎30分鐘⏎讚⏎回覆', '王小明,林小華,陳大文'],
  ['FB 留言寫所有留言', 'fb', '最相關⏎陳小美⏎+1⏎3小時⏎讚⏎回覆⏎王小明⏎記得切到⏎所有留言⏎才看得到全部⏎2小時⏎讚⏎回覆⏎林小華⏎謝謝提醒⏎1小時⏎讚⏎回覆', '陳小美,王小明,林小華'],
  ['IG 標記後換行追蹤', 'ig', 'host_shop⏎追蹤⏎追蹤並標記好友抽大獎！⏎3 天⏎user_a⏎@friend_1 +1⏎2 天⏎讚⏎回覆⏎user_b⏎@friend_2⏎追蹤⏎已分享！⏎1 天⏎讚⏎回覆⏎user_c⏎@friend_3 +1⏎5 小時⏎讚⏎回覆', 'user_a,user_b,user_c'],
  ['FB 留言+1 漏選回覆', 'fb', '最相關⏎陳小美⏎+1⏎3小時⏎讚⏎回覆⏎王小明⏎留言+1⏎2小時⏎讚⏎最相關⏎林小華⏎+1⏎1小時⏎讚⏎回覆', '陳小美,王小明,林小華'],
  ['Threads 貼文有平台名', 'threads', '首頁⏎搜尋⏎host_shop⏎3 小時⏎抽獎同步舉辦於：⏎Instagram⏎Facebook⏎留言 +1 抽好禮⏎回覆⏎user_a⏎1 小時⏎+1', 'user_a'],
  ['Threads 三層', 'threads', '首頁⏎搜尋⏎alice⏎5 小時⏎原話題貼文⏎bob⏎4 小時⏎接龍回覆⏎host_shop⏎3 小時⏎接在這樓底下辦抽獎，留言 +1！⏎回覆⏎user_a⏎1 小時⏎+1', 'user_a'],
  ['Threads 兩層沒導覽', 'threads', 'alice⏎5 小時⏎原話題貼文⏎host_shop⏎3 小時⏎接在這樓底下辦抽獎，留言 +1！⏎回覆⏎user_a⏎1 小時⏎+1', 'user_a'],
  ['FB 貼圖留言後接第二份', 'fb', '最相關⏎王小明⏎+1⏎2小時⏎讚⏎回覆⏎李小華⏎1小時⏎讚⏎回覆⏎我的小店⏎5天⏎抽獎⏎12 則留言⏎讚⏎留言⏎分享⏎最相關⏎陳大文⏎+1⏎1小時⏎讚⏎回覆', '王小明,李小華,陳大文'],
  ['IG 貼文一份展開一份沒有', 'ig', 'my.shop⏎追蹤⏎my.shop⏎聖誕抽獎！留言 +1 並標記朋友… 更多⏎3 週⏎user_a⏎+1⏎2 天⏎回覆⏎my.shop⏎聖誕抽獎！留言 +1 並標記朋友，週五開獎，獎品是蛋糕⏎3 週⏎user_b⏎+1⏎1 天⏎回覆', 'user_a,user_b'],
  ['FB 第二份的時間貼不出來', 'fb', '最相關⏎王小明⏎+1⏎2小時⏎讚⏎回覆⏎我的小店⏎·⏎抽獎開始⏎留言 +1⏎所有心情：⏎12⏎5 則留言⏎讚⏎留言⏎分享⏎最相關⏎陳大文⏎+1⏎1小時⏎讚⏎回覆', '王小明,陳大文'],
  ['FB 排序說明', 'fb', '王小明⏎抽我⏎2小時⏎讚⏎回覆⏎好物粉專⏎3天⏎留言抽獎！⏎所有心情：⏎50⏎12 則留言⏎3 次分享⏎讚 留言 分享⏎最相關⏎優先顯示最相關的留言，因此部分留言可能會遭到篩選。⏎林小華⏎+1⏎1小時⏎讚⏎回覆', '王小明,林小華'],
  ['Threads 先貼兩則，第二次從貼文開始、有重疊', 'threads', 'alice⏎2小時⏎抽我⏎bob⏎1小時⏎+1⏎host⏎3小時⏎留言抽獎！⏎查看動態⏎熱門⏎alice⏎2小時⏎抽我⏎carol⏎30分鐘⏎參加', 'alice,bob,carol'],
  ['Threads 先貼兩則，沒有重疊，時間比貼文新', 'threads', 'alice⏎2小時⏎抽我⏎bob⏎1小時⏎+1⏎host⏎3天⏎留言抽獎！⏎查看動態⏎熱門⏎carol⏎30分鐘⏎參加', 'alice,bob,carol'],
  ['Threads 第一份開頭有一行「通知」', 'threads', '通知⏎alice⏎2小時⏎抽我⏎bob⏎1小時⏎+1⏎carol⏎50分鐘⏎參加⏎dave⏎40分鐘⏎我要抽⏎首頁⏎搜尋⏎建立⏎通知⏎個人檔案⏎host⏎3小時⏎留言抽獎！⏎查看動態⏎熱門⏎eve⏎10分鐘⏎+1', 'alice,bob,carol,dave,eve'],
  ['IG 第一份漏選最後的「回覆」', 'ig', 'alice⏎2小時⏎抽我！⏎host⏎追蹤⏎host⏎留言抽獎！⏎3天⏎alice⏎2小時⏎抽我！⏎回覆⏎bob⏎1小時⏎參加⏎回覆', 'alice,bob'],
  ['FB 讚、留言、分享各一行', 'fb', '王小明⏎抽我⏎2小時⏎讚⏎回覆⏎好物粉專⏎3天⏎留言抽獎！⏎標記朋友⏎所有心情：⏎50⏎12 則留言⏎3 次分享⏎讚⏎留言⏎分享⏎最相關⏎林小華⏎+1⏎1小時⏎讚⏎回覆', '王小明,林小華'],
  ['FB 社團貼文', 'fb', '王小明⏎抽我⏎2小時⏎讚⏎回覆⏎好物社團⏎陳版主⏎3天⏎留言抽獎！⏎標記朋友⏎所有心情：⏎50⏎12 則留言⏎讚⏎留言⏎最相關⏎林小華⏎+1⏎1小時⏎讚⏎回覆', '王小明,林小華'],
  ['FB 第一份漏選最後的「讚、回覆」', 'fb', '王小明⏎抽我⏎2小時⏎讚⏎回覆⏎張大同⏎+1⏎1小時⏎好物粉專⏎3天⏎留言抽獎！⏎所有心情：⏎50⏎12 則留言⏎讚⏎留言⏎分享⏎最相關⏎林小華⏎+1⏎1小時⏎讚⏎回覆', '王小明,張大同,林小華'],
  ['IG 自己的貼文沒有「追蹤」', 'ig', 'alice⏎1天⏎抽我⏎回覆⏎my_shop⏎my_shop⏎留言抽獎！標記兩位好友⏎3天⏎bob⏎2小時⏎+1⏎回覆', 'alice,bob'],
  ['IG 共創貼文', 'ig', 'alice⏎抽我⏎1天⏎回覆⏎brand_a⏎和⏎brand_b⏎追蹤⏎brand_a⏎留言抽獎！標記兩位好友⏎3天⏎bob⏎+1⏎2小時⏎回覆', 'alice,bob'],
  ['Threads 貼文只有圖，整頁貼兩次', 'threads', '首頁⏎搜尋⏎host⏎3天⏎查看動態⏎熱門⏎alice⏎2小時⏎抽我⏎首頁⏎搜尋⏎host⏎3天⏎查看動態⏎熱門⏎alice⏎2小時⏎抽我⏎bob⏎1小時⏎+1', 'alice,bob'],
  ['Threads 上一層貼文，只貼一次', 'threads', '首頁⏎搜尋⏎mom⏎4天⏎上一層的貼文⏎host⏎3天⏎留言抽獎！⏎查看動態⏎熱門⏎mom⏎2小時⏎我也要⏎bob⏎1小時⏎+1', 'mom,bob'],
  ['Threads 上一層貼文，貼兩次', 'threads', 'mom⏎4天⏎上一層的貼文⏎host⏎3天⏎留言抽獎！⏎查看動態⏎熱門⏎bob⏎1小時⏎+1⏎mom⏎4天⏎上一層的貼文⏎host⏎3天⏎留言抽獎！⏎查看動態⏎熱門⏎bob⏎1小時⏎+1⏎amy⏎1小時⏎+1', 'bob,amy'],
  ['Threads 先貼兩則、都寫 2 天', 'threads', 'amy⏎2天⏎我想要⏎2⏎bob⏎2天⏎來抽⏎1⏎shop⏎2天⏎抽獎⏎12⏎回覆⏎cindy⏎1小時⏎參加⏎3', 'amy,bob,cindy'],
  ['FB 第一份最後一人沒選到「回覆」、第二份貼文沒有時間', 'fb', '最相關⏎王小明⏎我想要⏎1小時 讚 回覆⏎陳小華⏎來抽⏎1小時⏎好物店⏎抽獎⏎12 則留言⏎讚⏎留言⏎分享⏎最相關⏎李大明⏎參加⏎1小時 讚 回覆', '王小明,陳小華,李大明'],
  ['IG 下一個人標記上一個人', 'ig', 'amy⏎我想要⏎1小時 回覆⏎bob⏎來抽⏎1小時⏎cindy⏎@bob⏎1小時 回覆', 'amy,bob,cindy'],
  ['Threads 第一份只有主辦的回覆', 'threads', 'shop⏎作者⏎1小時⏎謝謝參加⏎2⏎首頁⏎搜尋⏎shop⏎2天⏎抽獎⏎12⏎回覆⏎amy⏎1小時⏎來抽⏎3', 'shop,amy'],
  ['IG 主辦回覆少選到「回覆」', 'ig', 'shop⏎追蹤⏎shop⏎抽獎⏎2天⏎amy⏎我想要⏎1小時 回覆⏎shop⏎謝謝參加⏎1小時⏎bob⏎來抽⏎1小時 回覆', 'amy,shop,bob'],
  ['IG 主辦回覆跟貼文同樣的字', 'ig', 'shop⏎Follow⏎shop⏎抽獎⏎2d⏎amy⏎我想要⏎1h Reply⏎shop⏎抽獎⏎1h Reply', 'amy,shop'],
  ['Threads 主辦回覆跟貼文同樣的字', 'threads', '首頁⏎搜尋⏎shop⏎2天⏎抽獎⏎12⏎回覆⏎amy⏎1小時⏎我想要⏎shop⏎作者⏎1小時⏎抽獎', 'amy,shop'],
  ['IG 標記自己、少選「Reply」', 'ig', 'shop⏎Follow⏎shop⏎Giveaway!⏎3d⏎amy⏎Nice!⏎2d Reply⏎bob⏎@bob⏎I want it!⏎1d 1 like', 'amy,bob'],
  ['Threads 同一行的 Author', 'threads', 'shop⏎3d⏎Giveaway time!⏎Replies⏎shop Author • 3d⏎Giveaway time! Please tag a friend!⏎amy⏎1d⏎Me too!', 'shop,amy'],
  ['Threads 先貼主辦回覆、都寫 1 小時', 'threads', 'shop⏎作者⏎1小時⏎謝謝⏎首頁⏎搜尋⏎shop⏎1小時⏎抽獎⏎回覆⏎amy⏎1小時⏎我要', 'shop,amy'],
  ['Threads 隔天同文的回覆', 'threads', 'shop⏎12月20日⏎抽獎⏎回覆⏎shop⏎12月21日⏎抽獎⏎amy⏎1天⏎我要', 'shop,amy'],
  ['Threads 跨年', 'threads', 'shop⏎12月30日⏎抽獎⏎回覆⏎shop⏎1月2日⏎抽獎⏎amy⏎1天⏎我要', 'shop,amy'],
  ['Threads 同一小時、開頭相同的回覆', 'threads', 'shop⏎5h⏎Giveaway time!⏎Replies⏎shop⏎5h⏎Giveaway time! Please tag a friend!⏎amy⏎1h⏎Me too!', 'shop,amy'],
  ['Threads 2mo 是兩個月', 'threads', 'parent⏎2mo⏎Original post⏎shop⏎3w⏎Giveaway!⏎Replies⏎amy⏎1w⏎Count me in!', 'amy'],
  ['Threads 寫年份的跨年', 'threads', 'host 2025年12月30日⏎抽獎⏎回覆⏎host 2026年1月2日⏎抽獎⏎alice 1h⏎參加', 'host,alice'],
  ['Threads 英文日期跨年', 'threads', 'host⏎12/30/25⏎giveaway⏎Replies⏎host⏎1/2/26⏎giveaway⏎alice⏎1h⏎me', 'host,alice'],
  ['Threads 上一層貼文在前一年', 'threads', 'mom⏎12/30/25⏎old post⏎host⏎1/2/26⏎giveaway⏎Replies⏎alice⏎1h⏎me', 'alice'],
  ['Threads 上一層貼文在去年底、沒寫年份', 'threads', 'mom⏎12月30日⏎舊的⏎host⏎1月2日⏎抽獎⏎回覆⏎alice⏎1h⏎我', 'alice'],
]
for (const [name, platform, text, want] of REAL) test(`貼法：${name}`, () => assert.equal(analyze(text.replace(/⏎/g, '\n'), platform).records.map((r) => r.account).join(','), want))
