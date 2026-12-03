// layout-check 的純函式；真的開 Chrome 量排版要在本機跑 npm run check:layout。
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { consoleProblems, entryOf, findChrome, isBlocked, measureScript, pagesOf, problemsOf, resolveStatic } from './layout-check.mjs'

const files = new Set(['/d/s/index.html', '/d/s/ja/index.html', '/d/s/404.html', '/d/s/ja/404.html', '/d/s/assets/a.js'])
const dirs = new Set(['/d/s', '/d/s/ja', '/d/s/assets'])
const exists = (p) => files.has(p) || dirs.has(p)
const isDir = (p) => dirs.has(p)

test('resolveStatic：尾斜線、307、最近一層的 404', () => {
  assert.deepEqual(resolveStatic('/d', '/s/', exists, isDir), { status: 200, file: '/d/s/index.html' })
  assert.deepEqual(resolveStatic('/d', '/s/ja', exists, isDir), { status: 307, location: '/s/ja/' })
  assert.deepEqual(resolveStatic('/d', '/s/assets/a.js', exists, isDir), { status: 200, file: '/d/s/assets/a.js' })
  assert.deepEqual(resolveStatic('/d', '/s/ja/nope/', exists, isDir), { status: 404, file: '/d/s/ja/404.html' })
  assert.deepEqual(resolveStatic('/d', '/s/fr/x', exists, isDir), { status: 404, file: '/d/s/404.html' })
  assert.equal(resolveStatic('/d', '/../etc/passwd', exists, isDir).status, 404)
})

test('pagesOf：dist 的每個 html，略過根目錄的 404.html', () => {
  const dir = mkdtempSync(join(tmpdir(), 'cs-layout-'))
  try {
    for (const rel of ['404.html', 's/index.html', 's/404.html', 's/ja/about/index.html', 's/assets/a.js']) {
      mkdirSync(join(dir, rel, '..'), { recursive: true })
      writeFileSync(join(dir, rel), 'x')
    }
    assert.deepEqual(pagesOf(dir), ['/s/404.html', '/s/', '/s/ja/about/'])
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('problemsOf：溢出、頁首折行、字太小、韓文助詞斷行', () => {
  const ok = { scrollWidth: 375, innerWidth: 375, headerHeight: 64, headerMax: 64, small: [], overflow: [], breaks: [] }
  assert.deepEqual(problemsOf('/s/', 375, ok), [])
  assert.equal(problemsOf('/s/', 375, { ...ok, scrollWidth: 400, overflow: ['div.x right=400'] }).length, 1)
  assert.equal(problemsOf('/s/', 375, { ...ok, headerHeight: 110 }).length, 1)
  assert.equal(problemsOf('/s/', 375, { ...ok, small: ['p 11px < 12px'] }).length, 1)
  assert.match(problemsOf('/s/', 375, { ...ok, breaks: ['p "‘바이트’는"'] })[0], /韓文助詞/)
})

test('measureScript：產生的程式碼語法正確，韓文斷行的正則能抓到 ’ 後面接韓文', () => {
  const src = measureScript(375)
  assert.doesNotThrow(() => new Function(`return ${src}`))
  const re = /[\u2019\u201d](?=[\u1100-\u11ff\u3131-\u318e\uac00-\ud7a3])/g
  assert.ok(src.includes(re.source))
  assert.ok(re.test('‘바이트’는'))
  assert.ok(!/[\u2019\u201d](?=[\u1100-\u11ff\u3131-\u318e\uac00-\ud7a3])/.test('‘byte’ 는'))
})

test('findChrome：CHROME_PATH 優先', () => {
  assert.equal(findChrome({ CHROME_PATH: '/x/chrome' }), '/x/chrome')
  assert.equal(findChrome({}, () => false), null)
})

test('entryOf：console、沒接住的例外、Log 的紀錄整理成同一個樣子，其他事件是 null', () => {
  assert.deepEqual(
    entryOf('Runtime.consoleAPICalled', { type: 'error', args: [{ type: 'string', value: 'Hydration completed but contains mismatches.' }], stackTrace: { callFrames: [{ url: 'http://x/a.js' }] } }),
    { source: 'console', level: 'error', text: 'Hydration completed but contains mismatches.', url: 'http://x/a.js' },
  )
  assert.equal(entryOf('Runtime.consoleAPICalled', { type: 'log', args: [{ type: 'number', value: 1 }, { type: 'object', description: 'Object' }] }).text, '1 Object')
  assert.deepEqual(
    entryOf('Runtime.exceptionThrown', { exceptionDetails: { text: 'Uncaught', exception: { description: 'TypeError: x is undefined' }, url: 'http://x/b.js' } }),
    { source: 'exception', level: 'error', text: 'TypeError: x is undefined', url: 'http://x/b.js' },
  )
  assert.deepEqual(
    entryOf('Log.entryAdded', { entry: { source: 'network', level: 'error', text: 'Failed to load resource: 404', url: 'http://x/c.png' } }),
    { source: 'log:network', level: 'error', text: 'Failed to load resource: 404', url: 'http://x/c.png' },
  )
  assert.equal(entryOf('Page.loadEventFired', {}), null)
})

test('consoleProblems：hydration（任何層級）、錯誤、例外要記；警告、一般訊息、擋掉的廣告網址不算', () => {
  const at = (e) => consoleProblems('/s/', 375, [e])
  assert.match(at({ source: 'console', level: 'error', text: 'Hydration completed but contains mismatches.', url: '' })[0], /hydration 對不上/)
  assert.match(at({ source: 'console', level: 'warning', text: '[Vue warn]: Hydration node mismatch', url: '' })[0], /hydration/)
  assert.equal(at({ source: 'exception', level: 'error', text: 'TypeError: boom', url: 'http://x/a.js' }).length, 1)
  assert.equal(at({ source: 'log:network', level: 'error', text: 'Failed to load resource: 404', url: 'http://127.0.0.1/s/x.webp' }).length, 1)
  assert.equal(at({ source: 'console', level: 'warning', text: 'deprecated', url: '' }).length, 0)
  assert.equal(at({ source: 'console', level: 'log', text: 'hello', url: '' }).length, 0)
  assert.equal(at({ source: 'log:network', level: 'error', text: 'Failed to load resource: net::ERR_BLOCKED_BY_CLIENT', url: 'https://pagead2.googlesyndication.com/x.js' }).length, 0)
  assert.equal(at({ source: 'log:network', level: 'error', text: 'Failed to load resource', url: 'https://www.googletagmanager.com/gtag/js?id=G-1' }).length, 0)
  assert.equal(at(null).length, 0)
  assert.equal(consoleProblems('/s/', 375, undefined).length, 0)
})

test('isBlocked：BLOCKED 的萬用字元', () => {
  assert.ok(isBlocked('https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js'))
  assert.ok(isBlocked('https://www.google-analytics.com/g/collect'))
  assert.ok(!isBlocked('http://127.0.0.1:5173/s/'))
  assert.ok(!isBlocked(undefined))
})

test('measureScript：先等 #app 掛載完（__vue_app__）再量', () => {
  assert.match(measureScript(375), /__vue_app__/)
})
