// 設定類的檢查：J1 route、J31 超集合、J32 示範頁、J34 preview 不上線。每個函式收 ctx（context.mjs 的 buildContext），回錯誤訊息陣列。
import { demoGate } from '../i18n/plan.mjs'
import { PREVIEW_MARKER } from '../postbuild.mjs'

/** J1：routes 剛好兩條、zone casper.tw、沒有 custom_domain；Worker 名 = package.json 的 name = casper-<slug>（2026-11-11 前的工具是 slug）；assets 照範本 */
export function checkRoute({ cfg, wrangler, pkg }) {
  const out = []
  if (!wrangler) return ['J1：讀不到 wrangler.jsonc']
  const name = wrangler.name
  if (name !== cfg.slug && name !== `casper-${cfg.slug}`) out.push(`J1：wrangler.jsonc 的 name（${name}）要是 casper-${cfg.slug}（或舊工具的 ${cfg.slug}）`)
  if (pkg?.name !== name) out.push(`J1：package.json 的 name（${pkg?.name}）要等於 wrangler.jsonc 的 name（${name}）`)
  const routes = Array.isArray(wrangler.routes) ? wrangler.routes : []
  const want = [`www.casper.tw/${cfg.slug}*`, `www.casper.tw/${cfg.slug}/*`]
  const got = routes.map((r) => (typeof r === 'string' ? r : r?.pattern)).sort()
  if (routes.length !== 2 || JSON.stringify(got) !== JSON.stringify([...want].sort())) out.push(`J1：routes 要剛好是 ${want.join('、')}，現在是 ${got.join('、') || '（沒有）'}`)
  for (const r of routes) {
    if (typeof r !== 'object' || r?.zone_name !== 'casper.tw') out.push(`J1：route ${r?.pattern ?? r} 的 zone_name 要是 casper.tw`)
    if (r?.custom_domain) out.push(`J1：route ${r.pattern} 不能帶 custom_domain（會接走整個 www）`)
  }
  if (wrangler.main) out.push('J1：純靜態資產，不寫 main')
  const a = wrangler.assets ?? {}
  if (a.directory !== './dist') out.push('J1：assets.directory 要是 ./dist')
  if (a.html_handling !== 'auto-trailing-slash') out.push('J1：assets.html_handling 要是 auto-trailing-slash')
  if (a.not_found_handling !== '404-page') out.push('J1：assets.not_found_handling 要是 404-page')
  if (wrangler.workers_dev !== false) out.push('J1：workers_dev 要是 false')
  return out
}

/** J31：每一頁的 locales 都包含 rootLocale；xDefaultLocale 在 locales 裡 */
export function checkSuperset({ cfg }) {
  const out = []
  for (const p of cfg.pages) {
    if (p.locales !== '*' && !p.locales.includes(cfg.rootLocale)) out.push(`J31：${p.id} 的 locales 沒有 rootLocale ${cfg.rootLocale}`)
  }
  if (!cfg.locales.includes(cfg.xDefaultLocale)) out.push(`J31：xDefaultLocale ${cfg.xDefaultLocale} 不在 locales 裡`)
  return out
}

/** J32（live）：沒有 demo: true 的頁 */
export const checkDemo = ({ cfg }) => demoGate(cfg).map((m) => `J32：${m}`)

/** J34：preview 不能在 CI 建；preview 產物要有標記，skeleton、live 的產物不能有 */
export function checkPreviewGuard({ cfg, stage, env, files }) {
  const out = []
  const marker = `${cfg.slug}/${PREVIEW_MARKER}`
  if (stage === 'preview' && (env.WORKERS_CI === '1' || env.CI === 'true')) out.push('J34：CS_STAGE=preview 不能在 CI 或 Workers Builds 建置')
  if (stage === 'preview' && !files.includes(marker)) out.push(`J34：preview 產物缺 ${marker}`)
  if (stage !== 'preview' && files.includes(marker)) out.push(`J34：${stage} 的產物裡有 ${marker}，dist 沒清乾淨（先跑 scripts/clean.mjs）`)
  return out
}
