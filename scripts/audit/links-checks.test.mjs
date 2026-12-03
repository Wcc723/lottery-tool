import { test } from 'node:test'
import assert from 'node:assert/strict'
import { TOOLS_GROUP_SELECTOR, checkInternalLinks, checkLanguageMenu, checkSiteTools, expectedTargets, wwwLocaleMap } from './links-checks.mjs'
import { OTHER_TOOL, SLUG, fixtureConfig, fixtureToolsIndex, liveSite, makeSite, mutate, previewSite, skeletonSite } from './fixture.mjs'
import { SHELL_STRINGS } from '../../src/shared/shell/i18n/shell-strings.mjs'
import { noteSeparator } from '../../src/shared/shell/i18n/format.mjs'

const has = (list, id) => list.some((m) => m.startsWith(`${id}：`))
const preview = previewSite()
const live = liveSite()

test('J17：基準通過', () => {
  assert.deepEqual(checkInternalLinks(preview.ctx), [])
  assert.deepEqual(checkInternalLinks(live.ctx), [])
})

test('J17：相對網址、大寫、沒尾斜線、對不到的頁都失敗', () => {
  const page = `${SLUG}/ja/index.html`
  for (const href of [`/${SLUG}/ja/about/`, `https://www.casper.tw/${SLUG}/ja/About/`, `https://www.casper.tw/${SLUG}/ja/about`, `https://www.casper.tw/${SLUG}/ja/nope/`]) {
    assert.ok(has(checkInternalLinks(mutate(preview, page, (h) => h.replace('</main>', `<a href="${href}">x</a></main>`))), 'J17'), href)
  }
})

test('J17：連到其他語系的頁要有 hreflang；非繁中頁連到工具以外的 www 頁要標 zh-Hant', () => {
  const page = `${SLUG}/ja/index.html`
  const other = mutate(preview, page, (h) => h.replace('</main>', `<a href="https://www.casper.tw/${SLUG}/ko/">한국어</a></main>`))
  assert.ok(checkInternalLinks(other).some((m) => m.includes('hreflang="ko"')))
  const blog = mutate(preview, page, (h) => h.replace('</main>', '<a href="https://www.casper.tw/categories/">ブログ</a></main>'))
  assert.ok(checkInternalLinks(blog).some((m) => m.includes('zh-Hant')))
  // 繁中頁連部落格不用標
  const zh = mutate(preview, `${SLUG}/index.html`, (h) => h.replace('</main>', '<a href="https://www.casper.tw/categories/">文章</a></main>'))
  assert.deepEqual(checkInternalLinks(zh), [])
})

test('J17：法務對照表裡同語言的版本不用標 hreflang（live 的 zh-cn 隱私權頁）', () => {
  const p = live.ctx.byRel.get(`${SLUG}/zh-cn/index.html`)
  assert.ok(p.doc.querySelector('footer a[href="https://www.casper.tw/site-policies/zh-cn/privacy/"]'))
  assert.deepEqual(checkInternalLinks(live.ctx), [])
})

test('J18：基準通過；404 的選單連各語系首頁', () => {
  assert.deepEqual(checkLanguageMenu(preview.ctx), [])
  assert.deepEqual(checkLanguageMenu(live.ctx), [])
  const nf = preview.ctx.byRel.get(`${SLUG}/ja/404.html`)
  assert.ok(expectedTargets(preview.ctx, nf).every((t) => t.href.endsWith(t.code === 'zh-tw' ? `/${SLUG}/` : `/${SLUG}/${t.code}/`)))
})

test('J18：少一項、目前語系是連結、退路沒標 data-fallback、href 不對、preview 語系沒標都失敗', () => {
  const page = `${SLUG}/ja/guide/index.html`
  const drop = mutate(preview, page, (h) => h.replace(/<li><a [^>]*hreflang="ko"[\s\S]*?<\/li>/, ''))
  assert.ok(checkLanguageMenu(drop).some((m) => m.includes('項')))
  const cur = mutate(preview, page, (h) => h.replace('<span aria-current="true" lang="ja">日本語</span>', `<a href="https://www.casper.tw/${SLUG}/ja/guide/" hreflang="ja" lang="ja">日本語</a>`))
  assert.ok(checkLanguageMenu(cur).some((m) => m.includes('aria-current')))
  // guide 只有 zh-tw 與 ja，其他語系是退路
  const fb = mutate(preview, page, (h) => h.replace(/(hreflang="ko" lang="ko" data-foreign) data-fallback/, '$1'))
  assert.ok(checkLanguageMenu(fb).some((m) => m.includes('data-fallback')))
  const href = mutate(preview, page, (h) => h.replace(`href="https://www.casper.tw/${SLUG}/ko/"`, `href="https://www.casper.tw/${SLUG}/ko/guide/"`))
  assert.ok(has(checkLanguageMenu(href), 'J18'))
  const pv = mutate(preview, page, (h) => h.replace(/(hreflang="de"[^>]*) data-preview/, '$1'))
  assert.ok(checkLanguageMenu(pv).some((m) => m.includes('data-preview')))
})

