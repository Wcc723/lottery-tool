// 介面圖示（原型 ns.js 的 ICONS，形狀照 v10 設計稿）：24 × 24 的 viewBox、線條、currentColor、aria-hidden。
// 圖示一律是裝飾，意思由旁邊的字或按鈕的 aria-label 說（字在訊息檔）。純資料與純函式，src/lib/icons.test.mjs。
//
// 在 Vue 裡用 iconShapes 一個一個畫節點（不用 v-html）：
//   <svg v-bind="ICON_SVG_ATTRS" :width="18" :height="18" :stroke-width="iconStroke('copy')">
//     <component :is="s.tag" v-for="(s, i) in iconShapes('copy')" :key="i" v-bind="s.attrs" />
//   </svg>
// 要字串（例如測試、靜態 HTML）用 iconSvg('copy', { size: 16 })。

/** @type {Record<string, string>} 名稱 → svg 裡面的形狀（只有 path、circle、rect，屬性都是常數） */
export const ICONS = {
  list: '<path d="M9 6h11M9 12h11M9 18h11M4.5 6h.01M4.5 12h.01M4.5 18h.01"/>',
  hash: '<path d="M4 9h16M4 15h16M10 3L8 21M16 3l-2 18"/>',
  wheel: '<circle cx="12" cy="13" r="8"/><path d="M12 13V5M12 13l6.9 4M12 13l-6.9 4M10 2h4l-2 3z"/>',
  team: '<circle cx="7.5" cy="8" r="3"/><circle cx="16.5" cy="8" r="3"/><path d="M2 20a5.5 5.5 0 0 1 11 0M11 20a5.5 5.5 0 0 1 11 0"/>',
  chat: '<path d="M4 5h16v11H10l-6 4z"/><path d="M8 9.5h8M8 12.5h5"/>',
  seat: '<rect x="3" y="4" width="7" height="5" rx="1"/><rect x="14" y="4" width="7" height="5" rx="1"/><rect x="3" y="15" width="7" height="5" rx="1"/><rect x="14" y="15" width="7" height="5" rx="1"/>',
  users: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20a6.5 6.5 0 0 1 13 0M16 4.5a3.5 3.5 0 0 1 0 7M18 14a6 6 0 0 1 3.5 6"/>',
  'user-x': '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20a6.5 6.5 0 0 1 13 0M16 8.5l5 5M21 8.5l-5 5"/>',
  copy: '<rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15V5a2 2 0 0 1 2-2h10"/>',
  download: '<path d="M12 4v12M7 11l5 5 5-5M5 20h14"/>',
  upload: '<path d="M12 16V4M7 9l5-5 5 5M5 20h14"/>',
  clipboard: '<rect x="8" y="3" width="8" height="4" rx="1"/><path d="M8 5H6a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2h-2"/>',
  undo: '<path d="M9 14L4 9l5-5"/><path d="M4 9h11a5 5 0 0 1 0 10h-3"/>',
  redo: '<path d="M15 14l5-5-5-5"/><path d="M20 9H9a5 5 0 0 0 0 10h3"/>',
  refresh: '<path d="M20 12a8 8 0 1 1-2.6-5.9L20 8.5"/><path d="M20 3.5v5h-5"/>',
  shuffle: '<path d="M16 3h5v5M4 20L21 3M21 16v5h-5M15 15l6 6M4 4l5 5"/>',
  fullscreen: '<path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/>',
  projector: '<rect x="3" y="4" width="18" height="12" rx="2"/><path d="M8 20h8M12 16v4"/>',
  present: '<rect x="3" y="4" width="18" height="11" rx="1"/><path d="M8 20l4-5 4 5"/>',
  external: '<rect x="3" y="5" width="13" height="13" rx="2"/><path d="M14 3h7v7M21 3l-9 9"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  minus: '<path d="M5 12h14"/>',
  'plus-circle': '<circle cx="12" cy="12" r="9"/><path d="M12 8v8M8 12h8"/>',
  trash: '<path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/>',
  drag: '<path d="M9 6h.01M15 6h.01M9 12h.01M15 12h.01M9 18h.01M15 18h.01"/>',
  close: '<path d="M6 6l12 12M18 6L6 18"/>',
  check: '<path d="M5 12l5 5 9-10"/>',
  'check-circle': '<circle cx="12" cy="12" r="9"/><path d="M8 12.5l2.7 2.7L16 9.8"/>',
  play: '<path d="M7 4.5v15l12-7.5z"/>',
  pause: '<path d="M8 5v14M16 5v14"/>',
  edit: '<path d="M4 20h4L19 9a2.8 2.8 0 0 0-4-4L4 16z"/><path d="M13.5 6.5l4 4"/>',
  gift: '<rect x="3" y="8" width="18" height="4" rx="1"/><path d="M5 12v8h14v-8M12 8v12M12 8C10 4 6 4 6 6.5S9 8 12 8zM12 8c2-4 6-4 6-1.5S15 8 12 8z"/>',
  flag: '<path d="M5 21V4M5 4h12l-2.5 4L17 12H5"/>',
  'chevron-up': '<path d="M6 15l6-6 6 6"/>',
  'chevron-down': '<path d="M6 9l6 6 6-6"/>',
  'chevron-right': '<path d="M9 6l6 6-6 6"/>',
  'arrow-up': '<path d="M12 19V5M6 11l6-6 6 6"/>',
  'arrow-down': '<path d="M12 5v14M6 13l6 6 6-6"/>',
  keyboard: '<rect x="2" y="6" width="20" height="12" rx="2"/><path d="M6 10h.01M10 10h.01M14 10h.01M18 10h.01M7 14h10"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v6M12 7.5h.01"/>',
  warning: '<path d="M12 3l10 18H2z"/><path d="M12 10v5M12 18h.01"/>',
  settings: '<path d="M4 7h10M18 7h2M4 17h4M12 17h8"/><circle cx="16" cy="7" r="2"/><circle cx="10" cy="17" r="2"/>',
  eye: '<path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
  'eye-off': '<path d="M3 3l18 18M10.6 6.1A9.8 9.8 0 0 1 12 6c5 0 9 6 9 6a16 16 0 0 1-2.6 3.2M6.6 7.6C4.3 9.1 3 12 3 12s4 6 9 6a8.8 8.8 0 0 0 4.3-1.1"/><path d="M9.9 9.9a3 3 0 0 0 4.2 4.2"/>',
  lock: '<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/>',
  globe: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18"/>',
  print: '<path d="M6 9V3h12v6"/><rect x="3" y="9" width="18" height="8" rx="2"/><path d="M6 14h12v7H6z"/>',
  link: '<path d="M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-1.7 1.7"/><path d="M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7l1.7-1.7"/>',
  split: '<path d="M12 4v16M9 12H3M6 9l-3 3 3 3M15 12h6M18 9l3 3-3 3"/>',
  scale: '<path d="M12 4v16M7 20h10M5 7h14M5 7l-3 7a3 3 0 0 0 6 0zM19 7l-3 7a3 3 0 0 0 6 0z"/>',
  box: '<path d="M3 8l9-5 9 5v8l-9 5-9-5z"/><path d="M3 8l9 5 9-5M12 13v8"/>',
  shield: '<path d="M12 3l8 3v6c0 4.5-3.4 8.3-8 9-4.6-.7-8-4.5-8-9V6z"/><path d="M9 12l2 2 4-4"/>',
  phone: '<rect x="6" y="2.5" width="12" height="19" rx="2"/><path d="M11 18h2"/>',
  pie: '<circle cx="12" cy="12" r="9"/><path d="M12 3v9l6.4 6.4"/>',
  pin: '<path d="M12 21s-6-5.6-6-11a6 6 0 0 1 12 0c0 5.4-6 11-6 11z"/><circle cx="12" cy="10" r="2.2"/>',
  // 轉盤的音效開關（站長 2026-12-10）：喇叭加聲波、喇叭加叉
  volume: '<path d="M4 9.5h4l5-4.5v14l-5-4.5H4z"/><path d="M16.5 9a4.5 4.5 0 0 1 0 6M19 6.5a8 8 0 0 1 0 11"/>',
  'volume-off': '<path d="M4 9.5h4l5-4.5v14l-5-4.5H4z"/><path d="M16.5 9.5l5 5M21.5 9.5l-5 5"/>',
}

