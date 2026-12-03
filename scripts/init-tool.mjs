// 把複製出來的範本初始化成一支新工具（多語版型規格 A.8）。只在新專案跑一次，不要在 workspace 的 templates/tool/ 本身跑。
//
//   node scripts/init-tool.mjs <slug> [--name casper-<slug>] [--locales zh-tw,en] [--root zh-tw] [--x-default en] [--source zh-tw]
//                                     [--workspace ../..] [--keep-demo] [--no-install]
//
// 1. 檢查 slug：小寫 a-z、0-9、單一連字號，不用短的泛用字。scan-paths 照 add-a-tool 第 2 步另外跑，這裡不代跑
// 2. 寫 wrangler.jsonc（name、compatibility_date：UTC 的當天，但不晚於鎖定的 workerd）、package.json 的 name、tool.config.mjs 的 slug 與語系
// 3. 第一次把 workspace 的 shared/ 帶進 src/shared/：只呼叫 workspace scripts/shell-sync.mjs 匯出的 sharedFiles(workspace, 'tool')，
//    照它列的檔案複製（角色過濾跟 shell-sync 一致：部落格專用的檔不進工具）。之後的更新一律用 shell-sync 的寫入模式，不再用這支
// 4. 沒有 --keep-demo 時刪掉 demo-files.json 列的示範檔，留一個只有根語系、內容待寫的首頁
// 5. 寫 tool-card.json（npm run i18n:card 的同一支，全站工具清單的卡片；i18n:check 會比對它）
// 6. 最後 npm i && npm run build（--no-install 跳過，給範本自己的驗證用）
import { execSync } from 'node:child_process'
import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const ROOT = fileURLToPath(new URL('..', import.meta.url))
const TEMPLATE_SLUG = 'template-demo'
// 登錄表的代碼與順序不寫在這裡：init 跑的時候 src/shared/ 還不存在，從 --workspace 的 shared/shell/i18n/locales.mjs 讀。
// 這支只在新專案跑一次，之後留在工具 repo 裡、它的測試也跟著 prebuild 跑，所以不能寫死語系清單：
// workspace 加第八個語系、shell-sync 同步之後，每支工具的建置都不該因為這支一次性腳本而失敗
export const LOCALES_FILE = 'shared/shell/i18n/locales.mjs'

/** workspace 登錄表的語系代碼，照 LOCALES 的順序 */
export async function workspaceLocaleCodes(workspace) {
  const file = join(workspace, LOCALES_FILE)
  if (!existsSync(file)) throw new Error(`找不到 ${file}：--workspace 要指到 Casper Workspace 的根目錄`)
  const { LOCALES } = await import(pathToFileURL(file).href)
  return LOCALES.map((l) => l.code)
}
// add-a-tool 第 2 步：避開短的泛用字，之後新開的課程 repo 很容易以它開頭
export const GENERIC_SLUGS = ['app', 'apps', 'demo', 'draw', 'kit', 'legal', 'qr', 'test', 'tool', 'tools', 'util', 'utils']
export const MIN_SLUG_LENGTH = 5

/** slug 的格式檢查，回錯誤訊息陣列；reserved 是 workspace config/reserved-paths.json 的名稱（只比對完全相同，前綴衝突交給 scan-paths） */
export function slugProblems(slug, reserved = []) {
  const out = []
  if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(slug ?? '')) out.push('slug 只能用小寫 a-z、0-9 和單一連字號')
  if ((slug ?? '').length < MIN_SLUG_LENGTH) out.push(`slug 至少 ${MIN_SLUG_LENGTH} 個字元，挑描述性的長 slug`)
  if (GENERIC_SLUGS.includes(slug)) out.push(`${slug} 是短的泛用字`)
  if (/^[a-z]{2}$|^[a-z]{2}-[a-z]{2,4}$/.test(slug ?? '')) out.push('slug 不能長得像語系代碼')
  if (reserved.includes(slug)) out.push(`${slug} 在 config/reserved-paths.json 裡`)
  if (slug === TEMPLATE_SLUG) out.push(`${TEMPLATE_SLUG} 是範本的名字`)
  return out
}

