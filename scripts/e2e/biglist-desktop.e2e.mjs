// 5,000 人名單，桌機 1280 × 900：貼上、一次抽一個獎的全部名額、抽到一半重新整理、結果、匯出 CSV、人人有獎。
// 先 npm run build；本機跑 node scripts/e2e.mjs biglist-desktop。
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { HOME, bigList, press, recorder, saved, setQuotas, setValue, sleep, text, unique, waitSaved } from './biglist.mjs'

export default async ({ browser, assert, log }) => {
  const { shot, note, timed } = recorder(assert, log)
  const list = bigList()

  // ── 桌機：貼上 5,000 人 ────────────────────────────────────────────
  const p = await browser.newPage({ width: 1280, height: 900, reducedMotion: true })
  await p.goto(HOME)
  await p.click('.lt-list__end')
  await p.waitFor(() => document.querySelector('.lt-list__text')?.value === '')
  await p.evaluate(() => document.querySelector('.lt-list__text').focus())
  await timed('貼上 5,000 人', 1500, async () => {
    await p.paste(list)
    await p.waitFor(() => /5,000/.test(document.querySelector('.lt-list .lt-pill')?.textContent ?? ''))
  })
  assert.match(await text(p, '.lt-list__dup'), /100 組同名/, '同名提醒：100 組')
  assert.match(await text(p, '.lt-list__colnote'), /姓名/, '表頭不算在名單裡')
  await shot(p, '1-desktop-pasted')
  // 名單裡再打一個字也不能卡
  await timed('在 5,000 人的名單後面再加一位', 1500, async () => {
    await p.paste('\n加一位\t部門 1\tE99999')
    await p.waitFor(() => /5,001/.test(document.querySelector('.lt-list .lt-pill')?.textContent ?? ''))
  })
  await setValue(p, '.lt-list__text', list)
  await p.waitFor(() => /5,000/.test(document.querySelector('.lt-list .lt-pill')?.textContent ?? ''))
  log('貼上 5,000 人：人數、空白行、表頭、同名提醒')

  // ── 一次抽一個獎的全部名額，抽到一半重新整理，再抽完 ───────────────
  const quotas = [200, 50, 10, 3, 1]
  await setQuotas(p, quotas)
  await setValue(p, '.lt-opts__batch select', 'all')
  await p.click('.lt-home__start')
  await p.waitFor('.lt-host')
  await timed('一次抽出 200 位', 3000, async () => {
    await p.key(' ')
    await p.waitFor(() => document.querySelectorAll('.lt-host__winlist .lt-host__win').length === 200)
  })
  await shot(p, '2-desktop-200')
  await p.key(' ') // 這個獎滿了：換下一個
  await p.waitFor(() => /第 2 項/.test(document.querySelector('.lt-host__summary')?.textContent ?? ''))
  await sleep(550) // 剛換獎的半秒內不收（連按兩下不會多抽）
  await p.key(' ')
  await p.waitFor(() => document.querySelectorAll('.lt-host__winlist .lt-host__win').length === 50)
  await waitSaved(p, 250)
  const before = await saved(p)
  assert.equal(unique(before.records), 250, '250 位都是不同的人')
  await timed('抽到一半重新整理', 5000, async () => {
    await p.goto(HOME)
    await p.waitFor('.lt-home__restored')
  })
  await press(p, '.lt-home', '繼續開獎')
  await p.waitFor('.lt-host')
  assert.match(await text(p, '.lt-host__summary'), /第 2 項.*50／50.*4,750/s, '還原後的獎項、名額、剩下人數')
  for (const n of quotas.slice(2)) {
    await p.key(' ')
    await sleep(550)
    await p.key(' ')
    await p.waitFor((want) => document.querySelectorAll('.lt-host__winlist .lt-host__win').length === want, { args: [n] })
  }
  await waitSaved(p, 264)
  const after = await saved(p)
  assert.equal(unique(after.records), 264, '重新整理前後加起來 264 位，沒有人重複')
  assert.deepEqual(after.records.slice(0, 250), before.records, '重新整理前的得獎者一個都沒變')
  log('一次抽 200、50、10、3、1 名，抽到一半重新整理，沒有人重複')

  // ── 結果頁與匯出 ──────────────────────────────────────────────────
  await press(p, '.lt-host', '結束並看結果')
  await p.waitFor(() => !document.querySelector('.lt-host') && !!document.querySelector('.lt-res__tile'))
  await shot(p, '3-desktop-results')
  await timed('匯出 CSV', 3000, async () => {
    await p.click('.lt-res__btns button:nth-of-type(2)')
    await browser.downloaded({ count: 1 })
  })
  const [csvName] = await browser.downloaded({ count: 1 })
  const csv = readFileSync(join(browser.downloadDir, csvName), 'utf8')
  assert.equal(csv.charCodeAt(0), 0xfeff, 'CSV 開頭有 BOM，Excel 打開不會變亂碼')
  const rows = csv.slice(1).trim().split(/\r\n/)
  assert.equal(rows.length, 265, '表頭加 264 位')
  assert.match(rows[0], /姓名.*部門.*員編/)
  assert.equal(new Set(rows.slice(1).map((r) => /E\d{5}/.exec(r)?.[0])).size, 264, 'CSV 裡的員編都不重複')
  log('匯出得獎名單')

  // ── 人人有獎：5 個獎各 999 名，進度要存得進去 ─────────────────────
  await setQuotas(p, [999, 999, 999, 999, 999])
  await p.click('.lt-home__start')
  await p.waitFor('dialog.lt-confirm[open]')
  await p.click('dialog.lt-confirm[open] .lt-confirm__actions .b3d')
  await p.waitFor('.lt-host')
  for (let i = 1; i <= 5; i++) {
    await timed(`人人有獎第 ${i} 個獎 999 位`, 6000, async () => {
      await p.key(' ')
      await p.waitFor(() => document.querySelectorAll('.lt-host__winlist .lt-host__win').length === 999, { timeout: 15000 })
    })
    if (i < 5) {
      await p.key(' ')
      await p.waitFor((want) => (document.querySelector('.lt-host__summary')?.textContent ?? '').includes(`第 ${want} 項`), { args: [i + 1] })
      await sleep(550)
    }
  }
  await waitSaved(p, 4995)
  const all = await saved(p)
  assert.equal(unique(all.records), 4995, '4,995 位都不重複')
  // Safari 的上限是 5 MB（250 萬個字元），留一點給其他頁的存檔
  assert.ok(all.chars < 2_400_000, `存檔 ${all.chars} 字元，Safari 存不下`)
  note(`人人有獎的存檔 ${(all.chars / 1e6).toFixed(2)}M 字元`)
  await timed('人人有獎重新整理', 6000, async () => {
    await p.goto(HOME)
    await p.waitFor('.lt-home__restored')
  })
  await press(p, '.lt-home', '繼續開獎')
  await p.waitFor('.lt-host')
  // 重新整理之後還能撤銷：最後一個獎的 999 位收回去
  await p.click('#lt-host-h')
  await p.key('z')
  await p.waitFor('.lt-confirm[open]')
  assert.match(await p.evaluate(() => document.querySelector('.lt-confirm[open]').textContent), /等 999 筆/)
  await p.click('.lt-confirm[open] .lt-confirm__danger')
  await p.waitFor(() => document.querySelectorAll('.lt-host__winlist .lt-host__win').length === 0)
  await waitSaved(p, 3996)
  assert.deepEqual((await saved(p)).records, all.records.slice(0, 3996), '撤銷後回到前四個獎，其他得獎者不變')
  assert.deepEqual(p.problems(), [], '沒有 console 錯誤')
  log('人人有獎 4,995 位：存得進去、重新整理還在、還能撤銷')
  await p.close()
}
