// 「頁 × 語系」的狀態表（多語版型規格 I.3 第 6 點、npm run i18n:report）。給站長看哪些語系可以開、哪些還在等審稿。
//   node scripts/i18n/report.mjs [--stage skeleton|live|preview]
// 不帶 --stage 時照 tool.config.mjs 的 stage（CS_STAGE=preview 時是 preview）。
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { ROOT, STAGES, buildPlan, makeReadJson } from './plan.mjs'
import { textWidth as width } from '../../src/shared/shell/i18n/seo.mjs'

const MARK = { ok: '✓ ok', outdated: '△ outdated', unreviewed: '✗ unreviewed' }

/** 表格的列：[{ page, locale, state, generate, reason }]，加上每個語系的外殼字串一列（page 是 shell） */
export function reportRows(plan) {
  const rows = plan.states.map((r) => ({ page: r.page, locale: r.locale, state: r.state, generate: r.generate, reason: r.reason }))
  for (const [code, s] of Object.entries(plan.shellStates)) {
    const n = Object.values(s.keys).filter((x) => x === 'unreviewed').length
    rows.push({ page: 'shell', locale: code, state: s.state, generate: null, reason: n ? `${n} 個外殼 key 未審` : '外殼字串都審過' })
  }
  return rows
}

/** 印成等寬的文字表 */
export function formatReport(plan) {
  const rows = reportRows(plan)
  const head = ['頁', '語系', '狀態', '產生', '原因']
  const cells = rows.map((r) => [r.page, r.locale, MARK[r.state] ?? '缺檔', r.generate === null ? '' : (r.generate ? '是' : '否'), r.reason])
  const cols = head.map((h, i) => Math.max(width(h), ...cells.map((c) => width(c[i]))))
  const pad = (s, n) => `${s}${' '.repeat(Math.max(0, n - width(s)))}`
  const line = (c) => c.map((x, i) => (i === c.length - 1 ? x : pad(x, cols[i]))).join('  ').trimEnd()
  return [`i18n 狀態（stage ${plan.stage}）`, line(head), line(cols.map((n) => '-'.repeat(n))), ...cells.map(line)].join('\n')
}

export async function main(argv = process.argv.slice(2), { root = ROOT, env = process.env, log = console.log } = {}) {
  const i = argv.indexOf('--stage')
  const stage = i >= 0 ? argv[i + 1] : undefined
  if (stage !== undefined && !STAGES.includes(stage)) throw new Error(`--stage 只能是 ${STAGES.join('、')}`)
  const { default: config } = await import(pathToFileURL(join(root, 'src/tool.config.mjs')).href)
  const plan = buildPlan(config, { env, stage, readJson: makeReadJson(root) })
  log(formatReport(plan))
  for (const m of plan.errors) log(`✗ ${m}`)
  return 0
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) process.exitCode = await main()
