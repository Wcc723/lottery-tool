// 同一台電腦開兩個分頁（一個控制、一個投影，或早上開著忘了關的）：2026-12-25 以前，舊分頁改一個字就把自己的舊內容整份存回去，
// 另一個分頁抽出的得獎人全部不見。這裡真的開兩個分頁、共用儲存空間，看的是「最後存著的」和「兩邊畫面上的」得獎人。
import { HOME, KEY, saved, setValue, sleep, waitSaved } from './biglist.mjs'

const NAMES = Array.from({ length: 20 }, (_, i) => `同事${String(i + 1).padStart(2, '0')}`).join('\n')
const LIST = '.lt-list__text'
const clickText = async (p, scope, text) => {
  await p.waitFor((s, t) => { document.querySelectorAll('[data-e2e]').forEach((e) => e.removeAttribute('data-e2e')); const b = [...document.querySelectorAll(`${s} button`)].find((e) => e.textContent.includes(t) && e.getClientRects().length); b?.setAttribute('data-e2e', '1'); return !!b }, { args: [scope, text] })
  await p.click('[data-e2e]')
}
const drawOne = async (p, n) => { await p.click('.lt-host__draw'); await waitSaved(p, n) }
const winners = async (p) => (await saved(p))?.records.map((r) => r.name) ?? []
const has = (p, names) => p.waitFor((list) => list.every((n) => document.querySelector('#app').innerText.includes(n) || [...document.querySelectorAll('dialog')].some((d) => d.innerText.includes(n))), { args: [names] })

