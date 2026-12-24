// 很長的排除號碼、排除帳號，重新整理後一樣要在（2026-12-24）：以前號碼超過 1 萬字元、帳號超過 2 萬字元，讀回來會變空白，
// 被排除的又抽得到。存不下時畫面要說，不能安靜變空白。
import { HOME, KEY, press, setValue } from './biglist.mjs'

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const COMMENTS = `${HOME}comments/`
const EX = '[data-lt-comments="exclude"]'
const SKIP = '.lt-nums > .lt-field .lt-input'
export default async ({ browser, assert, log }) => {
  for (const size of [{ width: 390, height: 844, mobile: true }, { width: 1280, height: 900 }]) {
    const at = size.mobile ? '手機' : '電腦'
    const open = async (path) => {
      const p = await browser.newPage({ ...size, reducedMotion: true, isolated: true })
      await p.goto(path)
      return p
    }
    /** 塞滿這個網域的空間 */
    const fill = (p) => p.evaluate(() => {
      let step = 1_000_000; let i = 0
      while (step >= 1) { try { localStorage.setItem(`filler-${i}`, 'x'.repeat(step)); i++ } catch { step = Math.floor(step / 2) } }
      return true
    })
    /** 看得到的「存不下」提醒 */
    const warned = (p) => p.evaluate(() => [...document.querySelectorAll('p, [role="status"], .lt-toast')].some((e) => e.getClientRects().length && /關掉頁面後內容就不見了|重新整理後進度會消失/.test(e.textContent)))

    // 號碼：排除 2,500 個，重新整理後一樣是 2,500 個可以抽；開始抽，抽到的都不是排除的
    const n = await open(`${HOME}#numbers`)
    await n.waitFor('.lt-nums')
    const skip = Array.from({ length: 2500 }, (_, i) => i + 1).join(',')
    assert.ok(skip.length > 10_000)
    await setValue(n, '.lt-nums__input', 1, 0); await setValue(n, '.lt-nums__input', 5000, 1); await setValue(n, SKIP, skip)
    await sleep(700)
    const nums = () => n.evaluate((s) => [document.querySelector(s).value.length, document.querySelector('.lt-nums__count').textContent.replace(/\D/g, '')], SKIP)
    assert.deepEqual(await nums(), [skip.length, '2500'])
    await n.goto(`${HOME}?again=1#numbers`); await n.waitFor('.lt-nums')
    assert.deepEqual(await nums(), [skip.length, '2500'], `${at}：排除號碼還在，可以抽的一樣多`)
    await press(n, size.mobile ? '.lt-bar' : '.lt-home', '開始抽獎'); await n.waitFor('.lt-host')
    for (let i = 0; i < 6; i++) { await n.key(' '); await sleep(700) }
    const won = await n.evaluate((k) => JSON.parse(localStorage.getItem(k)).data.event.records.map((r) => Number(r.name)), KEY)
    assert.ok(won.length >= 3 && won.every((x) => x > 2500), `${at}：抽到的都不是排除的（${won}）`)
    assert.deepEqual(n.problems(), [])
    await n.close()

    // 留言：排除帳號
    const c = await open(COMMENTS)
    const ban = Array.from({ length: 2500 }, (_, i) => `blocked_user_${i}`).join(', ')
    assert.ok(ban.length > 20_000)
    await setValue(c, EX, ban); await sleep(900)
    const len = () => c.evaluate((a) => document.querySelector(a).value.length, EX)
    assert.equal(await len(), ban.length)
    await c.goto(COMMENTS); await sleep(600)
    assert.equal(await len(), ban.length, `${at}：排除帳號還在`)
    assert.deepEqual(c.problems(), [])
    await c.close()

    // 存不下：號碼、留言都要看得到提醒
    for (const [path, sel, value] of [[`${HOME}#numbers`, SKIP, skip], [COMMENTS, EX, ban]]) {
      const f = await open(path)
      await f.waitFor(sel)
      assert.equal(await warned(f), false)
      await fill(f)
      await setValue(f, sel, value); await sleep(900)
      assert.equal(await warned(f), true, `${at}：${path} 存不下要提醒`)
      assert.equal(await f.evaluate((s) => document.querySelector(s).value.length, sel), value.length, '畫面上的還在，照樣可以抽')
      await f.close()
    }
    log(`${at}：排除號碼、排除帳號重新整理都還在；存不下會提醒`)
  }
}
