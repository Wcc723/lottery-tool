// 「儲存」自己的名單、之後叫回來（首頁、轉盤、分組、座位），改名、刪除、清除進度；手機的「貼上」。留言抽獎的儲存在 comments.e2e.mjs
import { HOME, drawTimes, finish, home, msg, results, sorted, start, tab, texts, typeNames, typePrizes } from './lt.mjs'
const say = msg('tool').saves, DINNER = ['王小明', '李美華', '陳大文'], SPRING = ['林佳蓉', '張志豪', '黃怡君', '吳建宏'], TEN = [...DINNER, ...SPRING, '周雅婷', '蔡宗翰', '許淑芬']
const DIALOG = 'dialog.lt-saves[open]', closed = (p) => p.wait(() => !document.querySelector('dialog[open]')), names = (p) => texts(p, `${DIALOG} .lt-saves__name`)
const status = (p, text) => p.wait((t) => document.querySelector('.lt-savebar__status').innerText.trim() === t, { args: [text] })
/** 首頁的「儲存」收在「更多設定」裡，手機在獎項那個分頁 */
const more = async (p) => { await tab(p, 2); if (!await p.eval(() => document.querySelector('.lt-opts').open)) await p.click('.lt-opts__sum') }
const open = async (p) => { await p.click(`.lt-savebar > button:not(.lt-savebar__clear)`); await p.wait(DIALOG) }
async function save(p, name) { await open(p); await p.fill(`${DIALOG} [data-save-name]`, name); await p.click(`${DIALOG} .lt-saves__new button`); await closed(p); await status(p, say.saved.replace('{name}', name)) }
/** 按某一份的「載入」「改名」「刪除」。照畫面上的名稱找是第幾列 */
const act = async (p, name, what) => { const i = (await names(p)).indexOf(name); if (i < 0) throw new Error(`已存的清單裡沒有「${name}」`); await p.click(`${DIALOG} .lt-saves__item:nth-child(${i + 1}) [data-save-act=${what}]`) }
/** 載入：畫面上有東西就會先問 */
async function load(p, name, asks) {
  await open(p); await act(p, name, 'load')
  if (asks) { assert_ask(await p.text(`${DIALOG} .lt-saves__ask`), say.loadAsk.replace('{name}', name)); await p.click(`${DIALOG} [data-save-ask=yes]`) }
  await closed(p); await status(p, say.loaded.replace('{name}', name))
}
const assert_ask = (seen, want) => { if (seen !== want) throw new Error(`先問的那句不對：「${seen}」，應該是「${want}」`) }
const clear = async (p) => { await p.click('.lt-savebar__clear'); await p.click('dialog[open] .lt-saves__danger'); await closed(p); await status(p, say.cleared) }
/** 把第一個獎改成別的 */
const firstPrize = async (p, name, quota) => {
  await tab(p, 2)
  if (p.phone) { await p.click('.lt-prize__namebtn'); await p.wait('dialog.lt-sheet[open]'); await p.fill('.lt-sheet__name', name); await p.click('.lt-sheet__done'); await closed(p) } else await p.fill('.lt-prize__name', name)
  await p.fill('.lt-prize .lt-stepper__input', String(quota))
}
/** 名單框裡的字；框要真的看得見 */
const list = async (p) => { await p.wait('.lt-list__text'); return p.eval(() => document.querySelector('.lt-list__text').value.trim().split('\n')) }
/** 每個獎：[名稱, 名額]。手機的名稱是一顆按鈕，電腦是輸入框 */
const prizes = async (p) => { await tab(p, 2); await p.wait('.lt-prize .lt-stepper__input'); return p.eval((phone) => [...document.querySelectorAll('.lt-prize')].map((r) => [phone ? r.querySelector('.lt-prize__namebtn').innerText.trim() : r.querySelector('.lt-prize__name').value, r.querySelector('.lt-stepper__input').value]), p.phone) }
/** 看得到的字，照順序；box 是一組，one 是一個名字，組裡沒有名字就是空的（座位要連空位一起比，不然整排移位看不出來）。藏起來、全透明的不算 */
const shown = (p, box, one) => p.eval((b, o) => [...document.querySelectorAll(b)].filter((x) => x.getClientRects().length).map((x) => [...x.querySelectorAll(o)].filter((e) => e.checkVisibility({ opacityProperty: true, visibilityProperty: true })).map((e) => e.innerText.trim())), box, one)

