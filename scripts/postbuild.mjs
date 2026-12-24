// vite-ssg build 之後、audit 之前（多語版型規格 D、E、B.6）：
//   1. 404：vite-ssg 的 dirStyle 'nested' 把 /404、/ja/404 寫成 404/index.html，搬成 404.html、ja/404.html，刪掉空資料夾
//   2. 404 不 hydrate：拿掉 <script type="module">、modulepreload 與 __INITIAL_STATE__，只留 CSS、深淺色 script 和 GA4
//   3. dist/404.html：跟 dist/<slug>/404.html 逐位元組相同，接住 /<slug>x
//   4. sitemap：只在 live 寫 dist/<slug>/sitemap.xml，只列可收錄頁；skeleton、preview 不寫（D 節）。lastmod 用訊息檔的日期
//      robots 與 sitemap 由同一個 stage 決定（SEO 掃描第 12 條）。不寫空的 urlset：sitemaps.org 0.9 的 XSD 要求至少一個 <url>
//   5. dist/_headers、dist/_redirects（資產根目錄，規則路徑自己帶 /<slug> 前綴）
//   6. 拿掉 dist/<slug>/.vite（vite-ssg 的 SSR manifest，不該上傳）；preview 寫 .cs-preview 標記（J34）
import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync, rmdirSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { buildPlan } from './i18n/plan.mjs'

const ROOT = fileURLToPath(new URL('..', import.meta.url))
export const PREVIEW_MARKER = '.cs-preview'

const MODULE_SCRIPT = /[ \t]*<script\b[^>]*\btype=["']module["'][^>]*>[\s\S]*?<\/script>\s*\n?/gi
const MODULE_PRELOAD = /[ \t]*<link\b[^>]*\brel=["']modulepreload["'][^>]*>\s*\n?/gi
const INITIAL_STATE = /[ \t]*<script>window\.__INITIAL_STATE__=[\s\S]*?<\/script>\s*\n?/g

/** 404 是在任意網址上提供的靜態頁，client router 對不到路由會變空白，所以不載 module script */
export const stripModuleScripts = (html) => html.replace(MODULE_SCRIPT, '').replace(MODULE_PRELOAD, '').replace(INITIAL_STATE, '')

const xml = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&apos;')

/**
 * sitemap：只列 indexable 的 entry（只有 live 有），<loc> 逐字等於 canonical，不寫 xhtml:link；沒有可靠日期就不寫 lastmod。
 * 不是 live、或沒有任何可收錄頁時回 null（不寫檔）
 */
export function sitemapXml(plan) {
  if (plan.stage !== 'live') return null
  const urls = plan.entries.filter((e) => e.indexable).map((e) => {
    const lastmod = e.lastmod ? `<lastmod>${e.lastmod}</lastmod>` : ''
    return `  <url><loc>${xml(e.url)}</loc>${lastmod}</url>`
  })
  if (!urls.length) return null
  const body = urls.map((u) => `${u}\n`).join('')
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${body}</urlset>\n`
}

/**
 * _headers：只有資產根目錄那一份有效，規則路徑一律帶 /<slug>。
 * /assets/* 不給長快取，用 Cloudflare 的預設（max-age=0, must-revalidate，沒變就回 304）：這份規則只看路徑、不看狀態碼，
 * 長快取連 404 也會套到。剛部署完的半分鐘，新網頁到了、程式檔還回 404，瀏覽器會把壞的記一年（2026-12-24 實際發生）。
 * 字型的檔名固定、很少新增，留著一年快取，免得每一頁都先閃一下備用字。
 * 不設 Referrer-Policy 的 no-referrer、same-origin（AdSense 同意訊息要跨來源送 referrer），
 * 不送 X-Robots-Tag（robots 只由 stage 決定、寫在 HTML），不送 Content-Language 與帶 hreflang 的 Link（M.1 第 12 題）。
 */
export function headersFile(slug) {
  return [
    `/${slug}/fonts/*`,
    '  Cache-Control: public, max-age=31536000, immutable',
    `/${slug}/*`,
    '  X-Content-Type-Options: nosniff',
    '',
  ].join('\n')
}

/**
 * _redirects：retired 每筆一條（靜態規則放前面），多語工具再加根語系別名兩條。
 * 單語工具沒有 retired 時回 null（不寫檔）。
 */
export function redirectsFile(plan, cfg) {
  const lines = (cfg.retired ?? []).map((r) => `/${cfg.slug}${r.from} /${cfg.slug}${r.to} 301`)
  if (!plan.single) {
    lines.push(`/${cfg.slug}/${cfg.rootLocale} /${cfg.slug}/ 301`, `/${cfg.slug}/${cfg.rootLocale}/* /${cfg.slug}/:splat 301`)
  }
  return lines.length ? `${lines.join('\n')}\n` : null
}

const removeEmptyDirs = (dir, stopAt) => {
  let d = dir
  while (d.startsWith(stopAt) && d !== stopAt && existsSync(d) && readdirSync(d).length === 0) {
    rmdirSync(d)
    d = dirname(d)
  }
}

/** 整個 postbuild；回寫出的檔案清單（相對於 dist） */
export function postbuild({ root = ROOT, cfg, plan = buildPlan(cfg) }) {
  if (plan.errors.length) throw new Error(`plan 有錯：\n- ${plan.errors.join('\n- ')}`)
  const dist = join(root, 'dist')
  const slugDir = join(dist, cfg.slug)
  const written = []
  for (const nf of plan.notFound) {
    const from = join(dist, nf.renderedFile)
    const to = join(dist, nf.file)
    if (!existsSync(from)) throw new Error(`找不到 vite-ssg 產生的 ${nf.renderedFile}`)
    writeFileSync(to, stripModuleScripts(readFileSync(from, 'utf8')))
    rmSync(from)
    removeEmptyDirs(dirname(from), slugDir)
    written.push(nf.file)
  }
  copyFileSync(join(slugDir, '404.html'), join(dist, '404.html'))
  written.push('404.html')
  // robots 與 sitemap 由同一個 stage 決定：只有 live 寫 sitemap，entry.indexable 也只在 live 為 true
  const sitemap = sitemapXml(plan)
  if (sitemap) {
    writeFileSync(join(slugDir, 'sitemap.xml'), sitemap)
    written.push(`${cfg.slug}/sitemap.xml`)
  }
  writeFileSync(join(dist, '_headers'), headersFile(cfg.slug))
  written.push('_headers')
  const redirects = redirectsFile(plan, cfg)
  if (redirects) {
    writeFileSync(join(dist, '_redirects'), redirects)
    written.push('_redirects')
  }
  rmSync(join(slugDir, '.vite'), { recursive: true, force: true })
  if (plan.stage === 'preview') {
    mkdirSync(slugDir, { recursive: true })
    writeFileSync(join(slugDir, PREVIEW_MARKER), 'CS_STAGE=preview 的產物：含未審語系，不能部署\n')
    written.push(`${cfg.slug}/${PREVIEW_MARKER}`)
  }
  return written
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { default: cfg } = await import('../src/tool.config.mjs')
  const written = postbuild({ cfg })
  console.log(`[postbuild] 寫入 ${written.length} 個檔：${written.join('、')}`)
}
