// 大名單操作測試共用的東西（biglist-desktop、biglist-projector、biglist-phone 三支 e2e）：5,000 人的假名單、讀自動保存、計時。
// 尾牙現場（2026-12-24）：名單有表頭、部門、員編，夾空白行、100 組同名；員編不重複，用它確認抽出的人沒有重複。
// 每一步記下花了多久，超過上限就算失敗：上限放寬到本機的好幾倍，擋的是「卡住」，不是幾毫秒的差別。
import { join } from 'node:path'

export const HOME = '/lottery-tool/'
export const KEY = 'cs-lottery-tool-draw'
const PEOPLE = 5000
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
export const text = (p, sel) => p.evaluate((s) => document.querySelector(s)?.textContent?.trim() ?? null, sel)

/** 5,000 人：每 50 人夾一行空白、最前面 100 人跟後面的人同名（部門、員編不同） */
export function bigList() {
  const rows = ['姓名\t部門\t員編']
  for (let i = 0; i < PEOPLE; i++) {
    const n = i < PEOPLE - 100 ? i : i - (PEOPLE - 100)
    rows.push(`用戶 ${String(n + 1).padStart(4, '0')}\t部門 ${(i % 40) + 1}\tE${String(i + 1).padStart(5, '0')}`)
    if (i % 50 === 49) rows.push('')
  }
  return rows.join('\n')
}

export const setValue = (p, sel, value, i = 0) => p.evaluate((s, v, k) => {
  const el = document.querySelectorAll(s)[k]
  const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement : el instanceof HTMLSelectElement ? HTMLSelectElement : HTMLInputElement
  Object.getOwnPropertyDescriptor(proto.prototype, 'value').set.call(el, v)
  el.dispatchEvent(new Event('input', { bubbles: true }))
  el.dispatchEvent(new Event('change', { bubbles: true }))
  return true
}, sel, String(value), i)

/** 事件裡現在的紀錄（自動保存的那一份），等寫進去再讀 */
export const saved = (p) => p.evaluate((k) => {
  const raw = localStorage.getItem(k)
  if (!raw) return null
  const d = JSON.parse(raw).data
  return { chars: raw.length, people: d.event?.people.length ?? 0, records: (d.event?.records ?? []).map((r) => ({ person: r.personId, name: r.name, id: r.extra['員編'], status: r.status, prize: r.prizeId })) }
}, KEY)
export const waitSaved = (p, n) => p.waitFor((k, want) => {
  const raw = localStorage.getItem(k)
  return !!raw && (JSON.parse(raw).data.event?.records.length ?? 0) === want
}, { args: [KEY, n], timeout: 15000 })
export const unique = (list) => new Set(list.map((r) => r.id)).size

/** 名額改成 quotas（個數跟範例的五個獎一樣） */
export const setQuotas = async (p, quotas) => {
  for (let i = 0; i < quotas.length; i++) await setValue(p, '.lt-prize input[inputmode="numeric"]', quotas[i], i)
}
/** 按 scope 裡看得到、文字包含 label 的按鈕 */
export const press = (p, scope, label) => p.evaluate((s, txt) => {
  const btn = Array.from(document.querySelectorAll(`${s} button`)).find((b) => b.textContent.includes(txt) && b.getClientRects().length)
  if (!btn) throw new Error(`找不到按鈕「${txt}」（${s}）`)
  btn.click()
  return true
}, scope, label)

/** 截圖（SHOTS=/絕對路徑 才存）與計時：timed 做一件事並記時間，超過 limit 毫秒就失敗；note 記其他數字 */
export function recorder(assert, log) {
  const dir = process.env.SHOTS
  return {
    shot: (p, name) => (dir ? p.screenshot(join(dir, `${name}.png`)) : null),
    note: (s) => log(`  · ${s}`),
    async timed(label, limit, fn) {
      const t0 = performance.now()
      const v = await fn()
      const ms = Math.round(performance.now() - t0)
      log(`  · ${label}：${ms}ms`)
      assert.ok(ms <= limit, `${label} 花了 ${ms}ms，超過 ${limit}ms`)
      return v
    },
  }
}
