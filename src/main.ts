// 進入點（多語版型規格 B.5）。routes 由 scripts/vite/cs-i18n-plugin.mjs 依 plan 產生，只含這次建置有發布的頁。
// 第四個參數：
//   useHead: false   不建立 unhead。開著的話 SSR 會在 onPageRendered 之前把 <html lang> 改成 en；head 一律由 injectHead 寫
//   hydration: true  用 createSSRApp 接手預渲染的 HTML；vite-ssg 預設是整個重畫，會藏住 hydration mismatch
import { ViteSSG } from 'vite-ssg'
import { routes } from 'virtual:cs-routes'
import App from './App.vue'
import { installI18n } from './i18n'
import './styles/main.css'

export const createApp = ViteSSG(
  App,
  // router 的 base 一定要明寫，路由的 path 本身不帶 slug
  { routes, base: import.meta.env.BASE_URL },
  (ctx) => installI18n(ctx),
  { useHead: false, hydration: true },
)
