// 自己打的名單：分組與座位表。每個人都要在、只在一個地方，複製與印出來的跟畫面一樣
import { HOME, msg, sorted } from './lt.mjs'
const TEN = ['王小明', '李美華', '陳大文', '林佳蓉', '張志豪', '黃怡君', '吳建宏', '周雅婷', '蔡宗翰', '許淑芬'], teams = msg('teams')
const groups = (p) => p.eval(() => [...document.querySelectorAll('.lt-teams-results .lt-teams-gcard')].map((c) => [...c.querySelectorAll('li')].map((li) => li.innerText.trim())))
const seats = (p, q = '.lt-seats-seat__name') => p.eval((s) => [...document.querySelectorAll(s)].filter((e) => e.getClientRects().length).map((e) => e.innerText.trim()).filter(Boolean), q)
export default [
  { name: '自己的十個人分三組：每人剛好在一組、人數平均，複製的跟畫面一樣，重新整理還在', path: `${HOME}teams/`, on: ['phone', 'desktop', 'safari'], reducedMotion: true, async run(p, assert) { // 按開始會平滑捲到結果，捲到一半按「複製」會按空
    await p.fill('#lt-teams-list', TEN.join('\n')); await p.fill('#lt-teams-n', '3'); await p.click('.lt-teams__start')
    await p.wait((n) => document.querySelectorAll('.lt-teams-results .lt-teams-gcard').length === 3 && document.querySelectorAll('.lt-teams-results .lt-teams-gcard li').length === n, { args: [TEN.length] })
    const g = await groups(p); assert.deepEqual(sorted(g.flat()), sorted(TEN), '有人不見或同時在兩組'); assert.deepEqual(g.map((x) => x.length).sort(), [3, 3, 4])
    await p.click('.lt-teams-results__actions button:first-child'); await p.wait(() => window.__e2e.clip.length > 0)
    assert.deepEqual((await p.clipboard()).at(-1).trim().split('\n').slice(1), g.map((x, i) => `${teams.groups.name.replace('{n}', i + 1)}：${x.join('、')}`))
    await p.reload(); await p.wait('.lt-teams-results .lt-teams-gcard'); assert.deepEqual(await groups(p), g, '重新整理之後分組不一樣了')
  } },
  { name: '分組按「全部重分」：名單不變，組別真的重新洗過', path: `${HOME}teams/`, on: ['desktop'], reducedMotion: true, async run(p, assert) {
    const many = Array.from({ length: 30 }, (_, i) => `學生${i + 1}`)      // 30 人分三組，重分剛好一樣的機會是幾兆分之一
    await p.fill('#lt-teams-list', many.join('\n')); await p.fill('#lt-teams-n', '3'); await p.click('.lt-teams__start'); await p.wait((n) => document.querySelectorAll('.lt-teams-results .lt-teams-gcard li').length === n, { args: [30] })
    const a = await groups(p); await p.click(`text=${teams.groups.reshuffle}`)
    await p.wait((was) => JSON.stringify([...document.querySelectorAll('.lt-teams-results .lt-teams-gcard')].map((c) => [...c.querySelectorAll('li')].map((li) => li.innerText.trim()))) !== was, { args: [JSON.stringify(a)] })
    assert.deepEqual(sorted((await groups(p)).flat()), sorted(many), '重分之後有人不見了')
  } },
  { name: '投影開著、名單改到分不出來時按「全部重分」：投影關掉、看得到原因，不會整片空白出不去', path: `${HOME}teams/`, on: ['phone', 'desktop'], reducedMotion: true, async run(p, assert) {
    await p.fill('#lt-teams-list', TEN.join('\n')); await p.fill('#lt-teams-n', '3'); await p.click('.lt-teams__start'); await p.wait('.lt-teams-results .lt-teams-gcard')
    await p.fill('#lt-teams-list', '只有一個人'); await p.click('.lt-teams-results__present'); await p.wait('dialog.lt-stage[open] .lt-teams-present')
    await p.click(`dialog.lt-stage[open] .lt-teams-present__actions button`); await p.wait(() => !document.querySelector('dialog.lt-stage[open]'))
    assert.ok(await p.text('[role="alert"]'), '看得到為什麼分不出來')
  } },
  { name: '座位表換成自己的班：每人剛好一個位子，隨機換過、重新整理都還在', path: `${HOME}seats/`, on: ['phone', 'desktop'], reducedMotion: true, async run(p, assert) {
    await p.click('[data-seats-edit]'); await p.fill('dialog[open] textarea', TEN.join('\n')); await p.click('dialog[open] .b3d'); await p.wait(() => !document.querySelector('dialog[open]'))
    assert.deepEqual(sorted(await seats(p)), sorted(TEN), '有人沒有位子或坐了兩個'); await p.click('.lt-seats__shuffle')
    await p.wait(() => !document.querySelector('.lt-seats-grid.is-shuffling')); const now = await seats(p); assert.deepEqual(sorted(now), sorted(TEN))
    await p.reload(); await p.wait('.lt-seats-seat__name'); assert.deepEqual(await seats(p), now, '重新整理之後座位跑掉了')
  } },
  { name: '列印座位表：一張紙，上面是班級名稱和每個人，沒有網頁的其他東西', path: `${HOME}seats/`, on: ['phone', 'desktop'], reducedMotion: true, async run(p, assert) {
    await p.click('[data-seats-edit]'); await p.fill('dialog[open] textarea', TEN.join('\n')); await p.click('dialog[open] .b3d'); await p.wait(() => !document.querySelector('dialog[open]'))
    const now = await seats(p); await p.fill('.lt-seats__side input.lt-input', '三年二班'); await p.click('.lt-seats__printbtn'); await p.wait(() => window.__e2e.prints > 0)
    const pdf = await p.pdf({ paperWidth: 8.27, paperHeight: 11.69 }); assert.equal(pdf.toString('latin1').match(/\/Type\s*\/Page\b(?!s)/g)?.length, 1, '應該剛好一張紙')
    await p.raw.send('Emulation.setEmulatedMedia', { media: 'print' })
    assert.deepEqual(await seats(p, '.lt-seats-sheet--print .lt-seats-sheet__seat'), now, '印出來的座位跟畫面不一樣')
    assert.equal(await p.text('.lt-seats-sheet--print .lt-seats-sheet__title'), '三年二班座位表')
    const extra = await p.eval(() => [...document.querySelectorAll('header, footer, h1, main p, button')].filter((e) => e.getClientRects().length && getComputedStyle(e).visibility !== 'hidden').map((e) => e.tagName)); assert.deepEqual(extra, [], '網頁的其他東西也印出來了')
  } },
]
