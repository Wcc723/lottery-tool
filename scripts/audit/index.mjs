// audit 的檢查清單（多語版型規格 J 節）。每條是 { id, stages, run(ctx) }，run 回錯誤訊息陣列，或 { errors, warnings }。
// stages 是這條要跑的 stage；J35 是單元測試（scripts/audit/src-scan.test.mjs），不在這裡。J36 是頁尾工具組（主站首頁規格 J.2）。
// J37 是這支工具加的：舊 iPhone 讀不進去的寫法。
import { checkDemo, checkPreviewGuard, checkRoute, checkSuperset } from './config-checks.mjs'
import { checkArtifacts, checkMachineFiles, checkOldSafari, checkPaths } from './files-checks.mjs'
import { checkForeign, checkLangDir, checkScriptOfPages } from './lang-checks.mjs'
import { checkCanonical, checkJsonLd, checkOg, checkRobots, checkTitles } from './head-checks.mjs'
import { checkHreflangReciprocity, checkHreflangTargets, checkHreflangValues } from './hreflang-checks.mjs'
import { checkMissing, checkNoAutoRedirect, checkTemplateLeftovers } from './content-checks.mjs'
import { checkInternalLinks, checkLanguageMenu, checkSiteTools } from './links-checks.mjs'
import { checkAds, checkFonts, checkGa4 } from './ads-checks.mjs'
import { checkHeadersFile, checkNotFound, checkRedirectsFile, checkSitemap } from './platform-checks.mjs'
import { checkLegal, checkReviewGate, checkReviewedNote, checkSiteName } from './gate-checks.mjs'

const ALL = ['skeleton', 'live', 'preview']
const LIVE = ['live']

export const CHECKS = [
  { id: 'J1', stages: ALL, run: checkRoute },
  { id: 'J2', stages: ALL, run: checkMachineFiles },
  { id: 'J3', stages: ALL, run: checkArtifacts },
  { id: 'J4', stages: ALL, run: checkLangDir },
  { id: 'J5', stages: ALL, run: checkCanonical },
  { id: 'J6', stages: ALL, run: checkRobots },
  { id: 'J7', stages: ALL, run: checkHreflangReciprocity },
  { id: 'J8', stages: ALL, run: checkHreflangTargets },
  { id: 'J9', stages: ALL, run: checkHreflangValues },
  { id: 'J10', stages: ALL, run: checkOg },
  { id: 'J11', stages: ALL, run: checkJsonLd },
  { id: 'J12', stages: ALL, run: checkTitles },
  { id: 'J13', stages: ALL, run: checkMissing },
  { id: 'J14', stages: ALL, run: checkTemplateLeftovers },
  { id: 'J15', stages: ALL, run: checkScriptOfPages },
  { id: 'J16', stages: ALL, run: checkForeign },
  { id: 'J17', stages: ALL, run: checkInternalLinks },
  { id: 'J18', stages: ALL, run: checkLanguageMenu },
  { id: 'J19', stages: ALL, run: checkNoAutoRedirect },
  { id: 'J20', stages: ALL, run: checkAds },
  { id: 'J21', stages: ALL, run: checkHeadersFile },
  { id: 'J22', stages: ALL, run: checkRedirectsFile },
  { id: 'J23', stages: ALL, run: checkSitemap },
  { id: 'J24', stages: ALL, run: checkNotFound },
  { id: 'J25', stages: ALL, run: checkGa4 },
  { id: 'J26', stages: ALL, run: checkFonts },
  { id: 'J27', stages: ALL, run: checkPaths },
  { id: 'J28', stages: LIVE, run: checkReviewGate },
  { id: 'J29', stages: LIVE, run: checkLegal },
  { id: 'J30', stages: LIVE, run: checkSiteName },
  { id: 'J31', stages: ALL, run: checkSuperset },
  { id: 'J32', stages: LIVE, run: checkDemo },
  { id: 'J33', stages: ALL, run: checkReviewedNote },
  { id: 'J34', stages: ALL, run: checkPreviewGuard },
  { id: 'J36', stages: ALL, run: checkSiteTools },
  { id: 'J37', stages: ALL, run: checkOldSafari },
]

/** 跑這個 stage 該跑的每一條；某條自己丟錯也算失敗，不讓它默默跳過 */
export function runAudit(ctx, checks = CHECKS) {
  const errors = []
  const warnings = []
  const ran = []
  for (const c of checks) {
    if (!c.stages.includes(ctx.stage)) continue
    ran.push(c.id)
    let r
    try {
      r = c.run(ctx)
    } catch (e) {
      errors.push(`${c.id}：檢查本身出錯：${e?.stack ?? e}`)
      continue
    }
    if (Array.isArray(r)) errors.push(...r)
    else {
      errors.push(...(r?.errors ?? []))
      warnings.push(...(r?.warnings ?? []))
    }
  }
  return { errors, warnings, ran }
}
