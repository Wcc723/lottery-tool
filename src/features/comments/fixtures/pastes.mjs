// 測試專用：原型的真實格式貼上樣本（真實感的帳號與名字只放這裡，不出現在畫面；畫面上的範例在 ../sample.mjs，一看就是假的）。
// 1. realisticIg、realisticThreads、realisticFb：原型 views/comments.js 第 646 到 903 行的範例產生器原樣搬來（設計稿的數字：
//    Instagram 312 則、241 人，重複 48、沒有關鍵字 19、排除 4；Threads 28 則回覆、22 人；Facebook 25 則、18 人），
//    用來確認移植過來的解析與規則跟原型一模一樣
// 2. IG_DESKTOP_ZH、IG_DESKTOP_EN、TH_EN、FB_EN：電腦版整頁複製的版型（導覽、貼文、徽章、按鈕、頁尾）
// 只有 *.test.mjs import 這個檔；它不在 client 程式裡用到。
/* eslint-disable */

export const REALISTIC_TOTAL = { ig: 450, threads: null, fb: 27 };
export const REALISTIC_EXCLUDE = { ig: '@my.shop, @staff_amy', threads: '@my.shop, @staff_amy', fb: 'My Shop 手作小舖, Amy Lin' };
export const REALISTIC_WINNERS = {
    ig: [['得獎者', 'green', ['@xiaoming.w', '@yiting_c', '@chiahao_lin']], ['備取', 'cyan', ['@hsinyi.kuo', '@tsunghan_lee']]],
    threads: [['得獎者', 'green', ['@xiaoming.w', '@yiting_c', '@chiahao_lin']], ['備取', 'cyan', ['@hsinyi.kuo', '@tsunghan_lee']]],
    fb: [['得獎者', 'green', ['王小明', '陳怡君', '林家豪']], ['備取', 'cyan', ['張雅婷', '李宗翰']]]
  };

function lcg(seed) {
  var s = seed >>> 0;
  return function (n) { s = (Math.imul(s, 1103515245) + 12345) >>> 0; return (s >>> 8) % n; };
}

var GIVEN = ['weijie', 'guanyu', 'xinyi', 'pohan', 'szuyu', 'junhong', 'yawen', 'zhiming', 'shufen', 'jianhong', 'meiling', 'yizhen',
  'chengen', 'pinyan', 'ziqing', 'yanting', 'yongqing', 'jiaming', 'jiaying', 'yucheng', 'zhiyu', 'junjie', 'xiaohan', 'guanting',
  'jingyi', 'zhenyu', 'youzhen', 'mingzhe', 'yuting', 'xiaowen', 'shuhao', 'huiru', 'kaiwen', 'hanyu', 'ruoxi', 'enqi', 'boyu',
  'tingyu', 'wenhsuan', 'yichen', 'peiyu', 'shengwei', 'chiaying', 'yunting', 'hsuanyu', 'tzuhan', 'chunyi', 'minghan'];
var SUR = ['chen', 'lin', 'huang', 'chang', 'lee', 'wang', 'wu', 'liu', 'tsai', 'yang', 'hsu', 'cheng', 'hsieh', 'kuo', 'hung',
  'tseng', 'chiu', 'liao', 'lai', 'chou', 'su', 'yeh', 'chuang', 'lu', 'ho'];
var PATTERNS = [
  function (g, s) { return g + '.' + s; }, function (g, s) { return g + '_' + s.charAt(0); }, function (g, s) { return s + '.' + g; },
  function (g, s) { return g + '_' + s; }, function (g, s, d) { return g + s.charAt(0) + d; }, function (g) { return 'its.' + g; },
  function (g) { return g + '.daily'; }, function (g, s, d) { return g + '_' + d; }, function (g) { return 'im_' + g; },
  function (g, s) { return g + '.' + s + '.tw'; }, function (g) { return g + '_life'; }, function (g) { return 'hi.' + g; },
  function (g, s) { return s + '_' + g; }, function (g) { return g + '.cat'; }, function (g, s, d) { return g + '.' + d; }
];

