// 獎項、組別、轉盤扇形的色票（原型 ns.js 的 LD.palette、tone、toneStyle、nextTone）。純函式，src/lib/palette.test.mjs。
// 顏色照 v4 的 shared/tokens：跟 token 同值的寫成 var(--cs-<色>-<階>, #hex)，token 沒有的（青色的淺底與框線）照設計稿寫 hex。
// 顏色的名字（「綠色」「Green」，色票按鈕的 aria-label）是文案，不放這裡：用到的功能寫在自己的訊息檔，key 用這裡的 key。
//
// 用法：
//   tone('cyan').base               '#0AA2C0'（SVG、canvas 要實際的色碼時用）
//   toneStyle('green')              { '--lt-tone': 'var(--cs-green-500, #198754)', '--lt-tone-ink': …, … }，綁在 :style
//   nextTone(prizes.map((p) => p.color))   新獎項的顏色：照 PALETTE_ORDER 第一個還沒用過的
// 每個色調的欄位：base 主色（色塊、扇形）、ink 主色上的字、soft 淺底、line 框線、track 進度條的底、text 淺底上的字、edge 3D 按鈕的下緣

/** @typedef {'green' | 'cyan' | 'indigo' | 'orange' | 'pink' | 'purple' | 'red' | 'yellow' | 'teal' | 'blue'} ToneKey */
/** @typedef {'base' | 'ink' | 'soft' | 'line' | 'track' | 'text' | 'edge'} ToneField */
/** @typedef {{ key: ToneKey } & Record<ToneField, string>} Tone 每個欄位是 #RRGGBB */

/** @type {readonly Tone[]} */
export const PALETTE = [
  { key: 'green', base: '#198754', ink: '#FFFFFF', soft: '#EDF5F1', line: '#A3CFBB', track: '#D1E7DD', text: '#146C43', edge: '#146C43' },
  { key: 'cyan', base: '#0AA2C0', ink: '#212529', soft: '#E6F6F9', line: '#B6E3EC', track: '#CEECF2', text: '#055160', edge: '#08829A' },
  { key: 'indigo', base: '#6610F2', ink: '#FFFFFF', soft: '#F3ECFE', line: '#C29FFA', track: '#E0CFFC', text: '#520DC2', edge: '#520DC2' },
  { key: 'orange', base: '#FD7E14', ink: '#212529', soft: '#FFF5EC', line: '#FECBA1', track: '#FFE5D0', text: '#984C0C', edge: '#CA6510' },
  { key: 'pink', base: '#D63384', ink: '#FFFFFF', soft: '#FCEFF5', line: '#EFADCE', track: '#F7D6E6', text: '#AB296A', edge: '#AB296A' },
  { key: 'purple', base: '#6F42C1', ink: '#FFFFFF', soft: '#F3F0FA', line: '#C5B3E6', track: '#E2D9F3', text: '#59359A', edge: '#59359A' },
  { key: 'red', base: '#DC3545', ink: '#FFFFFF', soft: '#FCEFF0', line: '#F1AEB5', track: '#F8D7DA', text: '#B02A37', edge: '#B02A37' },
  { key: 'yellow', base: '#FFC107', ink: '#212529', soft: '#FFFAEB', line: '#FFE69C', track: '#FFF3CD', text: '#664D03', edge: '#CC9A06' },
  { key: 'teal', base: '#20C997', ink: '#212529', soft: '#EDFBF7', line: '#A6E9D5', track: '#D2F4EA', text: '#13795B', edge: '#1AA179' },
  { key: 'blue', base: '#0D6EFD', ink: '#FFFFFF', soft: '#ECF3FF', line: '#9EC5FE', track: '#CFE2FF', text: '#0A58CA', edge: '#0A58CA' },
]

/** 新獎項、新組別依序用的顏色（藍色留給介面本身，不在這裡；沒設獎項時那一項是藍色） @type {readonly ToneKey[]} */
export const PALETTE_ORDER = ['green', 'cyan', 'indigo', 'orange', 'pink', 'purple', 'red', 'yellow', 'teal']

/** @type {readonly ToneKey[]} */
export const TONE_KEYS = PALETTE.map((t) => t.key)

/** @param {unknown} key @returns {key is ToneKey} */
export const isToneKey = (key) => TONE_KEYS.includes(/** @type {ToneKey} */ (key))

