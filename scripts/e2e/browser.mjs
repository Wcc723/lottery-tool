// 本機的操作測試用的小瀏覽器（npm run check:e2e）：headless Chrome（靜音、暫存設定檔）加 DevTools Protocol，只用 Node 內建模組。
// 用法：
//   const b = await openBrowser()                       // 讀 dist/（先 npm run build 或 build:preview）
//   const p = await b.newPage({ width: 1280, height: 900 })
//   await p.goto('/toolbox/reaction-time-test/')        // 等載入與 hydration
//   await p.click('button.start'); await p.waitFor('.result'); const n = await p.evaluate(() => document.title)
//   await p.setFiles('input[type=file]', ['/abs/a.png']); await p.screenshot('/abs/out.png', { full: true })
//   p.problems()                                        // 這一頁累積的 console 錯誤與 hydration 問題
//   await b.close()
// 下載的檔案放在 b.downloadDir（b.downloaded() 等檔案出現）。廣告與分析網址一律擋掉。
import { createServer } from 'node:http'
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { constants, setPriority, tmpdir } from 'node:os'
import { extname, join } from 'node:path'
import { ROOT } from '../i18n/plan.mjs'
import { BLOCKED, cdp, consoleProblems, entryOf, findChrome, launchChrome, resolveStatic } from '../layout-check.mjs'

const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.webp': 'image/webp', '.woff2': 'font/woff2', '.xml': 'application/xml', '.txt': 'text/plain' }
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const KEYS = {
  Enter: { code: 'Enter', keyCode: 13, text: '\r' }, ' ': { code: 'Space', keyCode: 32, text: ' ' }, Escape: { code: 'Escape', keyCode: 27 }, Tab: { code: 'Tab', keyCode: 9 },
  Backspace: { code: 'Backspace', keyCode: 8 }, ArrowLeft: { code: 'ArrowLeft', keyCode: 37 }, ArrowUp: { code: 'ArrowUp', keyCode: 38 }, ArrowRight: { code: 'ArrowRight', keyCode: 39 }, ArrowDown: { code: 'ArrowDown', keyCode: 40 },
}

