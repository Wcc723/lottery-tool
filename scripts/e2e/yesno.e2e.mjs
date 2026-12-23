// 是非轉盤頁的操作測試（en 與 zh-tw 各一輪）：
//   1. 打開就能轉：預先產生的 HTML 就有 8 格轉盤與「轉」鈕；沒動過不寫存檔、不建 AudioContext
//   2. 一般轉動：喀聲與停下的一聲（假的 AudioContext，不出聲）、結果跟指針下的格子一樣、次數加 1、重新整理後還在
//   3. 減少動態效果：三個答案 9 格；三戰兩勝先到 2 次就公布勝負，下一轉是新的回合；歸零
//   4. 手機 375px：轉盤與「轉」鈕在前、沒有橫向溢出；說明最後連到同語系的轉盤頁
// 先 npm run build 或 build:preview；node scripts/e2e.mjs yesno
import { readFileSync } from 'node:fs'

const LANGS = [['en', '/lottery-tool/en/'], ['zh-tw', '/lottery-tool/']]
const read = (f) => readFileSync(new URL(`../../${f}`, import.meta.url), 'utf8')
const fmt = (tpl, vars) => tpl.replace(/\{(\w+)\}/g, (_, k) => String(vars[k]))
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const FAKE_AUDIO = `(() => {
  const rec = { ctors: 0, starts: [] }
  class Fake {
    constructor() { rec.ctors += 1; this.state = 'running'; this.destination = {}; this.currentTime = 0 }
    resume() { return Promise.resolve() }
    close() { this.state = 'closed'; return Promise.resolve() }
    decodeAudioData(ab) { return Promise.resolve({ bytes: ab.byteLength, duration: 0.2 }) }
    createBufferSource() { const n = { buffer: null, connect: (x) => x, stop() {} }; n.start = () => rec.starts.push(n.buffer.bytes); return n }
    createGain() { return { gain: { value: 1 }, connect: (x) => x } }
  }
  Object.defineProperty(window, '__fakeAudio', { value: rec })
  window.AudioContext = Fake
  window.webkitAudioContext = Fake
})();`

