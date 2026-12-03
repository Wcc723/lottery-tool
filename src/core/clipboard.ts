/** 複製文字：先用 Clipboard API，不能用（http、權限被擋）時退回選取加 execCommand。成功回 true */
export async function copyText(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text)
      return true
    }
  } catch { /* 往下用退路 */ }
  const focused = document.activeElement as HTMLElement | null
  const ta = document.createElement('textarea')
  ta.value = text
  ta.setAttribute('readonly', '')
  ta.style.cssText = 'position:fixed;inset-block-start:0;inset-inline-start:0;opacity:0'
  document.body.append(ta)
  ta.select()
  let ok = false
  try { ok = document.execCommand('copy') } catch { ok = false }
  ta.remove()
  // select() 會搶走焦點，移除後焦點掉到 body，鍵盤使用者得從頁首重來
  focused?.focus?.({ preventScroll: true })
  return ok
}
