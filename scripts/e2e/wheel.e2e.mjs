// 轉盤頁（PATH）的操作測試（站長 2026 年 12 月 10 日改版：空的時候新增要明顯、不要範例與預設清單、貼上一律權重 1、轉動加音效）：
//   1. 一打開是空的：大輸入框、標題列的「貼上清單」「新增」不出現、沒有預設清單、沒動過不寫存檔
//   2. 沒有項目按「轉」：提示，焦點跳到大輸入框
//   3. 大輸入框貼上 CSV：只讀名稱，一律權重 1、不帶庫存；焦點到「轉」，空的表單收起來，標題列的按鈕出現
//   4. 空的送出：role=alert 的錯誤
//   5. 減少動態效果：直接公布、記一筆紀錄、重新整理後還原
//   6. 一般轉動的音效：AudioContext 換成假的（只記錄，不出聲），數喀聲與停下的一聲；離開頁面時收尾不出聲；
//      音效開關關掉就不建 AudioContext、不出聲，重新整理還是關著，「清除進度」不會把它打開
//   7. 「貼上清單」對話框也一律權重 1
//   8. 「清除進度」回到空的表單；9. 12 月 10 日以前的舊存檔（預設清單、範例的欄位）照樣讀得進來
//   10. 手機 375px：大輸入框與音效鈕看得到，沒有橫向溢出
// 每一段結束都檢查沒有 console 錯誤與 hydration 問題，並關掉那一頁。瀏覽器是靜音的，每一頁都先換掉 AudioContext，不會放出真的聲音。
// 先 npm run build 或 build:preview；node scripts/e2e.mjs wheel（headless Chrome，一次一個、低優先權）
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const PATH = '/lottery-tool/wheel/'
const KEY = 'cs-lottery-tool-wheel'
const SOUND_KEY = 'cs-lottery-tool-wheel-sound'
const MSG = JSON.parse(readFileSync(new URL('../../src/i18n/messages/wheel/zh-tw.json', import.meta.url), 'utf8'))
const TOOL = JSON.parse(readFileSync(new URL('../../src/i18n/messages/tool/zh-tw.json', import.meta.url), 'utf8'))
const BUILT = fileURLToPath(new URL('../../dist/lottery-tool/wheel/index.html', import.meta.url))
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
/** 訊息檔的 {n} 換成值 */
const fmt = (tpl, vars = {}) => tpl.replace(/\{(\w+)\}/g, (_, k) => String(vars[k]))

const SPIN = '.lt-wheel__main [data-wheel-spin]'
const SVG = '.lt-wheel__main [data-wheel-svg]'
const ROWS = '.lt-wheel-items__list [data-wheel-row]'
const NAMES = '.lt-wheel-items__list .lt-wheel-items__name'
const LOG_ROWS = '[data-wheel-log-body] tr'
const EMPTY = '[data-wheel-empty]'
const QUICK = '[data-wheel-quick]'
const MODAL = '.lt-wheel-modal[open]'
const CLEAR_DIALOG = '.lt-wheel__save dialog[open]'

/**
 * 假的 AudioContext：在頁面的程式之前換掉（Page.addScriptToEvaluateOnNewDocument）。
 * 記下建了幾個、decode 了哪些音檔（位元組數）、每次 createBufferSource().start() 用的是哪一個 buffer 與時間。
 * 不連到任何輸出，所以一定沒有聲音。
 */
const FAKE_AUDIO = `(() => {
  const rec = { ctors: 0, resumes: 0, decoded: [], starts: [] }
  let seq = 0
  class FakeAudioContext {
    constructor() { rec.ctors += 1; this.state = 'running'; this.destination = {}; this.currentTime = 0 }
    resume() { rec.resumes += 1; this.state = 'running'; return Promise.resolve() }
    close() { this.state = 'closed'; return Promise.resolve() }
    decodeAudioData(ab) {
      seq += 1
      const buf = { fakeId: seq, bytes: ab ? ab.byteLength : 0, duration: 0.2 }
      rec.decoded.push(buf.bytes)
      return Promise.resolve(buf)
    }
    createBufferSource() {
      const node = { buffer: null, connect: (n) => n, disconnect() {}, stop() {} }
      node.start = () => { rec.starts.push({ id: node.buffer ? node.buffer.fakeId : 0, t: performance.now() }) }
      return node
    }
    createGain() { return { gain: { value: 1 }, connect: (n) => n, disconnect() {} } }
  }
  Object.defineProperty(window, '__fakeAudio', { value: rec })
  window.AudioContext = FakeAudioContext
  window.webkitAudioContext = FakeAudioContext
})();`

