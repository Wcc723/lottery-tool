// 簽到表左右兩排（編號、姓名、編號、姓名）：一律先問右邊要不要算，沒回答不能開始（右邊可能是隊長、眷屬、緊急聯絡人）。
// 說要算的，兩排的人都抽得到、分得到、有座位，也可以改成只算第一欄（2026-12-25）
import { HOME, drawTimes, home, msg, sorted, start, tab, texts, typePrizes } from './lt.mjs'
const T = msg('tool').sides, WHO = ['王小明', '李小華', '陳大文', '林志豪'], LEFT = WHO.slice(0, 2), ALL = ['phone', 'desktop', 'safari', 'safari-desktop']
const body = [['1', '王小明', '3', '陳大文'], ['2', '李小華', '4', '林志豪']], tsv = (rows) => rows.map((r) => r.join('\t')).join('\n')
const SHEET = tsv([['編號', '姓名', '編號', '姓名'], ...body]), ON = T.on.replace('{n}', 2)
const count = (p, n) => p.wait((want) => document.querySelector('.lt-list .lt-pill').innerText.trim() === want, { args: [home.list.count.replace('{n}', n)] })
const note = (p) => texts(p, '.lt-sides span')
/** 提問框寫的字：問題、右邊有誰 */
const asked = (p) => texts(p, '.lt-sides-ask p')
const who = (names, more = '') => T.who.replace('{n}', names.length + (more ? 1 : 0)).replace('{names}', names.slice(0, 3).join(T.sep) + more)
const ASK = [T.ask, who(['陳大文', '林志豪'])]
/** 按了開始也沒開始：問題還在、多一句要先回答，焦點在提問框 */
const held = async (p, assert) => {
  await p.wait(() => document.activeElement?.classList.contains('lt-sides-ask')); assert.deepEqual(await asked(p), [...ASK, T.must])
  assert.equal(await p.eval(() => { const r = document.querySelector('.lt-sides-ask').getBoundingClientRect(); return r.top >= 0 && r.bottom <= innerHeight }), true)
}
/** 右邊那欄也要算 */
const addRight = async (p, assert) => { assert.deepEqual(await asked(p), ASK); await p.click('[data-sides=all]'); assert.deepEqual(await note(p), [ON]) }
/** 按開始，不等開獎台 */
const press = (p) => p.click(p.phone ? '.lt-bar__btn' : '.lt-home__start')
const LEADER = tsv([['編號', '姓名', '隊長', '姓名'], ['1', '王小明', '', '陳大文'], ['2', '李小華', '', '林志豪']])
const GROUPS = tsv([['報名者', '', '緊急聯絡人', ''], ['編號', '姓名', '編號', '姓名'], ...body])

