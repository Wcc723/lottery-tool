// 骨架的操作測試：PAGES 的每個「頁 × 語系」都載得起來、沒有 console 錯誤與 hydration 問題，抽法分頁列照語系列出，
// 首頁的 #hash 模式在 hydration 之後才套用，也跟著 hashchange 換。各功能做好後在自己的 <功能>.e2e.mjs 測主要流程。
// 先 npm run build 或 build:preview；本機跑 npm run check:e2e（headless Chrome，一次一個、低優先權）。
const PAGES = [
  ['/lottery-tool/', ['list', 'numbers', 'wheel', 'yesno', 'numpick', 'teams', 'seats', 'comments']],
  ['/lottery-tool/wheel/', ['list', 'numbers', 'wheel', 'yesno', 'numpick', 'teams', 'seats', 'comments']],
  ['/lottery-tool/yes-or-no-wheel/', ['list', 'numbers', 'wheel', 'yesno', 'numpick', 'teams', 'seats', 'comments']],
  ['/lottery-tool/numbers/', ['list', 'numbers', 'wheel', 'yesno', 'numpick', 'teams', 'seats', 'comments']],
  ['/lottery-tool/teams/', ['list', 'numbers', 'wheel', 'yesno', 'numpick', 'teams', 'seats', 'comments']],
  ['/lottery-tool/seats/', ['list', 'numbers', 'wheel', 'yesno', 'numpick', 'teams', 'seats', 'comments']],
  ['/lottery-tool/en/', ['list', 'numbers', 'wheel', 'yesno', 'numpick', 'teams', 'seats']],
  ['/lottery-tool/en/wheel/', ['list', 'numbers', 'wheel', 'yesno', 'numpick', 'teams', 'seats']],
  ['/lottery-tool/en/yes-or-no-wheel/', ['list', 'numbers', 'wheel', 'yesno', 'numpick', 'teams', 'seats']],
  ['/lottery-tool/en/numbers/', ['list', 'numbers', 'wheel', 'yesno', 'numpick', 'teams', 'seats']],
  ['/lottery-tool/en/teams/', ['list', 'numbers', 'wheel', 'yesno', 'numpick', 'teams', 'seats']],
  ['/lottery-tool/en/seats/', ['list', 'numbers', 'wheel', 'yesno', 'numpick', 'teams', 'seats']],
]

export default async ({ browser, assert, log }) => {
  const p = await browser.newPage({ width: 1280, height: 900 })
  for (const [path, modes] of PAGES) {
    await p.goto(path)
    const tabs = await p.evaluate(() => Array.from(document.querySelectorAll('.lt-modes__tab')).map((a) => a.dataset.mode))
    assert.deepEqual(tabs, modes, path)
    assert.deepEqual(p.problems(), [], path)
  }
  log(`${PAGES.length} 頁載入、抽法分頁列`)

  // 首頁：預設名單抽獎；帶 #numbers 進來，hydration 之後換成號碼模式；點分頁換模式
  const current = () => p.evaluate(() => document.querySelector('.lt-modes__tab[aria-current]')?.dataset.mode ?? null)
  await p.goto('/lottery-tool/#numbers')
  await p.waitFor(() => document.querySelector('.lt-modes__tab[aria-current]')?.dataset.mode === 'numbers')
  await p.click('.lt-modes__tab[data-mode="comments"]')
  await p.waitFor(() => document.querySelector('.lt-modes__tab[aria-current]')?.dataset.mode === 'comments')
  await p.goto('/lottery-tool/#wheel')
  // #wheel 不是首頁的模式，停在名單抽獎（分頁列的標示在掛載後才畫，線上比較慢，要等）
  await p.waitFor(() => !!document.querySelector('.lt-modes__tab[aria-current]'))
  assert.equal(await current(), 'list', '#wheel 不是首頁的模式')
  await p.goto('/lottery-tool/en/#numbers')
  await p.waitFor(() => document.querySelector('.lt-modes__tab[aria-current]')?.dataset.mode === 'numbers')
  // 先離開英文首頁：同一頁只換 #hash 不會有 load 事件，goto 會一直等
  await p.goto('/lottery-tool/en/teams/')
  await p.goto('/lottery-tool/en/#comments')
  assert.equal(await current(), 'list', 'en 首頁沒有貼上留言')
  assert.deepEqual(p.problems(), [])
  log('首頁的 #hash 模式')
}
