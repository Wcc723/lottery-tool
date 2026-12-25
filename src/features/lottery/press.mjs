// 連按兩下的第二下不算。獎抽滿之後大按鈕是「換下一個獎」，連按兩下（或空白鍵按兩下）會在換獎的同時把下一個獎抽掉，
// 台上還沒介紹獎品，得獎的人就出來了（2026-12-25）。
// 只擋「換獎」之後的半秒，而且只擋大按鈕、空白鍵和 Enter；接著抽同一個獎、按 N 換獎之後的空白鍵都不擋。

export const HOLD_MS = 500
let until = 0

/** 剛換獎：半秒內大按鈕先不收 @param {number} [now] */
export const holdPress = (now = performance.now()) => { until = now + HOLD_MS }
/** 這一下是連按的第二下 @param {number} [now] */
export const tooSoon = (now = performance.now()) => now < until
