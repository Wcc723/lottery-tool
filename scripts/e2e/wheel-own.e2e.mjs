// 轉盤：指針停的那一格，是不是公布的那個名字；拿掉再轉、放回、紀錄 CSV
import { HOME, msg, sorted, texts } from './lt.mjs'
const WHEEL = `${HOME}wheel/`, w = msg('wheel'), FOUR = ['紅茶', '拿鐵', '果汁', '開水'], ROWS = '[data-wheel-log-body] tr'
/** 指針指到哪個字。拿指針的尖端（整個形狀離圓心最近的那一點）在畫面上的位置算角度，不假設它在正上方；角度最近的字就是那一格（每格一樣大才可以這樣算）。指針要看得見、尖端要在盤子上 */
const under = async (p) => { await p.wait('.lt-wheel-stage__pointer', { why: '看得見的指針' }); return p.eval(() => {
  const pin = document.querySelector('.lt-wheel-stage__pointer'), m = pin.getScreenCTM(), rim = document.querySelector('.lt-wheel-stage__rim').getBoundingClientRect(), cx = rim.x + rim.width / 2, cy = rim.y + rim.height / 2
  const [far, tip] = Array.from({ length: 201 }, (_, i) => { const q = pin.getPointAtLength(pin.getTotalLength() * i / 200).matrixTransform(m); return [Math.hypot(q.x - cx, q.y - cy), Math.atan2(q.y - cy, q.x - cx)] }).sort((a, b) => a[0] - b[0])[0]
  if (far > rim.width / 2) return '指針沒有碰到盤子'
  const off = (r) => Math.abs(Math.atan2(Math.sin(r - tip), Math.cos(r - tip)))
  return [...document.querySelectorAll('.lt-wheel-labels text')].map((t) => { const r = t.getBoundingClientRect(); return [off(Math.atan2(r.y + r.height / 2 - cy, r.x + r.width / 2 - cx)), t.textContent.trim()] }).sort((a, b) => a[0] - b[0])[0][1]
}) }
async function add(p, list) { await p.fill('[data-wheel-quick]', list.join('\n')); await p.click('[data-wheel-quick-submit]'); await p.wait((n) => document.querySelectorAll('.lt-wheel-items__row').length === n, { args: [list.length] }) }
/** 轉一次，等紀錄多一列、盤子停下來，回公布的名字 */
async function spin(p, button = '.lt-wheel__main [data-wheel-spin]') {
  const n = await p.count(ROWS); await p.click(button)
  await p.wait((q, k) => document.querySelectorAll(q).length === k && !document.querySelector('[data-wheel-result].is-spinning'), { args: [ROWS, n + 1], timeout: 15000 })
  return p.text('[data-wheel-result-name]')
}
export default [
  { name: '轉盤真的轉：停下來指針指的那一格，就是公布的名字', path: WHEEL, on: ['phone', 'safari'], async run(p, assert) {
    await add(p, FOUR)
    for (let i = 0; i < 2; i += 1) { const said = await spin(p); assert.ok(FOUR.includes(said)); assert.equal(await under(p), said, '指針指的跟公布的不一樣') }
  } },
  { name: '不播動畫連轉六次：指針、公布的名字、紀錄三個都一樣', path: WHEEL, on: ['desktop'], reducedMotion: true, async run(p, assert) {
    await add(p, FOUR); const all = []
    for (let i = 0; i < 6; i += 1) { const said = await spin(p); assert.equal(await under(p), said, `第 ${i + 1} 次指針指的跟公布的不一樣`); all.unshift(said) }
    assert.deepEqual(await texts(p, '.lt-wheel-log__name'), all, '紀錄由新到舊應該跟公布的一樣')
  } },
  { name: '抽過就拿掉：三個項目剛好各轉到一次，全部放回之後又都在', path: WHEEL, on: ['phone', 'desktop'], reducedMotion: true, async run(p, assert) {
    // 手機有「拿掉再轉」的按鈕，電腦那顆是收起來的，用右邊的「抽中自動移除」
    await add(p, FOUR.slice(0, 3)); if (!p.phone) await p.click('[data-wheel-autoremove]')
    const got = [await spin(p)]; for (let i = 0; i < 2; i += 1) got.push(await spin(p, p.phone ? '.lt-wheel__main [data-wheel-again]' : undefined))
    assert.deepEqual(sorted(got), sorted(FOUR.slice(0, 3)), '轉過的又轉到了')
    assert.equal(await p.count('.lt-wheel-items__row'), p.phone ? 1 : 0, '轉過的還留在清單上')
    await p.click('[data-wheel-restore-all]'); await p.wait(() => document.querySelectorAll('.lt-wheel-items__row').length === 3)
    assert.deepEqual(sorted(await texts(p, '.lt-wheel-items__name')), sorted(FOUR.slice(0, 3)))
  } },
  { name: '匯出轉盤紀錄：打開 CSV 是每一轉的結果，照先後順序', path: WHEEL, on: ['desktop'], reducedMotion: true, async run(p, assert) {
    await add(p, FOUR); const said = [await spin(p), await spin(p), await spin(p)], f = await p.download(() => p.click('[data-wheel-export]'))
    assert.match(f.name, /^lottery-tool-wheel-\d{8}-\d{4}\.csv$/); const rows = f.body.toString('utf8').replace(/^\ufeff/, '').trim().split('\r\n').map((x) => x.split(','))
    assert.deepEqual([rows[0][0], rows[0][2]], [w.log.csv.index, w.log.csv.result]); assert.deepEqual(rows.slice(1).map((r) => [r[0], r[2]]), said.map((x, i) => [String(i + 1), x]))
  } },
  { name: '要不要轉盤：指針指的、大字、次數、最近紀錄都是同一個', path: `${HOME}yes-or-no-wheel/`, on: ['phone', 'desktop'], reducedMotion: true, async run(p, assert) {
    const said = []
    for (let i = 1; i <= 4; i += 1) {
      await p.click('[data-wheel-spin]'); await p.wait((n) => document.querySelectorAll('[data-yn-recent] li').length === n, { args: [i], timeout: 15000 })
      said.push(await p.text('[data-yn-big]')); assert.equal(await under(p), said[i - 1], '指針指的跟大字不一樣')
    }
    assert.deepEqual(await texts(p, '[data-yn-recent] li'), said)
    const counts = await p.eval(() => Object.fromEntries([...document.querySelectorAll('[data-yn-counts] > div')].map((d) => [d.querySelector('dt').innerText.trim(), Number(d.querySelector('dd').innerText)])))
    for (const [k, n] of Object.entries(counts)) assert.equal(n, said.filter((x) => x === k).length, `${k} 的次數不對`)
  } },
]
