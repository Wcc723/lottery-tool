// 主持控制台與投影模式的操作測試（build-plan 第 13 節）：開始抽獎 → 主持台、空白鍵抽、揭曉動畫停下才出名字、N 換獎、Z 撤銷、
// 不在場重抽（不放回）、插入加碼獎（名額檢查）、P 開投影（StageDialog）、投影裡空白鍵揭曉、Esc 關掉焦點回來、
// 字母鍵只在焦點在主持台裡時有用、375px 觸控、en 首頁、沒有 console 錯誤與 hydration 問題。
// 先 npm run build 或 build:preview；本機跑 node scripts/e2e.mjs host（headless Chrome，一次一個、低優先權）。
// 依賴首頁負責人掛好的「開始抽獎」鈕（文字是 messages/home 的 draw.start）與 HostConsole、ProjectorStage。

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

/** 在 scope 裡找文字包含 text 的按鈕，標上 data-e2e 再用真的滑鼠或觸控點 */
async function pressButton(p, text, { scope = 'body', tap = false } = {}) {
  const ok = await p.evaluate((s, txt) => {
    document.querySelectorAll('[data-e2e]').forEach((el) => el.removeAttribute('data-e2e'))
    const btn = Array.from(document.querySelectorAll(`${s} button`)).find((b) => b.textContent.includes(txt) && b.getClientRects().length)
    if (!btn) return false
    btn.setAttribute('data-e2e', '1')
    return true
  }, scope, text)
  if (!ok) throw new Error(`找不到按鈕「${text}」（${scope}）`)
  if (tap) await p.tap('[data-e2e]')
  else await p.click('[data-e2e]')
}

const winCount = (p) => p.evaluate(() => document.querySelectorAll('.lt-host__winlist .lt-host__win').length)
const noticeText = (p) => p.evaluate(() => document.querySelector('.lt-host__notice')?.textContent ?? '')
const projectorOpen = (p) => p.evaluate(() => !!document.querySelector('dialog.lt-stage[open] .lt-pj'))

/** 進度會自動保存：每一段都從範例開始，先到別頁把這台裝置的進度清掉再開 */
const fresh = async (p, path) => {
  await p.goto('/lottery-tool/wheel/')
  await p.evaluate(() => { for (const k of Object.keys(localStorage)) if (k.startsWith('cs-lottery-tool-')) localStorage.removeItem(k); return true })
  await p.goto(path)
}

async function startHost(p, startLabel, opts) {
  await pressButton(p, startLabel, opts)
  await p.waitFor('.lt-host')
  await p.waitFor(() => document.activeElement?.id === 'lt-host-h')
}

