// 本機的排版檢查（多語版型規格 H.3、npm run check:layout）：用 headless Chrome 開 dist 的每一頁，
// 在 375、768、1024px 寬量五件事：
//   1. 頁面沒有橫向溢出（documentElement.scrollWidth 不超過視窗寬）
//   2. 頁首沒有折行（.cs-hdr 扣掉框線的高度不超過 --cs-size-header）
//   3. 可見文字的字級不小於該語系的 --cs-lang-text-min（lang.css 依登錄表的 SCRIPTS.minSize 產生）
//   4. 韓文的右引號 ’、” 跟後面的韓文字（助詞）不能斷在兩行（‘바이트’ ⏎ 는）：Unicode LB19a 允許這裡斷行，keep-all 擋不住
//   5. 載入到 hydration 完成沒有 console 錯誤：Vue 的 hydration mismatch（正式版只印一行「Hydration completed but contains
//      mismatches.」）、沒接住的例外、console.error、瀏覽器的錯誤紀錄（Runtime、Log 兩個 domain）。刻意擋掉的廣告與分析網址
//      （BLOCKED）載入失敗不算。量測前先等 #app 掛載完（__vue_app__），最多 3 秒
// Chrome 一律靜音（--mute-audio）、用暫存的設定檔資料夾；不點任何東西。
// Workers Builds 沒有 Chrome，這項是上線前的本機檢查，不在 build 裡跑。先 npm run build（或 build:preview）再跑。
// Chrome 的位置可以用環境變數 CHROME_PATH 指定。只用 Node 內建模組：DevTools Protocol 走 Node 22 內建的 WebSocket。
import { spawn } from 'node:child_process'
import { createServer } from 'node:http'
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { extname, join, relative } from 'node:path'
import { pathToFileURL } from 'node:url'
import { ROOT } from './i18n/plan.mjs'

export const WIDTHS = [375, 768, 1024]
export const CHROME_CANDIDATES = [
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/Applications/Chromium.app/Contents/MacOS/Chromium',
  '/usr/bin/google-chrome',
  '/usr/bin/chromium',
  '/usr/bin/chromium-browser',
]
export const BLOCKED = ['*googlesyndication.com*', '*googletagmanager.com*', '*google-analytics.com*', '*doubleclick.net*']
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.webp': 'image/webp', '.woff2': 'font/woff2', '.xml': 'application/xml', '.txt': 'text/plain' }

/**
 * 網址路徑對到 dist 的檔案，照 Workers 靜態資產的 auto-trailing-slash 與 404-page 規則的簡化版：
 * 回 { status, file } 或 { status: 307, location }
 */
export function resolveStatic(dist, path, exists = existsSync, isDir = (p) => statSync(p).isDirectory()) {
  const clean = decodeURIComponent(path.split('?')[0])
  const abs = join(dist, clean)
  if (relative(dist, abs).startsWith('..')) return { status: 404, file: null }
  if (clean.endsWith('/') && exists(join(abs, 'index.html'))) return { status: 200, file: join(abs, 'index.html') }
  if (!clean.endsWith('/') && exists(abs) && !isDir(abs)) return { status: 200, file: abs }
  if (!clean.endsWith('/') && exists(join(abs, 'index.html'))) return { status: 307, location: `${clean}/` }
  // 往上找最近一層的 404.html
  const parts = clean.split('/').filter(Boolean)
  for (let i = parts.length; i >= 0; i--) {
    const f = join(dist, ...parts.slice(0, i), '404.html')
    if (exists(f)) return { status: 404, file: f }
  }
  return { status: 404, file: null }
}

/** 要量的頁：dist 裡的每個 html（dist/404.html 跟 <slug>/404.html 一樣，略過） */
export function pagesOf(dist) {
  const walk = (dir) => readdirSync(dir).sort().flatMap((n) => {
    const p = join(dir, n)
    return statSync(p).isDirectory() ? walk(p) : [p]
  })
  return walk(dist).map((p) => relative(dist, p).split('\\').join('/'))
    .filter((r) => r.endsWith('.html') && r !== '404.html')
    .map((r) => `/${r.replace(/index\.html$/, '')}`)
}

