// 照畫面說的「分幾次接著貼在最下面」做：每一份都是整頁複製。人不能多（貼文內文、粉專、主辦），也不能少（第二份的第一個人）。
// 2026-12-25 正式站四個人抽到五、六個「人」，其中一個是「聖誕抽獎！留言 +1 就能參加」
import { HOME, drawTimes, sorted, start, tab } from './lt.mjs'
const C = (k) => `[data-lt-comments="${k}"]`
const PAGE = {
  fb: { who: ['王小明', '李小華', '陳大文', '林佳蓉'], show: (u) => u, head: ['Facebook', '我的小店', '5天 ·', '聖誕抽獎！留言 +1 就能參加', '所有心情：', '54', '12 則留言', '讚', '留言', '分享', '最相關'], one: (u, i) => [u, `+1 我是${u}`, `${i + 2}天`, '讚', '回覆', '分享'], foot: ['撰寫留言……'] },
  ig: { who: ['anna_1', 'bob_2', 'dora_4', 'eva_5'], show: (u) => `@${u}`, head: ['Instagram', '首頁', '搜尋', '探索', 'Reels', '訊息', '通知', '建立', '個人檔案', '更多', 'my.shop', '已驗證', '•', '追蹤', '台北市信義區', 'my.shop', '聖誕抽獎！留言 +1 並標記朋友，週五開獎', '3 週'], one: (u, i) => [u, `+1 我是${u}`, `${i + 2} 天`, '回覆'], foot: ['載入更多留言', '1,234 個讚', '11月28日', '新增留言……', '發佈', 'Meta', '關於', '© 2026 Instagram from Meta'] },
  threads: { who: ['anna_1', 'bob_2', 'dora_4', 'eva_5'], show: (u) => `@${u}`, head: ['首頁', '搜尋', 'my.shop', '5天', '聖誕抽獎！回覆 +1 並標記朋友', '1,024', '286', '回覆', '查看動態'], one: (u, i) => [u, `${i + 2}天`, `+1 我是${u}`, '3'], foot: ['登入或註冊 Threads'] },
}
const page = (k, from, to) => [...PAGE[k].head, ...PAGE[k].who.slice(from, to).flatMap((u, i) => PAGE[k].one(u, from + i)), ...PAGE[k].foot].join('\n')
const run = (k, second, keyword) => async (p, assert) => {
  const { who, show } = PAGE[k], count = (n) => p.wait((q, want) => document.querySelector(q).innerText.trim() === want, { args: [C('eligible'), String(n)] })
  await p.click(`${C('platform')} label:has(input[value="${k}"])`); await p.fill(C('paste'), page(k, 0, 2)); await p.fill(C('keywords'), keyword); await count(2)
  await p.fill(C('paste'), `${page(k, 0, 2)}\n${page(k, ...second)}`); await count(4)
  // 得獎者改成 4 位：四個人都抽出來，才看得到有沒有混進別的
  await tab(p, 2); await p.fill('.lt-prize:nth-child(1) .lt-stepper__input', '4')
  await start(p); assert.deepEqual(sorted(await drawTimes(p, 4)), sorted(who.map(show)))
}
const ALL = ['phone', 'desktop', 'safari', 'safari-desktop'], path = `${HOME}comments/`, reducedMotion = true
export default [
  { name: 'Facebook 分兩次貼，第二次全是新的留言：四個人各抽到一次', path, on: ALL, reducedMotion, run: run('fb', [2, 4], '+1') },
  { name: 'Facebook 分兩次貼，第二次是整頁再複製，沒設關鍵字：粉專和貼文內文不會中獎', path, on: ALL, reducedMotion, run: run('fb', [0, 4], '') },
  { name: 'Instagram 分兩次貼：主辦的貼文不會中獎', path, on: ALL, reducedMotion, run: run('ig', [2, 4], '') },
  { name: 'Threads 分兩次貼：原文不會中獎', path, on: ALL, reducedMotion, run: run('threads', [2, 4], '') },
]
