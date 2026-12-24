// 這支工具的設定（多語版型規格 B.1）。路由、head、sitemap、語言選單、audit 都從這份算出同一份 plan（scripts/i18n/plan.mjs）。
// 抽獎大師新版（workspace 決策 0025）：原地取代 2024 年的舊版 /lottery-tool/，name = repo = Worker = slug = lottery-tool。
// 頁面、抽法分頁、訊息檔的分工寫在 workspace 的 docs/projects/lottery-tool/build-plan.md。欄位說明見 workspace 的 templates/tool/src/tool.config.mjs。
import { HOME_MODES, MODES, DEFAULT_MODE, modeIds } from './features/modes/modes.mjs'
import { TOOL_BRAND } from './components/brand.mjs'

// 首頁 /lottery-tool/ 是工具本身（名單抽獎、號碼 1 到 N 用 #hash 切換），不是入口頁（站長 2026-12-02）。
// 轉盤只有繁中；分組、座位繁中與英文都有（站長 2026-12-02「全部做、一起上」「也做繁中換座位」）。
// 留言抽獎原本是首頁的 #comments，站長 2026-12-03「這個也用獨立路由」改成子頁 comments/（只有繁中）。它用首頁同一套抽獎
// （獎項、選項、開獎台、投影、得獎名單），那些字只寫在 messages/home：messagesFrom 讓這頁的訊息也帶上首頁的這幾個最上層命名空間
// （這支工具加的頁面選項，scripts/i18n/plan.mjs），不在兩個檔各寫一份。
// title 一律不接站名（站長 2026-12-02「卡斯伯工具可以省略」，Neon 定的 7 頁都不接）：siteNameInTitle: false 是這支工具加的頁面選項，
// 那一頁每個語系都不接（範本的繁中會一律接「｜卡斯伯工具」），title 就是 meta.title 原樣；brandInTitle 跟著是 false。
// 字串的正本是 workspace 的 docs/research/2026-12-01-lottery-tool/copy/title/final.json；規則在 scripts/i18n/plan.mjs 的 titleHasSiteName（audit J12 用同一個）。
// 日文（站長 2026-12-24「都做」，2027-01-20 之後上線，看板卡 ezhUiuak）只開首頁與轉盤兩頁，其他頁明列語系。範圍、不做的、放棄條件在
// workspace 的 docs/research/2026-12-24-next-tools/top3-casper.md 第 3 題；文案是 Neon 照日本的場面直接寫，不從繁中翻，
// 紀錄在 docs/projects/lottery-tool/ja-2026-12-24/。adsOff：['ja'] 是新頁先不放廣告，有 10 次 Google 點擊再拿掉。
// 頁首不放這支工具的頁（nav: false）：工具卡最上面的「抽法」分頁列負責切換，頁尾「這支工具」照樣列全部的頁。
const pages = [
  { id: 'home', path: '', component: './pages/HomePage.vue', type: 'tool', schema: 'WebApplication',
    locales: '*', siteNameInTitle: false, brandInTitle: false, nav: false, indexing: 'index', demo: false, adsOff: ['ja'] },
  // 轉盤 2026-12-10 加開 en（站長「英文版也需要轉盤，整個文字都由 Neon 撰寫」，workspace copy/r1210-wheel/）
  { id: 'wheel', path: 'wheel/', component: './pages/WheelPage.vue', type: 'tool', schema: 'WebPage',
    locales: '*', siteNameInTitle: false, brandInTitle: false, nav: false, indexing: 'index', demo: false, adsOff: ['ja'] },
  // 是非轉盤 2026-12-23（待確認 Q17「兩種轉盤照做」、同意書 0027）：主力是美國的 yes or no wheel。放這裡不放工具箱，轉盤只養一份；
  // 每一頁都要有根語系的版本（J31），所以繁中（轉盤要不要）一起開。
  // ads: false：新頁先不放廣告，有 10 次 Google 點擊再拿掉這個設定（工作台原則 review-new-page）
  { id: 'yesno', path: 'yes-or-no-wheel/', component: './pages/YesNoPage.vue', type: 'tool', schema: 'WebPage',
    locales: ['en', 'zh-tw'], siteNameInTitle: false, brandInTitle: false, nav: false, indexing: 'index', demo: false, ads: false },
  { id: 'teams', path: 'teams/', component: './pages/TeamsPage.vue', type: 'tool', schema: 'WebPage',
    locales: ['en', 'zh-tw'], siteNameInTitle: false, brandInTitle: false, nav: false, indexing: 'index', demo: false },
  { id: 'seats', path: 'seats/', component: './pages/SeatsPage.vue', type: 'tool', schema: 'WebPage',
    locales: ['en', 'zh-tw'], siteNameInTitle: false, brandInTitle: false, nav: false, indexing: 'index', demo: false },
  { id: 'comments', path: 'comments/', component: './pages/CommentsPage.vue', type: 'tool', schema: 'WebPage',
    locales: ['zh-tw'], siteNameInTitle: false, brandInTitle: false, nav: false, indexing: 'index', demo: false,
    messagesFrom: { page: 'home', keys: ['prizes', 'draw', 'results', 'host', 'projector', 'session'] } },
]
/** 這個語系有哪些頁（locales 是 '*' 或語系陣列） */
const pagesIn = (code) => pages.filter((p) => p.locales === '*' || p.locales.includes(code)).map((p) => p.id)
/** 首頁名單抽獎以外的同頁模式（號碼）：messages/home 裡同名的前綴只在有開這個模式的語系寫（HOME_MODES） */
const homeOnlyModes = MODES.filter((m) => m.hash && m.id !== DEFAULT_MODE)
  .map((m) => ({ file: 'home', prefix: m.id, locales: Object.keys(HOME_MODES).filter((c) => HOME_MODES[c].includes(m.id)) }))