// 在頁面裡執行的量測：回 { scrollWidth, innerWidth, headerHeight, headerMax, small: [...], overflow: [...], breaks: [...] }。
// innerWidth 用模擬的寬度，不讀 window.innerWidth：行動版模擬時內容一寬，visual viewport 會跟著縮放變寬，溢出就量不到
export const measureScript = (width) => `(async () => {
  // vite-ssg 掛載（hydration）完才量：#app 有 __vue_app__ 就是掛好了，mismatch 的 console 錯誤也已經印出來；最多等 3 秒
  const app = document.getElementById('app')
  for (let i = 0; app && !app.__vue_app__ && i < 60; i++) await new Promise((r) => setTimeout(r, 50))
  await document.fonts.ready
  const W = ${Number(width)}
  const px = (v) => parseFloat(v) || 0
  const root = getComputedStyle(document.documentElement)
  const hdr = document.querySelector('.cs-hdr')
  const out = {
    scrollWidth: document.documentElement.scrollWidth,
    innerWidth: W,
    // clientHeight 不含框線（頁首有 2px 的下框線）
    headerHeight: hdr ? hdr.clientHeight : 0,
    headerMax: px(root.getPropertyValue('--cs-size-header')) || 64,
    small: [],
    overflow: [],
    breaks: [],
  }
  const label = (el) => el.tagName.toLowerCase() + (el.className && typeof el.className === 'string' ? '.' + el.className.trim().split(/\\s+/).join('.') : '')
  for (const el of document.body.querySelectorAll('*')) {
    const r = el.getBoundingClientRect()
    if (r.width <= 1 || r.height <= 1) continue
    const cs = getComputedStyle(el)
    if (cs.visibility === 'hidden' || cs.display === 'none') continue
    if (r.right > W + 0.5 && cs.position !== 'fixed' && out.overflow.length < 5) out.overflow.push(label(el) + ' right=' + Math.round(r.right))
    const text = [...el.childNodes].some((n) => n.nodeType === 3 && n.nodeValue.trim())
    if (!text) continue
    const min = px(cs.getPropertyValue('--cs-lang-text-min'))
    if (min && px(cs.fontSize) + 0.01 < min && out.small.length < 5) out.small.push(label(el) + ' ' + cs.fontSize + ' < ' + min + 'px')
  }
  // 4. 韓文：右引號跟後面的韓文字在不同行（用 Range 量兩個字各自的位置）
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT)
  for (let n = walker.nextNode(); n && out.breaks.length < 5; n = walker.nextNode()) {
    const host = n.parentElement
    const lang = host?.closest('[lang]')?.getAttribute('lang') ?? ''
    if (!/^ko\\b/i.test(lang)) continue
    const re = /[\\u2019\\u201d](?=[\\u1100-\\u11ff\\u3131-\\u318e\\uac00-\\ud7a3])/g
    for (let m; (m = re.exec(n.nodeValue)) && out.breaks.length < 5;) {
      const r = document.createRange()
      r.setStart(n, m.index); r.setEnd(n, m.index + 1)
      const a = r.getBoundingClientRect()
      r.setStart(n, m.index + 1); r.setEnd(n, m.index + 2)
      const b = r.getBoundingClientRect()
      if (a.height && b.height && b.top > a.top + a.height / 2) out.breaks.push(label(host) + ' ' + JSON.stringify(n.nodeValue.slice(Math.max(0, m.index - 6), m.index + 3)))
    }
  }
  return out
})()`

/** 一次量測的問題清單 */
export function problemsOf(url, width, m) {
  const out = []
  if (m.scrollWidth > m.innerWidth) out.push(`${url} @${width}px 橫向溢出：scrollWidth ${m.scrollWidth} > ${m.innerWidth}（${m.overflow.join('、') || '找不到元素'}）`)
  if (m.headerHeight > m.headerMax + 0.5) out.push(`${url} @${width}px 頁首折行：高度 ${Math.round(m.headerHeight)} > ${m.headerMax}`)
  for (const s of m.small) out.push(`${url} @${width}px 字太小：${s}`)
  for (const s of m.breaks ?? []) out.push(`${url} @${width}px 韓文助詞跟引號斷在兩行：${s}`)
  return out
}

