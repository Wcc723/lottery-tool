// 建置設定（多語版型規格 B.5）。plan 是路由、head、sitemap、audit 共用的唯一來源，plan 有錯就直接讓建置失敗。
// 日期一律在 plan 裡用明寫 timeZone 的 formatDate 格式化；TZ 只是保險。
process.env.TZ = 'UTC'

import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'
import config from './src/tool.config.mjs'
import { buildPlan } from './scripts/i18n/plan.mjs'
import { injectHead } from './scripts/head/inject.mjs'
import { csI18nPlugin, pageChunkHref } from './scripts/vite/cs-i18n-plugin.mjs'

const root = fileURLToPath(new URL('.', import.meta.url))
const base = `/${config.slug}/`
const plan = buildPlan(config)

// vite-ssg 會載入這份設定三次（client、server、預渲染），警告只印一次
if (!process.env.CS_PLAN_LOGGED) {
  process.env.CS_PLAN_LOGGED = '1'
  console.log(`[cs-i18n] stage=${plan.stage}，產生 ${plan.entries.length} 頁、${plan.notFound.length} 個 404`)
  for (const w of plan.warnings) console.warn(`[cs-i18n] 警告：${w}`)
}
if (plan.errors.length) throw new Error(`tool.config.mjs 與訊息檔有 ${plan.errors.length} 個問題：\n- ${plan.errors.join('\n- ')}`)

export default defineConfig({
  base,
  // dist 的檔案路徑跟線上網址一一對齊；wrangler.jsonc 的 assets.directory 維持 ./dist
  // 程式檔放 assets/r2/：2026-12-24 以前的 404 帶一年快取，已經記住壞檔的瀏覽器要換網址才救得回來；改快取規則時才需要再換
  // cssTarget：Vite 預設只顧到 Safari 16.4，會把 (max-width: 639px) 縮寫成 (width<=639px)。16.3 以前不認得，整段 @media 不成立，
  // 手機看到的是電腦版（首頁三個分頁的內容全部排出來）。其他瀏覽器照 Vite 的預設。產物由稽核 J37 擋
  build: { outDir: `dist/${config.slug}`, assetsDir: 'assets/r2', cssTarget: ['chrome111', 'edge111', 'firefox114', 'safari15.4', 'ios15.4'] },
  plugins: [vue(), csI18nPlugin(plan, config, { rebuild: () => buildPlan(config) })],
  ssgOptions: {
    // /about 寫成 about/index.html，canonical 才能帶尾斜線
    dirStyle: 'nested',
    formatting: 'none',
    // 明列，產物跟 plan 一一對應；萬用 404 路由只給 dev 用
    includedRoutes: () => plan.routePaths,
    // head 只有這一個入口：改寫 <html> 開頭標籤並注入完整 head（C.1）
    onPageRendered: (route, html) => {
      const entry = plan.byRoute[route]
      if (!entry) throw new Error(`plan 沒有這條路由：${route}`)
      return injectHead(html, entry, { preload: pageChunkHref(root, base, entry) })
    },
  },
})
