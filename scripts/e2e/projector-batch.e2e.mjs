// 投影畫面一次抽好幾位的版面：2 到 200 位，1920 × 1080、1280 × 720、1024 × 768（4:3 的舊投影機）、手機直放 375 × 667、橫放 844 × 390。
// 每一格都要：不蓋到頁首、頁尾、下方的得獎者，格子之間不重疊，名字沒被切掉、不壓在序號上；超過一頁會換頁，每個人都看得到。
// 先 npm run build；本機跑 node scripts/e2e.mjs projector-batch。SHOTS=/絕對路徑 會存截圖。
import { join } from 'node:path'
import { HOME, KEY, press } from './biglist.mjs'

const COUNTS = [2, 3, 4, 6, 8, 10, 12, 20, 30, 40, 50, 200]
const SIZES = [{ width: 1920, height: 1080 }, { width: 1280, height: 720 }, { width: 1024, height: 768 }, { width: 375, height: 667, mobile: true, scale: 2 }, { width: 844, height: 390, mobile: true, scale: 2 }]
const A = '甲乙丙丁戊己庚辛壬癸'
const B = '子丑寅卯辰巳午未申酉戌亥'
/** 三個字的假名字（一般中文名字的寬度），每 7 個有一個是英文長名字、每 13 個有一個是 32 個字的顯示名稱 */
const nameOf = (i) => (i % 13 === 12 ? `測試用很長的顯示名稱${A}${B}${i}`.padEnd(32, '長') : i % 7 === 6 ? `Test User Number${i}` : A[i % 10] + B[Math.floor(i / 10) % 12] + B[Math.floor(i / 120) % 12])

/** kind：mixed 混著、long 全部都是 32 個字的長名字（得獎者是隨機的，只混著測不一定抽得到長的） */
export const seed = (counts, kind = 'mixed', title = '年終抽獎') => ({
  v: 1, savedAt: new Date().toISOString(),
  data: {
    setup: {
      title, listText: ['姓名,部門', ...Array.from({ length: 900 }, (_, i) => `${nameOf(kind === 'long' ? i * 13 + 12 : i)},業務${(i % 9) + 1}部`)].join('\n'),
      prizes: counts.map((n, i) => ({ id: `p${i + 1}`, name: `獎項 ${n}`, quota: n, color: ['green', 'cyan', 'indigo', 'orange', 'pink'][i % 5] })),
      options: { noRepeat: true, absentExcluded: false, batch: 'all' },
    },
    event: null,
  },
})

/** 畫面上的問題：重疊、超出、切掉 */
const check = () => {
  const out = []
  const box = (el) => el.getBoundingClientRect()
  const hit = (a, b) => a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1
  /** 字占的範圍：左右照字（元素的框可能比字寬），上下照行高（字型自己的上下留白比行高大，會誤判成重疊） */
  const ink = (el) => { const r = document.createRange(); r.selectNodeContents(el); const x = r.getBoundingClientRect(); const y = box(el); return { left: x.left, right: x.right, top: y.top, bottom: y.bottom } }
  const cells = [...document.querySelectorAll('.lt-pj__cell')]
  const fixed = ['.lt-pj__title', '.lt-pj__h', '.lt-pj__progress', '.lt-pj__congrats', '.lt-pj__bottom', '.lt-pj__foot', '.lt-pj__pager', '.lt-pj__close'].map((s) => [s, document.querySelector(s)]).filter(([, el]) => el)
  cells.forEach((c, i) => {
    const r = box(c)
    if (r.left < 0 || r.right > innerWidth || r.top < 0 || r.bottom > innerHeight) out.push(`第 ${i + 1} 格超出畫面`)
    for (const [s, el] of fixed) if (hit(r, box(el))) out.push(`第 ${i + 1} 格蓋到 ${s}`)
    for (const d of cells.slice(i + 1)) if (hit(r, box(d))) out.push(`第 ${i + 1} 格跟別格重疊`)
    const name = ink(c.querySelector('.lt-pj__cell-name'))
    if (name.left < r.left || name.right > r.right || name.top < r.top - 1 || name.bottom > r.bottom + 1) out.push(`「${c.querySelector('.lt-pj__cell-name').textContent}」超出格子`)
    if (hit(name, ink(c.querySelector('.lt-pj__cell-slot')))) out.push(`「${c.querySelector('.lt-pj__cell-name').textContent}」壓到序號`)
    const ex = c.querySelector('.lt-pj__cell-extra')
    if (ex && (ink(ex).bottom > r.bottom + 1 || hit(name, ink(ex)))) out.push(`第 ${i + 1} 格的部門放不下`)
  })
  return { n: cells.length, problems: [...new Set(out)].slice(0, 8), font: cells.length ? Math.round(parseFloat(getComputedStyle(cells[0].querySelector('.lt-pj__cell-name')).fontSize)) : 0 }
}