/** 'a*b' 這種萬用字元（只有 *）換成正則 */
const escapeRe = (s) => s.replace(/[.+?^$()|[\]{}\\]/g, '\\$&')
const globRe = (g) => new RegExp('^' + g.split('*').map(escapeRe).join('.*') + '$')
const BLOCKED_RE = BLOCKED.map(globRe)
/** 刻意擋掉的網址（Network.setBlockedURLs 的 BLOCKED） */
export const isBlocked = (url) => BLOCKED_RE.some((re) => re.test(String(url ?? '')))

/**
 * DevTools 的事件整理成 { source, level, text, url }；不是 console、例外、Log 的事件回 null
 * @param {string} method
 * @param {any} params
 */
export function entryOf(method, params = {}) {
  if (method === 'Runtime.consoleAPICalled') {
    const text = (params.args ?? []).map((a) => (a.value !== undefined ? String(a.value) : a.description ?? a.unserializableValue ?? '')).join(' ')
    return { source: 'console', level: params.type, text, url: params.stackTrace?.callFrames?.[0]?.url ?? '' }
  }
  if (method === 'Runtime.exceptionThrown') {
    const d = params.exceptionDetails ?? {}
    return { source: 'exception', level: 'error', text: d.exception?.description ?? d.text ?? '', url: d.url ?? '' }
  }
  if (method === 'Log.entryAdded') {
    const e = params.entry ?? {}
    return { source: `log:${e.source ?? ''}`, level: e.level, text: e.text ?? '', url: e.url ?? '' }
  }
  return null
}

/** 一頁 console 的問題清單：任何層級提到 hydration、或錯誤層級（error、assert）的；擋掉的網址載入失敗不算 */
export function consoleProblems(url, width, entries) {
  const out = []
  for (const e of entries ?? []) {
    if (!e) continue
    const hydration = /hydration/i.test(e.text)
    if (!hydration && e.level !== 'error' && e.level !== 'assert') continue
    if (!hydration && (isBlocked(e.url) || /ERR_BLOCKED_BY_CLIENT/.test(e.text))) continue
    const text = e.text.length > 300 ? `${e.text.slice(0, 300)}…` : e.text
    out.push(`${url} @${width}px ${hydration ? 'hydration 對不上' : 'console 錯誤'}（${e.source}）：${text}${e.url ? `（${e.url}）` : ''}`)
  }
  return out
}

export function findChrome(env = process.env, exists = existsSync) {
  if (env.CHROME_PATH) return env.CHROME_PATH
  return CHROME_CANDIDATES.find((p) => exists(p)) ?? null
}

/** 最小的 DevTools Protocol 用戶端：send(method, params, sessionId)、once(event, sessionId) 與 on(listener)（每個事件都收） */
export function cdp(wsUrl) {
  const ws = new WebSocket(wsUrl)
  let id = 0
  const pending = new Map()
  const waiters = []
  const listeners = []
  ws.onmessage = (ev) => {
    const msg = JSON.parse(ev.data)
    if (msg.id && pending.has(msg.id)) {
      const { resolve, reject } = pending.get(msg.id)
      pending.delete(msg.id)
      msg.error ? reject(new Error(`${msg.error.message}`)) : resolve(msg.result)
      return
    }
    for (const fn of listeners) fn(msg)
    for (const w of [...waiters]) {
      if (w.method === msg.method && w.sessionId === msg.sessionId) { waiters.splice(waiters.indexOf(w), 1); w.resolve(msg.params) }
    }
  }
  const opened = new Promise((resolve, reject) => { ws.onopen = resolve; ws.onerror = reject })
  return {
    opened,
    send: (method, params = {}, sessionId) => new Promise((resolve, reject) => {
      const n = ++id
      pending.set(n, { resolve, reject })
      ws.send(JSON.stringify({ id: n, method, params, ...(sessionId ? { sessionId } : {}) }))
    }),
    once: (method, sessionId) => new Promise((resolve) => waiters.push({ method, sessionId, resolve })),
    on: (fn) => { listeners.push(fn) },
    close: () => ws.close(),
  }
}

