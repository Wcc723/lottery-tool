# lottery-tool：抽獎大師（由 workspace 的 templates/tool 建立）

**先讀 workspace 的 `AGENTS.md`**（`../../AGENTS.md`）：鐵則、文案規則、只有站長能做的事都在那裡。Claude Code 會往上載入，Codex 不會。規格正本是多語版型規格（B、C、D、E、I、J 節），這份只寫在這個 repo 裡工作要知道的事。

## 這支工具

- 決策正本是 workspace 的 `docs/decisions/0025`：新版原地取代 2024 年的舊版 `/lottery-tool/`（這個網址有排名），不開 `/lucky-draw/`、不轉址。name = repo = Worker = slug = `lottery-tool`（2026-11-11 前就有的 repo，不加 `casper-` 前綴）。
- **分支**：新版在 `main` 開發。`master` 是舊版與它的 GitHub Pages，留著當回退：永遠不 push、不刪、不改。站長刪掉兩條 route，Pages 就接回去。
- **第一次部署就是正式版**：Workers Builds 接上 `main` 的那一刻，route 就接走有排名的網址。所以 skeleton 只在本機，push `main` 前 `stage` 要是 `live`、文案都蓋過章。push 與上線日只由站長決定。
- **給各功能的合約**（檔案分工、純邏輯放哪、狀態與 localStorage、假資料、投影、CSV、列印、廣告、測試）在 workspace 的 `docs/projects/lottery-tool/build-plan.md`，動手前先讀。
- 抽法選單（名單抽獎、號碼 1 到 N、轉盤、要不要、數字抽籤、分組、排座位、留言抽獎；en 是 Name Draw、Number Draw、Wheel Spinner、Yes or No、Number Wheel、Random Groups、Seating Chart）在工具框框上方，是獨立的一列（站長 2026-12-03），唯一來源是 `src/features/modes/modes.mjs`。首頁的 `#list`、`#numbers` 在 SSR 一律畫名單抽獎，hydration 之後才套用 hash（`use-mode-hash.ts`）。留言抽獎是只有 zh-tw 的子頁 `/lottery-tool/comments/`（站長 2026-12-03「這個也用獨立路由」），舊網址 `#comments` 由首頁掛載後轉過去。
- 資料只在瀏覽器：localStorage 的 key 一律 `cs-lottery-tool-` 開頭，掛載後一律自動保存（站長 2026-12-03），「儲存」可以存多份各自命名（`cs-lottery-tool-<頁>-saves`），「清除進度」刪掉自動保存並回到一開始；讀寫都包 try/catch，被擋時照常能用。永遠不讀舊版的 `lotteryItems`（站長 2026-12-02「不需要管舊版的資料」）。名單、獎項、帳號都不放進網址（GA 會記網址）。
- 頁首用這支工具自己的品牌（站長 2026-12-03「Logo 也幫我換下，站名直接叫做抽獎大師」）：`src/components/brand.mjs` 的 `TOOL_BRAND`，`tool.config.mjs` 的 `toolBrand` 指過去，`ToolLayout.vue` 傳給共用頁首，站名是各語系的 `tool.name`。logo 是全站頁首的灰藍小幽靈（`SHELL_LOGO.src`），分頁圖示照全站的 `FAVICON_URL`（站長 2026-12-06「抽獎大師的 Logo 還是用深色的小精靈」）。工具畫面的角色是抽獎大師專屬的 Q 版女主持人（`MASCOT`，站長 2026-12-06 從 6 版候選選了 D，取代白色小精靈）。角色圖在 `https://img.casper.tw/brand/lottery-mascot/`（`host-spin.webp`、`host-cheer.webp`、`host-think.webp`，build-plan.md 第 5 節）。
- 範例資料一看就是假的（站長 2026-12-02）：繁中「用戶 A、用戶 B」，en「User A」「Student A」，留言帳號 `@user_a`。細節在 build-plan.md。
- 文案：草稿來自原型，之後由 Neon 各語系分開重寫、站長蓋章。title、description、H1、分頁標籤與工具名是 Neon 定的，照抄、不再改；正本在 workspace 的 `docs/research/2026-12-01-lottery-tool/copy/`：繁中是 `title/final.json`（12-02），座位頁與兩個分頁名由 `r1203-naming/final.json` 取代，留言抽獎頁看 `r1203b-polish/`。英文 4 個訊息檔全部由 Neon 依美國 SERP 從頭寫（站長 2026-12-03「不要使用翻譯的方式」，工具名 Random Draw），正本 `r1203-en/final.json`；英文改字也交給 Neon，不從繁中翻。最新的一份是 `r1203c-projector/changes.json`（2026-12-03 第三輪，站長問「投影好像不是重點，這個量很高嗎？」後選「用 A」，投影不再當賣點）：繁中主頁 title「免費線上抽獎工具：隨機抽籤不重複、名單不上雲端｜抽獎大師」、分組 title「隨機分組工具｜線上分組抽籤、指定分開與同組」（站長核可），連同繁中主頁 description，主頁、分組、留言抽獎的導語，英文主頁 description 與導語、分組 description 共 9 條，以這份的 `after` 為準，取代前面幾份的同一個 key；不要改回有投影的舊 title。
- **title 不接站名**：`tool.config.mjs` 的頁面選項 `siteNameInTitle: false`（這支工具加的，範本沒有）讓那一頁每個語系都不接「｜卡斯伯工具」或 ` | Casper's Sidekick`，title 就是 `meta.title` 原樣；5 頁都設了（站長 2026-12-02「卡斯伯工具可以省略」）。設 false 時 `brandInTitle` 也要是 false（`validateConfig` 擋）。規則只有一份：`scripts/i18n/plan.mjs` 的 `titleHasSiteName()`，plan 算 title 與 audit J12（`scripts/audit/head-checks.mjs`）都用它。`src/shared/` 的 `titleWithBrand` 沒改。
- **新頁先不放廣告**：頁面選項 `ads: false`（這支工具加的，範本沒有）讓那一頁每個語系都不載 AdSense loader，收錄照舊。是非轉盤 `yes-or-no-wheel/`（2026-12-23）設了，有 10 次 Google 點擊再拿掉。
- **是非轉盤**跟轉盤共用 `WheelStage.vue`（`stage-store.ts` 的 provide／inject），純邏輯在 `src/features/wheel/yesno.mjs`；改 `WheelStage` 要兩頁的 e2e（`wheel`、`yesno`）都跑。
- **數字抽籤與數字轉盤**（頁面 id `numpick`，`/lottery-tool/numbers/` 與 `/lottery-tool/en/numbers/`，只有 zh-tw 與 en）：同一頁兩個畫面，zh-tw 先開號碼、en 先開轉盤，其他沒差。純邏輯在 `src/features/numbers/numbers.mjs`，扇形與指針用 `src/features/wheel/` 現成的（`WheelSectors.vue`、`wheel.mjs`），號碼滾動用 `RevealReel.vue`，亂數用 `lib/rng.mjs`；改到這幾個要多跑 `numbers` 的 e2e。跟首頁分工：首頁留「線上抽號碼不重複、線上抽號碼」，這頁的 title、description、h1、h2 不寫「線上抽號碼」，title 不寫「抽號碼」（workspace 的 `docs/projects/lottery-tool/numbers-2026-12-24/keyword-split.md`）。第一版不做範圍分頁、公式、分享連結。也是 `ads: false`，有 10 次 Google 點擊再拿掉。存檔不用 `usePersist` 的 watch：每個動作先讀最新的存檔、改、馬上寫，其他時候都不寫，同一頁開兩個分頁才不會抽到同一個號碼（`use-numbers.ts` 的 `sync`、`save`）。
- `npm test` 與 prebuild 的 `node --test` 帶 `--test-concurrency=1`：範本的 audit 測試很吃記憶體（`links-checks.test.mjs` 單檔約 1.7 GB），平行跑會到 7 GB 以上。站長同時在用這台電腦，重的指令一次跑一個、不開背景。

