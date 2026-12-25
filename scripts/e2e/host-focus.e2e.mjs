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

const ASK = '.lt-confirm[open]'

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

    // 撤銷會拿掉得獎者，先問一聲；焦點在「取消」，接著按空白鍵或 Enter 都不會改到名單
    for (const k of [' ', 'Enter']) {
      await press('.lt-host', '撤銷')
      await p.waitFor(ASK)
      assert.match(await p.evaluate(() => document.querySelector('.lt-confirm[open]').textContent), /撤銷：.*抽出「用戶 [A-Z]+」/, '寫清楚要撤掉誰')
      assert.equal(await p.evaluate(() => document.activeElement.textContent), '取消')
      await p.key(k); await p.waitFor(() => !document.querySelector('.lt-confirm[open]')); await sleep(60)
      assert.equal(await winners(p), 3, '沒有撤掉')
      assert.match(await focused(p), /lt-host__draw/, '焦點回到大按鈕')
    }
    await press('.lt-host', '撤銷')
    await p.waitFor(ASK)
    await press('.lt-confirm[open]', '撤銷')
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
    await press('dialog.lt-host-dialog', '加入')
    await p.waitFor(() => !document.querySelector('dialog[open]')); await sleep(40)
    assert.match(await focused(p), /lt-host__draw/)

    // 鍵盤：Tab 到「撤銷」按空白鍵。加碼獎不動到得獎者，直接收回；拿掉得獎者的要再到確認那顆，連按空白鍵不會撤掉
    if (!mobile) {
      const before = await winners(p)
      assert.ok(await p.evaluate(() => { const b = [...document.querySelectorAll('.lt-host__actions button')].find((x) => x.textContent.includes('撤銷')); b.focus(); return document.activeElement === b }))
      await p.key(' ') // 先撤銷剛插入的加碼獎
      for (let i = 0; i < 6; i++) { await p.key(' '); await sleep(30) }
      assert.equal(await winners(p), before, '連按空白鍵不會撤掉得獎者')
      if (!(await p.evaluate((s) => !!document.querySelector(s), ASK))) await p.key(' ')
      await p.waitFor(ASK)
      await p.key('Tab'); await p.key(' ')
      await count(before - 1, '鍵盤到確認那顆按空白鍵才撤銷')
      assert.match(await p.evaluate(() => document.activeElement.textContent), /撤銷/, '焦點留在原來的鈕')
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
  for (let i = 0; i < 200 && !(await p.evaluate(() => !!document.querySelector('.lt-host__finished'))); i++) { await p.key(' '); await sleep(60) }
  await p.key('Escape')
  await p.waitFor(() => !document.querySelector('dialog.lt-stage[open]') && !!document.querySelector('.lt-host__finished'))
  assert.ok(await mark(p, '.lt-host', '撤銷'))
  const all = await p.evaluate(() => document.querySelectorAll('.lt-host__winlist .lt-host__win').length)
  await p.click('[data-e2e]'); await sleep(80)
  assert.equal(await p.evaluate((s) => !!document.querySelector(s), ASK), false, '這一步只是回到最後一個獎，沒有拿掉人，不用問')
  assert.ok(await p.evaluate(() => document.querySelectorAll('.lt-host__winlist .lt-host__win').length) >= all)
  assert.match(await focused(p), /lt-host__draw/, '都抽完再撤銷')
  assert.deepEqual(p.problems(), [])
  await p.close()
  log('從首頁打開投影、都抽完再撤銷')

  // 手很快的時候：確認和「抽下一位」擠在同一刻，剛抽出的那位不會被撤掉；取消之後馬上又按 Z，新的確認框照樣有用；不在場選單按取消，空白鍵是抽
  {
    const q = await browser.newPage({ width: 1280, height: 900, reducedMotion: true, isolated: true })
    const ids = async () => { await sleep(500); return q.evaluate(() => JSON.parse(localStorage.getItem('cs-lottery-tool-draw')).data.event.records.map((r) => r.id)) }
    await q.goto(START)
    assert.ok(await mark(q, '.lt-card', '開始抽獎')); await q.click('[data-e2e]')
    await q.waitFor('.lt-host')
    for (let i = 0; i < 2; i++) { await q.key(' '); await sleep(40) }
    const two = await ids()
    assert.equal(two.length, 2)
    await q.key('z'); await q.waitFor(ASK)
    await q.evaluate((s) => { document.querySelector(`${s} .lt-confirm__danger`).click(); document.querySelector('.lt-host__draw').click(); return true }, ASK)
    const after = await ids()
    assert.equal(after.length, 3, '抽出一位，沒有撤掉')
    assert.deepEqual(after.slice(0, 2), two, '前面兩位都在')
    await q.key('z'); await q.waitFor(ASK)
    await q.evaluate((s) => { document.querySelector(`${s} button`).click(); document.activeElement.dispatchEvent(new KeyboardEvent('keydown', { key: 'z', code: 'KeyZ', bubbles: true, cancelable: true })); return true }, ASK)
    await sleep(100)
    await q.click(`${ASK} .lt-confirm__danger`)
    assert.deepEqual(await ids(), two, '第二次的確認框按得動')
    await q.click('[data-lt-absent]')
    await q.waitFor('.lt-host__absent-menu'); await sleep(40)
    assert.ok(await q.evaluate(() => !!document.activeElement.closest('.lt-host__absent-menu')), '選單打開時焦點在裡面')
    assert.ok(await mark(q, '.lt-host__absent-menu', '取消')); await q.click('[data-e2e]'); await sleep(40)
    await q.key(' ')
    assert.equal((await ids()).length, 3, '取消之後按空白鍵是抽')
    // 先前用過滑鼠，之後改用鍵盤：在「下一個獎項」上按 Z 再取消，焦點留在「下一個獎項」
    assert.ok(await mark(q, '.lt-host', '下一個獎項')); await q.click('[data-e2e]'); await sleep(40)
    await q.key(' '); await sleep(40)
    await q.evaluate(() => { document.querySelector('[data-e2e]').focus(); return true })
    await q.key('z'); await q.waitFor(ASK); await q.key('Escape')
    await q.waitFor(() => !document.querySelector('.lt-confirm[open]')); await sleep(40)
    assert.match(await q.evaluate(() => document.activeElement.textContent), /下一個獎項/)
    assert.deepEqual(q.problems(), [])
    await q.close()
    log('手很快的時候也不會撤錯人')
  }

  // 投影裡的 Z：一樣先問，問的時候空白鍵、Z 都不會改到名單，也不會在後面抽
  {
    const q = await browser.newPage({ width: 1280, height: 900, reducedMotion: true, isolated: true })
    await q.goto(START)
    assert.ok(await mark(q, '.lt-card', '投影模式')); await q.click('[data-e2e]')
    await q.waitFor('dialog.lt-stage[open] .lt-pj')
    for (let i = 0; i < 2; i++) { await q.key(' '); await sleep(60) }
    const n = async () => { await sleep(500); return winners(q) }
    assert.equal(await n(), 2)
    await q.key('z'); await q.waitFor(ASK)
    assert.equal(await q.evaluate((s) => { const r = document.querySelector(s).getBoundingClientRect(); return document.elementFromPoint(r.x + r.width / 2, r.y + 20)?.closest(s) != null }, ASK), true, '確認框在投影上面')
    await q.key('z'); await q.key('n'); await q.key(' ')
    await q.waitFor(() => !document.querySelector('.lt-confirm[open]'))
    assert.equal(await n(), 2, '取消，沒有撤掉')
    assert.ok(await q.evaluate(() => !!document.querySelector('dialog.lt-stage[open]')), '投影還在')
    await q.key('z'); await q.waitFor(ASK); await q.key('Escape')
    await q.waitFor(() => !document.querySelector('.lt-confirm[open]'))
    assert.ok(await q.evaluate(() => !!document.querySelector('dialog.lt-stage[open]')), 'Esc 只關確認框')
    await q.key(' '); assert.equal(await n(), 3, '接著按空白鍵是抽')
    await q.key('z'); await q.waitFor(ASK)
    assert.ok(await mark(q, ASK, '撤銷')); await q.click('[data-e2e]')
    assert.equal(await n(), 2, '確認之後才撤銷')
    assert.deepEqual(q.problems(), [])
    await q.close()
    log('投影的 Z 先問再撤銷')
  }

  // 主持台、投影、得獎名單的每一顆鈕：滑鼠按下去之後，或鍵盤停在上面，再按空白鍵、Enter，已經抽出的三位都還在
  {
    const q = await browser.newPage({ width: 1280, height: 900, reducedMotion: true, isolated: true })
    await q.goto(START)
    assert.ok(await mark(q, '.lt-card', '開始抽獎')); await q.click('[data-e2e]')
    await q.waitFor('.lt-host')
    for (let i = 0; i < 3; i++) { await q.key(' '); await sleep(40) }
    await q.waitFor(() => JSON.parse(localStorage.getItem('cs-lottery-tool-draw') ?? 'null')?.data?.event?.records.length === 3)
    const saved = await q.evaluate(() => localStorage.getItem('cs-lottery-tool-draw'))
    const wonOf = (raw) => JSON.parse(raw).data.event.records.filter((r) => r.status === 'won').map((r) => r.id)
    const first = wonOf(saved)
    /** 每一輪都從同一份存檔開始；離開頁面時會存一次，所以存檔在新頁面的程式跑之前放回去 */
    await q.send('Page.addScriptToEvaluateOnNewDocument', { source: `localStorage.setItem('cs-lottery-tool-draw', ${JSON.stringify(saved)})` })
    const places = [
      ['主持台', '.lt-host', async () => {}],
      ['投影', '.lt-pj', async () => { await q.key('p'); await q.waitFor('dialog.lt-stage[open] .lt-pj') }],
      ['得獎名單', '.lt-res', async () => { assert.ok(await mark(q, '.lt-host', '結束並看結果')); await q.click('[data-e2e]'); await q.waitFor(() => !document.querySelector('.lt-host')) }],
    ]
    let tried = 0
    for (const [place, scope, go] of places) {
      const open = async () => {
        await q.goto(START)
        assert.ok(await mark(q, '.lt-home', '繼續開獎')); await q.click('[data-e2e]')
        await q.waitFor('.lt-host'); await sleep(40)
        await go(); await sleep(40)
      }
      const pick = (i) => q.evaluate((s, k) => {
        document.querySelectorAll('[data-e2e]').forEach((el) => el.removeAttribute('data-e2e'))
        const all = [...document.querySelectorAll(`${s} button`)].filter((b) => !b.disabled && b.getClientRects().length)
        all[k]?.setAttribute('data-e2e', '1')
        return { n: all.length, name: all[k]?.textContent.trim() ?? '' }
      }, scope, i)
      await open()
      const { n } = await pick(0)
      assert.ok(n >= 3, `${place}的按鈕 ${n}`)
      for (let i = 0; i < n; i++) for (const by of ['滑鼠', '鍵盤']) {
        await open()
        const { name } = await pick(i)
        if (by === '滑鼠') await q.click('[data-e2e]')
        else { await q.evaluate(() => { document.querySelector('[data-e2e]').focus(); return true }); await q.key(' ') }
        await sleep(30)
        for (const k of [' ', 'Enter', ' ']) { await q.key(k); await sleep(30) }
        await sleep(450)
        const now = wonOf(await q.evaluate(() => localStorage.getItem('cs-lottery-tool-draw')))
        assert.deepEqual(first.filter((id) => !now.includes(id)), [], `${place}「${name}」用${by}按過之後，空白鍵、Enter 改掉了得獎名單`)
        tried++
      }
    }
    await q.close()
    log(`每顆鈕按過之後連按空白鍵、Enter，得獎名單都沒少（${tried} 種）`)
  }

  // 全螢幕：三個舞台都是對 dialog 裡面那一層要求（對 dialog 本身要求，Chrome 會拒絕）
  let f
  const press = async (scope, text) => { assert.ok(await mark(f, scope, text), `找不到「${text}」`); await f.click('[data-e2e]') }
  const stages = [
    ['/lottery-tool/', async () => { await press('.lt-card', '投影模式'); await f.waitFor('.lt-pj'); await press('.lt-pj', '全螢幕') }],
    ['/lottery-tool/comments/', async () => { await press('.lt-card', '投影模式'); await f.waitFor('.lt-pj'); await press('.lt-pj', '全螢幕') }],
    ['/lottery-tool/teams/', async () => { await press('.lt-teams', '投影'); await f.waitFor('.lt-teams-present'); await press('.lt-teams-present', '全螢幕') }],
    ['/lottery-tool/wheel/', async () => {
      await f.evaluate(() => { const t = document.querySelector('[data-wheel-quick]'); t.value = '珍奶\n綠茶\n紅茶'; t.dispatchEvent(new Event('input', { bubbles: true })); return true })
      await f.click('[data-wheel-quick-submit]')
      await f.waitFor(() => !document.querySelector('[data-wheel-fullscreen]').disabled)
      await f.click('[data-wheel-fullscreen]')
    }],
  ]
  for (const [path, go] of stages) {
    f = await browser.newPage({ width: 1280, height: 900, reducedMotion: true, isolated: true })
    await f.send('Page.addScriptToEvaluateOnNewDocument', { source: `{ const real = Element.prototype.requestFullscreen; window.__fs = []; Element.prototype.requestFullscreen = function (...a) { window.__fs.push(this.localName + '.' + this.className); if (this.localName === 'dialog') return Promise.reject(new TypeError('dialog')); return real.apply(this, a) } }` })
    await f.goto(path)
    await go(); await sleep(400)
    const r = await f.evaluate(() => ({ asked: window.__fs, on: document.fullscreenElement?.className ?? null, box: (() => { const b = document.querySelector('dialog.lt-stage[open] .lt-stage__box').getBoundingClientRect(); return [b.x, b.y, b.width - innerWidth, b.height >= innerHeight] })() }))
    assert.deepEqual(r.asked, ['div.lt-stage__box'], path)
    assert.equal(r.on, 'lt-stage__box', `${path} 真的進全螢幕`)
    assert.deepEqual(r.box, [0, 0, 0, true], path)
    if (path === '/lottery-tool/') {
      await f.key(' '); await f.waitFor('.lt-pj.is-reveal .lt-pj__name')
      await f.key('z'); await f.waitFor(ASK)
      assert.equal(await f.evaluate((s) => { const b = document.querySelector(s).getBoundingClientRect(); return document.elementFromPoint(b.x + b.width / 2, b.y + 20)?.closest(s) != null }, ASK), true, '全螢幕時確認框也看得到')
    }
    await f.close()
    log(`${path} 真的進全螢幕`)
  }
}
