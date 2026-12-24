// 留言抽獎（/lottery-tool/comments/，只有 zh-tw；舊網址是首頁的 #comments）的操作測試：舊網址轉過來、範例、平台切換、規則、被刷掉的名單、清空與確認框、
// 貼上自己的留言與平台建議、鍵盤、自動保存只存規則（不存貼上的原文）與清除進度、儲存被擋時照常能用、375px、
// 和開始抽獎的串接（得獎公告抽完才出現，沒有範例公告；遮帳號與複製公告在抽完之後測）。
// 先 npm run build 或 build:preview；node scripts/e2e.mjs comments（headless Chrome，一次一個、低優先權，站長說可以才跑）。
// 元件用 data-lt-comments="…" 當掛勾（src/features/comments/*.vue），字照 messages/home/zh-tw.json 的 comments.* 草稿。
const HOME = '/lottery-tool/comments/'
const KEY = 'cs-lottery-tool-comments'
const SEL = (name) => `[data-lt-comments="${name}"]`

export default async ({ browser, assert, log }) => {
  const p = await browser.newPage({ width: 1280, height: 900 })
  const text = (name) => p.evaluate((s) => document.querySelector(s)?.textContent?.replace(/\s+/g, ' ').trim() ?? null, SEL(name))
  const value = (name) => p.evaluate((s) => document.querySelector(s)?.value ?? null, SEL(name))
  const exists = (name) => p.evaluate((s) => !!document.querySelector(s), SEL(name))
  const visible = (name) => p.evaluate((s) => { const el = document.querySelector(s); return !!el && el.getClientRects().length > 0 }, SEL(name))
  const radio = (group, v) => p.evaluate((s) => { const el = document.querySelector(s); el?.click(); return !!el }, `${SEL(group)} input[value="${v}"]`)
  const checkedRadio = (group) => p.evaluate((s) => document.querySelector(s)?.value ?? null, `${SEL(group)} input:checked`)
  const waitText = (name, re) => p.waitFor((s, src) => new RegExp(src).test(document.querySelector(s)?.textContent ?? ''), { args: [SEL(name), re.source] })
  const open = async () => {
    await p.goto(HOME)
    await p.waitFor(SEL('panel'))
  }

  // ── 1. 範例：Instagram 300 則、235 人，貼不全的提醒、被刷掉的名單、公告預覽、合作關係聲明 ──
  await open()
  assert.equal(await checkedRadio('platform'), 'ig')
  assert.match(await value('paste'), /^user_a\n聖誕快樂 /, '框裡是範例')
  assert.equal(await value('keywords'), '聖誕快樂', '關鍵字預先填範例，一看就是文字、不是數值')
  assert.ok(await visible('sample-note'))
  assert.equal(await text('got'), '300')
  assert.equal(await value('total'), '450')
  assert.equal(await text('pct'), '67%')
  assert.match(await text('coverage-note'), /留言很多時常會貼不全/)
  assert.equal(await text('eligible'), '235')
  assert.equal(await text('toggle'), '被刷掉的 65 則')
  assert.equal(await p.evaluate((s) => document.querySelectorAll(`${s} > li`).length, SEL('rejected')), 65)
  assert.equal(await text('pool'), '抽獎名單 235 人')
  assert.match(await text('announcement-box'), /^抽完獎後，這裡會出現/, '還沒抽不放範例公告')
  assert.equal(await exists('copy'), false, '還沒抽沒有複製公告')
  assert.equal(await exists('mask'), false, '還沒抽沒有遮帳號開關')
  assert.match(await text('disclaimer'), /抽獎大師與 Meta、Threads 沒有合作關係/)
  const paste = await value('paste')
  assert.doesNotMatch(paste, /王小明|陳怡君|xiaoming|yiting/, '範例一看就是假的')
  assert.deepEqual(p.problems(), [], '載入沒有 console 錯誤、hydration 問題')
  log('範例（Instagram）')

  // ── 2. 每則各算、展開收合 ──
  await radio('count', 'each')
  await waitText('pool', /則（235 人）/)
  assert.match(await text('pool'), /^抽獎名單 \d+ 則（235 人）$/)
  await radio('count', 'once')
  await waitText('eligible', /^235$/)
  await p.click(SEL('toggle'))
  assert.equal(await p.evaluate((s) => document.querySelector(s).getAttribute('aria-expanded'), SEL('toggle')), 'false')
  log('一人一次、每則各算')

  // ── 3. Facebook：換範例、排除帳號跟著換、標記人數停用並說明；Threads：沒有總數、至少標記 1 位 ──
  await radio('platform', 'fb')
  await waitText('eligible', /^18$/)
  assert.match(await value('paste'), /^範例小舖\n/)
  assert.equal(await value('exclude'), '範例小舖, 範例小舖 小編')
  assert.equal(await p.evaluate((s) => document.querySelector(s).disabled, SEL('tags-more')), true)
  assert.ok(await visible('fb-note'))
  assert.match(await text('fb-note'), /選 Facebook 時停用：粉專活動規定不能要求參加者標記朋友/)
  assert.equal(await text('pct'), '93%')
  await radio('platform', 'threads')
  await waitText('eligible', /^22$/)
  assert.equal(await exists('total'), false, 'Threads 不顯示總回覆數')
  assert.match(await text('coverage'), /貼到 28 則回覆.*Threads 不顯示總回覆數/)
  await p.click(SEL('tags-more'))
  await waitText('eligible', /^21$/)
  assert.match(await text('tags'), /^1/)
  await p.click(SEL('tags-less'))
  await waitText('eligible', /^22$/)
  log('Facebook、Threads')

  // ── 4. 鍵盤：平台是一組單選，方向鍵換 ──
  await p.evaluate((s) => document.querySelector(s)?.focus(), `${SEL('platform')} input:checked`)
  await p.key('ArrowLeft')
  await p.waitFor((s) => document.querySelector(s)?.value === 'ig', { args: [`${SEL('platform')} input:checked`] })
  log('鍵盤')

  // ── 5. 清空（範例不用問）、空狀態；貼上自己的留言換掉範例；平台建議 ──
  await p.click(SEL('clear'))
  await p.waitFor(SEL('empty'))
  assert.equal(await value('paste'), '')
  assert.equal(await exists('result'), false)
  assert.equal(await exists('coverage'), false)
  assert.equal(await value('exclude'), '', '範例的排除帳號跟著清掉')
  assert.equal(await text('pool'), '抽獎名單 0 人')
  assert.equal(await exists('copy'), false)
  assert.match(await text('announcement-box'), /抽完獎後，這裡會出現/)
  await p.click(SEL('load-sample'))
  await p.waitFor(SEL('sample-note'))
  const fbPaste = '最相關\n用戶 A\n+1 想要\n4天\n讚\n回覆\n用戶 B\n+1 一起\n3天\n讚\n回覆\n用戶 C\n好可愛\n2天\n讚\n回覆'
  const prevented = await p.evaluate((s, t) => {
    const dt = new DataTransfer()
    dt.setData('text/plain', t)
    const e = new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true })
    document.querySelector(s).dispatchEvent(e)
    return e.defaultPrevented
  }, SEL('paste'), fbPaste)
  assert.equal(prevented, true, '範例時貼上會整段換掉')
  await p.waitFor(SEL('suggest'))
  assert.equal(await exists('sample-note'), false)
  assert.equal(await value('total'), '')
  assert.match(await text('notices'), /這段看起來像 Facebook 的留言/)
  await p.click(SEL('suggest'))
  await waitText('eligible', /^3$/)
  assert.equal(await value('keywords'), '', '貼上自己的留言、一則都沒有範例關鍵字時，關鍵字拿掉，不會把人刷光')
  assert.equal(await checkedRadio('platform'), 'fb')
  assert.match(await value('paste'), /^最相關\n用戶 A/, '換平台時自己的留言留著')
  assert.equal(await text('pool'), '抽獎名單 3 人')
  log('清空、貼上自己的留言、平台建議')

  // ── 6. 自己的留言：打字停一下才整理；清空要確認，Esc 取消、確認後清掉 ──
  await p.evaluate((s) => { const el = document.querySelector(s); el.focus(); el.setSelectionRange(el.value.length, el.value.length) }, SEL('paste'))
  await p.type('\n用戶 D\n+1 我也要\n1天\n讚\n回覆')
  await waitText('eligible', /^4$/)
  await p.click(SEL('clear'))
  await p.waitFor(() => document.querySelector('[data-lt-comments="confirm"]')?.open === true)
  assert.match(await text('confirm'), /清空貼上的留言？.*貼上的 4 則留言會清空/)
  await p.key('Escape')
  await p.waitFor(() => document.querySelector('[data-lt-comments="confirm"]')?.open === false)
  assert.match(await value('paste'), /用戶 D/, 'Esc 不清空')
  await p.click(SEL('clear'))
  await p.waitFor(() => document.querySelector('[data-lt-comments="confirm"]')?.open === true)
  await p.click(SEL('confirm-ok'))
  await p.waitFor(SEL('empty'))
  assert.equal(await p.evaluate(() => document.activeElement?.matches('[data-lt-comments="paste"]')), true, '清空後焦點回到貼上框')
  assert.deepEqual(p.problems(), [])
  log('打字、確認框')

  // ── 6b. 範例的關鍵字：換成自己的留言就拿掉，不管留言裡有沒有這幾個字；使用者自己設過的照舊 ──
  const pasteAs = (t) => p.evaluate((s, x) => {
    const el = document.querySelector(s)
    el.value = x
    el.dispatchEvent(new Event('input', { bubbles: true }))
    return true
  }, SEL('paste'), t)
  const reopen = async () => {
    await p.goto('/lottery-tool/wheel/')
    await p.evaluate((k) => { localStorage.removeItem(k); return true }, KEY)
    await open()
    await radio('platform', 'fb')
    await waitText('eligible', /^18$/)
  }
  await reopen()
  await pasteAs('')
  await p.waitFor(SEL('empty'))
  await pasteAs('最相關\n用戶 A\n聖誕快樂 +1\n4天\n讚\n回覆\n用戶 B\n路過\n3天\n讚\n回覆')
  await waitText('eligible', /^2$/)
  assert.equal(await value('keywords'), '', '只有一個人寫到，其他人不會被刷掉')
  // 以前的存檔（2026-12-24 以前）沒記關鍵字是不是範例的：貼上自己的留言也不會變成 0 人
  await reopen()
  await p.waitFor((k) => /keywordsAuto/.test(localStorage.getItem(k) ?? ''), { args: [KEY] })
  const before = await p.evaluate((k) => localStorage.getItem(k).replace(/,?"keywordsAuto":(true|false)/, ''), KEY)
  await p.goto('/lottery-tool/wheel/')
  await p.evaluate((k, v) => { localStorage.setItem(k, v); return true }, KEY, before)
  await open()
  await p.waitFor((s) => document.querySelector(s)?.value === 'fb', { args: [`${SEL('platform')} input:checked`] })
  await pasteAs(fbPaste)
  await waitText('eligible', /^3$/)
  assert.equal(await value('keywords'), '')
  await reopen()
  await pasteAs('')
  await p.waitFor(SEL('empty'))
  await pasteAs(fbPaste)
  await waitText('eligible', /^3$/)
  assert.equal(await value('keywords'), '', '先刪光再貼也一樣')
  await reopen()
  for (const v of ['聖誕', '聖誕快樂']) await p.evaluate((s, x) => { const el = document.querySelector(s); el.value = x; el.dispatchEvent(new Event('input', { bubbles: true })); return true }, SEL('keywords'), v)
  await p.waitFor((k) => /聖誕快樂/.test(localStorage.getItem(k) ?? ''), { args: [KEY] })
  await open()
  await p.waitFor((s) => document.querySelector(s)?.value === 'fb', { args: [`${SEL('platform')} input:checked`] })
  await pasteAs(fbPaste)
  await waitText('eligible', /^0$/)
  assert.equal(await value('keywords'), '聖誕快樂', '自己設過的關鍵字不拿掉，重新整理後也一樣')
  // 只有貼文標題寫「聖誕快樂」、留言都沒有：一樣拿掉
  await reopen()
  await pasteAs(`範例小舖\n聖誕快樂，留言抽禮物\n${fbPaste}`)
  await p.waitFor((s) => document.querySelector(s)?.value === '', { args: [SEL('keywords')] })
  assert.notEqual(await text('eligible'), '0')
  // 先「儲存」範例的設定，貼上自己的留言後再載入：範例關鍵字不會回來把人刷光
  await reopen()
  const dlg = (sel) => p.evaluate((s) => { const b = document.querySelector(s); b?.click(); return !!b }, sel)
  await dlg('.lt-savebar > button')
  await p.waitFor('dialog.lt-saves[open] [data-save-name]')
  await p.evaluate(() => { document.querySelector('dialog.lt-saves[open] .lt-saves__new').requestSubmit(); return true })
  await p.waitFor(() => !document.querySelector('dialog.lt-saves[open]')) // 存好會自己關
  await pasteAs(fbPaste)
  await waitText('eligible', /^3$/)
  await dlg('.lt-savebar > button')
  await p.waitFor('dialog.lt-saves[open] [data-save-act="load"]')
  await dlg('dialog.lt-saves[open] [data-save-act="load"]')
  await p.waitFor(() => !document.querySelector('dialog.lt-saves[open]') || !!document.querySelector('[data-save-ask="yes"]'))
  await dlg('[data-save-ask="yes"]')
  await p.waitFor(() => !document.querySelector('dialog.lt-saves[open]'))
  await p.waitFor((s) => document.querySelector(s)?.value === '', { args: [SEL('keywords')] })
  assert.equal(await value('keywords'), '')
  await waitText('eligible', /^3$/)
  // 全選再打一樣的字：算使用者自己設的
  await reopen()
  await p.evaluate((s) => { const el = document.querySelector(s); el.focus(); el.select(); return true }, SEL('keywords'))
  await p.type('聖誕快樂')
  await pasteAs(fbPaste)
  await waitText('eligible', /^0$/)
  assert.equal(await value('keywords'), '聖誕快樂')
  log('範例關鍵字：該拿掉才拿掉')

  // ── 7. 自動保存：規則掛載後就存（沒有勾選框），不存貼上的原文；重新整理後規則還在；首頁「清除進度」刪掉並回到一開始 ──
  await p.goto('/lottery-tool/wheel/')
  await p.evaluate((k) => { localStorage.removeItem(k); return true }, KEY)
  await open()
  await p.evaluate((s) => { const el = document.querySelector(s); el.value = '聖誕快樂, 想要'; el.dispatchEvent(new Event('input', { bubbles: true })) }, SEL('keywords'))
  await p.waitFor((k) => (localStorage.getItem(k) ?? '').includes('想要'), { args: [KEY] })
  const saved = await p.evaluate((k) => localStorage.getItem(k), KEY)
  assert.match(saved, /"keywords":"聖誕快樂, 想要"/)
  assert.doesNotMatch(saved, /user_a|user_b|載入更多留言|"text"/, '貼上的原文與帳號不存')
  assert.ok(await p.evaluate(() => Object.keys(localStorage).every((k) => k.startsWith('cs-lottery-tool-') || k === 'casper-theme')), '只寫這支工具自己的 key')
  await open()
  await p.waitFor((s) => document.querySelector(s)?.value === '聖誕快樂, 想要', { args: [SEL('keywords')] })
  assert.ok(await visible('keyword-mode'), '兩個關鍵字時出現「有一個就算／全部都要有」')
  assert.match(await value('paste'), /^user_a\n/, '框裡還是範例')
  const clearBtn = await p.evaluate(() => {
    const b = [...document.querySelectorAll('button')].find((x) => x.textContent?.trim() === '清除進度' && x.getClientRects().length > 0)
    b?.click()
    return !!b
  })
  assert.ok(clearBtn, '首頁要有「清除進度」（首頁負責人，components/SaveBar.vue）')
  await p.waitFor(() => [...document.querySelectorAll('dialog[open] button')].some((x) => x.textContent?.trim() === '清除'))
  await p.evaluate(() => [...document.querySelectorAll('dialog[open] button')].find((x) => x.textContent?.trim() === '清除')?.click())
  await p.waitFor((k) => localStorage.getItem(k) === null, { args: [KEY] })
  await p.waitFor((s) => document.querySelector(s)?.value === '聖誕快樂', { args: [SEL('keywords')] })
  log('自動保存規則、清除進度')

  // ── 8. 儲存被擋（無痕、停用網站資料）時照常能用 ──
  const blocked = await browser.newPage({ width: 1280, height: 900 })
  await blocked.send('Page.addScriptToEvaluateOnNewDocument', {
    source: 'for (const m of ["getItem", "setItem", "removeItem"]) Storage.prototype[m] = function () { throw new DOMException("blocked", "SecurityError") }',
  })
  await blocked.goto(HOME)
  await blocked.waitFor(SEL('panel'))
  assert.equal(await blocked.evaluate((s) => document.querySelector(s)?.textContent?.trim(), SEL('eligible')), '235')
  assert.deepEqual(blocked.problems(), [])
  await blocked.close()
  log('儲存被擋')

  // ── 9. 375px 觸控：沒有橫向捲動，點得到平台 ──
  const phone = await browser.newPage({ width: 375, height: 800, mobile: true, scale: 2 })
  await phone.goto(HOME)
  await phone.waitFor(SEL('panel'))
  assert.ok(await phone.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), '375px 沒有橫向捲動')
  await phone.tap(`${SEL('platform')} label:nth-of-type(3)`)
  await phone.waitFor((s) => document.querySelector(s)?.value === 'fb', { args: [`${SEL('platform')} input:checked`] })
  assert.deepEqual(phone.problems(), [])
  await phone.close()
  log('375px')

  // 舊網址 /lottery-tool/#comments（以前分享出去的連結）會換到這一頁
  const old = await browser.newPage({ width: 1280, height: 900 })
  await old.goto('/lottery-tool/#comments', { wait: false })
  for (let i = 0; i < 40; i++) {
    // 換頁的瞬間 evaluate 會被中斷，再試就好
    const at = await old.evaluate(() => `${location.pathname}${location.hash}${document.querySelector('[data-lt-comments="panel"]') ? ' ok' : ''}`).catch(() => '')
    if (at === `${HOME} ok`) break
    assert.ok(i < 39, `舊網址沒有轉到留言抽獎頁（停在 ${at}）`)
    await new Promise((r) => setTimeout(r, 200))
  }
  await old.close()
  log('舊網址轉過來')

  // ── 10. 開始抽獎之後才有公告：這次真的得獎者、預設遮帳號、可以切換、複製（開始鈕、主持台是首頁與主持負責人的） ──
  await p.goto('/lottery-tool/wheel/')
  await p.evaluate((k) => { localStorage.removeItem(k); return true }, KEY)
  await open()
  const started = await p.evaluate(() => {
    const b = [...document.querySelectorAll('button')].find((x) => x.textContent?.trim() === '開始抽獎')
    b?.click()
    return !!b
  })
  assert.ok(started, '首頁要有「開始抽獎」')
  await p.waitFor(() => document.activeElement?.id === 'lt-host-h')
  await p.key(' ')
  await p.waitFor('.lt-host__reveal.is-landed')
  await p.evaluate(() => [...document.querySelectorAll('button')].find((x) => x.textContent?.trim() === '結束並看結果')?.click())
  await p.waitFor((s) => /抽出。/.test(document.querySelector(s)?.textContent ?? ''), { args: [SEL('announcement-box')] })
  assert.match(await text('announcement-box'), /\d{4}\/\d{2}\/\d{2} \d{2}:\d{2} 抽出。/)
  assert.match(await text('announcement-box'), /@us\*\*\*\*/, '公告預設遮帳號')
  await p.click(SEL('mask'))
  await p.waitFor((s) => document.querySelector(s).getAttribute('aria-checked') === 'false', { args: [SEL('mask')] })
  assert.match(await text('announcement-box'), /@user_[a-z]+/)
  await p.click(SEL('mask'))
  await p.evaluate(() => {
    window.__copied = []
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: async (t) => { window.__copied.push(t) } } })
  })
  await p.click(SEL('copy'))
  await p.waitFor(() => window.__copied.length > 0)
  const copied = await p.evaluate(() => window.__copied[0])
  assert.match(copied, /得獎名單\n/)
  assert.match(copied, /@us\*\*\*\*/)
  assert.doesNotMatch(copied, /user_c|被刷掉|重複/, '被刷掉的名單不會進公告')
  assert.deepEqual(p.problems(), [])
  log('開始抽獎、公告、遮帳號、複製公告')
}
