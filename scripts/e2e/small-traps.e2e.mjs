// 2026-12-25 抓錯清單裡的小陷阱（docs/research/2026-12-25-bug-hunt/lottery-tool.md）：每一項改回去就會失敗
import { HOME, draw, home, msg, start, tab, typeNames, typePrizes } from './lt.mjs'
const teams = msg('teams'), wheel = msg('wheel')
const TEN = ['王小明', '李美華', '陳大文', '林佳蓉', '張志豪', '黃怡君', '吳建宏', '周雅婷', '蔡宗翰', '許淑芬']
/** 鍵盤按住 ms 毫秒再放開，中間照作業系統送自動重複 */
async function hold(p, key, ms) {
  const k = key === 'Enter' ? { key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13, text: '\r' } : { key: ' ', code: 'Space', windowsVirtualKeyCode: 32, text: ' ' }
  await p.raw.send('Input.dispatchKeyEvent', { type: 'keyDown', ...k })
  for (const end = Date.now() + ms; Date.now() < end;) { await new Promise((r) => setTimeout(r, 40)); await p.raw.send('Input.dispatchKeyEvent', { type: 'keyDown', ...k, autoRepeat: true }) }
  await p.raw.send('Input.dispatchKeyEvent', { type: 'keyUp', ...k, text: undefined })
}
export default [
  ...['Enter', '空白鍵'].map((name) => ({ name: `轉盤攤位模式：按住${name} 2 秒離開，放開後不會又進去、也不會多轉`, path: `${HOME}wheel/`, on: ['desktop'], reducedMotion: true, async run(p, assert) {
    await p.fill('[data-wheel-quick]', '甲\n乙\n丙'); await p.click('[data-wheel-quick-submit]'); await p.wait(() => document.querySelectorAll('.lt-wheel-items__row').length === 3)
    // 瀏覽器不給全螢幕（或先退出了全螢幕）、又是用鍵盤打開的：離開時焦點回到「攤位模式」那顆，還按著的鍵會再按到它
    await p.eval(() => Object.defineProperty(document, 'fullscreenEnabled', { value: false }))
    await p.eval(() => document.querySelector('button[data-wheel-booth]').focus()); await p.key('Enter'); await p.wait('dialog.lt-stage[open] [data-wheel-booth-exit]')
    await p.eval(() => document.querySelector('[data-wheel-booth-exit]').focus()); await hold(p, name === 'Enter' ? 'Enter' : ' ', 2600)
    await p.wait(() => !document.querySelector('dialog.lt-stage[open]')); await new Promise((r) => setTimeout(r, 700))
    assert.equal(await p.eval(() => !!document.querySelector('dialog.lt-stage[open]')), false, '放開之後又進去了')
    assert.equal(await p.eval(() => document.querySelectorAll('[data-wheel-log-body] tr').length), 0, `多轉了（${wheel.booth.exitHold}）`)
  } })),
  { name: '分組條件：在找名字按 Enter，視窗留著，條件還沒存', path: `${HOME}teams/`, on: ['desktop', 'phone'], reducedMotion: true, async run(p, assert) {
    await p.fill('#lt-teams-list', TEN.join('\n')); await p.click(`text=${teams.rules.add}`); await p.wait('dialog[open] .lt-teams-dlg__list')
    await p.click('dialog[open] .lt-teams-dlg__pick:nth-child(1)'); await p.click('dialog[open] .lt-teams-dlg__pick:nth-child(2)')
    await p.fill('dialog[open] input[type=search]', '陳大文'); await p.eval(() => document.querySelector('dialog[open] input[type=search]').focus()); await p.key('Enter'); await new Promise((r) => setTimeout(r, 200))
    assert.ok(await p.eval(() => !!document.querySelector('dialog[open] .lt-teams-dlg__list')), '按 Enter 就關掉了')
    assert.equal(await p.eval(() => document.querySelectorAll('dialog[open] .lt-teams-dlg__pick').length), 1, '只剩找到的那一位')
  } },
  { name: '分組：名單改了還沒重分，重新整理後提醒還在', path: `${HOME}teams/`, on: ['desktop', 'phone'], reducedMotion: true, async run(p, assert) {
    await p.fill('#lt-teams-list', TEN.join('\n')); await p.fill('#lt-teams-n', '2'); await p.click('.lt-teams__start'); await p.wait('.lt-teams-results .lt-teams-gcard')
    assert.equal(await p.eval(() => !!document.querySelector('.lt-teams-results__stale')), false)
    await p.fill('#lt-teams-list', [...TEN, '晚到的人'].join('\n')); await p.wait('.lt-teams-results__stale'); await p.wait(() => Object.values(localStorage).some((v) => v.includes('晚到的人')))
    await p.reload(); await p.wait('.lt-teams-results .lt-teams-gcard'); assert.ok(await p.eval(() => !!document.querySelector('.lt-teams-results__stale')), '提醒不見，少一個人的結果看起來像最新的')
  } },
  { name: '開獎台：還沒抽時的提示，寫的就是按鈕上的字', path: HOME, on: ['desktop', 'phone'], reducedMotion: true, async run(p, assert) {
    await typeNames(p, TEN); await typePrizes(p, [['三獎', 3]]); await p.eval(() => { const s = document.querySelector('.lt-opts__batch select'); s.value = 'all'; s.dispatchEvent(new Event('change', { bubbles: true })) }); await start(p)
    const button = await p.eval(() => document.querySelector('.lt-host__draw').innerText.trim()), hint = await p.text('.lt-host__idle-sub')
    assert.ok(button.includes('3')); assert.ok(hint.includes(button.split('\n')[0].trim()), `按鈕「${button}」，提示「${hint}」`)
  } },
  { name: '320 px 寬的手機：獎項名稱一行放得下，不會擠成一行一個字', path: HOME, on: ['phone'], reducedMotion: true, async run(p, assert) {
    await p.raw.send('Emulation.setDeviceMetricsOverride', { width: 320, height: 568, deviceScaleFactor: 2, mobile: true, screenWidth: 320, screenHeight: 568 })
    await tab(p, 2); await p.wait('.lt-prize__nametext')
    const rows = await p.eval(() => [...document.querySelectorAll('.lt-prize__nametext')].map((e) => [e.innerText.trim(), e.getClientRects().length, e.getBoundingClientRect().height, parseFloat(getComputedStyle(e).lineHeight)]))
    for (const [name, , h, line] of rows) assert.ok(h < line * 1.6, `「${name}」折成 ${Math.round(h / line)} 行`)
    assert.ok(await p.eval(() => document.documentElement.scrollWidth <= 320), '頁面變寬了')
  } },
  { name: '不在場：每次打開都從「放回名單」開始，上一位選過不放回也一樣；改名單的提醒寫清楚重新開始會清掉幾位', path: HOME, on: ['desktop', 'phone'], reducedMotion: true, async run(p, assert) {
    await typeNames(p, TEN); await typePrizes(p, [['三獎', 3]]); await start(p); await draw(p)
    const open = async () => { await p.click('.lt-host__win:not(.is-absent) .lt-host__absent-btn'); await p.wait('.lt-host__absent-menu'); return p.eval(() => [...document.querySelectorAll('.lt-host__absent-menu input[type=radio]')].map((e) => e.checked)) }
    assert.deepEqual(await open(), [true, false], '第一次預設放回名單')
    await p.click('.lt-host__absent-menu label:has(input):nth-of-type(2)'); await p.click('.lt-host__absent-actions button'); await p.wait('.lt-host__win.is-absent')
    assert.deepEqual(await open(), [true, false], '上一位選過不放回，下一位還是從放回名單開始')
    // 改選了又取消：不算數
    await p.click('.lt-host__absent-menu label:has(input):nth-of-type(2)'); await p.click('.lt-host__absent-actions .lt-host__textbtn'); await p.wait(() => !document.querySelector('.lt-host__absent-menu'))
    assert.deepEqual(await open(), [true, false], '取消的選擇不能留著')
    await p.reload(); await tab(p, 1); await p.fill('.lt-list__text', [...TEN, '晚到的人'].join('\n')); const at = p.phone ? '.lt-bar__why' : '.lt-home__stale'; await p.wait(at)
    assert.equal((await p.text(at)).trim(), home.draw.staleDrawn.replace('{n}', '1'))
  } },
]
