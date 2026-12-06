// GA4 自訂事件（workspace 的 docs/architecture/analytics-events.md「加事件的規則」，Project 卡 ezhOR9H0）。
// GA 只在 www.casper.tw 載入（shared/shell/analytics.mjs），本機與 preview 沒有 window.gtag，這裡就什麼都不送；
// 送的時候包 try/catch，量測失敗不影響抽獎。SSR 與模組頂層不碰 window：只在呼叫時看。
//
// 參數只放程式自己的值（抽法的 mode 名稱），名單、獎項、帳號、檔名一律不送（AGENTS.md：GA 會記網址，資料只在瀏覽器）。
// 不另帶語系（gtag config 已經帶 page_locale），哪一頁用 pagePath 分。src/core/track.test.mjs。
//
//   lottery_spin        轉盤真的開始轉（features/wheel/use-wheel.ts 的 spin，含「拿掉再轉」；正在轉、沒有項目、全部送完時不送）
//   teams_split         分組成功（features/teams/TeamsTool.vue 的 start；名單空的、條件不合時不送）
//   lottery_export_csv  轉盤紀錄匯出 CSV（features/wheel/use-wheel.ts 的 exportCsv；沒有紀錄時不送）
//   lottery_draw        開獎抽出得獎者（features/lottery/use-session.ts 的 drawNext；主持台、投影、手機底部列都經過它，
//                       沒抽出人時不送）。首頁的名單、號碼兩個模式是 #hash 分的，pagePath 分不出來，所以帶 trigger：
//                       值是這場開獎自己的 mode（ev.mode），不是網址現在的 #hash；舊存檔沒有 mode 才退回目前分頁。
//                       參數名不能叫 source：GA4 會把名為 source、medium、campaign、term、content 的事件參數當成流量來源，
//                       12-04 起把工作階段來源蓋成 list、numbers、comments（2026-12-06 改名）

/** @typedef {'lottery_spin' | 'teams_split' | 'lottery_export_csv'} PlainEvent 不帶參數的事件 */
/** @typedef {'list' | 'numbers' | 'comments'} DrawSource lottery_draw 的 trigger：這場開獎的 mode（ev.mode） */

/** 不帶參數的事件 */
export const PLAIN_EVENTS = /** @type {const} */ (['lottery_spin', 'teams_split', 'lottery_export_csv'])
/** lottery_draw 的 trigger 只收這幾個值（draw.mjs 的 DrawMode；還原的存檔只檢查是不是字串），其他的不帶 trigger */
export const DRAW_SOURCES = /** @type {const} */ (['list', 'numbers', 'comments'])

/**
 * 有 window.gtag 才送，丟例外就吞掉
 * @param {string} name
 * @param {Record<string, string | number>} params
 */
export function send(name, params) {
  if (typeof window === 'undefined') return
  const gtag = /** @type {{ gtag?: unknown }} */ (window).gtag
  if (typeof gtag !== 'function') return
  try {
    gtag('event', name, params)
  } catch {
    // 量測失敗不影響抽獎
  }
}

/**
 * 不帶參數的事件
 * @param {PlainEvent} name
 */
export function track(name) {
  if (!PLAIN_EVENTS.includes(name)) return
  send(name, {})
}

/**
 * 開獎抽出得獎者（每抽出一次送一次）
 * @param {DrawSource} source 送成 trigger 參數
 */
export function trackDraw(source) {
  send('lottery_draw', DRAW_SOURCES.includes(source) ? { trigger: source } : {})
}
