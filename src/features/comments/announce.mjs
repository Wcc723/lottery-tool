// 得獎公告（原型 views/comments.js 第 599 到 691 行移植）：抽完可以直接貼回貼文的得獎名單。被刷掉的名單永遠不放進來。
//   - 這場是留言抽獎開的（session.event.mode === 'comments'）：eventAnnouncement 照真的得獎者組
//   - 還沒抽：沒有公告，畫面只有一句空狀態（範例公告拿掉了：站長 2026-12-03「得獎名單的範例預設先移除」）
// 這裡只組資料（獎項、名字、數字、時間），顯示的字由介面從訊息檔組（comments.announce.*），遮帳號在 mask.mjs。
// 純函式，src/features/comments/announce.test.mjs。
import { personKey, progress, winnersByPrize } from '../../lib/draw.mjs'
import { mask } from './mask.mjs'

/** @typedef {import('../../lib/draw.mjs').DrawEvent} DrawEvent */
/** @typedef {import('../../lib/draw.mjs').Prize} Prize */

/**
 * @typedef {object} AnnouncementGroup 公告的一行：一個獎項與得獎者
 * @property {string} name 獎項名稱（已經是要顯示的字）
 * @property {string} color 色票的 key
 * @property {string[]} names 畫面上的帳號或名字（還沒遮）
 */

/**
 * @typedef {object} Announcement
 * @property {string} title 活動名稱；沒有是 ''
 * @property {AnnouncementGroup[]} groups 沒人得獎的獎項不列
 * @property {number} won 已抽幾名
 * @property {number | null} quota 總名額；null 是不限（沒設獎項）
 * @property {number} people 符合資格的人數
 * @property {number} entries 符合資格的則數（每則各算時比 people 多）
 * @property {string | null} at 最後一位得獎者抽出的時間（ISO）
 */

/**
 * 這場開獎的公告；還沒有人得獎回 null
 * @param {DrawEvent | null | undefined} ev
 * @param {{ prizeName: (prize: Prize) => string }} opts prizeName：獎項顯示的名稱（沒設獎項時那一項、沒命名的獎）
 * @returns {Announcement | null}
 */
export function eventAnnouncement(ev, opts) {
  if (!ev) return null
  const groups = winnersByPrize(ev)
    .map((g) => ({
      name: opts.prizeName(g.prize),
      color: g.prize.color || 'blue',
      names: g.records.filter((r) => r.status === 'won').map((r) => r.name),
    }))
    .filter((g) => g.names.length)
  if (!groups.length) return null
  let at = ''
  for (const r of ev.records) if (r.status === 'won' && r.at > at) at = r.at
  const g = progress(ev)
  return {
    title: ev.title.trim(),
    groups,
    won: g.totalWon,
    quota: g.totalQuota,
    people: new Set(ev.people.map(personKey)).size,
    entries: ev.people.length,
    at: at || null,
  }
}

/** @param {number} n */
const pad2 = (n) => (n < 10 ? `0${n}` : String(n))

/**
 * 公告裡的抽出時間：'2026/12/02 21:03'（本地時間，台灣的寫法；留言抽獎只有繁中）
 * @param {string | null | undefined} iso
 */
export function stamp(iso) {
  if (!iso) return ''
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return ''
  return `${d.getFullYear()}/${pad2(d.getMonth() + 1)}/${pad2(d.getDate())} ${pad2(d.getHours())}:${pad2(d.getMinutes())}`
}

/**
 * 名字要不要遮
 * @param {readonly string[]} names
 * @param {boolean} masked
 */
export const shownNames = (names, masked) => names.map((x) => (masked ? mask(x) : x))

/**
 * @typedef {object} AnnouncementView 介面組好的公告（字已經從訊息檔來）
 * @property {string} title
 * @property {{ name: string, names: string[] }[]} groups
 * @property {string} foot
 */

/**
 * 「複製公告」的純文字：標題、每個獎一行、最後一行（被刷掉的名單永遠不在裡面）
 * @param {AnnouncementView} view
 * @param {{ masked: boolean, line: (p: { name: string, list: string }) => string, separator: string }} opts
 */
export function announcementText(view, opts) {
  const lines = [view.title]
  for (const g of view.groups) lines.push(opts.line({ name: g.name, list: shownNames(g.names, opts.masked).join(opts.separator) }))
  if (view.foot) lines.push(view.foot)
  return lines.filter(Boolean).join('\n')
}