/** 其他三頁：怎麼放自己的資料、畫面上看到什麼 */
const PAGES = [
  { name: '轉盤', path: 'wheel/', async put(p) { await p.fill('[data-wheel-quick]', SPRING.join('\n')); await p.click('[data-wheel-quick-submit]'); await p.wait((n) => document.querySelectorAll('.lt-wheel-items__row').length === n, { args: [SPRING.length] }) }, seen: (p) => shown(p, '.lt-wheel-items__row', '.lt-wheel-items__name'), has: SPRING },
  { name: '分組', path: 'teams/', async put(p) { await p.fill('#lt-teams-list', TEN.join('\n')); await p.fill('#lt-teams-n', '3'); await p.click('.lt-teams__start'); await p.wait((n) => document.querySelectorAll('.lt-teams-results .lt-teams-gcard li').length === n, { args: [TEN.length] }) }, seen: (p) => shown(p, '.lt-teams-results .lt-teams-gcard', 'li'), has: TEN },
  { name: '座位表', path: 'seats/', async put(p) { await p.click('[data-seats-edit]'); await p.fill('dialog[open] textarea', TEN.join('\n')); await p.click('dialog[open] .b3d'); await closed(p); await p.click('.lt-seats__shuffle'); await p.wait(() => !document.querySelector('.lt-seats-grid.is-shuffling')) }, seen: (p) => shown(p, '[data-seat]', '.lt-seats-seat__name'), has: TEN },
]