export function realisticIg() {
  var rnd = lcg(20271224);
  var out = [];
  function block(handle, text, meta, extra) {
    out.push(handle);
    if (extra && extra.verified) out.push('已驗證');
    out.push(text, meta);
    if (extra && extra.after) out.push(extra.after);
  }
  /* the board's six comments, verbatim */
  out.push('yiting_c', '+1 想要這組！@xiaoming.w @peishan.tsai', '3 天　回覆',
    'xiaoming.w', '+1 已追蹤 已分享', '3 天　回覆',
    'peishan.tsai', '好可愛 想抽', '2 天　回覆',
    'my.shop', '謝謝大家參加，週五晚上開獎', '2 天　回覆',
    'yiting_c', '+1 再留一次', '1 天　回覆',
    'chiahao_lin', '＋1 @yating.chang 一起', '1 天　回覆');
  block('shihhan.h', '+1 想要 🙏', '23 小時　讚 1 個　回覆');
  block('hsinyi.kuo', '+1 @pinyu.liu 一起抽', '23 小時　回覆');
  block('shihhan.h', '+1 +1', '22 小時　回覆');
  block('chengan.wu', '已追蹤', '22 小時　回覆');
  block('tsunghan_lee', '+1 希望中獎 ✨', '21 小時　回覆');
  block('yuhsiang_cheng', '+1', '21 小時　回覆');
  block('staff_amy', '大家記得追蹤 @my.shop 喔 ❤️', '20 小時　回覆');
  block('yuhsiang_cheng', '+1 再一次', '20 小時　回覆');
  block('pinyu.liu', '@hsinyi.kuo 快來', '19 小時　回覆');
  block('yuhsiang_cheng', '+1 第三次許願 🙏', '19 小時　回覆');

  var taken = {};
  ['yiting_c', 'xiaoming.w', 'peishan.tsai', 'my.shop', 'chiahao_lin', 'yating.chang', 'shihhan.h', 'hsinyi.kuo', 'chengan.wu',
    'tsunghan_lee', 'yuhsiang_cheng', 'staff_amy', 'pinyu.liu'].forEach(function (h) { taken[h] = true; });
  var pool = [];
  for (var guard = 0; pool.length < 300 && guard < 5000; guard++) {
    var h = PATTERNS[rnd(PATTERNS.length)](GIVEN[rnd(GIVEN.length)], SUR[rnd(SUR.length)], String(10 + rnd(90)));
    if (taken[h]) continue;
    taken[h] = true;
    pool.push(h);
  }
  var eligible = ['yiting_c', 'xiaoming.w', 'chiahao_lin', 'shihhan.h', 'hsinyi.kuo', 'tsunghan_lee', 'yuhsiang_cheng'];
  var used = { yiting_c: ['+1 想要這組！@xiaoming.w @peishan.tsai', '+1 再留一次'] };
  var next = 0;
  function newHandle() { return pool[next++]; }
  function mention() { return '@' + pool[rnd(pool.length)]; }
  var PLUS = ['+1', '+1 想要！', '+1 好想要 🙏', '+1 已追蹤 已分享', '+1 已分享到限動', '＋1 拜託讓我中一次', '+1 期待開獎 ✨',
    '+1 這組好美', '+1 送給自己的聖誕禮物 🎄', '+1 希望中獎', '+1+1', '+1 已按讚已追蹤', '想要 +1', '+1 好可愛 😍',
    '+1\n已追蹤 已分享', '+1 第一次留言 希望好運', '+1 求中 🙏🙏', '+1 {m}', '+1 {m} {m}', '+1 {m} 一起抽', '+1 跟 {m} 一起許願',
    '+1 {m}\n快來一起抽', '+1 Love this set! 🎄'];
  var DUP = ['+1 再留一次', '+1 再來', '+1 多留一則增加機會', '+1 再許願一次 🙏', '+1 again', '+1 {m}', '+1 第二次 ✨', '+1 拜託拜託'];
  var KW = ['好可愛 想抽', '已追蹤', '想要！', '好美 😍', '請問什麼時候開獎？', '❤️❤️❤️', '已分享', '{m} 快來', '這個顏色好看',
    '想抽 拜託', '求中', '已追蹤 已分享', 'So cute, I want one!', '可以寄外島嗎？', '{m} {m} 看這個', '已私訊'];
  function fill(t) { return t.replace(/\{m\}/g, mention); }
  function pickUnused(list, account) {
    var u = used[account] || (used[account] = []);
    for (var tries = 0; tries < 20; tries++) {
      var t = list[rnd(list.length)];
      if (t.indexOf('{m}') < 0 && u.indexOf(t) >= 0) continue;
      t = fill(t);
      if (u.indexOf(t) >= 0) continue;
      u.push(t);
      return t;
    }
    var f = list[0] + ' ' + (u.length + 1);
    u.push(f);
    return f;
  }
  var events = [];
  var k;
  for (k = 0; k < 234; k++) events.push('new');
  for (k = 0; k < 44; k++) events.push('dup');
  for (k = 0; k < 16; k++) events.push('kw');
  events.push('ex', 'ex');
  for (k = events.length - 1; k > 0; k--) { var j = rnd(k + 1); var tmp = events[k]; events[k] = events[j]; events[j] = tmp; }
  var verifiedLeft = 3, collapsedLeft = 5, exIdx = 0, prev = 'xiaoming.w';
  var N = events.length;
  for (k = 0; k < N; k++) {
    var time = k < 250 ? (18 - Math.floor(k * 18 / 250)) + ' 小時' : (55 - Math.floor((k - 250) * 54 / 46)) + ' 分鐘';
    var likes = rnd(5) === 0 ? '讚 ' + (1 + rnd(12)) + ' 個　' : '';
    var type = events[k], account, text, extra = null;
    if (type === 'new') {
      account = newHandle();
      text = pickUnused(PLUS, account);
      eligible.push(account);
      if (verifiedLeft > 0 && rnd(40) === 0) { extra = { verified: true }; verifiedLeft--; }
    } else if (type === 'dup') {
      account = eligible[rnd(eligible.length)];
      text = pickUnused(DUP, account);
    } else if (type === 'kw') {
      account = rnd(10) < 6 ? newHandle() : eligible[rnd(eligible.length)];
      text = pickUnused(KW, account);
    } else {
      account = exIdx++ === 0 ? 'my.shop' : 'staff_amy';
      text = account === 'my.shop' ? '@' + prev + ' 謝謝支持 ❤️' : '@' + prev + ' 記得追蹤 @my.shop 喔';
    }
    if (/[A-Za-z]{4,}/.test(text.replace(/@[\w.]+/g, ''))) extra = Object.assign({}, extra, { after: '查看翻譯' });
    block(account, text, time + '　' + likes + '回覆', extra);
    if (type === 'ex') out.push('隱藏回覆');
    else if (type === 'new' && collapsedLeft > 0 && rnd(45) === 0) { out.push('查看全部 ' + (2 + rnd(3)) + ' 則回覆'); collapsedLeft--; }
    prev = account;
  }
  out.push('載入更多留言');
  return out.join('\n');
}