test('J18：退路要用目標語系的 lang.homeOnly 說明', () => {
  // ja 的 guide 沒有 en 版：en 那一項是退路，要接 en 自己的 lang.homeOnly；ko 的說明用全形括號開頭，前面不插空白
  const page = `${SLUG}/ja/guide/index.html`
  const note = SHELL_STRINGS.en['lang.homeOnly']
  const en = preview.ctx.byRel.get(page).doc.querySelector('a[hreflang="en"]')
  assert.ok(en.hasAttribute('data-fallback'))
  assert.ok(en.textContent.includes(note))
  const ctx = mutate(preview, page, (h) => h.replace(`<span>${noteSeparator(note)}${note}</span>`, ''))
  assert.ok(checkLanguageMenu(ctx).some((m) => m.includes('的 en 連到首頁')))
  const zh = preview.ctx.byRel.get(page).doc.querySelector('a[hreflang="zh-Hans"]')
  assert.equal(zh.textContent, `${zh.firstChild.textContent}${SHELL_STRINGS['zh-cn']['lang.homeOnly']}`)
  assert.ok(!zh.textContent.includes(' （'))
})

test('J18：多語工具只有根語系發布（骨架期的預設）時不出語言選單，出了就失敗', async () => {
  const { skeletonSite } = await import('./fixture.mjs')
  const sk = skeletonSite()
  assert.deepEqual([...new Set(sk.plan.entries.map((e) => e.locale))], ['zh-tw'])
  assert.ok(sk.plan.entries.every((e) => e.switchTargets.length === 0))
  assert.ok(sk.plan.notFound.every((e) => e.switchTargets.length === 0))
  assert.deepEqual(checkLanguageMenu(sk.ctx), [])
  for (const p of sk.ctx.pages) assert.equal(p.doc.querySelector('[data-cs-lang]'), null, p.rel)
  const bad = mutate(sk, `${SLUG}/index.html`, (h) => h.replace('</header>', '<details data-cs-lang><ul><li><span aria-current="true" lang="zh-Hant-TW">繁體中文</span></li></ul></details></header>'))
  assert.ok(checkLanguageMenu(bad).some((m) => m.includes('只列得出 1 個語系')))
  // hreflang 照 B.7 照樣輸出（自己加 x-default）
  assert.equal(sk.plan.entries.find((e) => e.page === 'home').alternates.length, 1)
})

test('J18：單語工具不能有語言選單', () => {
  const single = makeSite({ cfg: fixtureConfig({ locales: ['zh-tw'], previewLocales: [], xDefaultLocale: 'zh-tw', reviewers: { 'zh-tw': [{ id: 'casper', native: true }] } }) })
  assert.deepEqual(checkLanguageMenu(single.ctx), [])
  const bad = mutate(single, `${SLUG}/index.html`, (h) => h.replace('</header>', '<details data-cs-lang><ul><li>x</li></ul></details></header>'))
  assert.ok(has(checkLanguageMenu(bad), 'J18'))
})

// ── J17 的目的地語系表、J36 頁尾工具組（主站首頁規格 J.2） ──

const withTools = previewSite({ toolsIndex: fixtureToolsIndex({ siteHomes: ['en'] }) })
const liveTools = liveSite({ toolsIndex: fixtureToolsIndex() })

