// 上線閘門類的檢查：J28 審稿、J29 法務、J30 站名（live 才跑），J33 審稿聲明（每個 stage 都跑）。
// 審稿狀態一律從訊息檔與 shell-review.json 重算（ctx.readJson），不信任建置時的 plan。
import { BLOG_LOCALES, LOCALE, getLocale } from '../../src/shared/shell/i18n/locales.mjs'
import { SHELL_STRINGS, formatShell } from '../../src/shared/shell/i18n/shell-strings.mjs'
import { legalLink } from '../../src/shared/shell/i18n/legal.mjs'
import { SITE_NAME_FALLBACK } from '../../src/shared/shell/i18n/seo.mjs'
import {
  buildPlan, factualGate, lapsedRows, legalGate, reviewGate, showReviewedNote, siteNameGate, waiverGate,
} from '../i18n/plan.mjs'
import { jsonLdOf, metaProp, textWithout } from './context.mjs'

/** 用磁碟上的訊息檔重算一份 live 的 plan（env 給空的，不受 CS_STAGE 影響） */
export const livePlanOf = (ctx) => buildPlan(ctx.cfg, {
  stage: 'live', env: {}, readJson: ctx.readJson, today: ctx.today, legal: ctx.legal, siteNameEn: ctx.siteNameEn,
})

/**
 * J28（live）：每個 entry ok 或 outdated；outdated 的 factual key 有 rebase 或未過期的豁免；
 * 開放語系都有審稿人、首頁審過；正本頁面審過；外殼字串審過（單語工具也要）；i18nWaivers 沒有過期或超過 30 天；
 * 曾經審過的頁現在不能有未審字串
 */
export function checkReviewGate(ctx) {
  const { cfg, today } = ctx
  const live = livePlanOf(ctx)
  if (!live.states.length) return live.errors.map((m) => `J28：${m}`) // 設定本身就錯了
  const out = [
    ...lapsedRows(live.states).map((r) => `${r.page} × ${r.locale} 曾經審過（firstReviewedAt ${r.firstReviewedAt}），現在是 ${r.state}`),
    ...reviewGate({ config: cfg, single: live.single, entries: live.entries, states: live.states, shellStates: live.shellStates, files: ctx.message }),
    ...factualGate({ config: cfg, entries: live.entries, states: live.states, sourceOf: (id) => ctx.message(id, cfg.sourceLocale), today }),
    ...waiverGate(cfg, today),
  ]
  return [...new Set(out)].map((m) => `J28：${m}`)
}

const footerLinks = (doc) => [...doc.querySelectorAll('footer a[href]')]

/**
 * J29（live）：每個開放語系 legalGaps() 為空；每頁頁尾都有隱私權連結（BLOG_LOCALES 以外連同語言版本，
 * 有 waived 紀錄的連繁中版、帶 hreflang="zh-Hant" 與 inChinese 標示）；該語系有網址的其他法務頁（Impressum、外部送信）也要有連結
 */
export function checkLegal(ctx) {
  const { cfg, pages, legal } = ctx
  const out = legalGate(cfg, legal).map((m) => `J29：${m}`)
  for (const p of pages) {
    const code = p.info.locale
    const where = `J29：${p.rel}`
    if (!p.doc.querySelector('footer')) { out.push(`${where} 缺頁尾`); continue }
    const links = footerLinks(p.doc)
    const kinds = ['privacy', ...Object.keys(getLocale(code).legal).filter((f) => f !== 'privacy' && f in legal.pages && legal.pages[f][code])]
    for (const kind of kinds) {
      const want = legalLink(kind, code, { pages: legal.pages })
      if (!want) continue
      const a = links.find((x) => x.getAttribute('href') === want.href)
      if (!a) { out.push(`${where} 的頁尾缺 ${kind} 連結（${want.href}）`); continue }
      if (want.exact || BLOG_LOCALES.includes(code)) continue
      const label = formatShell(SHELL_STRINGS[code].inChinese, code, { label: formatShell(SHELL_STRINGS[code]['footer.privacy'], code) })
      if (a.getAttribute('hreflang') !== LOCALE['zh-tw'].hreflang) out.push(`${where} 的 ${kind} 連到繁中版，要加 hreflang="${LOCALE['zh-tw'].hreflang}"`)
      if (kind === 'privacy' && !(a.textContent ?? '').includes(label)) out.push(`${where} 的隱私權連結連到繁中版，連結字要是「${label}」`)
    }
  }
  return out
}

/** J30（live）：有 brand 'en' 的語系時 SITE_NAME_EN 不能是空字串；dist 裡不能拿網域退回值當站名（og:site_name、title 尾巴、字標、JSON-LD） */
export function checkSiteName(ctx) {
  const { cfg, pages } = ctx
  const out = siteNameGate(cfg, ctx.siteNameEn).map((m) => `J30：${m}`)
  for (const p of pages) {
    const where = `J30：${p.rel}`
    const title = p.doc.head.querySelector('title')?.textContent ?? ''
    const sep = LOCALE[p.info.locale].titleSeparator
    if (metaProp(p.doc, 'og:site_name') === SITE_NAME_FALLBACK) out.push(`${where} 的 og:site_name 是網域退回值 ${SITE_NAME_FALLBACK}`)
    if (title.endsWith(`${sep}${SITE_NAME_FALLBACK}`)) out.push(`${where} 的 title 尾巴是網域退回值 ${SITE_NAME_FALLBACK}`)
    // 工具品牌頁首站名下面的小字 .cs-hdr__hub 是英文站名、不再是網域（站長 2026-11-15），所以不豁免：還寫網域就是 src/shared 沒同步
    const leaf = [...p.doc.querySelectorAll('header *, footer *')].find((el) => !el.children.length && (el.textContent ?? '').trim() === SITE_NAME_FALLBACK)
    if (leaf) out.push(`${where} 的頁首或頁尾用網域退回值 ${SITE_NAME_FALLBACK} 當站名`)
    if (jsonLdOf(p.doc).items.some((x) => x?.name === SITE_NAME_FALLBACK || x?.publisher?.name === SITE_NAME_FALLBACK)) out.push(`${where} 的 JSON-LD 用網域退回值當名稱`)
  }
  return out
}

/** J33：有 byline.reviewed 文字的頁，剛好是「不是正本，而且所有審稿紀錄都是母語審稿人蓋的」頁（從訊息檔重算 C.12，也跟 plan 對帳） */
export function checkReviewedNote(ctx) {
  const { cfg, pages } = ctx
  const out = []
  for (const p of pages.filter((x) => x.info.kind === 'page' && x.info.page)) {
    const code = p.info.locale
    const note = SHELL_STRINGS[code]['byline.reviewed']
    const shown = textWithout(p.doc.body, 'script, style, template, noscript').includes(note)
    const want = showReviewedNote(cfg, code, [ctx.message(p.info.page.id, code), ctx.toolMessage(code)])
    if (shown !== want) out.push(`J33：${p.rel} ${want ? '要' : '不能'}顯示「${note}」`)
    if (p.entry && p.entry.showReviewedNote !== want) out.push(`J33：${p.rel} 的 plan 算出 showReviewedNote ${p.entry.showReviewedNote}，審稿紀錄重算是 ${want}`)
  }
  return out
}
