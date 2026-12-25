// 匯入名單檔：判斷檔案種類、把位元組解成文字。純函式，TextDropZone.vue 與各功能共用（src/core/text-file.test.mjs）。
// 只讀文字檔（CSV、TSV、TXT）；Excel 不直接讀，請使用者另存成 CSV（研究 README「這份沒做的事」、原型 main.js fileKind）。

const TEXT_EXT = ['csv', 'tsv', 'txt', 'text', 'tab']
const EXCEL_EXT = ['xlsx', 'xls', 'xlsm', 'xlsb', 'ods', 'numbers']

/** 檔名與 MIME → 'text'（讀它）、'excel'（請使用者另存 CSV）或 'other'（不收） */
export function fileKind(name, type) {
  const m = /\.([A-Za-z0-9]+)$/.exec(String(name ?? ''))
  const ext = m ? m[1].toLowerCase() : ''
  if (TEXT_EXT.includes(ext)) return 'text'
  if (EXCEL_EXT.includes(ext)) return 'excel'
  if (/^text\//.test(String(type ?? ''))) return 'text'
  return 'other'
}

/** 檔案選擇器的 accept：文字檔加 Excel（選了 Excel 才說得出「請另存 CSV」） */
export const ACCEPT = [...TEXT_EXT, ...EXCEL_EXT].map((e) => `.${e}`).join(',') + ',text/plain,text/csv'

/**
 * 位元組 → 文字：有 BOM 的 UTF-16，再試嚴格的 UTF-8（UTF-8 的 BOM 由 TextDecoder 拿掉），
 * 再試 fallback（預設 Big5：繁中 Windows 的 Excel 存 CSV 是 Big5；英文頁傳 windows-1252），最後退回寬鬆的 UTF-8
 * @param {Uint8Array | ArrayBuffer} bytes
 * @param {string} [fallback] TextDecoder 認得的編碼名稱
 */
export function decodeBytes(bytes, fallback = 'big5') {
  const u8 = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes)
  if (u8.length >= 2 && u8[0] === 0xff && u8[1] === 0xfe) return new TextDecoder('utf-16le').decode(u8.subarray(2))
  if (u8.length >= 2 && u8[0] === 0xfe && u8[1] === 0xff) return new TextDecoder('utf-16be').decode(u8.subarray(2))
  try { return new TextDecoder('utf-8', { fatal: true }).decode(u8) } catch { /* 不是 UTF-8 */ }
  try { return new TextDecoder(fallback).decode(u8) } catch { /* 沒有這個解碼器 */ }
  return new TextDecoder('utf-8').decode(u8)
}

/** 拖放或貼上的 DataTransfer 裡第一個檔案（不分種類，由呼叫端用 fileKind 判斷，才講得出為什麼不收） */
export function firstFileOf(data) {
  if (!data) return null
  const files = Array.from(data.files ?? [])
  if (files.length) return files[0]
  for (const it of Array.from(data.items ?? [])) {
    if (it.kind !== 'file') continue
    const f = it.getAsFile()
    if (f) return f
  }
  return null
}

/** 不是 UTF-8 時用哪個編碼讀：英文頁多半是歐美 Windows 的 Excel（Muñoz、Zoë 用 Big5 解會變亂碼），其他是 Big5 @param {string} locale */
export const encodingOf = (locale) => (/^en\b/i.test(locale) ? 'windows-1252' : 'big5')

/** 上限：名單檔超過 5 MB 多半選錯檔了，也避免手機記憶體不夠 */
export const MAX_BYTES = 5 * 1024 * 1024

/**
 * 讀一個 File（或 Blob 加 name）：回 { ok: true, text } 或 { ok: false, reason }，
 * reason 是 'excel'、'type'、'empty'、'tooBig'、'unreadable'，對到 messages/tool 的 file.errors.<reason>
 * @param {{ name?: string, type?: string, size: number, arrayBuffer(): Promise<ArrayBuffer> }} file
 * @param {string} [fallback] 不是 UTF-8 時用的編碼，見 decodeBytes
 * @returns {Promise<{ ok: true, text: string } | { ok: false, reason: 'excel' | 'type' | 'empty' | 'tooBig' | 'unreadable' }>}
 */
export async function readTextFile(file, fallback) {
  const kind = fileKind(file?.name, file?.type)
  if (kind === 'excel') return { ok: false, reason: 'excel' }
  if (kind !== 'text') return { ok: false, reason: 'type' }
  if (!file.size) return { ok: false, reason: 'empty' }
  if (file.size > MAX_BYTES) return { ok: false, reason: 'tooBig' }
  /** @type {ArrayBuffer} */
  let bytes
  // 只存在雲端、選好後被移走或改過的檔案：瀏覽器讀不到，會丟例外
  try { bytes = await file.arrayBuffer() } catch { return { ok: false, reason: 'unreadable' } }
  const text = decodeBytes(new Uint8Array(bytes), fallback)
  if (!text.trim()) return { ok: false, reason: 'empty' }
  return { ok: true, text }
}
