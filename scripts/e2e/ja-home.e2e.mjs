// 日文首頁 /lottery-tool/ja/ 的操作測試（站長 2026-12-23：新工具、新功能上線前要有完整的 e2e，手機與電腦都從頭走到尾）。
// 繁中、英文的同一套流程在 lottery、host 這幾支，這裡只測日文自己的路，每一段都從使用者的第一步走到拿到結果：
//   電腦：載入（語系、分頁、只連日文有的頁、不載日文網頁字型）→ 匯入 Shift_JIS 的 CSV（氏名、部署的表頭不算人）→ 獎項 → 抽、不在場重抽、
//         加碼獎、投影 → 結束 → 複製與 CSV → 重新整理還在 → 另存一份、清除進度、載回來
//   數字：範圍、日文輸入法的「〜」與全形數字、錯誤訊息、抽到的號碼不在跳過清單裡
//   手機 390px 與 360px：三個分頁、打名單、開獎列抽完、結果；沒有橫向溢出
//   語言選單：繁中、英文首頁互相連得到；日文沒有的頁（分組、座位）在選單連到日文首頁
// 先 npm run build 或 build:preview；node scripts/e2e.mjs ja-home
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const HOME = '/lottery-tool/ja/'
const KEY = 'cs-lottery-tool-ja-draw'
const read = (f) => JSON.parse(readFileSync(new URL(`../../src/i18n/messages/${f}/ja.json`, import.meta.url), 'utf8'))
const M = read('home')
const TOOL = read('tool')
const fmt = (tpl, vars = {}) => tpl.replace(/\{(\w+)\}/g, (_, k) => String(vars[k]))
/** 樣板 → 正規式：{佔位符} 換成任何字 */
const like = (tpl) => new RegExp(tpl.split(/\{\w+\}/).map((s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('.+?'))

/** 「社員番号,氏名,部署」加 6 位的 Shift_JIS 檔（日本 Windows 的 Excel 存 CSV 的編碼）。字碼寫死，Node 沒有 Shift_JIS 的編碼器 */
const SJIS = { 社: '8ed0', 員: '88f5', 番: '94d4', 号: '8d86', 氏: '8e81', 名: '96bc', 部: '9594', 署: '8f90', 営: '8963', 業: '8bc6', 総: '918d', 務: '96b1', 参: '8e51', 加: '89c1', 者: '8ed2' }
const sjis = (text) => Buffer.from([...text].map((c) => (c.charCodeAt(0) < 0x80 ? c.charCodeAt(0).toString(16).padStart(2, '0') : SJIS[c])).join(''), 'hex')
const PEOPLE = ['A', 'B', 'C', 'D', 'E', 'F'].map((x) => `参加者${x}`)
const CSV_TEXT = ['社員番号,氏名,部署', ...PEOPLE.map((n, i) => `000${i + 1},${n},${i % 2 ? '総務部' : '営業部'}`)].join('\r\n')

export default async ({ browser, assert, log }) => {
  const text = (p, s) => p.evaluate((sel) => document.querySelector(sel)?.textContent.trim() ?? null, s)
  const texts = (p, s) => p.evaluate((sel) => [...document.querySelectorAll(sel)].map((e) => e.textContent.trim()), s)
  const count = (p, s) => p.evaluate((sel) => document.querySelectorAll(sel).length, s)
  const visible = (p, s) => p.evaluate((sel) => {
    const el = document.querySelector(sel)
    if (!el) return false
    const r = el.getBoundingClientRect()
    return r.width > 0 && r.height > 0 && getComputedStyle(el).visibility !== 'hidden'
  }, s)
  const fill = (p, s, value, type = 'input') => p.evaluate((sel, v, t) => {
    const el = document.querySelector(sel)
    el.focus()
    el.value = v
    el.dispatchEvent(new Event(t, { bubbles: true }))
    return true
  }, s, value, type)
  /** scope 裡文字剛好是 label 的按鈕（圖示不算字） */
  const press = async (p, label, { scope = 'body', tap = false } = {}) => {
    const ok = await p.evaluate((s, txt) => {
      document.querySelectorAll('[data-e2e]').forEach((el) => el.removeAttribute('data-e2e'))
      const btn = [...document.querySelectorAll(`${s} button`)].find((b) => b.textContent.trim() === txt && b.getClientRects().length)
      btn?.setAttribute('data-e2e', '1')
      return !!btn
    }, scope, label)
    assert.ok(ok, `找不到按鈕「${label}」（${scope}）`)
    await (tap ? p.tap('[data-e2e]') : p.click('[data-e2e]'))
  }
  const noOverflow = async (p, where) => {
    const over = await p.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
    assert.ok(over <= 0, `${where}：左右多了 ${over}px`)
  }
  const clean = (p, where) => assert.deepEqual(p.problems(), [], where)
  /** 畫面上的字：沒有漏掉的 key、沒代入的佔位符、繁中才有的字 */
  const wording = async (p, where) => {
    const body = await p.evaluate(() => document.querySelector('main').innerText)
    assert.ok(!/⟦|\{\w+\}/.test(body), `${where}：有漏掉的 key 或佔位符`)
    assert.ok(!/抽獎|獎|轉盤|匯|儲存|尾牙|用戶/.test(body), `${where}：有繁中的字 ${body.match(/.{0,8}(抽獎|獎|轉盤|匯|儲存|尾牙|用戶).{0,8}/)?.[0]}`)
  }
  const fresh = async (opts = {}, path = HOME) => {
    const p = await browser.newPage(opts)
    await p.send('Storage.clearDataForOrigin', { origin: browser.base, storageTypes: 'local_storage' })
    await p.goto(path)
    return p
  }
  const prizeNames = (p) => p.evaluate(() => [...document.querySelectorAll('.lt-prize__name')].map((e) => e.value))

  // ── 1. 載入 ──
  const p = await fresh({ width: 1280, height: 900, reducedMotion: true })
  assert.equal(await p.evaluate(() => document.documentElement.lang), 'ja')
  assert.equal(await text(p, 'h1'), M.h1)
  assert.deepEqual(await p.evaluate(() => [...document.querySelectorAll('.lt-modes__tab')].map((a) => a.dataset.mode)), ['list', 'numbers', 'wheel'])
  assert.deepEqual(await p.evaluate(() => [...document.querySelectorAll('.lt-more__link')].map((a) => new URL(a.href).pathname)), ['/lottery-tool/ja/wheel/'], '只連日文有的頁')
  assert.match(await text(p, '.lt-list .lt-pill'), /128/, '範例名單')
  assert.ok((await p.evaluate(() => document.querySelector('.lt-list__text').value)).startsWith(`${M.session.sample.nameHeader},${M.session.sample.groupHeader}\n`))
  assert.deepEqual(await prizeNames(p), Object.values(M.session.sample.prizes), '範例獎項由小到大')
  assert.match(await text(p, '.lt-list__dup'), like(M.list.dup.withShow))
  await wording(p, '載入')
  await noOverflow(p, '1280px')
  const fonts = await p.evaluate(() => performance.getEntriesByType('resource').filter((e) => /\.(woff2?|ttf|otf)(\?|$)/.test(e.name)).map((e) => new URL(e.name).pathname.split('/').pop()))
  assert.ok(fonts.every((f) => /-latin-/.test(f)), `日文用系統字，不載日文字型：${fonts.join(' ')}`)
  clean(p, '載入')
  log('載入、分頁、範例、字型')

  // ── 2. 匯入 Shift_JIS 的 CSV：讀得對、表頭不算人、名字那一欄自動選對 ──
  const dir = mkdtempSync(join(tmpdir(), 'lt-ja-'))
  const file = join(dir, 'meibo.csv')
  writeFileSync(file, sjis(CSV_TEXT))
  await p.setFiles('.lt-list .lt-drop input[type=file]', [file])
  await p.waitFor((v) => document.querySelector('.lt-list__text').value.replace(/\r/g, '') === v, { args: [CSV_TEXT.replace(/\r/g, '')] })
  assert.equal(await text(p, '.lt-list .lt-pill'), fmt(M.list.count, { n: 6 }))
  assert.deepEqual(await p.evaluate(() => [...document.querySelectorAll('.lt-list__cols select')[0].options].map((o) => o.textContent)), ['社員番号', '氏名', '部署'])
  assert.equal(await p.evaluate(() => document.querySelectorAll('.lt-list__cols select')[0].value), '1', '自動選「氏名」')
  await p.evaluate(() => { const s = document.querySelectorAll('.lt-list__cols select')[1]; s.value = '部署'; s.dispatchEvent(new Event('change', { bubbles: true })) })
  await p.waitFor((s) => document.querySelector('.lt-list__colnote')?.textContent.trim() === s, { args: [fmt(M.list.colNote.columnsShow, { n: 3, name: '氏名', show: '部署' })] })
  assert.equal(await count(p, '.lt-list__dup'), 0)
  clean(p, '匯入')
  log('匯入 Shift_JIS 的 CSV')

  // ── 3. 獎項：拿掉範例，自己加兩個（2 名、1 名） ──
  while (await count(p, '.lt-prize') > 2) {
    const n = await count(p, '.lt-prize')
    await p.click('.lt-prize:last-child .lt-prize__del')
    await p.waitFor('dialog.lt-confirm[open]')
    await p.click('dialog.lt-confirm[open] .lt-confirm__actions .b3d')
    await p.waitFor((k) => document.querySelectorAll('.lt-prize').length === k && !document.querySelector('dialog.lt-confirm[open]'), { args: [n - 1] })
  }
  await fill(p, '.lt-prize:nth-of-type(1) .lt-prize__name, .lt-prize:first-child .lt-prize__name', '3等')
  await fill(p, '.lt-prize:last-child .lt-prize__name', '1等')
  await fill(p, '.lt-prize:first-child input[inputmode=numeric]', '2')
  await fill(p, '.lt-prize:last-child input[inputmode=numeric]', '1')
  assert.deepEqual(await prizeNames(p), ['3等', '1等'])
  log('獎項')

  // ── 4. 開獎：抽、不在場重抽（不放回）、加碼獎、投影、結束 ──
  await p.click('.lt-home__start')
  await p.waitFor('.lt-host')
  await p.waitFor(() => document.activeElement?.id === 'lt-host-h')
  assert.equal(await text(p, '#lt-host-h'), M.host.label)
  await p.key(' ')
  await p.waitFor('.lt-host__name')
  const first = await text(p, '.lt-host__name')
  assert.ok(PEOPLE.includes(first), `抽出的是名單上的人：${first}`)
  await wording(p, '開獎台')
  await p.click('[data-lt-absent]')
  await p.waitFor('.lt-host__absent-menu')
  await p.evaluate(() => document.querySelectorAll('.lt-host__absent-menu input[type=radio]')[1].click())
  await p.click('.lt-host__absent-menu .b3d')
  await p.waitFor('.lt-host__win.is-absent')
  assert.ok((await text(p, '.lt-host__win.is-absent')).includes(first), '不在場的那位留著紀錄')
  await wording(p, '不在場重抽')
  // 加碼獎 1 名
  await p.evaluate(() => { document.querySelectorAll('[data-e2e]').forEach((e) => e.removeAttribute('data-e2e')) })
  await press(p, M.host.actions.bonus, { scope: '.lt-host' })
  await p.waitFor('dialog.lt-host-dialog[open]')
  await p.key('Enter')
  await p.waitFor(() => !document.querySelector('dialog.lt-host-dialog[open]'))
  assert.equal(await count(p, '.lt-host__order-item'), 3, '開獎順序多一個加碼獎')
  // 投影：P 打開、空白鍵揭曉、Esc 回來
  await p.click('#lt-host-h')
  await p.key('p')
  await p.waitFor('dialog.lt-stage[open] .lt-pj')
  assert.equal(await text(p, '.lt-pj__url'), 'casper.tw/lottery-tool/ja')
  await p.key(' ')
  await p.waitFor('.lt-pj.is-reveal .lt-pj__name')
  const pj = await p.evaluate(() => document.querySelector('.lt-pj').innerText)
  assert.ok(!/⟦|\{\w+\}|獎|轉|匯/.test(pj), `投影的字：${pj}`)
  assert.ok(await p.evaluate(() => { const n = document.querySelector('.lt-pj__name').getBoundingClientRect(); return n.left >= 0 && n.right <= innerWidth }), '名字沒有超出投影畫面')
  await p.key('Escape')
  await p.waitFor(() => !document.querySelector('dialog.lt-stage[open]'))
  // 一路按空白鍵：抽、換獎，最後一個獎（1等）抽滿時說明下一步，再按一次進結果
  await p.click('#lt-host-h')
  let last = ''
  for (let i = 0; i < 8 && (await count(p, '.lt-host')); i++) {
    last = await p.evaluate(() => document.querySelector('.lt-host').innerText)
    await p.key(' ')
    await new Promise((r) => setTimeout(r, 250))
  }
  assert.ok(last.includes(fmt(M.host.card.fullLast, { prize: '1等', n: 1 })), `最後一個獎抽滿的提示：${last}`)
  await p.waitFor(() => !document.querySelector('.lt-host'))
  await p.waitFor('.lt-res__tile')
  assert.equal(await count(p, '.lt-res__tile'), 3)
  /** 得獎名單的每一格：[獎名, 名字…]，不在場的加「（不在）」。小格子裡名字後面還有部門與標籤，只取名字 */
  const board = () => p.evaluate(() => [...document.querySelectorAll('.lt-res__tile')].map((t) => [t.querySelector('.lt-res__prize').textContent.trim(), ...[...t.querySelectorAll('.lt-res__chip, .lt-res__row')].map((r) => {
    const el = r.querySelector('.lt-res__name, s') ?? [...r.childNodes].find((n) => n.nodeType === 3 && n.textContent.trim())
    return `${el.textContent.trim()}${r.classList.contains('is-absent') ? '（不在）' : ''}`
  })]))
  const before = await board()
  const won = before.flatMap((t) => t.slice(1)).filter((n) => !n.endsWith('（不在）'))
  assert.deepEqual(await texts(p, '.lt-res__tile .lt-res__prize'), ['3等', M.session.prize.bonus, '1等'], '加碼獎排在目前獎項後面')
  assert.equal(won.length, 4)
  await wording(p, '得獎名單')
  clean(p, '開獎')
  log(`開獎：${won.length} 位`)

  // ── 5. CSV：日文欄名、BOM、不在場的紀錄、沒有人得兩次 ──
  await p.click('.lt-res__btns button:nth-of-type(2)')
  const [csvName] = await browser.downloaded({ count: 1 })
  const csv = readFileSync(join(browser.downloadDir, csvName), 'utf8')
  assert.equal(csv.charCodeAt(0), 0xfeff, 'CSV 開頭有 BOM，Excel 才不會亂碼')
  const rows = csv.slice(1).trim().split(/\r?\n/).map((l) => l.split(','))
  const C = M.session.csv
  assert.ok([C.prize, C.name, C.time, C.status].every((h) => rows[0].includes(h)), `欄名：${rows[0]}`)
  const at = (h) => rows[0].indexOf(h)
  const winners = rows.slice(1).filter((r) => r[at(C.status)] === C.won).map((r) => r[at(C.name)])
  assert.equal(winners.length, 4, '3等 2 名、加碼 1 名、1等 1 名')
  assert.equal(new Set(winners).size, winners.length, '沒有人得兩次')
  assert.deepEqual([...winners].sort(), [...won].sort(), 'CSV 跟畫面上的得獎名單是同一批人')
  const perPrize = (n) => rows.slice(1).filter((r) => r[at(C.status)] === C.won && r[at(C.prize)] === n).length
  assert.deepEqual([perPrize('3等'), perPrize(M.session.prize.bonus), perPrize('1等')], [2, 1, 1], '每個獎的名額')
  assert.ok(!winners.includes(first), '不放回的那位沒有再抽到')
  assert.equal(rows.slice(1).filter((r) => r[at(C.status)] !== C.won).length, 1, '不在場的紀錄也在')
  await p.evaluate(() => { navigator.clipboard.writeText = (t) => { window.__copied = t; return Promise.resolve() }; return true })
  await p.click('.lt-res__btns button:nth-of-type(1)')
  await p.waitFor(() => !!window.__copied)
  const copied = await p.evaluate(() => window.__copied)
  assert.ok(winners.every((w) => copied.includes(w)) && copied.includes('1等'), `複製的文字：${copied}`)
  assert.ok(!/獎|⟦|\{/.test(copied))
  log('CSV 與複製')

  // ── 6. 重新整理還在；另存一份、清除進度、載回來 ──
  await p.waitFor((k) => { const s = localStorage.getItem(k) ?? ''; return s.includes('参加者F') && s.includes('absent') }, { args: [KEY] })
  await p.goto(HOME)
  await p.waitFor('.lt-res__tile')
  assert.equal(await text(p, '.lt-list .lt-pill'), fmt(M.list.count, { n: 6 }))
  assert.equal(await text(p, '.lt-home__restored-text'), M.draw.restored)
  assert.deepEqual(await board(), before, '重新整理後得獎名單與不在場的紀錄都還在')
  await p.evaluate(() => { document.querySelector('.lt-opts').open = true; return true })
  await press(p, TOOL.saves.open, { scope: '.lt-opts__save' })
  await p.waitFor('dialog.lt-saves[open] [data-save-name]')
  await fill(p, '[data-save-name]', '歓送迎会')
  await press(p, TOOL.saves.add, { scope: 'dialog.lt-saves[open]' })
  await p.waitFor(() => !document.querySelector('dialog.lt-saves[open]')) // 存好會自己關
  assert.equal(await text(p, '.lt-opts__save .lt-savebar__status'), fmt(TOOL.saves.saved, { name: '歓送迎会' }))
  await p.click('.lt-opts__save .lt-savebar__clear')
  await p.waitFor('dialog[open] .lt-saves__danger')
  await p.click('dialog[open] .lt-saves__danger')
  await p.waitFor(() => !document.querySelector('.lt-res__tile'))
  assert.match(await text(p, '.lt-list .lt-pill'), /128/, '清除後回到範例')
  await press(p, TOOL.saves.open, { scope: '.lt-opts__save' })
  await p.waitFor('dialog.lt-saves[open] .lt-saves__item')
  assert.equal(await text(p, 'dialog.lt-saves[open] .lt-saves__h'), fmt(TOOL.saves.count.$plural.other, { n: 1 }))
  await p.click('dialog.lt-saves[open] [data-save-act="load"]')
  await p.waitFor(() => !document.querySelector('dialog.lt-saves[open]') || !!document.querySelector('[data-save-ask="yes"]'))
  if (await count(p, '[data-save-ask="yes"]')) await p.click('[data-save-ask="yes"]')
  await p.waitFor((s) => document.querySelector('.lt-list .lt-pill')?.textContent.trim() === s, { args: [fmt(M.list.count, { n: 6 })] })
  await p.waitFor('.lt-res__tile')
  assert.deepEqual(await board(), before, '載回來的得獎名單一樣')
  clean(p, '保存')
  log('自動保存、另存、清除、載入')
  await p.close()

  // ── 7. 數字抽選：錯誤、〜 與全形數字、真的抽 ──
  const n = await fresh({ width: 1280, height: 900, reducedMotion: true })
  await n.click('.lt-modes__tab[data-mode="numbers"]') // 從分頁點進去，不是直接開網址
  await n.waitFor('.lt-nums')
  await n.waitFor(() => document.querySelector('.lt-modes__tab[aria-current]')?.dataset.mode === 'numbers')
  assert.equal(await text(n, '.lt-modes__tab[aria-current]'), TOOL.modes.numbers)
  const nums = '.lt-nums__input'
  await n.evaluate((s) => { const [a, b] = document.querySelectorAll(s); const set = (el, v) => { el.value = v; el.dispatchEvent(new Event('input', { bubbles: true })) }; set(a, '10'); set(b, '1'); return true }, nums)
  await n.waitFor((s) => document.querySelector('.lt-nums__error')?.textContent.trim() === s, { args: [M.numbers.errors.order] })
  await n.evaluate((s) => { const [a, b] = document.querySelectorAll(s); const set = (el, v) => { el.value = v; el.dispatchEvent(new Event('input', { bubbles: true })) }; set(a, '1'); set(b, '10'); return true }, nums)
  await fill(n, '.lt-nums input[type=text]', '１、3〜9')
  await n.waitFor((s) => document.querySelector('.lt-nums__count')?.textContent.trim() === s, { args: [fmt(M.numbers.count, { n: 2 })] })
  while (await count(n, '.lt-prize')) {
    const k = await count(n, '.lt-prize')
    if (await count(n, '.lt-prizes__clear')) { await n.click('.lt-prizes__clear'); await n.waitFor(() => !document.querySelector('.lt-prize')); break }
    await n.click('.lt-prize:last-child .lt-prize__del')
    await n.waitFor('dialog.lt-confirm[open]')
    await n.click('dialog.lt-confirm[open] .lt-confirm__actions .b3d')
    await n.waitFor((x) => document.querySelectorAll('.lt-prize').length < x && !document.querySelector('dialog.lt-confirm[open]'), { args: [k] })
  }
  await n.click('.lt-home__start')
  await n.waitFor('.lt-host')
  await n.waitFor(() => document.activeElement?.id === 'lt-host-h')
  const got = []
  for (let i = 0; i < 2; i++) {
    await n.key(' ')
    await n.waitFor((k) => document.querySelectorAll('.lt-host__winlist .lt-host__win').length === k, { args: [i + 1] })
    got.push(await text(n, '.lt-host__name'))
  }
  assert.deepEqual([...got].sort((a, b) => a - b), ['2', '10'], '只剩 2 與 10 可以抽，不重複')
  await n.waitFor((s) => document.querySelector('.lt-host__short')?.textContent.trim() === s, { args: [M.host.short.empty.number] })
  await n.key(' ')
  await new Promise((r) => setTimeout(r, 250))
  assert.ok(await count(n, '.lt-host__winlist .lt-host__win') <= 2, '號碼抽完就不能再抽')
  await wording(n, '號碼抽完')
  clean(n, '號碼')
  // 分頁的連結是正式網址，本機點下去會離開測試站：比對位址，真的點過去在線上驗收做
  const tabHref = (q, mode) => q.evaluate((m) => new URL(document.querySelector(`.lt-modes__tab[data-mode="${m}"]`).href).pathname, mode)
  assert.equal(await tabHref(n, 'wheel'), '/lottery-tool/ja/wheel/')
  await n.goto('/lottery-tool/ja/wheel/')
  await n.waitFor('.lt-modes__tab[aria-current][data-mode="wheel"]')
  assert.equal(await tabHref(n, 'list'), HOME)
  assert.equal(await tabHref(n, 'numbers'), HOME)
  log('數字抽選、分頁連結')

  // ── 7b. 日文名單容易認錯的寫法：欄名有括號、有人就叫「かな」、員工編號在第一欄。抽兩位，抽到的是名字 ──
  const h = await fresh({ width: 1280, height: 900, reducedMotion: true })
  await fill(h, '.lt-list__text', '社員番号,氏名（漢字）,所属部署\n001,かな,営業部\n002,佐藤花子,総務部')
  await h.waitFor((s) => document.querySelector('.lt-list .lt-pill')?.textContent.trim() === s, { args: [fmt(M.list.count, { n: 2 })] })
  await h.click('.lt-home__start')
  await h.waitFor('.lt-host')
  await h.waitFor(() => document.activeElement?.id === 'lt-host-h')
  const drawn = []
  for (let i = 0; i < 2; i++) {
    await h.key(' ')
    await h.waitFor((k) => document.querySelectorAll('.lt-host__winlist .lt-host__win').length === k, { args: [i + 1] })
    drawn.push(await text(h, '.lt-host__name'))
  }
  assert.deepEqual(drawn.sort(), ['かな', '佐藤花子'])
  await fill(h, '.lt-list__text', 'かな,営業部\n佐藤花子,総務部')
  assert.equal(await text(h, '.lt-list .lt-pill'), fmt(M.list.count, { n: 2 }), '第一列是人就不當表頭')
  clean(h, '名單的寫法')
  await h.close()
  await n.close()
  log('容易認錯的名單')

  // ── 8. 手機：打名單、三個分頁、開獎列、結果（觸控） ──
  for (const [width, height] of [[390, 844], [360, 640]]) {
    const m = await fresh({ width, height, mobile: true, scale: 2, reducedMotion: true })
    await noOverflow(m, `${width}px 名單`)
    assert.deepEqual((await texts(m, '.lt-home__tab > span:first-child')), [M.draw.tabs.list, M.draw.tabs.prizes, M.draw.tabs.results])
    await fill(m, '.lt-list__text', '名前\n参加者A\n参加者B\n参加者C')
    await m.waitFor((s) => document.querySelector('.lt-list .lt-pill')?.textContent.trim() === s, { args: [fmt(M.list.count, { n: 3 })] })
    await m.tap('.lt-home__tab:nth-child(2)')
    await m.waitFor(() => document.querySelector('.lt-home__tab:nth-child(2)').getAttribute('aria-selected') === 'true')
    await noOverflow(m, `${width}px 獎項`)
    assert.ok(await visible(m, '.lt-prize__namebtn'))
    await wording(m, `${width}px 獎項`)
    await m.tap('.lt-bar__btn')
    await m.waitFor('.lt-host')
    await m.tap('.lt-host__draw')
    await m.waitFor('.lt-host__name')
    assert.ok(['参加者A', '参加者B', '参加者C'].includes(await text(m, '.lt-host__name')))
    await noOverflow(m, `${width}px 開獎台`)
    const cut = await m.evaluate(() => [...document.querySelectorAll('.lt-host button')].filter((b) => b.getClientRects().length && b.scrollWidth > b.clientWidth + 1).map((b) => b.textContent.trim()))
    assert.deepEqual(cut, [], `${width}px：按鈕的字被切掉`)
    await m.tap('[data-lt-host-projector]')
    await m.waitFor('dialog.lt-stage[open] .lt-pj.is-portrait')
    await m.tap('.lt-pj__key')
    await m.waitFor('.lt-pj.is-reveal')
    await m.tap('.lt-pj__close')
    await m.waitFor(() => !document.querySelector('dialog.lt-stage[open]'))
    await press(m, M.host.end, { scope: '.lt-host', tap: true })
    await m.waitFor(() => !document.querySelector('.lt-host') && !!document.querySelector('.lt-res__tile'))
    assert.equal(await count(m, '.lt-home__tab[aria-selected=true]'), 1)
    assert.ok(await visible(m, '.lt-res__tile'), '結束後手機停在結果')
    await noOverflow(m, `${width}px 結果`)
    clean(m, `${width}px`)
    await m.close()
    log(`手機 ${width}px 走完一輪`)
  }

  // ── 9. 有動畫的一次：名字先滾動，停下來才出現 ──
  const a = await fresh({ width: 1280, height: 900 })
  await a.click('.lt-home__start')
  await a.waitFor('.lt-host')
  await a.waitFor(() => document.activeElement?.id === 'lt-host-h')
  await a.key(' ')
  await a.waitFor('.lt-host__reveal .lt-reel')
  assert.equal(await count(a, '.lt-host__winlist .lt-host__win'), 0)
  await a.waitFor('.lt-host__reveal.is-landed .lt-host__name', { timeout: 8000 })
  assert.match(await text(a, '.lt-host__name'), like(TOOL.sample.person))
  clean(a, '動畫')

  // ── 10. 語言選單：首頁三語互連；日文沒有的頁連到日文首頁 ──
  const langs = (q) => q.evaluate(() => Object.fromEntries([...document.querySelectorAll('header [data-cs-lang] a')].map((x) => [x.lang, [new URL(x.href).pathname, x.hasAttribute('data-fallback')]])))
  const menu = await langs(a)
  assert.deepEqual(menu['zh-Hant-TW'] ?? menu['zh-TW'] ?? menu['zh-Hant'], ['/lottery-tool/', false])
  assert.deepEqual(menu.en, ['/lottery-tool/en/', false])
  for (const [path, want] of [['/lottery-tool/', ['/lottery-tool/ja/', false]], ['/lottery-tool/wheel/', ['/lottery-tool/ja/wheel/', false]], ['/lottery-tool/en/wheel/', ['/lottery-tool/ja/wheel/', false]], ['/lottery-tool/teams/', ['/lottery-tool/ja/', true]], ['/lottery-tool/yes-or-no-wheel/', ['/lottery-tool/ja/', true]]]) {
    await a.goto(path)
    assert.deepEqual((await langs(a)).ja, want, path)
  }
  clean(a, '語言選單')
  await a.close()
  log('動畫、語言選單')
}
