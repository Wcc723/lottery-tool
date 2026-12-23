// 審稿蓋章與 rebase（多語版型規格 I.4）。蓋章等於宣告「逐字看過」。AI 交叉審過的用 --by ai-cross（workspace 決策 0027），
// --ai 寫起稿與審稿的兩家；隱私權、條款、授權頁擋下來，站長蓋過而且字沒改的 key 不動，也不能 rebase。
// 站長的 id 只在站長當次明確指示時代為執行。
//
//   npm run i18n:stamp -- --page about --locale ja --by ai-cross --ai gemini,codex [其他參數同下]
//   npm run i18n:stamp -- --page about --locale ja --by <id> [--keys a,b] [--updated]
//   npm run i18n:stamp -- --rebase --page about --key sections.how.body.0 --by casper --reason "錯字"
//
// --page tool 是整支工具共用的 messages/tool/<code>.json。外殼字串用 workspace 的 shared/shell/i18n/build.mjs --stamp-shell。
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { LOCALE } from '../../src/shared/shell/i18n/locales.mjs'
import {
  AI_REVIEWER, STAMP_REMINDER, humanStampedKeys, rebaseFiles as sharedRebaseFiles, reviewerProblem as sharedReviewerProblem, stampFile as sharedStampFile,
} from '../../src/shared/shell/i18n/messages.mjs'
import { ROOT, TOOL_FILE, fileKeyStates, makeReadJson, messagesFile, todayUtc } from './plan.mjs'

// 蓋章與 rebase 的純函式正本在 workspace 的 shared/shell/i18n/messages.mjs（主站首頁規格 I.2）。
// 這裡是薄包裝：從 tool.config.mjs 取出 reviewers、sourceLocale，訊息裡的登記處寫成 tool.config.mjs 的 reviewers
export const REMINDER = STAMP_REMINDER
export const REVIEWERS_LABEL = 'tool.config.mjs 的 reviewers'
const json = (v) => `${JSON.stringify(v, null, 2)}\n`

/** 誰能蓋這個語系的章：要列在 reviewers[code]；nativeReviewer 'required' 的語系要 native: true（'ai-cross' 的語系照 0010，native: false 也行） */
export function reviewerProblem(config, code, by) {
  return sharedReviewerProblem({ reviewers: config.reviewers, label: REVIEWERS_LABEL }, code, by)
}

/**
 * 蓋章：對指定（或全部）key 寫入目前的 c、s、by、at；所有 key 都 ok、還沒有 firstReviewedAt 時寫入它；--updated 時寫 updatedAt。
 * 回新的檔案物件（不改原物件）。
 */
export function stampFile(file, source, { code, config, id, by, ai = null, at, keys = null, updated = false }) {
  return sharedStampFile(file, source, {
    code, id, by, ai, at, keys, updated, reviewers: config.reviewers, sourceLocale: config.sourceLocale, label: REVIEWERS_LABEL,
  })
}

/**
 * rebase：正本的審稿人宣告「這次原文改動不影響意思」，把其他語系這個 key 的 s 換成新原文的雜湊（只換 c 仍相符的紀錄），
 * 每個改到的檔案在 $meta.rebases 留一筆 { key, by, at, reason }。files：Map<code, 檔案物件>（不含正本）。
 * 回 Map<code, 新的檔案物件>，只含有改到的語系。
 */
export function rebaseFiles(files, source, { key, by, at, reason, config }) {
  return sharedRebaseFiles(files, source, {
    key, by, at, reason, reviewers: config.reviewers, sourceLocale: config.sourceLocale, label: REVIEWERS_LABEL,
  })
}