/** 參數解析；回 { slug, name, locales, root, xDefault, source, workspace, keepDemo, install }（語系代碼另外由 localeProblems 對登錄表） */
export function parseArgs(argv) {
  const out = { slug: null, name: null, locales: ['zh-tw', 'en'], root: 'zh-tw', xDefault: null, source: 'zh-tw', workspace: '../..', keepDemo: false, install: true }
  const rest = [...argv]
  while (rest.length) {
    const a = rest.shift()
    const val = () => {
      const v = rest.shift()
      if (v === undefined || v.startsWith('--')) throw new Error(`${a} 要接一個值`)
      return v
    }
    if (a === '--name') out.name = val()
    else if (a === '--locales') out.locales = val().split(',').map((s) => s.trim()).filter(Boolean)
    else if (a === '--root') out.root = val()
    else if (a === '--x-default') out.xDefault = val()
    else if (a === '--source') out.source = val()
    else if (a === '--workspace') out.workspace = val()
    else if (a === '--keep-demo') out.keepDemo = true
    else if (a === '--no-install') out.install = false
    else if (a.startsWith('--')) throw new Error(`不認得的參數：${a}`)
    else if (!out.slug) out.slug = a
    else throw new Error(`多了一個參數：${a}`)
  }
  if (!out.slug) throw new Error('要給 slug：node scripts/init-tool.mjs <slug>')
  out.name ??= defaultName(out.slug)
  if (out.name !== out.slug && out.name !== defaultName(out.slug)) throw new Error(`--name 只能是 ${defaultName(out.slug)} 或 ${out.slug}`)
  out.xDefault ??= out.locales.includes('en') ? 'en' : out.root
  return out
}

// 根語系與 x-default 能用的語系（validateConfig 也擋）：從 --workspace 的 shared/shell/i18n/urls.mjs 讀 LOCALE_MARK_KEYS，不寫死
export const URLS_FILE = 'shared/shell/i18n/urls.mjs'

/** workspace 允許當根語系與 x-default 的語系代碼（有語言標示字串的語系）；舊的 workspace 沒有這份對照時回 null（不檢查） */
export async function workspaceAnchorLocales(workspace) {
  const file = join(workspace, URLS_FILE)
  if (!existsSync(file)) return null
  const { LOCALE_MARK_KEYS } = await import(pathToFileURL(file).href)
  return LOCALE_MARK_KEYS ? Object.keys(LOCALE_MARK_KEYS) : null
}

/** 語系參數的檢查；known 是登錄表的代碼（workspaceLocaleCodes），anchors 是根語系與 x-default 能用的語系（workspaceAnchorLocales，null 不檢查） */
export function localeProblems({ locales, root, xDefault, source }, known, anchors = null) {
  const out = []
  if (!locales.length) out.push('--locales 至少一個語系')
  for (const c of locales) if (!known.includes(c)) out.push(`登錄表沒有這個語系：${c}`)
  if (new Set(locales).size !== locales.length) out.push('--locales 有重複')
  for (const [k, v] of [['--root', root], ['--x-default', xDefault], ['--source', source]]) {
    if (!locales.includes(v)) out.push(`${k} ${v} 要在 --locales 裡`)
  }
  if (anchors) {
    for (const [k, v] of [['--root', root], ['--x-default', xDefault]]) {
      if (!anchors.includes(v)) out.push(`${k} 只能是 ${anchors.join(' 或 ')}（${v}）：別的工具與全站首頁退到這個語系時才標得出語言`)
    }
  }
  return out
}

const q = (s) => `'${s}'`
const list = (codes) => `[${codes.map(q).join(', ')}]`
const sortLocales = (codes, known) => [...codes].sort((a, b) => known.indexOf(a) - known.indexOf(b))

/** 審稿人預設值：站長審 zh-tw（母語）與 en（非母語）；其他語系等站長指定母語審稿人 */
export function reviewersBlock(locales) {
  const lines = []
  if (locales.includes('zh-tw')) lines.push("    'zh-tw': [{ id: 'casper', native: true }],")
  if (locales.includes('en')) lines.push("    en: [{ id: 'casper', native: false }],")
  for (const c of locales.filter((x) => x !== 'zh-tw' && x !== 'en')) lines.push(`    // ${q(c)}: [{ id: '<母語審稿人 id>', native: true }],`)
  return `  reviewers: {\n${lines.join('\n')}\n  },`
}