/** 預設線寬 2，這些比較細小的圖示用粗一點的線 @type {Record<string, number>} */
export const ICON_STROKE = { plus: 2.5, minus: 2.5, drag: 3, check: 2.5, close: 2.5, 'arrow-up': 2.5, 'arrow-down': 2.5, 'check-circle': 2.2, 'plus-circle': 2.2 }

export const ICON_NAMES = Object.keys(ICONS)

/** 每個 <svg> 都要有的屬性（width、height、stroke-width 另外給） */
export const ICON_SVG_ATTRS = Object.freeze({
  'aria-hidden': 'true', focusable: 'false', viewBox: '0 0 24 24', fill: 'none',
  stroke: 'currentColor', 'stroke-linecap': 'round', 'stroke-linejoin': 'round',
})

/** @param {string} name 不認得的名稱回 info（開發時 console 會看到） */
const known = (name) => {
  if (ICONS[name]) return name
  if (typeof console !== 'undefined') console.warn(`[icons] 不認得的圖示：${name}`)
  return 'info'
}

/** 這個圖示的線寬 @param {string} name */
export const iconStroke = (name) => ICON_STROKE[name] ?? 2

/** @typedef {{ tag: 'path' | 'circle' | 'rect', attrs: Record<string, string> }} IconShape */

/** @type {Map<string, IconShape[]>} */
const shapeCache = new Map()

/**
 * 圖示的形狀，給 <component :is="s.tag" v-bind="s.attrs" /> 一個一個畫
 * @param {string} name
 * @returns {readonly IconShape[]}
 */
export function iconShapes(name) {
  const k = known(name)
  const hit = shapeCache.get(k)
  if (hit) return hit
  /** @type {IconShape[]} */
  const out = []
  const tagRe = /<([a-z]+)\s+([^>]*?)\s*\/>/g
  const attrRe = /([a-zA-Z-]+)="([^"]*)"/g
  for (const m of ICONS[k].matchAll(tagRe)) {
    /** @type {Record<string, string>} */
    const attrs = {}
    for (const a of m[2].matchAll(attrRe)) attrs[a[1]] = a[2]
    out.push({ tag: /** @type {IconShape['tag']} */ (m[1]), attrs })
  }
  shapeCache.set(k, out)
  return out
}

/**
 * 整個 <svg> 字串
 * @param {string} name
 * @param {{ size?: number, stroke?: number }} [opts] size 預設 18
 * @returns {string}
 */
export function iconSvg(name, opts = {}) {
  const k = known(name)
  const s = opts.size || 18
  const w = opts.stroke || iconStroke(k)
  return `<svg aria-hidden="true" focusable="false" width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round">${ICONS[k]}</svg>`
}