| 位置 | 內容 |
|---|---|
| `src/pages/` | `HomePage`（抽獎，名單與號碼兩個同頁模式）、`CommentsPage`（留言抽獎，只有 zh-tw，用首頁同一套抽獎）、`WheelPage`、`TeamsPage`、`SeatsPage`：`PageHero`、`ToolCard`（抽法分頁列加工具本體）、`Sections`、`MoreTools` |
| `src/features/<功能>/` | 那個功能的元件、composable（`use-*.ts`）與純邏輯（`.mjs` 加同名 `.test.mjs`），功能之間不互相 import；共用的放 `src/lib/` |
| `src/lib/` | 跨功能的純邏輯（亂數、名單解析、抽獎引擎、CSV，從原型移植）；`sample.mjs` 是範例資料的編號（用戶 A、用戶 B…） |
| `src/core/` | 共用的瀏覽器程式：複製（`clipboard.ts`）、下載與 CSV（`download.ts`，加 BOM）、讀名單檔（`text-file.mjs`：UTF-16、UTF-8、Big5）、GA4 事件（`track.mjs`：`lottery_spin`、`teams_split`、`lottery_export_csv`、`lottery_draw`，事件清單在 workspace 的 `docs/architecture/analytics-events.md`） |
| `src/components/` | 共用元件：`PageHero`、`ToolCard`、`ModeTabs`、`MoreTools`、`SegControl`、`CopyButton`、`TextDropZone`、`StageDialog`（投影與攤位模式的全畫面 `<dialog>`），加範本的頁框 |
| `src/styles/lottery.css` | 共用的工具卡、分頁列、面板、欄位、單選片、拖放區；各功能自己的樣式寫在 `.vue` 的 `@layer cs.components` |
| `messages/tool/<code>.json` | 每頁都載入的字：`modes`（抽法分頁）、`common`、`file`（匯入與錯誤）、`storage`、`saves`（自動保存與命名存檔）、`sample`（範例名字的樣式）、`cards.<頁>` |
| `messages/<頁>/<code>.json` | 各頁的字；每個功能一個最上層的命名空間（見 build-plan.md），留言抽獎頁的字在 `messages/comments/zh-tw.json`（首頁的抽獎字串經 `tool.config.mjs` 的 `messagesFrom` 帶進來），`numbers.*` 開了號碼模式的語系才有（`tool.config.mjs` 的 `perLocaleKeys`，從 `HOME_MODES` 算） |
| `scripts/e2e/` | 操作測試，`npm run check:e2e`（本機 headless Chrome）；`pages.e2e.mjs` 測 12-02 的 7 頁與抽法分頁列；`biglist-*.e2e.mjs` 是 5,000 人名單的尾牙流程（電腦、投影、手機），`projector-batch.e2e.mjs` 量投影一次抽 2 到 200 位有沒有重疊 |

