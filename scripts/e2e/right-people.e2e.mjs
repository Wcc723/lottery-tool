// 抽的一定是畫面上那份名單（2026-12-25 走查：正式站會抽到別人）。只看使用者看得到的：人數、提醒、投影上的名字。
import { HOME, draw, finish, home, msg, start, tab, texts, typeNames, typePrizes } from './lt.mjs'

const NAMES = Array.from({ length: 12 }, (_, i) => `真員工${i + 1}`)
const C = (k) => `[data-lt-comments="${k}"]`
// Facebook 複製下來的樣子：名字、留言、時間、讚、回覆
const PASTE = ['甲同學', '乙同學', '丙同學'].map((n) => [n, '我要報名', '4天', '讚', '回覆'].join('\n')).join('\n')
/** 直接貼一份名單，等人數變成 n */
const paste = async (p, rows, n) => { await tab(p, 1); await p.fill('.lt-list__text', rows.map((r) => r.join('\t')).join('\n')); await p.wait((want) => document.querySelector('.lt-list .lt-pill').innerText.trim() === want, { args: [home.list.count.replace('{n}', n)] }) }
/** 首頁的「投影模式」（電腦才有） */
const openProjector = async (p) => { await p.click(`text=${home.draw.projector}`); await p.wait('dialog.lt-stage[open] .lt-pj') }
/** 關掉投影，再按「結束並看結果」回設定頁 */
const leave = async (p) => { await p.click('.lt-pj__close'); await p.wait(() => !document.querySelector('dialog.lt-stage[open]')); await p.click(`text=${home.host.end}`); await p.wait('.lt-home__start') }
/** 投影上按空白鍵抽一次，回大字的名字（一次抽一位） */
const drawOnStage = async (p) => { await p.key(' '); await p.wait(() => !!document.querySelector('.lt-pj__name'), { timeout: 12000 }); return p.text('.lt-pj__name') }

