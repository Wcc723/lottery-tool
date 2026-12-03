import { test } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { validateConfig } from './i18n/plan.mjs'
import { parseJsonc } from './audit/context.mjs'
import { checkScript } from '../src/shared/shell/i18n/script-check.mjs'
import { BLANK_FALLBACK, BLANK_HOME_PAGE, BLANK_TEXT, LOCALES_FILE, blankConfig, blankMessages, compatDate, init, localeProblems, moveDemoFactualKeys, parseArgs, renameLock, rewriteDemoConfig, slugProblems, workspaceLocaleCodes, wranglerJsonc } from './init-tool.mjs'
import { LOCALES } from '../src/shared/shell/i18n/locales.mjs'

const here = new URL('..', import.meta.url)
// 測試用的登錄表代碼：直接讀這個專案 src/shared/ 的副本，不寫死清單（之後加語系不必改這支測試）
const KNOWN = LOCALES.map((l) => l.code)
// 一定不在登錄表的代碼
const UNKNOWN = ['xx', 'qq', 'zz'].find((c) => !KNOWN.includes(c))

test('workspaceLocaleCodes：從 workspace 的 locales.mjs 讀代碼；找不到就丟錯', async () => {
  const ws = mkdtempSync(join(tmpdir(), 'cs-ws-'))
  try {
    await assert.rejects(workspaceLocaleCodes(ws), /locales\.mjs/)
    mkdirSync(join(ws, 'shared/shell/i18n'), { recursive: true })
    writeFileSync(join(ws, LOCALES_FILE), "export const LOCALES = [{ code: 'en' }, { code: 'zh-tw' }, { code: 'fr' }]\n")
    assert.deepEqual(await workspaceLocaleCodes(ws), ['en', 'zh-tw', 'fr'])
  } finally {
    rmSync(ws, { recursive: true, force: true })
  }
})

test('slugProblems：格式、長度、泛用字、像語系代碼、保留名稱', () => {
  assert.deepEqual(slugProblems('lucky-draw'), [])
  for (const bad of ['Lucky', 'a--b-c', 'tool', 'qr', 'zh-tw', 'abc_d', 'template-demo']) assert.ok(slugProblems(bad).length, bad)
  assert.ok(slugProblems('sound-effects', ['sound-effects']).length)
})

test('parseArgs：預設值、x-default 有 en 用 en、不認得的參數丟錯', () => {
  const o = parseArgs(['lucky-draw'])
  assert.deepEqual([o.locales, o.root, o.xDefault, o.source, o.keepDemo, o.install], [['zh-tw', 'en'], 'zh-tw', 'en', 'zh-tw', false, true])
  assert.equal(parseArgs(['abcde', '--locales', 'zh-tw,ja']).xDefault, 'zh-tw')
  assert.equal(parseArgs(['abcde', '--keep-demo', '--no-install']).keepDemo, true)
  assert.throws(() => parseArgs(['abcde', '--bogus']))
  assert.throws(() => parseArgs([]))
  assert.throws(() => parseArgs(['abcde', '--root']))
  assert.equal(o.name, 'casper-lucky-draw')
  assert.equal(parseArgs(['lucky-draw', '--name', 'lucky-draw']).name, 'lucky-draw')
  assert.throws(() => parseArgs(['lucky-draw', '--name', 'other']))
})

test('localeProblems：root、x-default、source 都要在 locales 裡', () => {
  assert.deepEqual(localeProblems({ locales: ['zh-tw', 'en'], root: 'zh-tw', xDefault: 'en', source: 'zh-tw' }, KNOWN), [])
  assert.ok(localeProblems({ locales: ['zh-tw', UNKNOWN], root: 'zh-tw', xDefault: 'zh-tw', source: 'zh-tw' }, KNOWN).length)
  assert.ok(localeProblems({ locales: ['zh-tw'], root: 'en', xDefault: 'zh-tw', source: 'zh-tw' }, KNOWN).length)
  // 登錄表多了一個語系（workspace 加第八語）：只要 known 裡有就接受，這支不用改
  assert.deepEqual(localeProblems({ locales: ['zh-tw', UNKNOWN], root: 'zh-tw', xDefault: 'zh-tw', source: 'zh-tw' }, [...KNOWN, UNKNOWN]), [])
  // 根語系與 x-default 只能是有語言標示的語系（anchors，init 從 workspace 的 urls.mjs 讀）；source 不受限
  const anchors = ['zh-tw', 'en']
  assert.deepEqual(localeProblems({ locales: ['ja', 'en'], root: 'en', xDefault: 'en', source: 'ja' }, KNOWN, anchors), [])
  assert.ok(localeProblems({ locales: ['ja', 'en'], root: 'ja', xDefault: 'en', source: 'ja' }, KNOWN, anchors).some((m) => m.includes('--root')))
  assert.ok(localeProblems({ locales: ['ja', 'en'], root: 'en', xDefault: 'ja', source: 'en' }, KNOWN, anchors).some((m) => m.includes('--x-default')))
})

