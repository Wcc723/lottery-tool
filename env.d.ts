/// <reference types="vite/client" />
// 虛擬模組的型別（scripts/vite/cs-i18n-plugin.mjs 提供）與 .vue 單檔元件
declare module '*.vue' {
  import type { DefineComponent } from 'vue'
  const component: DefineComponent<Record<string, unknown>, Record<string, unknown>, unknown>
  export default component
}

declare module 'virtual:cs-routes' {
  import type { RouteRecordRaw } from 'vue-router'
  /** 只含這次建置有產生的「頁 × 語系」與 404，加上 dev 用的萬用 404 路由 */
  export const routes: RouteRecordRaw[]
}

declare module 'virtual:cs-page/*' {
  /** 一個「頁 × 語系」的資料，$meta 已拿掉；完整型別是 src/i18n/index.ts 的 PagePayload（元件一律經 useI18n() 讀） */
  const payload: { messages: Record<string, unknown>; tool: Record<string, unknown>; shell: Record<string, string>; entry: Record<string, unknown> }
  export default payload
}
