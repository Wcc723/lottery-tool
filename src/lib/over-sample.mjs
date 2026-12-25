// 框裡還是範例名單、範例留言時，貼上或拖進來的字整段換掉範例。接在範例中間的話，範例裡的「用戶 A」會跟自己的名單一起抽（2026-12-26）。
// 首頁、分組、座位的名單框和留言框共用

/**
 * 不分字是從哪裡複製的，範例裡的也一樣：分不準，而且範例不是使用者的東西，換掉沒有損失
 * @param {ClipboardEvent | DragEvent} e
 * @param {boolean} isSample 框裡還是原封不動的範例。改過一個字就照瀏覽器平常的貼法
 * @param {(text: string) => void} replace 整段換成這份
 * @returns {boolean} 有沒有換
 */
export function overSample(e, isSample, replace) {
  if (!isSample) return false
  const data = 'clipboardData' in e ? e.clipboardData : e.dataTransfer
  let text = ''
  try { text = data?.getData('text/plain') || data?.getData('text') || '' } catch { text = '' }
  if (!text) return false // 檔案、圖片：不動範例
  e.preventDefault()
  replace(text)
  return true
}
