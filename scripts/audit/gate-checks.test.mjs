import { test } from 'node:test'
import assert from 'node:assert/strict'
import { SHELL_STRINGS } from '../../src/shared/shell/i18n/shell-strings.mjs'
import { LEGAL_DECISIONS, LEGAL_PAGES } from '../../src/shared/shell/i18n/legal.mjs'
import { SITE_NAME_FALLBACK } from '../../src/shared/shell/i18n/seo.mjs'
import { stampFile } from '../i18n/stamp.mjs'
import { checkLegal, checkReviewGate, checkReviewedNote, checkSiteName, livePlanOf } from './gate-checks.mjs'
import { SLUG, TODAY, fixtureMessages, liveSite, mutate, previewSite, skeletonSite } from './fixture.mjs'
import { SITE_NAME } from '../../src/shared/shell/site.mjs'

const has = (list, id) => list.some((m) => m.startsWith(`${id}：`))
const live = liveSite()
const HOME_CN = 'src/i18n/messages/home/zh-cn.json'
const HOME_TW = 'src/i18n/messages/home/zh-tw.json'

test('J28：全部審過的 live 通過', () => {
  assert.deepEqual(checkReviewGate(live.ctx), [])
})

test('J28：沒有審稿章的狀態（範本現況）當成 live 要擋下並列出原因', () => {
  const ctx = { ...skeletonSite().ctx, stage: 'live' }
  const errs = checkReviewGate(ctx)
  assert.ok(errs.some((m) => m.includes('外殼字串還沒審過')))
  assert.ok(errs.some((m) => m.includes('en 的首頁要審過')))
  assert.ok(errs.some((m) => m.includes('zh-tw 的首頁要審過')))
  assert.ok(errs.every((m) => m.startsWith('J28：')))
})

test('J28：譯文改過沒重新蓋章、曾經審過現在未審都要失敗', () => {
  const messages = new Map(live.messages)
  const f = messages.get(HOME_CN)
  messages.set(HOME_CN, { ...f, lead: `${f.lead}改过。` })
  const errs = checkReviewGate(live.rebuild({ messages }))
  assert.ok(errs.some((m) => m.includes('曾經審過')))
})

test('J28：factual key 原文改了要失敗，除非有未過期的豁免；豁免超過 30 天或過期也失敗', () => {
  const factual = (m) => {
    const out = new Map(m)
    const src = out.get(HOME_TW)
    out.set(HOME_TW, { ...src, $meta: { ...src.$meta, factualKeys: ['lead'] } })
    return out
  }
  const site = liveSite({ messages: factual })
  assert.deepEqual(checkReviewGate(site.ctx), [])
  // 正本改了 lead、正本審稿人重新蓋章；zh-cn 的 lead 紀錄還綁舊原文，變 outdated
  const messages = new Map(site.messages)
  const src = messages.get(HOME_TW)
  messages.set(HOME_TW, stampFile({ ...src, lead: `${src.lead}再補一句。` }, null, { code: 'zh-tw', config: site.cfg, by: 'casper', at: TODAY }))
  const ctx = site.rebuild({ messages })
  assert.ok(checkReviewGate(ctx).some((m) => m.includes('事實性文字 lead')))
  const waiver = { page: 'home', locale: 'zh-cn', keys: ['lead'], until: '2026-11-20', reason: '測試' }
  assert.deepEqual(checkReviewGate({ ...ctx, cfg: { ...site.cfg, i18nWaivers: [waiver] } }), [])
  assert.ok(checkReviewGate({ ...ctx, cfg: { ...site.cfg, i18nWaivers: [{ ...waiver, until: '2027-01-30' }] } }).some((m) => m.includes('i18nWaivers')))
  assert.ok(checkReviewGate({ ...ctx, cfg: { ...site.cfg, i18nWaivers: [{ ...waiver, until: '2026-11-01' }] } }).some((m) => m.includes('過期')))
})

test('J28：nativeReviewer required 的語系，章要是母語審稿人蓋的', () => {
  const cfg = { ...live.cfg, reviewers: { ...live.cfg.reviewers, 'zh-cn': [{ id: 'reviewer-cn', native: false }] } }
  assert.ok(checkReviewGate({ ...live.ctx, cfg }).some((m) => m.includes('母語審稿人')))
})

test('livePlanOf：不受 CS_STAGE 影響', () => {
  assert.equal(livePlanOf({ ...previewSite().ctx }).stage, 'live')
})

test('J29：基準通過；開放語系缺同語言的隱私權頁要失敗', () => {
  assert.deepEqual(checkLegal(live.ctx), [])
  const ctx = live.rebuild({ legal: { pages: LEGAL_PAGES, decisions: LEGAL_DECISIONS } })
  const errs = checkLegal(ctx)
  assert.ok(errs.some((m) => m.includes('privacy')))
})