var TH_REPLIES = [
  ['yiting_c', '4天', '+1 想要這組！@xiaoming.w', ['3', '1']],
  ['xiaoming.w', '4天', '+1 @yiting_c 一起許願', ['2']],
  ['peishan.tsai', '4天', '好可愛 想抽 @hsinyi.kuo', ['1'], { verified: true }],
  ['hsinyi.kuo', '4天', '+1 @peishan.tsai 衝', []],
  ['chiahao_lin', '3天', '＋1 @yating.chang 一起', ['4', '1']],
  ['my.shop', '3天', '@peishan.tsai 記得回覆 +1 才算喔！', ['5'], { author: true }],
  ['yating.chang', '3天', '+1 被標記來的 @chiahao_lin 謝啦', []],
  ['tsunghan_lee', '3天', '+1\n已追蹤 已分享到限動 @weijie.lin', ['2']],
  ['shihhan.h', '3天', '+1 @kaiwen_tsai', []],
  ['kaiwen_tsai', '2天', 'Love this! +1 @shihhan.h', ['1'], { translate: true }],
  ['weijie.lin', '2天', '+1 希望中獎 ✨ @tsunghan_lee', []],
  ['yiting_c', '2天', '+1 再留一次 @peishan.tsai', []],
  ['chengan.wu', '2天', '已追蹤', []],
  ['guanyu.chen', '2天', '+1 @szuyu_w @pohan.lee', ['3'], { edited: true }],
  ['szuyu_w', '2天', '+1 @guanyu.chen 我來了', []],
  ['pohan.lee', '1天', '+1 求中 🙏 @szuyu_w', []],
  ['staff_amy', '1天', '提醒大家：週五晚上 9 點開獎喔！', ['6']],
  ['yawen.hsu', '1天', '+1 @meiling_k', []],
  ['meiling_k', '1天', '+1 @yawen.hsu 一起', ['1']],
  ['junhong_wu', '20小時', '+1', []],
  ['zhiyu.lai', '18小時', '+1 @jiaying.c\n好想要這個香味', ['2']],
  ['jiaying.c', '15小時', '+1 @zhiyu.lai', []],
  ['pinyu.liu', '12小時', '@hsinyi.kuo 快來', []],
  ['yuhsiang_cheng', '9小時', '+1 @yuting.l', []],
  ['yuting.l', '6小時', '+1 @yuhsiang_cheng 感謝標記', []],
  ['xiaohan_lin', '3小時', '+1 @mingzhe.h 🎄', ['1']],
  ['mingzhe.h', '2小時', '+1 @xiaohan_lin', []],
  ['huiru.chou', '45分鐘', '+1 最後衝一波 @shuhao_c', []]
];
export function realisticThreads() {
  var out = ['首頁', '搜尋', '動態', '個人檔案', '更多',
    'my.shop', '5天', '🎄 聖誕抽獎 🎄', '回覆「+1」並標記一位朋友，週五晚上 9 點抽 3 位送手作香氛蠟燭。', '1,024', '286', '32', '18',
    '回覆', '查看動態'];
  TH_REPLIES.forEach(function (r) {
    var o = r[4] || {};
    out.push(r[0]);
    if (o.verified) out.push('已驗證');
    if (o.author) out.push('作者');
    out.push(r[1]);
    if (o.edited) out.push('已編輯');
    out.push(r[2]);
    if (o.translate) out.push('翻譯');
    r[3].forEach(function (c) { out.push(c); });
  });
  return out.join('\n');
}

