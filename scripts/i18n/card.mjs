// 全站工具清單的卡片 tool-card.json（主站首頁規格 F.2）：npm run i18n:card 寫在 repo 根目錄，提交進 git。
// workspace 的 scripts/site-data.mjs 讀部署分支上的這個檔產生 shared/data/tools.json，不執行這支工具的任何程式碼。
//
//   npm run i18n:card     重算並寫檔；plan 有錯就拒絕寫檔、列出錯誤
//
// 卡片一律照 tool.config.mjs 的 stage 算（buildPlan 給空的 env，不吃 CS_STAGE）：preview 的語系不進卡片。
// i18n:check（prebuild）重算一次跟提交的檔比對，不同就失敗，所以改了 stage、語系、工具名、summary 或 card 要記得重跑。
// 工具卡的圖：card.ghost（小幽靈）或 card.mark（public/ 底下自己的站徽，卡片寫完整網址）；範本工具一律用共用頁首頁尾，shell 是 shared。
// 介紹區塊（外語全站首頁的大區塊，F.2）：card.images（img.casper.tw 的圖，images[0] 是主圖）加各語系 tool 訊息檔的 feature（intro、highlights、cta）；
// 有 images 時至少一個發布的語系要有 feature，否則不寫卡片（site-data.mjs 也會擋）。
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { ROOT, buildPlan, makeReadJson, selfToolEntry } from './plan.mjs'

export const CARD_FILE = 'tool-card.json'
export const CARD_SCHEMA = 1
export const CARD_COMMENT = '由 npm run i18n:card 產生，不要手改。workspace 的 scripts/site-data.mjs 讀部署分支上的這個檔，產生全站工具清單。'
export const CARD_STALE = 'tool-card.json 過期，跑 npm run i18n:card'

/** card.mark 的檔案要在 public/ 底下（Vite 原樣複製到 dist，網址是 /<slug>/<mark>）。exists(rel) 回檔案在不在；回錯誤訊息陣列 */
export function markFileProblems(config, exists) {
  const mark = config.card?.mark
  if (typeof mark !== 'string') return []
  return exists(`public/${mark}`) ? [] : [`card.mark 的檔案 public/${mark} 不存在（工具卡的站徽：340 × 340 透明 WebP，40 KB 以內）`]
}

/** 卡片要用的 plan：照 tool.config.mjs 的 stage（skeleton 或 live），不看 CS_STAGE。today、legal、siteNameEn 給測試換 */
export const cardPlan = (config, { readJson = makeReadJson(), ...opts } = {}) => buildPlan(config, {
  env: {}, readJson, ...Object.fromEntries(Object.entries(opts).filter(([k, v]) => ['today', 'legal', 'siteNameEn'].includes(k) && v !== undefined)),
})

/**
 * 卡片的內容。plan 是 cardPlan() 的結果；plan.errors 不是空的就丟錯（沒過 live 閘門的語系不能寫進卡片）。
 *   locales：stage 是 live 時，首頁實際發布、而且在 config.locales 的語系（不含 previewLocales），照 LOCALES 排序；
 *            skeleton 是 {}。name 取 messages/tool/<code>.json 的 name，summary 取 summary
 *   listed：card.listed，預設 true
 */
export function toolCard(config, plan) {
  if (plan.errors.length) throw new Error(`plan 有 ${plan.errors.length} 個錯誤，不寫 ${CARD_FILE}：\n- ${plan.errors.join('\n- ')}`)
  if (plan.stage !== config.stage) throw new Error(`卡片要用 tool.config.mjs 的 stage（${config.stage}）算，這份 plan 是 ${plan.stage}`)
  // self 的 key 順序：slug、rootLocale、xDefaultLocale、shell、ghost 或 mark、images、keywords、locales（跟 site-data.mjs 寫進 tools.json 的一樣）
  const home = config.pages.find((p) => p.path === '')
  const homeLocales = config.stage === 'live' ? plan.published[home.id] ?? [] : []
  const toolOf = (code) => plan.entries.find((e) => e.page === home.id && e.locale === code)?.tool ?? null
  const self = selfToolEntry(config, homeLocales, toolOf)
  if ('images' in self && config.stage === 'live' && !Object.values(self.locales).some((l) => 'intro' in l)) {
    throw new Error(`card.images 只在至少一個發布的語系有 feature（tool 訊息檔的 intro、highlights、cta）時才能寫，不寫 ${CARD_FILE}`)
  }
  return {
    $comment: CARD_COMMENT,
    schema: CARD_SCHEMA,
    slug: self.slug,
    stage: config.stage,
    listed: config.card?.listed !== false,
    shell: self.shell,
    rootLocale: self.rootLocale,
    xDefaultLocale: self.xDefaultLocale,
    ...('mark' in self ? { mark: self.mark } : { ghost: self.ghost }),
    ...('images' in self ? { images: self.images } : {}),
    keywords: self.keywords,
    locales: self.locales,
  }
}

/** 寫進檔案的文字：兩格縮排、結尾換行 */
export const cardJson = (card) => `${JSON.stringify(card, null, 2)}\n`

/**
 * i18n:check 用：重算的卡片跟提交的檔（readText(CARD_FILE)，不存在回 null）逐字相同。回錯誤訊息陣列。
 * plan 有錯時回那些錯（check 本身通常也會報同樣的字，呼叫端去重）再加一行說明
 */
export function cardCheckProblems({ config, readJson = makeReadJson(), readText, today }) {
  const plan = cardPlan(config, { readJson, today })
  if (plan.errors.length) return [...plan.errors, `${CARD_FILE} 沒辦法重算：stage ${plan.stage} 的 plan 有錯，修好後跑 npm run i18n:card`]
  const missing = markFileProblems(config, (rel) => readText(rel) != null)
  if (missing.length) return missing
  const want = cardJson(toolCard(config, plan))
  const have = readText(CARD_FILE)
  if (have === null || have === undefined) return [`缺 ${CARD_FILE}，跑 npm run i18n:card`]
  return have === want ? [] : [CARD_STALE]
}

/** 從專案根目錄讀文字檔，不存在回 null */
export const makeReadText = (root = ROOT) => (rel) => {
  const file = join(root, rel)
  return existsSync(file) ? readFileSync(file, 'utf8') : null
}

/** 寫 tool-card.json；回 { card, file }。plan 有錯就丟錯，不寫檔 */
export async function writeCard({ root = ROOT, config = null, today } = {}) {
  const cfg = config ?? (await import(pathToFileURL(join(root, 'src/tool.config.mjs')).href)).default
  const missing = markFileProblems(cfg, (rel) => existsSync(join(root, rel)))
  if (missing.length) throw new Error(missing.join('\n'))
  const card = toolCard(cfg, cardPlan(cfg, { readJson: makeReadJson(root), today }))
  const file = join(root, CARD_FILE)
  writeFileSync(file, cardJson(card))
  return { card, file }
}

export async function main({ root = ROOT, log = console.log, error = console.error } = {}) {
  try {
    const { card } = await writeCard({ root })
    const codes = Object.keys(card.locales)
    log(`✓ 寫入 ${CARD_FILE}（stage ${card.stage}，${codes.length ? `語系 ${codes.join('、')}` : '還沒有上線的語系'}${card.listed ? '' : '，listed: false'}）`)
    return 0
  } catch (e) {
    error(`✗ ${e.message}`)
    return 1
  }
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) process.exitCode = await main()