## 指令

| 指令 | 做什麼 |
|---|---|
| `npm run dev` | 本機開發；head 由 plugin 的 `transformIndexHtml` 用同一個 `injectHead` 寫 |
| `npm run build` | `prebuild`（清 dist、`i18n:check`、`vue-tsc`、`node --test`）→ `vite-ssg build` → `postbuild`（`postbuild.mjs`、`audit.mjs`）。任何一步失敗就停 |
| `npm run build:preview`、`npm run preview` | `CS_STAGE=preview`：連未審語系一起建，本機用 `wrangler dev` 看。不能部署 |
| `npm test` | 單元測試（含 audit 每條檢查、J35 的 src 掃描），一次一個檔；只跑一個功能用 `node --test 'src/features/<功能>/*.test.mjs'`（要引號） |
| `npm run i18n:check`、`npm run i18n:report` | 訊息檔檢查、「頁 × 語系」狀態表 |
| `npm run i18n:stamp` | 審稿蓋章與 rebase（見下面「審稿」） |
| `npm run check:e2e` | 本機用 headless Chrome（靜音、低優先權）實際操作每一頁（`scripts/e2e/*.e2e.mjs`）；先 build 或 build:preview。`node scripts/e2e.mjs <名稱>` 只跑一支，不同支可以同時跑（一次最多 5 支）。改到抽獎、主持台或投影，`biglist`、`projector-batch`、`host`、`lottery` 都要過。Workers Builds 沒有 Chrome，上線前人工跑 |
| `npm run check:layout` | 本機用 headless Chrome（靜音）量 375、768、1024px 的溢出、頁首折行、最小字級、韓文引號後的助詞斷行，並收 console：hydration mismatch、沒接住的例外、console 錯誤都算失敗；先 build。Workers Builds 沒有 Chrome，上線前人工跑 |

