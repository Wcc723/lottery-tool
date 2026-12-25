// Google 表單的回應整張複製貼上：抽的、分的、坐的、轉的都是人，不是填表時間，也不是「請問您的姓名」這幾個字（2026-12-25 正式站抽到時間戳記）
import { HOME, drawTimes, home, sorted, start, tab, texts, typePrizes } from './lt.mjs'
const WHO = ['王小明', '李小華', '阿傑', '歐陽菲菲'], ALL = ['phone', 'desktop', 'safari', 'safari-desktop'], DEPT = ['業務部', '研發部', '業務部', '人資部']
const form = (q, more = '請問您的部門') => [['時間戳記', q, more], ...WHO.map((x, i) => [`2026/12/25 下午 2:1${i}:03`, x, DEPT[i]])].map((r) => r.join('\t')).join('\n')
const paste = async (p, text) => { await tab(p, 1); await p.fill('.lt-list__text', text); await p.wait((want) => document.querySelector('.lt-list .lt-pill').innerText.trim() === want, { args: [home.list.count.replace('{n}', WHO.length)] }) }
/** 抽到底：四個人剛好各一次 */
const drawAll = async (p) => { await typePrizes(p, [['參加獎', WHO.length]]); await tab(p, 1); await start(p); return drawTimes(p, WHO.length) }

export default [
  { name: '表單「時間戳記、請問您的姓名、請問您的部門」：人數四位，抽到底四個人各一次', path: HOME, on: ALL, reducedMotion: true, async run(p, assert) {
    await paste(p, form('請問您的姓名'))
    assert.ok((await p.text('.lt-list')).includes(home.list.colNote.columns.split('抽')[1].slice(0, 1) + '請問您的姓名'), '畫面寫著抽哪一欄')
    assert.deepEqual(sorted(await drawAll(p)), sorted(WHO))
  } },
  ...['您的大名？*', '1. 請填寫姓名（請填真實姓名）', '要參加抽獎的姓名'].map((q) => ({ name: `表單的題目是「${q}」：一樣抽到人`, path: HOME, on: ['phone', 'desktop'], reducedMotion: true, async run(p, assert) {
    await paste(p, form(q)); assert.deepEqual(sorted(await drawAll(p)), sorted(WHO))
  } })),
  { name: '只複製「請問您的姓名」那一欄：欄名不會變成可以中獎的人', path: HOME, on: ALL, reducedMotion: true, async run(p, assert) {
    await paste(p, ['請問您的姓名', ...WHO].join('\n')); assert.deepEqual(sorted(await drawAll(p)), sorted(WHO))
  } },
  ...['請補姓名', '請填寫您的姓名'].map((note) => ({ name: `第一個人的備註寫「${note}」：他還在名單裡`, path: HOME, on: ['phone', 'desktop'], reducedMotion: true, async run(p, assert) {
    await paste(p, WHO.map((x, i) => [x, DEPT[i], i ? '' : note].join('\t')).join('\n')); assert.deepEqual(sorted(await drawAll(p)), sorted(WHO))
  } })),
  { name: '表單貼到分組：分的是人', path: `${HOME}teams/`, on: ALL, async run(p, assert) {
    await p.fill('#lt-teams-list', form('請問您的姓名')); await p.fill('#lt-teams-n', '2'); await p.click('.lt-teams__start')
    await p.wait((n) => document.querySelectorAll('.lt-teams-results .lt-teams-gcard li').length === n, { args: [WHO.length] })
    const got = await texts(p, '.lt-teams-results .lt-teams-gcard li'); assert.deepEqual(WHO.filter((x) => got.filter((t) => t.includes(x)).length !== 1), []); assert.ok(!got.join().includes('2026'), got.join('、'))
  } },
  { name: '表單貼到座位表：坐的是人', path: `${HOME}seats/`, on: ALL, reducedMotion: true, async run(p, assert) {
    await p.click('[data-seats-edit]'); await p.fill('dialog[open] textarea', form('請問您的姓名')); await p.click('dialog[open] .b3d'); await p.wait(() => !document.querySelector('dialog[open]'))
    assert.deepEqual(sorted((await texts(p, '.lt-seats-seat__name')).filter(Boolean)), sorted(WHO))
  } },
  { name: '表單貼到轉盤：轉的是人', path: `${HOME}wheel/`, on: ALL, reducedMotion: true, async run(p, assert) {
    await p.fill('[data-wheel-quick]', form('請問您的姓名')); await p.click('[data-wheel-quick-submit]')
    await p.wait((n) => document.querySelectorAll('.lt-wheel-items__row').length === n, { args: [WHO.length] })
    const on = await p.eval(() => [...document.querySelectorAll('.lt-wheel-labels text')].map((t) => t.textContent.trim()).filter(Boolean)); assert.deepEqual(sorted(on), sorted(WHO))
  } },
]
