/**
 * 全域快捷鍵（主持台：空白鍵抽下一位、N 下一個獎項、Z 撤銷、P 投影；投影畫面同一組）。掛在 window 的 keydown，
 * 先過 lib/keys.mjs 的 shouldIgnoreKey：打字中、按著 Ctrl／⌘／Alt、輸入法選字中、空白鍵或 Enter 按在按鈕上、
 * 有別的 modal dialog 開著，都不觸發。Esc 關 dialog 交給 <dialog> 本身（StageDialog），不要放在這裡。
 *
 * 用法（元件 setup 裡）：
 *   useHotkeys({
 *     ' ': () => drawNext(),        // 空白鍵；'Enter' 另外寫，同一個函式也可以
 *     n: () => nextPrize(),         // 字母不分大小寫
 *     z: () => undo(),
 *   }, {
 *     root: () => rootEl.value,     // 這組快捷鍵所屬的區塊。投影是 dialog：給投影裡的元素，dialog 開著時才會理
 *     enabled: () => session.ui.hostOpen,
 *     lettersNeedFocus: true,       // 字母鍵只在焦點在 root 裡時有用（亂按一個 Z 不會撤銷得獎者），原型主持台的做法
 *   })
 * 有對到的鍵會 preventDefault（空白鍵不會捲動頁面）；按住不放的自動重複預設不理（repeat: true 才理）。
 */
import { onBeforeUnmount, onMounted } from 'vue'
import { shouldIgnoreKey } from '../lib/keys.mjs'

export type HotkeyHandler = (e: KeyboardEvent) => void

export interface HotkeyOptions {
  /** 這組快捷鍵所屬的區塊；有 modal dialog 開著時，root 要在最上層的那個 dialog 裡才理 */
  root?: () => Element | null | undefined
  /** 回 false 時整組不理（例如主持台還沒開） */
  enabled?: () => boolean
  /** 字母鍵只在焦點在 root 裡時有用；預設 false */
  lettersNeedFocus?: boolean
  /** 按住不放的自動重複也觸發；預設 false */
  repeat?: boolean
}

/** e.key → map 的 key：'Spacebar' 當成 ' '，單一字母轉小寫 */
export function normalizeKey(key: string): string {
  if (key === 'Spacebar') return ' '
  return key.length === 1 ? key.toLowerCase() : key
}

export function useHotkeys(map: Record<string, HotkeyHandler>, opts: HotkeyOptions = {}) {
  const handlers = new Map(Object.entries(map).map(([k, fn]) => [normalizeKey(k === 'Space' ? ' ' : k), fn]))
  const onKey = (e: KeyboardEvent) => {
    const k = normalizeKey(e.key)
    const fn = handlers.get(k)
    if (!fn) return
    if (opts.enabled && !opts.enabled()) return
    const root = opts.root?.() ?? null
    if (shouldIgnoreKey(e, { root })) return
    if (opts.lettersNeedFocus && /^[a-z]$/.test(k) && !(root && e.target instanceof Node && root.contains(e.target))) return
    e.preventDefault()
    if (e.repeat && !opts.repeat) return
    fn(e)
  }
  onMounted(() => window.addEventListener('keydown', onKey))
  onBeforeUnmount(() => window.removeEventListener('keydown', onKey))
}
