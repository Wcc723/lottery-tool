// node --test src/features/modes/modes.test.mjs：抽法分頁列
import { test } from 'node:test'
import assert from 'node:assert/strict'
import config from '../../tool.config.mjs'
import { DEFAULT_MODE, MODES, MOVED_HASHES, homeModesOf, modeFromHash, modeIds, modeTabs, movedHashTarget } from './modes.mjs'

const BASE = 'https://www.casper.tw/lottery-tool/'
const navOf = (code, pages) => pages.map((page) => ({
  page,
  href: `${BASE}${code === 'zh-tw' ? '' : `${code}/`}${config.pages.find((p) => p.id === page)?.path ?? `${page}/`}`,
}))
const pagesIn = (code) => config.pages.filter((p) => p.locales === '*' || p.locales.includes(code)).map((p) => p.id)

test('順序：zh-tw 是名單抽獎、號碼 1 到 N、轉盤、分組、排座位、留言抽獎；en 是 Name Draw、Number Draw、Wheel Spinner、Random Groups、Seating Chart（轉盤 2026-12-10 加開 en；是非轉盤 2026-12-23 接在轉盤後面）', () => {
  assert.deepEqual(modeIds('zh-tw', pagesIn('zh-tw')), ['list', 'numbers', 'wheel', 'yesno', 'teams', 'seats', 'comments'])
  assert.deepEqual(modeIds('en', pagesIn('en')), ['list', 'numbers', 'wheel', 'yesno', 'teams', 'seats'])
  assert.deepEqual(modeIds('ja', pagesIn('ja')), ['list', 'numbers', 'wheel'], '日文只有首頁與轉盤兩頁（2026-12-24）')
})

test('每個子頁抽法都對到 tool.config.mjs 的一頁，首頁模式都在 home', () => {
  const ids = config.pages.map((p) => p.id)
  for (const m of MODES) assert.ok(ids.includes(m.page), m.id)
  for (const m of MODES.filter((x) => x.hash)) assert.equal(m.page, 'home')
  assert.ok(homeModesOf('zh-tw').includes(DEFAULT_MODE))
  assert.deepEqual(homeModesOf('ja'), ['list', 'numbers'])
  assert.deepEqual(homeModesOf('ko'), [DEFAULT_MODE], '沒登記的語系只有名單抽獎')
  // 留言抽獎是子頁（站長 2026-12-03「這個也用獨立路由」），只有 zh-tw
  assert.equal(MODES.find((m) => m.id === 'comments')?.hash, null)
  assert.deepEqual(config.pages.find((p) => p.id === 'comments')?.locales, ['zh-tw'])
  for (const page of Object.values(MOVED_HASHES)) assert.ok(ids.includes(page), page)
})

test('沒產生的子頁不列（還沒上線的抽法不顯示）', () => {
  assert.deepEqual(modeIds('zh-tw', ['home', 'teams']), ['list', 'numbers', 'teams'])
  assert.deepEqual(modeIds('zh-tw', ['home', 'teams', 'comments']), ['list', 'numbers', 'teams', 'comments'])
  assert.deepEqual(modeIds('en', ['teams']), ['teams'])
  assert.deepEqual(modeIds('en', ['home', 'teams']), ['list', 'numbers', 'teams'])
})

test('modeFromHash：認得的模式照用，其他一律回名單抽獎', () => {
  assert.equal(modeFromHash('#numbers', 'zh-tw'), 'numbers')
  assert.equal(modeFromHash('#COMMENTS', 'zh-tw'), 'list', '留言抽獎搬成子頁了，首頁不再有這個模式')
  assert.equal(modeFromHash('', 'zh-tw'), 'list')
  assert.equal(modeFromHash('#wheel', 'zh-tw'), 'list', '轉盤是子頁，不是首頁的模式')
  assert.equal(modeFromHash('#numbers', 'en'), 'numbers', 'en 首頁有號碼模式')
  assert.equal(modeFromHash('#comments', 'en'), 'list', 'en 沒有留言抽獎')
  assert.equal(modeFromHash('#<script>', 'zh-tw'), 'list')
  assert.equal(modeFromHash(undefined, 'zh-tw'), 'list')
})