export default async ({ browser, assert, log }) => {
  // ── 減少動態效果：結果直接出來 ───────────────────────────────────────
  const p = await browser.newPage({ width: 1280, height: 900, reducedMotion: true })
  await fresh(p, '/lottery-tool/')
  await startHost(p, '開始抽獎', { scope: '.lt-card' })
  assert.match(await p.evaluate(() => document.querySelector('.lt-host__summary')?.textContent ?? ''), /第 1 項／共 5 項/)
  assert.equal(await winCount(p), 0)

  await p.key(' ')
  await p.waitFor('.lt-host__name')
  assert.equal(await winCount(p), 1, '空白鍵抽出一位')
  assert.ok(await p.evaluate(() => !!document.querySelector('.lt-host__direct')), '減少動態效果時標「直接出結果」')
  assert.match(await p.evaluate(() => document.querySelector('.lt-host__name').textContent), /^用戶 [A-Z]+$/, '範例名單是假的')
  // 報讀器：整頁共用的 live region 念出得獎者
  await p.waitFor(() => Array.from(document.querySelectorAll('[data-lt-live]')).some((el) => /第 1 位：用戶/.test(el.textContent)))
  log('空白鍵抽、直接出結果、播報')

  // 字母鍵：焦點不在主持台裡時不理（亂按 Z 不會撤銷得獎者）
  await p.evaluate(() => { document.activeElement?.blur(); document.body.focus() })
  await p.key('z')
  await sleep(100)
  assert.equal(await winCount(p), 1, '焦點在主持台外，Z 不撤銷')
  await p.click('#lt-host-h')
  await p.key('z')
  await p.click('.lt-confirm[open] .lt-confirm__danger')
  await p.waitFor(() => document.querySelectorAll('.lt-host__winlist .lt-host__win').length === 0)
  assert.match(await noticeText(p), /撤銷/)
  log('Z 只在主持台裡、撤銷有提示')

  // N：還有名額就換獎，提醒還有幾個名額沒抽
  await p.key(' ')
  await p.waitFor(() => document.querySelectorAll('.lt-host__winlist .lt-host__win').length === 1)
  await p.click('#lt-host-h')
  await p.key('n')
  await p.waitFor(() => /第 2 項／共 5 項/.test(document.querySelector('.lt-host__summary')?.textContent ?? ''))
  assert.match(await noticeText(p), /還有 19 個名額沒抽/)
  assert.equal(await p.evaluate(() => document.querySelectorAll('.lt-host__order .lt-host__done').length), 1, '開獎順序的已完成')
  log('N 換獎與提醒')

  // 不在場，重抽：選不放回 → 原本那位留著、劃掉、標不在場，補上一位
  await p.key(' ')
  await p.waitFor('[data-lt-absent]')
  await p.click('[data-lt-absent]')
  await p.waitFor('.lt-host__absent-menu')
  await p.waitFor(() => document.activeElement?.type === 'radio')
  assert.ok(await p.evaluate(() => document.querySelectorAll('.lt-host__absent-menu input[type=radio]')[0].checked), '預設放回名單')
  await p.evaluate(() => { document.querySelectorAll('.lt-host__absent-menu input[type=radio]')[1].setAttribute('data-e2e-radio', '1') })
  await p.click('[data-e2e-radio]')
  await pressButton(p, '重抽一位', { scope: '.lt-host__absent-menu' })
  await p.waitFor('.lt-host__win.is-absent')
  assert.equal(await winCount(p), 2)
  assert.match(await p.evaluate(() => document.querySelector('.lt-host__win.is-absent').textContent), /不放回，已重抽/)
  assert.equal(await p.evaluate(() => document.activeElement?.classList.contains('lt-host__draw')), true, '重抽完焦點回到大按鈕')
  // Esc 關掉行內選單，焦點回到那顆按鈕
  await p.click('.lt-host__win:not(.is-absent) [data-lt-absent]')
  await p.waitFor('.lt-host__absent-menu')
  await p.key('Escape')
  await p.waitFor(() => !document.querySelector('.lt-host__absent-menu'))
  assert.ok(await p.evaluate(() => document.activeElement?.hasAttribute('data-lt-absent')))
  log('不在場重抽、不放回、Esc 關選單')

  // 插入加碼獎：名額 0 不收，2 收下，排在目前獎項後面
  await pressButton(p, '插入加碼獎', { scope: '.lt-host' })
  await p.waitFor('dialog.lt-host-dialog[open]')
  await p.evaluate(() => { const i = document.getElementById('lt-host-bonus-quota'); i.focus(); i.select() })
  await p.type('0')
  await p.key('Enter')
  await p.waitFor(() => (document.querySelector('.lt-host-dialog__err')?.textContent ?? '').length > 0)
  assert.ok(await p.evaluate(() => document.querySelector('dialog.lt-host-dialog').open), '名額不對時不關')
  await p.evaluate(() => { const i = document.getElementById('lt-host-bonus-quota'); i.focus(); i.select() })
  await p.type('2')
  await p.key('Enter')
  await p.waitFor(() => !document.querySelector('dialog.lt-host-dialog[open]'))
  assert.match(await noticeText(p), /已插入加碼獎「加碼獎」（2 名）/)
  const bars = await p.evaluate(() => Array.from(document.querySelectorAll('.lt-host__order-item .lt-host__order-name')).map((el) => el.textContent))
  assert.equal(bars.length, 6)
  assert.match(bars[2], /加碼/, '加碼獎排在目前獎項後面')
  log('插入加碼獎')

  // 投影：P 打開（dialog 在 top layer），空白鍵揭曉，Esc 關掉，焦點回到主持台
  await p.click('#lt-host-h')
  await p.key('p')
  await p.waitFor(() => !!document.querySelector('dialog.lt-stage[open] .lt-pj'))
  await p.waitFor(() => document.activeElement?.classList.contains('lt-pj'))
  assert.match(await p.evaluate(() => document.querySelector('.lt-pj__url').textContent), /^casper\.tw\/lottery-tool$/)
  await p.key(' ')
  await p.waitFor('.lt-pj.is-reveal .lt-pj__name')
  assert.ok(await p.evaluate(() => document.querySelectorAll('.lt-pj__slot').length >= 1), '名額格')
  // 主持台在後面同步，但投影開著時不能操作（inert）
  await p.key('Escape')
  await p.waitFor(() => !document.querySelector('dialog.lt-stage[open]'))
  assert.equal(await projectorOpen(p), false)
  await p.waitFor(() => !!document.activeElement?.closest('.lt-host'))
  log('投影開、揭曉、Esc 關、焦點回來')

  // 角落的按鈕（觸控用）：開、抽、離開
  await pressButton(p, '投影模式', { scope: '.lt-host' })
  await p.waitFor(() => !!document.querySelector('dialog.lt-stage[open] .lt-pj'))
  await p.click('.lt-pj__close')
  await p.waitFor(() => !document.querySelector('dialog.lt-stage[open]'))

  // 結束並看結果：主持台收起來
  await pressButton(p, '結束並看結果', { scope: '.lt-host__progress-actions' })
  await p.waitFor(() => !document.querySelector('.lt-host'))
  assert.deepEqual(p.problems(), [])
  log('結束並看結果')
  await p.close()

  // ── 有動畫：名字先滾動，停下來才出現，得獎者清單也等動畫停 ───────────
  const m = await browser.newPage({ width: 1280, height: 900 })
  await fresh(m, '/lottery-tool/')
  await startHost(m, '開始抽獎', { scope: '.lt-card' })
  await m.key(' ')
  await m.waitFor('.lt-host__reveal .lt-reel')
  assert.equal(await m.evaluate(() => document.querySelectorAll('.lt-host__winlist .lt-host__win').length), 0, '動畫還沒停，清單不先出名字')
  assert.ok(await m.evaluate(() => document.querySelector('.lt-host__draw').getAttribute('aria-disabled') === 'true'), '揭曉中大按鈕暫停')
  await m.key(' ')
  await m.waitFor('.lt-host__reveal.is-landed .lt-host__name', { timeout: 6000 })
  assert.equal(await m.evaluate(() => document.querySelectorAll('.lt-host__winlist .lt-host__win').length), 1, '揭曉中再按空白鍵不會多抽')
  // 揭曉中打開投影：主持台直接停在結果，投影接手
  await m.key(' ')
  await m.waitFor('.lt-host__reveal .lt-reel')
  await m.click('#lt-host-h')
  await m.key('p')
  await m.waitFor(() => !!document.querySelector('dialog.lt-stage[open] .lt-pj'))
  await m.key('Escape')
  await m.waitFor(() => !document.querySelector('dialog.lt-stage[open]'))
  assert.ok(await m.evaluate(() => !document.querySelector('.lt-host__reveal .lt-reel')), '投影打開後主持台不再滾動')
  // 投影裡的揭曉動畫
  await m.click('#lt-host-h')
  await m.key('p')
  await m.waitFor(() => !!document.querySelector('dialog.lt-stage[open] .lt-pj'))
  await m.key(' ')
  await m.waitFor('.lt-pj .lt-reel')
  await m.waitFor('.lt-pj__hero-text.is-landed .lt-pj__name', { timeout: 8000 })
  await m.key('Escape')
  assert.deepEqual(m.problems(), [])
  log('動畫：停下才出名字、揭曉中不多抽、投影接手')
  await m.close()

  // ── 手機 375px 觸控：主持台自己的大按鈕、不橫向捲動 ────────────────
  const s = await browser.newPage({ width: 375, height: 740, mobile: true, scale: 2, reducedMotion: true })
  await fresh(s, '/lottery-tool/')
  await startHost(s, '開始抽獎', { scope: '.lt-card', tap: true })
  await s.tap('.lt-host__draw')
  await s.waitFor('.lt-host__name')
  assert.ok(await s.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), '375px 不橫向捲動')
  const pos = await s.evaluate(() => getComputedStyle(document.querySelector('.lt-host__draw')).position)
  assert.notEqual(pos, 'fixed', '大按鈕不固定在畫面底部（錨定廣告）')
  await pressButton(s, '投影模式', { scope: '.lt-host', tap: true })
  await s.waitFor(() => !!document.querySelector('dialog.lt-stage[open] .lt-pj.is-portrait'))
  await s.tap('.lt-pj__key')
  await s.waitFor('.lt-pj.is-reveal')
  await s.tap('.lt-pj__close')
  await s.waitFor(() => !document.querySelector('dialog.lt-stage[open]'))
  assert.deepEqual(s.problems(), [])
  log('375px 觸控、直式投影')
  await s.close()

  // ── 一次抽 30 位：焦點在得獎格子區時空白鍵是捲動、不是再抽；存不進去時主持台一直提醒 ──
  const g = await browser.newPage({ width: 1280, height: 900, reducedMotion: true })
  await fresh(g, '/lottery-tool/')
  await g.evaluate(() => {
    const set = (el, v, type) => { el.value = v; el.dispatchEvent(new Event(type, { bubbles: true })) }
    set(document.querySelectorAll('.lt-prize__quota input, .lt-prize__qty input, .lt-prize input[type=number], .lt-prize input[inputmode=numeric]')[0], '60', 'input')
    set(document.querySelector('.lt-opts__batch select'), 'all', 'change')
    return true
  })
  await startHost(g, '開始抽獎', { scope: '.lt-card' })
  await g.key(' ')
  await g.waitFor(() => document.querySelectorAll('.lt-host__multi-cell').length > 30)
  const drawn = await g.evaluate(() => document.querySelectorAll('.lt-host__multi-cell').length)
  assert.equal(drawn, 60)
  await g.evaluate(() => { document.querySelector('.lt-host__multi').focus(); return true })
  await g.key(' ')
  await sleep(200)
  assert.equal(await g.evaluate(() => document.querySelectorAll('.lt-host__multi-cell').length), 60)
  assert.match(await g.evaluate(() => document.querySelector('.lt-host__summary').textContent), /第 1 項／共 5 項/, '空白鍵沒有換獎或再抽')
  assert.equal(await g.evaluate(() => document.querySelectorAll('.lt-host__notice.is-warn').length), 0)
  await g.evaluate(() => { Storage.prototype.setItem = () => { throw new DOMException('full', 'QuotaExceededError') }; return true })
  await g.click('#lt-host-h')
  await g.key('n')
  await g.waitFor('.lt-host__notice.is-warn')
  await g.key('p')
  await g.waitFor('dialog.lt-stage[open] .lt-pj__warn')
  await g.key('Escape')
  assert.deepEqual(g.problems(), [])
  log('一次抽 60 位：捲動區的空白鍵不抽、存不進去有提醒')
  await g.close()

  // ── 頁面開好之後斷網：照樣開獎、投影（主持台與投影包在頁面裡，不是按了才下載） ──
  const off = await browser.newPage({ width: 1280, height: 900, reducedMotion: true, isolated: true })
  for (const path of ['/lottery-tool/', '/lottery-tool/comments/']) {
    await off.send('Network.emulateNetworkConditions', { offline: false, latency: 0, downloadThroughput: -1, uploadThroughput: -1 })
    await off.goto(path)
    await off.send('Network.emulateNetworkConditions', { offline: true, latency: 0, downloadThroughput: -1, uploadThroughput: -1 })
    await startHost(off, '開始抽獎', { scope: '.lt-card' })
    await off.key(' ')
    await off.waitFor('.lt-host__name')
    await off.click('#lt-host-h')
    await off.key('p')
    await off.waitFor('dialog.lt-stage[open] .lt-pj')
    await off.key(' ')
    await off.waitFor('.lt-pj.is-reveal .lt-pj__name')
    await off.key('Escape')
  }
  log('斷網也能開獎、投影（首頁、留言抽獎）')
  await off.close()

  // ── en 首頁 ─────────────────────────────────────────────────────────
  const e = await browser.newPage({ width: 1280, height: 900, reducedMotion: true })
  await fresh(e, '/lottery-tool/en/')
  await startHost(e, 'Start draw', { scope: '.lt-card' })
  assert.match(await e.evaluate(() => document.getElementById('lt-host-h').textContent), /Draw controls/)
  await e.key(' ')
  await e.waitFor('.lt-host__name')
  assert.match(await e.evaluate(() => document.querySelector('.lt-host__name').textContent), /^User [A-Z]+$/)
  assert.ok(await e.evaluate(() => !/[一-鿿]/.test(document.querySelector('.lt-host').textContent)), 'en 主持台沒有中文')
  await e.click('#lt-host-h')
  await e.key('p')
  await e.waitFor(() => !!document.querySelector('dialog.lt-stage[open] .lt-pj'))
  assert.match(await e.evaluate(() => document.querySelector('.lt-pj__url').textContent), /^casper\.tw\/lottery-tool\/en$/)
  await e.key('Escape')
  assert.deepEqual(e.problems(), [])
  log('en 首頁')
  await e.close()
}
