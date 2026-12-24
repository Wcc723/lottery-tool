/**
 * 給螢幕報讀器的播報（aria-live）：抽出誰、撤銷了什麼、已複製…。字一律從訊息檔來（<ns>.live.<事件>），這裡只負責送出去。
 *
 * modal dialog 開著時（投影畫面、攤位模式、確認框），dialog 外面整頁是 inert，報讀器不會念外面的 live region，
 * 所以訊息送到最上層 modal dialog 裡的 [data-lt-live]；那個 dialog 沒有就自動補一個（掛在 dialog 最後面、視覺上隱藏）。
 * 沒有 dialog 時送到整頁共用的一個（body 最後面，第一次播報時才建立）。
 * 同一句話連續播兩次也會念：先清空，30 ms 後才放字（requestAnimationFrame 在背景分頁會停，不用它）。
 *
 * 用法：
 *   const announce = useAnnounce()
 *   announce(t('host.live.drawn', { name }))                 // polite
 *   announce(t('draw.errors.empty'), { assertive: true })     // 要打斷的錯誤
 * 只能在瀏覽器、使用者操作之後呼叫（SSR 時什麼都不做）。不需要在 setup 裡呼叫，也可以直接 import announce。
 */
const STYLE = 'position:absolute;width:1px;height:1px;margin:-1px;padding:0;border:0;overflow:hidden;clip:rect(0 0 0 0);clip-path:inset(50%);white-space:nowrap'

/** 最上層的 modal dialog（焦點所在的那個，否則最後一個開著的） */
function topModal(): HTMLDialogElement | null {
  const open = [...document.querySelectorAll<HTMLDialogElement>('dialog[open]')].filter((d) => {
    try { return d.matches(':modal') } catch { return true }
  })
  if (!open.length) return null
  const own = document.activeElement?.closest?.('dialog[open]')
  return (open.find((d) => d === own) ?? open[open.length - 1]) || null
}

function regionIn(host: HTMLElement, assertive: boolean): HTMLElement {
  const sel = assertive ? '[data-lt-live="assertive"]' : '[data-lt-live]:not([data-lt-live="assertive"])'
  // body 只找直屬的那一個：頁面裡關著的 dialog 也有自己的播報區，送進去報讀器念不到
  let el = host === document.body
    ? [...host.children].find((x): x is HTMLElement => x instanceof HTMLElement && x.matches(sel))
    : host.querySelector<HTMLElement>(sel)
  if (!el) {
    el = document.createElement('div')
    el.setAttribute('data-lt-live', assertive ? 'assertive' : 'polite')
    el.setAttribute('aria-live', assertive ? 'assertive' : 'polite')
    el.setAttribute('aria-atomic', 'true')
    el.style.cssText = STYLE
    host.append(el)
  }
  return el
}

/** 送一句話給報讀器 */
export function announce(text: string, opts: { assertive?: boolean } = {}): void {
  if (typeof document === 'undefined' || !text) return
  const el = regionIn(topModal() ?? document.body, !!opts.assertive)
  el.textContent = ''
  setTimeout(() => { el.textContent = String(text) }, 30)
}

export function useAnnounce() {
  return announce
}
