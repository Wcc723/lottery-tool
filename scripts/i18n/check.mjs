// prebuild 的訊息檔檢查（多語版型規格 I.3），不過就讓建置失敗：
//   1. key 對齊（含 $plural 的複數類別、perLocaleKeys）  2. 佔位符  3. 字串 lint（破折號、引號、西文問句、glossary 禁語）
//   4. 書寫系統（checkScript 的 scope 'string'）  5. 審稿紀錄的 by 與母語規則  6. 印狀態表；skeleton 與 live 另外照 B.3 判定
//   7. 提交的 tool-card.json 跟重算的結果相同（主站首頁規格 F.2；card.mjs）
// preview 不跑第 5 點：未審的語系本來就要在本機看得到。第 7 點每個 stage 都跑：卡片一律照 tool.config.mjs 的 stage 算，不吃 CS_STAGE。
// 每一步都是純函式（輸入訊息檔物件，回錯誤訊息陣列），main() 只負責讀檔與印結果。
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import {
  keyProblems as sharedKeyProblems, lintProblems as sharedLintProblems, reviewProblems as sharedReviewProblems,
  placeholderProblems, scriptProblems,
} from '../../src/shared/shell/i18n/messages.mjs'
import {
  MESSAGES_DIR, ROOT, TOOL_FILE, buildLocalesFor, buildPlan, intendedLocales, makeReadJson, messagesFile, resolveStage,
} from './plan.mjs'
import { leafKeys } from '../../src/shared/shell/i18n/review.mjs'
import { cardCheckProblems, makeReadText } from './card.mjs'
import { formatReport } from './report.mjs'

// 第 1 到 5 點的純函式正本在 workspace 的 shared/shell/i18n/messages.mjs（主站首頁規格 I.2，部落格的外語首頁文案也用）。
// 這裡只是薄包裝：從 tool.config.mjs 取出欄位再呼叫，對外的匯出名稱與訊息不變
export {
  FUNCTION_WORDS_MIN, META_KEYS, PLURAL_FORMS, asciiQuoteBanned, checksKoreanParticles, forbiddenWords, hasForbidden,
  isChineseScript, koreanParticleHits, needsInvertedMarks, placeholderProblems, scriptProblems,
} from '../../src/shared/shell/i18n/messages.mjs'

export const GLOSSARY_FILE = 'src/i18n/glossary.json'

/**
 * 這個檔案依語系對齊的 key 規則（tool.config.mjs 的 perLocaleKeys）：[{ prefix, keys: string[] }]。每筆規則二選一：
 *   keys(code)：明列這個語系在前綴底下的 key（範本，例如字數的 metrics）
 *   locales: [語系]：列出的語系照正本這個前綴底下的 key 對，其他語系一個都不能有。抽獎大師加的：首頁的號碼、貼上留言模式
 *     只有 zh-tw，en 的首頁不寫這些字，也不用每加一個字就改設定。source 是正本同一個檔（keyProblems 傳）
 */
export function perLocaleRules(config, id, code, source = null) {
  return (config.perLocaleKeys ?? []).filter((r) => r.file === id).map((r) => {
    if (typeof r.keys === 'function') return { prefix: r.prefix, keys: r.keys(code).map((k) => `${r.prefix}.${k}`) }
    const keys = (r.locales ?? []).includes(code)
      ? leafKeys(source ?? {}).filter((k) => k === r.prefix || k.startsWith(`${r.prefix}.`))
      : []
    return { prefix: r.prefix, keys }
  })
}

/** 1. key 對齊：葉 key 集合跟正本相同（perLocaleKeys 的前綴改照規則）、沒有空字串、$plural 的形式等於該語系的複數類別 */
export function keyProblems({ file, source, code, id, config }) {
  return sharedKeyProblems({ file, source, code, id, rules: perLocaleRules(config, id, code, source) })
}

