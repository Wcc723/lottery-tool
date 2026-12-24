// 換座位的操作測試（/lottery-tool/en/seats/、/lottery-tool/seats/）：原型 test/seats.test.mjs 的 seats view 改寫成真的瀏覽器。
// 先 npm run build:preview（en 還沒審，skeleton 不產生 en 頁）；本機跑 node scripts/e2e.mjs seats（headless Chrome，一次一個、低優先權）。
// 範例班級是假資料：en Student A…Y、zh-tw 用戶 A…Y，5 列 × 6 個，第 1 列第 2、第 5 個固定（Student B、Student S）。
const EN = '/lottery-tool/en/seats/'
const ZH = '/lottery-tool/seats/'
const KEY = 'cs-lottery-tool-en-seats'
/** 進度會自動保存：要從範例班級開始的段落，先到別頁把這台裝置的進度清掉再開 */
const fresh = async (p, path) => {
  await p.goto('/lottery-tool/wheel/')
  await p.evaluate(() => { for (const k of Object.keys(localStorage)) if (k.startsWith('cs-lottery-tool-')) localStorage.removeItem(k); return true })
  await p.goto(path)
}

const labels = (p) => p.evaluate(() => [...document.querySelectorAll('.lt-seats-grid [data-seat]')].map((b) => b.getAttribute('aria-label')))
const text = (p, sel) => p.evaluate((s) => document.querySelector(s)?.textContent.replace(/\s+/g, ' ').trim() ?? null, sel)
const visible = (p, sel) => p.evaluate((s) => { const el = document.querySelector(s); return !!el && el.getClientRects().length > 0 && getComputedStyle(el).display !== 'none' }, sel)
/** 畫面上第 k 個座位（照顯示順序） */
const seatAt = (k) => `.lt-seats-grid [data-seat]:nth-child(${k + 1})`
/** 整頁共用的播報區（對話框關著時） */
const live = async (p) => { // 播報先清空、30 ms 後才放字：等到有字
  await p.waitFor(() => !!document.querySelector('body > [data-lt-live]')?.textContent)
  return p.evaluate(() => document.querySelector('body > [data-lt-live]').textContent)
}
// CopyButton 的字寫兩次（看得到的一份、給報讀器的 .cs-vh 一份），所以也比對 .cs-vh
const clickButton = (p, scope, label) => p.evaluate((s, l) => {
  const norm = (x) => (x?.textContent ?? '').replace(/\s+/g, ' ').trim()
  const b = [...document.querySelectorAll(`${s} button`)].find((x) => norm(x) === l || norm(x.querySelector('.cs-vh')) === l)
  if (!b) throw new Error(`找不到按鈕 ${l}`)
  b.click()
  return true
}, scope, label)
const setText = (p, sel, value) => p.evaluate((s, v) => {
  const el = document.querySelector(s)
  el.value = v
  el.dispatchEvent(new Event('input', { bubbles: true }))
  return true
}, sel, value)