export default async ({ browser, assert, log }) => {
  const size = { width: 1280, height: 900, reducedMotion: true }
  /** 開第一個分頁、貼名單、存好，再開第二個分頁（讀到同一份） */
  const pair = async () => {
    const a = await browser.newPage({ ...size, isolated: true })
    await a.goto(HOME); await setValue(a, LIST, NAMES)
    await a.waitFor((k) => (localStorage.getItem(k) ?? '').includes('同事20'), { args: [KEY] })
    const b = await browser.newPage({ ...size, beside: a })
    await b.goto(HOME); assert.equal(await b.evaluate((s) => document.querySelector(s).value, LIST), NAMES, '第二個分頁讀到同一份名單')
    return [a, b]
  }

  {
    const [a, b] = await pair()
    await clickText(a, '.lt-card', '開始抽獎'); await a.waitFor('.lt-host__draw')
    await drawOne(a, 1); await drawOne(a, 2)
    const won = await winners(a)
    await has(b, won) // 舊分頁馬上看得到得獎人
    await setValue(b, LIST, `${NAMES}\n遲到的人`); await sleep(1200)
    assert.deepEqual(await winners(b), won, '舊分頁改名單，得獎人還在')
    await drawOne(a, 3)
    assert.deepEqual((await winners(a)).slice(0, 2), won, '繼續抽，前面抽的還在')
    await a.goto(HOME); await has(a, await winners(b)); assert.deepEqual(a.problems(), []); assert.deepEqual(b.problems(), [])
    await a.close(); await b.close()
    log('一邊抽、另一邊改名單：得獎人都在')
  }
  {
    // 沒收到通知的分頁（電腦睡著、手機切到別的 App）：寫之前自己先看一次
    const [a, b] = await pair()
    await b.evaluate(() => { window.addEventListener('storage', (e) => e.stopImmediatePropagation(), true); return true })
    await clickText(a, '.lt-card', '開始抽獎'); await a.waitFor('.lt-host__draw'); await drawOne(a, 1)
    const won = await winners(a)
    await setValue(b, LIST, `${NAMES}\n遲到的人`)
    await b.waitFor((k) => localStorage.getItem(k).includes('遲到的人'), { args: [KEY] })
    assert.deepEqual(await winners(b), won, '改的名單存進去了，得獎人也還在'); await has(b, won)
    await a.close(); await b.close()
    log('沒收到通知的分頁：寫之前先看一次')
  }
  {
    // 一個分頁投影、一個分頁控制
    const [a, b] = await pair()
    await clickText(b, '.lt-card', '投影模式'); await b.waitFor('dialog.lt-stage[open] .lt-pj')
    await b.waitFor((k) => !!JSON.parse(localStorage.getItem(k)).data.event, { args: [KEY] })
    await clickText(a, '.lt-card', '繼續開獎'); await a.waitFor('.lt-host__draw'); await drawOne(a, 1)
    const won = await winners(a); await has(b, won)
    assert.ok(await b.evaluate(() => !!document.querySelector('dialog.lt-stage[open] .lt-pj')), '投影沒有被關掉')
    await b.key(' '); await waitSaved(b, 2)
    const both = await winners(b); assert.equal(both[0], won[0]); assert.equal(new Set(both).size, 2, '投影接著抽，不會抽到同一個人'); await has(a, both)
    // 投影開著時，另一個分頁清除進度：投影上的得獎人不能不見
    await a.evaluate((k) => { localStorage.removeItem(k); return true }, KEY); await sleep(300)
    await has(b, [both[1]]); assert.ok(await b.evaluate(() => !!document.querySelector('dialog.lt-stage[open] .lt-pj')))
    await a.close(); await b.close()
    log('一邊控制、一邊投影：兩邊是同一場')
  }
  {
    // 撤銷、改標題、換名單各在一個分頁：沒有一個被另一邊的舊內容蓋回去
    const [a, b] = await pair()
    await clickText(a, '.lt-card', '開始抽獎'); await a.waitFor('.lt-host__draw'); await drawOne(a, 1); await drawOne(a, 2)
    const [first, second] = await winners(a); await has(b, [first, second])
    // B 正在改名單（還沒存），A 撤銷
    await setValue(b, LIST, `${NAMES}\n遲到的人`)
    await clickText(a, '.lt-host', '撤銷上一次'); await clickText(a, 'dialog[open]', '撤銷'); await waitSaved(a, 1)
    await b.waitFor((k) => localStorage.getItem(k).includes('遲到的人'), { args: [KEY] }); await sleep(900)
    assert.deepEqual(await winners(b), [first], '撤銷的人沒有被寫回來'); assert.ok(!(await b.evaluate(() => document.querySelector('.lt-res')?.innerText ?? '')).includes(second), '舊分頁的畫面也拿掉了')
    // 換版前就開著的舊分頁把自己的舊內容（還沒有人得獎、沒有 tabs 記號）寫進來：得獎的人要留著，而且要存回去
    await b.evaluate((k) => { const d = JSON.parse(localStorage.getItem(k)); d.data.event.records = []; d.data.event.undo = []; delete d.data.tabs; localStorage.setItem(k, JSON.stringify(d)); return true }, KEY)
    await waitSaved(a, 1); assert.deepEqual(await winners(a), [first], '舊分頁蓋不掉得獎的人')
    // 同一秒兩邊各改一格：都留著
    await setValue(b, LIST, `${NAMES}\n遲到的人\n更晚到的人`); await setValue(a, '.lt-prize input[inputmode="numeric"]', 7).catch(() => {}); await sleep(900)
    assert.ok((await b.evaluate((k) => localStorage.getItem(k), KEY)).includes('更晚到的人')); assert.deepEqual(await winners(a), [first])
    await a.close(); await b.close()
    log('撤銷、改名單各在一個分頁：都留著')
  }
  {
    // 換過名單、正在問「要抽哪一份」時，另一個分頁又換了一份：照新的再問一次，不能直接放行
    const [a, b] = await pair(), more = (x) => Array.from({ length: 6 }, (_, i) => `${x}${i + 1}`).join('\n')
    await clickText(a, '.lt-card', '開始抽獎'); await a.waitFor('.lt-host__draw'); await drawOne(a, 1); await clickText(a, '.lt-host', '結束')
    await setValue(a, LIST, more('新同事')); await b.waitFor((s) => document.querySelector(s).value.includes('新同事6'), { args: [LIST] })
    await clickText(a, '.lt-home__actrow', '繼續開獎'); await a.waitFor('dialog.lt-confirm[open]')
    await setValue(b, LIST, more('再換')); await a.waitFor((s) => document.querySelector(s).value.includes('再換6'), { args: [LIST] })
    await clickText(a, 'dialog.lt-confirm', '接著抽舊名單'); await a.waitFor('dialog.lt-confirm[open]'); assert.equal(await a.evaluate(() => !!document.querySelector('.lt-host__draw')), false, '還沒開始抽')
    await clickText(a, 'dialog.lt-confirm', '用新名單重新開始'); await a.waitFor('.lt-host__draw'); await drawOne(a, 1); assert.match((await winners(a))[0], /^再換/)
    await a.close(); await b.close()
    log('正在問要抽哪一份時，另一個分頁又換名單：再問一次')
  }
  {
    // 分組投影開著，另一個分頁清掉：不能剩一片空白出不去
    const a = await browser.newPage({ ...size, isolated: true }); await a.goto(`${HOME}teams/`)
    await setValue(a, '#lt-teams-list', NAMES); await a.click('.lt-teams__start'); await a.waitFor('.lt-teams-results .lt-teams-gcard'); await a.waitFor(() => (localStorage.getItem('cs-lottery-tool-teams') ?? '').includes('同事20'))
    const b = await browser.newPage({ ...size, beside: a }); await b.goto(`${HOME}teams/`); await b.waitFor('.lt-teams-results .lt-teams-gcard')
    await b.click('.lt-teams-results__present'); await b.waitFor('dialog.lt-stage[open] .lt-teams-present')
    await a.evaluate(() => { localStorage.removeItem('cs-lottery-tool-teams'); return true })
    await b.waitFor(() => !document.querySelector('dialog.lt-stage[open]') || !!document.querySelector('dialog.lt-stage[open] button'))
    await a.close(); await b.close()
    log('分組投影：另一個分頁清掉也出得去')
  }
  {
    // 清除進度：閒著的分頁跟著清，不會又把舊的存回去
    const [a, b] = await pair()
    await b.evaluate((k) => { localStorage.removeItem(k); return true }, KEY)
    await a.waitFor((s, n) => document.querySelector(s).value !== n, { args: [LIST, NAMES] }); await sleep(900)
    assert.equal(await a.evaluate((k) => localStorage.getItem(k), KEY), null, '沒有把舊的存回去')
    await a.close(); await b.close()
    log('清除進度：另一個分頁跟著清')
  }
}