部署只走 git：push `main` 觸發 Workers Builds。不跑 `wrangler deploy`。

## stage：唯一的上線開關

`src/tool.config.mjs` 的 `stage` 一個值決定 robots、sitemap、廣告與 audit 跑哪些檢查：

| stage | 產生哪些頁 | robots | sitemap | 廣告 loader |
|---|---|---|---|---|
| `skeleton` | 根語系（草稿也產生）加審過的語系 | 每頁 noindex | 不寫 | 照 `shouldLoadAds`；多語工具未審的頁、`adsense: false` 的語系不載 |
| `live` | 審過的「頁 × 語系」；還有未審的開放語系、外殼字串、法務缺口、示範頁、空的 `SITE_NAME_EN` 就建置失敗並列出原因 | 可收錄頁不 noindex | 剛好列可收錄頁 | 同 skeleton |
| `preview`（只能用 `CS_STAGE=preview`） | `locales` 加 `previewLocales` 有訊息檔的全部 | 每頁 noindex | 不寫 | 一律不載 |

- `CS_STAGE` 只接受 `preview`；skeleton 與 live 只改設定檔，不用環境變數。preview 在 CI（`CI=true`、`WORKERS_CI=1`）會被擋，產物有 `dist/<slug>/.cs-preview` 標記，skeleton、live 的 audit 看到它也失敗。
- 上線那一版只改 `stage: 'live'`，其他東西不跟著改（一次只改一件事）。
- sitemap 只在 live 寫，至少一個網址（sitemaps.org 的 XSD 不收空的 `<urlset>`），J23 依 stage 驗。
- 單語工具把語系放進 `previewLocales` 後，skeleton、live 也照多語處理（B.1：hreflang、`_redirects` 別名、`page_locale`、根語系未審不載廣告），plan 會警告。已上線的單語工具先把根語系審過，再開 `previewLocales`。

## 資料怎麼流

`scripts/i18n/plan.mjs` 的 `buildPlan()` 是唯一來源：路由（`virtual:cs-routes`）、每頁資料（`virtual:cs-page/<page>/<code>`）、head、sitemap、`_headers`、`_redirects`、404、audit 都從它算。

- head 只有一個入口：`vite.config.ts` 的 `onPageRendered` 呼叫 `scripts/head/inject.mjs` 的 `injectHead()`。`src/` 不用 `useHead`。GA4 片段與分頁圖示的正本在 workspace 的 `shared/shell/analytics.mjs`、`site.mjs`。
- 換頁一律一般 `<a href>` 整頁載入：不用 `RouterLink`、`router.push`、`router.replace`，也不自動轉址（J35 在單元測試裡掃）。
- 元件只拿 `useI18n()`（`src/i18n/index.ts`）：`t()` 讀頁面與 tool 訊息檔，`ts()` 讀外殼字串，找不到回 `⟦missing:key⟧`，audit（J13）在產物裡看到就失敗。不做執行期的語系退回。
- `src/shared/` 由 workspace 的 shell-sync 產生，不手改。

## 訊息檔與審稿

- `src/i18n/messages/<page>/<code>.json`，整支工具共用的字串放 `messages/tool/<code>.json`；`$meta` 記審稿紀錄，不會打包上線（J3）。
- 狀態逐 key 從雜湊算：`ok`、`outdated`（原文改了）、`unreviewed`。`factualKeys` 底下的 key 變 outdated 時，要重審、正本審稿人 rebase，或寫有期限的 `i18nWaivers`（最多 30 天）。
- **站長的章 agent 不自己蓋。** `--by casper` 只在站長當次明確指示時代為執行。AI 交叉審過的稿用 AI 的章 `--by ai-cross`（workspace 決策 0027），`--ai` 寫起稿與審稿的兩家，要不同公司（`claude`、`codex`、`gemini`）。隱私權、條款、授權頁擋下來，站長蓋過而且字沒改的 key 不動，AI 也不能 rebase（改蓋那個語系）。AI 的章不算母語審過，頁面不會出現「譯文經母語人士審閱」：

  ```bash
  npm run i18n:stamp -- --page about --locale ja --by ai-cross --ai gemini,codex [--keys a,b] [--updated]
  npm run i18n:stamp -- --page about --locale ja --by <id> [--keys a,b] [--updated]
  npm run i18n:stamp -- --rebase --page about --key sections.how.body.0 --by <正本審稿人> --reason "錯字"
  ```

  外殼字串在 workspace 用 `node shared/shell/i18n/build.mjs --stamp-shell <code> --by <id>`。單語工具一樣要外殼字串審過才能 live。
