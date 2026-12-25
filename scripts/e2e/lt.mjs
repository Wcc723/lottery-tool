// 新式測試共用的動作（原本的整支測試用 browser.mjs，不用這份）。手機走上面的分頁和下面的開獎列，電腦走左右兩欄，差別都收在這裡。
// 得獎的人一律記「抽的當下畫面上的大字」，再拿去跟名單、得獎名單、複製的字、CSV 比：不讀存檔，也不拿同一塊畫面自己比自己。
import { readFileSync } from 'node:fs'

/** 介面上固定的字，從訊息檔讀 */
export const msg = (page) => JSON.parse(readFileSync(new URL(`../../src/i18n/messages/${page}/zh-tw.json`, import.meta.url), 'utf8'))
export const HOME = '/lottery-tool/', home = msg('home')
export const texts = (p, q) => p.eval((s) => [...document.querySelectorAll(s)].filter((e) => e.getClientRects().length).map((e) => e.innerText.replace(/\s+/g, ' ').trim()), q)
export const sorted = (list) => [...list].sort()

/** 手機換分頁：1 名單、2 獎項、3 結果 */
export const tab = async (p, n) => { if (p.phone) await p.click(`.lt-home__tab:nth-of-type(${n})`) }
/** 把範例名單整個換成自己打的，n 是應該讀到幾個人 */
export async function typeNames(p, names, n = names.length) {
  await tab(p, 1); await p.fill('.lt-list__text', names.join('\n'))
  await p.wait((want) => document.querySelector('.lt-list .lt-pill').innerText.trim() === want, { args: [home.list.count.replace('{n}', n)] })
}
/** 獎項換成自己的 [名稱, 名額]。手機的名稱在面板裡改，電腦直接打在那一列；空的就是不設獎項、單純抽人 */
export async function typePrizes(p, prizes) {
  await tab(p, 2); await p.click(`text=${home.prizes.clearSample}`); await p.wait('.lt-prizes__none')
  for (const [i, [name, quota]] of prizes.entries()) {
    const row = `.lt-prize:nth-child(${i + 1})`
    await p.click('.lt-prizes__add')
    if (p.phone) { await p.wait('dialog.lt-sheet[open]'); await p.fill('.lt-sheet__name', name); await p.click('.lt-sheet__done'); await p.wait(() => !document.querySelector('dialog.lt-sheet[open]')) } else await p.fill(`${row} .lt-prize__name`, name)
    await p.fill(`${row} .lt-stepper__input`, String(quota))
  }
}
/** 按「開始抽獎」（或「繼續開獎」），等開獎台出來 */
export async function start(p) {
  await p.click(p.phone ? '.lt-bar__btn' : '.lt-home__start'); await p.wait('.lt-host__draw')
  // 開獎台打開時畫面會自動捲過去：還在捲就按，會按到旁邊（2026-12-25）。連續 200 毫秒沒動才算停
  await p.eval(async () => { const top = () => document.querySelector('.lt-host__draw').getBoundingClientRect().top; for (let at = performance.now(), was = top(), end = at + 4000; performance.now() - at < 200 && performance.now() < end;) { await new Promise((r) => setTimeout(r, 30)); if (top() !== was) { was = top(); at = performance.now() } } })
}
/** 抽一次，回畫面上抽出來的名字（一次抽很多位就是很多個） */
export async function draw(p) {
  const seen = () => p.eval(() => document.querySelector('.lt-host__summary').innerText + document.querySelectorAll('.lt-host__win').length)
  // 剛換獎的半秒內大按鈕不收（連按兩下不會多抽），人不會按這麼快
  const prize = await p.eval(() => document.querySelector('.lt-host__prize-name')?.innerText ?? ''); if (p.lastPrize !== undefined && p.lastPrize !== prize) await p.eval(() => new Promise((r) => setTimeout(r, 550))); p.lastPrize = prize
  const before = await seen(); await p.click('.lt-host__draw')
  await p.wait((b) => document.querySelector('.lt-host__summary').innerText + document.querySelectorAll('.lt-host__win').length !== b && !document.querySelector('.lt-host .lt-reel'), { args: [before], timeout: 12000 })
  return texts(p, '.lt-host__name, .lt-host__multi-name')
}
export async function drawTimes(p, n) { const got = []; for (let i = 0; i < n; i += 1) got.push(...await draw(p)); return got }
/** 結束並看結果，等得獎名單出來（手機會自己換到「結果」分頁） */
export async function finish(p) { await p.click(`text=${home.host.end}`); await p.wait('.lt-res__tile') }
/** 得獎名單上每個獎是誰：[[獎項, [名字…]]…] */
export const results = (p) => p.eval(() => [...document.querySelectorAll('.lt-res__tile')].filter((e) => e.getClientRects().length).map((t) => [t.querySelector('.lt-res__prize').innerText.trim(), [...t.querySelectorAll('.lt-res__name, .lt-res__chip')].map((e) => e.innerText.trim())]))
