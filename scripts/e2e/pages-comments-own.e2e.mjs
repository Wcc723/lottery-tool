// 換頁走得到、換語系到同一頁，還有自己貼的留言抽獎（公告只能有得獎的人）
import { HOME, draw, finish, home, msg, sorted, start } from './lt.mjs'
const c = msg('comments').comments, C = (k) => `[data-lt-comments="${k}"]`
// Facebook 複製下來的樣子：名字、留言、時間、讚、回覆。乙的留言沒有寫到關鍵字
const PASTE = [['甲同學', '我要報名'], ['乙同學', '路過看看'], ['丙同學', '我要報名 +1'], ['丁同學', '我要報名！']].map((x) => [...x, '4天', '讚', '回覆'].join('\n')).join('\n')
export default [
  { name: '抽法選單每一個都點得到：到的那一頁標題對、選單亮在自己身上', path: HOME, on: ['phone', 'desktop'], async run(p, assert) {
    const tabs = await p.eval(() => [...document.querySelectorAll('.lt-modes__tab')].map((a) => [a.dataset.mode, a.href]))
    for (const id of ['list', 'numbers', 'wheel', 'yesno', 'teams', 'seats', 'comments']) assert.ok(tabs.some(([x]) => x === id), `選單少了 ${id}`)
    const h1 = { list: msg('home').h1, numbers: msg('home').h1, wheel: msg('wheel').h1, yesno: msg('yesno').h1, teams: msg('teams').h1, seats: msg('seats').h1, comments: msg('comments').h1 }
    for (const [id, href] of tabs) {
      await p.click(`.lt-modes__tab[data-mode="${id}"]`)
      await p.wait((x, url) => document.readyState === 'complete' && location.href === url && document.querySelector('.lt-modes__tab[aria-current]')?.dataset.mode === x, { args: [id, href], timeout: 15000 }); if (h1[id]) assert.equal(await p.text('h1'), h1[id], `${id} 的標題不對`)
    }
  } },
  { name: '換成英文：到同一支工具的英文頁，不是英文首頁；再換回來也一樣', path: `${HOME}teams/`, on: ['phone', 'desktop'], async run(p, assert) {
    const swap = async (lang) => { await p.click('[data-cs-lang] summary'); await p.nav(() => p.click(`[data-cs-lang] a[hreflang^="${lang}"]`)); return p.eval(() => [location.href, document.documentElement.lang, document.querySelector('h1').innerText.trim()]) }
    const zh = await p.eval(() => [location.href, document.documentElement.lang, document.querySelector('h1').innerText.trim()])
    const en = await swap('en'); assert.equal(en[0], 'https://www.casper.tw/lottery-tool/en/teams/'); assert.match(en[1], /^en/); assert.ok(/^[\x20-\x7e]+$/.test(en[2]), '英文頁的標題不是英文')
    assert.deepEqual(await swap('zh'), zh)
  } },
  { name: '自己貼的留言：合格的三位剛好各中一次，沒寫關鍵字的抽不到，公告只有得獎的人', path: `${HOME}comments/`, on: ['desktop'], reducedMotion: true, async run(p, assert) {
    await p.click(`${C('platform')} label:has(input[value="fb"])`); await p.fill(C('paste'), PASTE); await p.fill(C('keywords'), '我要報名')
    await p.wait((q) => document.querySelector(q).innerText.trim() === '3', { args: [C('eligible')] })
    const OK = ['甲同學', '丙同學', '丁同學'], notice = async () => { const n = (await p.clipboard()).length; await p.click(C('copy')); await p.wait((k) => window.__e2e.clip.length > k, { args: [n] }); return (await p.clipboard()).at(-1) }
    // 先抽兩位就看公告：還有一位合格、沒抽到的，才看得出公告有沒有多寫人
    await start(p); const won = [...await draw(p), ...await draw(p)]; await finish(p); await p.click(C('mask')); const two = await notice()
    for (const who of OK) assert.equal(two.includes(who), won.includes(who), `${who} ${won.includes(who) ? '得獎了公告卻沒有' : '沒得獎卻在公告上'}`)
    assert.ok(!two.includes('乙同學')); assert.ok(two.includes(c.announce.titlePlain))
    // 再把第三位也抽出來：三位都抽到才知道進去抽的是哪三個人，只抽兩位可能剛好沒碰到混進來的那一個
    await p.click(`text=${home.draw.continue}`); await p.wait('.lt-host__draw'); won.push(...await draw(p)); assert.deepEqual(sorted(won), sorted(OK), '抽到的應該剛好是有寫關鍵字的三位')
    await finish(p); const three = await notice(); for (const who of OK) assert.ok(three.includes(who), `公告少了 ${who}`); assert.ok(!three.includes('乙同學'))
  } },
]