export default async ({ browser, assert, log }) => {
  const shots = process.env.SHOTS
  const failures = []
  await Promise.all(SIZES.map(async (size) => { for (const kind of ['mixed', 'long']) {
    const tag = `${size.width}x${size.height}${kind === 'long' ? ' 長名字' : ''}`
    const p = await browser.newPage({ ...size, reducedMotion: true, isolated: true })
    await p.goto('/lottery-tool/wheel/')
    await p.evaluate((k, v) => localStorage.setItem(k, JSON.stringify(v)), `${KEY}`, seed(COUNTS, kind))
    await p.goto(HOME)
    await p.waitFor(() => document.querySelectorAll('.lt-prize').length === 12)
    await press(p, '.lt-home', '開始抽獎')
    await p.waitFor('.lt-host')
    await p.evaluate(() => document.querySelector('[data-lt-host-projector]').click())
    await p.waitFor(() => !!document.querySelector('dialog.lt-stage[open] .lt-pj'))
    const fonts = []
    for (const k of COUNTS) {
      await p.key(' ')
      await p.waitFor((n) => document.querySelector('.lt-pj.is-reveal') && document.querySelector('.lt-pj__congrats')?.textContent.includes(String(n)), { args: [k] })
      await p.waitFor(() => document.querySelectorAll('.lt-pj__cell').length > 0)
      const r = await p.evaluate(check)
      fonts.push(`${k} 位 ${r.font}px`)
      if (r.problems.length) failures.push(`${tag} ${k} 位：${r.problems.join('；')}`)
      if (shots) await p.screenshot(join(shots, `pj-${tag.replace(' 長名字', '-long')}-${String(k).padStart(3, '0')}.png`))
      if (k === 200) {
        // 換頁：右鍵一頁一頁翻，200 位每個人都出現過一次
        const seen = new Set()
        const bad = []
        const slots = () => p.evaluate(() => [...document.querySelectorAll('.lt-pj__cell-slot')].map((el) => Number(el.textContent)))
        for (let i = 0; i < 40 && seen.size < 200; i++) {
          for (const n of await slots()) seen.add(n)
          bad.push(...(await p.evaluate(check)).problems)
          const before = await p.evaluate(() => document.querySelector('.lt-pj__page').textContent)
          await p.key('ArrowRight')
          await p.waitFor((t) => document.querySelector('.lt-pj__page').textContent !== t, { args: [before] })
        }
        assert.equal(seen.size, 200, `${tag}：翻完每一頁，200 位都看得到`)
        if (bad.length) failures.push(`${tag} 200 位的其他頁：${[...new Set(bad)].slice(0, 6).join('；')}`)
      }
      await p.key(' ')
      await p.waitFor(() => !document.querySelector('.lt-pj.is-reveal'))
      await new Promise((r) => setTimeout(r, 550)) // 剛換獎的半秒內不收（連按兩下不會多抽）
    }
    assert.deepEqual(p.problems(), [])
    log(`${tag}：${fonts.join('、')}`)
    await p.close()
  } }))
  assert.deepEqual(failures, [], '版面沒有重疊或切掉')

  // 有動畫：滾動時就不能蓋到別的東西；停下來之後 6 秒自動換頁，按換頁鈕就停在那一頁
  const m = await browser.newPage({ width: 1920, height: 1080, isolated: true })
  await m.goto('/lottery-tool/wheel/')
  await m.evaluate((k, v) => localStorage.setItem(k, JSON.stringify(v)), KEY, seed([100, 40]))
  await m.goto(HOME)
  await press(m, '.lt-home', '投影模式')
  await m.waitFor(() => !!document.querySelector('dialog.lt-stage[open] .lt-pj'))
  await m.key(' ')
  await m.waitFor('.lt-pj__batch .lt-reel')
  assert.match(await m.evaluate(() => document.querySelector('.lt-pj__pager').textContent), /還有 60 位/)
  const rolling = await m.evaluate(() => {
    const box = (el) => el.getBoundingClientRect()
    const hit = (a, b) => a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1
    const cells = [...document.querySelectorAll('.lt-pj__cell')]
    const out = []
    cells.forEach((c, i) => {
      const reel = box(c.querySelector('.lt-reel'))
      if (reel.top < box(c).top - 1 || reel.bottom > box(c).bottom + 1) out.push(`第 ${i + 1} 格的滾動條超出格子`)
      if (hit(reel, box(c.querySelector('.lt-pj__cell-slot')))) out.push(`第 ${i + 1} 格的滾動條壓到序號`)
      for (const s of ['.lt-pj__h', '.lt-pj__congrats', '.lt-pj__pager', '.lt-pj__foot']) if (hit(box(c), box(document.querySelector(s)))) out.push(`第 ${i + 1} 格蓋到 ${s}`)
    })
    return out
  })
  assert.deepEqual(rolling, [], '滾動時也不重疊')
  if (shots) await m.screenshot(join(shots, 'pj-rolling-100.png'))
  await m.waitFor('.lt-pj__hero-text.is-landed .lt-pj__page', { timeout: 10000 })
  assert.match(await m.evaluate(() => document.querySelector('.lt-pj__page').textContent), /1–40 \/ 100/)
  await m.waitFor(() => /41–80 \/ 100/.test(document.querySelector('.lt-pj__page').textContent), { timeout: 9000 })
  await m.click('.lt-pj__page')
  await m.waitFor(() => /81–100 \/ 100/.test(document.querySelector('.lt-pj__page').textContent))
  await new Promise((r) => setTimeout(r, 6500))
  assert.match(await m.evaluate(() => document.querySelector('.lt-pj__page').textContent), /81–100 \/ 100/, '自己翻過就不再自動換')
  // 用滑鼠翻頁之後，空白鍵是換下一個獎，不是再翻一頁
  await m.key(' ')
  await m.waitFor(() => !document.querySelector('.lt-pj.is-reveal'))
  assert.deepEqual(m.problems(), [])
  log('滾動時不重疊、自動換頁、按了就停、翻頁後空白鍵照樣開獎')
  await m.close()
}