/** 保留示範內容時改寫範本的 tool.config.mjs；根語系不在某個示範頁的語系裡就拿掉那頁。known 是登錄表的代碼 */
export function rewriteDemoConfig(src, opts, known) {
  const preview = known.filter((c) => !opts.locales.includes(c))
  let out = src
    .replace(/slug: '[^']*'/, `slug: ${q(opts.slug)}`)
    .replace(/sourceLocale: '[^']*'/, `sourceLocale: ${q(opts.source)}`)
    .replace(/rootLocale: '[^']*'/, `rootLocale: ${q(opts.root)}`)
    .replace(/xDefaultLocale: '[^']*'/, `xDefaultLocale: ${q(opts.xDefault)}`)
    .replace(/\n  locales: \[[^\]]*\]/, `\n  locales: ${list(sortLocales(opts.locales, known))}`)
    .replace(/previewLocales: \[[^\]]*\]/, `previewLocales: ${list(preview)}`)
    .replace(/ {2}reviewers: \{[\s\S]*?\n {2}\},/, reviewersBlock(opts.locales))
  const dropped = []
  out = out.replace(/\n {4}\{ id: '([^']+)'[^\n]*\n[^\n]*locales: \[([^\]]*)\][^\n]*\},/g, (m, id, codes) => {
    if (codes.includes(q(opts.root))) return m
    dropped.push(id)
    return ''
  })
  return { config: out, dropped }
}

/** 不保留示範內容時的 tool.config.mjs：只有一個根語系、內容待寫的首頁。known 是登錄表的代碼 */
export function blankConfig(opts, known) {
  return `// 這支工具的設定（多語版型規格 B.1）。路由、head、sitemap、語言選單、audit 都從這份算出同一份 plan（scripts/i18n/plan.mjs）。
// 由 scripts/init-tool.mjs 產生；欄位說明見 workspace 的 templates/tool/src/tool.config.mjs。
export default {
  slug: ${q(opts.slug)},
  // 'skeleton'：全部 noindex、不寫 sitemap；'live'：正式。唯一的上線開關；本機看未審語系用 CS_STAGE=preview
  stage: 'skeleton',
  sourceLocale: ${q(opts.source)},
  rootLocale: ${q(opts.root)},
  xDefaultLocale: ${q(opts.xDefault)},
  locales: ${list(sortLocales(opts.locales, known))},
  previewLocales: [],
${reviewersBlock(opts.locales)}
  i18nWaivers: [],
  retired: [],
  perLocaleKeys: [],
  // 全站工具清單的卡片（tool-card.json）：圖是 ghost（spot1 到 spot4）或 mark（public/ 底下自己的站徽，340 × 340 透明 WebP）其中一個；
  // keywords 是 0 到 8 個中文關鍵字（部落格 ⌘K 用）；listed: false 不進清單
  card: { ghost: 'spot1', keywords: [], listed: true },
  pages: [
    { id: 'home', path: '', component: './pages/HomePage.vue', type: 'tool', schema: 'WebApplication',
      locales: '*', brandInTitle: true, nav: false, indexing: 'index', demo: false },
  ],
}
`
}