export default async ({ browser, assert, log }) => {
  const text = (p, s) => p.evaluate((sel) => document.querySelector(sel)?.textContent.trim() ?? null, s)
  const texts = (p, s) => p.evaluate((sel) => [...document.querySelectorAll(sel)].map((e) => e.textContent.trim()), s)
  const count = (p, s) => p.evaluate((sel) => document.querySelectorAll(sel).length, s)
  const attr = (p, s, a) => p.evaluate((sel, name) => document.querySelector(sel)?.getAttribute(name) ?? null, s, a)
  const focused = (p, s) => p.evaluate((sel) => !!document.activeElement?.matches(sel), s)
  const stored = (p, k) => p.evaluate((key) => localStorage.getItem(key), k)
  /** 有畫出來、看得到（不是 display none、visibility hidden，也不是 0 大小） */
  const visible = (p, s) => p.evaluate((sel) => {
    const el = document.querySelector(sel)
    if (!el) return false
    const r = el.getBoundingClientRect()
    return r.width > 0 && r.height > 0 && el.checkVisibility({ visibilityProperty: true })
  }, s)
  /** 填輸入框並送出 input 事件（Vue 的雙向綁定靠它） */
  const fill = (p, s, value) => p.evaluate((sel, v) => {
    const el = document.querySelector(sel)
    el.focus()
    el.value = v
    el.dispatchEvent(new Event('input', { bubbles: true }))
    return true
  }, s, value)
  const audio = (p) => p.evaluate(() => JSON.parse(JSON.stringify(window.__fakeAudio)))
  const live = (p) => p.evaluate(() => [...document.querySelectorAll('[data-lt-live]')].map((e) => e.textContent).join('|'))
  const clean = (p, where) => assert.deepEqual(p.problems(), [], where)
  /** 按「轉」並等紀錄多一列（停下才記），一般轉動約 4.4 到 5.1 秒，低優先權時給寬一點 */
  const spinOnce = async (p) => {
    const n = await count(p, LOG_ROWS)
    await p.click(SPIN)
    await p.waitFor((sel, k) => document.querySelectorAll(sel).length === k, { timeout: 15_000, args: [LOG_ROWS, n + 1] })
  }
  /** 大輸入框加入項目，等列表出現 n 列 */
  const quickAdd = async (p, value, n) => {
    await fill(p, QUICK, value)
    await p.click('[data-wheel-quick-submit]')
    await p.waitFor((sel, k) => document.querySelectorAll(sel).length === k, { args: [ROWS, n] })
  }
  /** 每一段開新的一頁：localStorage 先清掉（同一個設定檔，前一段的存檔會留著），AudioContext 先換成假的 */
  const open = async (opts = {}) => {
    const p = await browser.newPage(opts)
    await p.send('Storage.clearDataForOrigin', { origin: browser.base, storageTypes: 'local_storage' })
    await p.send('Page.addScriptToEvaluateOnNewDocument', { source: FAKE_AUDIO })
    await p.goto(PATH)
    return p
  }

  // 1. 一打開是空的：SSR 與 hydration 都畫空的轉盤，項目欄是大輸入框
  {
    const html = readFileSync(BUILT, 'utf8')
    assert.ok(html.includes('data-wheel-empty'), '預先產生的 HTML 就是空的表單')
    assert.ok(!html.includes('data-preset'), '產物裡沒有預設清單')

    const p = await open()
    assert.equal(await text(p, 'h1'), MSG.h1)
    assert.equal(await count(p, ROWS), 0)
    assert.equal(await count(p, '.lt-wheel-items__list'), 0)
    assert.ok(await visible(p, EMPTY), '空的表單看得到')
    assert.ok(await visible(p, QUICK))
    assert.equal(await text(p, `${EMPTY} .lt-wheel-quick__title`), MSG.items.emptyTitle)
    assert.equal(await attr(p, QUICK, 'placeholder'), MSG.items.quick.placeholder)
    assert.equal(await text(p, '[data-wheel-quick-submit]'), MSG.items.quick.submit)
    assert.equal(await text(p, `${EMPTY} [data-wheel-add]`), MSG.items.quick.addOne)
    assert.equal(await count(p, `${EMPTY} .lt-drop`), 1, '可以拖放或選 CSV、TXT 檔')
    // 標題列的「貼上清單」「新增」與「清空項目」在沒有項目時不出現；「新增」只剩表單裡那一顆
    assert.equal(await count(p, '.lt-wheel-items .lt-wheel-head__actions'), 0)
    assert.equal(await count(p, '[data-wheel-paste]'), 0)
    assert.equal(await count(p, '[data-wheel-add]'), 1)
    assert.equal(await count(p, '[data-wheel-clear-items]'), 0)
    assert.equal(await count(p, '.lt-wheel__presets, [data-preset]'), 0, '沒有預設清單')
    assert.equal(await text(p, '[data-wheel-count]'), MSG.items.summary.empty)
    assert.equal(await text(p, '[data-wheel-result-name]'), MSG.result.none)
    assert.equal(await text(p, '[data-wheel-log-summary]'), MSG.log.summary.empty)
    assert.equal(await count(p, '[data-wheel-log-empty]'), 1)
    assert.equal(await attr(p, SVG, 'aria-label'), MSG.stage.ariaEmpty)
    assert.equal(await attr(p, SPIN, 'aria-disabled'), 'true')
    assert.equal(await attr(p, '[data-wheel-sound]', 'aria-pressed'), 'true', '音效預設開')
    assert.equal(await attr(p, '.lt-modes__tab[aria-current]', 'data-mode'), 'wheel')
    assert.ok(!/[—–]/.test(await text(p, '.lt-wheel')), '沒有破折號')
    const top = await p.evaluate((sel) => Math.round(document.querySelector(sel).getBoundingClientRect().top + scrollY), QUICK)
    log(`1280px：大輸入框在頁面 ${top}px`)
    // 沒動過：等過自動保存的 400 ms 也不寫
    await sleep(700)
    assert.equal(await stored(p, KEY), null, '沒動過就不存')
    assert.equal(await stored(p, SOUND_KEY), null)
    assert.deepEqual(await p.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith('cs-lottery-tool-wheel'))), [])
    assert.equal((await audio(p)).ctors, 0, '還沒按「轉」不建 AudioContext')
    clean(p, '一打開')
    await p.close()
    log('一打開是空的')
  }

  // 2. 沒有項目按「轉」：提示，焦點跳到大輸入框
  {
    const p = await open()
    await p.click(SPIN)
    await p.waitFor('[data-wheel-notice]')
    assert.equal(await text(p, '[data-wheel-notice]'), MSG.notices.noItems)
    assert.ok(await p.evaluate(() => document.querySelector('[data-wheel-notice]').classList.contains('lt-wheel__notice--warn')))
    assert.ok(await focused(p, QUICK), '焦點到大輸入框')
    await p.waitFor((s) => [...document.querySelectorAll('[data-lt-live]')].some((e) => e.textContent.includes(s)), { args: [MSG.notices.noItems] })
    assert.equal(await text(p, '[data-wheel-result-name]'), MSG.result.none)
    assert.equal((await audio(p)).ctors, 0, '沒有轉就不建 AudioContext')
    await sleep(500)
    assert.equal(await stored(p, KEY), null)
    clean(p, '沒有項目按轉')
    await p.close()
    log('沒有項目按「轉」')
  }

  // 3. 大輸入框貼 CSV：只讀名稱欄，一律權重 1、不限份數
  {
    const p = await open()
    await quickAdd(p, '名稱,權重,庫存\n杯子,2,3\n貼紙,5,9', 2)
    assert.deepEqual(await texts(p, NAMES), ['杯子', '貼紙'])
    assert.equal(await count(p, '[data-wheel-weight]'), 0, '沒有權重標示（都是 1）')
    assert.equal(await count(p, '[data-wheel-stock]'), 0, '沒有庫存標示')
    assert.equal(await count(p, '[data-wheel-pct]'), 0, '機率都一樣，不列百分比')
    await p.waitFor((s) => document.activeElement?.matches(s), { args: [SPIN] })
    assert.equal(await count(p, EMPTY), 0, '空的表單收起來')
    assert.equal(await count(p, '[data-wheel-paste]'), 1, '標題列出現「貼上清單」')
    assert.equal(await count(p, '[data-wheel-add]'), 1, '標題列出現「新增」')
    assert.equal(await text(p, '[data-wheel-paste]'), MSG.items.paste)
    assert.equal(await text(p, '[data-wheel-add]'), MSG.items.add)
    assert.equal(await count(p, '[data-wheel-clear-items]'), 1)
    assert.equal(await text(p, '[data-wheel-count]'), fmt(MSG.items.summary.count, { n: 2 }))
    assert.equal(await attr(p, SPIN, 'aria-disabled'), 'false')
    const label = await attr(p, SVG, 'aria-label')
    assert.ok(label.startsWith(fmt(MSG.stage.ariaList, { n: 2, names: '杯子、貼紙', at: '' })), label)
    assert.ok(['杯子', '貼紙'].some((n) => label.endsWith(n)), label)
    await p.waitFor((s) => [...document.querySelectorAll('[data-lt-live]')].some((e) => e.textContent.includes(s)), { args: [fmt(MSG.live.pasted, { n: 2 })] })
    // 自動保存：存的也是權重 1、沒有庫存
    await p.waitFor((k) => !!localStorage.getItem(k), { args: [KEY] })
    const saved = JSON.parse(await stored(p, KEY))
    assert.equal(saved.v, 1)
    assert.deepEqual(saved.data.items.map((it) => [it.name, it.weight, it.stock]), [['杯子', 1, null], ['貼紙', 1, null]])
    for (const k of ['preset', 'numbersN', 'sample']) assert.ok(!(k in saved.data), `存檔沒有 ${k}`)
    clean(p, '大輸入框')
    await p.close()
    log('大輸入框貼 CSV')
  }

  // 4. 空的送出：錯誤用 role=alert 念出來，輸入框標成無效；開始打字錯誤就收起來
  {
    const p = await open()
    await p.click('[data-wheel-quick-submit]')
    await p.waitFor(`${EMPTY} [role="alert"]`)
    assert.equal(await text(p, `${EMPTY} [role="alert"]`), MSG.dialogs.paste.empty)
    assert.equal(await attr(p, QUICK, 'aria-invalid'), 'true')
    const errId = await attr(p, `${EMPTY} [role="alert"]`, 'id')
    assert.ok((await attr(p, QUICK, 'aria-describedby')).split(' ').includes(errId), '錯誤接在輸入框的說明上')
    assert.ok(await focused(p, QUICK), '焦點回到輸入框')
    assert.equal(await count(p, ROWS), 0)
    // 只有空白也一樣
    await fill(p, QUICK, '  \n \n')
    assert.equal(await count(p, `${EMPTY} [role="alert"]`), 0, '打字就收起錯誤')
    await p.click('[data-wheel-quick-submit]')
    await p.waitFor(`${EMPTY} [role="alert"]`)
    assert.equal(await text(p, `${EMPTY} [role="alert"]`), MSG.dialogs.paste.empty)
    await p.click(QUICK)
    await p.type('杯')
    await p.waitFor((s) => !document.querySelector(s), { args: [`${EMPTY} [role="alert"]`] })
    assert.equal(await attr(p, QUICK, 'aria-invalid'), null)
    await sleep(500)
    assert.equal(await stored(p, KEY), null, '沒加進去就不存')
    clean(p, '空的送出')
    await p.close()
    log('空的送出')
  }

  // 5. 減少動態效果：不播動畫，直接公布並記一筆；重新整理後還原
  {
    const p = await open({ reducedMotion: true })
    await quickAdd(p, '杯子\n貼紙\n帆布袋', 3)
    await p.click(SPIN)
    await p.waitFor((sel) => document.querySelectorAll(sel).length === 1, { args: [LOG_ROWS] })
    const name = await text(p, '[data-wheel-result-name]')
    assert.ok(['杯子', '貼紙', '帆布袋'].includes(name), `直接公布：${name}`)
    assert.equal(await text(p, `${LOG_ROWS}.is-latest .lt-wheel-log__name`), name)
    assert.equal(await text(p, `${LOG_ROWS}.is-latest .lt-wheel-log__left`), MSG.log.unlimited)
    assert.equal(await text(p, '[data-wheel-result-meta]'), MSG.result.unlimited)
    assert.match(await text(p, '[data-wheel-result-time]'), /^\d\d:\d\d:\d\d$/)
    assert.equal(await text(p, '[data-wheel-log-summary]'), fmt(MSG.log.summary.count, { n: 1 }))
    assert.ok((await attr(p, SVG, 'aria-label')).endsWith(`指針停在${name}`))
    assert.equal(await attr(p, SPIN, 'aria-disabled'), 'false')
    await p.waitFor((n) => [...document.querySelectorAll('[data-lt-live]')].some((e) => e.textContent.includes(n)), { args: [fmt(MSG.live.result, { name })] })
    // 音效：減少動態效果也在停下時響一聲。第一轉時音檔還在 decode，停下的聲音等 decode 好才響（use-wheel-sound.ts 的 end，最多等 1.5 秒）
    let a = await audio(p)
    assert.equal(a.ctors, 1, '按「轉」才建 AudioContext')
    await p.waitFor(() => window.__fakeAudio.decoded.length === 2)
    await p.waitFor(() => window.__fakeAudio.starts.length === 1)
    a = await audio(p)
    assert.equal(a.starts.length, 1, '第一轉停下響一聲，沒有喀聲')
    await p.click(SPIN)
    await p.waitFor((sel) => document.querySelectorAll(sel).length === 2, { args: [LOG_ROWS] })
    await p.waitFor(() => window.__fakeAudio.starts.length === 2)
    a = await audio(p)
    assert.equal(a.starts.length, 2, '第二轉停下響一聲，沒有喀聲')
    // 重新整理：項目、紀錄、這次結果都還原
    await p.waitFor((k) => JSON.parse(localStorage.getItem(k) ?? 'null')?.data.log.length === 2, { args: [KEY] })
    const last = await text(p, '[data-wheel-result-name]')
    await p.goto(PATH)
    await p.waitFor((sel) => document.querySelectorAll(sel).length === 3, { args: [ROWS] })
    assert.equal(await count(p, LOG_ROWS), 2)
    assert.equal(await text(p, '[data-wheel-result-name]'), last)
    assert.equal(await count(p, EMPTY), 0)
    clean(p, '減少動態效果')
    await p.close()
    log('減少動態效果的轉動與紀錄')
  }

  // 6. 一般轉動的音效（假的 AudioContext）
  {
    const p = await open()
    assert.equal(await p.evaluate(() => document.visibilityState), 'visible', '分頁在前景（背景不放聲、也不跑動畫）')
    await quickAdd(p, '杯子\n帆布袋\n貼紙\n謝謝參加\n再轉一次\n馬克杯', 6)
    // 音檔掛載後就抓（同源、跟著建置打包），還沒按「轉」不建 AudioContext
    await p.waitFor(() => performance.getEntriesByType('resource').filter((e) => /\.mp3(\?|$)/.test(e.name)).length >= 2)
    const mp3 = await p.evaluate(() => performance.getEntriesByType('resource').filter((e) => /\.mp3(\?|$)/.test(e.name)).map((e) => e.name))
    assert.equal(mp3.length, 2)
    assert.ok(mp3.every((u) => u.startsWith(`${browser.base}/lottery-tool/assets/`)), `同源的音檔：${mp3.join(' ')}`)
    assert.equal((await audio(p)).ctors, 0)

    // 轉一次：一路喀、停下響一聲
    await p.click(SPIN)
    assert.equal((await audio(p)).ctors, 1, '按「轉」時建 AudioContext')
    assert.equal(await text(p, '[data-wheel-result-name]'), MSG.result.spinning)
    assert.equal(await attr(p, SPIN, 'aria-disabled'), 'true')
    await p.waitFor((sel) => document.querySelectorAll(sel).length === 1, { timeout: 15_000, args: [LOG_ROWS] })
    let a = await audio(p)
    assert.equal(a.decoded.length, 2, '兩個音檔都 decode 了')
    assert.ok(a.decoded.every((n) => n > 0), '音檔抓得到')
    assert.ok(a.starts.length >= 3, `至少兩聲喀加停下一聲：${a.starts.length}`)
    const endId = a.starts.at(-1).id
    const tickId = a.starts[0].id
    const ticks = a.starts.slice(0, -1)
    assert.notEqual(endId, tickId, '停下的那一聲是另一個音檔')
    assert.ok(ticks.every((s) => s.id === tickId), '中間都是喀聲')
    assert.equal(a.starts.filter((s) => s.id === endId).length, 1, '停下只響一聲')
    const gaps = ticks.slice(1).map((s, i) => s.t - ticks[i].t)
    // 喀聲最短間隔 40 ms（音效模組的 TICK_GAP_MS，用動畫的時間算；這裡量的是呼叫時間，留一點誤差）
    assert.ok(gaps.every((g) => g >= 30), `喀聲間隔太短：${Math.round(Math.min(...gaps))} ms`)
    assert.equal(await count(p, LOG_ROWS), 1)
    log(`喀 ${ticks.length} 聲、停下 1 聲，最短間隔 ${Math.round(Math.min(...gaps))} ms`)

    // 轉到一半離開頁面（pagehide）：直接停在結果、記下來，但不出停下的那一聲，也不再喀
    await p.click(SPIN)
    await p.waitFor((n) => window.__fakeAudio.starts.length > n, { args: [a.starts.length] })
    await p.evaluate(() => { window.dispatchEvent(new PageTransitionEvent('pagehide', { persisted: false })); return true })
    assert.notEqual(await text(p, '[data-wheel-result-name]'), MSG.result.spinning, '收尾：直接公布')
    assert.equal(await count(p, LOG_ROWS), 2)
    const afterHide = (await audio(p)).starts.length
    await sleep(400)
    a = await audio(p)
    assert.equal(a.starts.length, afterHide, '收尾之後不再出聲')
    assert.ok(a.starts.filter((s) => s.id === endId).length === 1, '收尾不響停下的那一聲')

    // 關掉音效：存成 '0'，轉動不出聲
    await p.click('[data-wheel-sound]')
    assert.equal(await attr(p, '[data-wheel-sound]', 'aria-pressed'), 'false')
    assert.equal(await stored(p, SOUND_KEY), '0')
    const before = a.starts.length
    await spinOnce(p)
    assert.equal((await audio(p)).starts.length, before, '關掉就不出聲')
    assert.equal(await count(p, LOG_ROWS), 3)

    // 重新整理：還是關著；不建 AudioContext、不出聲
    await p.waitFor((k) => JSON.parse(localStorage.getItem(k) ?? 'null')?.data.log.length === 3, { args: [KEY] })
    await p.goto(PATH)
    await p.waitFor((s) => document.querySelector(s)?.getAttribute('aria-pressed') === 'false', { args: ['[data-wheel-sound]'] })
    assert.equal(await count(p, ROWS), 6)
    await spinOnce(p)
    a = await audio(p)
    assert.equal(a.ctors, 0, '關著時按「轉」也不建 AudioContext')
    assert.equal(a.starts.length, 0)
    assert.equal(await count(p, LOG_ROWS), 4)

    // 「清除進度」：轉盤回到空的，音效還是關著
    await p.click('.lt-wheel__save .lt-savebar__clear')
    await p.waitFor(CLEAR_DIALOG)
    assert.equal(await text(p, `${CLEAR_DIALOG} h2`), TOOL.saves.clearTitle)
    await p.click(`${CLEAR_DIALOG} .lt-saves__danger`)
    await p.waitFor(EMPTY)
    assert.equal(await stored(p, SOUND_KEY), '0', '清除進度不動音效的選擇')
    assert.equal(await attr(p, '[data-wheel-sound]', 'aria-pressed'), 'false')
    await p.goto(PATH)
    await p.waitFor((s) => document.querySelector(s)?.getAttribute('aria-pressed') === 'false', { args: ['[data-wheel-sound]'] })
    assert.equal(await count(p, EMPTY), 1)

    // 再打開：存成 '1'
    await p.click('[data-wheel-sound]')
    assert.equal(await attr(p, '[data-wheel-sound]', 'aria-pressed'), 'true')
    assert.equal(await stored(p, SOUND_KEY), '1')
    clean(p, '音效')
    await p.close()
    log('音效與開關')
  }

  // 7. 「貼上清單」對話框：取代或加在後面，一律權重 1、不帶庫存
  {
    const p = await open({ reducedMotion: true })
    await quickAdd(p, '杯子\n貼紙', 2)
    // 先把一個改成權重 3：確定權重標示與機率會出現（下面「沒有標示」才有意義）
    await p.click('.lt-wheel-items__list li:first-child [data-wheel-row]')
    await p.waitFor(`${MODAL} [data-wheel-item-dialog]`)
    await fill(p, `${MODAL} [data-wheel-item-weight]`, '3')
    await p.click(`${MODAL} [data-wheel-dialog-ok]`)
    await p.waitFor((s) => !document.querySelector(s), { args: [MODAL] })
    assert.deepEqual(await texts(p, '[data-wheel-weight]'), [fmt(MSG.items.weightTag, { n: 3 })])
    assert.equal(await count(p, '[data-wheel-pct]'), 2)

    // 取代（預設）
    await p.click('[data-wheel-paste]')
    await p.waitFor(`${MODAL} textarea`)
    assert.equal(await text(p, `${MODAL} h2`), MSG.dialogs.paste.title)
    assert.equal(await p.evaluate((s) => document.querySelector(`${s} input[value="replace"]`).checked, MODAL), true, '預設取代')
    await fill(p, `${MODAL} textarea`, '名稱,權重,庫存\n馬克杯,3,10\n帆布袋,4,2')
    await p.click(`${MODAL} [data-wheel-dialog-ok]`)
    await p.waitFor((s) => !document.querySelector(s), { args: [MODAL] })
    assert.deepEqual(await texts(p, NAMES), ['馬克杯', '帆布袋'])
    assert.equal(await count(p, '[data-wheel-weight]'), 0, '貼上的一律權重 1')
    assert.equal(await count(p, '[data-wheel-stock]'), 0, '貼上的不帶庫存')
    assert.equal(await count(p, '[data-wheel-pct]'), 0)

    // 沒有表頭的 CSV：部門不能上轉盤
    await p.click('[data-wheel-paste]')
    await p.waitFor(`${MODAL} textarea`)
    await fill(p, `${MODAL} textarea`, '用戶 A,業務部\n用戶 B,行銷部\n用戶 C,業務部')
    await p.click(`${MODAL} [data-wheel-dialog-ok]`)
    await p.waitFor((s) => !document.querySelector(s), { args: [MODAL] })
    assert.deepEqual(await texts(p, NAMES), ['用戶 A', '用戶 B', '用戶 C'])
    // 隨手打的清單長得一樣：按一下改成每一格都是項目；加在後面的那次，原本的項目不動
    assert.ok((await text(p, '[data-wheel-onecol]')).includes(MSG.items.oneColumn.note))
    await p.waitFor((s) => [...document.querySelectorAll('[data-lt-live]')].some((e) => !e.closest('dialog:not([open])') && e.textContent.includes(s)), { args: [MSG.items.oneColumn.note] }) // 報讀器也聽得到
    await p.click('[data-wheel-everycell]')
    assert.deepEqual(await texts(p, NAMES), ['用戶 A', '業務部', '用戶 B', '行銷部', '用戶 C', '業務部'])
    assert.equal(await count(p, '[data-wheel-onecol]'), 0, '按完就收起來')
    await p.waitFor((s) => [...document.querySelectorAll('[data-lt-live]')].some((e) => e.textContent.includes(s)), { args: [fmt(MSG.items.oneColumn.live, { n: 6 })] })
    await p.click('[data-wheel-paste]')
    await p.waitFor(`${MODAL} textarea`)
    await p.click(`${MODAL} input[value="append"]`)
    await fill(p, `${MODAL} textarea`, '牛肉麵,水餃\n拉麵,咖哩飯')
    await p.click(`${MODAL} [data-wheel-dialog-ok]`)
    await p.waitFor('[data-wheel-onecol]')
    assert.equal((await texts(p, NAMES)).length, 8)
    await p.click('[data-wheel-everycell]')
    assert.ok(await focused(p, '[data-wheel-add]'), '焦點到「新增」')
    assert.deepEqual((await texts(p, NAMES)).slice(5), ['業務部', '牛肉麵', '水餃', '拉麵', '咖哩飯'])
    await p.click('[data-wheel-paste]')
    await p.waitFor(`${MODAL} textarea`)
    await fill(p, `${MODAL} textarea`, '馬克杯\n帆布袋')
    await p.click(`${MODAL} [data-wheel-dialog-ok]`)
    await p.waitFor((s) => !document.querySelector(s), { args: [MODAL] })

    // 加在後面（Tab 分隔，例如從 Excel 複製）
    await p.click('[data-wheel-paste]')
    await p.waitFor(`${MODAL} textarea`)
    await p.click(`${MODAL} input[value="append"]`)
    await fill(p, `${MODAL} textarea`, '鉛筆\t5\t2')
    await p.click(`${MODAL} [data-wheel-dialog-ok]`)
    await p.waitFor((s) => !document.querySelector(s), { args: [MODAL] })
    assert.deepEqual(await texts(p, NAMES), ['馬克杯', '帆布袋', '鉛筆'])
    assert.equal(await count(p, '[data-wheel-weight]'), 0)
    assert.equal(await count(p, '[data-wheel-stock]'), 0)

    // 空的：留在對話框，role=alert；Esc 取消不改
    await p.click('[data-wheel-paste]')
    await p.waitFor(`${MODAL} textarea`)
    await fill(p, `${MODAL} textarea`, '  ')
    await p.click(`${MODAL} [data-wheel-dialog-ok]`)
    await p.waitFor(`${MODAL} [role="alert"]`)
    assert.equal(await text(p, `${MODAL} [role="alert"]`), MSG.dialogs.paste.empty)
    assert.ok(await focused(p, `${MODAL} textarea`))
    await p.key('Escape')
    await p.waitFor((s) => !document.querySelector(s), { args: [MODAL] })
    assert.equal(await count(p, ROWS), 3, '取消不改')
    assert.ok(await focused(p, '[data-wheel-paste]'), '焦點回到「貼上清單」')
    clean(p, '貼上清單')
    await p.close()
    log('貼上清單對話框')
  }

  // 8. 「清除進度」：先問，取消不動；清除後回到空的表單，存檔刪掉
  {
    const p = await open({ reducedMotion: true })
    await quickAdd(p, '杯子\n貼紙', 2)
    await p.click(SPIN)
    await p.waitFor((sel) => document.querySelectorAll(sel).length === 1, { args: [LOG_ROWS] })
    await p.waitFor((k) => JSON.parse(localStorage.getItem(k) ?? 'null')?.data.log.length === 1, { args: [KEY] })
    await p.click('.lt-wheel__save .lt-savebar__clear')
    await p.waitFor(CLEAR_DIALOG)
    assert.equal(await text(p, `${CLEAR_DIALOG} .lt-dialog__text`), TOOL.saves.clearText)
    await p.click(`${CLEAR_DIALOG} .lt-dialog__actions .b3d-lite`)
    await p.waitFor((s) => !document.querySelector(s), { args: [CLEAR_DIALOG] })
    assert.equal(await count(p, ROWS), 2, '取消不清')
    assert.ok(await stored(p, KEY))
    await p.click('.lt-wheel__save .lt-savebar__clear')
    await p.waitFor(CLEAR_DIALOG)
    await p.click(`${CLEAR_DIALOG} .lt-saves__danger`)
    await p.waitFor(EMPTY)
    assert.ok(await visible(p, EMPTY))
    assert.equal(await count(p, ROWS), 0)
    assert.equal(await count(p, LOG_ROWS), 0)
    assert.equal(await count(p, '[data-wheel-paste]'), 0)
    assert.equal(await text(p, '[data-wheel-result-name]'), MSG.result.none)
    assert.equal(await text(p, '[data-wheel-log-summary]'), MSG.log.summary.empty)
    assert.equal(await attr(p, SVG, 'aria-label'), MSG.stage.ariaEmpty)
    assert.equal(await text(p, '.lt-wheel__save .lt-savebar__status'), TOOL.saves.cleared)
    await sleep(700)
    assert.equal(await stored(p, KEY), null, '清除後不會又寫回去')
    // 清除後照樣能加
    await quickAdd(p, '貼紙', 1)
    clean(p, '清除進度')
    await p.close()
    log('清除進度')
  }

  // 9. 12 月 10 日以前的舊存檔：preset、numbersN、sample、last.preset、last.n、log 的 sample 都不讀，項目與紀錄照常還原。
  //    項目名稱改過（帆布袋換成馬克杯）才算自己的攤位；沒動過的範例另外測，項目拿掉、紀錄留著
  {
    const p = await open({ reducedMotion: true })
    const at = '2026-12-09T06:32:08.000Z'
    const legacy = {
      v: 1,
      savedAt: at,
      data: {
        seq: 9,
        items: [
          { id: 'i1', name: '馬克杯', weight: 1, stock: 4, color: 'green', out: false },
          { id: 'i2', name: '貼紙', weight: 2, stock: null, color: 'orange', out: false },
        ],
        preset: 'food',
        numbersN: 40,
        sample: 'stall',
        log: [{ id: 'l5', at, itemId: 'i1', name: '馬克杯', color: 'green', left: 4, sample: true }],
        last: { itemId: 'i1', name: '馬克杯', color: 'green', left: 4, at, preset: 'food', n: 12 },
        rot: 30,
        ghostId: null,
        options: { autoRemove: false, boothHold: true, adv: true },
      },
    }
    await p.evaluate((k, v) => { localStorage.setItem(k, v); return true }, KEY, JSON.stringify(legacy))
    await p.goto(PATH)
    await p.waitFor((sel) => document.querySelectorAll(sel).length === 2, { args: [ROWS] })
    assert.deepEqual(await texts(p, NAMES), ['馬克杯', '貼紙'])
    assert.equal(await count(p, LOG_ROWS), 1)
    assert.equal(await text(p, '[data-wheel-result-name]'), '馬克杯')
    assert.equal(await text(p, '[data-wheel-result-meta]'), fmt(MSG.result.left, { n: 4 }))
    assert.equal(await count(p, EMPTY), 0)
    assert.ok(await stored(p, KEY), '讀得進來就不刪')
    await p.click(SPIN)
    await p.waitFor((sel) => document.querySelectorAll(sel).length === 2, { args: [LOG_ROWS] })
    await p.waitFor((k) => JSON.parse(localStorage.getItem(k) ?? 'null')?.data.log.length === 2, { args: [KEY] })
    const saved = JSON.parse(await stored(p, KEY)).data
    for (const k of ['preset', 'numbersN', 'sample']) assert.ok(!(k in saved), `重寫的存檔沒有 ${k}`)
    assert.ok(!('preset' in saved.last) && !('n' in saved.last))
    assert.ok(saved.log.every((e) => !('sample' in e)))
    assert.deepEqual(saved.options, { autoRemove: false })
    clean(p, '舊存檔')
    // 沒動過的範例（名稱都跟範例一樣）：站長「不要預設範例」，項目拿掉、回到大輸入框，紀錄留著
    const demo = structuredClone(legacy)
    demo.data.items[0].name = '帆布袋'
    await p.evaluate((k, v) => { localStorage.setItem(k, v); return true }, KEY, JSON.stringify(demo))
    await p.goto(PATH)
    await p.waitFor((sel) => document.querySelectorAll(sel).length === 1, { args: [LOG_ROWS] })
    assert.equal(await count(p, ROWS), 0)
    assert.equal(await count(p, EMPTY), 1, '回到大輸入框')
    assert.equal(await text(p, '[data-wheel-result-name]'), MSG.result.none)
    clean(p, '舊存檔的範例')
    await p.close()
    log('舊存檔')
  }

  // 10. 手機 375px：大輸入框與音效鈕看得到，全螢幕與攤位模式不出現，沒有橫向溢出；用觸控加入並轉
  {
    const p = await open({ width: 375, height: 740, mobile: true, scale: 2, reducedMotion: true })
    assert.ok(await visible(p, EMPTY), '空的表單看得到')
    assert.ok(await visible(p, QUICK))
    assert.ok(await visible(p, '[data-wheel-quick-submit]'))
    assert.ok(await visible(p, '[data-wheel-sound]'), '音效鈕看得到')
    assert.equal(await visible(p, '[data-wheel-booth]'), false, '手機沒有攤位模式')
    assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), '沒有橫向溢出')
    const top = await p.evaluate((sel) => Math.round(document.querySelector(sel).getBoundingClientRect().top + scrollY), QUICK)
    log(`375px：大輸入框在頁面 ${top}px`)
    await fill(p, QUICK, '杯子\n貼紙\n帆布袋')
    await p.tap('[data-wheel-quick-submit]')
    await p.waitFor((sel) => document.querySelectorAll(sel).length === 3, { args: [ROWS] })
    assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), '加了項目也沒有橫向溢出')
    await p.tap(SPIN)
    await p.waitFor((sel) => document.querySelectorAll(sel).length === 1, { args: [LOG_ROWS] })
    assert.ok(['杯子', '貼紙', '帆布袋'].includes(await text(p, '[data-wheel-result-name]')))
    await p.tap('[data-wheel-sound]')
    assert.equal(await attr(p, '[data-wheel-sound]', 'aria-pressed'), 'false')
    clean(p, '手機')
    await p.close()
    log('手機 375px')
  }
}
