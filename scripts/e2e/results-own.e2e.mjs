// 得獎名單帶得走嗎：複製、CSV、重新整理、再開一場、投影。拿「抽的當下畫面上的名字」去比，不是拿存檔比存檔
import { HOME, draw, drawTimes, finish, home, results, sorted, start, tab, texts, typeNames, typePrizes } from './lt.mjs'
const FIVE = ['王小明', '李美華', '陳大文', '林佳蓉', '張志豪']
const PRIZES = [['咖啡券', 2], ['掃地機', 1]]
// 公告的格式和 CSV 的表頭從訊息檔拿，改字不會誤報；人、獎項、順序用抽的當下記的
const T = home.session.text, V = home.session.csv, fill = (s, v) => s.replace(/\{(\w+)\}/g, (_, k) => v[k])
/** 照 PRIZES 抽完，回 [[兩位咖啡券], 掃地機那位] */
async function drawAll(p) {
  await typeNames(p, FIVE); await typePrizes(p, PRIZES); await start(p); const coffee = await drawTimes(p, 2)
  await p.click('.lt-host__draw'); await p.wait(() => document.querySelector('.lt-host__prize-name').innerText.trim() === '掃地機')
  return [coffee, (await draw(p))[0]]
}
export default [
  { name: '得獎名單按「複製」：貼出去是每個獎一行，名字和順序跟抽到的一樣', path: HOME, on: ['phone', 'desktop', 'safari'], reducedMotion: true, async run(p, assert) {
    await tab(p, 2); if (p.phone) await p.click('.lt-opts summary'); await p.fill('.lt-opts__title input', '迎新茶會')
    const [coffee, robot] = await drawAll(p); await finish(p); await p.click('.lt-res__btns button:nth-of-type(1)')
    await p.wait(() => window.__e2e.clip.length > 0)
    const said = (await p.clipboard()).at(-1).trim(), line = (prize, who) => fill(T.line, { prize, list: who.join(T.separator) })
    assert.equal(said, [fill(T.title, { title: '迎新茶會' }), line('咖啡券', coffee), line('掃地機', [robot])].join('\n'))
    for (const x of ['迎新茶會', ...coffee, robot]) assert.ok(said.includes(x), `貼出去的少了 ${x}`)      // 訊息檔自己漏了 {list} 時，上面那行兩邊會一起漏
  } },
  { name: '匯出 CSV：打開是抽到的人、獎項、第幾位，Excel 讀得懂中文', path: HOME, on: ['phone', 'desktop', 'safari'], reducedMotion: true, async run(p, assert) {
    const [coffee, robot] = await drawAll(p); await finish(p)
    const f = await p.download(() => p.click('.lt-res__btns button:nth-of-type(2)'))
    assert.match(f.name, /^lottery-tool-draw-\d{8}-\d{4}\.csv$/)
    assert.deepEqual([...f.body.subarray(0, 3)], [0xef, 0xbb, 0xbf], '少了 BOM，Excel 打開會是亂碼')
    const rows = f.body.toString('utf8').slice(1).trim().split('\r\n').map((x) => x.split(','))
    assert.deepEqual(rows[0], [V.prize, V.slot, V.name, V.time, V.status, V.note]); for (const r of rows.slice(1)) assert.equal(r[4], V.won)
    assert.deepEqual(rows.slice(1).map((r) => r.slice(0, 3)), [['咖啡券', '1', coffee[0]], ['咖啡券', '2', coffee[1]], ['掃地機', '1', robot]])
  } },
  { name: '抽到一半重新整理：得獎的人還在，接著抽不會抽到同一個', path: HOME, on: ['phone', 'desktop', 'safari'], reducedMotion: true, async run(p, assert) {
    await typeNames(p, FIVE); await typePrizes(p, [['咖啡券', 5]]); await start(p); const before = await drawTimes(p, 2)
    await p.reload(); await p.click(`.lt-home__restored button`); await p.wait('.lt-host__draw')
    assert.deepEqual(await texts(p, '.lt-host__win-name'), before, '重新整理之後，開獎台上的得獎者應該跟剛才同樣的人、同樣的順序')
    const after = await drawTimes(p, 3); assert.deepEqual(sorted([...before, ...after]), sorted(FIVE), '重新整理前後加起來，應該每個人剛好中一次')
    await finish(p); assert.deepEqual(await results(p), [['咖啡券', [...before, ...after]]], '得獎名單應該照抽出來的順序')
  } },
  { name: '抽完再按「開始抽獎」：先問一聲，按取消得獎名單原封不動', path: HOME, on: ['desktop'], reducedMotion: true, async run(p, assert) {
    await drawAll(p); await finish(p); const was = await results(p)
    await p.click('.lt-home__start'); await p.wait('dialog.lt-confirm[open]')
    assert.ok((await p.text('.lt-confirm__text')).includes(home.draw.restart.message.split('{n}')[0] + '3'), '沒有說會清掉幾名')
    await p.click('.lt-confirm__actions button:first-child'); await p.wait(() => !document.querySelector('dialog.lt-confirm[open]'))
    assert.deepEqual(await results(p), was); assert.equal(await p.count('.lt-host'), 0, '按了取消還是開了新的一場')
  } },
  { name: '投影上的大名字，就是得獎名單記下來的那一位，下面第幾格也對', path: HOME, on: ['phone', 'desktop'], reducedMotion: true, async run(p, assert) {
    await typeNames(p, FIVE); await typePrizes(p, [['咖啡券', 3]]); await start(p)
    await p.click('[data-lt-host-projector]'); await p.wait('dialog.lt-stage[open] .lt-pj'); const seen = []
    const slots = () => p.eval(() => [...document.querySelectorAll('.lt-pj__slot')].filter((e) => e.getClientRects().length).map((e) => [Number(e.querySelector('.lt-pj__slot-n').innerText), e.querySelector('.lt-pj__slot-name')?.innerText.trim() ?? '']))
    for (let i = 0; i < 3; i += 1) {
      await p.click('.lt-pj__go, .lt-pj__key'); await p.wait((n) => document.querySelectorAll('.lt-pj__slot.is-filled').length === n && !document.querySelector('.lt-pj__reel') && document.querySelector('.lt-pj__name'), { args: [i + 1], timeout: 12000 })
      seen.push(await p.text('.lt-pj__name')); assert.deepEqual(await slots(), [1, 2, 3].map((n) => [n, seen[n - 1] ?? '']), `揭曉第 ${i + 1} 位之後，下面的格子不對`)
    }
    await p.click('.lt-pj__close'); await p.wait(() => !document.querySelector('dialog.lt-stage[open]')); await finish(p)
    assert.deepEqual(await results(p), [['咖啡券', seen]], '台下看到的跟得獎名單不一樣，順序也要一樣')
  } },
]