// 待寫首頁的佔位文字：每個語系用自己的文字，才過得了 check.mjs 的書寫系統檢查。
// 登錄表新增的語系這裡還沒有時退回英文並警告（拉丁字母的語系照樣過得了書寫系統檢查，其他的要補一筆）
// summary 是全站工具清單的一句用途（tool-card.json），不能跟 name 相同
export const BLANK_TEXT = {
  'zh-tw': { name: '新工具', summary: '用途待寫', title: '新工具（待寫）', description: '這支工具的說明還沒寫。', alt: '新工具', lead: '這一頁的內容還沒寫。', back: '回到新工具' },
  'zh-cn': { name: '新工具', summary: '用途待写', title: '新工具（待写）', description: '这个工具的说明还没写。', alt: '新工具', lead: '这一页的内容还没写。', back: '返回新工具' },
  en: { name: 'New tool', summary: 'What this tool does (draft)', title: 'New tool (draft)', description: 'The description of this tool has not been written yet.', alt: 'New tool', lead: 'This page has not been written yet.', back: 'Back to the tool' },
  ja: { name: '新しいツール', summary: 'ツールの用途（準備中）', title: '新しいツール（準備中）', description: 'このツールの説明はまだ書かれていません。', alt: '新しいツール', lead: 'このページの内容はまだありません。', back: 'ツールのトップに戻る' },
  ko: { name: '새 도구', summary: '도구 설명(준비 중)', title: '새 도구(준비 중)', description: '이 도구의 설명은 아직 작성 중이에요.', alt: '새 도구', lead: '이 페이지는 아직 작성 중이에요.', back: '도구 홈으로' },
  de: { name: 'Neues Tool', summary: 'Wozu das Tool dient (Entwurf)', title: 'Neues Tool (Entwurf)', description: 'Die Beschreibung dieses Tools ist noch nicht geschrieben.', alt: 'Neues Tool', lead: 'Diese Seite ist noch nicht geschrieben.', back: 'Zurück zum Tool' },
  es: { name: 'Nueva herramienta', summary: 'Para qué sirve (borrador)', title: 'Nueva herramienta (borrador)', description: 'La descripción de esta herramienta todavía no está escrita.', alt: 'Nueva herramienta', lead: 'Esta página todavía no está escrita.', back: 'Volver a la herramienta' },
}
const emptyMeta = () => ({ updatedAt: null, firstReviewedAt: null, factualKeys: [], review: {}, rebases: [] })
const json = (v) => `${JSON.stringify(v, null, 2)}\n`

export const BLANK_FALLBACK = 'en'

export function blankMessages(code, { warn = () => {} } = {}) {
  const t = BLANK_TEXT[code] ?? BLANK_TEXT[BLANK_FALLBACK]
  if (!BLANK_TEXT[code]) warn(`init-tool.mjs 的 BLANK_TEXT 沒有 ${code}，待寫首頁先用英文的佔位文字；書寫系統不是拉丁字母的話，check.mjs 會擋，要先補一筆`)
  return {
    home: { $meta: emptyMeta(), meta: { title: t.title, description: t.description, ogImageAlt: t.alt }, h1: t.name, lead: t.lead },
    tool: { $meta: emptyMeta(), name: t.name, summary: t.summary, backHome: t.back },
  }
}

export const BLANK_HOME_PAGE = `<script setup lang="ts">
// 由 scripts/init-tool.mjs 產生的待寫首頁：文案在 src/i18n/messages/home/<code>.json
import { useI18n } from '../i18n'

const { t } = useI18n()
</script>

<template>
  <h1>{{ t('h1') }}</h1>
  <p>{{ t('lead') }}</p>
</template>
`

/** 新工具的 Worker 名、repo 名、package.json 的 name：casper-<slug>（0015）；--name 只能給 slug 本身（舊規則）或 casper-<slug> */
export const TOOL_PREFIX = 'casper-'
export const defaultName = (slug) => `${TOOL_PREFIX}${slug}`

/** wrangler.jsonc：把 <name> 換成 Worker 名、<slug> 換成 slug，compatibility_date 換成當天 */
export function wranglerJsonc(example, slug, today, name = defaultName(slug)) {
  return example
    .replace(/^ *\/\/ 複製成工具 repo 根目錄的 wrangler\.jsonc[^\n]*\n/m, '  // 由 scripts/init-tool.mjs 從範本的 wrangler.jsonc.example 產生。\n')
    .replace(/"<建立專案當天，YYYY-MM-DD>"/, `"${today}"`)
    .replaceAll('<name>', name)
    .replaceAll('<slug>', slug)
}

const isDirWithFiles = (dir) => existsSync(dir) && readdirSync(dir).length > 0

/** package-lock.json 的根名字（頂層 name 與 packages[""].name）換成 package.json 的 name，其他不動 */
export function renameLock(lock, slug) {
  const out = { ...lock, name: slug }
  if (out.packages?.['']) out.packages = { ...out.packages, '': { ...out.packages[''], name: slug } }
  return out
}