/** 一個色調；不認得的 key 回藍色 @param {unknown} key @returns {Tone} */
export const tone = (key) => PALETTE.find((t) => t.key === key) ?? PALETTE[PALETTE.length - 1]

// shared/tokens 的 v4 色階（tokens.json 的 color.scale）：跟這個值相同的欄位改寫成 var(--cs-<色>-<階>, 值)，token 改了這裡跟著變
/** @type {Record<ToneKey, Record<string, string>>} */
const TOKEN_STEPS = {
  green: { '#198754': '500', '#EDF5F1': '50', '#A3CFBB': '200', '#D1E7DD': '100', '#146C43': '600' },
  cyan: { '#0AA2C0': '600', '#055160': '800' },
  indigo: { '#6610F2': '500', '#F3ECFE': '50', '#C29FFA': '200', '#E0CFFC': '100', '#520DC2': '600' },
  orange: { '#FD7E14': '500', '#FFF5EC': '50', '#FECBA1': '200', '#FFE5D0': '100', '#984C0C': '700', '#CA6510': '600' },
  pink: { '#D63384': '500', '#FCEFF5': '50', '#EFADCE': '200', '#F7D6E6': '100', '#AB296A': '600' },
  purple: { '#6F42C1': '500', '#F3F0FA': '50', '#C5B3E6': '200', '#E2D9F3': '100', '#59359A': '600' },
  red: { '#DC3545': '500', '#FCEFF0': '50', '#F1AEB5': '200', '#F8D7DA': '100', '#B02A37': '600' },
  yellow: { '#FFC107': '500', '#FFFAEB': '50', '#FFE69C': '200', '#FFF3CD': '100', '#664D03': '800', '#CC9A06': '600' },
  teal: { '#20C997': '500', '#EDFBF7': '50', '#A6E9D5': '200', '#D2F4EA': '100', '#13795B': '700', '#1AA179': '600' },
  blue: { '#0D6EFD': '500', '#ECF3FF': '50', '#9EC5FE': '200', '#CFE2FF': '100', '#0A58CA': '600' },
}
/** 深灰字的 token（白字 tokens 沒有，直接寫 #FFFFFF） */
const INK_TOKENS = /** @type {Record<string, string>} */ ({ '#212529': '--cs-gray-900' })

/**
 * 一個欄位的 CSS 值：有對應 token 就是 var(--cs-…, #hex)，沒有就是 #hex
 * @param {ToneKey} key
 * @param {ToneField} field
 * @returns {string}
 */
export function toneCss(key, field) {
  const t = tone(key)
  const hex = t[field]
  if (field === 'ink') return INK_TOKENS[hex] ? `var(${INK_TOKENS[hex]}, ${hex})` : hex
  const step = TOKEN_STEPS[t.key][hex]
  return step ? `var(--cs-${t.key}-${step}, ${hex})` : hex
}

/** 每個欄位對應的 CSS 變數名稱（prefix 後面接的字） */
const VARS = /** @type {const} */ ([['base', ''], ['ink', '-ink'], ['soft', '-soft'], ['line', '-line'], ['track', '-track'], ['text', '-text'], ['edge', '-edge']])

/**
 * 綁在 :style 的 CSS 變數：--lt-tone、--lt-tone-ink、--lt-tone-soft、--lt-tone-line、--lt-tone-track、--lt-tone-text、--lt-tone-edge
 * @param {unknown} key
 * @param {string} [prefix] 預設 '--lt-tone'
 * @returns {Record<string, string>}
 */
export function toneStyle(key, prefix = '--lt-tone') {
  const k = tone(key).key
  return Object.fromEntries(VARS.map(([field, suffix]) => [`${prefix}${suffix}`, toneCss(k, field)]))
}

/**
 * 下一個顏色：PALETTE_ORDER 裡第一個還沒用過的；九個都用過就照數量輪
 * @param {readonly (string | null | undefined)[]} [usedKeys]
 * @returns {ToneKey}
 */
export function nextTone(usedKeys = []) {
  for (const k of PALETTE_ORDER) if (!usedKeys.includes(k)) return k
  return PALETTE_ORDER[usedKeys.length % PALETTE_ORDER.length]
}