var FB_COMMENTS = [
  ['陳怡君', '+1 想要這組！', ['2'], ['4天', '讚', '回覆', '分享']],
  ['王小明', '+1 已分享', [], ['4天', '讚', '回覆']],
  ['蔡佩珊', '好可愛 想抽', ['1'], ['4天', '讚', '回覆'], '頭號粉絲'],
  ['林家豪', '＋1 張雅婷 一起', [], ['3天讚回覆']],
  ['My Shop 手作小舖', '謝謝大家參加，週五晚上開獎', ['5'], ['3天', '讚', '回覆'], null, '作者'],
  ['張雅婷', '+1 被家豪標記來的', [], ['3天', '讚', '回覆']],
  ['Yiting Chen', '+1 Love it', [], ['讚 · 回覆 · 3 天']],
  ['陳怡君', '+1 再留一次', [], ['2天', '讚', '回覆']],
  ['李宗翰', '+1\n已按讚 已分享', ['3'], ['2天', '讚', '回覆']],
  ['黃詩涵', '+1 🙏🙏', [], ['2天', '讚', '回覆']],
  ['吳承翰', '已分享', [], ['2天', '讚', '回覆'], null, null, '查看全部 2 則回覆'],
  ['鄭宇翔', '+1', [], ['1天', '讚', '回覆']],
  ['許雅筑', '+1 希望中獎 ✨', ['1'], ['1天', '讚', '回覆']],
  ['Amy Lin', '提醒：週五晚上 9 點開獎喔！', [], ['1天', '讚', '回覆'], null, '管理員'],
  ['周家瑋', '+1 好想要', [], ['1天', '讚', '回覆']],
  ['Peishan Tsai', '+1', [], ['22小時', '讚', '回覆']],
  ['劉冠宇', '+1 拜託', [], ['20小時', '讚', '回覆']],
  ['楊欣怡', '讚', [], ['18小時', '讚', '回覆']],
  ['郭柏翰', '+1 第一次留言 希望好運', [], ['15小時', '讚', '回覆']],
  ['洪思妤', '+1', ['2'], ['12小時', '讚', '回覆', '已編輯']],
  ['曾俊宏', '+1 已追蹤粉專', [], ['9小時', '讚', '回覆']],
  ['邱雅雯', '', [], ['7小時', '讚', '回覆']],
  ['廖志明', '+1 期待', [], ['5小時', '讚', '回覆'], null, null, '王小明已回覆 · 1 則回覆'],
  ['賴淑芬', '+1 🎄', [], ['2小時', '讚', '回覆']],
  ['謝建宏', '+1', [], ['45分鐘', '讚', '回覆']]
];
export function realisticFb() {
  var out = ['My Shop 手作小舖', '5天', '🎄 聖誕抽獎 🎄 留言「+1」就能參加，週五晚上 9 點抽 3 位送手作香氛蠟燭！',
    '所有心情：', '1,024', '你、王小明和其他 1,022 人', '186 則留言', '32 次分享', '讚', '留言', '分享', '最相關'];
  FB_COMMENTS.forEach(function (c) {
    if (c[4]) out.push(c[4]);
    out.push(c[0]);
    if (c[5]) out.push(c[5]);
    if (c[1]) out.push(c[1]);
    c[2].forEach(function (x) { out.push(x); });
    c[3].forEach(function (x) { out.push(x); });
    if (c[6]) out.push(c[6]);
  });
  out.push('查看更多留言', '撰寫留言……');
  return out.join('\n');
}

