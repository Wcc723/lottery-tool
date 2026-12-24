// 留言抽獎的手機流程（2026-12-24 體驗巡檢）：打字換成自己的留言，範例的總數、排除帳號、活動名稱、關鍵字一起拿掉，不跳假的「貼不全」；
// 投影直式有大按鈕可以抽；抽完停在「結果」，標題沒被分頁列蓋住、有「複製公告」。桌機的投影照舊是角落的小鍵
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const SEL = (k) => `[data-lt-comments="${k}"]`
const MINE = '最相關\n用戶 A\n+1\n4天\n讚\n回覆\n用戶 B\n想要\n3天\n讚\n回覆\n用戶 C\n聖誕快樂\n3天\n讚\n回覆\n'
const mark = (p, scope, text) => p.evaluate((s, t) => {
  document.querySelectorAll('[data-e2e]').forEach((el) => el.removeAttribute('data-e2e'))
  const b = [...document.querySelectorAll(`${s} button`)].find((x) => x.textContent.includes(t) && x.getClientRects().length)
  b?.setAttribute('data-e2e', '1')
  return !!b
}, scope, text)

export default async ({ browser, assert, log }) => {
  const p = await browser.newPage({ width: 390, height: 844, mobile: true, scale: 2, reducedMotion: true, isolated: true })
  const press = async (scope, text) => { assert.ok(await mark(p, scope, text), `找不到「${text}」`); await p.tap('[data-e2e]'); await sleep(60) }
  await p.goto('/lottery-tool/comments/')
  await p.evaluate((s) => { const el = document.querySelector(`${s} input[value="fb"]`); el.click(); return true }, SEL('platform'))
  await p.waitFor(() => /18/.test(document.querySelector('[data-lt-comments="eligible"]').textContent))
  // 分段貼進去（不是一次貼上）：第一段就算換成自己的留言
  for (const part of [MINE.slice(0, 30), MINE]) {
    await p.evaluate((s, v) => { const el = document.querySelector(s); el.value = v; el.dispatchEvent(new Event('input', { bubbles: true })); return true }, SEL('paste'), part)
    await sleep(300)
  }
  await p.waitFor(() => document.querySelector('[data-lt-comments="eligible"]').textContent.trim() === '3')
  const panel = await p.evaluate(() => document.querySelector('[data-lt-comments="panel"]').innerText)
  assert.doesNotMatch(panel, /貼不全|沒貼完|只貼到/, '沒有假的提醒')
  const box = (k) => p.evaluate((s) => document.querySelector(s)?.value ?? null, SEL(k))
  assert.deepEqual([await box('total'), await box('keywords'), await box('exclude')], ['', '', ''], '範例的總數、關鍵字、排除帳號都拿掉')
  log('打字換成自己的留言：範例的東西一起拿掉')

  // 投影直式：整列的大按鈕，沒有鍵帽
  await p.tap('.lt-bar__btn')
  await p.waitFor('.lt-host')
  await press('.lt-host', '投影模式')
  await p.waitFor('dialog.lt-stage[open] .lt-pj.is-portrait')
  const main = await p.evaluate(() => { const b = document.querySelector('.lt-pj__go'); const r = b.getBoundingClientRect(); return { w: r.width / innerWidth, h: r.height, bottom: r.bottom <= innerHeight, kbd: document.querySelectorAll('.lt-pj__kbd').length, size: parseFloat(getComputedStyle(b).fontSize) } })
  assert.ok(main.w > 0.7 && main.h >= 52 && main.bottom && main.kbd === 0 && main.size >= 18, JSON.stringify(main))
  await p.tap('.lt-pj__go')
  await p.waitFor('.lt-pj.is-reveal .lt-pj__name')
  await p.tap('.lt-pj__close')
  await p.waitFor(() => !document.querySelector('dialog.lt-stage[open]'))
  log('投影直式：大按鈕抽得到')

  await press('.lt-host', '結束並看結果')
  await p.waitFor(() => !document.querySelector('.lt-host'))
  await sleep(200)
  const res = await p.evaluate(() => { const h = document.querySelector('.lt-res__title').getBoundingClientRect(); const tabs = document.querySelector('.lt-home__tabs').getBoundingClientRect(); return { top: h.top, tabs: tabs.bottom, copy: !!document.querySelector('[data-lt-comments="copy-results"]')?.getClientRects().length } })
  assert.ok(res.top >= res.tabs - 1, `標題沒被分頁列蓋住 ${JSON.stringify(res)}`)
  assert.equal(res.copy, true, '結果這頁有複製公告')
  await p.evaluate(() => { window.__copied = null; navigator.clipboard.writeText = async (t) => { window.__copied = t }; return true })
  await p.tap('[data-lt-comments="copy-results"]')
  await p.waitFor(() => window.__copied)
  const text = await p.evaluate(() => window.__copied)
  assert.match(text, /^得獎名單\n/, '沒取活動名稱就只寫得獎名單，不是範例的聖誕抽獎')
  assert.deepEqual(p.problems(), [])
  await p.close()
  log('結果：標題看得到、複製公告')

  // 貼網址、只貼帳號名單都讀不到：提示要講清楚該貼什麼，不能只叫人去檢查平台；Facebook 的說明也要寫在電腦版做（2026-12-25 體驗巡檢）
  const q = await browser.newPage({ width: 390, height: 664, mobile: true, scale: 2, reducedMotion: true, isolated: true })
  await q.goto('/lottery-tool/comments/')
  for (const pf of ['ig', 'threads', 'fb']) {
    await q.evaluate((s) => { document.querySelector(s).click(); return true }, `${SEL('platform')} input[value="${pf}"]`)
    await q.waitFor((s, v) => document.querySelector(`${s} input[value="${v}"]`)?.checked, { args: [SEL('platform'), pf] })
    assert.match(await q.evaluate(() => document.querySelector('.lt-cm__hint').innerText), /在電腦版打開貼文/, `${pf} 的說明寫了在電腦版`)
  }
  await q.evaluate((s) => { document.querySelector(s).click(); return true }, `${SEL('platform')} input[value="ig"]`)
  const setText = (text) => q.evaluate((s, v) => { const el = document.querySelector(s); el.value = v; el.dispatchEvent(new Event('input', { bubbles: true })); return true }, SEL('paste'), text)
  for (const text of ['https://www.instagram.com/p/DAbCdEfGhIj/', '@user_a\n@user_b\n@user_c']) {
    // 先清空，等上一筆的提示消失，才不會把上一筆的提示當成這一筆的
    await setText('')
    await q.waitFor(() => !document.querySelector('[data-lt-comments="notices"]'))
    await setText(text)
    await q.waitFor(() => /貼文網址/.test(document.querySelector('[data-lt-comments="notices"]')?.innerText ?? ''))
    const note = await q.evaluate(() => { const r = document.querySelector('[data-lt-comments="notices"]').getBoundingClientRect(); return { text: document.querySelector('[data-lt-comments="notices"]').innerText, wide: r.right <= innerWidth && document.documentElement.scrollWidth <= innerWidth } })
    assert.match(note.text, /帳號名單/); assert.match(note.text, /目前是 Instagram/); assert.equal(note.wide, true, '提示沒有超出畫面')
  }
  assert.ok(await q.evaluate((s) => parseFloat(getComputedStyle(document.querySelector(s)).fontSize) >= 16, SEL('paste')), '手機的貼上框至少 16px，iPhone 點進去不會放大畫面')
  assert.deepEqual(q.problems(), [])
  await q.close()
  log('貼網址、帳號名單：提示講清楚要貼什麼')

  const d = await browser.newPage({ width: 1280, height: 900, reducedMotion: true, isolated: true })
  await d.goto('/lottery-tool/comments/')
  assert.ok(await mark(d, '.lt-card', '投影模式')); await d.click('[data-e2e]')
  await d.waitFor('.lt-pj')
  assert.deepEqual(await d.evaluate(() => [!!document.querySelector('.lt-pj__go'), document.querySelectorAll('.lt-pj__kbd').length]), [false, 2], '桌機投影照舊')
  await d.close()

  // 投影直式：名字折行、小手機，「恭喜」不會疊到上面的進度，也不會蓋到下面的名單；抽的時候只有大按鈕會抽，點得獎格子不會
  for (const [width, height] of [[390, 844], [375, 667], [320, 568]]) for (const name of ['王小明', 'Alexandra Elizabeth Worthington', '業務部北區第二組歐陽娜娜小姐']) {
    const q = await browser.newPage({ width, height, mobile: true, scale: 2, reducedMotion: true, isolated: true })
    await q.goto('/lottery-tool/')
    await q.evaluate((n) => { const t = document.querySelector('.lt-home textarea'); t.value = Array.from({ length: 12 }, (_, i) => `${n}${i}\t研發部`).join('\n'); t.dispatchEvent(new Event('input', { bubbles: true })); return true }, name)
    await sleep(250)
    await q.tap('.lt-bar__btn'); await q.waitFor('.lt-host')
    await q.key('p'); await q.waitFor('dialog.lt-stage[open] .lt-pj')
    await q.tap('.lt-pj__go'); await q.waitFor('.lt-pj.is-reveal .lt-pj__name'); await sleep(60)
    const r = await q.evaluate(() => { const b = (s) => document.querySelector(s).getBoundingClientRect(); return { head: b('.lt-pj__progress').bottom, congrats: b('.lt-pj__congrats').top, circle: b('.lt-pj__mascot-circle').bottom, list: b('.lt-pj__bottom').top, foot: b('.lt-pj__foot').bottom, h: innerHeight, sw: document.querySelector('.lt-pj').scrollWidth - innerWidth } })
    const at = `${width}×${height}「${name}」${JSON.stringify(r)}`
    assert.ok(r.congrats >= r.head, `恭喜疊到進度 ${at}`)
    assert.ok(r.circle <= r.list + 1, `蓋到名單 ${at}`)
    assert.ok(r.foot <= r.h && r.sw <= 0, `超出畫面 ${at}`)
    await q.tap('.lt-pj__slot'); await sleep(60)
    assert.equal(await q.evaluate(() => document.querySelectorAll('.lt-pj__slot.is-filled').length), 1, '點得獎格子不會抽')
    await q.close()
  }
  log('投影直式：名字折行、小手機都不重疊')

  // 使用者先填好的留言總數、自己取的活動名稱，換成自己的留言時留著；打完字馬上按開始，抽的是自己的留言，不是範例
  const c = await browser.newPage({ width: 1280, height: 900, reducedMotion: true, isolated: true })
  const type = (sel, v) => c.evaluate((s, x) => { const el = document.querySelector(s); el.value = x; el.dispatchEvent(new Event('input', { bubbles: true })); return true }, sel, v)
  const val = (sel) => c.evaluate((s) => document.querySelector(s).value, sel)
  const TITLE = '.lt-opts input[type="text"]'
  await c.goto('/lottery-tool/comments/')
  await c.evaluate((s) => { document.querySelector(`${s} input[value="fb"]`).click(); return true }, SEL('platform'))
  await c.waitFor(() => /18/.test(document.querySelector('[data-lt-comments="eligible"]').textContent))
  assert.equal(await val(TITLE), '聖誕抽獎')
  await type(SEL('total'), '512'); await type(TITLE, '聖誕抽獎'); await sleep(60) // 貼上一模一樣的名稱也算自己取的
  await c.evaluate((s, v) => {
    const el = document.querySelector(s); el.value = v; el.dispatchEvent(new Event('input', { bubbles: true }))
    document.querySelector('.lt-home__start').click(); return true
  }, SEL('paste'), MINE)
  await c.waitFor('.lt-host')
  await sleep(600)
  const ev = await c.evaluate(() => JSON.parse(localStorage.getItem('cs-lottery-tool-comments')).data.event)
  assert.deepEqual(ev.people.map((x) => x.name), ['用戶 A', '用戶 B', '用戶 C'], '抽的是自己的留言')
  assert.equal(ev.title, '聖誕抽獎', '自己取的名稱留著')
  assert.deepEqual([await val(SEL('total')), await val(TITLE)], ['512', '聖誕抽獎'], '自己填的留著')
  assert.deepEqual(c.problems(), [])
  await c.close()
  // 名單是空的時候貼上留言、馬上按開始：電腦、手機、投影都一次就開始
  for (const [mobile, sel] of [[false, '.lt-home__start'], [true, '.lt-bar__btn'], [false, 'projector']]) {
    const e = await browser.newPage({ width: mobile ? 390 : 1280, height: 844, mobile, reducedMotion: true, isolated: true })
    await e.goto('/lottery-tool/comments/')
    const put = (v, then) => e.evaluate((s, x, b) => {
      const el = document.querySelector(s); el.value = x; el.dispatchEvent(new Event('input', { bubbles: true }))
      if (b) (b === 'projector' ? [...document.querySelectorAll('.lt-home__actions button')].find((y) => y.textContent.includes('投影模式')) : document.querySelector(b)).click()
      return true
    }, SEL('paste'), v, then)
    await e.evaluate((s) => { document.querySelector(`${s} input[value="fb"]`).click(); return true }, SEL('platform'))
    await put('', null)
    await e.waitFor(() => !/[1-9]/.test(document.querySelector('[data-lt-comments="eligible"]')?.textContent ?? ''))
    await sleep(300)
    await put(MINE, sel)
    await e.waitFor(sel === 'projector' ? '.lt-pj' : '.lt-host')
    await e.close()
  }
  log('自己填的總數與活動名稱留著；打完馬上開始，抽的是自己的留言')
}
