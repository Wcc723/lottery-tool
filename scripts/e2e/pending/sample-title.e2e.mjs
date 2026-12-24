// 還沒修：首頁換成自己的名單、自己的獎項之後，範例的活動名稱「年終抽獎」還留著，複製的得獎名單第一行就是「年終抽獎 得獎名單」。
// 手機的活動名稱收在「更多設定」裡，抽完貼到群組才會發現。留言抽獎那頁 2026-12-24 已經改成換掉就清空，首頁沒有。
// 修好之後把這個檔搬到上一層，和 results-own.e2e.mjs 一起跑
import { HOME, drawTimes, finish, home, start, typeNames, typePrizes } from '../lt.mjs'
export default [
  { name: '沒取活動名稱：複製的得獎名單不會寫上範例的「年終抽獎」', path: HOME, on: ['phone', 'desktop'], reducedMotion: true, async run(p, assert) {
    const sample = home.session.sample.title
    await typeNames(p, ['王小明', '李美華', '陳大文']); await typePrizes(p, [['咖啡券', 1]]); await start(p); await drawTimes(p, 1); await finish(p)
    await p.click('.lt-res__btns button:nth-of-type(1)'); await p.wait(() => window.__e2e.clip.length > 0)
    const text = (await p.clipboard()).at(-1); assert.ok(!text.includes(sample), `複製到的是：${text}`)
  } },
]
