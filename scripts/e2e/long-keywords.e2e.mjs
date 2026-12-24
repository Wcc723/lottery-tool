// 留言抽獎的關鍵字超過 500 字元（2026-12-24）：以前重新整理後變空白，沒寫關鍵字的也抽得到。現在前後符合的人數一樣，
// 抽到的都是留言裡有關鍵字的。
import { setValue } from './biglist.mjs'

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const COMMENTS = '/lottery-tool/comments/'
const KW = '[data-lt-comments="keywords"]'
export default async ({ browser, assert, log }) => {
  for (const size of [{ width: 390, height: 844, mobile: true }, { width: 1280, height: 900 }]) {
    const at = size.mobile ? '手機' : '電腦'
    const p = await browser.newPage({ ...size, reducedMotion: true, isolated: true })
    await p.goto(COMMENTS)
    const eligible = () => p.evaluate(() => Number(document.querySelector('[data-lt-comments="eligible"]')?.textContent.replace(/\D/g, '') ?? NaN))
    const all = await eligible()
    // 119 個沒人寫的，最後一個是範例留言裡真的有的
    const own = await p.evaluate((s) => document.querySelector(s).value.split(/[,，、]/)[0].trim(), KW)
    assert.ok(own, '範例帶了關鍵字')
    await setValue(p, KW, ''); await sleep(400)
    const none = await eligible()
    const words = [...Array.from({ length: 119 }, (_, i) => `沒人寫的字${i}`), own].join(', ')
    assert.ok(words.length > 500)
    await setValue(p, KW, words); await sleep(900)
    const before = await eligible()
    assert.ok(before > 0 && before < none, `關鍵字有在篩：全部 ${none}、符合 ${before}`)
    await p.goto(COMMENTS); await sleep(700)
    const kept = await p.evaluate((s) => document.querySelector(s).value.length, KW)
    const after = await eligible()
    assert.deepEqual([kept, after], [words.length, before], `${at}：重新整理後關鍵字還在、符合的人一樣多`)
    assert.deepEqual(p.problems(), [])
    await p.close()
    log(`${at}：關鍵字 ${words.length} 字元，重新整理前 ${before} 位、後 ${after} 位符合（不篩是 ${none} 位，範例原本 ${all} 位）`)
  }
}