export default async ({ browser, assert, log }) => {
  const p = await browser.newPage({ width: 1280, height: 900, reducedMotion: true })

  // 1. 範例班級、標示、固定清單、一個 Tab 停點
  await p.goto(EN)
  assert.deepEqual(p.problems(), [], '載入沒有 console 錯誤與 hydration 問題')
  let l = await labels(p)
  assert.equal(l.length, 30)
  assert.equal(l[1], 'Row 1, seat 2: Student B, pinned')
  assert.equal(l[0], 'Row 1, seat 1: Student I')
  assert.equal(l[18], 'Row 4, seat 1: empty')
  assert.equal(await text(p, '.lt-seats-pill'), '25 students')
  assert.equal(await visible(p, '.lt-seats__example'), true)
  assert.equal(await p.evaluate(() => document.querySelectorAll('.lt-seats-seat.is-pinned').length), 2)
  assert.equal(await p.evaluate(() => document.querySelectorAll('.lt-seats-seat.is-empty').length), 5)
  assert.deepEqual(await p.evaluate(() => [...document.querySelectorAll('[data-unpin]')].map((b) => b.getAttribute('aria-label'))), ['Unpin Student B', 'Unpin Student S'])
  assert.equal(await p.evaluate(() => document.querySelectorAll('.lt-seats-grid [tabindex="0"]').length), 1)
  assert.deepEqual(await p.evaluate(() => [...document.querySelectorAll('.lt-seats__toolbar .lt-label')].map((x) => x.textContent.trim())), ['Class list', 'Rows', 'Seats per row', 'Front of room'])
  assert.equal(await p.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith('cs-lottery-tool-')).length), 0, '還是範例時什麼都不寫')
  log('範例班級')

  // 2. 點兩個座位互換；選取列固定；清單取消固定；Esc 取消選取
  await p.click(seatAt(0))
  assert.equal(await p.evaluate(() => document.querySelector('.lt-seats-grid [data-seat="0"]').getAttribute('aria-pressed')), 'true')
  assert.match(await text(p, '.lt-seats__selbar'), /Row 1, seat 1: Student I\.\s?Select another seat to swap\./)
  await p.click(seatAt(7))
  l = await labels(p)
  assert.equal(l[0], 'Row 1, seat 1: Student G')
  assert.equal(l[7], 'Row 2, seat 2: Student I')
  assert.equal(await visible(p, '.lt-seats__selbar'), false)
  assert.equal(await live(p), 'Swapped Student I and Student G.')
  await p.click(seatAt(7))
  await clickButton(p, '.lt-seats__selbar', 'Pin Student I here')
  assert.equal((await labels(p))[7], 'Row 2, seat 2: Student I, pinned')
  assert.equal(await p.evaluate(() => document.activeElement?.getAttribute('data-seat')), '7', '焦點回到座位')
  await p.click('[data-unpin]')
  assert.equal((await labels(p))[1], 'Row 1, seat 2: Student B')
  assert.equal(await p.evaluate(() => document.activeElement?.getAttribute('aria-label')), 'Unpin Student S')
  await p.click(seatAt(2))
  await p.key('Escape')
  assert.equal(await visible(p, '.lt-seats__selbar'), false)
  log('互換、固定、取消')

  // 3. 講台在下面：表轉過來，方向鍵照畫面走
  await p.click('.lt-seats__frontseg .lt-seg__item:nth-of-type(2) .lt-chip')
  l = await labels(p)
  assert.equal(l[0], 'Row 5, seat 6: empty')
  assert.equal(l[29], 'Row 1, seat 1: Student G')
  assert.equal(await p.evaluate(() => document.querySelector('.lt-seats-plan').lastElementChild.classList.contains('lt-seats-front')), true)
  await p.evaluate(() => { document.querySelector('.lt-seats-grid [data-seat]').focus(); return true })
  await p.key('ArrowRight')
  assert.equal(await p.evaluate(() => document.activeElement.getAttribute('aria-label')), 'Row 5, seat 5: Student H')
  await p.key('ArrowDown')
  assert.equal(await p.evaluate(() => document.activeElement.getAttribute('aria-label')), 'Row 4, seat 5: Student Q')
  await p.key('End')
  assert.equal(await p.evaluate(() => document.activeElement.getAttribute('aria-label')), 'Row 4, seat 1: empty')
  await p.click('.lt-seats__frontseg .lt-seg__item:nth-of-type(1) .lt-chip')
  log('講台位置與方向鍵')

  // 4. 隨機換座位：固定的人不動；減少動態效果時不播動畫
  await fresh(p, EN)
  const before = (await labels(p)).join('|')
  await p.click('.lt-seats__shuffle')
  l = await labels(p)
  assert.notEqual(l.join('|'), before)
  assert.equal(l[1], 'Row 1, seat 2: Student B, pinned')
  assert.equal(l[4], 'Row 1, seat 5: Student S, pinned')
  assert.equal(await p.evaluate(() => document.querySelector('.lt-seats-grid').classList.contains('is-shuffling')), false)
  assert.equal(await live(p), 'Seats shuffled. Student B and Student S kept their pinned seats.')
  log('隨機換座位')

  // 5. 少一列、少一個：沒有座位的人；點名字再點座位；打字改列數
  await fresh(p, EN)
  await p.click('.lt-seats-dim:nth-of-type(3) .lt-seats-dim__btn:first-child')
  await p.click('.lt-seats-dim:nth-of-type(2) .lt-seats-dim__btn:first-child')
  assert.equal((await labels(p)).length, 20)
  assert.match(await text(p, '.lt-seats__unseated'), /^5 students don’t have a seat\./)
  const chip = await p.evaluate(() => document.querySelector('.lt-seats-chip').textContent.trim())
  await p.click('.lt-seats-chip')
  assert.match(await text(p, '.lt-seats__selbar'), new RegExp(`^${chip} doesn’t have a seat\\.`))
  await p.click(seatAt(0))
  assert.equal((await labels(p))[0], `Row 1, seat 1: ${chip}`)
  assert.equal(await p.evaluate(() => [...document.querySelectorAll('.lt-seats-chip')].some((c) => c.textContent.trim() === 'Student I')), true, 'Student I 變成沒有座位')
  await p.evaluate(() => { document.querySelector('.lt-seats-dim:nth-of-type(2) input').focus(); return true })
  await setText(p, '.lt-seats-dim:nth-of-type(2) input', '12')
  await p.waitFor(() => document.querySelectorAll('.lt-seats-grid [data-seat]').length === 60)
  assert.equal(await visible(p, '.lt-seats__unseated'), false)
  assert.equal(await p.evaluate(() => document.querySelector('.lt-seats-dim:nth-of-type(2) .lt-seats-dim__btn:last-child').getAttribute('aria-disabled')), 'true', '最多 12 列')
  log('座位不夠、點名字再點座位、打字改列數')

  // 6. 拖放：拖到座位上就坐過去並固定（合成的 DragEvent）
  await fresh(p, EN)
  await p.evaluate(() => {
    const dt = new DataTransfer()
    const fire = (type, el) => el.dispatchEvent(new DragEvent(type, { bubbles: true, cancelable: true, dataTransfer: dt }))
    const seat = (i) => document.querySelector(`.lt-seats-grid [data-seat="${i}"]`)
    fire('dragstart', seat(2))
    fire('dragover', seat(21))
    fire('drop', seat(21))
    fire('dragend', seat(2))
    return true
  })
  l = await labels(p)
  assert.equal(l[21], 'Row 4, seat 4: Student T, pinned')
  assert.equal(l[2], 'Row 1, seat 3: Student V')
  assert.equal(await live(p), 'Pinned Student T to row 4, seat 4. Student V moved to row 1, seat 3.')
  assert.equal(await p.evaluate(() => document.querySelectorAll('.is-drop, .is-dragging').length), 0)
  log('拖放')

  // 7. 指定誰坐這裡（鍵盤與觸控的做法）
  await p.click(seatAt(18))
  await clickButton(p, '.lt-seats__selbar', 'Assign a student')
  await p.waitFor('dialog[open] select')
  assert.equal(await text(p, 'dialog[open] h2'), 'Assign row 4, seat 1')
  const u = await p.evaluate(() => [...document.querySelectorAll('dialog[open] option')].find((o) => o.textContent.startsWith('Student U')).textContent)
  assert.equal(u, 'Student U (row 2, seat 6)')
  await p.evaluate(() => {
    const s = document.querySelector('dialog[open] select')
    s.value = [...s.options].find((o) => o.textContent.startsWith('Student U')).value
    s.dispatchEvent(new Event('change', { bubbles: true }))
    return true
  })
  await clickButton(p, 'dialog[open]', 'Assign seat')
  await p.waitFor(() => !document.querySelector('dialog[open]'))
  l = await labels(p)
  assert.equal(l[18], 'Row 4, seat 1: Student U, pinned')
  assert.equal(l[11], 'Row 2, seat 6: empty')
  log('指定誰坐這裡')

  // 8. 名單對話框：名字只當文字、同名提醒、清空後是空狀態；沒有名單時按換座位會提醒
  await fresh(p, EN)
  await p.click('[data-seats-edit]')
  await p.waitFor('dialog[open] textarea')
  assert.equal(await p.evaluate(() => document.activeElement?.tagName), 'TEXTAREA', '焦點在輸入框')
  assert.equal(await p.evaluate(() => document.querySelector('dialog[open] textarea').value.split('\n').length), 25)
  await setText(p, 'dialog[open] textarea', 'Name, Grade\nStudent I, 6\n<img src=x onerror=alert(1)>, 7\nNew Kid, 8\nStudent I, 6')
  assert.match(await text(p, 'dialog[open] .lt-seats-roster__meta'), /4 students/)
  assert.match(await text(p, 'dialog[open]'), /“Student I” is listed 2 times/)
  await clickButton(p, 'dialog[open]', 'Apply class list')
  await p.waitFor(() => !document.querySelector('dialog[open]'))
  assert.equal(await text(p, '.lt-seats-pill'), '4 students')
  assert.equal(await visible(p, '.lt-seats__example'), false)
  l = await labels(p)
  assert.equal(l[0], 'Row 1, seat 1: Student I', 'Student I 留在原位')
  assert.match(l.join('|'), /<img src=x onerror=alert\(1\)>/)
  assert.match(l.join('|'), /Student I \(2\)/)
  assert.equal(await p.evaluate(() => document.querySelector('.lt-seats-grid img')), null, '名字不會被當成 HTML')
  await p.click('[data-seats-edit]')
  await p.waitFor('dialog[open] textarea')
  await clickButton(p, 'dialog[open] .lt-seats-roster__meta', 'Clear')
  await clickButton(p, 'dialog[open]', 'Apply class list')
  await p.waitFor(() => !document.querySelector('dialog[open]'))
  assert.equal(await text(p, '.lt-seats-pill'), 'No students added')
  assert.equal(await text(p, '[data-seats-edit]'), 'Add students')
  assert.equal(await visible(p, '.lt-seats__empty'), true)
  await p.click('.lt-seats__shuffle')
  assert.equal(await text(p, '.lt-seats__flash'), 'Add a class list first.')
  log('名單對話框、空狀態')

  // 9. 自動保存：不用勾選就存、重新整理還原、「清除進度」刪掉並回到範例；只碰自己的 key；壞掉的存檔退回範例
  await fresh(p, EN)
  await p.evaluate(() => { localStorage.setItem('other-site-key', 'keep'); return true })
  await p.click(seatAt(0))
  await p.click(seatAt(7))
  await p.click('.lt-seats__frontseg .lt-seg__item:nth-of-type(2) .lt-chip')
  await p.waitFor((k) => JSON.parse(localStorage.getItem(k) ?? 'null')?.data?.state?.front === 'bottom', { args: [KEY] })
  assert.deepEqual(await p.evaluate(() => Object.keys(localStorage).sort()), [KEY, 'other-site-key'].sort(), '只寫自己的 key')
  await p.goto(EN)
  assert.deepEqual(p.problems(), [], '還原後沒有 hydration 問題')
  await p.waitFor(() => document.querySelector('.lt-seats__frontseg input[value="bottom"]')?.checked === true)
  assert.ok((await labels(p)).includes('Row 1, seat 1: Student G'))
  await p.click('.lt-seats__storage .lt-savebar__clear')
  await p.waitFor('dialog[open] .lt-dialog__actions')
  await p.evaluate(() => { document.querySelector('dialog[open] .lt-dialog__actions .b3d').click(); return true })
  await p.waitFor((k) => localStorage.getItem(k) === null, { args: [KEY] })
  assert.equal((await labels(p))[0], 'Row 1, seat 1: Student I', '清除後回到範例班級')
  assert.equal(await p.evaluate(() => localStorage.getItem('other-site-key')), 'keep', '別的 key 不讀、不刪')
  await p.goto('/lottery-tool/wheel/')
  await p.evaluate((k) => { localStorage.setItem(k, '{"v":1,"data":{"state":{"rows":3}}}'); return true }, KEY)
  await p.goto(EN)
  assert.equal(await visible(p, '.lt-seats__example'), true, '壞掉的存檔退回範例')
  await p.waitFor((k) => localStorage.getItem(k) === null, { args: [KEY] })
  await p.evaluate(() => { localStorage.removeItem('other-site-key'); return true })
  log('自動保存、還原、清除進度、壞掉的存檔')

  // 10. 複製成文字、匯出 CSV（BOM、檔名、表頭）、列印（只印座位表）
  await fresh(p, EN)
  await p.evaluate(() => { document.querySelector('.lt-seats__box input.lt-input').focus(); return true })
  await p.type('Period 3')
  await clickButton(p, '.lt-seats__tools', 'Copy text')
  const clip = await p.evaluate(() => navigator.clipboard.readText())
  assert.match(clip, /^Period 3 seating chart, /)
  assert.match(clip, /\nFront of room\nRow 1: Student I, Student B, Student T, Student A, Student S, Student X\n/)
  await clickButton(p, '.lt-seats__tools', 'Export CSV')
  const [csvName] = await browser.downloaded()
  assert.match(csvName, /^lottery-tool-seats-\d{8}-\d{4}\.csv$/)
  const { readFileSync } = await import('node:fs')
  const { join } = await import('node:path')
  const csv = readFileSync(join(browser.downloadDir, csvName), 'utf8')
  assert.match(csv, /^﻿Row,Seat,Name,Pinned\r\n1,1,Student I,\r\n1,2,Student B,Yes\r\n/)
  await p.evaluate(() => { window.__printed = 0; window.print = () => { window.__printed += 1 }; return true })
  await clickButton(p, '.lt-seats__box', 'Print seating chart')
  await p.waitFor(() => window.__printed === 1)
  await p.send('Emulation.setEmulatedMedia', { media: 'print', features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] })
  const printed = await p.evaluate(() => {
    const shown = (s) => { const el = document.querySelector(s); return !!el && getComputedStyle(el).display !== 'none' }
    return {
      sheet: shown('.lt-seats-print'),
      seats: document.querySelectorAll('.lt-seats-print .lt-seats-sheet__seat').length,
      title: document.querySelector('.lt-seats-print .lt-seats-sheet__title').textContent,
      header: shown('.cs-hdr'), hero: shown('.lt-hero'), tool: shown('.lt-seats__toolbar'), prose: shown('.cs-prose'), footer: shown('footer'),
    }
  })
  await p.send('Emulation.setEmulatedMedia', { media: '', features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] })
  assert.deepEqual(printed, { sheet: true, seats: 30, title: 'Period 3 seating chart', header: false, hero: false, tool: false, prose: false, footer: false })
  assert.equal(await visible(p, '.lt-seats-print'), false, '螢幕上不顯示列印版')
  log('複製、CSV、列印')

  // 11. 繁中：排數、每排幾位，第幾排第幾位，複製成文字一排一行
  await p.goto(ZH)
  assert.deepEqual(p.problems(), [], ZH)
  assert.deepEqual(await p.evaluate(() => [...document.querySelectorAll('.lt-seats__toolbar .lt-label')].map((x) => x.textContent.trim())), ['全班名單', '排數', '每排幾位', '講台'])
  l = await labels(p)
  assert.equal(l[1], '第 2 排第 1 位：用戶 B，已固定')
  assert.equal(l[18], '第 1 排第 4 位，空位')
  assert.equal(await text(p, '.lt-seats-pill'), '25 人')
  await clickButton(p, '.lt-seats__tools', '複製成文字')
  const zhClip = (await p.evaluate(() => navigator.clipboard.readText())).split('\n')
  assert.match(zhClip[0], /^座位表，/)
  assert.equal(zhClip[1], '每排從講台往後數')
  assert.equal(zhClip[2], '第 1 排：用戶 I、用戶 P、用戶 N、（空位）、用戶 J')
  // 排數少一排（cols）：工具列第一個加減欄
  await p.click('.lt-seats-dim:nth-of-type(2) .lt-seats-dim__btn:first-child')
  assert.equal((await labels(p)).length, 25)
  log('繁中')

  // 12. 手機 375px：整頁不左右捲、點兩下互換、沒有固定在視窗底部的列
  const m = await browser.newPage({ width: 375, height: 740, mobile: true, scale: 2, reducedMotion: true })
  for (const path of [EN, ZH]) {
    await m.goto(path)
    assert.ok(await m.evaluate(() => document.documentElement.scrollWidth <= 375), `${path} 375px 沒有整頁的橫向捲動`)
    assert.equal(await m.evaluate(() => [...document.querySelectorAll('.lt-seats *')].some((el) => getComputedStyle(el).position === 'fixed')), false, '沒有 position: fixed')
    assert.deepEqual(m.problems(), [], path)
  }
  await m.goto(EN)
  await m.tap(seatAt(0))
  await m.tap(seatAt(1))
  assert.equal((await labels(m))[1], 'Row 1, seat 2: Student I')
  log('375px 觸控')
}
