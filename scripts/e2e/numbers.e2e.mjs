// 抽號碼與數字轉盤頁的操作測試（en 與 zh-tw、電腦 1280 與手機 390，四組同時跑，各自一份儲存空間）：
//   1. 打開就能抽：預先產生的 HTML 就有 1 到 10；中文先看號碼、英文先看轉盤；沒動過不寫存檔、不建 AudioContext
//   2. 有動畫時：滾動的號碼、轉盤一個一個停；轉盤停下來指針指著最後一個號碼；抽的途中改不了範圍
//   3. 減少動態效果：改範圍、跳號（輸入與點號碼牌）、一次抽好幾個、抽到完剛好每個一次、全部放回、復原、關掉「不再出現」
//   4. 每一種錯誤與提示；1,000 個以上改用號碼；一次抽 100 個；重新整理後還在；抽到一半離開也記得
//   5. 全螢幕（電腦）：空白鍵抽、Esc 關、焦點回到按鈕；手機沒有橫向溢出、結果看得到
// 先 npm run build 或 build:preview；node scripts/e2e.mjs numbers
import { readFileSync } from 'node:fs'

const LANGS = [['en', '/lottery-tool/en/'], ['zh-tw', '/lottery-tool/']]
const SIZES = [['電腦', { width: 1280, height: 900 }], ['手機', { width: 390, height: 844, mobile: true }]]
const read = (f) => readFileSync(new URL(`../../${f}`, import.meta.url), 'utf8')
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
  // 四組同時跑、共用一個剪貼簿：記在自己這一頁
  Object.defineProperty(navigator, 'clipboard', { value: { writeText: (t) => { window.__copied = t; return Promise.resolve() } } })
  window.__events = []
  window.gtag = (...a) => window.__events.push(a)
})();`

export default async ({ browser, assert, log }) => {
  const one = async ([code, base], [device, size]) => {
    const MSG = JSON.parse(read(`src/i18n/messages/numpick/${code}.json`))
    const PATH = `${base}numbers/`
    const KEY = `cs-lottery-tool-${code === 'zh-tw' ? '' : `${code}-`}numpick`
    const WHERE = `${code} ${device}`
    const nf = new Intl.NumberFormat(code === 'zh-tw' ? 'zh-Hant-TW' : 'en-US')
    /** 訊息檔的字，照頁面的做法代入（複數、千分位） */
    const say = (key, vars = {}) => {
      let v = key.split('.').reduce((o, k) => o[k], MSG)
      if (v.$plural) v = v.$plural[vars.n === 1 && v.$plural.one ? 'one' : 'other']
      return v.replace(/\{(\w+)\}/g, (_, k) => (typeof vars[k] === 'number' ? nf.format(vars[k]) : String(vars[k])))
    }
    const open = async (opts = {}) => {
      const p = await browser.newPage({ ...size, isolated: true, ...opts })
      await p.send('Page.addScriptToEvaluateOnNewDocument', { source: FAKE_AUDIO })
      await p.goto(PATH)
      return p
    }
    const text = (p, s) => p.evaluate((sel) => document.querySelector(sel)?.textContent.trim() ?? null, s)
    const texts = (p, s) => p.evaluate((sel) => [...document.querySelectorAll(sel)].map((e) => e.textContent.trim()), s)
    const nums = async (p, s) => (await texts(p, s)).map(Number)
    const count = (p) => p.evaluate(() => document.querySelectorAll('[data-np-drawn] li').length)
    const saved = (p) => p.evaluate((k) => JSON.parse(localStorage.getItem(k) ?? 'null'), KEY)
    const has = (p, s) => p.evaluate((sel) => !!document.querySelector(sel), s)
    const view = (p, v) => p.click(`.lt-np__bar .lt-seg__item:nth-child(${v === 'numbers' ? 1 : 2}) .lt-chip`)
    /** 像使用者一樣選起來、重打 */
    const fill = async (p, name, value) => {
      await p.click(`[data-np-${name}]`)
      await p.evaluate((s) => document.querySelector(s).select(), `[data-np-${name}]`)
      if (value === '') await p.key('Backspace')
      else await p.type(value)
      assert.equal(await p.evaluate((s) => document.querySelector(s).value, `[data-np-${name}]`), value, `${WHERE} 填 ${name}`)
    }
    const total = (p) => p.evaluate(() => Number((document.querySelector('[data-np-total]')?.textContent ?? '0').replace(/[^\d]/g, '')))
    const press = (p) => p.evaluate(() => (document.querySelector('.lt-np__stage [data-np-draw]') ? '.lt-np__stage [data-np-draw]' : '.lt-np__stage [data-wheel-spin]')).then((s) => p.click(s))
    const draw = async (p, n, timeout = 15_000) => {
      const before = await total(p)
      await press(p)
      await p.waitFor((k) => Number((document.querySelector('[data-np-total]')?.textContent ?? '0').replace(/[^\d]/g, '')) === k, { timeout, args: [before + n] })
      const got = await nums(p, '.lt-np__stage [data-np-num]')
      assert.equal(got.length, n)
      assert.equal(new Set(got).size, n, `${WHERE} 同一次有重複：${got}`)
      assert.deepEqual(await nums(p, '[data-np-drawn] li.is-latest'), got, '紀錄最新的在前面，順序跟結果一樣')
      return got
    }
    const aria = (p) => p.evaluate(() => document.querySelector('[data-wheel-svg]').getAttribute('aria-label'))
    const overflow = (p) => p.evaluate(() => document.documentElement.scrollWidth - innerWidth)

    // 1. 打開
    const p = await open()
    const html = await p.evaluate(async () => (await fetch(location.href)).text())
    assert.ok(code === 'en' ? (html.match(/data-wheel-svg/g) ?? []).length === 1 : html.includes('data-np-draw'), '預先產生的 HTML 就有工具')
    assert.deepEqual(await p.evaluate(() => ['from', 'to', 'count'].map((x) => document.querySelector(`[data-np-${x}]`).value)), ['1', '10', '1'])
    assert.equal(await text(p, '[data-np-left]'), say('left', { n: 10 }))
    assert.equal(await has(p, '[data-wheel-svg]'), code === 'en', '英文先看轉盤，中文先看號碼')
    assert.equal(await text(p, '.lt-np-stage__none'), say(code === 'en' ? 'result.noneWheel' : 'result.none'))
    assert.equal((await texts(p, '[data-np-board] button')).length, 10)
    assert.equal(await p.evaluate(() => document.querySelector('.lt-modes__tab[aria-current]').dataset.mode), 'numpick')
    assert.ok(!/[—–]/.test(await text(p, 'main')), '沒有破折號')
    assert.ok(await overflow(p) <= 0, `${WHERE} 橫向溢出`)
    await sleep(600)
    assert.equal(await saved(p), null, '沒動過就不存')
    assert.equal(await p.evaluate(() => window.__fakeAudio.ctors), 0)

    // 2. 有動畫：號碼
    await view(p, 'numbers')
    await p.waitFor('[data-np-draw]')
    await press(p)
    await p.waitFor('.lt-np__stage .lt-reel__strip.is-rolling')
    assert.equal(await text(p, '[data-np-draw]'), say('draw.busy'))
    assert.equal(await p.evaluate(() => document.querySelector('[data-np-to]').readOnly), true, '抽的途中不能改範圍')
    assert.equal((await nums(p, '[data-np-num]')).length, 0, '還沒停不公布')
    await press(p)
    await p.waitFor('[data-np-num]', { timeout: 8000 })
    const [first] = await nums(p, '[data-np-num]')
    assert.ok(first >= 1 && first <= 10)
    assert.equal(await total(p), 1, '連按兩下只抽一次')
    assert.equal(await text(p, '[data-np-left]'), say('left', { n: 9 }))
    const starts = await p.evaluate(() => window.__fakeAudio.starts)
    assert.ok(starts.length > 3 && starts.at(-1) !== starts[0], `喀聲 ${starts.length - 1} 聲加停下一聲`)

    // 轉盤：剩 9 個，一次抽 3 個，一個一個停
    await view(p, 'wheel')
    await p.waitFor('[data-wheel-svg]')
    assert.equal(await aria(p), say('stage.ariaAt', { n: 10, at: String(first) }), '號碼畫面抽到的那個留著變灰，切到轉盤指針就指著它')
    await fill(p, 'count', '3')
    await press(p)
    await p.waitFor(() => document.querySelectorAll('.lt-np__stage [data-np-num]').length === 1, { timeout: 8000 })
    assert.equal(await p.evaluate(() => document.querySelectorAll('.lt-np__stage .lt-np-ball').length), 3, '三個位置先留好')
    assert.equal(await p.evaluate(() => document.querySelectorAll('[data-wheel-svg] path').length), 9, '之前抽過的拿掉了')
    await p.waitFor(() => document.querySelectorAll('[data-np-drawn] li').length === 4, { timeout: 12_000 })
    const three = await nums(p, '.lt-np__stage [data-np-num]')
    assert.equal(new Set([first, ...three]).size, 4, '抽過的沒有再出現')
    assert.equal(await aria(p), say('stage.ariaAt', { n: 9, at: String(three[2]) }), '指針停在最後一個')
    assert.equal(await p.evaluate(() => document.querySelectorAll('[data-wheel-svg] path.is-spent').length), 3)
    const events = await p.evaluate(() => window.__events.filter((e) => e[0] === 'event').map((e) => [e[1], e[2]]))
    assert.deepEqual(events, [['lottery_draw', { trigger: 'numbers' }], ['lottery_spin', {}]], '兩種畫面各送一次事件，不帶號碼')

    // 抽到一半就離開：照樣記得
    await fill(p, 'count', '2')
    await press(p)
    // 還在抽（畫面上還是四筆）時結果就已經存好了，不是等動畫播完
    assert.deepEqual(await p.evaluate((k) => [document.querySelector('[data-np-to]').readOnly, document.querySelectorAll('[data-np-drawn] li').length, JSON.parse(localStorage.getItem(k)).data.log.flat().length], KEY), [true, 4, 6], '離開前還在抽、已經存好')
    await p.goto(PATH)
    await p.waitFor(() => document.querySelectorAll('[data-np-drawn] li').length === 6)
    assert.equal(await p.evaluate(() => document.querySelector('[data-np-count]').value), '2', '設定也還在')
    assert.equal(new Set(await nums(p, '[data-np-drawn] li')).size, 6)
    assert.deepEqual(p.problems(), [], `${WHERE} 動畫`)
    await p.close()

    // 3. 減少動態效果，操作從頭走到尾
    const q = await open({ reducedMotion: true })
    await view(q, 'numbers')
    await fill(q, 'to', '45')
    await fill(q, 'skip', code === 'en' ? '7, 20-25' : '7、20-25')
    assert.equal(await text(q, '[data-np-left]'), say('left', { n: 38 }))
    await q.click('[data-np-board] li:nth-child(3) button')
    assert.equal(await q.evaluate(() => document.querySelector('[data-np-skip]').value), ['3', '7', '20-25'].join(MSG.separator), '點號碼牌會寫進欄位')
    await q.click('[data-np-board] li:nth-child(7) button')
    assert.equal(await q.evaluate(() => document.querySelector('[data-np-skip]').value), ['3', '20-25'].join(MSG.separator), '再點一次放回來')
    const pool = Array.from({ length: 45 }, (_, i) => i + 1).filter((n) => n !== 3 && !(n >= 20 && n <= 25))
    await fill(q, 'count', '6')
    assert.equal(await text(q, '[data-np-draw]'), say('draw.many', { n: 6 }))
    // 欄位裡按 Enter 只是填好了，不會開獎；焦點到了抽的按鈕，再按才抽，按住不放只抽一次
    await q.key('Enter')
    assert.ok(await q.evaluate(() => document.activeElement?.matches('.lt-np__stage [data-np-draw]')), 'Enter 把焦點交給抽的按鈕')
    assert.equal(await count(q), 0)
    await q.key('Enter')
    for (let k = 0; k < 3; k++) await q.key('Enter', { repeat: true })
    await sleep(100)
    assert.equal(await count(q), 6, '按住 Enter 只抽一次')
    assert.ok((await nums(q, '[data-np-num]')).every((n) => pool.includes(n)))
    for (let k = 0; k < 5; k++) await draw(q, 6)
    assert.equal(await text(q, '[data-np-note] span'), say('notice.short', { n: 2 }), '剩 2 個時先說')
    await draw(q, 2)
    assert.deepEqual((await nums(q, '[data-np-drawn] li')).sort((a, b) => a - b), pool, '抽到完剛好每個一次')
    assert.equal(await text(q, '[data-np-note] span'), say('notice.empty'))
    await press(q)
    await sleep(100)
    assert.equal(await total(q), 38, '抽完再按不會多')
    await q.click('[data-np-copy]')
    assert.deepEqual((await q.evaluate(() => window.__copied)).split(MSG.separator).map(Number), await q.evaluate((k) => JSON.parse(localStorage.getItem(k)).data.log.flat(), KEY), '複製照抽出的順序')
    await q.click('[data-np-refill]')
    await q.waitFor(() => !document.querySelector('[data-np-drawn]'))
    assert.equal(await text(q, '[data-np-left]'), say('left', { n: 38 }))
    assert.ok(await q.evaluate(() => document.activeElement?.matches('[data-np-draw]')), '放回之後焦點在「抽」')
    await q.click('[data-np-undo]')
    await q.waitFor(() => document.querySelectorAll('[data-np-drawn] li').length === 38)
    assert.ok(await q.evaluate(() => document.activeElement?.matches('[data-np-reset]')), '復原之後焦點在「全部放回」')
    await q.click('[data-np-reset]')
    await q.waitFor(() => !document.querySelector('[data-np-drawn]'))
    assert.ok(await q.evaluate(() => document.activeElement?.matches('[data-np-undo]')), '放回之後焦點在「復原」')

    // 跳過的欄位：看不懂的字要說；負數也能跳；全部跳過時號碼牌還點得回來
    await fill(q, 'skip', '7 abc')
    assert.equal(await text(q, '[data-np-skiphint]'), say('skip.unread', { text: 'abc' }))
    assert.equal(await has(q, '[data-np-note]'), false, '還在打字時上面不跳提示')
    await q.key('Enter')
    assert.ok(await q.evaluate(() => document.activeElement?.matches('[data-np-skip]')), '看不懂時 Enter 留在欄位')
    await q.click('.lt-np__stage [data-np-draw]')
    assert.equal(await text(q, '[data-np-note] span'), say('skip.unread', { text: 'abc' }))
    assert.equal(await count(q), 0, '有看不懂的字時不給抽')
    assert.equal(await has(q, '[data-np-left]'), false, '抽不了就不說可抽幾個')
    await fill(q, 'skip', '7 -3')
    assert.equal(await text(q, '[data-np-left]'), say('left', { n: 44 }), '「7 -3」是 7 和 -3')
    await fill(q, 'from', '-2')
    await fill(q, 'to', '1')
    await fill(q, 'skip', '-2--1')
    assert.equal(await text(q, '[data-np-skiphint]'), say('skip.hint'))
    assert.equal(await text(q, '[data-np-left]'), say('left', { n: 2 }))
    for (const k of [3, 4]) await q.click(`[data-np-board] li:nth-child(${k}) button`)
    assert.equal(await text(q, '[data-np-note] span'), say('errors.allSkipped'))
    assert.deepEqual(await q.evaluate(() => [...document.querySelectorAll('[data-np-board] button')].map((b) => b.getAttribute('aria-pressed'))), ['true', 'true', 'true', 'true'])
    await q.click('[data-np-board] li:nth-child(4) button')
    assert.equal(await text(q, '[data-np-left]'), say('left', { n: 1 }))
    await fill(q, 'from', '1')

    // 關掉「不再出現」：1 到 3 一次 3 個可以一直抽
    await fill(q, 'skip', '')
    await fill(q, 'to', '3')
    await fill(q, 'count', '3')
    await q.click('[data-np-keepout]')
    for (let k = 0; k < 3; k++) assert.deepEqual((await draw(q, 3)).sort(), [1, 2, 3])
    assert.equal(await text(q, '[data-np-left]'), say('left', { n: 3 }))
    await q.click('[data-np-keepout]')
    await q.waitFor('[data-np-refill]')
    await q.click('[data-np-refill]')

    // 4. 錯誤與提示
    const note = async (name, value, key, vars) => { await fill(q, name, value); assert.equal(await text(q, '[data-np-note] span'), say(key, vars), `${WHERE} ${name}=${value}`) }
    await note('to', '0', 'errors.order')
    await press(q)
    await sleep(100)
    assert.equal(await total(q), 0, '範圍不對按了不抽')
    await note('to', '', 'errors.missing')
    await note('to', '200000', 'errors.tooMany', { max: 100000 })
    await note('to', '99999999999', 'errors.tooBig', { max: 999999999 })
    await fill(q, 'to', '3')
    await note('skip', '1-3', 'errors.allSkipped')
    await fill(q, 'skip', '')
    await note('count', '0', 'errors.count', { max: 100 })
    await note('count', '101', 'errors.count', { max: 100 })
    // 最長的號碼（負九位數）在欄位裡看得到完整的，「可抽幾個」不折行
    await fill(q, 'count', '1')
    await fill(q, 'from', '-999999999')
    await fill(q, 'to', '-999900000')
    assert.equal(await text(q, '[data-np-left]'), say('left', { n: '100,000' }))
    const cut = await q.evaluate(() => {
      const cx = document.createElement('canvas').getContext('2d')
      const el = document.querySelector('[data-np-from]'), cs = getComputedStyle(el), pill = document.querySelector('[data-np-left]')
      cx.font = `${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`
      return { over: Math.ceil(cx.measureText(el.value).width - (el.getBoundingClientRect().width - ['paddingLeft', 'paddingRight', 'borderLeftWidth', 'borderRightWidth'].reduce((a, k) => a + parseFloat(cs[k]), 0))), lines: Math.round(pill.getBoundingClientRect().height / parseFloat(getComputedStyle(pill).lineHeight)) }
    })
    assert.ok(cut.over <= 0, `${WHERE} 九位數被切掉 ${cut.over}px`)
    assert.equal(cut.lines, 1, '「可抽幾個」折行')
    assert.ok(await overflow(q) <= 0, `${WHERE} 九位數橫向溢出`)
    await fill(q, 'from', '1')
    await fill(q, 'to', '5000')
    await fill(q, 'count', '100')
    assert.equal(await has(q, '[data-np-note]'), false)
    await draw(q, 100)
    assert.ok(await overflow(q) <= 0, `${WHERE} 一次 100 個橫向溢出`)
    await view(q, 'wheel')
    assert.equal(await text(q, '[data-np-note] span'), say('notice.big', { max: 1000 }))
    const lit = () => q.evaluate(() => document.querySelector('.lt-np__bar input:checked').value)
    assert.equal(await lit(), 'numbers', '轉盤放不下時亮著的是號碼')
    assert.equal(await has(q, '[data-wheel-svg]'), false, '超過 1,000 個改用號碼')
    await fill(q, 'to', '300')
    await fill(q, 'count', '1')
    await q.waitFor('[data-wheel-svg]')
    assert.equal(await lit(), 'wheel', '範圍改小自動換回轉盤')
    await fill(q, 'to', '5000')
    await view(q, 'numbers')
    assert.equal(await has(q, '[data-np-note]'), false)
    await fill(q, 'to', '300')
    assert.equal(await lit(), 'numbers', '點了亮著的號碼，範圍改小也不換')
    await view(q, 'wheel')
    await q.click('[data-np-reset]')
    assert.equal(await has(q, '.lt-np__stage [data-wheel-reading]'), false, '還沒抽，指針下面不寫')
    await q.click('[data-np-undo]')
    const [w] = await draw(q, 1)
    assert.equal(await text(q, '.lt-np__stage [data-wheel-reading]'), String(w), '格子太窄時指針下寫號碼')
    await q.click('[data-np-reset]')
    await fill(q, 'to', '400')
    await q.click('[data-np-undo]')
    assert.equal(await text(q, '.lt-np__stage [data-wheel-reading]'), String(w), '改過範圍再復原，指針還在同一個號碼')
    await sleep(600)
    const s = await saved(q)
    assert.equal(s.data.log.flat().length, 101)
    await q.goto(PATH)
    await q.waitFor('[data-np-drawn]')
    assert.deepEqual(await nums(q, '.lt-np__stage [data-np-num]'), [w], '重新整理後結果還在')
    assert.deepEqual(q.problems(), [], `${WHERE} 操作`)

    // 5. 全螢幕（電腦）與手機
    if (size.mobile) {
      assert.equal(await q.evaluate(() => getComputedStyle(document.querySelector('[data-np-full]')).display), 'none')
      const box = await q.evaluate(() => { const r = document.querySelector('[data-np-result]').getBoundingClientRect(); return { small: [...document.querySelectorAll('.lt-np button, .lt-np input:not([type=checkbox]):not([type=radio])')].filter((e) => e.offsetParent && e.getBoundingClientRect().height < 43.5).length, width: Math.round(r.width) } })
      assert.equal(box.small, 0, '按鈕與欄位都有 44px 高')
      // 矮的手機畫面：轉盤在中間時結果在下面看不到，抽完要自己捲出來
      await q.viewport(390, 460, true, 1)
      const seen = () => q.evaluate(() => { const r = document.querySelector('[data-np-result]').getBoundingClientRect(); return r.top >= -1 && r.bottom <= innerHeight + 1 })
      await q.rectOf('.lt-np__stage [data-wheel-spin]')
      assert.equal(await seen(), false, '抽之前結果在畫面外')
      await draw(q, 1)
      await sleep(400)
      assert.ok(await seen(), '抽完結果在畫面裡')
    } else {
      await fill(q, 'to', '20')
      await q.click('[data-np-reset]')
      await q.click('[data-np-full]')
      await q.waitFor('[data-np-fullscreen]')
      await q.waitFor(() => !document.fullscreenEnabled || !!document.fullscreenElement)
      await q.waitFor(() => document.activeElement?.closest('[data-np-fullscreen]'))
      await q.evaluate(() => document.activeElement.blur())
      await q.key(' ')
      await q.waitFor(() => document.querySelectorAll('[data-np-fullscreen] [data-np-num]').length === 1)
      const n = Number(await text(q, '[data-np-fullscreen] [data-np-num]'))
      assert.ok(n >= 1 && n <= 20)
      const under = await q.evaluate(() => Math.round(document.querySelector('.lt-np-full__hint').getBoundingClientRect().bottom - innerHeight))
      assert.ok(under <= 0, `全螢幕一頁放不下，超出 ${under}px`)
      await q.key('Escape')
      await q.waitFor(() => !document.querySelector('[data-np-fullscreen]'))
      await q.waitFor(() => document.activeElement?.matches('[data-np-full]'))

      // 同一頁開兩個分頁：一邊抽了、放回了，另一邊跟著換，兩邊抽不到同一個號碼，也不會來回寫個沒完
      const [a, c] = await Promise.all([browser.newPage({ ...size, reducedMotion: true }), browser.newPage({ ...size, reducedMotion: true })])
      const flat = (x) => x.evaluate((k) => JSON.parse(localStorage.getItem(k) ?? '{"data":{"log":[]}}').data.log.flat(), KEY)
      await a.goto(PATH)
      await a.evaluate((k) => localStorage.removeItem(k), KEY)
      await a.goto(PATH)
      const seenNums = [...await draw(a, 1)]
      // c 打開時讀到 a 抽的，自己還沒存過；a 全部放回之後，c 不能把舊的救回來
      await c.goto(PATH)
      await c.waitFor('[data-np-drawn]')
      await a.click('[data-np-reset]')
      await c.waitFor(() => !document.querySelector('[data-np-drawn]'))
      assert.ok(await a.evaluate(() => !!document.querySelector('[data-np-undo]')), '另一個分頁跟著換之後，這邊還能復原')
      seenNums.length = 0
      for (let k = 0; k < 6; k++) {
        const [me, other] = k % 2 ? [a, c] : [c, a]
        seenNums.push(...await draw(me, 1))
        await other.waitFor((n) => document.querySelectorAll('[data-np-drawn] li').length === n, { args: [k + 1] })
      }
      assert.equal(new Set(seenNums).size, 6, `兩個分頁抽到同一個：${seenNums}`)
      assert.deepEqual(await flat(a), seenNums, '存檔是兩邊的加起來')
      // 連按很快：事件排隊時也不會把舊的寫回去；停手之後存檔就不再動
      for (const x of [a, c]) await x.evaluate((k) => { window.__sync = 0; addEventListener('storage', (ev) => { if (ev.key === k) window.__sync += 1 }) }, KEY)
      await a.evaluate(() => { for (const s of ['[data-np-draw], [data-wheel-spin]', '[data-np-draw], [data-wheel-spin]']) document.querySelector('.lt-np__stage').querySelector(s).click() })
      await sleep(700)
      const n1 = await c.evaluate(() => window.__sync)
      assert.equal(await a.evaluate(() => window.__sync), 0, '另一個分頁只讀不寫')
      await sleep(400)
      assert.equal(await c.evaluate(() => window.__sync), n1, '存檔停下來了')
      assert.deepEqual([await count(a), await count(c)], [8, 8])
      assert.deepEqual([...a.problems(), ...c.problems()], [])
      await Promise.all([a.close(), c.close()])

      // 動畫還在播時另一個分頁也抽：只剩兩個號碼，兩邊各拿一個
      const [d, e] = await Promise.all([browser.newPage(size), browser.newPage(size)])
      await d.goto(PATH)
      await d.evaluate((k) => localStorage.removeItem(k), KEY)
      await d.goto(PATH)
      await view(d, 'numbers')
      await fill(d, 'to', '2')
      await sleep(600)
      await e.goto(PATH)
      await e.waitFor(() => document.querySelector('[data-np-to]').value === '2')
      await press(d)
      await sleep(300)
      await press(e)
      assert.ok(await d.evaluate(() => document.querySelector('[data-np-to]').readOnly), '兩邊同時在播')
      for (const x of [d, e]) await x.waitFor(() => document.querySelectorAll('[data-np-drawn] li').length === 2)
      assert.deepEqual((await flat(d)).sort(), [1, 2], '兩邊各拿一個')
      // 通知還沒到（同一頁自己寫的不會有 storage 事件）：播完不能蓋掉別人剛存的，結果框還是自己抽的那個
      await d.click('[data-np-reset]')
      await press(d)
      const own = await d.evaluate((k) => { const v = JSON.parse(localStorage.getItem(k)); const n = v.data.log.flat()[0]; v.data.log.push([3 - n]); localStorage.setItem(k, JSON.stringify(v)); return n }, KEY)
      await d.waitFor(() => document.querySelectorAll('[data-np-drawn] li').length === 2)
      assert.deepEqual(await flat(d), [own, 3 - own], '播完沒有蓋掉別人存的')
      assert.deepEqual(await nums(d, '.lt-np__stage [data-np-num]'), [own], '結果框是自己抽的')
      assert.deepEqual([...d.problems(), ...e.problems()], [])
      await Promise.all([d.close(), e.close()])
    }
    const links = await q.evaluate(() => [...document.querySelectorAll('.cs-prose a')].map((a) => new URL(a.href).pathname + new URL(a.href).hash))
    assert.deepEqual(links, [`${base}#numbers`, `${base}wheel/`], '說明連到同語系的首頁號碼模式與轉盤頁')
    assert.deepEqual(q.problems(), [], `${WHERE} 全螢幕與手機`)
    await q.close()
    log(`${WHERE}：打開就能抽、動畫、跳號、抽到完、放回與復原、錯誤、保存${size.mobile ? '、手機' : '、全螢幕'}`)
  }
  await Promise.all(LANGS.flatMap((l) => SIZES.map((s) => one(l, s))))
}
