// 5,000 人名單，手機 375 × 667、CPU 放慢 4 倍：匯入 CSV、一次一位、重新整理、匯出。
// 先 npm run build；本機跑 node scripts/e2e.mjs biglist-phone。
import { writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { HOME, KEY, bigList, press, recorder, saved, unique, waitSaved } from './biglist.mjs'

/** 打開主持台會平滑捲動，捲完再點，不然會點在捲動前的位置 */
const settled = (p) => p.evaluate(async () => {
  let y = NaN
  for (let same = 0; same < 6;) {
    await new Promise((r) => requestAnimationFrame(r))
    same = window.scrollY === y ? same + 1 : 0
    y = window.scrollY
  }
  return true
})

export default async ({ browser, assert, log }) => {
  const { shot, timed } = recorder(assert, log)
  const list = bigList()

  // ── 手機 375 × 667（CPU 放慢 4 倍）：匯入檔案、一次一位、一次全部、重新整理、匯出 ──
  const m = await browser.newPage({ width: 375, height: 667, mobile: true, scale: 2 })
  await m.goto(HOME)
  await m.evaluate((k) => localStorage.removeItem(k), KEY)
  await m.goto(HOME)
  await m.send('Emulation.setCPUThrottlingRate', { rate: 4 })
  const file = join(browser.downloadDir, '..', `cs-e2e-biglist-${process.pid}.csv`)
  writeFileSync(file, `﻿${list.replaceAll('\t', ',')}`)
  await timed('手機匯入 5,000 人的 CSV', 8000, async () => {
    await m.setFiles('.lt-list__files input[type=file]', [file])
    await m.waitFor(() => /5,000/.test(document.querySelector('.lt-list .lt-pill')?.textContent ?? ''))
  })
  await shot(m, '9-phone-imported')
  await m.tap('.lt-bar__btn')
  await m.waitFor('.lt-host')
  await settled(m)
  await timed('手機抽一位（含動畫）', 9000, async () => {
    await m.tap('.lt-host__draw')
    await m.waitFor('.lt-host__reveal.is-landed .lt-host__name', { timeout: 12000 })
  })
  await shot(m, '10-phone-one')
  await waitSaved(m, 1)
  const one = await saved(m)
  await m.goto(HOME)
  await m.waitFor('.lt-home__restored')
  await m.tap('.lt-bar__btn')
  await m.waitFor('.lt-host')
  await settled(m)
  await m.tap('.lt-host__draw')
  await m.waitFor('.lt-host__reveal.is-landed .lt-host__name', { timeout: 12000 })
  await waitSaved(m, 2)
  const two = await saved(m)
  assert.deepEqual(two.records[0], one.records[0], '手機重新整理後第一位還在')
  assert.equal(unique(two.records), 2)
  const over = await m.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
  assert.ok(over <= 0, `手機不會左右捲動（多了 ${over}px）`)
  await press(m, '.lt-host', '結束並看結果')
  await m.waitFor(() => !document.querySelector('.lt-host') && !!document.querySelector('.lt-res__tile'))
  await shot(m, '11-phone-results')
  await settled(m)
  await m.tap('.lt-res__btns button:nth-of-type(2)')
  await browser.downloaded({ count: 1 })
  assert.deepEqual(m.problems(), [])
  log('手機：匯入、抽、重新整理、匯出')
  await m.close()
}
