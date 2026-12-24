// 首頁（名單抽獎、號碼 1 到 N）的操作測試：範例名單與提醒、獎項的新增、刪除、鍵盤排序、開始前的檢查、號碼的錯誤、
// 這台裝置自動保存（重新整理還原、清除進度、只寫 cs-lottery-tool- 開頭的 key）、得獎名單的 CSV、
// 手機的分頁、開獎列不固定在視窗底部、編輯獎項面板、減少動態效果、en 首頁的假名字。
// 主持台與投影的流程在 host.e2e.mjs，貼上留言在 comments.e2e.mjs。
// 先 npm run build 或 build:preview（en 首頁要 preview 才有）；本機 node scripts/e2e.mjs lottery（headless Chrome，一次一個、低優先權）。
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

const HOME = '/lottery-tool/'
const KEY = 'cs-lottery-tool-draw'
const text = (p, sel) => p.evaluate((s) => document.querySelector(s)?.textContent?.trim() ?? null, sel)
const count = (p, sel) => p.evaluate((s) => document.querySelectorAll(s).length, sel)
const visible = (p, sel) => p.evaluate((s) => {
  const el = document.querySelector(s)
  if (!el) return false
  const r = el.getBoundingClientRect()
  return r.width > 0 && r.height > 0 && getComputedStyle(el).visibility !== 'hidden'
}, sel)
/** 進度會自動保存：要從範例開始的段落，先到別頁把這台裝置的進度清掉再開 */
const fresh = async (p, path) => {
  await p.goto('/lottery-tool/wheel/')
  await p.evaluate(() => { for (const k of Object.keys(localStorage)) if (k.startsWith('cs-lottery-tool-')) localStorage.removeItem(k); return true })
  await p.goto(path)
}
const confirmDialog = async (p) => {
  await p.waitFor('dialog.lt-confirm[open]')
  await p.click('dialog.lt-confirm[open] .lt-confirm__actions .b3d')
  await p.waitFor(() => !document.querySelector('dialog.lt-confirm[open]'))
}