// ── 電腦版整頁複製的版型（原型 test/comments.test.mjs） ──

export const IG_DESKTOP_ZH = `Instagram
首頁
搜尋
探索
Reels
訊息
通知
建立
個人檔案
更多
my.shop
已驗證
•
追蹤
台北市信義區
my.shop
🎄 聖誕抽獎 🎄 留言 +1 並標記兩位朋友，週五晚上開獎！
3 週
yiting_c
+1 想要這組！@xiaoming.w @peishan.tsai
3 週
讚 2 個
回覆
查看翻譯
查看全部 3 則回覆
xiaoming.w
已驗證
+1
wow
3 週讚 1 個回覆
peishan.tsai
好可愛 想抽
😍😍
2 週
回覆
隱藏回覆
my.shop
@peishan.tsai 記得 +1 喔
2 週
回覆
wow
3 天
回覆
載入更多留言
1,234 個讚
11月28日
新增留言……
發佈
Meta
關於
部落格
© 2026 Instagram from Meta`;

export const IG_DESKTOP_EN = `my.shop
Verified
•
Follow
my.shop Holiday giveaway! Comment +1 and tag 2 friends 🎁
3w
amy.teaches
+1 @mr.lee_class @ms.garcia
3w
12 likes
Reply
See translation
View all 4 replies
mr.lee_class
+1 count me in
2w1 likeReply
Hide replies
ms.garcia
Love this! @amy.teaches
5d
Reply
Load more comments
Add a comment…
Post`;

export const TH_EN = `Home
Search
my.shop
11/28/24
Holiday giveaway: reply +1 and tag a friend
1.2K
286
Replies
View activity
amy.teaches 3d
+1 @mr.lee_class
2
mr.lee_class
Verified
2d
Edited
+1 @amy.teaches
@ms.garcia
1
my.shop
Author
1d
Thanks everyone! Winners on Friday
Translate
ms.garcia
12h
So fun +1
Log in or sign up for Threads`;

export const FB_EN = `Facebook
My Class Page
2d ·
Giveaway! Comment below to enter.
All reactions:
54
12 comments
Like
Comment
Share
Most relevant
Top fan
Amy Garcia
Count me in!
3
2d
Like
Reply
Share
Mr Lee · Follow
So excited
Like · Reply · 1d
View all 3 replies
My Class Page
Author
Thanks all
1d
Like
Reply
Jordan Smith
Like
5h
Like
Reply
Kim Nguyen
Edited
2h
Like
Reply
Write a comment…`;