test('modeTabs 在首頁：同頁模式連 #hash、目前模式 aria-current="true"，子頁是完整網址', () => {
  const tabs = modeTabs({ code: 'zh-tw', nav: navOf('zh-tw', pagesIn('zh-tw')), page: 'home', mode: 'numbers' })
  assert.deepEqual(tabs, [
    { id: 'list', href: '#list', current: null },
    { id: 'numbers', href: '#numbers', current: 'true' },
    { id: 'wheel', href: `${BASE}wheel/`, current: null },
    { id: 'yesno', href: `${BASE}yes-or-no-wheel/`, current: null },
    { id: 'teams', href: `${BASE}teams/`, current: null },
    { id: 'seats', href: `${BASE}seats/`, current: null },
    { id: 'comments', href: `${BASE}comments/`, current: null },
  ])
})

test('modeTabs 在留言抽獎頁：留言抽獎是目前子頁，名單抽獎連首頁、號碼連首頁加 #numbers', () => {
  const tabs = modeTabs({ code: 'zh-tw', nav: navOf('zh-tw', pagesIn('zh-tw')), page: 'comments' })
  assert.deepEqual(tabs.map((t) => [t.id, t.href, t.current]), [
    ['list', BASE, null],
    ['numbers', `${BASE}#numbers`, null],
    ['wheel', `${BASE}wheel/`, null],
    ['yesno', `${BASE}yes-or-no-wheel/`, null],
    ['teams', `${BASE}teams/`, null],
    ['seats', `${BASE}seats/`, null],
    ['comments', `${BASE}comments/`, 'page'],
  ])
})

test('movedHashTarget：舊的 #comments 換到留言抽獎頁；沒有那一頁的語系、其他 hash 都是 null', () => {
  const zh = navOf('zh-tw', pagesIn('zh-tw'))
  assert.equal(movedHashTarget('#comments', zh), `${BASE}comments/`)
  assert.equal(movedHashTarget('#COMMENTS ', zh), `${BASE}comments/`)
  assert.equal(movedHashTarget('comments', zh), `${BASE}comments/`)
  for (const h of ['', '#', '#list', '#numbers', '#wheel', '#comments/x', '#constructor', '#__proto__', null, undefined]) {
    assert.equal(movedHashTarget(h, zh), null, String(h))
  }
  assert.equal(movedHashTarget('#comments', navOf('en', pagesIn('en'))), null, 'en 沒有留言抽獎頁')
  assert.equal(movedHashTarget('#comments', []), null)
})

test('modeTabs 在子頁：名單抽獎連首頁本身、其他首頁模式帶 #hash，目前子頁 aria-current="page"', () => {
  const tabs = modeTabs({ code: 'zh-tw', nav: navOf('zh-tw', pagesIn('zh-tw')), page: 'teams' })
  assert.equal(tabs.find((t) => t.id === 'list').href, BASE)
  assert.equal(tabs.find((t) => t.id === 'numbers').href, `${BASE}#numbers`)
  assert.equal(tabs.find((t) => t.id === 'comments').href, `${BASE}comments/`)
  assert.deepEqual(tabs.filter((t) => t.current).map((t) => [t.id, t.current]), [['teams', 'page']])
  const en = modeTabs({ code: 'en', nav: navOf('en', pagesIn('en')), page: 'seats' })
  assert.deepEqual(en.map((t) => t.href), [`${BASE}en/`, `${BASE}en/#numbers`, `${BASE}en/wheel/`, `${BASE}en/yes-or-no-wheel/`, `${BASE}en/teams/`, `${BASE}en/seats/`])
  assert.equal(en[5].current, 'page')
})
