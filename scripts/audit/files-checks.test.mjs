import { test } from 'node:test'
import assert from 'node:assert/strict'
import { checkArtifacts, checkMachineFiles, checkOldSafari, checkPaths } from './files-checks.mjs'
import { SLUG, liveSite, mutate, previewSite, rootEnSite, skeletonSite } from './fixture.mjs'

const has = (list, id) => list.some((m) => m.startsWith(`${id}：`))
const withFile = (site, rel, text) => site.rebuild({ dist: new Map([...site.dist, [rel, text]]) })

test('J2：dist 不能有 robots.txt、ads.txt', () => {
  const site = skeletonSite()
  assert.deepEqual(checkMachineFiles(site.ctx), [])
  assert.ok(has(checkMachineFiles(withFile(site, 'robots.txt', 'User-agent: *')), 'J2'))
  assert.ok(has(checkMachineFiles(withFile(site, `${SLUG}/ads.txt`, 'google.com')), 'J2'))
})

test('J3：三個 stage 的基準都通過', () => {
  for (const site of [skeletonSite(), previewSite(), liveSite()]) assert.deepEqual(checkArtifacts(site.ctx), [])
})

test('J3：html 集合要等於 plan；不能留 404/index.html', () => {
  const site = skeletonSite()
  const extra = site.dist.get(`${SLUG}/index.html`)
  assert.ok(has(checkArtifacts(withFile(site, `${SLUG}/extra/index.html`, extra)), 'J3'))
  assert.ok(has(checkArtifacts(withFile(site, `${SLUG}/404/index.html`, extra)), 'J3'))
  const dist = new Map(site.dist)
  dist.delete(`${SLUG}/about/index.html`)
  assert.ok(has(checkArtifacts(site.rebuild({ dist })), 'J3'))
})

test('J3：沒發布的語系不能有資料夾，也不能有連到它的連結（skeleton 的 en 還沒審）', () => {
  const site = skeletonSite()
  assert.ok(has(checkArtifacts(withFile(site, `${SLUG}/en/assets.txt`, 'x')), 'J3'))
  const ctx = mutate(site, `${SLUG}/index.html`, (h) => h.replace('</main>', `<a href="https://www.casper.tw/${SLUG}/en/">English</a></main>`))
  assert.ok(has(checkArtifacts(ctx), 'J3'))
  // 根語系別名 /<slug>/zh-tw/ 也不能連
  const alias = mutate(site, `${SLUG}/index.html`, (h) => h.replace('</main>', `<a href="https://www.casper.tw/${SLUG}/zh-tw/">x</a></main>`))
  assert.ok(has(checkArtifacts(alias), 'J3'))
})

test('J3：任何檔案都不能有 $meta 或沒發布訊息檔的 meta.title', () => {
  const site = skeletonSite()
  assert.ok(has(checkArtifacts(withFile(site, `${SLUG}/assets/chunk.js`, 'const m = {"$meta":{}}')), 'J3'))
  // en 首頁的 title 沒發布，不能被打包進 chunk
  const title = site.messages.get('src/i18n/messages/home/en.json').meta.title
  const errs = checkArtifacts(withFile(site, `${SLUG}/assets/chunk.js`, `export default ${JSON.stringify({ t: title })}`))
  assert.ok(errs.some((m) => m.includes(title)))
})

test('J27：路徑段要小寫英數與單一連字號，子頁第一段不能像語系代碼', () => {
  const site = skeletonSite()
  assert.deepEqual(checkPaths(site.ctx), [])
  const html = site.dist.get(`${SLUG}/index.html`)
  assert.ok(has(checkPaths(withFile(site, `${SLUG}/About_Us/index.html`, html)), 'J27'))
  assert.ok(has(checkPaths(withFile(site, `${SLUG}/字數/index.html`, html)), 'J27'))
})

test('J3：根語系是 en 時，/<slug>/en/ 是別名，不能有資料夾也不能被連；/<slug>/zh-tw/ 是正常的前綴語系', () => {
  const site = rootEnSite('preview')
  assert.deepEqual(checkArtifacts(site.ctx), [])
  assert.ok(site.dist.has(`${SLUG}/zh-tw/index.html`))
  assert.ok(checkArtifacts(withFile(site, `${SLUG}/en/index.html`, site.dist.get(`${SLUG}/index.html`))).some((m) => m.includes(`${SLUG}/en/`)))
  const alias = mutate(site, `${SLUG}/de/index.html`, (h) => h.replace('</main>', `<a href="https://www.casper.tw/${SLUG}/en/about/">x</a></main>`))
  assert.ok(checkArtifacts(alias).some((m) => m.includes('根語系別名')))
})

test('J37：送出去的程式不能有往回看的正規式（舊 iPhone 整站沒反應）；別的正規式不擋', () => {
  const site = skeletonSite(), js = (text) => checkOldSafari(withFile(site, `${SLUG}/assets/a.js`, text))
  assert.deepEqual(checkOldSafari(site.ctx), [])
  for (const bad of ['const a=/(?<!\\d)20/', 'new RegExp("(?<=[a-z])x")', 'function f(){return /(?<![a-z])ue/g}']) assert.ok(has(js(bad), 'J37'), bad)
  for (const ok of ['/(?:^|[^a-z])20(?!\\d)/', '/(?=x)y/', '/(?<year>\\d+)/']) assert.deepEqual(js(ok), [], ok)
  assert.ok(has(checkOldSafari(withFile(site, `${SLUG}/x/index.html`, '<script>/(?<!a)b/</script>')), 'J37'))
})

test('J37：樣式的 @media 不能用 < > = 寫範圍（舊 iPhone 整段不成立，看到電腦版）；舊的寫法、@container 不擋', () => {
  const site = skeletonSite(), css = (text) => checkOldSafari(withFile(site, `${SLUG}/assets/a.css`, text))
  for (const bad of ['@media (width<=639px){a{b:c}}', '@media screen and (width >= 960px){a{b:c}}', '@media (400px<=width<=700px){a{b:c}}', '@media /* 手機; 平板 */ (width<=639px){a{b:c}}']) assert.ok(has(css(bad), 'J37'), bad)
  for (const ok of ['@media (max-width:639px){a{b:c}}', '@media not all and (min-width:640px){a>b{c:d}}', '@media print{a[href=x]{b:c}}', '@container (width>=30rem){a{b:c}}', '@media (max-width:639px) /* <= 639px */{a{b:c}}']) assert.deepEqual(css(ok), [], ok)
  const page = (html) => checkOldSafari(withFile(site, `${SLUG}/x/index.html`, html))
  assert.ok(has(page('<style media="all">@media (width<=639px){a{b:c}}</style>'), 'J37'))
  for (const bad of ['<style media="(width<=639px)">a{b:c}</style>', '<link rel="stylesheet" href="/a.css" media="(width&lt;=639px)">']) assert.ok(has(page(bad), 'J37'), bad)
  for (const ok of ['<p>@media (width<=639px) { 說明文字 }</p>', '<link rel="stylesheet" href="/a.css?v=1" media="(max-width: 639px)"><p title="media=(a>b)">x</p>']) assert.deepEqual(page(ok), [], ok)
})
