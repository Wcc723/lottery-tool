// 電話這類個資預設不上大螢幕（2026-12-30）：開獎台、投影、得獎名單都看不到，準備名單寫得出來；要顯示自己選；以前開始的那一場接著抽也不再顯示
import { HOME, draw, finish, home, start, tab, texts, typePrizes } from './lt.mjs'

const KEY = 'cs-lottery-tool-draw', ALL = ['phone', 'desktop', 'safari', 'safari-desktop'], PHONE = /09\d\d-?\d{3}/
const rows = [['姓名', '電話'], ['王小明', '0912-000-101'], ['林志豪', '0922-000-102'], ['陳美玲', '0933-000-103']]
const HIDDEN = home.list.colNote.hidden.replace('{list}', home.list.colNote.hiddenItem.replace('{name}', '電話'))
const paste = async (p) => { await typePrizes(p, [['參加獎', 3]]); await tab(p, 1); await p.fill('.lt-list__text', rows.map((r) => r.join('\t')).join('\n')); await p.wait((w) => document.querySelector('.lt-list .lt-pill').innerText.trim() === w, { args: [home.list.count.replace('{n}', 3)] }) }
/** 畫面上看得到的字，名單輸入框裡的不算 */
const seen = (p) => p.eval(() => [...document.querySelectorAll('.lt-host, .lt-res__tile, .lt-pj')].filter((e) => e.getClientRects().length).map((e) => e.innerText).join('\n'))

export default [
  { name: '姓名、電話：先寫電話不會上投影，抽出來、投影、得獎名單都沒有電話', path: HOME, on: ALL, reducedMotion: true, async run(p, assert) {
    await paste(p); assert.deepEqual(await texts(p, '[data-lt-hidden]'), [HIDDEN])
    await start(p); assert.equal((await draw(p)).length, 1); assert.doesNotMatch(await seen(p), PHONE)
    if (!p.phone) { await p.click('[data-lt-host-projector]'); await p.wait('dialog.lt-stage[open] .lt-pj'); await p.key(' '); await p.wait(() => !!document.querySelector('.lt-pj__name'), { timeout: 12000 }); assert.match(await seen(p), /王小明|林志豪|陳美玲/); assert.doesNotMatch(await seen(p), PHONE); await p.click('.lt-pj__close'); await p.wait(() => !document.querySelector('dialog.lt-stage[open]')) }
    await finish(p); assert.doesNotMatch(await seen(p), PHONE)
  } },
  { name: '選過要顯示電話，欄名留著、下面換成另一批人：回到不顯示，那一行又出現；只改一個字的不動', path: HOME, on: ['phone', 'desktop'], reducedMotion: true, async run(p, assert) {
    const type = (text) => p.eval((v) => { const t = document.querySelector('.lt-list__text'); t.value = v; t.dispatchEvent(new Event('input', { bubbles: true })) }, text)
    const at = (list) => list.map((r) => r.join('\t')).join('\n')
    await paste(p); await p.click(`text=${home.list.columns.toggle}`)
    await p.eval(() => { const s = document.querySelectorAll('.lt-list__cols select')[1]; s.value = '電話'; s.dispatchEvent(new Event('change', { bubbles: true })) }); await p.wait(() => !document.querySelector('[data-lt-hidden]'))
    await type(at(rows).replace('王小明', '王曉明')); await p.wait((k) => JSON.parse(localStorage.getItem(k) ?? '{}').data?.setup?.listText?.includes('王曉明'), { args: [KEY] }); assert.equal(await p.count('[data-lt-hidden]'), 0)
    await type(at([rows[0], ['張雅婷', '0944-000-104'], ['吳淑芬', '0955-000-105'], ['許家豪', '0966-000-106']])); await p.wait('[data-lt-hidden]'); assert.deepEqual(await texts(p, '[data-lt-hidden]'), [HIDDEN])
    await start(p); await draw(p); assert.doesNotMatch(await seen(p), PHONE)
  } },
  { name: '自己選了要顯示電話：那一行不見，得獎的人旁邊有電話，重新整理還在', path: HOME, on: ['phone', 'desktop'], reducedMotion: true, async run(p, assert) {
    await paste(p); await p.click(`text=${home.list.columns.toggle}`)
    await p.eval(() => { const s = document.querySelectorAll('.lt-list__cols select')[1]; s.value = '電話'; s.dispatchEvent(new Event('change', { bubbles: true })) }); await p.wait(() => !document.querySelector('[data-lt-hidden]'))
    await start(p); await draw(p); assert.match(await seen(p), PHONE)
    await p.wait((k) => JSON.parse(localStorage.getItem(k) ?? '{}').data?.event?.records?.length === 1, { args: [KEY] }); await p.reload(); await p.wait('.lt-list'); assert.equal(await p.eval((k) => JSON.parse(localStorage.getItem(k)).data.event.showLabel, KEY), '電話')
  } },
]
