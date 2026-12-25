// 框裡還是範例名單時直接貼上（沒有先全選、清空）：整份換掉範例。以前接在游標那裡，範例的「用戶 A」會一起抽（2026-12-26）。
// 貼上、拖曳用模擬的事件，不碰這台電腦的剪貼簿；沒有被擋下來時，照瀏覽器平常的做法把字插在游標那裡
import { HOME, drawTimes, home, msg, sorted, start } from './lt.mjs'
const ALL = ['phone', 'desktop', 'safari', 'safari-desktop'], BOX = '.lt-list__text', NEW = ['王小明', '李小華', '陳大文'], seats = msg('seats')
/** at：游標放在第幾個字 */
const put = (p, q, text, { at = 7, type = 'paste' } = {}) => p.eval((s, t, n, kind) => {
  const el = document.querySelector(s), dt = new DataTransfer(); el.focus(); el.setSelectionRange(n, n); dt.setData('text/plain', t)
  const init = { bubbles: true, cancelable: true }
  const e = kind === 'paste' ? new ClipboardEvent('paste', { ...init, clipboardData: dt }) : new DragEvent('drop', { ...init, dataTransfer: dt })
  if (el.dispatchEvent(e)) document.execCommand('insertText', false, t)
}, q, text, at, type)
const value = (p, q) => p.eval((s) => document.querySelector(s).value, q)
const lines = NEW.join('\n')

export default [
  { name: '首頁：範例還在就貼上，只剩自己的名單，抽得到的都是自己的人；再貼一次接在後面', path: HOME, on: ALL, reducedMotion: true, async run(p, assert) {
    assert.ok((await value(p, BOX)).includes('用戶'), '一開始是範例')
    await put(p, BOX, lines); await p.wait((q, v) => document.querySelector(q).value === v, { args: [BOX, lines] })
    assert.equal(await p.count('.lt-list .lt-badge--yellow'), 0, '「範例」標籤要收起來')
    await put(p, BOX, '\n林志豪', { at: lines.length }); assert.equal(await value(p, BOX), `${lines}\n林志豪`, '已經是自己的名單，照平常接在游標那裡')
    await start(p); assert.deepEqual(sorted((await drawTimes(p, 4)).flat()), sorted([...NEW, '林志豪']))
  } },
  { name: '首頁：拖一段字進來也整份換掉；換掉後清空，「載入範例」回得來', path: HOME, on: ['desktop', 'safari-desktop'], reducedMotion: true, async run(p, assert) {
    const was = await value(p, BOX)
    await put(p, BOX, lines, { type: 'drop' }); await p.wait((q, v) => document.querySelector(q).value === v, { args: [BOX, lines] })
    await p.fill(BOX, ''); await p.click(`text=${home.list.loadSample}`); assert.equal(await value(p, BOX), was)
  } },
  { name: '首頁：範例上改一個字，其他範例都留著', path: HOME, on: ['desktop', 'safari'], reducedMotion: true, async run(p, assert) {
    const was = await value(p, BOX)
    await p.eval((s) => { const el = document.querySelector(s); el.focus(); el.setSelectionRange(0, 0) }, BOX); await p.type('王'); assert.equal(await value(p, BOX), `王${was}`)
  } },
  { name: '首頁：範例還在就貼上表格，照表格認姓名那一欄', path: HOME, on: ['desktop'], reducedMotion: true, async run(p, assert) {
    await put(p, BOX, '編號\t姓名\t部門\n1\t王小明\t業務部\n2\t李小華\t研發部'); await start(p)
    assert.deepEqual(sorted((await drawTimes(p, 2)).flat()), sorted(['王小明', '李小華']))
  } },
  { name: '分組：範例還在就貼上，只剩自己的名單', path: `${HOME}teams/`, on: ALL, reducedMotion: true, async run(p, assert) {
    await put(p, '#lt-teams-list', lines); await p.wait((q, v) => document.querySelector(q).value === v, { args: ['#lt-teams-list', lines] })
    assert.equal(await p.count('.lt-teams__head:has(+ label) .lt-teams__badge'), 0); assert.match(await p.text('.lt-teams__pill'), /3/)
    await put(p, '#lt-teams-list', '\n林志豪', { at: lines.length }); assert.equal(await value(p, '#lt-teams-list'), `${lines}\n林志豪`)
  } },
  { name: '座位：名單視窗裡是範例班級，貼上就整份換掉；用過之後再打開，貼上照平常', path: `${HOME}seats/`, on: ALL, reducedMotion: true, async run(p, assert) {
    const T = '.lt-seats-roster__text', open = async () => { await p.click('[data-seats-edit]'); await p.wait((q) => document.querySelector(q)?.offsetParent, { args: [T] }) }
    await open(); assert.ok((await value(p, T)).includes('用戶'))
    await put(p, T, lines); assert.equal(await value(p, T), lines)
    await p.click(`text=${seats.roster.apply}`); await p.wait((q) => !document.querySelector(q)?.offsetParent, { args: [T] })
    await open(); assert.equal(await value(p, T), lines); await put(p, T, '\n林志豪', { at: lines.length }); assert.equal(await value(p, T), `${lines}\n林志豪`)
  } },
]
