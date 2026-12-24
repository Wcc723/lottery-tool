// 日文轉盤 /lottery-tool/ja/wheel/ 的操作測試，每一段都從使用者的第一步走到拿到結果。繁中的細節（音效、舊存檔、對話框）在 wheel 這支，這裡測日文自己的路：
//   電腦：載入（語系、空的表單、不載日文字型）→ 貼上帶「景品,在庫」表頭的清單 → 改權重與庫存 → 有動畫轉一次 → 當たったら外す、放回 →
//         攤位模式（空白鍵轉、點一下不會離開、長按 2 秒離開）、全螢幕 → CSV → 重新整理還在 → 清除
//   檔案：Shift_JIS 的 CSV
//   手機 390px 與 360px：打字、轉、改項目、紀錄；沒有橫向溢出、按鈕的字沒被切掉
// 先 npm run build 或 build:preview；node scripts/e2e.mjs ja-wheel
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const PATH = '/lottery-tool/ja/wheel/'
const KEY = 'cs-lottery-tool-ja-wheel'
const read = (f) => JSON.parse(readFileSync(new URL(`../../src/i18n/messages/${f}/ja.json`, import.meta.url), 'utf8'))
const M = read('wheel')
const TOOL = read('tool')
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const fmt = (tpl, vars = {}) => tpl.replace(/\{(\w+)\}/g, (_, k) => String(vars[k]))

const SPIN = '.lt-wheel__main [data-wheel-spin]'
const ROWS = '.lt-wheel-items__list [data-wheel-row]'
const NAMES = '.lt-wheel-items__list .lt-wheel-items__name'
const LOG_ROWS = '[data-wheel-log-body] tr'
const QUICK = '[data-wheel-quick]'
const MODAL = '.lt-wheel-modal[open]'
const STAGE = 'dialog.lt-stage[open]'

