/**
 * 首頁的同頁模式（#list、#numbers）。SSR 看不到 hash，所以一律先畫 DEFAULT_MODE（名單抽獎），
 * hydration 完成後（onMounted）才讀 location.hash 套用，之後跟著 hashchange 換：不會 hydration mismatch，canonical 照樣是 /lottery-tool/。
 * 切模式靠 ModeTabs 的 <a href="#numbers">，瀏覽器自己改 hash、留歷史紀錄；頁面上不要有 id 等於模式名稱的元素，不然會捲過去。
 * 只認 modes.mjs 列的字，不把網址裡其他東西帶進畫面。
 *
 * 舊網址：留言抽獎原本是首頁的 #comments，2026-12-03 搬到 /lottery-tool/comments/（站長「這個也用獨立路由」）。hash 不會送到伺服器，
 * 所以由這裡在掃到舊 hash 時用 location.replace 換頁（不留歷史紀錄，按上一頁不會又被換回來）。目的地只取自 plan 的 entry.nav
 * （modes.mjs 的 movedHashTarget），這個語系沒有那一頁時照常畫名單抽獎。J35 的 src 掃描在 scripts/audit/src-scan.mjs 的 ALLOWED
 * 只放行這個檔的這一次
 */
import { onBeforeUnmount, onMounted, ref } from 'vue'
import { DEFAULT_MODE, modeFromHash, movedHashTarget } from './modes.mjs'

export function useModeHash(code: string, nav: readonly { page: string; href: string }[]) {
  const mode = ref<string>(DEFAULT_MODE)
  const sync = () => {
    const to = movedHashTarget(window.location.hash, nav)
    if (to) {
      // nav 的 href 是正式站的完整網址；只取路徑，留在目前的主機（本機預覽、測試站換頁才不會跳到 www.casper.tw）
      const u = new URL(to, window.location.href)
      window.location.replace(u.pathname + u.search)
      return
    }
    mode.value = modeFromHash(window.location.hash, code)
  }
  onMounted(() => {
    sync()
    window.addEventListener('hashchange', sync)
  })
  onBeforeUnmount(() => window.removeEventListener('hashchange', sync))
  return { mode }
}