export function launchChrome(bin, profile) {
  const proc = spawn(bin, ['--headless=new', '--remote-debugging-port=0', `--user-data-dir=${profile}`, '--no-first-run', '--no-default-browser-check', '--hide-scrollbars', '--mute-audio', 'about:blank'], { stdio: ['ignore', 'ignore', 'pipe'] })
  const ws = new Promise((resolve, reject) => {
    let buf = ''
    proc.stderr.on('data', (d) => {
      buf += d
      const m = buf.match(/DevTools listening on (ws:\/\/\S+)/)
      if (m) resolve(m[1])
    })
    proc.on('exit', (code) => reject(new Error(`Chrome 結束了（exit ${code}）：${buf.slice(-400)}`)))
  })
  return { proc, ws }
}

export async function main({ root = ROOT, env = process.env, log = console.log, error = console.error, widths = WIDTHS } = {}) {
  const dist = join(root, 'dist')
  if (!existsSync(dist)) { error('✗ 找不到 dist/，先跑 npm run build 或 npm run build:preview'); return 1 }
  const bin = findChrome(env)
  if (!bin) { error('✗ 找不到 Chrome：設定 CHROME_PATH'); return 1 }
  const server = createServer((req, res) => {
    const r = resolveStatic(dist, req.url ?? '/')
    if (r.status === 307) { res.writeHead(307, { location: r.location }); res.end(); return }
    if (!r.file) { res.writeHead(404); res.end('not found'); return }
    res.writeHead(r.status, { 'content-type': TYPES[extname(r.file)] ?? 'application/octet-stream' })
    res.end(readFileSync(r.file))
  })
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  const base = `http://127.0.0.1:${server.address().port}`
  const profile = mkdtempSync(join(tmpdir(), 'cs-layout-'))
  const chrome = launchChrome(bin, profile)
  const problems = []
  let client
  try {
    client = cdp(await chrome.ws)
    await client.opened
    const { targetId } = await client.send('Target.createTarget', { url: 'about:blank' })
    const { sessionId } = await client.send('Target.attachToTarget', { targetId, flatten: true })
    // 5. console：這一頁（這個寬度）載入期間收到的錯誤紀錄
    let logs = []
    client.on((msg) => {
      if (msg.sessionId !== sessionId) return
      const entry = entryOf(msg.method, msg.params)
      if (entry) logs.push(entry)
    })
    await client.send('Runtime.enable', {}, sessionId)
    await client.send('Log.enable', {}, sessionId)
    await client.send('Page.enable', {}, sessionId)
    await client.send('Network.enable', {}, sessionId)
    await client.send('Network.setBlockedURLs', { urls: BLOCKED }, sessionId)
    const pages = pagesOf(dist)
    for (const path of pages) {
      for (const width of widths) {
        await client.send('Emulation.setDeviceMetricsOverride', { width, height: 900, deviceScaleFactor: 1, mobile: width < 768 }, sessionId)
        const loaded = client.once('Page.loadEventFired', sessionId)
        logs = []
        await client.send('Page.navigate', { url: base + path }, sessionId)
        await loaded
        const { result, exceptionDetails } = await client.send('Runtime.evaluate', { expression: measureScript(width), awaitPromise: true, returnByValue: true }, sessionId)
        problems.push(...consoleProblems(path, width, logs))
        if (exceptionDetails) { problems.push(`${path} @${width}px 量測失敗：${exceptionDetails.text}`); continue }
        problems.push(...problemsOf(path, width, result.value))
      }
    }
    log(`量了 ${pages.length} 頁 × ${widths.join('、')}px`)
  } finally {
    client?.close()
    // 等 Chrome 真的結束再刪暫存的設定檔資料夾，不然它還在寫檔
    const exited = new Promise((resolve) => { if (chrome.proc.exitCode !== null) resolve(); else chrome.proc.once('exit', resolve) })
    chrome.proc.kill()
    await Promise.race([exited, new Promise((resolve) => setTimeout(resolve, 5000))])
    server.close()
    rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 })
  }
  if (problems.length) {
    for (const p of problems) error(`✗ ${p}`)
    return 1
  }
  log('✓ check:layout 通過')
  return 0
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  main().then((code) => process.exit(code), (e) => { console.error(e.message); process.exit(1) }) // 明確結束，理由同 e2e.mjs
}
