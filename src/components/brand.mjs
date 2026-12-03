// 小幽靈插圖、工具畫面的角色（MASCOT）與分享圖（shared/brand/ghost/README.md）。圖檔一律由 img.casper.tw 提供，各工具引用網址，不複製圖檔
// （MASCOT 上線前的暫時例外見下面）。
// 快取是一年 immutable，要換圖就換檔名，這裡跟著改。圖裡不放文字，alt 依用途：裝飾用的給空字串。
// 抽獎大師的用法照設計稿（workspace 的 lottery-design-brief）：每隻都要有用途，只放在白、淺灰、藍 50 這類淺底；
// 深色投影畫面要放的話，墊一塊淺色圓底再放
const GHOST_BASE = 'https://img.casper.tw/brand/ghost'

// 工具畫面裡的 spin、cheer、think 改用下面的 MASCOT（2026-12-03）；全站工具清單的卡片照舊是轉著轉盤的小幽靈（tool.config.mjs 的 card.ghost: 'spot3'）
export const GHOST = {
  // 404：睡覺
  notFound: { src: `${GHOST_BASE}/s-pose3.webp`, width: 340, height: 340 },
}

// 工具畫面裡的角色：抽獎大師專屬的白色小精靈（2026-12-03 第二輪，取代同一天第一輪的禮物盒），臉照全站小幽靈的畫法，
// 胸前一條藍緞帶（#0D6EFD）繫著金獎牌，跟頁首 logo 同一隻，圖裡沒有字。spin 一手揮、一手扶著轉盤；cheer 雙手舉高、兩顆黃星星；
// think 手托下巴、旁邊一個空的想法泡泡。340 × 340 透明 WebP，角色約佔畫布 90%；只放淺底，深底墊淺色圓底（投影的 .lt-pj__mascot 縮到 82%）。
// 404、分享圖、全站工具清單的卡片（tool.config.mjs 的 card.ghost）照舊用上面的全站小幽靈。
// 待辦（上線前）：現在先放在 public/brand/mascot/ 給本機預覽。站長認可角色後上傳到 img.casper.tw，agent 可以代傳（新的物件 key，
// 例如 brand/lottery-mascot/<名稱>.webp，不覆蓋、不刪除既有物件），這裡改成那個網址，再刪掉 public/brand/mascot/
// Node（scripts/i18n/plan.mjs 讀 OG_DEFAULT_IMAGE）沒有 import.meta.env，用不到 MASCOT，給根路徑就好；Vite 建置時是 base（/lottery-tool/）
const MASCOT_BASE = `${import.meta.env ? import.meta.env.BASE_URL : '/'}brand/mascot`

export const MASCOT = {
  // 轉盤旁邊揮手、期待（投影的等待畫面、揭曉動畫進行中）
  spin: { src: `${MASCOT_BASE}/spin.webp`, width: 340, height: 340 },
  // 歡呼：抽出得獎者、揭曉
  cheer: { src: `${MASCOT_BASE}/cheer.webp`, width: 340, height: 340 },
  // 思考：空狀態、還沒有名單
  think: { src: `${MASCOT_BASE}/think.webp`, width: 340, height: 340 },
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
 * 圖：白色小精靈胸前一條藍緞帶繫著金獎牌，藍底 #0D6EFD（2026-12-03 生圖；透明圓角方塊的 logo、不透明滿版藍底的分頁圖示）。
 * 待辦（上線前）：現在先放在 public/brand/ 給本機預覽。站長認可後上傳到 img.casper.tw，agent 可以代傳（新的物件 key，
 * 例如 brand/lottery-tool/<名稱>，不覆蓋、不刪除既有物件，做法在 workspace 的 docs/architecture/deploy.md），這裡改成那個網址，
 * 再刪掉 public/brand/ 的這幾個檔。public/brand/ 另外有 logo-256.webp、favicon-48.png、favicon.ico（同一套圖的其他尺寸），頁面沒有引用，
 * 上傳時一起決定要不要留。路徑寫完整的 /lottery-tool/…：plan（Node）也讀這份，沒有 import.meta.env
 * @type {ToolBrandConfig | null}
 */
export const TOOL_BRAND = {
  logo: '/lottery-tool/brand/logo-128.webp',
  favicon: '/lottery-tool/brand/favicon-144.png',
  appleTouchIcon: '/lottery-tool/brand/apple-touch-icon-180.png',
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
