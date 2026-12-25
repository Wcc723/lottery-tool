// 抽到一半，回去把名單整份換成另一批人，再按「繼續開獎」：先問要抽哪一份，不會默默抽到舊名單的人（2026-12-25 手機在正式站遇到）
import { HOME, draw, finish, home, sorted, start, tab, texts, typeNames, typePrizes } from './lt.mjs'
const S = home.draw.swap, OLD = ['甲一', '乙二', '丙三', '丁四', '戊五', '己六'], NEW = ['子鼠', '丑牛', '寅虎', '卯兔'], THIRD = ['東一', '西二', '南三', '北四'], ALL = ['phone', 'desktop', 'safari', 'safari-desktop']
const ask = (p) => p.wait('dialog.lt-confirm[open]'), asked = (p) => p.eval(() => !!document.querySelector('dialog.lt-confirm[open]')), closed = (p) => p.wait(() => !document.querySelector('dialog.lt-confirm[open]'))
/** 舊名單抽兩位、結束，回去換成 names */
async function half(p, names) { await typeNames(p, OLD); await typePrizes(p, [['參加獎', 6]]); await start(p); const got = [...await draw(p), ...await draw(p)]; await finish(p); await typeNames(p, names); return got }
/** 畫面上最大的那顆「繼續開獎」 */
const big = (p) => p.click(p.phone ? '.lt-bar__btn' : '.lt-home__actrow .b3d-lite')
/** 每一顆會接著抽的按鈕 */
const WAYS = [['最大的按鈕', ALL, big], ['得獎名單的「繼續開獎」', ['phone', 'desktop'], async (p) => { await tab(p, 3); await p.click('.lt-res__note .b3d-lite') }]]

export default [
  ...WAYS.map(([where, on, press]) => ({ name: `整份換掉再按${where}：先問，選新名單就只抽新名單的人`, path: HOME, on, reducedMotion: true, async run(p, assert) {
    await half(p, NEW); await press(p); await ask(p)
    assert.ok((await p.text('dialog.lt-confirm')).includes(S.message.replace('{n}', 2)), '寫明會清掉幾位'); assert.equal((await texts(p, 'dialog.lt-confirm button'))[0], S.fresh, '新名單放前面')
    await p.click(`text=${S.fresh}`); await p.wait('.lt-host__draw'); const got = []; for (let i = 0; i < NEW.length; i += 1) got.push(...await draw(p)); assert.deepEqual(sorted(got), sorted(NEW))
  } })),
  { name: '選「接著抽舊名單」：抽過的還在，抽的是舊名單剩下的人；同一份新名單不再問', path: HOME, on: ALL, reducedMotion: true, async run(p, assert) {
    const got = await half(p, NEW); await big(p); await ask(p); await p.click(`text=${S.keep}`); await p.wait('.lt-host__draw')
    got.push(...await draw(p)); assert.equal(new Set(got).size, 3); assert.ok(got.every((x) => OLD.includes(x)), got.join())
    await finish(p); await big(p); await p.wait('.lt-host__draw'); assert.equal(await asked(p), false, '選過了，不再問')
  } },
  { name: '取消：什麼都沒變，再按還是會問；先匯出得獎名單，視窗還開著', path: HOME, on: ['phone', 'desktop'], reducedMotion: true, async run(p, assert) {
    const got = await half(p, NEW); await big(p); await ask(p)
    const f = await p.download(() => p.click(`text=${S.export}`)), csv = f.body.toString('utf8'); assert.ok(got.every((x) => csv.includes(x)), '匯出的有抽過的兩位'); assert.equal(await asked(p), true)
    await p.click('dialog.lt-confirm .lt-confirm__minor button:last-child'); await closed(p); await tab(p, 3); const names = (await texts(p, '.lt-res__name, .lt-res__chip')).join(); assert.ok(got.every((x) => names.includes(x)), '得獎名單還在')
    await big(p); await ask(p)
  } },
  ...[['多加兩個人', [...OLD, '庚七', '辛八']], ['改一個錯字', ['甲壹', ...OLD.slice(1)]], ['拿掉兩個人', OLD.slice(0, 4)]].map(([what, names]) => ({ name: `只是${what}：不問，照舊接著抽這一場`, path: HOME, on: ['phone', 'desktop'], reducedMotion: true, async run(p, assert) {
    const got = await half(p, names); await big(p); await p.wait('.lt-host__draw'); assert.equal(await asked(p), false); got.push(...await draw(p)); assert.ok(got.every((x) => OLD.includes(x)) && new Set(got).size === 3)
  } })),
  { name: '上一場選過「接著抽舊名單」，下一場換回同一份名單還是會問；先匯出再選也可以', path: HOME, on: ['phone', 'desktop'], reducedMotion: true, async run(p, assert) {
    await half(p, NEW); await big(p); await ask(p); await p.download(() => p.click(`text=${S.export}`)); await p.click(`text=${S.keep}`); await p.wait('.lt-host__draw'); await finish(p)
    await typeNames(p, THIRD); await big(p); await ask(p); await p.click(`text=${S.fresh}`); await p.wait('.lt-host__draw'); assert.ok(THIRD.includes((await draw(p))[0])); await finish(p)
    await typeNames(p, NEW); await big(p); await ask(p); await p.click(`text=${S.fresh}`); await p.wait('.lt-host__draw'); assert.ok(NEW.includes((await draw(p))[0]))
  } },
  { name: '投影模式：整份換掉也先問，選新名單就從頭抽新名單', path: HOME, on: ['desktop', 'safari-desktop'], reducedMotion: true, async run(p, assert) {
    await half(p, NEW); await p.click(`text=${home.draw.projector}`); await ask(p); await p.click(`text=${S.fresh}`); await p.wait('dialog.lt-stage[open] .lt-pj')
    await p.key(' '); await p.wait(() => !!document.querySelector('.lt-pj__name'), { timeout: 12000 }); assert.ok(NEW.includes(await p.text('.lt-pj__name')))
  } },
  { name: '重新整理之後按「繼續開獎」：一樣先問', path: HOME, on: ['phone', 'desktop'], reducedMotion: true, async run(p, assert) {
    await half(p, NEW); await p.reload(); await p.wait('.lt-home__restored'); await p.click('.lt-home__restored .b3d-lite'); await ask(p); await p.click(`text=${S.fresh}`); await p.wait('.lt-host__draw'); assert.ok(NEW.includes((await draw(p))[0]))
  } },
]