export default [
  { name: '存兩份名單和獎項，重新打開網頁再叫回第一份：名單、獎項都是那一份，抽得完', path: HOME, on: ['phone', 'desktop', 'safari'], reducedMotion: true, async run(p, assert) {
    await typeNames(p, DINNER); await typePrizes(p, [['頭獎', 3]]); await more(p); await save(p, '尾牙')
    await typeNames(p, SPRING); await firstPrize(p, '紅包', 2); await more(p); await save(p, '春酒')
    await p.reload(); assert.deepEqual(await list(p), SPRING); assert.deepEqual(await prizes(p), [['紅包', '2']]); await more(p); await open(p); assert.deepEqual(await names(p), ['春酒', '尾牙'], '新存的在上面')
    await p.key('Escape'); await closed(p); await load(p, '尾牙', true)
    assert.deepEqual(await prizes(p), [['頭獎', '3']], '叫回來的不是那一份獎項'); await tab(p, 1); assert.deepEqual(await list(p), DINNER, '叫回來的不是那一份名單')
    await start(p); const won = await drawTimes(p, 3); assert.deepEqual(sorted(won), sorted(DINNER)); await finish(p); assert.deepEqual((await results(p)).map(([x, who]) => [x, sorted(who)]), [['頭獎', sorted(DINNER)]])
  } },
  { name: '存好的名單：先問才載入，取消就不動；改名、刪掉一份，重新整理後都還是對的', path: HOME, on: ['phone', 'desktop'], async run(p, assert) {
    await typeNames(p, DINNER); await more(p); await save(p, '尾牙'); await typeNames(p, SPRING); await more(p); await save(p, '春酒')
    await open(p); await act(p, '尾牙', 'load'); await p.click(`${DIALOG} [data-save-ask=no]`); await p.key('Escape'); await closed(p); await tab(p, 1); assert.deepEqual(await list(p), SPRING, '按取消，名單卻被換掉了')
    await more(p); await open(p); await act(p, '尾牙', 'rename'); await p.fill(`${DIALOG} [data-save-rename]`, '尾牙 第二場'); await p.key('Enter'); await p.wait((q) => !document.querySelector(q), { args: [`${DIALOG} [data-save-rename]`] })
    assert.deepEqual(await names(p), ['春酒', '尾牙 第二場']); await act(p, '春酒', 'remove'); assert_ask(await p.text(`${DIALOG} .lt-saves__ask`), say.removeAsk.replace('{name}', '春酒')); await p.click(`${DIALOG} [data-save-ask=yes]`)
    await p.wait((q) => document.querySelectorAll(q).length === 1, { args: [`${DIALOG} .lt-saves__item`] }); assert.deepEqual(await names(p), ['尾牙 第二場'], '刪錯一份')
    await p.reload(); await more(p); await open(p); assert.deepEqual(await names(p), ['尾牙 第二場']); await p.key('Escape'); await closed(p); await load(p, '尾牙 第二場', true); await tab(p, 1); assert.deepEqual(await list(p), DINNER)
  } },
  ...PAGES.map(({ name, path, put, seen, has }) => ({ name: `${name}：存一份，清除進度、重新打開網頁，再叫回來跟原本一樣`, path: HOME + path, on: ['phone', 'desktop'], reducedMotion: true, async run(p, assert) {
    const fresh = await seen(p); await put(p); const was = await seen(p); assert.deepEqual(sorted(was.flat()), sorted(has))
    await p.reload(); assert.deepEqual(await seen(p), was, '還沒清除，重新整理就不見了')      // 自動保存先寫好，下面的清除才有東西可清
    await save(p, '三月那場'); await clear(p); await p.reload(); assert.deepEqual(await seen(p), fresh, '清除進度、重新打開之後，不是一開始的畫面')
    await open(p); assert.deepEqual(await names(p), ['三月那場'], '清除進度不能把另外存的也刪掉'); await p.key('Escape'); await closed(p)
    await load(p, '三月那場', false); await p.wait((x) => document.querySelector('main').innerText.includes(x), { args: [has[0]] }); assert.deepEqual(await seen(p), was, '叫回來的跟存的時候不一樣')
  } })),
  // 真的剪貼簿要系統先問過，無頭瀏覽器沒有那個提示：換成假的回答，測網站拿到之後怎麼做
  { name: '手機按「貼上」：範例整份換掉，自己的名單接在後面；讀不到就請人長按貼上', path: HOME, on: ['phone', 'safari'], async run(p, assert) {
    const clip = (text) => p.eval((t) => { Object.defineProperty(navigator.clipboard, 'readText', { configurable: true, value: async () => { if (t === null) throw new DOMException('沒有允許', 'NotAllowedError'); return t } }) }, text), paste = () => p.click('.lt-list__paste')
    const count = (n) => p.wait((w) => document.querySelector('.lt-list .lt-pill').innerText.trim() === w, { args: [home.list.count.replace('{n}', n)] })
    await p.wait('.lt-list .lt-badge'); assert.ok((await list(p)).length > 3, '一開始應該是範例名單'); await clip(DINNER.join('\n')); await paste(); await count(3); assert.deepEqual(await list(p), DINNER, '範例名單沒有整份換掉'); assert.equal(await p.count('.lt-list .lt-badge'), 0, '已經是自己的名單，還標著範例')
    await clip(SPRING.join('\n')); await paste(); await count(7); assert.deepEqual(await list(p), [...DINNER, ...SPRING], '第二次貼上應該接在後面')
    await clip(null); await paste(); await p.wait((t) => document.body.innerText.includes(t) && document.activeElement === document.querySelector('.lt-list__text'), { args: [home.list.pasteFallback] }); assert.deepEqual(await list(p), [...DINNER, ...SPRING], '讀不到剪貼簿，名單卻變了')
  } },
]