test('J29：頁尾缺隱私權連結、繁中退路沒有 hreflang 與 inChinese 都失敗', () => {
  const page = `${SLUG}/zh-cn/index.html`
  const nolink = mutate(live, page, (h) => h.replace(/<li><a href="https:\/\/www\.casper\.tw\/site-policies\/zh-cn\/privacy\/">[^<]*<\/a><\/li>/, ''))
  assert.ok(checkLegal(nolink).some((m) => m.includes('privacy')))
  // 站長寫了 waived：連繁中版，要帶 hreflang 與 inChinese
  const waived = { pages: LEGAL_PAGES, decisions: [{ locale: 'zh-cn', flag: 'privacy', decision: 'waived', decidedBy: 'casper', decidedAt: TODAY, note: '測試' }] }
  const html = live.dist.get(page).replace('https://www.casper.tw/site-policies/zh-cn/privacy/', 'https://www.casper.tw/privacy/')
  const dist = new Map(live.dist)
  dist.set(page, html)
  const errs = checkLegal(live.rebuild({ dist, legal: waived }))
  assert.ok(errs.some((m) => m.includes('hreflang')))
  assert.ok(errs.some((m) => m.includes(SHELL_STRINGS['zh-cn'].inChinese.replace('{label}', SHELL_STRINGS['zh-cn']['footer.privacy']))))
})

test('J30：有英文站名的語系時 SITE_NAME_EN 不能是空的；dist 不能拿網域當站名', () => {
  assert.deepEqual(checkSiteName(live.ctx), [])
  const cfg = { ...live.cfg, locales: ['zh-tw', 'ja'] }
  assert.ok(has(checkSiteName({ ...live.ctx, cfg }), 'J30'))
  assert.deepEqual(checkSiteName({ ...live.ctx, cfg, siteNameEn: "Casper's Sidekick" }), [])
  const og = mutate(live, `${SLUG}/zh-cn/index.html`, (h) => h.replace(`<meta property="og:site_name" content="${SITE_NAME}">`, `<meta property="og:site_name" content="${SITE_NAME_FALLBACK}">`))
  assert.ok(has(checkSiteName(og), 'J30'))
  const brand = mutate(live, `${SLUG}/zh-cn/index.html`, (h) => h.replace(`<span class="cs-hdr__name">${SITE_NAME}</span>`, `<span class="cs-hdr__name">${SITE_NAME_FALLBACK}</span>`))
  assert.ok(has(checkSiteName(brand), 'J30'))
  // 工具品牌頁首的小字 .cs-hdr__hub 連回全站首頁，字是英文站名 Casper's Sidekick（站長 2026-11-15）：通過；還是舊的網域就失敗
  const hub = mutate(live, `${SLUG}/zh-cn/index.html`, (h) => h.replace('</header>', `<a class="cs-hdr__hub" href="https://www.casper.tw/" lang="en">Casper&#39;s Sidekick</a></header>`))
  assert.deepEqual(checkSiteName(hub), [])
  const oldHub = mutate(live, `${SLUG}/zh-cn/index.html`, (h) => h.replace('</header>', `<a class="cs-hdr__hub" href="https://www.casper.tw/">${SITE_NAME_FALLBACK}</a></header>`))
  assert.ok(has(checkSiteName(oldHub), 'J30'))
})

test('J33：審稿聲明剛好出現在母語審稿人審過的非正本頁', () => {
  assert.deepEqual(checkReviewedNote(live.ctx), [])
  assert.deepEqual(checkReviewedNote(skeletonSite().ctx), [])
  assert.deepEqual(checkReviewedNote(previewSite().ctx), [])
  const note = SHELL_STRINGS['zh-cn']['byline.reviewed']
  assert.ok(live.ctx.byRel.get(`${SLUG}/zh-cn/index.html`).html.includes(note))
  const removed = mutate(live, `${SLUG}/zh-cn/index.html`, (h) => h.replace(`<span>${note}</span>`, ''))
  assert.ok(has(checkReviewedNote(removed), 'J33'))
  const zhNote = SHELL_STRINGS['zh-tw']['byline.reviewed']
  const added = mutate(live, `${SLUG}/index.html`, (h) => h.replace('</main>', `<p>${zhNote}</p></main>`))
  assert.ok(has(checkReviewedNote(added), 'J33'))
})

test('J33：審稿人不是母語者時不顯示（從紀錄重算，不信 plan）', () => {
  const cfg = { ...live.cfg, reviewers: { ...live.cfg.reviewers, 'zh-cn': [{ id: 'reviewer-cn', native: false }] } }
  assert.ok(has(checkReviewedNote({ ...live.ctx, cfg }), 'J33'))
})

test('fixtureMessages 的審稿紀錄一律是空的（不代蓋真的章）', () => {
  for (const [, f] of fixtureMessages()) assert.deepEqual(f.review ?? f.$meta?.review ?? {}, {})
})