export default [
  // 真的剪貼簿要系統先問過，換成假的回答（saves-own 同一個做法），不碰這台電腦的剪貼簿
  ...['all', 'first'].map((how) => ({ name: `手機按「貼上」把另一份兩排的名單接在後面：上次說「${how === 'all' ? '也要算' : '不算'}」的不沿用，重新問`, path: HOME, on: ['phone', 'safari'], async run(p, assert) {
    const paste = async (rows) => {
      await p.eval((t) => { Object.defineProperty(navigator.clipboard, 'readText', { configurable: true, value: async () => t }) }, tsv(rows))
      await p.click('.lt-list__paste')
    }
    const [A, B] = [[['王小明', '黃阿嬤'], ['李小華', '陳阿公']], [['張雅婷', '周小倫'], ['許志明', '鄭雅文'], ['吳承恩', '蔡依珊']]]
    await tab(p, 1); await paste(A); await count(p, 2); await p.click(`[data-sides=${how}]`); await count(p, how === 'all' ? 4 : 2)
    await paste(B); await count(p, 5); const said = await asked(p); assert.equal(said[0], T.ask); assert.ok(said[1].includes('周小倫'), said[1])
    await tab(p, 1); await p.click('[data-sides=all]'); await count(p, 10)
    // 只改一個字不重問
    await p.eval(() => { const e = document.querySelector('.lt-list__text'); e.value = e.value.replace('王小明', '王曉明'); e.dispatchEvent(new Event('input', { bubbles: true })) })
    await count(p, 10); assert.equal((await asked(p)).length, 0)
  } })),
  ...[['首頁', HOME, '.lt-list__text', '.lt-list__cols select'], ['座位表', `${HOME}seats/`, 'dialog[open] textarea', 'dialog[open] select']].map(([where, path, BOX, COL]) => ({ name: `${where}：說「不算」後改抽右邊那欄，接上新的人再切回來，要重新問；說「也要算」的改抽別欄，兩排都還在`, path, on: ALL, reducedMotion: true, async run(p, assert) {
    const seats = where === '座位表', open = () => (seats ? p.click('[data-seats-edit]') : tab(p, 1))
    const cols = async () => { if (!seats && !await p.eval((q) => !!document.querySelector(q), COL)) await p.click(`text=${home.list.columns.toggle}`); await p.wait(COL) }
    const col = async (i) => { await cols(); await p.eval((q, v) => { const e = document.querySelector(q); e.value = v; e.dispatchEvent(new Event('change', { bubbles: true })) }, COL, String(i)) }
    const more = (row) => p.eval((q, t) => { const e = document.querySelector(q); e.focus(); e.setSelectionRange(e.value.length, e.value.length); e.dispatchEvent(new Event('beforeinput', { bubbles: true })); e.value += t; e.dispatchEvent(new Event('input', { bubbles: true })) }, BOX, `\n${row.join('\t')}`)
    await open(); await p.fill(BOX, SHEET); assert.deepEqual(await asked(p), ASK); await p.click('[data-sides=first]'); assert.deepEqual([await note(p), await asked(p)], [[T.off], []])
    await col(3); assert.deepEqual([await note(p), await asked(p)], [[], []]); await more(['5', '張雅婷', '6', '周小倫']); await col(1)
    assert.deepEqual(await asked(p), [T.ask, who(['陳大文', '林志豪', '周小倫'])])
    // 6 人都在，改抽編號也是 6 個，不是只剩左半邊的 3 個
    const six = () => p.wait((q, n) => [...document.querySelectorAll(q)].some((e) => e.innerText.replace(/\D/g, '') === n), { args: [seats ? 'dialog[open] .lt-seats-pill' : '.lt-list .lt-pill', '6'] })
    await p.click('[data-sides=all]'); assert.deepEqual(await note(p), [ON]); await six(); await col(0); assert.deepEqual(await note(p), [ON]); await six()
  } })),
  { name: '取消「第一列是欄名」，換掉右邊的人再勾回來：重新問，不沿用上次的回答', path: HOME, on: ALL, reducedMotion: true, async run(p, assert) {
    for (const how of ['first', 'all']) {
      await tab(p, 1); await p.fill('.lt-list__text', SHEET); assert.deepEqual(await asked(p), ASK); await p.click(`[data-sides=${how}]`); assert.deepEqual(await asked(p), [])
      if (!await p.eval(() => !!document.querySelector('.lt-list__cols'))) await p.click(`text=${home.list.columns.toggle}`)
      // 說「也要算」之後改抽編號的，勾回來也要問
      if (how === 'all') await p.eval(() => { const e = document.querySelector('.lt-list__cols select'); e.value = '0'; e.dispatchEvent(new Event('change', { bubbles: true })) })
      await p.click('.lt-list__cols input[type=checkbox]')
      await p.eval(() => { const e = document.querySelector('.lt-list__text'); e.value = e.value.replace('陳大文', '張雅婷').replace('林志豪', '周小倫'); e.dispatchEvent(new Event('input', { bubbles: true })) })
      await p.click('.lt-list__cols input[type=checkbox]'); assert.deepEqual(await asked(p), [T.ask, who(['張雅婷', '周小倫'])])
    }
  } },
  { name: '貼上兩排的簽到表，說右邊也要算：四個人都算，抽到底各一次', path: HOME, on: ALL, reducedMotion: true, async run(p, assert) {
    await typePrizes(p, [['參加獎', 4]]); await tab(p, 1); await p.fill('.lt-list__text', SHEET); await count(p, 2); await addRight(p, assert); await count(p, 4)
    await start(p); assert.deepEqual(sorted(await drawTimes(p, 4)), sorted(WHO))
  } },
  { name: '按「只算第一欄」剩左邊兩位，再按一次改回來', path: HOME, on: ALL, reducedMotion: true, async run(p, assert) {
    await typePrizes(p, [['參加獎', 2]]); await tab(p, 1); await p.fill('.lt-list__text', SHEET); await addRight(p, assert); await count(p, 4)
    await p.click(`text=${T.first}`); await count(p, 2); assert.deepEqual(await note(p), [T.off])
    await p.click(`text=${T.addAgain}`); await count(p, 4)
    await p.click(`text=${T.first}`); await count(p, 2); await start(p); assert.deepEqual(sorted(await drawTimes(p, 2)), sorted(LEFT))
  } },
  { name: '「也加進名單」之後整份換掉：新名單重新問，不沿用', path: HOME, on: ['phone', 'desktop'], reducedMotion: true, async run(p, assert) {
    await tab(p, 1); await p.fill('.lt-list__text', SHEET); await addRight(p, assert); await count(p, 4)
    await p.fill('.lt-list__text', tsv([['座號', '姓名', '座號', '姓名'], ['1', '張美玲', '3', '黃雅婷'], ['2', '吳承恩', '4', '蔡依珊']])); await count(p, 2); assert.deepEqual(await asked(p), [T.ask, who(['黃雅婷', '蔡依珊'])])
  } },
  { name: '沒有欄名的兩欄名字：先問，按「也加進名單」才算', path: HOME, on: ALL, reducedMotion: true, async run(p, assert) {
    await typePrizes(p, [['參加獎', 4]]); await tab(p, 1); await p.fill('.lt-list__text', tsv(body.map((r) => [r[1], r[3]]))); await count(p, 2); assert.deepEqual(await asked(p), ASK)
    await p.click('[data-sides=all]'); await count(p, 4); assert.deepEqual(await note(p), [ON]); await start(p); assert.deepEqual(sorted(await drawTimes(p, 4)), sorted(WHO))
  } },
  { name: '第二個「姓名」是隊長：沒回答按開始不會抽，說只算左邊之後抽到底都是左邊的人', path: HOME, on: ALL, reducedMotion: true, async run(p, assert) {
    await typePrizes(p, [['參加獎', 2]]); await tab(p, 1); await p.fill('.lt-list__text', LEADER); await count(p, 2); assert.deepEqual(await asked(p), ASK)
    await tab(p, 2); await press(p); await held(p, assert); assert.equal(await p.eval(() => !!document.querySelector('.lt-home[data-host]')), false)
    await p.click('[data-sides=first]'); assert.deepEqual([await note(p), await asked(p)], [[T.off], []]); await count(p, 2)
    await start(p); assert.deepEqual(sorted(await drawTimes(p, 2)), sorted(LEFT))
  } },
  { name: '表頭上面還有「報名者、緊急聯絡人」：先問，按投影也一樣，不會把聯絡人抽進來', path: HOME, on: ['desktop', 'safari-desktop'], reducedMotion: true, async run(p, assert) {
    await typePrizes(p, [['參加獎', 1]]); await tab(p, 1); await p.fill('.lt-list__text', GROUPS); await p.wait(() => document.querySelector('.lt-sides-ask')); assert.deepEqual(await asked(p), ASK)
    await p.click(`text=${home.draw.projector}`); await held(p, assert); assert.equal(await p.eval(() => !!document.querySelector('.lt-home[data-host]')), false)
    const listed = await p.eval(() => document.querySelector('.lt-list .lt-pill').innerText); await p.click('[data-sides=first]'); assert.equal(await p.eval(() => document.querySelector('.lt-list .lt-pill').innerText), listed)
  } },
  { name: '回答過的重新整理後不再問；換一份名單就重新問', path: HOME, on: ['phone', 'desktop'], reducedMotion: true, async run(p, assert) {
    await tab(p, 1); await p.fill('.lt-list__text', LEADER); await count(p, 2); await p.click('[data-sides=first]'); await p.wait((t) => document.querySelector('.lt-sides')?.innerText.includes(t), { args: [T.off] })
    await p.reload(); await tab(p, 1); await count(p, 2); assert.deepEqual([await note(p), await asked(p)], [[T.off], []])
    await p.fill('.lt-list__text', tsv([['姓名', '班導', '姓名'], ['張美玲', '', '黃雅婷'], ['吳承恩', '', '蔡依珊'], ['周杰', '', '方文山'], ['林語堂', '', '徐志摩']])); await count(p, 4)
    assert.deepEqual(await asked(p), [T.ask, who(['黃雅婷', '蔡依珊', '方文山'], '…')])
  } },
  { name: '按鈕寫答完是幾個人；答過之後改一個名字、切投影都不再問', path: HOME, on: ALL, reducedMotion: true, async run(p, assert) {
    await typePrizes(p, [['參加獎', 4]]); await tab(p, 1); await p.fill('.lt-list__text', SHEET); await count(p, 2)
    assert.deepEqual(await texts(p, '.lt-sides-ask button'), [T.add.replace('{n}', 4), T.skip.replace('{n}', 2)])
    await addRight(p, assert); await count(p, 4)
    // 只選那個名字重打；整格重填等於全選再貼上，算換了一份
    await p.eval(() => { const e = document.querySelector('.lt-list__text'), i = e.value.indexOf('林志豪'); e.focus(); e.setSelectionRange(i, i + 3) }); await p.type('林志毫'); await p.wait(() => document.querySelector('.lt-list__text').value.includes('林志毫')); await count(p, 4); assert.deepEqual([await note(p), await asked(p)], [[ON], []])
    if (p.phone) return
    await p.click(`text=${home.draw.projector}`); await p.wait(() => document.querySelector('.lt-pj')); await p.key('Escape'); await p.wait(() => !document.querySelector('.lt-pj')); assert.deepEqual(await asked(p), [])
  } },
  { name: '沒回答用鍵盤按開始：停在問題，連按 Enter 不會替主辦人回答', path: HOME, on: ['desktop', 'safari-desktop'], reducedMotion: true, async run(p, assert) {
    await typePrizes(p, [['參加獎', 2]]); await tab(p, 1); await p.fill('.lt-list__text', SHEET); await count(p, 2)
    await p.eval(() => document.querySelector('.lt-home__start').focus()); await p.key('Enter'); await held(p, assert)
    await p.key('Enter'); await p.key(' '); assert.deepEqual(await asked(p), [...ASK, T.must]); assert.equal(await p.eval(() => !!document.querySelector('.lt-home[data-host]')), false)
  } },
  { name: '姓名和推薦人姓名：只抽姓名，也不提醒', path: HOME, on: ['phone', 'desktop'], async run(p, assert) {
    await tab(p, 1); await p.fill('.lt-list__text', tsv([['姓名', '推薦人姓名'], ['王小明', '陳大文'], ['李小華', '林志豪']])); await count(p, 2); assert.deepEqual(await note(p), [])
  } },
  { name: '分組：兩排的人都分到，按「只算第一欄」剩兩位', path: `${HOME}teams/`, on: ALL, reducedMotion: true, async run(p, assert) {
    await p.fill('#lt-teams-list', SHEET); await addRight(p, assert); await p.fill('#lt-teams-n', '2'); await p.click('.lt-teams__start')
    await p.wait(() => document.querySelectorAll('.lt-teams-results .lt-teams-gcard li').length === 4)
    const got = await texts(p, '.lt-teams-results .lt-teams-gcard li'); assert.deepEqual(WHO.filter((x) => got.filter((t) => t.includes(x)).length !== 1), [])
    await p.click(`text=${T.first}`); await p.wait(() => document.querySelector('.lt-teams__pill').innerText.includes('2')); assert.deepEqual(await note(p), [T.off])
  } },
  { name: '分組：第二個「姓名」是隊長，沒回答不分組，說只算左邊就只分左邊', path: `${HOME}teams/`, on: ALL, reducedMotion: true, async run(p, assert) {
    await p.fill('#lt-teams-list', LEADER); assert.deepEqual(await asked(p), ASK); await p.fill('#lt-teams-n', '2')
    const before = await texts(p, '.lt-teams-results .lt-teams-gcard li'); await p.click('.lt-teams__start'); await held(p, assert); assert.deepEqual(await texts(p, '.lt-teams-results .lt-teams-gcard li'), before)
    // 說過要收，換成欄名一樣的另一份：重新問
    await p.click('[data-sides=all]'); assert.deepEqual(await note(p), [ON]); await p.fill('#lt-teams-list', LEADER.replace('陳大文', '張美玲').replace('林志豪', '黃雅婷')); assert.deepEqual(await asked(p), [T.ask, who(['張美玲', '黃雅婷'])])
    await p.click('[data-sides=first]'); await p.click('.lt-teams__start'); await p.wait(() => document.querySelectorAll('.lt-teams-results .lt-teams-gcard li').length === 2)
    const got = await texts(p, '.lt-teams-results .lt-teams-gcard li'); assert.deepEqual(LEFT.filter((x) => got.filter((t) => t.includes(x)).length !== 1), [])
  } },
  { name: '座位表：兩排的人都有座位', path: `${HOME}seats/`, on: ALL, reducedMotion: true, async run(p, assert) {
    await p.click('[data-seats-edit]'); await p.fill('dialog[open] textarea', SHEET); await addRight(p, assert)
    await p.click('dialog[open] .b3d'); await p.wait(() => !document.querySelector('dialog[open]')); assert.deepEqual(sorted((await texts(p, '.lt-seats-seat__name')).filter(Boolean)), sorted(WHO))
  } },
  { name: '座位表：第二個「姓名」是隊長，沒回答不套用，說也加進來就都有座位', path: `${HOME}seats/`, on: ALL, reducedMotion: true, async run(p, assert) {
    await p.click('[data-seats-edit]'); await p.fill('dialog[open] textarea', LEADER); assert.deepEqual(await asked(p), ASK)
    await p.click('dialog[open] .b3d'); await held(p, assert); assert.equal(await p.eval(() => !!document.querySelector('dialog[open]')), true)
    await p.click('[data-sides=all]'); assert.deepEqual(await note(p), [ON])
    // 換成欄名一樣的另一份：上一份的回答不沿用
    await p.fill('dialog[open] textarea', LEADER.replace('陳大文', '張美玲').replace('林志豪', '黃雅婷')); assert.deepEqual(await asked(p), [T.ask, who(['張美玲', '黃雅婷'])])
    await p.fill('dialog[open] textarea', LEADER); assert.deepEqual(await asked(p), ASK); await p.click('[data-sides=all]')
    await p.click('dialog[open] .b3d'); await p.wait(() => !document.querySelector('dialog[open]'))
    assert.deepEqual(sorted((await texts(p, '.lt-seats-seat__name')).filter(Boolean)), sorted(WHO))
  } },
  { name: '轉盤：右邊還有一欄姓名，沒回答不能轉，重新整理問題還在；說要算才都放', path: `${HOME}wheel/`, on: ALL, reducedMotion: true, async run(p, assert) {
    const on = () => p.eval(() => [...document.querySelectorAll('.lt-wheel-labels text')].map((t) => t.textContent.trim()).filter(Boolean))
    const rows = (n) => p.wait((want) => document.querySelectorAll('.lt-wheel-items__row').length === want, { args: [n] })
    const log = () => p.eval(() => JSON.parse(localStorage.getItem('cs-lottery-tool-wheel') ?? '{}').data?.log?.length ?? 0)
    await p.fill('[data-wheel-quick]', LEADER); await p.click('[data-wheel-quick-submit]'); await rows(2); assert.deepEqual(sorted(await on()), sorted(LEFT)); assert.deepEqual(await asked(p), ASK)
    await p.click('.lt-wheel__main [data-wheel-spin]'); await held(p, assert); assert.equal(await log(), 0)
    await p.reload(); await rows(2); assert.deepEqual(await asked(p), ASK); await p.click('.lt-wheel__main [data-wheel-spin]'); await held(p, assert)
    assert.deepEqual(await texts(p, '.lt-sides-ask button'), [T.add.replace('{n}', 4), T.skip.replace('{n}', 2)])
    await p.click('[data-sides=all]'); await rows(4); assert.deepEqual(sorted(await on()), sorted(WHO)); assert.deepEqual(await asked(p), [])
    await p.click('.lt-wheel__main [data-wheel-spin]'); await p.wait(() => JSON.parse(localStorage.getItem('cs-lottery-tool-wheel') ?? '{}').data?.log?.length === 1)
  } },
  { name: '轉盤：沒回答就清空，再加別人：上一份的右邊不會跟過來', path: `${HOME}wheel/`, on: ['desktop', 'safari-desktop'], reducedMotion: true, async run(p, assert) {
    await p.fill('[data-wheel-quick]', '姓名\t姓名\n王小明\t陳大文'); await p.click('[data-wheel-quick-submit]'); await p.wait(() => document.querySelector('.lt-sides-ask'))
    await p.click('[data-wheel-clear-items]'); await p.click(`text=${msg('wheel').dialogs.clearItems.confirm}`); await p.wait('[data-wheel-quick]')
    await p.fill('[data-wheel-quick]', '李小華'); await p.click('[data-wheel-quick-submit]'); await p.wait(() => document.querySelectorAll('.lt-wheel-items__row').length === 1); assert.deepEqual(await asked(p), [])
  } },
  { name: '轉盤：說不算就只有左邊，可以轉，重新整理也不再問', path: `${HOME}wheel/`, on: ['phone', 'desktop'], reducedMotion: true, async run(p, assert) {
    await p.fill('[data-wheel-quick]', LEADER); await p.click('[data-wheel-quick-submit]'); await p.click('[data-sides=first]'); assert.deepEqual(await asked(p), [])
    await p.click('.lt-wheel__main [data-wheel-spin]'); await p.wait(() => JSON.parse(localStorage.getItem('cs-lottery-tool-wheel') ?? '{}').data?.log?.length === 1)
    await p.reload(); await p.wait(() => document.querySelectorAll('.lt-wheel-items__row').length === 2); assert.deepEqual(await asked(p), [])
  } },
]
