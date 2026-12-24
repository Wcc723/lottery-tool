// 滑鼠按過主持台的鈕之後，空白鍵一律是「抽」（2026-12-24 體驗巡檢：以前會再撤銷一位、再跳過一個獎、再打開投影）；
// 鍵盤 Tab 上去按空白鍵照舊是按那顆鈕。投影的全螢幕：按完空白鍵也是抽；分組、轉盤同一個舞台元件
const START = '/lottery-tool/'
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const winners = (p) => p.evaluate(() => { const s = JSON.parse(localStorage.getItem('cs-lottery-tool-draw') ?? 'null'); return s?.data?.event?.records.length ?? 0 })
const summary = (p) => p.evaluate(() => document.querySelector('.lt-host__summary')?.textContent ?? '')
const focused = (p) => p.evaluate(() => document.activeElement?.className ?? '')
const mark = (p, scope, text) => p.evaluate((s, t) => {
  document.querySelectorAll('[data-e2e]').forEach((el) => el.removeAttribute('data-e2e'))
  const b = [...document.querySelectorAll(`${s} button`)].find((x) => x.textContent.includes(t) && x.getClientRects().length)
  b?.setAttribute('data-e2e', '1')
  return !!b
}, scope, text)

export default async ({ browser, assert, log }) => {
  for (const mobile of [false, true]) {
    const p = await browser.newPage(mobile ? { width: 375, height: 812, mobile: true, scale: 2, reducedMotion: true, isolated: true } : { width: 1280, height: 900, reducedMotion: true, isolated: true })
    const press = async (scope, text) => { assert.ok(await mark(p, scope, text), `找不到「${text}」`); await (mobile ? p.tap('[data-e2e]') : p.click('[data-e2e]')); await sleep(60) }
    /** 存檔裡的人數：自動保存晚 0.4 秒 */
    const count = async (want, msg) => { let n; for (let i = 0; i < 40; i++) { n = await winners(p); if (n === want) return; await sleep(50) } assert.equal(n, want, msg) }
    await p.goto(START)
    await press('.lt-card', '開始抽獎')
    await p.waitFor('.lt-host')
    for (let i = 0; i < 3; i++) { await p.key(' '); await sleep(40) }
    await count(3, '空白鍵抽三位')

    await press('.lt-host', '撤銷')
    assert.match(await focused(p), /lt-host__draw/, '焦點回到大按鈕')
    await count(2, '撤銷一位')
    await p.key(' '); await count(3, '撤銷之後按空白鍵是抽')
    await p.key('Enter'); await count(4, 'Enter 也是')

    await press('.lt-host', '下一個獎項')
    assert.match(await summary(p), /第 2 項/)
    await p.key(' '); await sleep(60)
    assert.match(await summary(p), /第 2 項/, '沒有再跳過一個獎')
    await count(5, '換獎之後按空白鍵是抽')

    // 投影：滑鼠打開、離開，空白鍵不會再打開
    await press('.lt-host', '投影模式')
    await p.waitFor('dialog.lt-stage[open] .lt-pj')
    await (mobile ? p.tap('.lt-pj__close') : p.click('.lt-pj__close'))
    await p.waitFor(() => !document.querySelector('dialog.lt-stage[open]'))
    await sleep(60)
    await p.key(' '); await count(6, '離開投影之後按空白鍵是抽')
    assert.equal(await p.evaluate(() => !!document.querySelector('dialog.lt-stage[open]')), false)

    // 加碼獎視窗：取消、送出之後都一樣
    await press('.lt-host', '加碼獎')
    await p.waitFor('dialog.lt-host-dialog[open]')
    await press('dialog.lt-host-dialog', '取消')
    await p.waitFor(() => !document.querySelector('dialog[open]')); await sleep(40)
    await p.key(' '); await count(7, '取消加碼獎之後按空白鍵是抽')
    await press('.lt-host', '加碼獎')
    await p.waitFor('dialog.lt-host-dialog[open]')
    await p.key('Enter')
    await p.waitFor(() => !document.querySelector('dialog[open]')); await sleep(40)
    assert.match(await focused(p), /lt-host__draw/)

    // 鍵盤：Tab 到「撤銷」按空白鍵，照舊是撤銷，焦點留在鈕上可以連按
    if (!mobile) {
      const before = await winners(p)
      assert.ok(await p.evaluate(() => { const b = [...document.querySelectorAll('.lt-host__actions button')].find((x) => x.textContent.includes('撤銷')); b.focus(); return document.activeElement === b }))
      await p.key(' ') // 先撤銷剛插入的加碼獎
      await p.key(' '); await count(before - 1, '鍵盤按撤銷照舊')
      assert.match(await p.evaluate(() => document.activeElement.textContent), /撤銷/)
    }
    assert.deepEqual(p.problems(), [])
    await p.close()
  }
  log('滑鼠、觸控按過鈕之後空白鍵都是抽；鍵盤照舊')

  // 都抽完之後撤銷：大按鈕這時才出現，焦點也要過去；投影裡抽、從首頁打開的投影關掉後也是
  const p = await browser.newPage({ width: 1280, height: 900, reducedMotion: true, isolated: true })
  await p.goto(START)
  assert.ok(await mark(p, '.lt-card', '投影模式'))
  await p.click('[data-e2e]')
  await p.waitFor('dialog.lt-stage[open] .lt-pj')
  await p.key(' ')
  await p.waitFor('.lt-pj.is-reveal .lt-pj__name')
  await p.key('Escape')
  await p.waitFor(() => !document.querySelector('dialog.lt-stage[open]'))
  await p.waitFor('.lt-host'); await sleep(80)
  assert.match(await focused(p), /lt-host__draw/, '從首頁打開的投影關掉後，焦點在大按鈕')
  // 在投影裡一路抽到「全部抽完」（主持台的最後一下是結束並看結果，不會停在這個畫面）
  await p.key('p')
  await p.waitFor('dialog.lt-stage[open] .lt-pj')
  for (let i = 0; i < 80 && !(await p.evaluate(() => !!document.querySelector('.lt-host__finished'))); i++) { await p.key(' '); await sleep(20) }
  await p.key('Escape')
  await p.waitFor(() => !document.querySelector('dialog.lt-stage[open]') && !!document.querySelector('.lt-host__finished'))
  assert.ok(await mark(p, '.lt-host', '撤銷'))
  await p.click('[data-e2e]'); await sleep(80)
  assert.match(await focused(p), /lt-host__draw/, '都抽完再撤銷')
  assert.deepEqual(p.problems(), [])
  await p.close()
  log('從首頁打開投影、都抽完再撤銷')

  // 全螢幕：三個舞台都是對 dialog 裡面那一層要求（對 dialog 本身要求，Chrome 會拒絕）
  const f = await browser.newPage({ width: 1280, height: 900, reducedMotion: true, isolated: true })
  await f.send('Page.addScriptToEvaluateOnNewDocument', { source: `{ const real = Element.prototype.requestFullscreen; window.__fs = []; Element.prototype.requestFullscreen = function (...a) { window.__fs.push(this.localName + '.' + this.className); if (this.localName === 'dialog') return Promise.reject(new TypeError('dialog')); return real.apply(this, a) } }` })
  const stages = [
    ['/lottery-tool/', async () => { assert.ok(await mark(f, '.lt-card', '投影模式')); await f.click('[data-e2e]'); await f.waitFor('.lt-pj'); assert.ok(await mark(f, '.lt-pj', '全螢幕')); await f.click('[data-e2e]') }],
    ['/lottery-tool/wheel/', async () => { await f.click('[data-wheel-fullscreen]') }],
  ]
  for (const [path, go] of stages) {
    await f.goto(path)
    await go(); await sleep(400)
    const r = await f.evaluate(() => ({ asked: window.__fs, on: document.fullscreenElement?.className ?? null, box: (() => { const b = document.querySelector('dialog.lt-stage[open] .lt-stage__box').getBoundingClientRect(); return [b.x, b.y, b.width - innerWidth, b.height >= innerHeight] })() }))
    assert.deepEqual(r.asked, ['div.lt-stage__box'], path)
    assert.deepEqual(r.box, [0, 0, 0, true], path)
    log(`${path} 全螢幕要求的是 ${r.asked[0]}，瀏覽器${r.on ? '有進全螢幕' : '沒給（無頭）'}`)
    if (path === '/lottery-tool/') { await f.key(' '); await f.waitFor('.lt-pj.is-reveal .lt-pj__name') }
  }
  await f.close()
}
