/** 把 Blob 存成檔案。網址晚一點才收回：Safari 在點擊之後才開始讀 */
export function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  a.rel = 'noopener'
  document.body.append(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 10_000)
}

/**
 * 存成 CSV：前面加 UTF-8 的 BOM（U+FEFF），Excel 才會用 UTF-8 開、中文不變亂碼。
 * csv 是已經組好的文字（欄位的跳脫由各功能的純函式負責），換行用 \r\n
 */
export function downloadCsv(csv: string, filename: string): void {
  downloadBlob(new Blob(['﻿', csv], { type: 'text/csv;charset=utf-8' }), filename)
}
