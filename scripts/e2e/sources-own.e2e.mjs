// 名單的另外兩種來源：匯入 Excel 存的檔、號碼 1 到 N
import { writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { HOME, drawTimes, home, sorted, start, tab, typeNames, typePrizes } from './lt.mjs'
// 「姓名,部門 / 王小明,業務部 / 李美華,資訊部」的 Big5（台灣舊版 Excel 直接存 CSV 就是這個編碼）。瀏覽器只會讀不會寫 Big5，所以把位元組寫死
const BIG5 = Buffer.from('a96da657 2c b3a1aaf9 0d0a a4fda470a9fa 2c b77eb0c8b3a1 0d0a a7f5acfcb5d8 2c b8eab054b3a1 0d0a'.replace(/ /g, ''), 'hex')
// 整輪只寫一次：連跑好幾次時同時在讀，重寫的那一瞬間會讀到空檔
const CSV = join(tmpdir(), `lt-big5-${process.pid}.csv`); writeFileSync(CSV, BIG5)
const listText = (p) => p.eval(() => document.querySelector('.lt-list__text').value.trim().split(/\r?\n/))
export default [
  { name: '匯入舊版 Excel 存的 Big5 CSV：中文不亂碼，已經有自己的名單會先問', path: HOME, on: ['desktop'], reducedMotion: true, async run(p, assert) {
    await typeNames(p, ['原本的人']); await p.setFiles('.lt-list__files input[type=file]', [CSV]); await p.wait('dialog.lt-confirm[open]')
    await p.click('.lt-confirm__actions button:first-child'); await p.wait(() => !document.querySelector('dialog.lt-confirm[open]')); assert.deepEqual(await listText(p), ['原本的人'], '按了取消名單還是被換掉')
    await p.setFiles('.lt-list__files input[type=file]', [CSV]); await p.wait('dialog.lt-confirm[open]'); await p.click('.lt-confirm__actions button:last-child')
    await p.wait((t) => document.querySelector('.lt-list .lt-pill').innerText.trim() === t, { args: [home.list.count.replace('{n}', 2)] })
    assert.ok((await p.text('.lt-list__colnote')).includes('姓名'), '沒有把第一行當標題')
    await typePrizes(p, []); await start(p); assert.deepEqual(sorted(await drawTimes(p, 2)), sorted(['王小明', '李美華']))
  } },
  { name: '抽號碼：都在範圍裡、不重複，跳過的抽不到', path: `${HOME}#numbers`, on: ['phone', 'desktop'], reducedMotion: true, async run(p, assert) {
    await tab(p, 1); await p.fill('.lt-nums__range .lt-field:nth-child(1) input', '11'); await p.fill('.lt-nums__range .lt-field:nth-child(2) input', '18'); await p.fill('.lt-nums input[type=text]', '12, 15-16')
    await p.wait((t) => document.querySelector('.lt-nums__count').innerText.trim() === t, { args: [home.numbers.count.replace('{n}', 5)] })
    await typePrizes(p, []); await start(p); const won = await drawTimes(p, 5)
    assert.deepEqual(won.map(Number).sort((a, b) => a - b), [11, 13, 14, 17, 18]); assert.ok(await p.eval(() => document.querySelector('.lt-host__draw').disabled), '號碼抽完了還按得下去')
  } },
]
