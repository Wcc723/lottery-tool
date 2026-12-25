// 檔案類的檢查：J2 機器檔、J3 產物對 plan 與未發布的不留痕跡、J27 路徑格式、J37 舊 iPhone 讀不進去的寫法。
import { LOCALES } from '../../src/shared/shell/i18n/locales.mjs'
import { isLocaleLikeSegment } from '../../src/shared/shell/i18n/urls.mjs'
import { MESSAGES_DIR } from '../i18n/plan.mjs'
import { SITE_HOST, TEXT_EXT } from './context.mjs'

/** J2：dist 任何位置都沒有 robots.txt、ads.txt（全站只有根目錄一份，由部落格提供） */
export const checkMachineFiles = ({ files }) => files.filter((f) => /(^|\/)(robots|ads)\.txt$/.test(f)).map((f) => `J2：dist 不能有 ${f}`)

/**
 * J3：dist/<slug>/**\/*.html 剛好等於 plan 的頁加 404；沒有 404/index.html 殘留；沒發布的語系沒有資料夾、也沒有連結；
 * 任何文字檔都沒有 $meta，也沒有未發布訊息檔的 meta.title
 */
export function checkArtifacts(ctx) {
  const { cfg, plan, files, pages, dist } = ctx
  const out = []
  const want = new Set([...plan.entries.map((e) => e.file), ...plan.notFound.map((e) => e.file), '404.html'])
  const got = new Set(files.filter((f) => f.endsWith('.html')))
  for (const f of want) if (!got.has(f)) out.push(`J3：plan 有 ${f}，dist 沒有`)
  for (const f of got) if (!want.has(f)) out.push(`J3：dist 多了 plan 沒有的 ${f}`)
  for (const f of files) if (/(^|\/)404\/index\.html$/.test(f)) out.push(`J3：${f} 是沒搬走的 404`)
  const published = new Set([cfg.rootLocale, ...plan.prefixedLocales])
  const banned = LOCALES.map((l) => l.code).filter((c) => !published.has(c) || c === cfg.rootLocale)
  for (const code of banned) {
    const dir = `${cfg.slug}/${code}/`
    if (files.some((f) => f.startsWith(dir))) out.push(`J3：沒發布的語系（或根語系別名）有資料夾 ${dir}`)
  }
  for (const p of pages) {
    for (const el of p.doc.querySelectorAll('[href]')) {
      let u
      try { u = new URL(el.getAttribute('href'), `https://${SITE_HOST}/${p.rel}`) } catch { continue }
      if (u.host !== SITE_HOST) continue
      for (const code of banned) {
        if (u.pathname === `/${cfg.slug}/${code}` || u.pathname.startsWith(`/${cfg.slug}/${code}/`)) out.push(`J3：${p.rel} 連到沒發布的語系或根語系別名 ${u.pathname}`)
      }
    }
  }
  const publishedFiles = new Set([...plan.entries.map((e) => `${e.page}/${e.locale}`)])
  const hidden = []
  for (const [rel, data] of ctx.messageFiles ?? []) {
    const m = rel.match(new RegExp(`^${MESSAGES_DIR}/([^/]+)/([^/]+)\\.json$`))
    if (!m || m[1] === 'tool' || publishedFiles.has(`${m[1]}/${m[2]}`)) continue
    const title = data?.meta?.title
    if (typeof title === 'string' && [...title].length >= 4) hidden.push({ rel, title })
  }
  for (const [rel, text] of dist) {
    if (text === null || !TEXT_EXT.test(rel)) continue
    if (text.includes('$meta')) out.push(`J3：${rel} 含 $meta（訊息檔的審稿紀錄不能打包上線）`)
    for (const h of hidden) if (text.includes(h.title)) out.push(`J3：${rel} 含沒發布的 ${h.rel} 的 meta.title「${h.title}」`)
  }
  return out
}

/**
 * J37（抽獎大師加的，範本沒有）：送出去的檔不能有 iOS 16.3 以前的 Safari 不認得的兩種寫法。看的是 dist，套件帶進來的、打包時改寫的都擋得到
 *   - 往回看的正規式 (?<=、(?<!：整個檔讀不進去，寫在沒執行到的函式裡也一樣，看得到字、按什麼都沒反應（2026-12-25 全站 11 頁）
 *   - @media 用 < > = 寫範圍，例如 (width<=639px)：整段不成立，手機看到電腦版。原始碼寫的是 max-width，是 Vite 縮寫的，由 vite.config.ts 的 cssTarget 管
 */
export const checkOldSafari = ({ dist }) => [...dist].flatMap(([rel, text]) => {
  if (text === null) return []
  const out = [], at = /\.(m?js|html)$/.test(rel) ? text.search(/\(\?<[=!]/) : -1
  if (at >= 0) out.push(`J37：${rel} 有往回看的正規式（${text.slice(Math.max(0, at - 20)).slice(0, 60)}）：iOS 16.3 以前整站沒反應，改用 (?:^|[^…]) 或自己看前一個字`)
  const html = /\.html$/.test(rel), css = /\.css$/.test(rel) ? text : html ? [...text.matchAll(/<style\b[^>]*>([\s\S]*?)<\/style\s*>/gi)].map((m) => m[1]).join('\n') : ''
  // <style media>、<link media> 也是同一種條件；註解裡的符號不算
  const attrs = html ? [...text.matchAll(/<(?:style|link)\b(?:"[^"]*"|'[^']*'|[^>"'])*?\smedia\s*=\s*(?:"([^"]*)"|'([^']*)')/gi)].map((m) => (m[1] ?? m[2]).replace(/&lt;/g, '<').replace(/&gt;/g, '>')) : []
  const media = [...[...css.replace(/\/\*[\s\S]*?\*\//g, ' ').matchAll(/@media\b([^{};]*)\{/gi)].map((m) => m[1].trim()), ...attrs].filter((q) => /[<>=]/.test(q))
  if (media.length) out.push(`J37：${rel} 有 ${media.length} 條 @media 用 < > = 寫範圍（${media[0].slice(0, 60)}）：iOS 16.3 以前整段不成立，手機看到電腦版，查 vite.config.ts 的 cssTarget`)
  return out
})

/** J27：頁面所在目錄每一段都是小寫英數與單一連字號；子頁第一段不像語系代碼；所有路徑都沒有非 ASCII 字元 */
export function checkPaths({ files, pages }) {
  const out = []
  for (const f of files) if (/[^\x20-\x7e]/.test(f)) out.push(`J27：路徑有非 ASCII 字元：${f}`)
  for (const p of pages) {
    if (p.info.rootAsset) continue
    const dirs = p.rel.split('/').slice(0, -1)
    for (const seg of dirs) if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(seg)) out.push(`J27：${p.rel} 的路徑段 ${seg} 不合格式`)
    if (p.info.kind === 'page' && p.info.pagePath) {
      const first = p.info.pagePath.split('/')[0]
      if (isLocaleLikeSegment(first)) out.push(`J27：${p.rel} 的子頁第一段 ${first} 長得像語系代碼`)
    }
  }
  return out
}