export async function openBrowser({ dist = join(ROOT, 'dist'), env = process.env } = {}) {
  if (!existsSync(dist)) throw new Error(`找不到 ${dist}，先 npm run build 或 npm run build:preview`)
  const bin = findChrome(env)
  if (!bin) throw new Error('找不到 Chrome：設定 CHROME_PATH')
  // 測試可以自己接走某些網址（browser.intercept）：fn(路徑) 回 { status, headers, body } 就用它，回 null 照常給檔案
  let intercept = null
  const server = createServer(async (req, res) => {
    const own = await intercept?.(req.url ?? '/', req)
    if (own) { res.writeHead(own.status, own.headers); res.end(own.body); return }
    const r = resolveStatic(dist, req.url ?? '/')
    if (r.status === 307) { res.writeHead(307, { location: r.location }); res.end(); return }
    if (!r.file) { res.writeHead(404); res.end('not found'); return }
    res.writeHead(r.status, { 'content-type': TYPES[extname(r.file)] ?? 'application/octet-stream' })
    res.end(readFileSync(r.file))
  })
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  // E2E_BASE=https://www.casper.tw 對線上跑（上線後十分鐘內的檢查）；GA 與廣告照 BLOCKED 擋掉
  const base = process.env.E2E_BASE || `http://127.0.0.1:${server.address().port}`
  const profile = mkdtempSync(join(tmpdir(), 'cs-e2e-'))
  const downloadDir = mkdtempSync(join(tmpdir(), 'cs-e2e-dl-'))
  const chrome = launchChrome(bin, profile)
  // 低優先權：測試不跟使用者正在用的程式搶 CPU（renderer 之後才開，會跟著繼承）
  try { setPriority(chrome.proc.pid, constants.priority.PRIORITY_LOW) } catch { /* 調不了就照常跑 */ }
  // 測試行程被中斷或當掉時一起關掉，不留下沒人管的 headless Chrome
  const killChrome = () => { chrome.proc.kill('SIGKILL') }
  const onSignal = () => { killChrome(); process.exit(130) }
  process.once('exit', killChrome)
  for (const s of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.once(s, onSignal)
  const client = cdp(await chrome.ws)
  await client.opened
  await client.send('Browser.setDownloadBehavior', { behavior: 'allow', downloadPath: downloadDir, eventsEnabled: false })
  await client.send('Browser.grantPermissions', { origin: base, permissions: ['clipboardReadWrite', 'clipboardSanitizedWrite'] }).catch(() => {})

  /** isolated：自己一份儲存空間（像無痕視窗），好幾頁同時跑時才不會互相蓋掉自動保存的進度。beside 給另一頁：跟那一頁同一個瀏覽器視窗的第二個分頁，共用儲存空間 */
  async function newPage({ width = 1280, height = 900, mobile = false, scale = 1, reducedMotion = false, isolated = false, beside } = {}) {
    const context = beside ? beside.context : isolated ? await client.send('Target.createBrowserContext', { disposeOnDetach: true }) : {}
    const { targetId } = await client.send('Target.createTarget', { url: 'about:blank', ...context })
    const { sessionId } = await client.send('Target.attachToTarget', { targetId, flatten: true })
    const send = (m, p = {}) => client.send(m, p, sessionId)
    const logs = []
    let current = ''
    client.on((msg) => {
      if (msg.sessionId !== sessionId) return
      const e = entryOf(msg.method, msg.params)
      if (e) logs.push({ ...e, page: current })
    })
    for (const d of ['Runtime', 'Log', 'Page', 'Network', 'DOM']) await send(`${d}.enable`)
    await send('Network.setBlockedURLs', { urls: BLOCKED })
    await send('Emulation.setFocusEmulationEnabled', { enabled: true })
    const viewport = async (w, h, m = false, s = 1) => {
      await send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: s, mobile: m })
      await send('Emulation.setTouchEmulationEnabled', { enabled: m, ...(m ? { maxTouchPoints: 5 } : {}) })
    }
    await viewport(width, height, mobile, scale)
    if (reducedMotion) await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] })

    const evaluate = async (fn, ...args) => {
      const expression = typeof fn === 'string' ? fn : `(${fn})(${args.map((a) => JSON.stringify(a)).join(',')})`
      const { result, exceptionDetails } = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true, userGesture: true })
      if (exceptionDetails) throw new Error(`evaluate：${exceptionDetails.exception?.description ?? exceptionDetails.text}`)
      return result.value
    }
    const waitFor = async (what, { timeout = 8000, args = [] } = {}) => {
      const end = Date.now() + timeout
      for (;;) {
        const v = typeof what === 'string' ? await evaluate((s) => !!document.querySelector(s), what) : await evaluate(what, ...args)
        if (v) return v
        if (Date.now() > end) throw new Error(`waitFor 逾時（${timeout}ms）：${what}`)
        await sleep(30)
      }
    }
    const rectOf = async (selector) => {
      const r = await evaluate(async (s) => {
        const el = document.querySelector(s)
        if (!el) return null
        const [x, y] = [window.scrollX, window.scrollY]
        el.scrollIntoView({ block: 'center', inline: 'center' })
        // 捲動了就等畫面跟上再量：低優先權時一格很久，馬上點會點在捲動前的位置
        if (window.scrollX !== x || window.scrollY !== y) await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)))
        const b = el.getBoundingClientRect()
        return { x: b.x, y: b.y, width: b.width, height: b.height }
      }, selector)
      if (!r) throw new Error(`找不到 ${selector}`)
      return r
    }
    const mouse = (type, x, y, o = {}) => send('Input.dispatchMouseEvent', { type, x, y, button: type === 'mouseMoved' ? 'none' : 'left', buttons: type === 'mousePressed' ? 1 : 0, clickCount: type === 'mouseMoved' ? 0 : 1, ...o })
    const pointOf = async (selector, at) => {
      const r = await rectOf(selector)
      return { x: r.x + (at?.x ?? r.width / 2), y: r.y + (at?.y ?? r.height / 2) }
    }
    return {
      context, send, evaluate, waitFor, viewport, rectOf, mouse, logs,
      async goto(path, { wait = true } = {}) {
        current = path
        const loaded = client.once('Page.loadEventFired', sessionId)
        await send('Page.navigate', { url: path.startsWith('http') ? path : base + path })
        await loaded
        if (wait) await waitFor(() => { const a = document.getElementById('app'); return !a || !!a.__vue_app__ })
        await evaluate(async () => { await document.fonts.ready; return true })
      },
      async click(selector, at) {
        const { x, y } = await pointOf(selector, at)
        await mouse('mouseMoved', x, y); await mouse('mousePressed', x, y); await mouse('mouseReleased', x, y)
      },
      async hover(selector, at) { const { x, y } = await pointOf(selector, at); await mouse('mouseMoved', x, y) },
      async tap(selector, at) {
        const { x, y } = await pointOf(selector, at)
        await send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] })
        await send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
      },
      async key(key, { repeat = false, modifiers = 0 } = {}) {
        const k = KEYS[key] ?? { code: key.length === 1 ? (/[0-9]/.test(key) ? `Digit${key}` : `Key${key.toUpperCase()}`) : key, keyCode: key.toUpperCase().charCodeAt(0), text: key.length === 1 ? key : undefined }
        const base2 = { key, code: k.code, windowsVirtualKeyCode: k.keyCode, modifiers }
        await send('Input.dispatchKeyEvent', { type: k.text && !modifiers ? 'keyDown' : 'rawKeyDown', ...base2, text: modifiers ? undefined : k.text, autoRepeat: repeat })
        await send('Input.dispatchKeyEvent', { type: 'keyUp', ...base2 })
      },
      type: (text) => send('Input.insertText', { text }),
      /** 真的貼上（剪貼簿加 Cmd／Ctrl + V）：大量文字用 type() 會慢幾百倍，量不出使用者的感受 */
      async paste(text) {
        await evaluate((v) => navigator.clipboard.writeText(v), text)
        const k = { key: 'v', code: 'KeyV', windowsVirtualKeyCode: 86, modifiers: process.platform === 'darwin' ? 4 : 2 }
        await send('Input.dispatchKeyEvent', { type: 'rawKeyDown', ...k, commands: ['paste'] })
        await send('Input.dispatchKeyEvent', { type: 'keyUp', ...k })
      },
      async setFiles(selector, files) {
        const { root } = await send('DOM.getDocument')
        const { nodeId } = await send('DOM.querySelector', { nodeId: root.nodeId, selector })
        if (!nodeId) throw new Error(`找不到 ${selector}`)
        await send('DOM.setFileInputFiles', { nodeId, files })
      },
      async screenshot(file, { full = false } = {}) {
        const { data } = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: full, ...(full ? { clip: await (async () => {
          const { cssContentSize: c } = await send('Page.getLayoutMetrics')
          return { x: 0, y: 0, width: c.width, height: c.height, scale: 1 }
        })() } : {}) })
        writeFileSync(file, Buffer.from(data, 'base64'))
        return file
      },
      problems: () => consoleProblems(current, '', logs),
      close: () => client.send('Target.closeTarget', { targetId }),
    }
  }

  return {
    base, downloadDir, newPage,
    intercept(fn) { intercept = fn },
    /**
     * 等 downloadDir 出現下載完成的檔，回檔名陣列。name 指定就等那一個檔。
     * 不算：.crdownload、Chrome 先放的 0 位元組占位檔、Chrome 自己產生的 downloads.html。
     */
    async downloaded({ count = 1, name = '', timeout = 10_000 } = {}) {
      const end = Date.now() + timeout
      const done = (f) => {
        if (f.endsWith('.crdownload') || f.startsWith('.') || f === 'downloads.html') return false
        try { return statSync(join(downloadDir, f)).size > 0 } catch { return false }
      }
      for (;;) {
        const files = readdirSync(downloadDir).filter(done)
        if (name ? files.includes(name) : files.length >= count) return files.sort()
        if (Date.now() > end) throw new Error(`下載逾時：只有 ${files.join('、') || '0 個檔'}`)
        await sleep(50)
      }
    },
    async close() {
      client.close()
      const exited = new Promise((resolve) => { if (chrome.proc.exitCode !== null) resolve(); else chrome.proc.once('exit', resolve) })
      chrome.proc.kill()
      await Promise.race([exited, sleep(5000)])
      if (chrome.proc.exitCode === null && chrome.proc.signalCode === null) killChrome()
      process.off('exit', killChrome)
      for (const s of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.off(s, onSignal)
      server.close()
      // Chrome 收尾時偶爾還在寫設定檔，刪不掉就留給系統清，不讓測試因此失敗
      for (const d of [profile, downloadDir]) try { rmSync(d, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }) } catch { /* 留給系統清 */ }
    },
  }
}
