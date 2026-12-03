// J35：src 靜態掃描。最後一個測試掃這個專案真的 src/。
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { ROOT } from '../i18n/plan.mjs'
import { importsOf, readSourceTree, scanSource } from './src-scan.mjs'
// ALLOWED 的例外在 src-scan.mjs 檔頭（抽獎大師加的）

test('J35：useHead、RouterLink、router.push、location.replace( 都擋', () => {
  for (const bad of ["useHead({ title: 'x' })", '<RouterLink to="/x">x</RouterLink>', '<router-link to="/">x</router-link>', "router.push('/ja/')", "router.replace('/')", "location.replace('/x/')", "location.assign('/x/')"]) {
    assert.equal(scanSource(new Map([['src/pages/X.vue', bad]])).length, 1, bad)
  }
})

test('J35 的例外只在列出的檔、列出的字、列出的次數內（舊的 #comments 換到留言抽獎頁）', () => {
  const file = 'src/features/modes/use-mode-hash.ts'
  assert.deepEqual(scanSource(new Map([[file, "window.location.replace(to)"]])), [])
  assert.equal(scanSource(new Map([[file, 'location.replace(a); location.replace(b)']])).length, 1, '多一次就擋')
  assert.equal(scanSource(new Map([[file, "location.assign('/x/')"]])).length, 1, '別的字照擋')
  assert.equal(scanSource(new Map([['src/pages/HomePage.vue', 'location.replace(to)']])).length, 1, '別的檔照擋')
})

test('J35：client 程式不能 import node: 模組或 review.mjs；review.mjs 本身與測試檔不算', () => {
  assert.equal(scanSource(new Map([['src/a.ts', "import { readFileSync } from 'node:fs'"]])).length, 1)
  assert.equal(scanSource(new Map([['src/a.ts', "const m = await import('node:path')"]])).length, 1)
  assert.equal(scanSource(new Map([['src/a.vue', "import { hashOf } from '../shared/shell/i18n/review.mjs'"]])).length, 1)
  assert.deepEqual(scanSource(new Map([['src/shared/shell/i18n/review.mjs', "import { createHash } from 'node:crypto'"]])), [])
  // messages.mjs（I.2）import review.mjs：它本身不算，client 程式 import 它要擋
  assert.deepEqual(scanSource(new Map([['src/shared/shell/i18n/messages.mjs', "import { hashOf } from './review.mjs'"]])), [])
  assert.equal(scanSource(new Map([['src/pages/X.vue', "import { lintProblems } from '../shared/shell/i18n/messages.mjs'"]])).length, 1)
  assert.equal(scanSource(new Map([['src/i18n/index.ts', "const m = await import('../shared/shell/i18n/messages.mjs')"]])).length, 1)
  assert.deepEqual(scanSource(new Map([['src/features/x.test.mjs', "import { test } from 'node:test'"]])), [])
})

test('importsOf：靜態、動態、副作用 import 都抓得到', () => {
  const src = "import a from 'a'\nimport { b,\n c } from \"b\"\nimport 'c.css'\nexport { d } from 'd'\nconst e = import('e')"
  assert.deepEqual(importsOf(src), ['a', 'b', 'c.css', 'd', 'e'])
})

test('J35：這個專案的 src/ 通過', () => {
  assert.deepEqual(scanSource(readSourceTree(ROOT)), [])
})