// compatibility_date 用 UTC 的當天：Cloudflare 與 wrangler dev 都用 UTC 判斷「未來的日期」，
// 台灣早上 8 點前用本機日期會早一天，wrangler dev 直接拒絕啟動
const utcToday = () => new Date().toISOString().slice(0, 10)

/**
 * compatibility_date：當天（UTC）與鎖定的 workerd 支援的日期取較早的那個。
 * wrangler dev 用 node_modules 裡的 workerd 執行，日期比它新就無法啟動（npm run preview 會失敗）；
 * workerd 的版本號是 1.YYYYMMDD.N，日期從 package-lock.json 讀，升級 wrangler 後重新 init 的專案自動跟上。
 */
export function compatDate(today, lock) {
  const m = String(lock?.packages?.['node_modules/workerd']?.version ?? '').match(/^\d+\.(\d{4})(\d{2})(\d{2})\./)
  if (!m) return today
  const workerd = `${m[1]}-${m[2]}-${m[3]}`
  return workerd < today ? workerd : today
}

/**
 * 保留示範內容但正本語系換掉時（例如音效庫 --source en），把示範訊息檔的 factualKeys 從原本的正本搬到新的正本：
 * check.mjs 規定 factualKeys 只寫在正本，不搬的話 skeleton、live 的 i18n:check 會失敗。新的正本沒有這個檔就只清掉。
 * 回搬過的頁 id
 */
export function moveDemoFactualKeys(messagesDir, from, to) {
  if (from === to || !existsSync(messagesDir)) return []
  const moved = []
  for (const id of readdirSync(messagesDir)) {
    const src = join(messagesDir, id, `${from}.json`)
    if (!existsSync(src)) continue
    const a = JSON.parse(readFileSync(src, 'utf8'))
    const keys = a.$meta?.factualKeys ?? []
    if (!keys.length) continue
    const dest = join(messagesDir, id, `${to}.json`)
    if (existsSync(dest)) {
      const b = JSON.parse(readFileSync(dest, 'utf8'))
      b.$meta = { ...b.$meta, factualKeys: [...new Set([...(b.$meta?.factualKeys ?? []), ...keys])] }
      writeFileSync(dest, json(b))
      moved.push(id)
    }
    a.$meta = { ...a.$meta, factualKeys: [] }
    writeFileSync(src, json(a))
  }
  return moved
}