/** 參數解析 */
export function parseStampArgs(argv) {
  const o = { rebase: false, page: null, locale: null, by: null, ai: null, keys: null, key: null, reason: null, updated: false, at: null }
  const rest = [...argv]
  while (rest.length) {
    const a = rest.shift()
    const val = () => {
      const v = rest.shift()
      if (v === undefined || v.startsWith('--')) throw new Error(`${a} 要接一個值`)
      return v
    }
    if (a === '--rebase') o.rebase = true
    else if (a === '--page') o.page = val()
    else if (a === '--locale') o.locale = val()
    else if (a === '--by') o.by = val()
    else if (a === '--ai') o.ai = val().split(',').map((s) => s.trim()).filter(Boolean)
    else if (a === '--keys') o.keys = val().split(',').map((s) => s.trim()).filter(Boolean)
    else if (a === '--key') o.key = val()
    else if (a === '--reason') o.reason = val()
    else if (a === '--at') o.at = val()
    else if (a === '--updated') o.updated = true
    else throw new Error(`不認得的參數：${a}`)
  }
  if (!o.page || !o.by) throw new Error('要給 --page 與 --by')
  if (o.rebase && !o.key) throw new Error('--rebase 要給 --key')
  if (o.rebase && o.ai) throw new Error('--ai 只給蓋章用，AI 不能 rebase')
  if (!o.rebase && !o.locale) throw new Error('蓋章要給 --locale')
  if (o.at && !/^\d{4}-\d{2}-\d{2}$/.test(o.at)) throw new Error('--at 要是 YYYY-MM-DD')
  return o
}

// 蓋章日期跟 plan 的 today、外殼字串的蓋章、init 一樣用 UTC：台灣早上 8 點前用本機日期會早一天，
// sitemap 的 lastmod 與署名列日期就會變成 UTC 的明天，豁免期限的比較也對不上
export async function main(argv = process.argv.slice(2), { root = ROOT, log = console.log, today = todayUtc() } = {}) {
  const o = parseStampArgs(argv)
  const { default: config } = await import(pathToFileURL(join(root, 'src/tool.config.mjs')).href)
  if (o.page !== TOOL_FILE && !config.pages.some((p) => p.id === o.page)) throw new Error(`tool.config.mjs 沒有這一頁：${o.page}`)
  const readJson = makeReadJson(root)
  const at = o.at ?? today
  const source = readJson(messagesFile(o.page, config.sourceLocale))
  if (!source) throw new Error(`缺正本 ${messagesFile(o.page, config.sourceLocale)}`)
  log(REMINDER)
  if (o.rebase) {
    const files = new Map(Object.keys(LOCALE).map((c) => [c, readJson(messagesFile(o.page, c))]).filter(([, f]) => f))
    const changed = rebaseFiles(files, source, { key: o.key, by: o.by, at, reason: o.reason, config })
    for (const [code, f] of changed) writeFileSync(join(root, messagesFile(o.page, code)), json(f))
    log(`rebase ${o.page} 的 ${o.key}：${changed.size ? [...changed.keys()].join('、') : '沒有語系要更新'}`)
    return 0
  }
  const rel = messagesFile(o.page, o.locale)
  const file = JSON.parse(readFileSync(join(root, rel), 'utf8'))
  const next = stampFile(file, source, { code: o.locale, config, id: o.page, by: o.by, ai: o.ai, at, keys: o.keys, updated: o.updated })
  writeFileSync(join(root, rel), json(next))
  const states = fileKeyStates(next, source, o.locale, config.sourceLocale)
  const kept = o.by === AI_REVIEWER ? humanStampedKeys(file, source, { code: o.locale, keys: o.keys, sourceLocale: config.sourceLocale }) : []
  if (kept.length) log(`站長蓋過而且字沒改的 ${kept.length} 個 key 不動`)
  const left = Object.entries(states).filter(([, s]) => s !== 'ok').map(([k]) => k)
  log(`蓋章 ${rel}（by ${o.by}，${o.keys ? `${o.keys.length} 個 key` : '全部 key'}）${left.length ? `；還沒 ok 的 key：${left.join('、')}` : '；全部 ok'}`)
  return 0
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  main().then((code) => { process.exitCode = code }, (e) => { console.error(e.message); process.exitCode = 1 })
}
