// 一行名字、下一行他的電話（2026-12-31）：一個人一支籤，電話不會被抽中，哪裡都看不到；分組和座位也一樣
import { HOME, draw, finish, home, sorted, start, tab, typePrizes } from './lt.mjs'

const KEY = 'cs-lottery-tool-draw', ALL = ['phone', 'desktop', 'safari', 'safari-desktop'], PHONE = /09\d\d|000\D?10\d|2000/ // 名單上那幾支電話的任何一段
const WHO = ['王小明', '林志豪', '陳美玲']
const LISTS = [['每個人都有電話', ['王小明', '0912-000-101', '林志豪', '0922-000-102', '陳美玲', '(02) 2000-0103']], ['有人沒寫電話', ['王小明', '0912-000-101', '林志豪', '陳美玲', '0933000103']], ['只有一個人寫', ['王小明', '林志豪', '0922-000-102', '陳美玲']]]
const seen = (p) => p.eval(() => [...document.querySelectorAll('.lt-host, .lt-res__tile, .lt-pj')].map((e) => { const c = e.cloneNode(true); c.querySelectorAll('.lt-res__time').forEach((x) => x.remove()); return c.textContent }).join('\n'))
const pill = (p, n) => p.wait((w) => document.querySelector('.lt-list .lt-pill').innerText.trim() === w, { args: [home.list.count.replace('{n}', n)] })

export default [
  ...LISTS.map(([what, list]) => ({ name: `${what}：寫 3 人，抽三次剛好是那三個人，開獎台和得獎名單都沒有電話`, path: HOME, on: ALL, reducedMotion: true, async run(p, assert) {
    await typePrizes(p, [['參加獎', 3]]); await tab(p, 1); await p.fill('.lt-list__text', list.join('\n')); await pill(p, 3)
    await start(p); const got = []
    for (let i = 0; i < 3; i++) { got.push(...await draw(p)); assert.doesNotMatch(await seen(p), PHONE) }
    assert.deepEqual(sorted(got), sorted(WHO)); await finish(p); assert.doesNotMatch(await seen(p), PHONE)
    await p.wait((k) => JSON.parse(localStorage.getItem(k) ?? '{}').data?.event?.records?.length === 3, { args: [KEY] })
    assert.deepEqual(sorted(await p.eval((k) => JSON.parse(localStorage.getItem(k)).data.event.records.map((r) => r.name), KEY)), sorted(WHO))
  } })),
  { name: '投影：滾動和揭曉都沒有電話', path: HOME, on: ['desktop', 'safari-desktop'], async run(p, assert) {
    await typePrizes(p, [['參加獎', 3]]); await p.fill('.lt-list__text', LISTS[0][1].join('\n')); await pill(p, 3)
    await start(p); await p.click('[data-lt-host-projector]'); await p.wait('dialog.lt-stage[open] .lt-pj'); await p.key(' ')
    for (let i = 0; i < 4; i++) { assert.doesNotMatch(await seen(p), PHONE); await new Promise((r) => setTimeout(r, 200)) }
    await p.wait(() => !!document.querySelector('.lt-pj__name'), { timeout: 12000 }); assert.ok(WHO.includes(await p.text('.lt-pj__name'))); assert.doesNotMatch(await seen(p), PHONE)
  } },
  { name: '有一行看不懂就照舊：電話在最前面，四行就是四個', path: HOME, on: ['phone', 'desktop'], async run(p) {
    await tab(p, 1); await p.fill('.lt-list__text', ['0912-000-101', '王小明', '0922-000-102', '林志豪'].join('\n')); await pill(p, 4)
  } },
  { name: '分三組、排座位：一個人一個位子，沒有電話', path: `${HOME}teams/`, on: ALL, reducedMotion: true, async run(p, assert) {
    await p.fill('#lt-teams-list', LISTS[1][1].join('\n')); await p.fill('#lt-teams-n', '3'); await p.click('.lt-teams__start'); await p.wait('.lt-teams-results .lt-teams-gcard li')
    assert.deepEqual(sorted(await p.eval(() => [...document.querySelectorAll('.lt-teams-results .lt-teams-gcard li')].map((e) => e.innerText.trim()))), sorted(WHO))
    await p.go(`${HOME}seats/`); await p.click('[data-seats-edit]'); await p.fill('dialog[open] textarea', LISTS[1][1].join('\n')); await p.click('dialog[open] .b3d'); await p.wait(() => !document.querySelector('dialog[open]'))
    assert.deepEqual(sorted(await p.eval(() => [...document.querySelectorAll('.lt-seats-seat__name')].filter((e) => e.getClientRects().length).map((e) => e.innerText.trim()).filter(Boolean))), sorted(WHO))
  } },
]
