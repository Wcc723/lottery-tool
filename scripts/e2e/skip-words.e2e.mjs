// 跳過的號碼照人順手的寫法填（7號、#7、7/23、7和23）：以前默默不算，以為跳過了，照樣抽得到（2026-12-25）。看不懂的要在輸入框下面說出來
import { HOME, draw, home, start, tab, typePrizes } from './lt.mjs'
const SKIP = '.lt-nums > .lt-field .lt-input', n = home.numbers
const range = async (p, from, to, skip) => { await p.fill('.lt-nums__range > :nth-child(1) input', String(from)); await p.fill('.lt-nums__range > :nth-child(2) input', String(to)); await p.fill(SKIP, skip) }
const count = (p, want) => p.wait((w) => document.querySelector('.lt-nums__count')?.innerText.trim() === w, { args: [n.count.replace('{n}', want)] })
export default [
  { name: '號碼 1 到 5 跳過「2號、#4」：抽到底只有 1、3、5', path: `${HOME}#numbers`, on: ['phone', 'desktop'], reducedMotion: true, async run(p, assert) {
    await p.wait('.lt-nums'); await range(p, 1, 5, '2號、#4'); await count(p, 3)
    assert.ok((await p.text('.lt-nums__hint')).includes('2、4'), '要寫出跳過哪幾個')
    await typePrizes(p, [['三獎', 3]]); await tab(p, 1); await start(p)
    const got = []; for (let i = 0; i < 3; i++) got.push(...await draw(p))
    assert.deepEqual(got.map((x) => Number(/\d+/.exec(x)[0])).sort(), [1, 3, 5])
  } },
  { name: '號碼：看不懂的字說出來，改對了就不見', path: `${HOME}#numbers`, on: ['phone', 'desktop'], reducedMotion: true, async run(p, assert) {
    await p.wait('.lt-nums'); await range(p, 1, 40, '7/23，A7，七號'); await count(p, 38)
    assert.equal((await p.text('.lt-nums .lt-note--warn')).trim(), n.unread.replace('{list}', 'A7、七號'))
    await p.fill(SKIP, '7號到9號 和 23'); await count(p, 36); await p.wait(() => !document.querySelector('.lt-nums .lt-note--warn'))
  } },
]