test('rewriteDemoConfig：改寫 slug 與語系；根語系不在示範頁語系裡就拿掉那頁', async (t) => {
  const src = readFileSync(new URL('src/tool.config.mjs', here), 'utf8')
  if (!src.includes("id: 'cjk-counting'")) return t.skip('這個專案已經拿掉示範內容')
  const { config, dropped } = rewriteDemoConfig(src, { slug: 'lucky-draw', locales: ['ja', 'en'], root: 'en', xDefault: 'en', source: 'en' }, KNOWN)
  assert.deepEqual(dropped, ['cjk-counting'])
  assert.match(config, /slug: 'lucky-draw'/)
  assert.match(config, /\n  locales: \['en', 'ja'\]/)
  const rest = KNOWN.filter((c) => !['en', 'ja'].includes(c)).map((c) => `'${c}'`).join(', ')
  assert.ok(config.includes(`previewLocales: [${rest}]`))
  assert.match(config, /rootLocale: 'en'/)
  assert.ok(!config.includes('cjk-counting'))
  // 改寫後的設定仍然合格：相對 import 換成絕對網址，寫到暫存資料夾再 import
  const dir = mkdtempSync(join(tmpdir(), 'cs-init-'))
  try {
    const file = join(dir, 'tool.config.mjs')
    writeFileSync(file, config.replace(/from '\.\/([^']+)'/g, (m, rel) => `from '${new URL(`src/${rel}`, here).href}'`))
    const { default: cfg } = await import(pathToFileURL(file).href)
    assert.deepEqual(validateConfig(cfg), [])
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('blankConfig 與 blankMessages：合格、每個語系的佔位文字過書寫系統檢查', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'cs-init-'))
  try {
    for (const opts of [{ slug: 'lucky-draw', locales: ['zh-tw', 'en'], root: 'zh-tw', xDefault: 'en', source: 'zh-tw' }, { slug: 'sound-lab', locales: ['en', 'ja', 'de'], root: 'en', xDefault: 'en', source: 'en' }]) {
      const file = join(dir, `${opts.slug}.mjs`)
      writeFileSync(file, blankConfig(opts, KNOWN))
      const { default: cfg } = await import(pathToFileURL(file).href)
      assert.deepEqual(validateConfig(cfg), [])
      assert.equal(cfg.stage, 'skeleton')
    }
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
  // 佔位文字只驗 BLANK_TEXT 有的語系（不綁登錄表）；每一筆都要是登錄表認得的代碼
  for (const code of Object.keys(BLANK_TEXT)) {
    assert.ok(KNOWN.includes(code), code)
    const { home, tool } = blankMessages(code)
    for (const s of [home.meta.title, home.meta.description, home.h1, home.lead, tool.name, tool.summary, tool.backHome]) {
      assert.deepEqual(checkScript(code, s, { scope: 'string' }), [], `${code}：${s}`)
    }
    // summary 是全站工具清單的一句用途：不能跟 name 相同（plan 的 summaryProblems）
    assert.notEqual(tool.summary, tool.name, code)
  }
  // 登錄表新加、BLANK_TEXT 還沒有的語系：退回英文並警告，不丟錯
  const warned = []
  const fb = blankMessages(UNKNOWN, { warn: (m) => warned.push(m) })
  assert.equal(fb.home.h1, BLANK_TEXT[BLANK_FALLBACK].name)
  assert.equal(warned.length, 1)
  assert.match(BLANK_HOME_PAGE, /useI18n/)
})

test('wranglerJsonc：換 Worker 名、slug 與日期，結果是合格的 JSONC', () => {
  const example = readFileSync(new URL('wrangler.jsonc.example', here), 'utf8')
  assert.equal(parseJsonc(wranglerJsonc(example, 'lucky-draw', '2026-11-04', 'lucky-draw')).name, 'lucky-draw')
  const w = parseJsonc(wranglerJsonc(example, 'lucky-draw', '2026-11-04'))
  assert.equal(w.name, 'casper-lucky-draw')
  assert.equal(w.compatibility_date, '2026-11-04')
  assert.deepEqual(w.routes.map((r) => r.pattern), ['www.casper.tw/lucky-draw*', 'www.casper.tw/lucky-draw/*'])
})

test('compatDate：取當天與鎖定的 workerd 日期較早的那個；lock 讀不到 workerd 就用當天', () => {
  const lock = { packages: { 'node_modules/workerd': { version: '1.20260918.1' } } }
  assert.equal(compatDate('2026-11-03', lock), '2026-09-18')
  assert.equal(compatDate('2026-09-01', lock), '2026-09-01')
  assert.equal(compatDate('2026-11-03', null), '2026-11-03')
  assert.equal(compatDate('2026-11-03', { packages: {} }), '2026-11-03')
  // 範本自己的 package-lock.json 要讀得到 workerd，wrangler dev 才啟動得了
  const lockUrl = new URL('package-lock.json', here)
  if (!existsSync(lockUrl)) return
  const own = JSON.parse(readFileSync(lockUrl, 'utf8'))
  assert.match(compatDate('2999-12-31', own), /^\d{4}-\d{2}-\d{2}$/)
  assert.notEqual(compatDate('2999-12-31', own), '2999-12-31')
})

test('init：在 workspace 的 templates/tool 本身跑、已經 init 過都拒絕', async () => {
  const ws = mkdtempSync(join(tmpdir(), 'cs-ws-'))
  try {
    await assert.rejects(init(['lucky-draw', '--workspace', ws, '--no-install'], { root: join(ws, 'templates/tool'), log: () => {} }), /templates\/tool/)
    // 這個專案的 tool.config.mjs 已經不是範本（slug 不是 template-demo）時也拒絕
    const src = readFileSync(new URL('src/tool.config.mjs', here), 'utf8')
    if (!src.includes("slug: 'template-demo'")) {
      await assert.rejects(init(['lucky-draw', '--workspace', ws, '--no-install'], { root: new URL('.', here).pathname, log: () => {} }))
    }
  } finally {
    rmSync(ws, { recursive: true, force: true })
  }
})

test('renameLock：只換根名字，相依不動', () => {
  const lock = { name: 'template-demo', version: '0.1.0', lockfileVersion: 3, packages: { '': { name: 'template-demo', version: '0.1.0' }, 'node_modules/vue': { version: '3.5.43' } } }
  const out = renameLock(lock, 'lucky-draw')
  assert.equal(out.name, 'lucky-draw')
  assert.equal(out.packages[''].name, 'lucky-draw')
  assert.deepEqual(out.packages['node_modules/vue'], { version: '3.5.43' })
  assert.equal(lock.name, 'template-demo', '不改到傳進來的物件')
  assert.equal(renameLock({ name: 'x' }, 'y').name, 'y')
})

test('moveDemoFactualKeys：正本換掉時把 factualKeys 搬到新的正本；新的正本沒有這頁就只清掉', () => {
  const dir = mkdtempSync(join(tmpdir(), 'cs-facts-'))
  try {
    const meta = (keys) => ({ $meta: { updatedAt: null, firstReviewedAt: null, factualKeys: keys, review: {}, rebases: [] }, h1: 'x' })
    const put = (id, code, data) => { mkdirSync(join(dir, id), { recursive: true }); writeFileSync(join(dir, id, `${code}.json`), JSON.stringify(data)) }
    const get = (id, code) => JSON.parse(readFileSync(join(dir, id, `${code}.json`), 'utf8'))
    put('home', 'zh-tw', meta(['sections.a']))
    put('home', 'en', meta([]))
    put('only-zh', 'zh-tw', meta(['b']))
    put('tool', 'zh-tw', meta([]))
    assert.deepEqual(moveDemoFactualKeys(dir, 'zh-tw', 'en'), ['home'])
    assert.deepEqual(get('home', 'en').$meta.factualKeys, ['sections.a'])
    assert.deepEqual(get('home', 'zh-tw').$meta.factualKeys, [])
    assert.deepEqual(get('only-zh', 'zh-tw').$meta.factualKeys, [])
    assert.equal(get('home', 'en').h1, 'x')
    assert.deepEqual(moveDemoFactualKeys(dir, 'en', 'en'), [])
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})
