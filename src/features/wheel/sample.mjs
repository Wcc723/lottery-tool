// 轉盤一打開看到的範例（設計稿的填好狀態，畫面標「範例」，可以直接改或清空）。純函式，src/features/wheel/sample.test.mjs。
//   'stall'：桌機（Wheel.dc.html）攤位轉獎品：5 個獎品有權重與庫存、指針停在帆布袋
//   'food'： 手機（WheelMobile.dc.html）吃什麼：12 個項目、指針停在第一個
// 範例不放轉過的紀錄與上次結果：得獎名單的範例預設移除（站長 2026-12-03），紀錄從使用者第一次轉開始
// 獎品與食物是物品，不是人名（build-plan 第 9 節：轉盤的獎品項目可以照原型）。名稱是文案，由呼叫端從訊息檔傳：
//   sampleState('stall', (key) => t(`sample.stall.${key}`))
//   sampleState('food', (key) => t(`presets.food.items.${key}`))
import { applyPreset, emptyState, makeItem, mod360, sectors, wheelEntries } from './wheel.mjs'

/** @typedef {import('./wheel.mjs').WheelState} WheelState */
/** @typedef {import('./wheel.mjs').SampleKind} SampleKind */

/**
 * 攤位轉獎品：項目 key（訊息檔 sample.stall.<key>）、顏色、權重、庫存（null 不限）
 * @type {readonly (readonly [string, import('../../lib/palette.mjs').ToneKey, number, number | null])[]}
 */
export const STALL_ITEMS = [['cup', 'indigo', 1, 3], ['toteBag', 'orange', 2, 4], ['sticker', 'green', 5, 17], ['again', 'pink', 2, null], ['thanks', 'cyan', 4, null]]
/**
 * 範例狀態
 * @param {SampleKind} kind
 * @param {(key: string) => string} itemName 項目 key → 名稱（訊息檔）
 * @returns {WheelState}
 */
export function sampleState(kind, itemName) {
  const s = emptyState()
  if (kind === 'food') {
    applyPreset(s, 'food', { name: itemName })
    s.sample = 'food'
    return s
  }
  s.items = STALL_ITEMS.map(([key, color, weight, stock]) => makeItem(s, itemName(key), color, weight, stock))
  // 帆布袋停在指針正下方，跟設計稿一樣
  s.rot = mod360(-sectors(wheelEntries(s))[1].mid)
  s.sample = 'stall'
  return s
}
