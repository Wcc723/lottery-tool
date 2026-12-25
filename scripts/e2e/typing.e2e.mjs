// 兩件一般的操作（2026-12-25 正式站找到）：
//   分組的「分成幾組」「每組幾人」用鍵盤改數字，舊數字會塞回來（刪掉 6 再打 5 變成 65）
//   抽到一半只改活動名稱，按「投影模式」會問要不要重新開始，按了得獎名單就沒了
import { HOME, draw, finish, home, start, tab, typeNames, typePrizes } from './lt.mjs'
const ALL = ['phone', 'desktop', 'safari', 'safari-desktop'], N = '#lt-teams-n', NAMES = Array.from({ length: 24 }, (_, i) => `學員${i + 1}`)
const val = (p) => p.eval((q) => document.querySelector(q).value, N)
/** 點進去、整格選起來刪掉 */
const wipe = async (p) => { await p.click(N); await p.eval((q) => document.querySelector(q).select(), N); await p.key('Backspace') }
const keys = async (p, list) => { for (const k of list) await p.key(k) }
const setTitle = async (p, text) => {
  await tab(p, 2)
  await p.eval((label, v) => { const l = [...document.querySelectorAll('label')].find((x) => x.textContent.trim() === label), e = document.getElementById(l.htmlFor); e.value = v; e.dispatchEvent(new Event('input', { bubbles: true })) }, home.draw.options.title, text)
}

export default [
  { name: '分組：刪掉舊數字、打新的，就是打的那個數字；打兩位數也可以', path: `${HOME}teams/`, on: ALL, async run(p, assert) {
    await p.fill('#lt-teams-list', NAMES.join('\n')); await wipe(p); assert.equal(await val(p), '', '清空了就是空的')
    await keys(p, ['5']); assert.equal(await val(p), '5'); await keys(p, ['Backspace', '1', '2']); assert.equal(await val(p), '12', '先打 1 還不能分組，也不能塞回舊的')
    await keys(p, ['Tab']); assert.equal(await val(p), '12'); await p.click('.lt-teams__start'); await p.wait(() => document.querySelectorAll('.lt-teams-results .lt-teams-gcard').length === 12)
  } },
  { name: '分組：清空就離開，換回原本的數字；加減鈕照舊', path: `${HOME}teams/`, on: ['phone', 'desktop'], async run(p, assert) {
    await p.fill('#lt-teams-list', NAMES.join('\n')); const was = await val(p); await wipe(p); await keys(p, ['Tab']); assert.equal(await val(p), was)
    await wipe(p); await keys(p, ['1']); await p.click('.lt-teams__stepper button:last-child'); assert.equal(await val(p), String(Number(was) + 1), '打到一半按加號，從原本的數字加')
  } },
  { name: '抽到一半只改活動名稱，按「投影模式」：不問，得獎名單還在，投影上是新名稱', path: HOME, on: ['desktop', 'safari-desktop'], reducedMotion: true, async run(p, assert) {
    await typeNames(p, ['甲一', '乙二', '丙三', '丁四']); await typePrizes(p, [['參加獎', 4]]); await start(p); const got = [...await draw(p), ...await draw(p)]; await finish(p)
    await setTitle(p, '春酒摸彩'); await p.click(`text=${home.draw.projector}`); await p.wait('dialog.lt-stage[open] .lt-pj'); assert.equal(await p.eval(() => !!document.querySelector('dialog.lt-confirm[open]')), false)
    assert.equal(await p.text('.lt-pj__title'), '春酒摸彩'); await p.key('Escape'); await p.wait(() => !document.querySelector('dialog.lt-stage[open]')); got.push(...await draw(p)); assert.equal(new Set(got).size, 3, '接著抽，沒有重來')
  } },
  { name: '留言抽獎抽到一半重新整理，框裡換回範例：名稱沒動就留著原來的，自己又改了就換', path: `${HOME}comments/`, on: ['phone', 'desktop'], reducedMotion: true, async run(p, assert) {
    const C = (k) => `[data-lt-comments="${k}"]`, big = () => p.click(p.phone ? '.lt-bar__btn' : '.lt-home__actrow .b3d-lite'), name = async () => { await big(); await p.wait('.lt-host__draw'); return p.text('.lt-host__evtitle') }
    await p.click(`${C('platform')} label:has(input[value="fb"])`); await p.fill(C('keywords'), '+1')
    await p.fill(C('paste'), ['王小明', '李小華', '陳大文', '林佳蓉'].map((u, i) => `${u}\n+1 我是${u}\n${i + 2}天\n讚\n回覆`).join('\n')); await p.wait((q) => document.querySelector(q).innerText.trim() === '4', { args: [C('eligible')] })
    await setTitle(p, '粉絲團週年'); await start(p); const [first] = await draw(p); await finish(p); await p.reload()
    assert.equal(await name(), '粉絲團週年', '範例的名稱不能蓋掉'); await finish(p); await p.reload(); await setTitle(p, '粉絲團三週年'); assert.equal(await name(), '粉絲團三週年')
    assert.notEqual((await draw(p))[0], first, '接著抽，沒有重來')
  } },
  { name: '抽到一半只改活動名稱，按「繼續開獎」：開獎台換成新名稱，重新整理也還在；同時換了整份名單還是會問', path: HOME, on: ALL, reducedMotion: true, async run(p, assert) {
    const big = () => p.click(p.phone ? '.lt-bar__btn' : '.lt-home__actrow .b3d-lite')
    await typeNames(p, ['甲一', '乙二', '丙三', '丁四']); await typePrizes(p, [['參加獎', 4]]); await start(p); const got = [...await draw(p)]; await finish(p)
    await setTitle(p, '春酒摸彩'); assert.equal(await p.eval(() => !!document.querySelector('.lt-home__stale')), false, '不再說「不會套用到這一場」')
    await big(); await p.wait('.lt-host__draw'); assert.equal(await p.text('.lt-host__evtitle'), '春酒摸彩'); got.push(...await draw(p)); assert.equal(new Set(got).size, 2)
    await p.reload(); await big(); await p.wait('.lt-host__draw'); assert.equal(await p.text('.lt-host__evtitle'), '春酒摸彩'); await finish(p)
    await setTitle(p, '尾牙'); await typeNames(p, ['子鼠', '丑牛', '寅虎', '卯兔']); await big(); await p.wait('dialog.lt-confirm[open]')
  } },
]