test('J17：別支工具的外語版、已上線的外語全站首頁照 tools.json 判斷語系，不再一律當繁中', () => {
  assert.deepEqual(checkInternalLinks(withTools.ctx), [])
  const map = wwwLocaleMap(withTools.ctx)
  assert.equal(map.get(`https://www.casper.tw/${OTHER_TOOL}/en/`), 'en')
  assert.equal(map.get('https://www.casper.tw/en/'), 'en')
  assert.equal(map.get('https://www.casper.tw/privacy/'), 'zh-tw')
  const page = `${SLUG}/ja/index.html`
  // ja 頁連到別支工具的英文版、/en/：要標 en，不是 zh-Hant（修掉 workspace 盤點 4.3 的誤報）
  const en = mutate(withTools, page, (h) => h.replace('</main>', `<a href="https://www.casper.tw/${OTHER_TOOL}/en/" hreflang="en">Lucky Draw</a><a href="https://www.casper.tw/en/#about" hreflang="en">About</a></main>`))
  assert.deepEqual(checkInternalLinks(en), [])
  const noLang = mutate(withTools, page, (h) => h.replace('</main>', '<a href="https://www.casper.tw/en/">About</a></main>'))
  assert.ok(checkInternalLinks(noLang).some((m) => m.includes('hreflang="en"')))
  // 不在表上的還是繁中
  const blog = mutate(withTools, page, (h) => h.replace('</main>', `<a href="https://www.casper.tw/${OTHER_TOOL}/ja/">x</a></main>`))
  assert.ok(checkInternalLinks(blog).some((m) => m.includes('zh-Hant')))
  // 繁中頁連到別支工具的英文版也要標 en；連繁中頁照舊不用標
  const zh = `${SLUG}/index.html`
  assert.ok(checkInternalLinks(mutate(withTools, zh, (h) => h.replace('</main>', `<a href="https://www.casper.tw/${OTHER_TOOL}/en/">x</a></main>`)))
    .some((m) => m.includes('hreflang="en"')))
  assert.deepEqual(checkInternalLinks(mutate(withTools, zh, (h) => h.replace('</main>', `<a href="https://www.casper.tw/${OTHER_TOOL}/">x</a></main>`))), [])
})

test('J36：基準通過（沒有工具時不輸出工具組；有工具的 preview；live 有自己那支）', () => {
  for (const site of [skeletonSite(), previewSite(), liveSite(), withTools, liveTools]) {
    assert.deepEqual(checkSiteTools(site.ctx), [], site.stage)
  }
  assert.equal(skeletonSite().ctx.byRel.get(`${SLUG}/index.html`).doc.querySelector(TOOLS_GROUP_SELECTOR), null)
  // ja 頁：lucky-draw 退到 en，工具名包 lang="en" data-foreign
  const ja = withTools.ctx.byRel.get(`${SLUG}/ja/index.html`).doc.querySelector(`${TOOLS_GROUP_SELECTOR} a`)
  assert.equal(ja.getAttribute('hreflang'), 'en')
  assert.equal(ja.querySelector('[lang]').getAttribute('lang'), 'en')
  // live：自己那支是 aria-current，排在 exact 的最前面
  const zhcn = [...liveTools.ctx.byRel.get(`${SLUG}/zh-cn/index.html`).doc.querySelectorAll(`${TOOLS_GROUP_SELECTOR} a`)]
  assert.deepEqual(zhcn.map((a) => a.getAttribute('aria-current')), ['page', null])
  assert.equal(zhcn[1].getAttribute('hreflang'), 'zh-Hant', 'lucky-draw 沒有簡中，退繁中')
})

test('J36：少一項、順序、hreflang、aria-current、外語標記、連結字不對都失敗', () => {
  const page = `${SLUG}/ja/index.html`
  const has36 = (ctx) => checkSiteTools(ctx).some((m) => m.startsWith('J36：'))
  assert.ok(has36(mutate(withTools, page, (h) => h.replace(/<nav class="cs-ftr__group cs-ftr__group--tools"[\s\S]*?<\/nav>/, ''))))
  assert.ok(has36(mutate(withTools, page, (h) => h.replace(`hreflang="en"><span lang="en"`, `hreflang="zh-Hant"><span lang="en"`))))
  assert.ok(has36(mutate(withTools, page, (h) => h.replace('<span lang="en" data-foreign>Lucky Draw</span>', 'Lucky Draw'))))
  assert.ok(has36(mutate(withTools, page, (h) => h.replace('Lucky Draw</span>', 'Lucky</span>'))))
  assert.ok(has36(mutate(withTools, page, (h) => h.replace(`https://www.casper.tw/${OTHER_TOOL}/en/" hreflang="en"><span`, `https://www.casper.tw/${OTHER_TOOL}/" hreflang="en"><span`))))
  const zhcn = `${SLUG}/zh-cn/index.html`
  assert.ok(has36(mutate(liveTools, zhcn, (h) => h.replace(' aria-current="page">测试工具', '>测试工具'))))
  // 沒有工具卻輸出了工具組
  const sk = skeletonSite()
  assert.ok(has36(mutate(sk, `${SLUG}/index.html`, (h) => h.replace('<footer>', `<footer><nav class="cs-ftr__group cs-ftr__group--tools"><ul><li><a href="https://www.casper.tw/${OTHER_TOOL}/">x</a></li></ul></nav>`))))
})

test('J36：plan 的 entry.siteTools 跟 tools.json 重算的不同（例如 tools.json 在建置後被改）就失敗', () => {
  const ctx = withTools.rebuild({ messages: new Map([...withTools.messages].filter(([rel]) => !rel.endsWith('data/tools.json'))) })
  assert.ok(checkSiteTools(ctx).some((m) => m.includes('entry.siteTools')))
})
