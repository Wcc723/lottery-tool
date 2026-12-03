// Vite plugin（多語版型規格 B.5）：依 plan 提供虛擬模組，dev server 用同一個 injectHead 寫 head。
//   virtual:cs-routes                 只含這次建置有產生的頁與 404，加上 dev 用的萬用 404 路由
//   virtual:cs-page/<page>/<code>     一個「頁 × 語系」一個 chunk：{ messages, tool, shell, entry }，訊息檔的 $meta 已拿掉
// 不用 import.meta.glob：它會替每一個訊息檔產生 chunk，連沒發布的語系與草稿都打包上線（J3 會擋）。
// client build 結束時把「每個 virtual:cs-page 是哪個 chunk」寫到 .cache/cs-page-chunks.json（不進 dist），
// onPageRendered 讀它，在每頁加上自己那份資料的 modulepreload：vite-ssg 只認得 SSR manifest 裡的元件。
import { mkdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs'
import { dirname, join, relative, resolve, sep } from 'node:path'
import { MESSAGES_DIR, REVIEWERS_FILE, SHELL_REVIEW_FILE, TOOLS_INDEX_FILE, pagePayload } from '../i18n/plan.mjs'
import { injectHead } from '../head/inject.mjs'

export const ROUTES_ID = 'virtual:cs-routes'
export const PAGE_PREFIX = 'virtual:cs-page/'
export const NOT_FOUND_COMPONENT = './pages/NotFoundPage.vue' // 相對於 src/
export const PAGE_CHUNKS_FILE = '.cache/cs-page-chunks.json'
const RESOLVED = '\0'

const J = JSON.stringify
const posix = (p) => p.split(sep).join('/')
export const pageModuleId = (e) => `${PAGE_PREFIX}${e.page}/${e.locale}`
// dev 時這些檔改了就重算 plan：訊息檔、外殼字串的審稿紀錄與審稿人登記表、全站工具清單（shell-sync 寫進來的 tools.json）
export const WATCHED_FILES = [SHELL_REVIEW_FILE, REVIEWERS_FILE, TOOLS_INDEX_FILE]

/** dev 監看：這個專案相對路徑的檔改了要不要重算 plan */
export const affectsPlan = (rel) => rel.startsWith(`${MESSAGES_DIR}/`) || WATCHED_FILES.includes(rel)

/** virtual:cs-routes 的原始碼；root 是專案根目錄（元件用絕對路徑 import，dev 與兩次 build 都解析得到） */
export function routesModule(plan, { root }) {
  const comps = new Map()
  const comp = (rel) => {
    const abs = posix(resolve(root, 'src', rel))
    if (!comps.has(abs)) comps.set(abs, `C${comps.size}`)
    return comps.get(abs)
  }
  const line = (path, component, e) => `  { path: ${J(path)}, component: ${comp(component)}, meta: { page: ${J(e.page)}, locale: ${J(e.locale)}, load: () => import(${J(pageModuleId(e))}) } },`
  const rows = []
  for (const e of plan.entries) rows.push(line(e.routePath, e.component, e))
  for (const e of plan.notFound) rows.push(line(e.routePath, NOT_FOUND_COMPONENT, e))
  // dev server 用：打錯網址時顯示正確語系的 404。產物裡的 404 是靜態頁、不 hydrate（postbuild 拿掉 module script）
  const root404 = plan.notFound.find((e) => e.locale === plan.rootLocale)
  for (const e of plan.notFound) if (e !== root404) rows.push(line(`/${e.locale}/:pathMatch(.*)*`, NOT_FOUND_COMPONENT, e))
  if (root404) rows.push(line('/:pathMatch(.*)*', NOT_FOUND_COMPONENT, root404))
  const imports = [...comps].map(([abs, name]) => `const ${name} = () => import(${J(abs)})`)
  return `${imports.join('\n')}\nexport const routes = [\n${rows.join('\n')}\n]\n`
}

const rootNotFound = (plan) => plan.notFound.find((e) => e.locale === plan.rootLocale)

/** dev server：網址（含 base）對到哪一筆 entry；找不到就給該語系（或根語系）的 404。百分比編碼壞掉的網址當成根語系 404，不丟錯 */
export function entryForUrl(plan, url, base) {
  let path
  try {
    path = decodeURIComponent(String(url).split(/[?#]/)[0])
  } catch {
    return rootNotFound(plan)
  }
  const rest = path.startsWith(base) ? `/${path.slice(base.length)}` : path
  const route = rest.length > 1 ? rest.replace(/\/+$/, '') : '/'
  if (plan.byRoute[route]) return plan.byRoute[route]
  const first = route.split('/')[1]
  return plan.notFound.find((e) => e.locale === first && e.locale !== plan.rootLocale) ?? rootNotFound(plan)
}

/**
 * dev server 模擬正式環境 _redirects 的根語系別名（B.6）：/<slug>/<rootLocale> 與 /<slug>/<rootLocale>/* 301 到不帶前綴的網址。
 * 單語工具沒有別名，回 null；其他網址也回 null
 */
export function rootAliasRedirect(plan, url, base) {
  if (plan.single) return null
  const [path, ...query] = String(url).split('?')
  const alias = `${base}${plan.rootLocale}`
  if (path !== alias && !path.startsWith(`${alias}/`)) return null
  const tail = path.slice(alias.length).replace(/^\//, '')
  return `${base}${tail}${query.length ? `?${query.join('?')}` : ''}`
}

/** 從 client bundle 找出每個 virtual:cs-page 的 chunk：{ 'about/ja': 'assets/ja-xxxx.js' } */
export function pageChunks(bundle) {
  const out = {}
  const prefix = RESOLVED + PAGE_PREFIX
  for (const item of Object.values(bundle)) {
    if (item.type === 'chunk' && item.facadeModuleId?.startsWith(prefix)) out[item.facadeModuleId.slice(prefix.length)] = item.fileName
  }
  return out
}

/** onPageRendered 用：這一頁要 modulepreload 的網址（相對於站台根目錄） */
export function pageChunkHref(root, base, entry) {
  const file = join(root, PAGE_CHUNKS_FILE)
  if (!entry || !existsSync(file)) return []
  const map = JSON.parse(readFileSync(file, 'utf8'))
  const chunk = map[`${entry.page}/${entry.locale}`]
  return chunk ? [`${base}${chunk}`] : []
}

/**
 * @param {ReturnType<import('../i18n/plan.mjs').buildPlan>} initialPlan
 * @param {object} config tool.config.mjs
 * @param {{ rebuild?: () => ReturnType<import('../i18n/plan.mjs').buildPlan> }} [opts] dev 時訊息檔改了用它重算 plan
 * @returns {import('vite').Plugin}
 */
export function csI18nPlugin(initialPlan, config, { rebuild } = {}) {
  let plan = initialPlan
  let root = process.cwd()
  let base = `/${config.slug}/`
  let ssr = false
  const find = (id) => [...plan.entries, ...plan.notFound].find((e) => pageModuleId(e) === id)

  return {
    name: 'cs-i18n',
    enforce: 'pre',
    configResolved(resolved) {
      root = resolved.root
      base = resolved.base
      ssr = !!resolved.build.ssr
    },
    resolveId(id) {
      if (id === ROUTES_ID || id.startsWith(PAGE_PREFIX)) return RESOLVED + id
      return null
    },
    load(id) {
      if (!id.startsWith(RESOLVED)) return null
      const name = id.slice(RESOLVED.length)
      if (name === ROUTES_ID) return routesModule(plan, { root })
      if (name.startsWith(PAGE_PREFIX)) {
        const e = find(name)
        if (!e) throw new Error(`${name} 不在這次建置的 plan 裡（沒發布的「頁 × 語系」不能被 import）`)
        return `export default ${J(pagePayload(e))}\n`
      }
      return null
    },
    // dev：每次請求都用同一個 injectHead 寫 head（build 時由 onPageRendered 處理，這裡不動）
    transformIndexHtml: {
      order: 'pre',
      handler(html, ctx) {
        if (!ctx.server) return html
        const entry = entryForUrl(plan, ctx.originalUrl ?? ctx.path, base)
        return injectHead(html, entry)
      },
    },
    configureServer(server) {
      // 根語系別名：正式環境由 _redirects 301，dev 也一樣，不讓 /<slug>/zh-tw/about/ 在 dev 變成 404
      server.middlewares.use((req, res, next) => {
        const to = rootAliasRedirect(plan, req.originalUrl ?? req.url ?? '', base)
        if (!to) return next()
        res.statusCode = 301
        res.setHeader('Location', to)
        res.end()
      })
      if (!rebuild) return
      const watched = [join(root, MESSAGES_DIR), ...WATCHED_FILES.map((f) => join(root, f))]
      server.watcher.add(watched)
      const onChange = (file) => {
        const rel = posix(relative(root, file))
        if (!affectsPlan(rel)) return
        const next = rebuild()
        for (const w of next.warnings) server.config.logger.warn(`[cs-i18n] ${w}`)
        if (next.errors.length) {
          for (const e of next.errors) server.config.logger.error(`[cs-i18n] ${e}`)
          return
        }
        plan = next
        for (const env of Object.values(server.environments ?? {})) {
          for (const mod of env.moduleGraph.idToModuleMap.values()) {
            if (mod.id?.startsWith(RESOLVED + PAGE_PREFIX) || mod.id === RESOLVED + ROUTES_ID) env.moduleGraph.invalidateModule(mod)
          }
        }
        server.ws.send({ type: 'full-reload' })
      }
      for (const ev of ['change', 'add', 'unlink']) server.watcher.on(ev, onChange)
    },
    generateBundle(_options, bundle) {
      if (ssr) return
      const file = join(root, PAGE_CHUNKS_FILE)
      mkdirSync(dirname(file), { recursive: true })
      writeFileSync(file, `${J(pageChunks(bundle), null, 1)}\n`)
    },
  }
}

