import { test } from 'node:test'
import assert from 'node:assert/strict'
import { checkDemo, checkPreviewGuard, checkRoute, checkSuperset } from './config-checks.mjs'
import { fixtureConfig, liveSite, previewSite, skeletonSite } from './fixture.mjs'

const has = (list, id) => list.some((m) => m.startsWith(`${id}：`))

test('J1：範本的 wrangler.jsonc 換好 slug 後通過', () => {
  assert.deepEqual(checkRoute(skeletonSite().ctx), [])
})

test('J1：name、routes、custom_domain、workers_dev、package.json 不對就失敗', () => {
  const { ctx } = skeletonSite()
  const w = ctx.wrangler
  assert.ok(has(checkRoute({ ...ctx, wrangler: { ...w, name: 'other' } }), 'J1'))
  assert.ok(has(checkRoute({ ...ctx, pkg: { name: 'other' } }), 'J1'))
  assert.ok(has(checkRoute({ ...ctx, wrangler: { ...w, routes: [w.routes[0]] } }), 'J1'))
  assert.ok(has(checkRoute({ ...ctx, wrangler: { ...w, routes: [{ pattern: 'www.casper.tw/*', zone_name: 'casper.tw' }, w.routes[1]] } }), 'J1'))
  assert.ok(has(checkRoute({ ...ctx, wrangler: { ...w, routes: w.routes.map((r) => ({ ...r, custom_domain: true })) } }), 'J1'))
  assert.ok(has(checkRoute({ ...ctx, wrangler: { ...w, workers_dev: true } }), 'J1'))
  // Worker 名（0015）：範本預設 casper-<slug>；舊工具的 slug 也通過；別的前綴、package.json 不一致都失敗
  const slug = ctx.cfg.slug
  assert.equal(w.name, `casper-${slug}`)
  assert.deepEqual(checkRoute({ ...ctx, wrangler: { ...w, name: slug }, pkg: { name: slug } }), [])
  assert.ok(has(checkRoute({ ...ctx, pkg: { name: slug } }), 'J1'))
  assert.ok(has(checkRoute({ ...ctx, wrangler: { ...w, name: `tool-${slug}` }, pkg: { name: `tool-${slug}` } }), 'J1'))
  assert.ok(has(checkRoute({ ...ctx, wrangler: null }), 'J1'))
})

test('J31：每頁的 locales 要包含 rootLocale，xDefaultLocale 要在 locales 裡', () => {
  assert.deepEqual(checkSuperset({ cfg: fixtureConfig() }), [])
  const cfg = fixtureConfig()
  cfg.pages[2] = { ...cfg.pages[2], locales: ['ja'] }
  assert.ok(has(checkSuperset({ cfg }), 'J31'))
  assert.ok(has(checkSuperset({ cfg: fixtureConfig({ xDefaultLocale: 'ja' }) }), 'J31'))
})

test('J32：demo: true 的頁要失敗', () => {
  assert.deepEqual(checkDemo({ cfg: fixtureConfig() }), [])
  const cfg = fixtureConfig()
  cfg.pages[0] = { ...cfg.pages[0], demo: true }
  assert.ok(has(checkDemo({ cfg }), 'J32'))
})

test('J34：preview 在 CI 建要失敗；preview 要有標記；skeleton、live 不能有標記', () => {
  const preview = previewSite()
  assert.deepEqual(checkPreviewGuard(preview.ctx), [])
  assert.ok(has(checkPreviewGuard({ ...preview.ctx, env: { CI: 'true' } }), 'J34'))
  assert.ok(has(checkPreviewGuard({ ...preview.ctx, env: { WORKERS_CI: '1' } }), 'J34'))
  assert.ok(has(checkPreviewGuard({ ...preview.ctx, files: preview.ctx.files.filter((f) => !f.endsWith('.cs-preview')) }), 'J34'))
  for (const site of [skeletonSite(), liveSite()]) {
    assert.deepEqual(checkPreviewGuard(site.ctx), [])
    assert.ok(has(checkPreviewGuard({ ...site.ctx, files: [...site.ctx.files, `${site.cfg.slug}/.cs-preview`] }), 'J34'))
  }
})
