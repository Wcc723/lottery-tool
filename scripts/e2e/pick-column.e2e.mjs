// 名單沒有寫哪一欄是姓名：看得出來就抽人名，看不準就先問，不會默默抽到編號、部門（2026-12-26）
import { HOME, draw, home, sorted, start, tab, texts } from './lt.mjs'
const C = home.list.column, ALL = ['phone', 'desktop', 'safari', 'safari-desktop'], T = (s) => s.replaceAll('⏎', '\n').replaceAll('|', '\t')
const paste = async (p, text) => { await tab(p, 1); await p.fill('.lt-list__text', T(text)) }
const NICK = '1|小明⏎2|小花⏎3|大熊', PEOPLE = ['小明', '小花', '大熊'], big = (p) => p.click(p.phone ? '.lt-bar__btn' : '.lt-home__start')
const ask = (p) => p.wait('dialog.lt-confirm[open]')

export default [
  { name: '沒有欄名、編號在前：抽到的是人，不是編號，也不多問', path: HOME, on: ALL, reducedMotion: true, async run(p, assert) {
    await paste(p, '1|王小明|業務部⏎2|李小華|研發部⏎3|陳大文|業務部'); await start(p)
    const got = [...await draw(p), ...await draw(p), ...await draw(p)]; assert.deepEqual(sorted(got), sorted(['王小明', '李小華', '陳大文']))
  } },
  { name: '看不準：先寫清楚會抽到什麼、打開欄位；開始前先問，去選欄位就抽對人', path: HOME, on: ALL, reducedMotion: true, async run(p, assert) {
    await paste(p, NICK); await p.wait('.lt-list__unsure'); assert.ok((await p.text('.lt-list__unsure')).includes('「1」')); assert.equal(await p.eval(() => !!document.querySelector('.lt-list__cols select')), true, '欄位選單打開了')
    await big(p); await ask(p); assert.ok((await p.text('dialog.lt-confirm')).includes('「1」')); assert.deepEqual((await texts(p, 'dialog.lt-confirm button')).slice(0, 2), [C.pick, C.keep])
    await p.click(`text=${C.pick}`); await p.wait(() => document.activeElement?.matches('.lt-list__cols select')); assert.equal(await p.eval(() => !!document.querySelector('.lt-host__draw')), false, '還沒開始')
    await p.eval(() => { const e = document.querySelector('.lt-list__cols select'); e.value = '1'; e.dispatchEvent(new Event('change', { bubbles: true })) }); await p.wait(() => !document.querySelector('.lt-list__unsure')); await start(p)
    const got = [...await draw(p), ...await draw(p), ...await draw(p)]; assert.deepEqual(sorted(got), sorted(PEOPLE))
  } },
  { name: '就抽這一欄：照選的抽，重新整理之後不再問', path: HOME, on: ['phone', 'desktop'], reducedMotion: true, async run(p, assert) {
    await paste(p, NICK); await big(p); await ask(p); await p.click(`text=${C.keep}`); await p.wait('.lt-host__draw'); assert.match((await draw(p))[0], /^[123]$/)
    await p.reload(); await tab(p, 1); await p.wait('.lt-list__text'); assert.equal(await p.eval(() => !!document.querySelector('.lt-list__unsure')), false)
  } },
  { name: '取消：沒有開始；投影模式也會先問', path: HOME, on: ['desktop', 'safari-desktop'], reducedMotion: true, async run(p, assert) {
    await paste(p, NICK); await p.click(`text=${home.draw.projector}`); await ask(p); await p.key('Escape'); await p.wait(() => !document.querySelector('dialog.lt-confirm[open]')); assert.equal(await p.eval(() => !!document.querySelector('dialog.lt-stage[open]')), false)
    await p.click(`text=${home.draw.projector}`); await ask(p); await p.click(`text=${C.keep}`); await p.wait('dialog.lt-stage[open] .lt-pj')
  } },
  { name: '抽到一半整份換成看不準的名單：先問抽哪一份，再問抽哪一欄', path: HOME, on: ['phone', 'desktop'], reducedMotion: true, async run(p, assert) {
    await paste(p, '甲一⏎乙二⏎丙三'); await start(p); await draw(p); await p.click(`text=${home.host.end}`); await p.wait('.lt-res__tile'); await paste(p, NICK)
    await p.click(p.phone ? '.lt-bar__btn' : '.lt-home__actrow .b3d-lite'); await ask(p); await p.click(`text=${home.draw.swap.fresh}`); await p.wait((t) => document.querySelector('dialog.lt-confirm[open]')?.innerText.includes(t), { args: [C.title] })
    await p.click(`text=${C.keep}`); await p.wait('.lt-host__draw'); assert.match((await draw(p))[0], /^[123]$/)
  } },
]
