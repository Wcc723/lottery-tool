/**
 * 主持台與投影共用的字：從訊息檔 host.*、projector.* 組句子（reel.mjs 回的是結構化資料，這裡才變成字）。
 * 字一律在訊息檔，這裡只負責挑 key、帶數字。元件的 setup 裡呼叫。
 *
 *   const tx = useHostText()
 *   tx.t('host.label')
 *   tx.numParts('host.progress.left.person', 106)   // { pre: '還剩 ', num: '106', post: ' 人可抽' }：數字另外上色
 *   tx.rich('host.keys.hint')                       // [{ text: '鍵盤：' }, { key: 'space' }, …]：{space} 畫成 <kbd>
 *   tx.liveText(ev, records, absentName)            // 給報讀器的「三獎第 2 位：用戶 C（部門 3）」
 *   tx.shortLive(ev, redraw)                        // 「名單不夠抽了」
 */
import { useI18n } from '../../i18n'
import type { DrawEvent, DrawRecord, Prize } from '../../lib/draw.mjs'
import { formatTime } from '../../lib/format.mjs'
import { useSession } from '../lottery/use-session'
import { poolKind, revealInfo, unitOf, visualLength } from './reel.mjs'

export interface NumParts { pre: string; num: string; post: string }
export type RichPart = { text: string; key?: undefined } | { key: string; text?: undefined }

export function useHostText() {
  const i18n = useI18n()
  const session = useSession()
  const { t } = i18n
  const code = i18n.locale

  /** 獎項顯示的名稱（空白的用「未命名獎項」「抽籤」「加碼獎」） */
  const prize = (p: Prize | null | undefined) => session.prizeName(p)

  /**
   * 「還剩 {n} 人可抽」拆成前、數字、後：數字另外上色。找不到數字時整句放 pre。
   * 句子裡有好幾個數字時取最後一個（「{count} 個獎項，共 {n} 名」），所以要上色的 {n} 在每個語系都要放在其他數字後面
   */
  function numParts(key: string, n: number, params: Record<string, string | number> = {}): NumParts {
    const s = t(key, { ...params, n })
    const num = i18n.n(n)
    const at = s.lastIndexOf(num)
    if (at < 0) return { pre: s, num: '', post: '' }
    return { pre: s.slice(0, at), num, post: s.slice(at + num.length) }
  }

  /** 句子裡的 {space}、{n}… 是鍵帽：拆成文字與鍵名，元件把鍵名畫成 <kbd>（字是 <ns>.keys.<鍵名>） */
  function rich(key: string): RichPart[] {
    const raw = i18n.tm(key)
    if (typeof raw !== 'string') return [{ text: t(key) }]
    return raw.split(/\{(\w+)\}/).flatMap((part, i): RichPart[] => (i % 2 ? [{ key: part }] : part ? [{ text: part }] : []))
  }

  /** 名字旁邊接顯示的欄：「用戶 C（部門 3）」 */
  const withExtra = (name: string, extra: string) => (extra ? t('host.live.extra', { name, extra }) : name)

  /** 給報讀器的揭曉句子；沒有人回空字串 */
  function liveText(ev: DrawEvent, recs: readonly DrawRecord[], replacementOf: string | null = null): string {
    const info = revealInfo(ev, recs, replacementOf)
    const who = info.people.map((p) => withExtra(p.name, p.extra)).join(t('host.live.sep'))
    const unit = unitOf(ev)
    switch (info.kind) {
      case 'replacement': return t('host.live.replacement', { absent: info.absent ?? '', who })
      case 'many': return info.prize && !info.prize.implicit
        ? t(`host.live.many.${unit}`, { prize: prize(info.prize), n: info.count, who })
        : t(`host.live.quickMany.${unit}`, { n: info.count, who })
      case 'one': return t(`host.live.one.${unit}`, { prize: prize(info.prize), slot: info.slot, who })
      case 'quick': return t('host.live.quick', { who })
      default: return ''
    }
  }

  /** 名單不夠抽：redraw 是不在場重抽時沒人可以補 */
  const shortLive = (ev: DrawEvent, redraw: boolean) => t(`host.live.${redraw ? 'shortRedraw' : 'short'}.${poolKind(ev)}`)

  /** 名字的寬度給 CSS（--lt-len），長名字自動縮小 */
  const fit = (name: string, spacing = 0.04) => ({ '--lt-len': String(visualLength(name, spacing)) })

  /** 主持台上的時間（依語系；只在瀏覽器、事件發生之後呼叫） */
  const time = (iso: string) => formatTime(iso, code)

  return { t, n: i18n.n, tm: i18n.tm, locale: code, prize, numParts, rich, withExtra, liveText, shortLive, fit, time, unitOf, poolKind }
}
