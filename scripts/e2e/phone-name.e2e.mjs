// 「王小明 0912345678」寫在同一格（2027-01-04）：滾動的名字、開獎台、投影、得獎名單、複製的文字都看不到電話；存檔和匯出照原本的
import { HOME, draw, finish, home, start, tab, typePrizes } from './lt.mjs'

const KEY = 'cs-lottery-tool-draw', ALL = ['phone', 'desktop', 'safari', 'safari-desktop'], PHONE = /09\d\d\D?000|000\D?10\d/ // 名單上那三支電話的任何一段
const SAME = ['王小明 0912-000-101', '王小明 0922-000-102', '林志豪 0933-000-103']
const paste = async (p, LIST = SAME) => { await typePrizes(p, [['參加獎', 3]]); await tab(p, 1); await p.fill('.lt-list__text', LIST.join('\n')); await p.wait((w) => document.querySelector('.lt-list .lt-pill').innerText.trim() === w, { args: [home.list.count.replace('{n}', 3)] }) }
/** 開獎台、投影、得獎名單上的字，連給報讀器的、提示字都算；時間不算 */
const seen = (p) => p.eval(() => [...document.querySelectorAll('.lt-host, .lt-res__tile, .lt-pj')].map((e) => { const c = e.cloneNode(true); c.querySelectorAll('.lt-res__time').forEach((x) => x.remove()); return [c.textContent, ...[...c.querySelectorAll('[aria-label], [title]')].map((x) => `${x.getAttribute('aria-label') ?? ''} ${(x.getAttribute('title') ?? '').replace(/\d{1,2}:\d{2}(:\d{2})?/g, '')}`)].join('\n') }).join('\n'))
const saved = (p) => p.eval((k) => JSON.parse(localStorage.getItem(k) ?? '{}').data?.event?.records?.map((r) => r.name) ?? [], KEY)

export default [
  { name: '抽完三位：哪裡都沒有電話，兩個王小明用末三碼分，存檔照原本的', path: HOME, on: ALL, reducedMotion: true, async run(p, assert) {
    await paste(p); await start(p)
    for (let i = 0; i < 3; i++) { await draw(p); assert.doesNotMatch(await seen(p), PHONE) }
    await finish(p); const text = await seen(p); assert.doesNotMatch(text, PHONE)
    for (const w of ['王小明 •••101', '王小明 •••102', '林志豪']) assert.ok(text.includes(w), w)
    await p.wait((k) => JSON.parse(localStorage.getItem(k) ?? '{}').data?.event?.records?.length === 3, { args: [KEY] }); assert.deepEqual((await saved(p)).sort(), [...SAME].sort())
  } },
  { name: '有動畫時，滾動的名字也沒有電話', path: HOME, on: ['phone', 'desktop'], async run(p, assert) {
    await paste(p); await start(p); await p.click('.lt-host__draw')
    await p.wait(() => /王小明|林志豪/.test(document.querySelector('.lt-host')?.textContent ?? '')); for (let i = 0; i < 5; i++) { assert.doesNotMatch(await seen(p), PHONE); await new Promise((r) => setTimeout(r, 200)) }
  } },
  { name: '投影：滾動、揭曉、得獎者那一排都沒有電話', path: HOME, on: ['desktop', 'safari-desktop'], async run(p, assert) {
    await paste(p); await start(p); await p.click('[data-lt-host-projector]'); await p.wait('dialog.lt-stage[open] .lt-pj'); await p.key(' ')
    for (let i = 0; i < 4; i++) { assert.doesNotMatch(await seen(p), PHONE); await new Promise((r) => setTimeout(r, 200)) }
    await p.wait(() => !!document.querySelector('.lt-pj__name'), { timeout: 12000 }); assert.match(await p.text('.lt-pj__name'), /^(王小明 •••10[12]|林志豪)$/); assert.doesNotMatch(await seen(p), PHONE)
  } },
  { name: '電話放在另一欄、預設不上大螢幕：兩個王小明用末三碼分，匯出照舊', path: HOME, on: ALL, reducedMotion: true, async run(p, assert) {
    await paste(p, ['姓名\t電話', '王小明\t0912-000-101', '王小明\t0922-000-102', '林志豪\t0933-000-103']); await start(p)
    for (let i = 0; i < 3; i++) { await draw(p); assert.doesNotMatch(await seen(p), PHONE) }
    await finish(p); const text = await seen(p); assert.doesNotMatch(text, PHONE)
    for (const w of ['王小明 •••101', '王小明 •••102', '林志豪']) assert.ok(text.includes(w), w)
    await p.wait((k) => JSON.parse(localStorage.getItem(k) ?? '{}').data?.event?.records?.length === 3, { args: [KEY] }); assert.deepEqual((await saved(p)).sort(), ['林志豪', '王小明', '王小明'].sort())
  } },
]