export default async ({ browser, assert, log }) => {
  const text = (p, s) => p.evaluate((sel) => document.querySelector(sel)?.textContent.trim() ?? null, s)
  const texts = (p, s) => p.evaluate((sel) => [...document.querySelectorAll(sel)].map((e) => e.textContent.trim()), s)
  const count = (p, s) => p.evaluate((sel) => document.querySelectorAll(sel).length, s)
  const attr = (p, s, a) => p.evaluate((sel, name) => document.querySelector(sel)?.getAttribute(name) ?? null, s, a)
  const fill = (p, s, value) => p.evaluate((sel, v) => {
    const el = document.querySelector(sel)
    el.focus()
    el.value = v
    el.dispatchEvent(new Event('input', { bubbles: true }))
    return true
  }, s, value)
  const rows = (p, n) => p.waitFor((sel, k) => document.querySelectorAll(sel).length === k, { timeout: 15_000, args: [ROWS, n] })
  const logged = (p, n) => p.waitFor((sel, k) => document.querySelectorAll(sel).length === k, { timeout: 15_000, args: [LOG_ROWS, n] })
  const gone = (p, s) => p.waitFor((sel) => !document.querySelector(sel), { args: [s] })
  const noOverflow = async (p, where) => {
    const over = await p.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
    assert.ok(over <= 0, `${where}：左右多了 ${over}px`)
  }
  const wording = async (p, where) => {
    const body = await p.evaluate(() => document.querySelector('main').innerText)
    assert.ok(!/⟦|\{\w+\}/.test(body), `${where}：有漏掉的 key 或佔位符`)
    assert.ok(!/抽獎|獎|轉|匯|儲存|權重|庫存|紀錄/.test(body), `${where}：有繁中的字 ${body.match(/.{0,8}(抽獎|獎|轉|匯|儲存|權重|庫存|紀錄).{0,8}/)?.[0]}`)
  }
  const clean = (p, where) => assert.deepEqual(p.problems(), [], where)
  const open = async (opts = {}) => {
    const p = await browser.newPage(opts)
    await p.send('Storage.clearDataForOrigin', { origin: browser.base, storageTypes: 'local_storage' })
    await p.goto(PATH)
    return p
  }
  const edit = async (p, nth, values, { tap = false } = {}) => {
    const act = (s) => (tap ? p.tap(s) : p.click(s))
    await act(`.lt-wheel-items__list li:nth-child(${nth}) [data-wheel-row]`)
    await p.waitFor(`${MODAL} [data-wheel-item-dialog]`)
    for (const [k, v] of Object.entries(values)) await fill(p, `${MODAL} [data-wheel-item-${k}]`, v)
    await act(`${MODAL} [data-wheel-dialog-ok]`)
    await gone(p, MODAL)
  }

  // ── 1. 載入 ──
  const p = await open({ width: 1280, height: 900 })
  assert.equal(await p.evaluate(() => document.documentElement.lang), 'ja')
  assert.equal(await text(p, 'h1'), M.h1)
  assert.deepEqual(await p.evaluate(() => [...document.querySelectorAll('.lt-modes__tab')].map((a) => a.dataset.mode)), ['list', 'numbers', 'wheel'])
  assert.equal(await attr(p, QUICK, 'placeholder'), M.items.quick.placeholder)
  assert.equal(await count(p, ROWS), 0, '一打開是空的')
  assert.ok((await texts(p, 'main h2')).includes(M.sections.scenes.h2), '說明的第一節是日文的使用情境')
  await wording(p, '載入')
  await noOverflow(p, '1280px')
  const fonts = await p.evaluate(() => performance.getEntriesByType('resource').filter((e) => /\.(woff2?|ttf|otf)(\?|$)/.test(e.name)).map((e) => new URL(e.name).pathname.split('/').pop()))
  assert.ok(fonts.every((f) => /-latin-/.test(f)), `日文用系統字，不載日文字型：${fonts.join(' ')}`)
  // 沒有項目就按：提示，焦點到輸入框
  await p.click(SPIN)
  await p.waitFor((s) => document.querySelector('[data-wheel-notice]')?.textContent.trim() === s, { args: [M.notices.noItems] })
  assert.ok(await p.evaluate((s) => document.activeElement?.matches(s), QUICK))
  log('載入、空的轉盤')

  // ── 2. 貼上：「景品,在庫」是表頭，不是項目 ──
  await fill(p, QUICK, '景品,在庫\nマグカップ,3\nステッカー,20\nはずれ,99')
  await p.click('[data-wheel-quick-submit]')
  await rows(p, 3)
  assert.deepEqual(await texts(p, NAMES), ['マグカップ', 'ステッカー', 'はずれ'])
  assert.equal(await text(p, '[data-wheel-count]'), fmt(M.items.summary.count, { n: 3 }))
  await wording(p, '有項目')

  // ── 3. 權重與庫存：機率跟著變，庫存用完就標示 ──
  await edit(p, 1, { stock: '1' })
  await edit(p, 3, { weight: '6' })
  assert.deepEqual(await texts(p, '[data-wheel-weight]'), [fmt(M.items.weightTag, { n: 6 })])
  assert.deepEqual(await texts(p, '[data-wheel-stock]'), [fmt(M.items.left, { n: 1 })])
  assert.deepEqual((await texts(p, '[data-wheel-pct]')).map((s) => Math.round(parseFloat(s))), [13, 13, 75], '1、1、6 的機率')
  await wording(p, '權重與庫存')

  // ── 4. 有動畫轉一次：停下才公布 ──
  await p.click(SPIN)
  assert.equal(await text(p, '[data-wheel-result-name]'), M.result.spinning)
  assert.equal(await count(p, LOG_ROWS), 0)
  await logged(p, 1)
  const first = await text(p, '[data-wheel-result-name]')
  assert.ok(['マグカップ', 'ステッカー', 'はずれ'].includes(first), first)
  assert.equal(await text(p, `${LOG_ROWS}.is-latest .lt-wheel-log__name`), first)
  await wording(p, '轉完')
  clean(p, '有動畫')
  await p.close()
  log(`有動畫轉一次：${first}`)

  // ── 5. 當たったら外す：席決め的用法，三個人轉三次不重複，再全部放回 ──
  const q = await open({ width: 1280, height: 900, reducedMotion: true })
  const people = ['参加者A', '参加者B', '参加者C']
  await fill(q, QUICK, people.join('\n'))
  await q.click('[data-wheel-quick-submit]')
  await rows(q, 3)
  await q.click('[data-wheel-autoremove]')
  assert.equal(await attr(q, '[data-wheel-autoremove]', 'aria-checked'), 'true')
  for (let i = 1; i <= 3; i++) { await q.click(SPIN); await logged(q, i) }
  assert.deepEqual((await texts(q, `${LOG_ROWS} .lt-wheel-log__name`)).sort(), people, '三個人各轉到一次')
  assert.equal(await text(q, '.lt-wheel-items__removed-title'), fmt(M.items.removed.title, { n: 3 }))
  await wording(q, '全部外した')
  await q.click(SPIN)
  await q.waitFor('[data-wheel-notice]')
  assert.equal(await count(q, LOG_ROWS), 3, '沒有項目就不轉')
  await q.click('[data-wheel-restore-all]')
  await rows(q, 3)
  await q.click('[data-wheel-autoremove]')
  log('當たったら外す與放回')

  // ── 6. 攤位模式：空白鍵轉、點一下只提示、長按 2 秒離開；全螢幕點一下就離開 ──
  await q.click('[data-wheel-booth]')
  await q.waitFor(`${STAGE} [data-wheel-booth-spin]`)
  await q.waitFor(() => document.activeElement?.matches('[data-wheel-booth-spin]'))
  await q.key(' ')
  await logged(q, 4)
  assert.equal(await text(q, '[data-wheel-booth-result] strong'), await text(q, `${LOG_ROWS}.is-latest .lt-wheel-log__name`), '攤位模式顯示的是這一轉的結果')
  const booth = await q.evaluate((s) => document.querySelector(s).innerText, STAGE)
  assert.ok(!/⟦|\{\w+\}|獎|轉/.test(booth), `攤位模式的字：${booth}`)
  await q.click('[data-wheel-booth-exit]')
  await q.waitFor((s) => document.querySelector('[data-wheel-booth-hint]')?.textContent.trim() === s, { args: [M.booth.holdHint] })
  assert.equal(await count(q, STAGE), 1, '點一下不會離開')
  const r = await q.rectOf('[data-wheel-booth-exit]')
  const [x, y] = [r.x + r.width / 2, r.y + r.height / 2]
  await q.mouse('mouseMoved', x, y)
  await q.mouse('mousePressed', x, y)
  await q.waitFor((s) => document.querySelector('[data-wheel-booth-exit]')?.textContent.trim() === s, { args: [M.booth.holding] })
  await q.waitFor((s) => !document.querySelector(s), { args: [STAGE] })
  await q.mouse('mouseReleased', x, y)
  await q.click('[data-wheel-fullscreen]')
  await q.waitFor(`${STAGE} [data-wheel-booth-exit]`)
  assert.equal(await text(q, '[data-wheel-booth-exit]'), M.booth.exitPresent)
  await q.click('[data-wheel-booth-exit]')
  await gone(q, STAGE)
  log('攤位模式與全螢幕')

  // ── 7. CSV、重新整理、清除 ──
  await q.click('[data-wheel-export]')
  const [csvName] = await browser.downloaded({ count: 1 })
  assert.match(csvName, /^lottery-tool-wheel-\d{8}-\d{4}\.csv$/)
  const csv = readFileSync(join(browser.downloadDir, csvName), 'utf8')
  assert.equal(csv.charCodeAt(0), 0xfeff, 'CSV 開頭有 BOM')
  const lines = csv.slice(1).trim().split(/\r?\n/)
  const C = M.log.csv
  assert.equal(lines[0], [C.index, C.time, C.result, C.left].join(','))
  assert.equal(lines.length, 5)
  assert.ok(lines.slice(1).every((l) => l.endsWith(C.unlimited)))
  const shown = await texts(q, `${LOG_ROWS} .lt-wheel-log__name`) // 畫面上新的在上面，CSV 舊的在上面
  assert.deepEqual(lines.slice(1).map((l) => l.split(',')[2]), [...shown].reverse(), 'CSV 跟畫面上的紀錄逐筆一樣')
  await q.waitFor((k) => JSON.parse(localStorage.getItem(k) ?? 'null')?.data.log.length === 4, { args: [KEY] })
  await q.goto(PATH)
  await rows(q, 3)
  assert.deepEqual(await texts(q, NAMES), people)
  assert.deepEqual(await texts(q, `${LOG_ROWS} .lt-wheel-log__name`), shown, '重新整理後紀錄逐筆一樣')
  await q.click('.lt-wheel__save .lt-savebar__clear')
  await q.waitFor('.lt-wheel__save dialog[open] .lt-saves__danger')
  assert.equal(await text(q, '.lt-wheel__save dialog[open] h2'), TOOL.saves.clearTitle)
  await q.click('.lt-wheel__save dialog[open] .lt-saves__danger')
  await q.waitFor(QUICK)
  assert.equal(await count(q, LOG_ROWS), 0)
  log('CSV、還原、清除')

  // ── 8. Shift_JIS 的 CSV 檔：「賞品,在庫」的表頭與內容都讀得對（賞 8fdc 品 9569 在 8ddd 庫 8cc9 皿 8e4d 本 967b） ──
  const file = join(mkdtempSync(join(tmpdir(), 'lt-ja-')), 'keihin.csv')
  writeFileSync(file, Buffer.from('8fdc95692c8ddd8cc90d0a8e4d2c330d0a967b2c350d0a', 'hex'))
  await q.setFiles('[data-wheel-empty] .lt-drop input[type=file]', [file])
  await q.waitFor((s) => document.querySelector(s)?.value.includes('皿'), { args: [QUICK] }) // 先填進大輸入框，看過再加
  await q.click('[data-wheel-quick-submit]')
  await rows(q, 2)
  assert.deepEqual(await texts(q, NAMES), ['皿', '本'])
  // 已經有項目：在「貼り付け」對話框選檔、加在後面，表頭一樣不算；「景品,1」是叫「景品」的項目
  await q.click('[data-wheel-paste]')
  await q.waitFor(`${MODAL} textarea`)
  await q.setFiles(`${MODAL} .lt-drop input[type=file]`, [file])
  await q.waitFor((s) => document.querySelector(s)?.value.includes('皿'), { args: [`${MODAL} textarea`] })
  await q.click(`${MODAL} input[value="append"]`)
  await q.click(`${MODAL} [data-wheel-dialog-ok]`)
  await gone(q, MODAL)
  assert.deepEqual(await texts(q, NAMES), ['皿', '本', '皿', '本'])
  await q.click('[data-wheel-paste]')
  await q.waitFor(`${MODAL} textarea`)
  await fill(q, `${MODAL} textarea`, '景品,1\nはずれ,2')
  await q.click(`${MODAL} [data-wheel-dialog-ok]`)
  await gone(q, MODAL)
  assert.deepEqual(await texts(q, NAMES), ['景品', 'はずれ'], '預設是取代')
  clean(q, '電腦')
  await q.close()
  log('匯入 Shift_JIS 的 CSV')

  // ── 9. 手機（觸控）：打字、轉、改項目、貼上清單、紀錄 ──
  for (const [width, height] of [[390, 844], [360, 640]]) {
    const m = await open({ width, height, mobile: true, scale: 2, reducedMotion: true })
    await noOverflow(m, `${width}px 空的`)
    await fill(m, QUICK, 'ものまねを1つ披露\n最近うれしかったことを話す\n早口言葉を3回言う')
    await m.tap('[data-wheel-quick-submit]')
    await rows(m, 3)
    await noOverflow(m, `${width}px 有項目`)
    await m.tap(SPIN)
    await logged(m, 1)
    const name = await text(m, '[data-wheel-result-name]')
    assert.ok((await texts(m, NAMES)).includes(name), name)
    await edit(m, 1, { name: '腕立て10回', weight: '2', stock: '5' }, { tap: true })
    assert.equal((await texts(m, NAMES))[0], '腕立て10回')
    await m.tap('[data-wheel-paste]')
    await m.waitFor(`${MODAL} textarea`)
    await m.tap(`${MODAL} input[value="append"]`)
    await fill(m, `${MODAL} textarea`, 'はずれ')
    await m.tap(`${MODAL} [data-wheel-dialog-ok]`)
    await gone(m, MODAL)
    await rows(m, 4)
    await noOverflow(m, `${width}px 改過`)
    await wording(m, `${width}px`)
    const cut = await m.evaluate(() => [...document.querySelectorAll('.lt-wheel button')].filter((b) => b.getClientRects().length && b.scrollWidth > b.clientWidth + 1).map((b) => b.textContent.trim()))
    assert.deepEqual(cut, [], `${width}px：按鈕的字被切掉`)
    clean(m, `${width}px`)
    await m.close()
    log(`手機 ${width}px 走完一輪`)
  }
}
