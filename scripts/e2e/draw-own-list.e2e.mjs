// 自己打的小名單從頭抽到尾：抽到的是不是名單裡的人、有沒有重複、獎項、撤銷、不重複、不在場。
// 名單很小、抽到見底，所以「抽完剩誰」是固定的，不用靠機率。
import { HOME, draw, drawTimes, finish, home, results, sorted, start, texts, typeNames, typePrizes } from './lt.mjs'
const SIX = ['王小明', '李美華', '陳大文', '林佳蓉', '張志豪', '黃怡君']
const left = (n) => home.host.progress.left.person.replace('{n}', n)
const says = (p, text, q = '.lt-host__summary') => p.wait((sel, t) => document.querySelector(sel)?.innerText.replace(/\s+/g, ' ').includes(t), { args: [q, text] })
/** 撤銷會拿掉得獎的人，要先按過確認框 */
async function undo(p) { await p.click('.lt-host__actions button:last-child'); await p.click('dialog.lt-confirm[open] .lt-confirm__danger'); await p.wait(() => !document.querySelector('dialog.lt-confirm[open]')) }

export default [
  { name: '自己打名單、不設獎項：抽到完剛好每人一次，抽完就按不下去', path: HOME, on: ['phone', 'desktop', 'safari'], reducedMotion: true, async run(p, assert) {
    await typeNames(p, SIX); await typePrizes(p, []); await start(p)
    const won = await drawTimes(p, 5); await says(p, left(1)); won.push(...await draw(p))
    assert.deepEqual(sorted(won), sorted(SIX), '抽到的不是名單上每人剛好一次')
    await says(p, home.host.empty.person, '.lt-host__draw'); assert.ok(await p.eval(() => document.querySelector('.lt-host__draw').disabled), '沒有人了還按得下去')
  } },
  { name: '自己的獎項和名額：抽滿才換下一個獎，得獎名單照獎項分開', path: HOME, on: ['phone', 'desktop'], reducedMotion: true, async run(p, assert) {
    await typeNames(p, SIX); await typePrizes(p, [['咖啡券', 2], ['掃地機', 1]]); await start(p)
    assert.equal(await p.text('.lt-host__prize-name'), '咖啡券')
    const coffee = await drawTimes(p, 2)
    await says(p, home.host.nextTo.replace('{prize}', '掃地機'), '.lt-host__draw'); await p.click('.lt-host__draw')      // 抽滿了，大按鈕變成換下一個獎
    await p.wait(() => document.querySelector('.lt-host__prize-name').innerText.trim() === '掃地機')
    const robot = await draw(p); await finish(p)
    assert.deepEqual((await results(p)).map(([prize, who]) => [prize, sorted(who)]), [['咖啡券', sorted(coffee)], ['掃地機', robot]])
    assert.equal(new Set([...coffee, ...robot]).size, 3, '同一個人得了兩次')
  } },
  { name: '撤銷拿掉的是最後那一位，前面的留著，那個人還抽得到', path: HOME, on: ['phone', 'desktop'], reducedMotion: true, async run(p, assert) {
    const names = SIX.slice(0, 3); await typeNames(p, names); await typePrizes(p, [['咖啡券', 3]]); await start(p)
    const [first, second] = await drawTimes(p, 2); await undo(p); await says(p, left(2))
    assert.deepEqual(await texts(p, '.lt-host__win-name'), [first], '撤銷之後留下的人不對')
    const rest = await drawTimes(p, 2); assert.deepEqual(sorted(rest), sorted(names.filter((x) => x !== first)), `${second} 撤銷之後應該回到名單`)
  } },
  { name: '不重複得獎：開著第二個獎沒有人可抽，關掉同一個人可以再中', path: HOME, on: ['desktop'], reducedMotion: true, async run(p, assert) {
    // 只有一個人、兩個獎，結果一定是固定的
    await typeNames(p, ['王小明']); await typePrizes(p, [['咖啡券', 1], ['掃地機', 1]]); await start(p)
    assert.deepEqual(await draw(p), ['王小明']); await p.click('.lt-host__draw'); await says(p, home.host.short.finish.person.split('{n}')[1].slice(0, 8), '.lt-host__short')
    await finish(p); assert.deepEqual(await results(p), [['咖啡券', ['王小明']]])
    await p.click('.lt-opts input[type=checkbox]'); await p.click('.lt-home__start')
    await p.click('dialog.lt-confirm[open] .lt-confirm__danger'); await p.wait('.lt-host__draw'); p.lastPrize = '' // 剛按過換獎，等半秒再抽
    assert.deepEqual(await draw(p), ['王小明']); await p.click('.lt-host__draw'); await p.wait(() => document.querySelector('.lt-host__prize-name').innerText.trim() === '掃地機')
    assert.deepEqual(await draw(p), ['王小明'], '關掉不重複，同一個人應該還抽得到')
  } },
  { name: '不在場選「不放回」：換一個人補上，抽到完都不會再出現', path: HOME, on: ['phone', 'desktop'], reducedMotion: true, async run(p, assert) {
    const names = SIX.slice(0, 4); await typeNames(p, names); await typePrizes(p, [['咖啡券', 1], ['掃地機', 3]]); await start(p)
    const [away] = await draw(p)
    await p.click('[data-lt-absent]'); await p.click('.lt-host__absent-menu label:nth-of-type(2)'); await p.click(`text=${home.host.winners.redraw}`)
    await p.wait((x) => { const n = document.querySelector('.lt-host__name'); return n && n.innerText.trim() !== x }, { args: [away] })
    const [instead] = await texts(p, '.lt-host__name')
    await p.click('.lt-host__draw'); await p.wait(() => document.querySelector('.lt-host__prize-name').innerText.trim() === '掃地機')
    const rest = await drawTimes(p, 2); await says(p, left(0))      // 名額還有一個，但沒有人了：不在場的那位沒有偷偷回來
    assert.deepEqual(sorted([instead, ...rest]), sorted(names.filter((x) => x !== away)), `${away} 不在場又不放回，剩下三個人應該各中一次`)
  } },
  { name: '不在場選「不放回」又撤銷，同一個人再打開是「放回名單」，直接重抽後面還抽得到', path: HOME, on: ['phone', 'desktop', 'safari'], reducedMotion: true, async run(p, assert) {
    const names = SIX.slice(0, 4); await typeNames(p, names); await typePrizes(p, [['咖啡券', 1], ['掃地機', 3]]); await start(p)
    const [away] = await draw(p), other = (x) => { const n = document.querySelector('.lt-host__name'); return n && n.innerText.trim() !== x }
    await p.click('[data-lt-absent]'); await p.click('.lt-host__absent-menu label:nth-of-type(2)'); await p.click(`text=${home.host.winners.redraw}`); await p.wait(other, { args: [away] })
    await undo(p); await p.wait((x) => document.querySelector('.lt-host__win-name')?.innerText.trim() === x && !document.querySelector('.lt-host__win.is-absent'), { args: [away] })
    await p.click('[data-lt-absent]'); await p.wait('.lt-host__absent-menu')
    assert.deepEqual(await p.eval(() => [...document.querySelectorAll('.lt-host__absent-menu input')].map((e) => e.checked)), [true, false], '撤銷之後要回到放回名單')
    await p.click(`text=${home.host.winners.redraw}`); await p.wait(other, { args: [away] })
    await p.click('.lt-host__draw'); await p.wait(() => document.querySelector('.lt-host__prize-name').innerText.trim() === '掃地機')
    assert.ok((await drawTimes(p, 3)).includes(away), `${away} 放回名單了，後面三位要有他`)
  } },
  { name: '不在場選過「不放回」，換到下一個獎再打開還是「放回名單」', path: HOME, on: ['phone', 'desktop'], reducedMotion: true, async run(p, assert) {
    await typeNames(p, SIX); await typePrizes(p, [['咖啡券', 1], ['掃地機', 3]]); await start(p)
    const [away] = await draw(p)
    await p.click('[data-lt-absent]'); await p.click('.lt-host__absent-menu label:nth-of-type(2)'); await p.click(`text=${home.host.winners.redraw}`)
    await p.wait((x) => { const n = document.querySelector('.lt-host__name'); return n && n.innerText.trim() !== x }, { args: [away] })
    await p.click('.lt-host__draw'); await p.wait(() => document.querySelector('.lt-host__prize-name').innerText.trim() === '掃地機')
    await draw(p); await p.click('.lt-host__win:not(.is-absent) [data-lt-absent]'); await p.wait('.lt-host__absent-menu')
    assert.deepEqual(await p.eval(() => [...document.querySelectorAll('.lt-host__absent-menu input')].map((e) => e.checked)), [true, false], '換獎之後也要從放回名單開始')
  } },
]
