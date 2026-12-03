// 轉盤 /lottery-tool/wheel/ 的操作測試（原型 test/wheel.test.mjs 的 wheel page 改寫）：範例、轉動（先決定再公布、減少動態效果）、
// 庫存送完、預設與數字 1 到 N、貼上清單、清除紀錄、匯出 CSV、這台裝置保存進度（含被擋）、攤位模式（長按、Esc 與報讀器點擊改問）、
// 全螢幕、手機的抽屜與 sticky 列、名稱一律是文字。每一段結束都檢查沒有 console 錯誤與 hydration 問題。
// 先 npm run build 或 build:preview；node scripts/e2e.mjs wheel（headless Chrome，一次一個、低優先權）
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

const PATH = '/lottery-tool/wheel/'
const KEY = 'cs-lottery-tool-wheel'
const MSG = JSON.parse(readFileSync(new URL('../../src/i18n/messages/wheel/zh-tw.json', import.meta.url), 'utf8'))
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

const PAGE_SPIN = '.lt-wheel__col1 [data-wheel-spin]'
const LOG_ROWS = '.lt-wheel__side [data-wheel-log-body] tr'
const BOOTH = '.lt-stage[open] [data-wheel-booth]'

export default async ({ browser, assert, log }) => {
  const text = (p, s) => p.evaluate((sel) => document.querySelector(sel)?.textContent.trim() ?? null, s)
  const count = (p, s) => p.evaluate((sel) => document.querySelectorAll(sel).length, s)
  const attr = (p, s, a) => p.evaluate((sel, name) => document.querySelector(sel)?.getAttribute(name) ?? null, s, a)
  /** 填輸入框並送出 input 事件（v-model） */
  const fill = (p, s, value) => p.evaluate((sel, v) => {
    const el = document.querySelector(sel)
    el.focus()
    el.value = v
    el.dispatchEvent(new Event('input', { bubbles: true }))
    return true
  }, s, value)
  const modalOpen = (p) => p.evaluate(() => !!document.querySelector('.lt-wheel-modal[open]'))
  const clean = (p, where) => assert.deepEqual(p.problems(), [], where)
  const open = async (opts = {}, setup) => {
    const p = await browser.newPage(opts)
    if (setup) await p.send('Page.addScriptToEvaluateOnNewDocument', { source: setup })
    await p.goto(PATH)
    return p
  }

  // 1. 桌機的範例：攤位轉獎品，跟設計稿一樣
  {
    const p = await open()
    assert.equal(await text(p, 'h1'), MSG.h1)
    assert.equal(await text(p, '[data-wheel-count]'), '5 個，獎品還剩 24 份')
    assert.equal(await text(p, '[data-wheel-log-summary]'), '共轉 7 次，送出 4 份獎品')
    assert.equal(await count(p, LOG_ROWS), 7)
    assert.equal(await text(p, '[data-wheel-result-name]'), MSG.sample.stall.toteBag)
    assert.equal(await text(p, '[data-wheel-result-meta]'), '剩 4 份')
    assert.equal(await text(p, '[data-wheel-result-time]'), '14:32:08')
    assert.match(await attr(p, '.lt-wheel__col1 [data-wheel-svg]', 'aria-label'), /^轉盤共 5 個區塊，大小依權重：帆布袋、貼紙、再轉一次、謝謝參加、杯子。指針停在帆布袋$/)
    assert.deepEqual(await p.evaluate(() => [...document.querySelectorAll('[data-wheel-pct]')].map((e) => e.textContent.trim())), ['7%', '14%', '36%', '14%', '29%'])
    assert.equal(await attr(p, '[data-wheel-adv]', 'aria-expanded'), 'true', '攤位的範例展開進階')
    assert.equal(await attr(p, '.lt-modes__tab[aria-current]', 'data-mode'), 'wheel')
    assert.equal(await count(p, '.lt-stage[open], .lt-wheel-modal[open], .lt-wheel-drawer[open]'), 0)
    assert.equal(await p.evaluate((k) => localStorage.getItem(k), KEY), null, '沒勾就不存')
    clean(p, '範例')
    await p.close()
    log('桌機範例')
  }

  // 2. 轉動：結果先決定、停穩才公布；轉動中不能改
  {
    const p = await open()
    await p.click(PAGE_SPIN)
    assert.equal(await text(p, '[data-wheel-result-name]'), MSG.result.spinning)
    assert.equal(await attr(p, PAGE_SPIN, 'aria-disabled'), 'true')
    assert.ok(await p.evaluate(() => [...document.querySelectorAll('.lt-wheel-items__name')].every((i) => i.disabled)), '轉動中不能改項目')
    assert.equal(await count(p, LOG_ROWS), 7, '還沒公布就不記')
    const t0 = await attr(p, '.lt-wheel__col1 .lt-wheel-stage__rot', 'transform')
    await sleep(600)
    assert.notEqual(await attr(p, '.lt-wheel__col1 .lt-wheel-stage__rot', 'transform'), t0, '在轉')
    await p.waitFor((s) => document.querySelector('[data-wheel-result-name]')?.textContent.trim() !== s, { timeout: 9000, args: [MSG.result.spinning] })
    const name = await text(p, '[data-wheel-result-name]')
    assert.equal(await count(p, LOG_ROWS), 8)
    assert.equal(await text(p, `${LOG_ROWS}.is-latest .lt-wheel-log__name`), name)
    assert.match(await attr(p, '.lt-wheel__col1 [data-wheel-svg]', 'aria-label'), new RegExp(`指針停在${name}$`))
    assert.equal(await attr(p, PAGE_SPIN, 'aria-disabled'), 'false')
    await p.waitFor((n) => [...document.querySelectorAll('[data-lt-live]')].some((e) => e.textContent.startsWith(`轉到${n}`)), { args: [name] })
    clean(p, '轉動')
    await p.close()
    log('轉動')
  }

  // 3. 減少動態效果：直接公布。庫存送完：灰色扇區留到下次，之後轉盤是空的
  {
    const p = await open({ reducedMotion: true })
    await p.click('[data-wheel-paste]')
    await p.waitFor('.lt-wheel-modal[open] textarea')
    await fill(p, '.lt-wheel-modal[open] textarea', '限量杯, 1, 1')
    await p.click('.lt-wheel-modal[open] [data-wheel-dialog-ok]')
    await p.waitFor(() => !document.querySelector('.lt-wheel-modal[open]'))
    assert.equal(await count(p, '.lt-wheel-items__row'), 1)
    assert.equal(await count(p, '[data-wheel-sample]'), 0, '貼上的清單取代範例')
    assert.equal(await count(p, LOG_ROWS), 7, '紀錄留著')
    await p.click(PAGE_SPIN)
    assert.equal(await text(p, '[data-wheel-result-name]'), '限量杯', '不播動畫，直接公布')
    assert.equal(await text(p, '[data-wheel-result-meta]'), '剩 0 份')
    assert.equal(await text(p, `${LOG_ROWS}.is-latest .lt-wheel-log__left`), '剩 0 份')
    assert.equal(await count(p, '.lt-wheel__col1 .lt-wheel-sectors .is-spent'), 1, '送完的扇區畫成灰色')
    assert.equal(await attr(p, PAGE_SPIN, 'aria-disabled'), 'true')
    await p.click(PAGE_SPIN)
    assert.equal(await text(p, '[data-wheel-notice]'), MSG.notices.allGone)
    assert.equal(await attr(p, '.lt-wheel__col1 [data-wheel-svg]', 'aria-label'), MSG.stage.ariaEmpty)
    // 清空庫存框就是不限；按「不限」設回 1 份
    await fill(p, '.lt-wheel-items__stockin', '')
    await p.evaluate(() => document.querySelector('.lt-wheel-items__stockin').dispatchEvent(new Event('change', { bubbles: true })))
    await p.waitFor('.lt-wheel-items__unlimited')
    await p.click('.lt-wheel-items__unlimited')
    await p.waitFor(() => document.querySelector('.lt-wheel-items__stockin')?.value === '1')
    // 清空範例
    await p.goto(PATH)
    await p.click('[data-wheel-clear-sample]')
    assert.equal(await count(p, '.lt-wheel-items__row'), 0)
    assert.equal(await count(p, '[data-wheel-empty]'), 1)
    assert.equal(await count(p, LOG_ROWS), 0)
    assert.equal(await text(p, '[data-wheel-result-name]'), MSG.result.none)
    await p.click(PAGE_SPIN)
    assert.equal(await text(p, '[data-wheel-notice]'), MSG.notices.noItems)
    clean(p, '庫存與清空')
    await p.close()
    log('減少動態效果、庫存送完、清空範例')
  }

  // 4. 預設：吃什麼、數字 1 到 N（超過 100 個不寫字、N 不合留在對話框）、自己的清單要先問
  {
    const p = await open({ reducedMotion: true })
    await p.click('[data-preset="food"]')
    assert.equal(await count(p, '.lt-wheel-items__row'), 12)
    assert.equal(await attr(p, '[data-preset="food"]', 'aria-pressed'), 'true')
    assert.equal(await attr(p, '[data-wheel-adv]', 'aria-expanded'), 'false', '換預設收起進階')
    assert.match(await attr(p, '.lt-wheel__col1 [data-wheel-svg]', 'aria-label'), new RegExp(`指針停在${MSG.presets.food.items.beefNoodles}$`))
    await p.click('[data-preset="numbers"]')
    await p.waitFor('.lt-wheel-modal[open] input[type="number"]')
    await fill(p, '.lt-wheel-modal[open] input[type="number"]', '120')
    await p.key('Enter')
    await p.waitFor(() => !document.querySelector('.lt-wheel-modal[open]'))
    assert.equal(await count(p, '.lt-wheel-items__row'), 120)
    assert.equal(await count(p, '.lt-wheel__col1 .lt-wheel-labels'), 0, '超過 100 個不寫字')
    assert.equal(await text(p, '.lt-wheel__col1 [data-wheel-reading]'), '1')
    assert.match(await attr(p, '.lt-wheel__col1 [data-wheel-svg]', 'aria-label'), /^轉盤共 120 個項目，區塊太窄不顯示文字/)
    await p.click('[data-preset="numbers"]')
    await p.waitFor('.lt-wheel-modal[open] input[type="number"]')
    await fill(p, '.lt-wheel-modal[open] input[type="number"]', '1')
    await p.click('.lt-wheel-modal[open] [data-wheel-dialog-ok]')
    await p.waitFor('.lt-wheel-modal[open] [role="alert"]')
    assert.match(await text(p, '.lt-wheel-modal[open] [role="alert"]'), /2 到 1,000/)
    await p.key('Escape')
    await p.waitFor(() => !document.querySelector('.lt-wheel-modal[open]'))
    assert.equal(await count(p, '.lt-wheel-items__row'), 120, '取消不換')
    // 自己貼的清單：換預設前先問
    await p.click('[data-wheel-paste]')
    await p.waitFor('.lt-wheel-modal[open] textarea')
    await fill(p, '.lt-wheel-modal[open] textarea', '用戶 A\n用戶 B\n用戶 C')
    await p.click('.lt-wheel-modal[open] [data-wheel-dialog-ok]')
    await p.waitFor(() => document.querySelectorAll('.lt-wheel-items__row').length === 3)
    await p.click('[data-preset="yesno"]')
    await p.waitFor('.lt-wheel-modal[open]')
    assert.match(await text(p, '.lt-wheel-modal[open] h2'), /換成「是非」/)
    await p.click('.lt-wheel-modal[open] [data-wheel-dialog-ok]')
    await p.waitFor(() => document.querySelectorAll('.lt-wheel-items__row').length === 2)
    assert.deepEqual(await p.evaluate(() => [...document.querySelectorAll('.lt-wheel-items__name')].map((i) => i.value)), ['是', '否'])
    clean(p, '預設')
    await p.close()
    log('預設與數字 1 到 N')
  }

  // 5. 拿掉再轉、抽中自動移除、全部放回；新增與刪除項目的焦點
  {
    const p = await open({ reducedMotion: true })
    await p.click('[data-preset="food"]')
    await p.click('[data-wheel-autoremove]')
    assert.equal(await attr(p, '[data-wheel-autoremove]', 'aria-checked'), 'true')
    await p.click(PAGE_SPIN)
    const first = await text(p, '[data-wheel-result-name]')
    assert.equal(await count(p, '.lt-wheel-items__row'), 11, '轉到的先拿掉')
    assert.match(await text(p, '[data-wheel-removed]'), new RegExp(`已拿掉 1 個.*${first}`))
    assert.match(await attr(p, '.lt-wheel__col1 [data-wheel-svg]', 'aria-label'), new RegExp(`指針停在${first}$`), '灰色扇區留在指針下')
    await p.click('[data-wheel-restore-all]')
    assert.equal(await count(p, '.lt-wheel-items__row'), 12)
    assert.equal(await count(p, '[data-wheel-removed]'), 0)
    await p.click('[data-wheel-add]')
    assert.equal(await count(p, '.lt-wheel-items__row'), 13)
    assert.ok(await p.evaluate(() => document.activeElement === [...document.querySelectorAll('.lt-wheel-items__name')].at(-1)), '焦點到新項目')
    await p.type('馬克杯')
    await p.waitFor(() => document.querySelectorAll('.lt-wheel__col1 .lt-wheel-sectors path').length === 13)
    assert.equal(await attr(p, '.lt-wheel-items__row:last-child .lt-wheel-items__del', 'aria-label'), '刪除馬克杯')
    await p.click('.lt-wheel-items__row:last-child .lt-wheel-items__del')
    assert.equal(await count(p, '.lt-wheel-items__row'), 12)
    assert.ok(await p.evaluate(() => document.activeElement?.classList.contains('lt-wheel-items__del')), '焦點留在刪除鈕')
    clean(p, '拿掉與放回')
    await p.close()
    log('拿掉、放回、新增、刪除')
  }

  // 6. 清除紀錄要確認；匯出 CSV（BOM、表頭、公式開頭擋掉）
  {
    const p = await open({ reducedMotion: true })
    await p.click('[data-wheel-export]')
    const [file] = await browser.downloaded({ count: 1 })
    assert.match(file, /^lottery-tool-wheel-\d{8}-\d{4}\.csv$/)
    const csv = readFileSync(join(browser.downloadDir, file), 'utf8')
    assert.ok(csv.startsWith('﻿'), 'UTF-8 BOM')
    assert.match(csv, /^﻿第幾轉,時間,結果,剩幾份\r\n1,\d{4}-\d\d-\d\d 14:28:30,貼紙,19\r\n/)
    await p.click('[data-wheel-clear-log]')
    await p.waitFor('.lt-wheel-modal[open]')
    assert.match(await text(p, '.lt-wheel-modal[open] h2'), /清除轉出紀錄/)
    assert.ok(await p.evaluate(() => document.activeElement?.matches('[data-wheel-dialog-cancel]')), '會刪資料的對話框，焦點在取消')
    await p.click('.lt-wheel-modal[open] [data-wheel-dialog-cancel]')
    await p.waitFor(() => !document.querySelector('.lt-wheel-modal[open]'))
    assert.equal(await count(p, LOG_ROWS), 7, '取消不刪')
    await p.click('[data-wheel-clear-log]')
    await p.waitFor('.lt-wheel-modal[open]')
    await p.click('.lt-wheel-modal[open] [data-wheel-dialog-ok]')
    await p.waitFor(() => !document.querySelector('.lt-wheel-modal[open]'))
    assert.equal(await count(p, LOG_ROWS), 0)
    assert.equal(await count(p, '[data-wheel-log-empty]'), 1)
    assert.equal(await text(p, '[data-wheel-log-summary]'), MSG.log.summary.empty)
    assert.equal(await count(p, '[data-wheel-clear-log]'), 0)
    await p.click('[data-wheel-export]')
    assert.equal(await text(p, '[data-wheel-notice]'), MSG.notices.nothingToExport)
    clean(p, '紀錄')
    await p.close()
    log('清除紀錄、匯出 CSV')
  }

  // 7. 這台裝置保存進度：勾了才存、重新整理還原、取消勾選刪掉；被擋時照常能用
  {
    const p = await open({ reducedMotion: true })
    await p.click(PAGE_SPIN)
    await sleep(600)
    assert.equal(await p.evaluate((k) => localStorage.getItem(k), KEY), null)
    await p.click('[data-wheel-remember]')
    const saved = await p.evaluate((k) => JSON.parse(localStorage.getItem(k)), KEY)
    assert.equal(saved.v, 1)
    assert.equal(saved.data.log.length, 8)
    await p.click(PAGE_SPIN)
    await p.waitFor((k) => JSON.parse(localStorage.getItem(k))?.data.log.length === 9, { args: [KEY] })
    await p.goto(PATH)
    await p.waitFor((sel) => document.querySelectorAll(sel).length === 9, { args: [LOG_ROWS] })
    assert.equal(await p.evaluate(() => document.querySelector('[data-wheel-remember]').checked), true)
    await p.click('[data-wheel-remember]')
    assert.equal(await p.evaluate((k) => localStorage.getItem(k), KEY), null, '取消勾選就刪掉')
    // 壞掉的存檔：當沒存過，key 刪掉
    await p.evaluate((k) => localStorage.setItem(k, '{"v":1,"data":{"items":"x"}}'), KEY)
    await p.goto(PATH)
    assert.equal(await count(p, LOG_ROWS), 7)
    assert.equal(await p.evaluate((k) => localStorage.getItem(k), KEY), null)
    // 從來不碰舊版的資料
    assert.equal(await p.evaluate(() => Object.keys(localStorage).filter((k) => !k.startsWith('cs-lottery-tool-')).length), 0)
    clean(p, '保存')
    await p.close()

    const blocked = await open({ reducedMotion: true }, `Object.defineProperty(window, 'localStorage', { get() { throw new DOMException('blocked', 'SecurityError') } })`)
    await blocked.click('[data-wheel-remember]')
    assert.equal(await blocked.evaluate(() => document.querySelector('[data-wheel-remember]').checked), false, '存不進去就勾不起來')
    await blocked.waitFor('.lt-wheel-log .lt-note--warn')
    await blocked.click(PAGE_SPIN)
    assert.equal(await count(blocked, LOG_ROWS), 8, '照常能用')
    clean(blocked, '被擋')
    await blocked.close()
    log('保存、還原、被擋')
  }

  // 8. 攤位模式：先說明（可以勾保存）、收起設定、空白鍵轉、點一下不會離開、Esc 改問、長按 2 秒離開
  {
    const p = await open({ reducedMotion: true })
    await p.click('[data-wheel-booth]')
    await p.waitFor('.lt-wheel-modal[open]')
    assert.match(await text(p, '.lt-wheel-modal[open]'), /平板休眠、重新整理或關掉分頁就會不見/)
    await p.click('.lt-wheel-modal[open] [data-wheel-booth-remember]')
    await p.click('.lt-wheel-modal[open] [data-wheel-dialog-ok]')
    await p.waitFor(BOOTH)
    assert.ok(await p.evaluate((k) => !!localStorage.getItem(k), KEY), '說明裡勾的保存生效')
    assert.equal(await p.evaluate(() => document.querySelector('.lt-stage[open]').matches(':modal')), true, 'top layer，外面 inert')
    await p.waitFor(() => document.activeElement?.matches('[data-wheel-booth-spin]'))
    assert.match(await text(p, `${BOOTH} [data-wheel-booth-stock]`), /獎品還剩 24 份/)
    await p.click(`${BOOTH} [data-wheel-booth-spin]`)
    assert.match(await text(p, `${BOOTH} [data-wheel-booth-result]`), /^這次轉到/)
    // 頁面上的紀錄表在 dialog 後面（inert），DOM 照樣會更新；localStorage 要等 400 ms 的 debounce，不拿來數
    const before = await count(p, LOG_ROWS)
    await p.evaluate(() => document.activeElement?.blur())
    await p.key(' ')
    await p.waitFor((sel, n) => document.querySelectorAll(sel).length === n + 1, { args: [LOG_ROWS, before] })
    // 滑鼠點一下只給提示
    await p.click(`${BOOTH} [data-wheel-booth-exit]`)
    assert.equal(await count(p, BOOTH), 1)
    assert.equal(await text(p, `${BOOTH} [data-wheel-booth-hint]`), MSG.booth.holdHint)
    assert.equal(await modalOpen(p), false)
    // Esc 改問，焦點在取消；再 Esc 回到攤位模式（元素全螢幕成功時，Esc 會先被瀏覽器拿去離開全螢幕：先離開）
    await p.evaluate(async () => { if (document.fullscreenElement) await document.exitFullscreen(); return true })
    await p.key('Escape')
    await p.waitFor('.lt-wheel-modal[open]')
    assert.match(await text(p, '.lt-wheel-modal[open] h2'), /離開攤位模式？/)
    assert.ok(await p.evaluate(() => document.activeElement?.matches('[data-wheel-dialog-cancel]')))
    await p.key('Escape')
    await p.waitFor(() => !document.querySelector('.lt-wheel-modal[open]'))
    assert.equal(await count(p, BOOTH), 1, '取消留在攤位模式')
    // 按一下就放開不會離開
    const r = await p.rectOf(`${BOOTH} [data-wheel-booth-exit]`)
    const [x, y] = [r.x + r.width / 2, r.y + r.height / 2]
    await p.mouse('mouseMoved', x, y)
    await p.mouse('mousePressed', x, y)
    await sleep(700)
    await p.mouse('mouseReleased', x, y)
    await sleep(1800)
    assert.equal(await count(p, BOOTH), 1)
    // 按住 2 秒離開
    await p.mouse('mousePressed', x, y)
    await sleep(2300)
    await p.mouse('mouseReleased', x, y)
    await p.waitFor(() => !document.querySelector('.lt-stage[open]'))
    assert.ok(await p.evaluate(() => document.activeElement?.matches('[data-wheel-booth]')), '焦點回到攤位模式鈕')
    // 已經勾了保存：第二次直接開始；關掉長按之後點一下就離開
    // 「要長按才能離開」在進階裡（攤位的範例本來就展開）
    if ((await attr(p, '[data-wheel-adv]', 'aria-expanded')) !== 'true') await p.click('[data-wheel-adv]')
    await p.click('[data-wheel-boothhold]')
    await p.click('[data-wheel-booth]')
    await p.waitFor(BOOTH)
    assert.equal(await modalOpen(p), false, '不再說明')
    assert.equal(await text(p, `${BOOTH} [data-wheel-booth-exit]`), MSG.booth.exit)
    await p.click(`${BOOTH} [data-wheel-booth-exit]`)
    await p.waitFor(() => !document.querySelector('.lt-stage[open]'))
    clean(p, '攤位模式')
    await p.close()

    // 報讀器、語音控制的點擊（detail 0）：問，再離開
    const q = await open({ reducedMotion: true })
    await q.click('[data-wheel-booth]')
    await q.waitFor('.lt-wheel-modal[open]')
    await q.click('.lt-wheel-modal[open] [data-wheel-dialog-ok]')
    await q.waitFor(BOOTH)
    await q.evaluate((s) => document.querySelector(s).click(), `${BOOTH} [data-wheel-booth-exit]`)
    await q.waitFor('.lt-wheel-modal[open]')
    assert.ok(await q.evaluate(() => document.activeElement?.matches('[data-wheel-dialog-cancel]')), '先停在取消')
    await q.click('.lt-wheel-modal[open] [data-wheel-dialog-ok]')
    await q.waitFor(() => !document.querySelector('.lt-stage[open]'))
    clean(q, '攤位模式 detail 0')
    await q.close()
    log('攤位模式')
  }

  // 9. 全螢幕：蓋滿畫面，Esc 回來
  {
    const p = await open({ reducedMotion: true })
    await p.click('[data-wheel-fullscreen]')
    await p.waitFor(BOOTH)
    assert.equal(await text(p, `${BOOTH} [data-wheel-booth-exit]`), MSG.booth.exitPresent)
    await p.key(' ')
    await p.waitFor((sel) => /^這次轉到/.test(document.querySelector(sel)?.textContent.trim() ?? ''), { args: [`${BOOTH} [data-wheel-booth-result]`] })
    await p.key('Escape')
    // 元素全螢幕成功時第一下 Esc 先離開全螢幕，再一下關掉
    if (await count(p, '.lt-stage[open]')) await p.key('Escape')
    await p.waitFor(() => !document.querySelector('.lt-stage[open]'))
    clean(p, '全螢幕')
    await p.close()
    log('全螢幕')
  }

  // 10. 手機 375px：吃什麼的範例、sticky 的「轉」列、項目和紀錄的抽屜、沒有橫向溢出
  {
    const p = await open({ width: 375, height: 740, mobile: true, scale: 2, reducedMotion: true })
    await p.waitFor(() => document.querySelector('[data-wheel-result-name]')?.textContent.trim() === '牛肉麵')
    assert.equal(await count(p, '.lt-wheel__side'), 0, '第 2、3 欄收進抽屜')
    assert.equal(await text(p, '[data-wheel-drawer] .lt-wheel__drawer-count'), '12 個項目')
    assert.equal(await text(p, '[data-wheel-drawer] .lt-wheel__drawer-name'), MSG.presets.food.label)
    assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= 375), '沒有橫向溢出')
    const bar = await p.evaluate(() => {
      const b = document.querySelector('.lt-wheel__bar').getBoundingClientRect()
      return { bottom: b.bottom, position: getComputedStyle(document.querySelector('.lt-wheel__bar')).position, h: innerHeight }
    })
    assert.equal(bar.position, 'sticky')
    assert.ok(bar.bottom <= bar.h + 1, '「轉」列在第一個畫面裡')
    await p.tap('[data-wheel-spinbar]')
    await p.waitFor(() => document.querySelector('[data-wheel-result-name]')?.textContent.trim() !== '牛肉麵' || document.querySelectorAll('[data-lt-live]').length > 0)
    await p.tap('[data-wheel-drawer]')
    await p.waitFor('.lt-wheel-drawer[open]')
    assert.equal(await attr(p, '[data-wheel-drawer]', 'aria-expanded'), 'true')
    assert.equal(await count(p, '.lt-wheel-drawer[open] .lt-wheel-items__row'), 12)
    assert.equal(await count(p, '.lt-wheel-drawer[open] [data-wheel-boothhold]'), 0, '手機沒有攤位模式的開關')
    await p.tap('.lt-wheel-drawer[open] [data-wheel-tab="log"]')
    await p.waitFor(() => document.querySelectorAll('.lt-wheel-drawer[open] [data-wheel-log-body] tr').length === 2)
    assert.equal(await attr(p, '.lt-wheel-drawer[open] [data-wheel-tab="log"]', 'aria-selected'), 'true')
    await p.tap('.lt-wheel-drawer[open] [data-wheel-drawer-done]')
    await p.waitFor(() => !document.querySelector('.lt-wheel-drawer[open]'))
    assert.equal(await attr(p, '[data-wheel-drawer]', 'aria-expanded'), 'false')
    clean(p, '手機')
    await p.close()
    log('手機')
  }

  // 11. 名稱一律是文字，不當 HTML
  {
    const p = await open({ reducedMotion: true })
    await p.click('[data-wheel-paste]')
    await p.waitFor('.lt-wheel-modal[open] textarea')
    await fill(p, '.lt-wheel-modal[open] textarea', '<img src=x onerror=alert(1)>\n<b>粗</b>')
    await p.click('.lt-wheel-modal[open] [data-wheel-dialog-ok]')
    await p.waitFor(() => !document.querySelector('.lt-wheel-modal[open]'))
    await p.click(PAGE_SPIN)
    assert.equal(await count(p, '.lt-wheel img[src="x"], .lt-wheel b'), 0)
    assert.deepEqual(await p.evaluate(() => [...document.querySelectorAll('.lt-wheel-items__name')].map((i) => i.value)), ['<img src=x onerror=alert(1)>', '<b>粗</b>'])
    assert.match(await text(p, '[data-wheel-result-name]'), /^<(img|b)/)
    clean(p, '名稱是文字')
    await p.close()
    log('名稱是文字')
  }
}
