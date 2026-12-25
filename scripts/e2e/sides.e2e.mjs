// 簽到表左右兩排（編號、姓名、編號、姓名）：兩排的人都抽得到、分得到、有座位；可以改成只算第一欄；沒有欄名的只提醒（2026-12-25 正式站右邊那排抽不到）
import { HOME, drawTimes, home, msg, sorted, start, tab, texts, typePrizes } from './lt.mjs'
const T = msg('tool').sides, WHO = ['王小明', '李小華', '陳大文', '林志豪'], LEFT = WHO.slice(0, 2), ALL = ['phone', 'desktop', 'safari', 'safari-desktop']
const body = [['1', '王小明', '3', '陳大文'], ['2', '李小華', '4', '林志豪']], tsv = (rows) => rows.map((r) => r.join('\t')).join('\n')
const SHEET = tsv([['編號', '姓名', '編號', '姓名'], ...body]), ON = T.on.replace('{n}', 2)
const count = (p, n) => p.wait((want) => document.querySelector('.lt-list .lt-pill').innerText.trim() === want, { args: [home.list.count.replace('{n}', n)] })
const drawAll = async (p, n) => { await typePrizes(p, [['參加獎', n]]); await tab(p, 1); await start(p); return drawTimes(p, n) }
const note = (p) => texts(p, '.lt-sides span')

export default [
  { name: '貼上兩排的簽到表：四個人都算，抽到底各一次', path: HOME, on: ALL, reducedMotion: true, async run(p, assert) {
    await tab(p, 1); await p.fill('.lt-list__text', SHEET); await count(p, 4); assert.deepEqual(await note(p), [ON])
    assert.deepEqual(sorted(await drawAll(p, 4)), sorted(WHO))
  } },
  { name: '按「只算第一欄」剩左邊兩位，再按一次改回來', path: HOME, on: ALL, reducedMotion: true, async run(p, assert) {
    await tab(p, 1); await p.fill('.lt-list__text', SHEET); await count(p, 4)
    await p.click(`text=${T.first}`); await count(p, 2); assert.deepEqual(await note(p), [T.off])
    await p.click(`text=${T.all}`); await count(p, 4)
    await p.click(`text=${T.first}`); await count(p, 2); assert.deepEqual(sorted(await drawAll(p, 2)), sorted(LEFT))
  } },
  { name: '「只算第一欄」之後整份換掉：新名單兩排都算', path: HOME, on: ['phone', 'desktop'], reducedMotion: true, async run(p, assert) {
    await tab(p, 1); await p.fill('.lt-list__text', SHEET); await count(p, 4); await p.click(`text=${T.first}`); await count(p, 2)
    await p.fill('.lt-list__text', tsv([['座號', '姓名', '座號', '姓名'], ['1', '張美玲', '3', '黃雅婷'], ['2', '吳承恩', '4', '蔡依珊']])); await count(p, 4); assert.deepEqual(await note(p), [ON])
  } },
  { name: '沒有欄名的兩欄名字：不自動收，按「也加進名單」才算', path: HOME, on: ALL, reducedMotion: true, async run(p, assert) {
    await tab(p, 1); await p.fill('.lt-list__text', tsv(body.map((r) => [r[1], r[3]]))); await count(p, 2); assert.deepEqual(await note(p), [T.guess])
    await p.click(`text=${T.add}`); await count(p, 4); assert.deepEqual(sorted(await drawAll(p, 4)), sorted(WHO))
  } },
  { name: '第二個「姓名」是主管：不自動收，抽到底都是員工；自己按了才加進來', path: HOME, on: ALL, reducedMotion: true, async run(p, assert) {
    await tab(p, 1); await p.fill('.lt-list__text', tsv([['員工編號', '姓名', '主管編號', '姓名'], ['1', '王小明', '91', '陳大文'], ['2', '李小華', '92', '林志豪']])); await count(p, 2); assert.deepEqual(await note(p), [T.guess])
    await p.click(`text=${T.add}`); await count(p, 4); assert.deepEqual(await note(p), [ON])
    await p.click(`text=${T.first}`); await count(p, 2); assert.deepEqual(sorted(await drawAll(p, 2)), sorted(LEFT))
  } },
  { name: '姓名和推薦人姓名：只抽姓名，也不提醒', path: HOME, on: ['phone', 'desktop'], async run(p, assert) {
    await tab(p, 1); await p.fill('.lt-list__text', tsv([['姓名', '推薦人姓名'], ['王小明', '陳大文'], ['李小華', '林志豪']])); await count(p, 2); assert.deepEqual(await note(p), [])
  } },
  { name: '分組：兩排的人都分到，按「只算第一欄」剩兩位', path: `${HOME}teams/`, on: ALL, reducedMotion: true, async run(p, assert) {
    await p.fill('#lt-teams-list', SHEET); assert.deepEqual(await note(p), [ON]); await p.fill('#lt-teams-n', '2'); await p.click('.lt-teams__start')
    await p.wait(() => document.querySelectorAll('.lt-teams-results .lt-teams-gcard li').length === 4)
    const got = await texts(p, '.lt-teams-results .lt-teams-gcard li'); assert.deepEqual(WHO.filter((x) => got.filter((t) => t.includes(x)).length !== 1), [])
    await p.click(`text=${T.first}`); await p.wait(() => document.querySelector('.lt-teams__pill').innerText.includes('2')); assert.deepEqual(await note(p), [T.off])
  } },
  { name: '座位表：兩排的人都有座位', path: `${HOME}seats/`, on: ALL, reducedMotion: true, async run(p, assert) {
    await p.click('[data-seats-edit]'); await p.fill('dialog[open] textarea', SHEET); assert.deepEqual(await note(p), [ON])
    await p.click('dialog[open] .b3d'); await p.wait(() => !document.querySelector('dialog[open]')); assert.deepEqual(sorted((await texts(p, '.lt-seats-seat__name')).filter(Boolean)), sorted(WHO))
  } },
  { name: '轉盤：兩排的人都在轉盤上', path: `${HOME}wheel/`, on: ['phone', 'desktop'], reducedMotion: true, async run(p, assert) {
    await p.fill('[data-wheel-quick]', SHEET); await p.click('[data-wheel-quick-submit]'); await p.wait(() => document.querySelectorAll('.lt-wheel-items__row').length === 4)
    const on = await p.eval(() => [...document.querySelectorAll('.lt-wheel-labels text')].map((t) => t.textContent.trim()).filter(Boolean)); assert.deepEqual(sorted(on), sorted(WHO))
  } },
]