export default {
  slug: 'lottery-tool',
  // 這支工具自己的品牌（站長 2026-12-03「Logo 也幫我換下，站名直接叫做抽獎大師」）：正本是 components/brand.mjs 的 TOOL_BRAND，
  // null 時頁首、分頁圖示、404 的 title 尾巴照全站。站名是各語系訊息檔的 tool.name
  toolBrand: TOOL_BRAND,
  // 'skeleton'：全部 noindex、不寫 sitemap；'live'：正式。唯一的上線開關；本機看未審語系用 CS_STAGE=preview。
  // 這個網址有排名：Workers Builds 第一次部署 main 時就要是 live、文案已蓋章（0025），skeleton 只在本機
  // 站長 2026-12-03「全部蓋章，可上」：改 live
  stage: 'live',
  sourceLocale: 'zh-tw',
  rootLocale: 'zh-tw',
  xDefaultLocale: 'en',
  locales: ['en', 'zh-tw', 'ja'],
  previewLocales: [],
  // ai-cross：AI 交叉審的章（workspace 決策 0027），紀錄的 ai 欄寫起稿與審稿的兩家；隱私權、條款、授權頁不能蓋
  reviewers: {
    'zh-tw': [{ id: 'casper', native: true }, { id: 'ai-cross', native: false }],
    en: [{ id: 'casper', native: false }, { id: 'ai-cross', native: false }],
    ja: [{ id: 'casper', native: false }, { id: 'ai-cross', native: false }],
  },
  i18nWaivers: [],
  retired: [],
  // 依語系對齊的 key（scripts/i18n/check.mjs 的 perLocaleRules）：messages/tool 的 modes.*（抽法分頁的字）與 cards.*（頁尾前
  // 「其他抽籤工具」的一句）各語系只寫自己有的抽法與頁；messages/home 的 numbers.* 只有開了那個模式的語系寫
  perLocaleKeys: [
    { file: 'tool', prefix: 'modes', keys: (code) => ['label', ...modeIds(code, pagesIn(code))] },
    { file: 'tool', prefix: 'cards', keys: (code) => pagesIn(code) },
    ...homeOnlyModes,
    // 首頁「尾牙、春酒多獎項怎麼抽？」那段連到部落格的尾牙抽獎文章（只有繁中，站長 2026-12-06）：en 不寫這個字，HomePage 用 has() 判斷
    { file: 'home', prefix: 'sections.party.blog', locales: ['zh-tw'] },
    // 轉盤頁的「罰ゲーム・席決め・順番決め」只有日文有：日本人拿轉盤做的事跟繁中不一樣
    { file: 'wheel', prefix: 'sections.scenes', keys: (code) => (code === 'ja' ? ['h2', 'body.0', 'body.1'] : []) },
  ],
  // 全站工具清單的卡片（tool-card.json）：設計稿的工具卡是轉著獎品轉盤的小幽靈 s-spot3。
  // keywords：2026-12-03 Neon 定案（docs/research/2026-12-01-lottery-tool/copy/r1203-naming/final.json 的 tool:card.keywords，
  // 帶進留言抽獎支援的三個平台與座位表產生器；最多 8 個），站長 2026-12-03「全部蓋章，可上」
  card: {
    ghost: 'spot3',
    keywords: ['抽獎工具', '抽籤', '轉盤', '隨機分組', '座位表產生器', 'IG留言抽獎', 'FB留言抽獎', 'Threads（脆）抽獎'],
    listed: true,
  },
  pages,
}