export async function init(argv, { root = ROOT, log = console.log, today = utcToday(), run = execSync } = {}) {
  const opts = parseArgs(argv)
  const workspace = resolve(root, opts.workspace)
  if (resolve(root) === resolve(workspace, 'templates/tool')) throw new Error('不要在 workspace 的 templates/tool/ 本身跑 init：先複製到新資料夾')
  const reservedFile = join(workspace, 'config/reserved-paths.json')
  const reservedData = existsSync(reservedFile) ? JSON.parse(readFileSync(reservedFile, 'utf8')) : {}
  const reserved = ['reserved', 'categories', 'retired'].flatMap((k) => (reservedData[k] ?? []).map((r) => r.name))
  const syncFile = join(workspace, 'scripts/shell-sync.mjs')
  if (!existsSync(syncFile)) throw new Error(`找不到 ${syncFile}：--workspace 要指到 Casper Workspace 的根目錄`)
  const known = await workspaceLocaleCodes(workspace)
  const anchors = await workspaceAnchorLocales(workspace)
  const problems = [...slugProblems(opts.slug, reserved), ...localeProblems(opts, known, anchors)]
  if (problems.length) throw new Error(`init 參數有問題：\n- ${problems.join('\n- ')}`)
  const configFile = join(root, 'src/tool.config.mjs')
  const configSrc = readFileSync(configFile, 'utf8')
  if (!configSrc.includes(`slug: '${TEMPLATE_SLUG}'`)) throw new Error('src/tool.config.mjs 已經不是範本的內容，這個專案可能已經 init 過')
  if (isDirWithFiles(join(root, 'src/shared'))) throw new Error('src/shared/ 已經有檔案：之後的更新用 workspace 的 shell-sync，不再用 init')

  // 2. wrangler.jsonc、package.json、tool.config.mjs
  // 範本帶 package-lock.json 鎖版本；名字跟著 package.json 改，npm ci 才不會改寫它
  const lockFile = join(root, 'package-lock.json')
  const lock = existsSync(lockFile) ? JSON.parse(readFileSync(lockFile, 'utf8')) : null
  const compat = compatDate(today, lock)
  writeFileSync(join(root, 'wrangler.jsonc'), wranglerJsonc(readFileSync(join(root, 'wrangler.jsonc.example'), 'utf8'), opts.slug, compat, opts.name))
  const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'))
  pkg.name = opts.name
  writeFileSync(join(root, 'package.json'), json(pkg))
  if (lock) writeFileSync(lockFile, json(renameLock(lock, opts.name)))
  log(`寫入 wrangler.jsonc（name: ${opts.name}、compatibility_date ${compat}）、package.json（name: ${opts.name}）`)

  // 3. shared/：只呼叫 sharedFiles(workspace, 'tool')，照它列的檔案逐位元組複製（角色過濾跟 shell-sync 的寫入模式一致）
  const { sharedFiles } = await import(pathToFileURL(syncFile).href)
  const files = sharedFiles(workspace, 'tool')
  for (const rel of files) {
    const to = join(root, 'src/shared', rel)
    mkdirSync(dirname(to), { recursive: true })
    copyFileSync(join(workspace, 'shared', rel), to)
  }
  log(`從 ${workspace}/shared 複製 ${files.length} 個檔到 src/shared/`)

  // 4. 示範內容
  if (opts.keepDemo) {
    const { config, dropped } = rewriteDemoConfig(configSrc, opts, known)
    writeFileSync(configFile, config)
    if (dropped.length) log(`根語系 ${opts.root} 不在這些示範頁的語系裡，已從 tool.config.mjs 拿掉：${dropped.join('、')}`)
    const demoSource = configSrc.match(/sourceLocale: '([^']*)'/)?.[1]
    const moved = moveDemoFactualKeys(join(root, 'src/i18n/messages'), demoSource, opts.source)
    if (moved.length) log(`正本換成 ${opts.source}：示範訊息檔的 factualKeys 從 ${demoSource} 搬過去（${moved.join('、')}）`)
    log('保留示範內容（demo: true 的頁 live 建置會被 audit 擋下）')
  } else {
    const demo = JSON.parse(readFileSync(join(root, 'scripts/demo-files.json'), 'utf8'))
    for (const rel of demo.remove) rmSync(join(root, rel), { recursive: true, force: true })
    for (const rel of demo.messageDirs) rmSync(join(root, rel), { recursive: true, force: true })
    // 根語系要有首頁才建得起來；正本語系不是根語系時也寫一份，check.mjs 才有原文可以對 key
    for (const code of [...new Set([opts.root, opts.source])]) {
      for (const [id, data] of Object.entries(blankMessages(code, { warn: log }))) {
        const file = join(root, 'src/i18n/messages', id, `${code}.json`)
        mkdirSync(dirname(file), { recursive: true })
        writeFileSync(file, json(data))
      }
    }
    writeFileSync(join(root, 'src/pages/HomePage.vue'), BLANK_HOME_PAGE)
    writeFileSync(configFile, blankConfig(opts, known))
    log(`刪掉示範內容，留下 ${[...new Set([opts.root, opts.source])].join('、')} 的待寫首頁`)
  }

  // 5. tool-card.json：跟 npm run i18n:card 同一支。src/shared/ 這時才有，所以動態 import
  const { CARD_FILE, writeCard } = await import(pathToFileURL(join(root, 'scripts/i18n/card.mjs')).href)
  const { card } = await writeCard({ root })
  log(`寫入 ${CARD_FILE}（stage ${card.stage}）：改了 stage、語系、工具名或 summary 之後跑 npm run i18n:card 重寫`)

  log(`下一步：在 workspace 跑 node scripts/scan-paths.mjs --slug ${opts.slug}（init 不代跑）`)
  if (opts.install) {
    run('npm i', { cwd: root, stdio: 'inherit' })
    run('npm run build', { cwd: root, stdio: 'inherit' })
  }
  return opts
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  init(process.argv.slice(2)).catch((e) => {
    console.error(e.message)
    process.exitCode = 1
  })
}
