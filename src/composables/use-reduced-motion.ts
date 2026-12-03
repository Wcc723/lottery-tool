/**
 * 使用者在系統設定「減少動態效果」：開了就不播轉動、跳名字的動畫，直接顯示結果（build-plan 第 7 節）。
 * SSR 與掛載前一律 false（畫出來的 HTML 兩邊一樣），掛載後才讀 matchMedia，之後跟著設定改變。
 *
 * 用法：
 *   const reduced = useReducedMotion()          // Ref<boolean>，在 template 裡 :class="{ 'is-still': reduced }"
 *   if (prefersReducedMotion()) showResult()    // 事件處理裡臨時問一次（不用 composable）
 */
import { onBeforeUnmount, onMounted, readonly, ref, type Ref } from 'vue'

const QUERY = '(prefers-reduced-motion: reduce)'

/** 現在要不要減少動態效果；不在瀏覽器或讀不到時回 false */
export function prefersReducedMotion(): boolean {
  try { return typeof window !== 'undefined' && !!window.matchMedia?.(QUERY).matches } catch { return false }
}

export function useReducedMotion(): Readonly<Ref<boolean>> {
  const reduced = ref(false)
  let mql: MediaQueryList | null = null
  const sync = () => { reduced.value = !!mql?.matches }
  onMounted(() => {
    try { mql = window.matchMedia?.(QUERY) ?? null } catch { mql = null }
    sync()
    mql?.addEventListener?.('change', sync)
  })
  onBeforeUnmount(() => mql?.removeEventListener?.('change', sync))
  return readonly(reduced)
}
