// 全域快捷鍵要不要理這個 keydown（原型 ns.js 的 shouldIgnoreKey、isTypingTarget）。src/composables/use-hotkeys.ts 用它，
// 自己掛 keydown 的功能也可以直接呼叫。只讀事件與它的 target（closest、ownerDocument），不改 DOM；src/lib/keys.test.mjs。
//
// 不理的情況：
//   - 已經 preventDefault、按著 Ctrl／⌘／Alt、輸入法選字中（isComposing）
//   - 正在打字：焦點在 input、textarea、select、contenteditable
//   - 空白鍵或 Enter 按在按鈕、連結、分頁、單選、開關上：留給那個元件自己
//   - 有 modal <dialog> 開著，而這組快捷鍵不在那個 dialog 裡：dialog 外面整頁是 inert，不該被鍵盤觸發
//     （投影畫面本身是 dialog：把投影的根元素傳進 root，空白鍵才抽得到；投影上面再開確認框時就不理）

const TYPING = 'input, textarea, select, [contenteditable=""], [contenteditable="true"], [contenteditable="plaintext-only"]'
const INTERACTIVE = 'button, a[href], summary, [role="button"], [role="tab"], [role="radio"], [role="switch"], [role="checkbox"], [role="menuitem"], [role="option"]'

/**
 * @typedef {object} KeyLike keydown 事件裡會用到的欄位（測試可以給純物件）
 * @property {string} key
 * @property {boolean} [defaultPrevented]
 * @property {boolean} [ctrlKey]
 * @property {boolean} [metaKey]
 * @property {boolean} [altKey]
 * @property {boolean} [isComposing]
 * @property {EventTarget | null} [target]
 */

/** @param {unknown} t @returns {t is Element} */
const isElement = (t) => !!t && typeof (/** @type {Element} */ (t)).closest === 'function'

/** 焦點在可以打字的地方 @param {EventTarget | null | undefined} t */
export function isTypingTarget(t) {
  return isElement(t) && !!t.closest(TYPING)
}

/** 空白鍵或 Enter（舊瀏覽器的 'Spacebar' 也算） @param {string} key */
export const isActivationKey = (key) => key === ' ' || key === 'Spacebar' || key === 'Enter'

/**
 * 目前最上層的 modal dialog：焦點（或事件 target）所在的那個；找不到就取最後一個開著的 modal
 * @param {Document | null | undefined} doc
 * @param {EventTarget | null | undefined} target
 * @returns {Element | null}
 */
export function topModal(doc, target) {
  if (!doc || typeof doc.querySelectorAll !== 'function') return null
  const open = [...doc.querySelectorAll('dialog[open]')].filter(isModal)
  if (!open.length) return null
  if (isElement(target)) {
    const own = target.closest('dialog[open]')
    if (own && open.includes(own)) return own
  }
  return open[open.length - 1]
}

/** dialog 是 showModal() 開的（show() 開的非 modal 不擋快捷鍵）；不支援 :modal 的瀏覽器一律當 modal @param {Element} d */
function isModal(d) {
  try { return d.matches(':modal') } catch { return true }
}

/**
 * true：全域快捷鍵應該不理這個 keydown
 * @param {KeyLike | null | undefined} e
 * @param {{ root?: Element | null }} [opts] root：這組快捷鍵所屬的區塊（主持台、投影畫面）。有 modal dialog 開著時，root 要在那個 dialog 裡才理
 * @returns {boolean}
 */
export function shouldIgnoreKey(e, opts = {}) {
  if (!e || e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey || e.isComposing) return true
  const t = e.target
  if (isTypingTarget(t)) return true
  if (isActivationKey(e.key) && isElement(t) && t.closest(INTERACTIVE)) return true
  const doc = isElement(t) ? t.ownerDocument : globalThis.document
  const modal = topModal(doc, t)
  if (modal && !(opts.root && modal.contains(opts.root))) return true
  return false
}