/**
 * 3. 字串 lint：U+2014（中文另外 U+2015、U+2E3A）、登錄表 quotes 沒有 ASCII 引號的語系不用 "、西文的問句驚嘆句要有 ¿ ¡、
 * ko 的 {author}、{site} 後面不直接接會變形的助詞、glossary 禁語（scope 'title' 只查 meta.title）
 */
export function lintProblems({ file, code, id, glossary }) {
  return sharedLintProblems({ file, code, id, glossary })
}

/** 5. 審稿紀錄與 $meta：by 在 reviewers[code]、母語規則、紀錄欄位、$meta 的欄位與日期格式、factualKeys 只寫在正本 */
export function reviewProblems({ file, code, id, config }) {
  return sharedReviewProblems({ file, code, id, reviewers: config.reviewers, sourceLocale: config.sourceLocale })
}

/** 這次要檢查的訊息檔：[{ id, code, path }]（每頁 intendedLocales 加 tool 檔的 buildLocales） */
export function filesToCheck(config, stage) {
  const buildLocales = buildLocalesFor(config, stage)
  const list = config.pages.flatMap((p) => intendedLocales(p, buildLocales).map((code) => ({ id: p.id, code })))
  list.push(...buildLocales.map((code) => ({ id: TOOL_FILE, code })))
  return list.map((x) => ({ ...x, path: messagesFile(x.id, x.code) }))
}

/** 全部檢查；回 { errors, warnings, stage, plan } */
export function checkMessages({ config, env = process.env, readJson = makeReadJson(), today, glossary = null }) {
  const errors = []
  const warnings = []
  let stage
  try { stage = resolveStage(config, env) } catch (e) { return { errors: [e.message], warnings, stage: null, plan: null } }
  for (const { id, code, path } of filesToCheck(config, stage)) {
    const file = readJson(path)
    const source = readJson(messagesFile(id, config.sourceLocale))
    if (!file) {
      if (code === config.sourceLocale) errors.push(`缺正本 ${path}`)
      continue
    }
    if (!source) { errors.push(`${id}/${code}.json 沒有正本 ${messagesFile(id, config.sourceLocale)} 可以對`); continue }
    const args = { file, source: code === config.sourceLocale ? null : source, code, id, config, glossary }
    errors.push(...keyProblems({ ...args, source: args.source ?? file }), ...placeholderProblems(args), ...lintProblems(args), ...scriptProblems(args))
    if (stage !== 'preview') errors.push(...reviewProblems(args))
  }
  const plan = buildPlan(config, { env, readJson, ...(today ? { today } : {}) })
  warnings.push(...plan.warnings)
  // plan 的錯一律算：skeleton、live 含 B.3 的審稿判定；preview 什麼都產生，剩下設定錯、缺 meta、在 CI 跑 preview（J34）這類
  errors.push(...plan.errors)
  return { errors: [...new Set(errors)], warnings, stage, plan }
}

export async function main({ root = ROOT, env = process.env, log = console.log, error = console.error } = {}) {
  const { default: config } = await import(pathToFileURL(join(root, 'src/tool.config.mjs')).href)
  const glossaryFile = join(root, GLOSSARY_FILE)
  const glossary = existsSync(glossaryFile) ? JSON.parse(readFileSync(glossaryFile, 'utf8')) : null
  const readJson = makeReadJson(root)
  const { errors, warnings, stage, plan } = checkMessages({ config, env, readJson, glossary })
  errors.push(...cardCheckProblems({ config, readJson, readText: makeReadText(root) }).filter((m) => !errors.includes(m)))
  if (plan) log(formatReport(plan))
  for (const w of warnings) log(`! ${w}`)
  if (errors.length) {
    for (const m of errors) error(`✗ ${m}`)
    error(`i18n:check（stage ${stage ?? '?'}）有 ${errors.length} 個問題`)
    return 1
  }
  log(`✓ i18n:check（stage ${stage}）通過：${MESSAGES_DIR}`)
  return 0
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) process.exitCode = await main()
