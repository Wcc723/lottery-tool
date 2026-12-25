// 抽過、重新整理、清掉得獎名單，再抽一次：抽的一定還是自己的人。
// 留言抽獎貼的留言不存檔，重新整理後框裡換回範例，以前按「開始抽獎」就抽到 @user_cd 這種範例帳號（2026-12-26 體驗抽驗在正式站遇到）。
// 其他頁的名單有存，每一頁都照一樣的路走一次
import { HOME, draw, drawTimes, finish, home, msg, sorted, start, tab, typeNames, typePrizes } from './lt.mjs'
const c = msg('comments').comments, A = c.again, C = (k) => `[data-lt-comments="${k}"]`, ALL = ['phone', 'desktop', 'safari', 'safari-desktop'], PAGE = `${HOME}comments/`
const MINE = ['甲同學', '乙同學', '丙同學'], PASTE = MINE.map((n) => [n, '我要報名', '4天', '讚', '回覆'].join('\n')).join('\n'), ASK = 'dialog.lt-confirm[open]'
const closed = (p) => p.wait(() => !document.querySelector('dialog[open]:not(.lt-stage)'))
const eligible = (p) => p.wait((q) => document.querySelector(q).innerText.trim() === '3', { args: [C('eligible')] })
/** 貼自己的三則留言 */
async function own(p) { await tab(p, 1); await p.click(`${C('platform')} label:has(input[value="fb"])`); await p.fill(C('paste'), PASTE); await eligible(p) }
/** 只按「開始抽獎」，不等開獎台 */
const press = (p) => p.click(p.phone ? '.lt-bar__btn' : '.lt-home__start')
const clearWon = async (p) => { await tab(p, 3); await p.click(`text=${home.results.clear}`); await p.wait(ASK); await p.click(`${ASK} .b3d`); await closed(p) }
const asked = async (p, assert) => { await p.wait(ASK); assert.equal(await p.text(`${ASK} .lt-confirm__title`), A.title); assert.equal(await p.count('.lt-host__draw'), 0, '還沒回答就開始了') }
const back = async (p) => { await p.click(`${ASK} .lt-confirm__choices > .b3d`); await closed(p) }
const useSample = async (p) => { await p.click(`${ASK} .lt-confirm__choices > .b3d-lite`); await closed(p) }
/** 框裡整段都選起來了，焦點也在框裡 */
const boxReady = (p) => p.wait((q) => { const el = document.querySelector(q); return document.activeElement === el && el.selectionStart === 0 && el.selectionEnd === el.value.length }, { args: [C('paste')] })
const DIALOG = 'dialog.lt-saves[open]'
const more = async (p) => { await tab(p, 2); if (!await p.eval(() => document.querySelector('.lt-opts').open)) await p.click('.lt-opts__sum') }
const TEN = Array.from({ length: 10 }, (_, i) => `同學${i + 1}`), FOUR = ['王小明', '李小華', '陳大文', '林志豪']
const stage = async (p) => { await p.click(`text=${home.draw.projector}`); await p.wait('dialog.lt-stage[open] .lt-pj') }
const wait = (p, ms) => p.eval((n) => new Promise((r) => setTimeout(r, n)), ms)