export default [
  {
    name: '抽過之後名單換掉一個人、人數沒變：一樣提醒這一場還是舊名單',
    path: HOME,
    async run(p, assert) {
      const note = async () => { await tab(p, 1); return (await texts(p, '.lt-home__stale, .lt-bar__why')).filter((x) => x.includes(home.draw.stale)).length }
      await typeNames(p, NAMES); await start(p); await draw(p); await finish(p)
      assert.equal(await note(), 0, '名單沒動，不提醒')
      await typeNames(p, ['新來的人', ...NAMES.slice(1)])
      assert.equal(await note(), 1, '換掉一個人，要提醒')
      await typeNames(p, NAMES)
      assert.equal(await note(), 0, '改回來就不提醒')
    },
  },
  {
    name: '先開投影看過範例，再換成自己的名單：投影抽的是自己的人，不問也不接舊的',
    path: HOME, on: ['desktop'],
    async run(p, assert) {
      await openProjector(p); const left = await p.text('.lt-pj__left'); await leave(p)
      await typeNames(p, NAMES)
      assert.deepEqual(await texts(p, '.lt-home__stale'), [], '還沒抽過，沒有「這一場」可以提醒')
      await openProjector(p); assert.notEqual(await p.text('.lt-pj__left'), left); assert.ok((await p.text('.lt-pj__left')).includes('12'), '還剩 12 人')
      assert.ok(NAMES.includes(await drawOnStage(p)), '抽到的是自己名單上的人')
    },
  },
  {
    name: '用範例試抽過一位，再換成自己的名單按投影模式：先問要不要重開；取消不會少人，確定就用自己的名單',
    path: HOME, on: ['desktop'],
    async run(p, assert) {
      await openProjector(p); const sample = await drawOnStage(p); await leave(p); await typeNames(p, NAMES)
      const ask = async () => { await p.click(`text=${home.draw.projector}`); await p.wait('dialog.lt-confirm[open]') }
      await ask(); await p.key('Escape'); await p.wait(() => !document.querySelector('dialog.lt-confirm[open]'))
      assert.equal(await p.eval(() => !!document.querySelector('.lt-pj')), false); assert.ok((await texts(p, '.lt-res__name, .lt-res__chip')).join().includes(sample), '取消之後得獎名單還在')
      await ask(); await p.click(`text=${home.draw.restart.confirm}`); await p.wait('dialog.lt-stage[open] .lt-pj')
      assert.ok(NAMES.includes(await drawOnStage(p)))
    },
  },
  {
    name: '抽到一半、什麼都沒改：按投影模式直接接著抽，不問',
    path: HOME, on: ['desktop'],
    async run(p, assert) {
      await typeNames(p, NAMES); await start(p); const [first] = await draw(p); await finish(p)
      await p.reload(); await openProjector(p); assert.ok((await p.text('.lt-pj')).includes(first), '投影上看得到剛剛抽出的人')
      assert.equal(await p.eval(() => !!document.querySelector('dialog.lt-confirm[open]')), false)
    },
  },
  {
    name: '留言抽獎：看過範例的投影再貼自己的留言，抽的是自己的；重新整理後框裡變回範例，也不會拿範例蓋掉自己那一場',
    path: `${HOME}comments/`, on: ['desktop'],
    async run(p, assert) {
      await openProjector(p); await leave(p)
      await p.click(`${C('platform')} label:has(input[value="fb"])`); await p.fill(C('paste'), PASTE)
      await p.wait((q) => document.querySelector(q).innerText.trim() === '3', { args: [C('eligible')] })
      await openProjector(p); assert.ok((await p.text('.lt-pj__left')).includes('3'))
      await p.reload(); assert.ok((await p.text('.lt-cm')).includes(msg('comments').list?.sampleBadge ?? home.list.sampleBadge), '重新整理後框裡是範例')
      await openProjector(p); assert.ok((await p.text('.lt-pj__left')).includes('3'), '還是自己的三位')
      assert.match(await drawOnStage(p), /^[甲乙丙]同學$/)
    },
  },
  {
    name: '沒有表頭、第一個人的部門是「總公司」：三個人都在名單裡，抽完三位剛好是這三個人',
    path: HOME, on: ['phone', 'desktop', 'safari'],
    async run(p, assert) {
      await paste(p, [['王小明', '總公司', 'A001'], ['李小華', '台北分公司', 'A002'], ['陳大文', '總公司', 'A003']], 3)
      await start(p); assert.deepEqual([...await draw(p), ...await draw(p), ...await draw(p)].sort(), ['王小明', '李小華', '陳大文'].sort())
    },
  },
  {
    name: '上面有一列標題、欄名寫成「姓　名」：標題和欄名都不會被抽到，畫面寫出略過了哪一行',
    path: HOME, on: ['phone', 'desktop', 'safari'],
    async run(p, assert) {
      await paste(p, [['2026 尾牙抽獎名單', '', ''], ['姓　名', '部　門', '員編'], ['王小明', '業務部', 'A001'], ['李小華', '研發部', 'A002']], 2)
      const note = home.list.colNote.titles.replace('{n}', 1).replace('{names}', '2026 尾牙抽獎名單')
      assert.ok((await texts(p, '.lt-list__colnote')).includes(note), '寫出略過的標題')
      await start(p); assert.deepEqual([...await draw(p), ...await draw(p)].sort(), ['王小明', '李小華'].sort())
    },
  },
  {
    name: '獎抽滿了連按兩下：只換到下一個獎，不會順便抽掉；停一下再按才抽',
    path: HOME, on: ['phone', 'desktop'], reducedMotion: true,
    async run(p, assert) {
      const prize = () => p.text('.lt-host__prize-name'), pause = () => p.eval(() => new Promise((r) => setTimeout(r, 600)))
      await typeNames(p, NAMES); await typePrizes(p, [['小獎', 1], ['大獎', 1]]); await start(p)
      const [first] = await draw(p); const before = await prize()
      await p.eval(() => { const b = document.querySelector('.lt-host__draw'); b.click(); b.click() }); await pause()
      assert.deepEqual(await texts(p, '.lt-host__win'), [], '下一個獎還沒有人得獎'); assert.notEqual(await prize(), before, '換到下一個獎了')
      const [second] = await draw(p); assert.ok(NAMES.includes(second) && second !== first)
    },
  },
  {
    name: '上一份名單改成抽第二欄，再貼一份全新的：重新看哪一欄是名字，不會抽到部門',
    path: HOME, on: ['desktop'],
    async run(p, assert) {
      await paste(p, [['1001', '張三'], ['1002', '李四']], 2)
      await p.click(`text=${home.list.columns.toggle}`); await p.eval(() => { const s = document.querySelector('.lt-list__cols select'); s.value = '1'; s.dispatchEvent(new Event('change', { bubbles: true })) })
      await paste(p, [['姓名', '部門'], ['王小明', '業務部'], ['李小華', '研發部'], ['陳大文', '人資部']], 3)
      await start(p); assert.ok(['王小明', '李小華', '陳大文'].includes((await draw(p))[0]))
    },
  },
  {
    name: '改成抽另一欄之後：在名單裡加一個人不會跳回來；全選貼上另一份，就算第一行一樣也重新看',
    path: HOME, on: ['desktop', 'safari'],
    async run(p, assert) {
      const col = () => p.eval(() => document.querySelector('.lt-list__cols select')?.value ?? '')
      await paste(p, [['部門', '人員'], ['業務部', '張三'], ['研發部', '李四']], 2)
      await p.click(`text=${home.list.columns.toggle}`); await p.eval(() => { const s = document.querySelector('.lt-list__cols select'); s.value = '0'; s.dispatchEvent(new Event('change', { bubbles: true })) })
      await p.eval(() => { const t = document.querySelector('.lt-list__text'); t.focus(); t.setSelectionRange(t.value.length, t.value.length) }); await p.type('\n人資部\t王五')
      await p.wait((want) => document.querySelector('.lt-list .lt-pill').innerText.trim() === want, { args: [home.list.count.replace('{n}', 3)] }); assert.equal(await col(), '0', '加一個人，選好的欄位不變')
      await paste(p, [['部門', '人員'], ['財務部', '王小明'], ['工程部', '李小華']], 2)
      await start(p); assert.deepEqual([...await draw(p), ...await draw(p)].sort(), ['王小明', '李小華'].sort())
    },
  },
  ...[['每行寫「姓名，部門」（全形逗號）', [['王小明，業務部'], ['李小華，工程部']]], ['表頭寫「部門名稱、姓名」', [['部門名稱', '姓名'], ['業務部', '王小明'], ['工程部', '李小華']]]].map(([what, rows]) => ({
    name: `${what}：抽的都是人，不是部門`,
    path: HOME, on: ['phone', 'desktop'],
    async run(p, assert) { await paste(p, rows, 2); await start(p); assert.deepEqual([...await draw(p), ...await draw(p)].sort(), ['王小明', '李小華'].sort()) },
  })),
  {
    name: '抽過自己的名單，再自己按「範例」按投影模式：先問，不會投影出舊的那一場',
    path: HOME, on: ['desktop'],
    async run(p, assert) {
      await typeNames(p, NAMES); await start(p); await draw(p); await finish(p)
      await p.fill('.lt-list__text', ''); await p.click(`text=${home.list.loadSample}`); await p.wait('.lt-home__stale')
      await p.click(`text=${home.draw.projector}`); await p.wait('dialog.lt-confirm[open]')
    },
  },
]
