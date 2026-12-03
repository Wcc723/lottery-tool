import { test } from 'node:test'
import assert from 'node:assert/strict'
import { checkMissing, checkNoAutoRedirect, checkTemplateLeftovers } from './content-checks.mjs'
import { SLUG, mutate, previewSite } from './fixture.mjs'

const has = (list, id) => list.some((m) => m.startsWith(`${id}：`))
const preview = previewSite()
const page = `${SLUG}/ja/about/index.html`

test('J13：⟦missing: 要失敗並列出 key', () => {
  assert.deepEqual(checkMissing(preview.ctx), [])
  const errs = checkMissing(mutate(preview, page, (h) => h.replace('</main>', '<p>⟦missing:sections.how.h2⟧</p></main>')))
  assert.ok(errs.some((m) => m.includes('sections.how.h2')))
})

test('J14：{{ }}、沒代入的佔位符、undefined、NaN、[object Object] 都失敗', () => {
  assert.deepEqual(checkTemplateLeftovers(preview.ctx), [])
  for (const bad of ['<p>{{ t("x") }}</p>', '<p>合計 {n} 文字</p>', '<p>値は undefined です</p>', '<p>NaN 文字</p>', '<p>[object Object]</p>', '<a title="{{x}}" href="#">x</a>']) {
    assert.ok(has(checkTemplateLeftovers(mutate(preview, page, (h) => h.replace('</main>', `${bad}</main>`))), 'J14'), bad)
  }
})

test('J14：script、style 裡的大括號不算', () => {
  const ok = mutate(preview, page, (h) => h.replace('</main>', '<script>const a = {n}</script><style>.x{color:red}</style></main>'))
  assert.deepEqual(checkTemplateLeftovers(ok), [])
})

test('J19：meta refresh、location.replace(、location.href= 都失敗', () => {
  assert.deepEqual(checkNoAutoRedirect(preview.ctx), [])
  assert.ok(has(checkNoAutoRedirect(mutate(preview, page, (h) => h.replace('</head>', '<meta http-equiv="refresh" content="0;url=/">\n</head>'))), 'J19'))
  assert.ok(has(checkNoAutoRedirect(mutate(preview, page, (h) => h.replace('</head>', '<script>location.replace("/x/")</script></head>'))), 'J19'))
  assert.ok(has(checkNoAutoRedirect(mutate(preview, page, (h) => h.replace('</head>', '<script>if (navigator.language) location.href = "/ja/"</script></head>'))), 'J19'))
  // 比較 location.href 不算轉址
  assert.deepEqual(checkNoAutoRedirect(mutate(preview, page, (h) => h.replace('</head>', '<script>if (location.href == "x") {}</script></head>'))), [])
})
