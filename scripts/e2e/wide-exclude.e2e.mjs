// 排除的區間合計超過 10 萬個號碼（2026-12-24）：以前只算前 10 萬個，範圍 150000 到 160000、排除 1-155000 應該剩 5,000 個，
// 實際 10,001 個都抽得到。現在一個不少，重新整理後一樣，抽到的都不是排除的。
import { HOME, KEY, press, setValue } from './biglist.mjs'

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const SKIP = '.lt-nums > .lt-field .lt-input'
export default async ({ browser, assert, log }) => {
  for (const size of [{ width: 390, height: 844, mobile: true }, { width: 1280, height: 900 }]) {
    const at = size.mobile ? '手機' : '電腦'
    const p = await browser.newPage({ ...size, reducedMotion: true, isolated: true })
    await p.goto(`${HOME}#numbers`)
    await p.waitFor('.lt-nums')
    const count = () => p.evaluate(() => Number(document.querySelector('.lt-nums__count').textContent.replace(/\D/g, '')))
    await setValue(p, '.lt-nums__input', 150000, 0); await setValue(p, '.lt-nums__input', 160000, 1); await setValue(p, SKIP, '1-155000')
    await sleep(700)
    const before = await count()
    assert.equal(before, 5000)
    await p.goto(`${HOME}?again=1#numbers`); await p.waitFor('.lt-nums')
    const after = await count()
    assert.equal(after, 5000)
    // 前面那段很大，後面的照算
    await setValue(p, '.lt-nums__input', 1, 0); await setValue(p, '.lt-nums__input', 100, 1); await setValue(p, SKIP, '100001-200000, 1-2'); await sleep(200)
    assert.equal(await count(), 98)
    // 太大的號碼：以前按開始整頁卡死
    await setValue(p, '.lt-nums__input', '9007199254740992', 0); await setValue(p, '.lt-nums__input', '9007199254740992', 1); await setValue(p, SKIP, '')
    await press(p, size.mobile ? '.lt-bar' : '.lt-home', '開始抽獎'); await sleep(300)
    assert.ok(await p.evaluate(() => !!document.querySelector('.lt-nums__error') && !document.querySelector('.lt-host')), `${at}：太大的號碼不會卡住`)
    await setValue(p, '.lt-nums__input', 150000, 0); await setValue(p, '.lt-nums__input', 160000, 1); await setValue(p, SKIP, '1-155000'); await sleep(200)
    await press(p, size.mobile ? '.lt-bar' : '.lt-home', '開始抽獎'); await p.waitFor('.lt-host')
    for (let i = 0; i < 8; i++) { await p.key(' '); await sleep(700) }
    const won = await p.evaluate((k) => { const e = JSON.parse(localStorage.getItem(k)).data.event; return { pool: e.people.length, min: Math.min(...e.people.map((x) => Number(x.name))), won: e.records.map((r) => Number(r.name)) } }, KEY)
    assert.deepEqual([won.pool, won.min], [5000, 155001])
    assert.ok(won.won.length >= 3 && won.won.every((n) => n > 155000 && n <= 160000), String(won.won))
    assert.deepEqual(p.problems(), [])
    await p.close()
    log(`${at}：範圍 150000 到 160000、排除 1-155000，重新整理前 ${before} 個、後 ${after} 個可抽，抽到 ${won.won.length} 個都不是排除的`)
  }
}
