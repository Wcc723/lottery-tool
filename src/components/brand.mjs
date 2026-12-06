// 小幽靈插圖、工具畫面的角色（MASCOT）與分享圖（shared/brand/ghost/README.md）。圖檔一律由 img.casper.tw 提供，各工具引用網址，不複製圖檔
// （MASCOT 上線前的暫時例外見下面）。
// 快取是一年 immutable，要換圖就換檔名，這裡跟著改。圖裡不放文字，alt 依用途：裝飾用的給空字串。
// 抽獎大師的用法照設計稿（workspace 的 lottery-design-brief）：每隻都要有用途，只放在白、淺灰、藍 50 這類淺底；
// 深色投影畫面要放的話，墊一塊淺色圓底再放
// nav.mjs 只用標準 JavaScript（只 import 同資料夾的 site.mjs），Node（plan 經 tool.config.mjs 讀這份）與 Vite 都能 import
import { SHELL_LOGO } from '../shared/shell/nav.mjs'

const GHOST_BASE = 'https://img.casper.tw/brand/ghost'

// 工具畫面裡的 spin、cheer、think 改用下面的 MASCOT（2026-12-03）；全站工具清單的卡片照舊是轉著轉盤的小幽靈（tool.config.mjs 的 card.ghost: 'spot3'）
export const GHOST = {
  // 404：睡覺
  notFound: { src: `${GHOST_BASE}/s-pose3.webp`, width: 340, height: 340 },
}

// 工具畫面裡的角色：抽獎大師專屬的 Q 版女主持人（站長 2026-12-06「抽獎角色換成女性好了」，6 版候選裡選了 D；
// 取代 12-03 第二輪的白色小精靈），深棕高馬尾、藍色西裝外套（#0D6EFD）、藍緞帶繫著金獎牌、拿麥克風，圖裡沒有字。
// spin 一手拿麥克風、一手扶著轉盤；cheer 一手舉高、一手拿麥克風、兩顆黃星星（就是候選 D 那張）；think 手指托下巴、
// 另一手垂著拿麥克風、旁邊一個空的想法泡泡。檔名加 host- 前綴，跟白色小精靈的 spin、cheer、think 分開（換圖就換檔名）。
// 340 × 340 透明 WebP，角色連道具約佔畫布 90%；只放淺底，深底墊淺色圓底（投影的 .lt-pj__mascot 縮到 82%）。
// 404、分享圖、全站工具清單的卡片（tool.config.mjs 的 card.ghost）照舊用上面的全站小幽靈。
// 圖在 img.casper.tw/brand/lottery-mascot/（站長 2026-12-06 看過三個姿勢「可以，照這樣上」後由 agent 上傳，不覆蓋、不刪除既有物件）。
// 12-03 到 12-06 白色小精靈放在 repo 的 public/brand/mascot/，那時沒有上傳 img.casper.tw，換成這隻時一起刪掉
const MASCOT_BASE = 'https://img.casper.tw/brand/lottery-mascot'

export const MASCOT = {
  // 轉盤旁邊揮手、期待（投影的等待畫面、揭曉動畫進行中）
  spin: { src: `${MASCOT_BASE}/host-spin.webp`, width: 340, height: 340 },
  // 歡呼：抽出得獎者、揭曉
  cheer: { src: `${MASCOT_BASE}/host-cheer.webp`, width: 340, height: 340 },
  // 思考：空狀態、還沒有名單
  think: { src: `${MASCOT_BASE}/host-think.webp`, width: 340, height: 340 },
}

/** @typedef {{ logo: string, favicon?: string, appleTouchIcon?: string }} ToolBrandConfig */

/**
 * 這支工具自己的品牌（站長 2026-12-03 第二輪「Logo 也幫我換下，站名直接叫做抽獎大師」），做法照背景音樂站（casper-free-music 的 TOOL_BRAND）。
 * null：頁首、分頁圖示、404 的 title 尾巴都照全站，跟沒有這個設定時逐字相同。有值時：
 *   站名：不寫在這裡，是各語系訊息檔的 tool.name（zh-tw「抽獎大師」，en 是英文的工具名），一律是頁面的語言，不標 lang
 *   logo：頁首字標的圖（正方形，顯示 36px，給 72 × 72 以上）
 *   favicon：分頁圖示（正方形 PNG，至少 48 × 48）；不給照全站的 FAVICON_URL
 *   appleTouchIcon：加到主畫面的圖示（180 × 180 PNG）；不給就不輸出
 * 頁首：components/ToolLayout.vue 用 toolBrandFor() 傳給 SiteHeader 的 toolBrand（shared/shell/README.md「工具自己的品牌」）：字標換成
 * logo 與站名、連這個語系的工具首頁，下一行小字連回全站首頁；404 的 compact 頁首一樣。頁尾不傳，照舊是全站品牌。
 * head：tool.config.mjs 的 toolBrand 指到這裡，plan 從 config 讀：分頁圖示算進 entry 的 favicon、appleTouchIcon（scripts/head/inject.mjs 輸出），
 * 404 的 title 尾巴換成工具名（scripts/i18n/plan.mjs 的 notFoundTitle()，audit J24 用同一支）。各頁的 title 本來就不接站名
 * （siteNameInTitle: false），J12 照舊。og:site_name、JSON-LD、頁尾署名、分享圖照舊是全站（背景音樂站也是這樣）；
 * Google 搜尋結果的網站名稱與網站圖示以主機名稱為單位，照舊是卡斯伯工具。
 * 圖（站長 2026-12-06「抽獎大師的 Logo 還是用深色的小精靈」）：logo 改回全站頁首的灰藍小幽靈，直接用共用外殼的 SHELL_LOGO.src
 * （shared/shell/nav.mjs，img.casper.tw/brand/ghost/s-logo.webp），全站換圖時跟著換。不給 favicon、appleTouchIcon：
 * 分頁圖示回到全站的 FAVICON_URL（shared/shell/site.mjs），不輸出 apple-touch-icon，跟其他工具一樣。站名「抽獎大師」（en「Random Draw」）照舊。
 * 12-03 第二輪的白色小精靈 logo 與藍底分頁圖示（public/brand/ 的 logo-128.webp 等 6 個檔）2026-12-06 刪掉，不再上傳 img.casper.tw。
 * @type {ToolBrandConfig | null}
 */
export const TOOL_BRAND = {
  logo: SHELL_LOGO.src,
}

/**
 * 頁首的 toolBrand（SiteHeader 的 prop）：TOOL_BRAND 是 null 或沒有站名時回 null，頁首照舊是全站字標
 * @param {string} label 這個語系的工具名（訊息檔 tool.name）
 * @param {string} homeUrl 這個語系的工具首頁（plan entry 的 homeUrl）
 * @param {ToolBrandConfig | null} [brand]
 * @returns {{ label: string, lang: null, logo: string, href: string } | null}
 */
export function toolBrandFor(label, homeUrl, brand = TOOL_BRAND) {
  return brand && label ? { label, lang: null, logo: brand.logo, href: homeUrl } : null
}

// 分享圖：各語系共用、圖裡沒有文字（多語版型規格 C.5）。先指向 img.casper.tw 上現成的 Hero 圖（960 × 894，不是 1.91:1），
// 各頁 meta.ogImageAlt 描述的就是這張。待辦：做一張抽獎大師的 1200 × 630 分享圖上傳到 img.casper.tw，再改這裡與 scripts/i18n/plan.mjs 的 OG_IMAGE
export const OG_DEFAULT_IMAGE = { src: `${GHOST_BASE}/s-hero.webp`, width: 960, height: 894 }