- 機器翻譯（含 LLM）只能起稿，起稿指示寫「給母語讀者重寫，不是翻譯」。zh-cn 可以用 OpenCC 起稿，一定要人工在地化。
- `nativeReviewer: 'required'` 的語系，章要是 `native: true` 的審稿人蓋的；署名列的「譯文經母語人士審閱」只在不是正本、而且全部紀錄都是母語審稿人時出現（J33）。
- `src/i18n/glossary.json`（可以沒有）：`terms[語系]` 是固定譯法，給審稿人對照；`forbidden` 是 `[{ text, scope: 'title' | 'all', locales: '*' | [語系], reason }]`，`i18n:check` 照原樣比對大小寫，禁語開頭或結尾是拉丁字母時要整個字才算，`scope: 'title'` 只查 `meta.title`。

## 法務與站名

- 不寫任何法務文字（隱私權、Impressum、PIPA）。外語法務頁的網址與站長的豁免、確認紀錄只寫在 workspace 的 `shared/shell/i18n/legal.mjs`，由站長決定；live 的 J29 檢查每個開放語系都滿足。
- `SITE_NAME_EN` 在 P3 之前是空字串：brand 是 en 的語系（en、ja、ko、de、es）站名會退回網域，只能停在 skeleton 或 preview（J30）。

## audit 依賴的 DOM 契約

改頁首、頁尾、麵包屑、署名列時要維持，否則 postbuild 會失敗：

- 頁首 `header [data-cs-lang]` 每個語系一個 `<li>`：目前語系是不連結的 `[aria-current]`；其他是 `<a href hreflang lang>`，退路加 `data-fallback` 和目標語系的 `lang.homeOnly`，preview 才有的語系加 `data-preview`（J18）。這次只列得出一個語系時（骨架期只有根語系）不出選單，頁尾的語言列也不出。
- 麵包屑是 `nav[aria-label=<breadcrumb.label>]` 的 `<li>`，文字逐字等於 BreadcrumbList（J11）。每個語系都從工具名開始（第一層連這個語系的工具首頁），工具首頁沒有麵包屑，不放全站首頁那一層（站長 2026-11-15）。回全站首頁靠頁首：字標的連結看 `tools.json` 的 `siteHomes`（`shared/shell/shell-model.mjs` 的 `foreignSiteHome()`，`0009` M.1 第 3 題），麵包屑不看。
- 每頁有 `<main>`（J15 取樣範圍）；`lang` 跟頁面不同的元素加 `data-foreign`，示範用外語例句加 `data-foreign="example"`（J16）。
- 頁尾有隱私權連結；連到繁中頁的 `<a>` 加 `hreflang="zh-Hant"`，連結字接 `inChinese`（J17、J29）。

## Search Console 分語系看

- 想分語系看收錄，加網址前置字元資源 `https://www.casper.tw/<slug>/<code>/`（同網域不用另外驗證）。
- 成效報表的網頁篩選用「自訂（規則運算式）」時，Search Console 用 RE2：**不支援 lookahead**（`(?!…)`、`(?=…)`）。要看根語系（沒有前綴）的頁，選「不符合規則運算式」，填 `^https://www\.casper\.tw/<slug>/(en|zh-cn|ja|ko|de|es)/`（照這支工具實際開放的語系改）；看某個語系就選「符合」，填 `^https://www\.casper\.tw/<slug>/ja/`。

## 還沒做完、會一直提醒的

- 正方形站徽還沒做：`shared/shell/site.mjs` 的 `FAVICON_URL` 先用部落格現在的圖示，`FAVICON_IS_SQUARE` 是 false，每次 audit 都印提醒。做好後在 workspace 換網址（新的物件 key）、改成 true，再 shell-sync。
- 分享圖：先用 `src/components/brand.mjs` 的 `OG_DEFAULT_IMAGE`（img.casper.tw 的現成圖），`plan.mjs` 的 `OG_IMAGE` 跟著它。
