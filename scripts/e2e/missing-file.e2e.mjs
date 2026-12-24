// 剛部署完的半分鐘，新網頁已經到了、程式檔還回 404（2026-12-24 實際發生）。
// 那個 404 不能被瀏覽器記住：檔案到了之後，使用者重新整理就要好；一直沒到也不能自己一直重新整理。
// 404 的快取標頭照建置出來的 dist/_headers 套：Cloudflare 只看路徑、不看狀態碼，沒有規則時是 max-age=0。
import { readFileSync } from 'node:fs'
import { basename, join } from 'node:path'
import { ROOT } from '../i18n/plan.mjs'

const LONG = 'public, max-age=31536000, immutable'
/** Cloudflare 會給這個路徑的 Cache-Control */
const cacheOf = (path) => {
  let [value, on] = ['public, max-age=0, must-revalidate', false]
  for (const line of readFileSync(join(ROOT, 'dist/_headers'), 'utf8').split('\n')) {
    if (line && !/^\s/.test(line)) on = line.endsWith('*') ? path.startsWith(line.slice(0, -1)) : path === line
    else if (on && /^\s+cache-control:/i.test(line)) value = line.slice(line.indexOf(':') + 1).trim()
  }
  return value
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const SIZES = [{ width: 1280, height: 900 }, { width: 375, height: 667, mobile: true, scale: 2 }]
const mounted = () => !!document.getElementById('app')?.__vue_app__

export default async function run({ browser, assert, log }) {
  if (process.env.E2E_BASE) { log('略過：要自己控制伺服器，只在本機跑'); return }
  const html = readFileSync(join(ROOT, 'dist/lottery-tool/index.html'), 'utf8')
  const file = html.match(/\/lottery-tool\/(assets\/[\w./-]*HomePage-[\w-]+\.js)/)[1]
  let mode = 'ok'
  let documents = 0
  let hits = 0
  let oldSite = false // 換資料夾名稱以前的版本：同一批檔案放在 assets/ 底下
  browser.intercept((url) => {
    if (url === '/lottery-tool/') {
      documents += 1
      if (oldSite) return { status: 200, headers: { 'content-type': 'text/html; charset=utf-8' }, body: html.replaceAll('/assets/r2/', '/assets/') }
    }
    const r2 = url.startsWith('/lottery-tool/assets/r2/')
    if (basename(url) !== basename(file) || r2 === oldSite) {
      if (!oldSite || r2 || !url.startsWith('/lottery-tool/assets/')) return null
      // 舊版的程式檔：內容裡的預先下載清單也要是舊路徑
      const js = url.endsWith('.js')
      const body = readFileSync(join(ROOT, 'dist/lottery-tool/assets/r2', basename(url)))
      return { status: 200, headers: { 'content-type': js ? 'text/javascript' : 'text/css' }, body: js ? body.toString().replaceAll('assets/r2/', 'assets/') : body }
    }
    hits += 1
    if (mode === 'ok') return { status: 200, headers: { 'content-type': 'text/javascript', 'cache-control': cacheOf(url) }, body: readFileSync(join(ROOT, 'dist/lottery-tool', file)) }
    return { status: 404, headers: { 'content-type': 'text/html', 'cache-control': mode === 'before-fix' ? LONG : cacheOf(url) }, body: '404' }
  })
  const reload = async (p) => { const n = documents; await p.send('Page.reload'); await p.waitFor(() => document.readyState === 'complete'); while (documents === n) await sleep(20); await sleep(400) }
  const works = async (p) => {
    await p.waitFor(mounted)
    await p.evaluate(() => { [...document.querySelectorAll('.lt-card button')].find((b) => b.getClientRects().length && b.textContent.trim() === '開始抽獎').click() })
    await p.waitFor('.lt-host')
  }

  for (const size of SIZES) {
    const name = `${size.width}px`
    // 第一次 404、第二次正常
    mode = 'missing'
    const once = await browser.newPage({ ...size, isolated: true })
    await once.goto('/lottery-tool/', { wait: false })
    await sleep(400)
    assert.equal(await once.evaluate(mounted), false, `${name} 程式檔沒到，頁面先不能操作`)
    mode = 'ok'
    await reload(once)
    await works(once)
    await once.close()

    // 一直 404：內容看得到，頁面不會自己重新整理；檔案終於到了，重新整理就好
    mode = 'missing'
    const always = await browser.newPage({ ...size, isolated: true })
    await always.goto('/lottery-tool/', { wait: false })
    for (let i = 0; i < 2; i += 1) await reload(always)
    const [d, h] = [documents, hits]
    await sleep(1500)
    assert.deepEqual([documents, hits], [d, h], `${name} 沒有自己重新整理或一直重抓`)
    assert.ok(await always.evaluate(() => document.querySelector('h1').getClientRects().length > 0 && document.querySelectorAll('main h2').length > 0), `${name} 說明文字還看得到`)
    mode = 'ok'
    await reload(always)
    await works(always)
    await always.close()

    // 以前的 404 帶一年快取：檔案到了、重新整理也沒用；換了資料夾名稱的新版一上，重新整理就好
    mode = 'before-fix'
    oldSite = true
    const old = await browser.newPage({ ...size, isolated: true })
    const before = hits
    await old.goto('/lottery-tool/', { wait: false })
    await sleep(400)
    const got = hits
    assert.ok(got > before, `${name} 對照組：第一次真的收到 404`)
    mode = 'ok'
    await reload(old)
    assert.equal(hits, got, `${name} 對照組：重新整理後瀏覽器沒有再來要這個檔`)
    assert.equal(await old.evaluate(mounted), false, `${name} 對照組：壞檔被記住，重新整理也不會好`)
    oldSite = false
    await reload(old)
    await works(old)
    await old.close()
    log(`${name}：先 404 後正常、一直 404、早就記住壞檔的瀏覽器`)
  }
  browser.intercept(null)
}