export default async ({ browser, assert, log }) => {
  const p = await browser.newPage({ width: 1280, height: 900 })

  // ── 範例名單、欄位說明、同名提醒、範例得獎名單 ──
  await p.goto(HOME)
  assert.match(await text(p, '.lt-list .lt-pill'), /128/, '範例名單 128 人')
  assert.ok(await text(p, '.lt-list__colnote'), '偵測到 2 欄')
  assert.match(await text(p, '.lt-list__dup'), /用戶 C/, '同名提醒（用戶 C、用戶 F）')
  assert.ok(!(await p.evaluate(() => document.body.innerText.includes('王小明'))), '畫面上沒有真實感的名字')
  assert.equal(await count(p, '.lt-res__tile'), 0, '還沒抽，沒有得獎名單')
  assert.deepEqual(p.problems(), [], '載入沒有 console 錯誤與 hydration 問題')
  log('範例名單')

  // ── 獎項：新增、鍵盤排序、刪除（先問） ──
  assert.equal(await count(p, '.lt-prize'), 5)
  await p.click('.lt-prizes__add')
  await p.waitFor(() => document.querySelectorAll('.lt-prize').length === 6)
  assert.ok(await p.evaluate(() => document.activeElement?.classList.contains('lt-prize__name')), '新增後焦點在新獎項的名稱')
  const firstName = () => p.evaluate(() => document.querySelector('.lt-prize__name')?.value)
  const before = await firstName()
  await p.evaluate(() => document.querySelector('.lt-prize__drag')?.focus())
  await p.key('ArrowDown')
  await p.waitFor((b) => document.querySelector('.lt-prize__name')?.value !== b, { args: [before] })
  assert.ok(await p.evaluate(() => document.activeElement?.classList.contains('lt-prize__drag')), '移動後焦點留在把手')
  await p.click('.lt-prize:last-child .lt-prize__del')
  await confirmDialog(p)
  await p.waitFor(() => document.querySelectorAll('.lt-prize').length === 5)
  log('獎項新增、排序、刪除')

  // ── 開始前的檢查：清空名單（範例名單不先問）後按開始，說原因、焦點回名單 ──
  await p.click('.lt-list__end')
  await p.waitFor(() => document.querySelector('.lt-list__text')?.value === '')
  await p.click('.lt-home__start')
  await p.waitFor('.lt-home__why')
  assert.ok(await p.evaluate(() => document.activeElement?.classList.contains('lt-list__text')), '焦點回到名單框')
  await p.click('.lt-list__end')
  await p.waitFor(() => (document.querySelector('.lt-list__text')?.value ?? '').length > 0)
  await p.waitFor(() => !document.querySelector('.lt-home__why'))
  log('開始前的檢查')

  // ── 號碼模式：範圍錯誤與修正 ──
  await p.goto(`${HOME}?e2e=1#numbers`) // 只換 #hash 不會重新載入，加查詢字串才會整頁重開
  await p.waitFor('.lt-nums')
  await p.evaluate(() => {
    const set = (el, v) => { el.value = v; el.dispatchEvent(new Event('input', { bubbles: true })) }
    const [from, to] = document.querySelectorAll('.lt-nums__input')
    set(from, '10')
    set(to, '1')
    return true
  })
  await p.waitFor('.lt-nums__error')
  await p.evaluate(() => {
    const to = document.querySelectorAll('.lt-nums__input')[1]
    to.value = '30'
    to.dispatchEvent(new Event('input', { bubbles: true }))
    return true
  })
  await p.waitFor(() => !document.querySelector('.lt-nums__error'))
  assert.match(await text(p, '.lt-nums__count'), /21/)
  log('號碼 1 到 N')

  // ── 自動保存：不用勾選就存、重新整理還原、「清除進度」先問再刪；只寫 cs-lottery-tool- 開頭的 key ──
  await p.goto(HOME)
  await p.evaluate(() => {
    const el = document.querySelector('.lt-opts__title input')
    el.value = '測試活動'
    el.dispatchEvent(new Event('input', { bubbles: true }))
    return true
  })
  await p.waitFor((k) => (localStorage.getItem(k) ?? '').includes('測試活動'), { args: [KEY] })
  await p.goto(HOME)
  await p.waitFor(() => document.querySelector('.lt-opts__title input')?.value === '測試活動')
  assert.ok(await p.evaluate(() => Object.keys(localStorage).every((k) => k.startsWith('cs-lottery-tool-') || k === 'casper-theme')), '只寫這支工具自己的 key')
  await p.evaluate(() => document.querySelector('.lt-opts__save .lt-savebar__clear').click())
  await p.waitFor(() => [...document.querySelectorAll('dialog[open] button')].some((x) => x.textContent.trim() === '清除'))
  await p.evaluate(() => [...document.querySelectorAll('dialog[open] button')].find((x) => x.textContent.trim() === '清除').click())
  await p.waitFor(() => document.querySelector('.lt-opts__title input')?.value !== '測試活動')
  await p.waitFor((k) => !(localStorage.getItem(k) ?? '').includes('測試活動'), { args: [KEY] })
  assert.deepEqual(p.problems(), [])
  log('自動保存、還原、清除進度')

  // ── 開始抽獎：打開主持台（主持台本身在 host.e2e.mjs 測） ──
  await p.click('.lt-home__start')
  await p.waitFor('.lt-home[data-host]')
  await p.waitFor(() => document.activeElement?.id === 'lt-host-h')
  log('開始抽獎打開主持台')

  // ── 抽一位、結束、匯出 CSV：檔名 lottery-tool-draw-<時間>.csv，有 BOM，裡面是真的抽到的那一位 ──
  await p.key(' ')
  await p.waitFor('.lt-host__reveal.is-landed .lt-host__name', { timeout: 6000 })
  const winner = await text(p, '.lt-host__name')
  await p.evaluate(() => [...document.querySelectorAll('.lt-host__progress-actions button')].find((x) => x.textContent.includes('結束並看結果')).click())
  await p.waitFor('.lt-res__tile')
  await p.click('.lt-res__btns button:nth-of-type(2)')
  const [csvName] = await browser.downloaded({ count: 1 })
  assert.match(csvName, /^lottery-tool-draw-\d{8}-\d{4}\.csv$/)
  const csv = readFileSync(join(browser.downloadDir, csvName), 'utf8')
  assert.equal(csv.charCodeAt(0), 0xfeff, 'CSV 開頭有 BOM')
  assert.ok(csv.includes(winner), '得獎者在 CSV 裡')
  assert.deepEqual(p.problems(), [])
  log('得獎名單 CSV')
  await p.close()

  // ── 手機 375px：分頁、開獎列不固定在視窗底部、編輯獎項面板 ──
  const m = await browser.newPage({ width: 375, height: 760, mobile: true, scale: 2 })
  await fresh(m, HOME)
  assert.equal(await count(m, '.lt-home__tab'), 3)
  assert.ok(await visible(m, '.lt-list__text'), '預設是名單分頁')
  assert.ok(!(await visible(m, '.lt-prizes')), '獎項藏起來')
  assert.ok(await visible(m, '.lt-bar'), '手機有開獎列')
  assert.notEqual(await m.evaluate(() => getComputedStyle(document.querySelector('.lt-bar')).position), 'fixed', '開獎列不固定在視窗底部')
  assert.ok(!(await visible(m, '.lt-home__actions')), '手機不顯示桌機的動作列')
  await m.tap('.lt-home__tab:nth-child(2)')
  await m.waitFor(() => document.querySelector('.lt-home__tab:nth-child(2)')?.getAttribute('aria-selected') === 'true')
  assert.ok(await visible(m, '.lt-prize__namebtn'), '手機的獎項名稱是按鈕')
  assert.ok(!(await visible(m, '.lt-list__text')))
  await m.tap('.lt-prize__namebtn')
  await m.waitFor('dialog.lt-sheet[open]')
  await m.key('Escape')
  await m.waitFor(() => !document.querySelector('dialog.lt-sheet[open]'))
  assert.ok(await m.evaluate(() => document.activeElement?.classList.contains('lt-prize__namebtn')), '關掉面板後焦點回到那一列')
  await m.tap('.lt-home__tab:nth-child(3)')
  await m.waitFor(() => !!document.querySelector('.lt-res__plan'))
  assert.ok(!(await m.evaluate(() => !!document.querySelector('.lt-res .lt-badge--yellow'))), '手機不放範例得獎名單')
  const overflow = await m.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
  assert.ok(overflow <= 0, `375px 不會左右捲動（多了 ${overflow}px）`)
  assert.deepEqual(m.problems(), [])
  await m.close()
  log('手機的分頁、開獎列、編輯面板')

  // ── 減少動態效果：示範不播，說明直接顯示結果 ──
  const r = await browser.newPage({ width: 1280, height: 900, reducedMotion: true })
  await fresh(r, HOME)
  await r.waitFor('.lt-demo__stage.is-still')
  assert.equal(await count(r, '.lt-demo__btn'), 0, '沒有暫停鈕')
  await r.close()
  log('減少動態效果')

  // ── 獎項超過 100 項：加得上去，重新整理還在，也抽得動 ──
  const g = await browser.newPage({ width: 1280, height: 900, reducedMotion: true, isolated: true })
  await g.goto(HOME)
  await g.waitFor('.lt-prizes__add')
  const rows = () => count(g, '.lt-prizes__list > li')
  const had = await rows()
  await g.evaluate(async (n) => { for (let i = 0; i < n; i++) { document.querySelector('.lt-prizes__add').click(); await new Promise((r) => setTimeout(r, 0)) } return true }, 104 - had)
  await g.waitFor((n) => document.querySelectorAll('.lt-prizes__list > li').length === n, { args: [104] })
  await new Promise((r) => setTimeout(r, 900))
  await g.goto(HOME)
  await g.waitFor((n) => document.querySelectorAll('.lt-prizes__list > li').length === n, { args: [104] })
  assert.deepEqual(g.problems(), [])
  await g.close()
  log('獎項 104 項，重新整理還在')

  // ── en 首頁（build:preview 才有）：假名字是 User A… ──
  const e = await browser.newPage({ width: 1280, height: 900 })
  await e.goto('/lottery-tool/en/', { wait: false }).catch(() => {})
  if (await e.evaluate(() => !!document.querySelector('.lt-list__text'))) {
    await e.waitFor(() => { const a = document.getElementById('app'); return !a || !!a.__vue_app__ })
    assert.match(await e.evaluate(() => document.querySelector('.lt-list__text')?.value ?? ''), /User A/)
    assert.match(await text(e, '.lt-list .lt-pill'), /128 names/)
    assert.deepEqual(e.problems(), [])
    log('en 首頁')
  } else {
    log('en 首頁沒有產生（skeleton），略過')
  }
  await e.close()
}
