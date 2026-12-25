// 5,000 人名單，投影 1920 × 1080（有動畫）：主持台一次揭曉 200 位、投影揭曉 50 位、名字不被切掉。
// 先 npm run build；本機跑 node scripts/e2e.mjs biglist-projector。
import { HOME, KEY, bigList, recorder, setQuotas, setValue, sleep } from './biglist.mjs'

export default async ({ browser, assert, log }) => {
  const { shot, note, timed } = recorder(assert, log)
  const list = bigList()

  // ── 投影 1920 × 1080，有動畫：一次 200 位、一次一位 ───────────────
  const s = await browser.newPage({ width: 1920, height: 1080 })
  await s.goto(HOME)
  await s.evaluate((k) => localStorage.removeItem(k), KEY)
  await s.goto(HOME)
  await setValue(s, '.lt-list__text', list)
  await setQuotas(s, [200, 50, 10, 3, 1])
  await setValue(s, '.lt-opts__batch select', 'all')
  await s.click('.lt-home__start')
  await s.waitFor('.lt-host')
  // 主持台的揭曉動畫：200 個名字同時滾，畫面不能停住
  await s.evaluate(() => {
    window.__gaps = []
    let last = performance.now()
    const tick = (now) => { window.__gaps.push(now - last); last = now; window.__raf = requestAnimationFrame(tick) }
    window.__raf = requestAnimationFrame(tick)
  })
  await timed('主持台揭曉 200 位（含動畫）', 9000, async () => {
    await s.key(' ')
    await s.waitFor('.lt-host__reveal.is-landed', { timeout: 15000 })
  })
  const gap = await s.evaluate(() => { cancelAnimationFrame(window.__raf); return Math.round(Math.max(...window.__gaps.slice(2))) })
  note(`揭曉時最長一格 ${gap}ms`)
  assert.ok(gap < 1200, `揭曉時畫面停住 ${gap}ms`)
  await shot(s, '4-host-200')
  await s.click('#lt-host-h')
  await s.key('p')
  await s.waitFor(() => !!document.querySelector('dialog.lt-stage[open] .lt-pj'))
  await shot(s, '5-projector-200')
  await s.key(' ')
  await s.waitFor('.lt-pj.is-waiting')
  await shot(s, '6-projector-waiting')
  await sleep(550) // 剛換獎的半秒內不收（連按兩下不會多抽）
  await s.key(' ')
  await s.waitFor('.lt-pj .lt-reel')
  await sleep(900)
  await shot(s, '7-projector-rolling-50')
  await s.waitFor('.lt-pj__hero-text.is-landed', { timeout: 10000 })
  await shot(s, '8-projector-50')
  const cut = await s.evaluate(() => Array.from(document.querySelectorAll('.lt-pj__cell-name, .lt-pj__h, .lt-pj__title')).filter((el) => {
    const r = el.getBoundingClientRect()
    return r.right > innerWidth + 1 || r.left < -1 || el.scrollWidth > el.clientWidth + 2
  }).length)
  assert.equal(cut, 0, '投影上的名字沒有被切掉')
  await s.key('Escape')
  await s.waitFor(() => !document.querySelector('dialog.lt-stage[open]'))
  assert.deepEqual(s.problems(), [])
  log('投影 1920 × 1080：200 位、50 位')
  await s.close()
}