export default [
  { name: '留言：抽一位、重新整理、清掉得獎名單再抽，先請人把留言再貼一次；貼了抽到的都是自己的人', path: PAGE, on: ALL, reducedMotion: true, async run(p, assert) {
    await own(p); await start(p); assert.ok(MINE.includes((await draw(p))[0])); await p.reload()
    assert.ok((await p.text('.lt-home__restored')).includes(A.restored), '還原的提示要說留言沒有保存')
    await clearWon(p); await press(p); await asked(p, assert); await p.click(`text=${home.draw.confirm.cancel}`); await closed(p); assert.equal(await p.count('.lt-host__draw'), 0, '按取消卻開始了')
    await press(p); await asked(p, assert); await back(p); await boxReady(p)
    await p.fill(C('paste'), PASTE); await eligible(p); await start(p); assert.deepEqual(sorted(await drawTimes(p, 3)), sorted(MINE))
  } },
  { name: '留言：貼了還沒抽就重新整理，按「開始抽獎」一樣先問；換平台還是範例，也要問', path: PAGE, on: ['phone', 'desktop'], reducedMotion: true, async run(p, assert) {
    await own(p); await p.reload(); await press(p); await asked(p, assert); await back(p)
    await p.click(`${C('platform')} label:has(input[value="threads"])`); await press(p); await asked(p, assert)
  } },
  { name: '留言：重新整理後接著抽，不問，抽的是自己剩下的兩位', path: PAGE, on: ['phone', 'desktop', 'safari'], reducedMotion: true, async run(p, assert) {
    await own(p); await start(p); const won = await draw(p); await p.reload(); await p.click(p.phone ? '.lt-bar__btn' : '.lt-home__actrow .b3d-lite'); await p.wait('.lt-host__draw')
    assert.equal(await p.count(ASK), 0); won.push(...await drawTimes(p, 2)); assert.deepEqual(sorted(won), sorted(MINE))
  } },
  { name: '留言：重新整理、清掉之後按「投影模式」也先問，沒回答不會打開', path: PAGE, on: ['desktop', 'safari-desktop'], reducedMotion: true, async run(p, assert) {
    await own(p); await start(p); await draw(p); await p.reload(); await clearWon(p)
    await p.click(`text=${home.draw.projector}`); await asked(p, assert); assert.equal(await p.count('dialog.lt-stage[open]'), 0); await back(p); await boxReady(p)
  } },
  { name: '留言：叫回「儲存」的一份、清掉得獎名單再抽，也先問', path: PAGE, on: ['phone', 'desktop'], reducedMotion: true, async run(p, assert) {
    await own(p); await start(p); await draw(p); await finish(p); await more(p)
    await p.click('.lt-savebar > button:not(.lt-savebar__clear)'); await p.wait(DIALOG); await p.fill(`${DIALOG} [data-save-name]`, '那一場'); await p.click(`${DIALOG} .lt-saves__new button`); await closed(p)
    await p.click('.lt-savebar__clear'); await p.click('dialog[open] .lt-saves__danger'); await closed(p); await p.reload(); await more(p)
    await p.click('.lt-savebar > button:not(.lt-savebar__clear)'); await p.wait(DIALOG); await p.click(`${DIALOG} [data-save-act=load]`); if (await p.count(`${DIALOG} [data-save-ask=yes]`)) await p.click(`${DIALOG} [data-save-ask=yes]`); await closed(p)
    await clearWon(p); await press(p); await asked(p, assert)
  } },
  { name: '留言：另一個分頁抽的那一場同步過來，在這個分頁清掉再抽，也先問', path: PAGE, on: ['desktop', 'phone'], reducedMotion: true, async run(p, assert) {
    const KEY = 'cs-lottery-tool-comments'
    await own(p); await start(p); await draw(p); await finish(p); const raw = await p.eval((k) => localStorage.getItem(k), KEY); assert.ok(raw)
    await more(p); await p.click('.lt-savebar__clear'); await p.click('dialog[open] .lt-saves__danger'); await closed(p); await p.reload(); assert.equal(await p.count('.lt-res__tile'), 0)
    // 這個分頁只看著範例，另一個分頁寫進存檔
    await p.eval((k, v) => { localStorage.setItem(k, v); dispatchEvent(new StorageEvent('storage', { key: k, newValue: v })) }, KEY, raw)
    await tab(p, 3); await p.wait('.lt-res__tile'); await clearWon(p); await press(p); await asked(p, assert)
  } },
  { name: '留言：問的時候選範例，接著在「會清掉上一場」按取消，自己那一場還在，下次按開始照樣先問', path: PAGE, on: ['desktop', 'safari-desktop'], reducedMotion: true, async run(p, assert) {
    await own(p); await start(p); const won = await draw(p); await p.reload()
    for (let i = 0; i < 2; i += 1) { await press(p); await asked(p, assert); await p.click(`${ASK} .lt-confirm__choices > .b3d-lite`); await p.wait((t) => document.querySelector('dialog.lt-confirm[open] .lt-confirm__title')?.innerText === t, { args: [home.draw.restart.title] }); await p.click(`text=${home.draw.confirm.cancel}`); await closed(p) }
    await p.click('.lt-home__actrow .b3d-lite'); await p.wait('.lt-host__draw'); won.push(...await drawTimes(p, 2)); assert.deepEqual(sorted(won), sorted(MINE))
  } },
  { name: '留言：第一次來直接用範例試玩不問；重新整理後自己選範例、或在問的時候選範例，就讓他抽', path: PAGE, on: ['phone', 'desktop'], reducedMotion: true, async run(p, assert) {
    await start(p); assert.equal((await draw(p)).length, 1); await p.reload(); await clearWon(p)
    await press(p); await asked(p, assert); await useSample(p); await p.wait('.lt-host__draw'); assert.equal((await draw(p)).length, 1)
    await p.reload(); await clearWon(p); await tab(p, 1); await p.click(`text=${c.paste.clear}`); await p.click(`text=${c.paste.loadSample}`); await start(p); assert.equal(await p.count(ASK), 0)
  } },
  { name: '首頁：抽一位、重新整理、清掉得獎名單再抽，不問，四位都是自己的人', path: HOME, on: ALL, reducedMotion: true, async run(p, assert) {
    await typeNames(p, FOUR); await start(p); await draw(p); await p.reload(); assert.ok(!(await p.text('.lt-home__restored')).includes(A.restored), '首頁的名單有存，不說留言那句')
    await clearWon(p); await start(p); assert.deepEqual(sorted(await drawTimes(p, 4)), sorted(FOUR))
  } },
  { name: '號碼：抽一個、重新整理、清掉再抽，還是自己設的範圍', path: `${HOME}#numbers`, on: ['phone', 'desktop'], reducedMotion: true, async run(p, assert) {
    await tab(p, 1); await p.fill('.lt-nums__range .lt-field:nth-child(1) input', '901'); await p.fill('.lt-nums__range .lt-field:nth-child(2) input', '904')
    await p.wait((t) => document.querySelector('.lt-nums__count').innerText.trim() === t, { args: [home.numbers.count.replace('{n}', 4)] })
    await start(p); await draw(p); await p.reload(); await clearWon(p); await start(p); assert.deepEqual((await drawTimes(p, 4)).map(Number).sort(), [901, 902, 903, 904])
  } },
  { name: '首頁投影：抽一位、重新整理、清掉再開投影，抽的是自己的人', path: HOME, on: ['desktop', 'safari-desktop'], reducedMotion: true, async run(p, assert) {
    await typeNames(p, FOUR); await stage(p); await p.key(' '); await p.wait('.lt-pj__name'); await p.reload(); await clearWon(p)
    await stage(p); await p.key(' '); await p.wait('.lt-pj__name'); assert.ok(FOUR.includes(await p.text('.lt-pj__name')))
  } },
  { name: '轉盤：轉一次、重新整理再轉，轉到的是自己的項目', path: `${HOME}wheel/`, on: ALL, reducedMotion: true, async run(p, assert) {
    const spin = async () => { const n = await p.count('[data-wheel-log-body] tr'); await p.click('.lt-wheel__main [data-wheel-spin]'); await p.wait((k) => document.querySelectorAll('[data-wheel-log-body] tr').length === k && !document.querySelector('[data-wheel-result].is-spinning'), { args: [n + 1], timeout: 15000 }); return p.text('[data-wheel-result-name]') }
    await p.fill('[data-wheel-quick]', FOUR.join('\n')); await p.click('[data-wheel-quick-submit]'); await p.wait((n) => document.querySelectorAll('.lt-wheel-items__row').length === n, { args: [4] })
    assert.ok(FOUR.includes(await spin())); await p.reload(); for (let i = 0; i < 3; i += 1) assert.ok(FOUR.includes(await spin()))
  } },
  { name: '分組：分一次、重新整理、全部重分，還是自己的十個人', path: `${HOME}teams/`, on: ALL, reducedMotion: true, async run(p, assert) {
    const seen = () => p.eval(() => [...document.querySelectorAll('.lt-teams-results .lt-teams-gcard li')].map((e) => e.innerText.trim())), full = () => p.wait((n) => document.querySelectorAll('.lt-teams-results .lt-teams-gcard li').length === n, { args: [10] })
    await p.fill('#lt-teams-list', TEN.join('\n')); await p.fill('#lt-teams-n', '3'); await p.click('.lt-teams__start'); await full(); await p.reload(); await full()
    await p.click(`text=${msg('teams').groups.reshuffle}`); await wait(p, 300); await full(); assert.deepEqual(sorted(await seen()), sorted(TEN)); await p.click('.lt-teams__start'); await wait(p, 300); await full(); assert.deepEqual(sorted(await seen()), sorted(TEN))
  } },
  { name: '座位：換成自己的班、重新整理、隨機換位子，還是自己的十個人', path: `${HOME}seats/`, on: ALL, reducedMotion: true, async run(p, assert) {
    const seen = () => p.eval(() => [...document.querySelectorAll('.lt-seats-seat__name')].filter((e) => e.getClientRects().length).map((e) => e.innerText.trim()).filter(Boolean))
    await p.click('[data-seats-edit]'); await p.fill('dialog[open] textarea', TEN.join('\n')); await p.click('dialog[open] .b3d'); await closed(p); await p.reload()
    await p.click('.lt-seats__shuffle'); await wait(p, 300); await p.wait(() => !document.querySelector('.lt-seats-grid.is-shuffling')); assert.deepEqual(sorted(await seen()), sorted(TEN))
  } },
  { name: '投影：點到已經抽完的獎，空白鍵和 Enter 都還抽得動', path: HOME, on: ['desktop', 'safari-desktop'], reducedMotion: true, async run(p, assert) {
    await typeNames(p, FOUR); await typePrizes(p, [['頭獎', 1], ['二獎', 1], ['三獎', 2]]); await stage(p)
    const won = [], next = async (key) => { await wait(p, 700); await p.key(key); await p.wait('.lt-pj__name', { timeout: 12000 }); won.push(await p.text('.lt-pj__name')) }
    await next(' ')
    for (const key of [' ', 'Enter']) { await wait(p, 700); await p.key(' '); await p.wait('.lt-pj__cards'); await p.click('.lt-pj__card-li:nth-child(1) .lt-pj__card'); await next(key) }
    assert.equal(new Set(won).size, 3, `抽出 ${won.join('、')}`)
  } },
]
