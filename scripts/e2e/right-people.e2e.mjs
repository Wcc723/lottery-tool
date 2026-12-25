// 抽的一定是畫面上那份名單（2026-12-25 走查：正式站會抽到別人）。只看使用者看得到的：人數、提醒、投影上的名字。
import { HOME, draw, finish, home, start, tab, texts, typeNames, typePrizes } from './lt.mjs'

const NAMES = Array.from({ length: 12 }, (_, i) => `真員工${i + 1}`)

export default [
  {
    name: '抽過之後名單換掉一個人、人數沒變：一樣提醒這一場還是舊名單',
    path: HOME,
    async run(p, assert) {
      const note = async () => { await tab(p, 1); return (await texts(p, '.lt-home__stale, .lt-bar__note')).filter((x) => x.includes(home.draw.stale)).length }
      await typeNames(p, NAMES); await start(p); await draw(p); await finish(p)
      assert.equal(await note(), 0, '名單沒動，不提醒')
      await typeNames(p, ['新來的人', ...NAMES.slice(1)])
      assert.equal(await note(), 1, '換掉一個人，要提醒')
      await typeNames(p, NAMES)
      assert.equal(await note(), 0, '改回來就不提醒')
    },
  },
]