export default async ({ browser, assert, log }) => {
  for (const [code, base] of LANGS) {
    const MSG = JSON.parse(read(`src/i18n/messages/yesno/${code}.json`))
    const PATH = `${base}yes-or-no-wheel/`
    const KEY = `cs-lottery-tool-${code === 'zh-tw' ? '' : `${code}-`}yesno`
    const open = async (opts = {}) => {
      const p = await browser.newPage(opts)
      await p.send('Storage.clearDataForOrigin', { origin: browser.base, storageTypes: 'local_storage' })
      await p.send('Page.addScriptToEvaluateOnNewDocument', { source: FAKE_AUDIO })
      await p.goto(PATH)
      return p
    }
    const text = (p, s) => p.evaluate((sel) => document.querySelector(sel)?.textContent.trim() ?? null, s)
    const texts = (p, s) => p.evaluate((sel) => [...document.querySelectorAll(sel)].map((e) => e.textContent.trim()), s)
    const saved = (p) => p.evaluate((k) => JSON.parse(localStorage.getItem(k) ?? 'null'), KEY)
    const aria = (p) => p.evaluate(() => document.querySelector('[data-wheel-svg]').getAttribute('aria-label'))
    const TWO = { n: 8, names: [MSG.answers.yes, MSG.answers.no].join(MSG.stage.separator) }
    const total = (p) => p.evaluate(() => [...document.querySelectorAll('[data-yn-counts] dd')].reduce((n, e) => n + Number(e.textContent), 0))
    const spin = async (p) => {
      const n = await total(p)
      await p.click('[data-wheel-spin]')
      await p.waitFor((k) => [...document.querySelectorAll('[data-yn-counts] dd')].reduce((a, e) => a + Number(e.textContent), 0) === k, { timeout: 12_000, args: [n + 1] })
    }
    const pickMode = (p, v) => p.evaluate((val) => { document.querySelector(`.lt-yn__modes input[value="${val}"]`).click() }, v)
    const NAMES = MSG.answers

    // 1. 打開就能轉
    const html = read(`dist${PATH}index.html`)
    assert.ok(html.includes('data-wheel-spin') && html.includes(NAMES.yes) && html.includes(MSG.sections.fair.h2), `${code}：預先產生的 HTML 有轉盤與說明`)
    const p = await open({ width: 1280, height: 900 })
    assert.equal(await text(p, 'h1'), MSG.h1)
    assert.deepEqual(await texts(p, '[data-wheel-svg] text'), Array.from({ length: 8 }, (_, i) => (i % 2 ? NAMES.no : NAMES.yes)))
    assert.equal(await text(p, '[data-yn-big]'), MSG.result.none)
    assert.equal(await aria(p), fmt(MSG.stage.aria, TWO), '還沒轉不說指針停在哪')
    assert.equal(await p.evaluate(() => document.querySelector('.lt-modes__tab[aria-current]').dataset.mode), 'yesno')
    assert.ok(!/[—–]/.test(await text(p, 'main')), '沒有破折號')
    await sleep(700)
    assert.equal(await saved(p), null, '沒動過就不存')
    assert.equal(await p.evaluate(() => window.__fakeAudio.ctors), 0)

    // 2. 一般轉動。轉第二次時已經有上一次的結果，轉動中也不說指針停在哪
    await spin(p)
    await p.click('[data-wheel-spin]')
    assert.equal(await aria(p), fmt(MSG.stage.aria, TWO), '轉動中')
    await p.waitFor(() => document.querySelectorAll('[data-yn-recent] li').length === 2, { timeout: 12_000 })
    const answer = await text(p, '[data-yn-big]')
    assert.ok([NAMES.yes, NAMES.no].includes(answer), answer)
    assert.equal(await aria(p), fmt(MSG.stage.ariaAt, { ...TWO, at: answer }))
    assert.equal((await texts(p, '[data-yn-recent] li')).at(-1), answer, '最新的在最後')
    const starts = await p.evaluate(() => window.__fakeAudio.starts)
    assert.ok(starts.length > 5 && starts.at(-1) !== starts[0], `喀聲 ${starts.length - 1} 聲加停下一聲`)
    await sleep(700)
    assert.equal((await saved(p)).data.recent.length, 2)
    await p.goto(PATH)
    await p.waitFor('[data-yn-recent]')
    assert.equal(await text(p, '[data-yn-big]'), answer, '重新整理後結果還在')
    assert.deepEqual(p.problems(), [], `${code} 一般轉動`)
    await p.close()
    log(`${code}：打開就能轉、結果與次數、重新整理`)

    // 3. 減少動態效果：三個答案、三戰兩勝、歸零
    const q = await open({ width: 1280, height: 900 })
    await q.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] })
    await pickMode(q, 'maybe')
    await q.waitFor(() => document.querySelectorAll('[data-wheel-svg] text').length === 9)
    assert.equal((await texts(q, '[data-wheel-svg] text')).filter((x) => x === NAMES.maybe).length, 3)
    // 只把第一個亂數固定成 2（九格的第 3 格，一定是第三個答案），其餘照常隨機，後面的三戰兩勝才不會每次都一樣。換模式後它的次數要還在
    await q.evaluate(() => { Object.defineProperty(crypto, 'getRandomValues', { configurable: true, value: (a) => { Crypto.prototype.getRandomValues.call(crypto, a); a[0] = 2; return a } }); return true })
    await spin(q)
    await q.evaluate(() => delete crypto.getRandomValues)
    assert.equal(await text(q, '[data-yn-big]'), NAMES.maybe)
    assert.equal(await aria(q), fmt(MSG.stage.ariaAt, { n: 9, names: [NAMES.yes, NAMES.no, NAMES.maybe].join(MSG.stage.separator), at: NAMES.maybe }))
    let spins = 1
    await pickMode(q, 'best')
    await q.waitFor(() => document.querySelectorAll('.lt-yn__slot').length === 3)
    for (let round = 0; round < 3; round++) {
      let n = 0
      let detail = ''
      do {
        await spin(q)
        n += 1
        spins += 1
        detail = await text(q, '[data-yn-detail]')
        // 還沒分出勝負：小字寫「這次」，框不上色
        const going = detail === fmt(MSG.result.round, { n: n + 1 })
        assert.equal(await text(q, '.lt-yn__label'), going ? MSG.result.spin : MSG.result.label)
        assert.equal(await q.evaluate(() => document.querySelector('[data-yn-result]').classList.contains('is-shown')), !going)
      } while (detail === fmt(MSG.result.round, { n: n + 1 }) && n < 3)
      const won = await text(q, '[data-yn-big]')
      assert.equal(detail, fmt(MSG.result.win, { answer: won, a: 2, b: n - 2 }), `第 ${round + 1} 回合`)
      assert.equal((await texts(q, '.lt-yn__slot.is-on')).filter((x) => x === won).length, 2)
    }
    assert.deepEqual(await texts(q, '[data-yn-counts] dt'), [NAMES.yes, NAMES.no, NAMES.maybe], '換模式後第三個答案的次數還在')
    assert.equal(await total(q), spins)
    assert.equal((await texts(q, '[data-yn-recent] li')).length, Math.min(spins, 10))
    await q.click('[data-yn-reset]')
    await q.waitFor(() => !document.querySelector('[data-yn-recent]'))
    assert.equal(await total(q), 0)
    assert.ok(await q.evaluate(() => document.activeElement?.matches('[data-yn-reset]')), '歸零後焦點還在')
    assert.equal(await text(q, '[data-yn-big]'), MSG.result.none)
    assert.deepEqual(q.problems(), [], `${code} 模式`)
    await q.close()
    log(`${code}：三個答案、三戰兩勝、歸零`)

    // 4. 手機
    const m = await open({ width: 375, height: 660 })
    const box = await m.evaluate(() => {
      const r = document.querySelector('[data-wheel-spin]').getBoundingClientRect()
      return { spinBottom: Math.round(r.bottom + scrollY), size: Math.round(Math.min(r.width, r.height)), overflow: document.documentElement.scrollWidth - innerWidth, modes: document.querySelector('.lt-yn__modes').getBoundingClientRect().top > r.bottom }
    })
    assert.ok(box.overflow <= 0 && box.modes && box.size >= 44, JSON.stringify(box))
    // 手機的第一屏放不下結果：轉完要捲到看得到，而且「轉」還在畫面上
    await spin(m)
    await m.waitFor(() => { const r = document.querySelector('[data-yn-result]').getBoundingClientRect(); return r.top >= 0 && r.bottom <= innerHeight && document.querySelector('[data-wheel-spin]').getBoundingClientRect().top >= 0 })
    assert.equal(await m.evaluate(() => document.querySelector('.cs-prose a')?.getAttribute('href')), `https://www.casper.tw${base}wheel/`)
    assert.deepEqual(m.problems(), [], `${code} 手機`)
    await m.close()
    log(`${code} 手機：「轉」鈕底部在頁面 ${box.spinBottom}px`)
  }
}
