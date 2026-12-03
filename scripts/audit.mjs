// postbuild 的 audit（多語版型規格 J 節）：讀 dist、wrangler.jsonc、package.json、訊息檔，依 stage 跑該跑的檢查。
// 任一條不符就 exit 1，讓建置失敗。檢查本身都是 scripts/audit/ 裡的純函式，這支只負責讀檔與印結果。
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs'
import { join, relative } from 'node:path'
import { pathToFileURL } from 'node:url'
import { MESSAGES_DIR, REVIEWERS_FILE, ROOT, SHELL_REVIEW_FILE, TOOLS_INDEX_FILE, buildPlan, todayUtc } from './i18n/plan.mjs'
import { FAVICON_IS_SQUARE, FAVICON_URL } from '../src/shared/shell/site.mjs'
import { TEXT_EXT, buildContext, parseJsonc } from './audit/context.mjs'
import { runAudit } from './audit/index.mjs'

const walk = (dir) => readdirSync(dir).sort().flatMap((name) => {
  const p = join(dir, name)
  return statSync(p).isDirectory() ? walk(p) : [p]
})

/** dist 讀成 Map<相對路徑, 文字>；二進位檔給 null（只看存不存在） */
export function readDist(dir) {
  return new Map(walk(dir).map((p) => {
    const rel = relative(dir, p).split('\\').join('/')
    return [rel, TEXT_EXT.test(rel) || /^_(headers|redirects)$/.test(rel) || rel.endsWith('.cs-preview') ? readFileSync(p, 'utf8') : null]
  }))
}

/** 訊息檔、shell-review.json、reviewers.json、tools.json 讀成 Map<專案相對路徑, 物件>（plan 讀的檔都在這裡，audit 重算才對得上） */
export function readMessages(root) {
  const out = new Map()
  const dir = join(root, MESSAGES_DIR)
  if (existsSync(dir)) for (const p of walk(dir)) if (p.endsWith('.json')) out.set(relative(root, p).split('\\').join('/'), JSON.parse(readFileSync(p, 'utf8')))
  for (const rel of [SHELL_REVIEW_FILE, REVIEWERS_FILE, TOOLS_INDEX_FILE]) {
    const file = join(root, rel)
    if (existsSync(file)) out.set(rel, JSON.parse(readFileSync(file, 'utf8')))
  }
  return out
}

export async function main({ root = ROOT, env = process.env, log = console.log, error = console.error } = {}) {
  const { default: cfg } = await import(pathToFileURL(join(root, 'src/tool.config.mjs')).href)
  const plan = buildPlan(cfg, { env })
  if (plan.errors.length) {
    for (const m of plan.errors) error(`✗ plan：${m}`)
    return 1
  }
  const distDir = join(root, 'dist')
  if (!existsSync(distDir)) { error('✗ 找不到 dist/，先跑 npm run build'); return 1 }
  const wranglerFile = join(root, 'wrangler.jsonc')
  const ctx = buildContext({
    cfg,
    plan,
    env,
    wrangler: existsSync(wranglerFile) ? parseJsonc(readFileSync(wranglerFile, 'utf8')) : null,
    pkg: JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')),
    dist: readDist(distDir),
    messages: readMessages(root),
    today: todayUtc(),
  })
  const { errors, warnings, ran } = runAudit(ctx)
  if (!FAVICON_IS_SQUARE) warnings.push(`rel=icon 還是橫式字標 ${FAVICON_URL}：正方形站徽做好後在 workspace 換 shared/shell/site.mjs 的 FAVICON_URL、FAVICON_IS_SQUARE，再 shell-sync（shared/shell/README.md）`)
  for (const w of [...plan.warnings, ...warnings]) log(`! ${w}`)
  if (errors.length) {
    for (const m of errors) error(`✗ ${m}`)
    error(`audit（stage ${plan.stage}）有 ${errors.length} 個問題，建置失敗`)
    return 1
  }
  log(`✓ audit（stage ${plan.stage}）通過：${ran.join('、')}，共 ${ctx.pages.length} 個 HTML`)
  return 0
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) process.exitCode = await main()
