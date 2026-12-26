// 這一欄多半是電話、信箱、身分證字號、地址、生日：開獎時預設不放上大螢幕，要顯示由主辦人自己選（總管 2026-12-27 定）。
// 以前預設顯示名字以外的第一欄，名單只有「姓名、電話」時，得獎人的電話會直接上大螢幕。
// 只管「預設要不要顯示」：準備名單的畫面照樣看得到，匯出的檔照樣有，抽到誰不受影響。
// 員工編號、學號、分機、座位、票號不能藏：主辦人靠它認人。遮過的（0912***678）是準備好要給大家看的，也不藏

const PHONE_HEAD = /電話|手機|行動|門號|[聯連][絡繫]|\b(?:phone|mobile|cell|tel|telephone|contact|whatsapp)\b/i
const ID_HEAD = /身[分份]證|居留證|護照|統一證號|\b(?:national id|passport|ssn|social security)\b/i
const ADDRESS_HEAD = /地址|住址|住處|\baddress\b/i
const BIRTH_HEAD = /生日|出生|birth|\bdob\b/i
/** 地址、生日：藏起來，但不拿末幾碼分人 @param {string} label */
export const isPlaceOrBirth = (label) => ADDRESS_HEAD.test(label) || BIRTH_HEAD.test(label)
/** 欄名說是編號、座位、日期：格子裡的數字再像電話、證號、生日也不是 */
const CODE_HEAD = /編號|代號|代碼|工號|員編|學號|座號|座位|桌|票|券|序號|單號|統編|發票|卡號|車牌|郵遞|金額|抽獎|摸彩|號碼牌|分機|[^\s]\s*\bid\b|\b(?:ext|extension|employee|staff|member|student|badge|seat|table|ticket|order|invoice|zip|postal|sku|code|amount|raffle|number|no)\b/i
const DATE_HEAD = /日期|時間|到職|入職|報到|戳記|日$|\b(?:date|time|hired?|joined|start|since)\b/i

const EMPTY = /^(?:[-—–xX]+|[無否]|沒有|n\/?a|none|no|nil)?$/i
/** 主辦人自己遮過一部分的 */
const MASKED = /[*＊●○◯•]|\d[xX]{2,}|[xX]{2,}[-\s]?\d/
const MAIL = /[^\s@]@[^\s@]+\.[^\s@]/
/** 不看欄名就認得的電話。不用往回看的寫法，舊 iPhone 讀不進去 */
const PHONE = new RegExp([
  '(?:^|[^\\d(])\\(?09\\d{2}\\)?[-\\s.]?\\d{3}[-\\s.]?\\d{3}(?!\\d)', // 0912-345-678
  '^9\\d{2}[-\\s.]?\\d{3}[-\\s.]?\\d{3}$', // Excel 把開頭的 0 吃掉
  '\\+\\s?\\d{1,3}[-\\s().]*\\d[-\\d\\s().]{5,}\\d', // +886 912 345 678
  '(?:^|\\D)886[-\\s]?9\\d{2}[-\\s]?\\d{3}[-\\s]?\\d{3}(?!\\d)',
  '(?:^|[^\\d(])\\(?0[1-9]\\d{0,3}\\)?[-\\s.]\\s?\\d{3,4}[-\\s.]?\\d{3,4}(?!\\d)', // 02-2345-6789、090-1234-5678
  '^\\(0[1-9]\\d{0,2}\\)\\s?\\d{3,4}[-\\s.]?\\d{3,4}(?!\\d)', // (02)2345-6789、(02)23456789
  '^0[2-8]\\d{7,8}(?!\\d)', // 0223456789
  '(?:^|[^\\d(])(?:1[-\\s.])?\\(?[2-9]\\d{2}\\)?[-\\s.]\\s?\\d{3}[-\\s.]\\d{4}(?!\\d)', // (555) 123-4567
  '(?:^|\\D)1[3-9]\\d[-\\s]?\\d{4}[-\\s]?\\d{4}(?!\\d)', // 138 1234 5678
].join('|'))
/** 手機，隔開的地方不一定：0912-34-5678 */
const MOBILE = /^09\d{8}$/
/** 美國電話不加橫線的十位數，跟十位數的編號長得一樣。有橫線的不看這個：2026-01-0001 是員工編號 */
const TEN = /^1?[2-9]\d{2}[2-9]\d{6}$/
/** 電話後面接著分機：2345-6789#12 */
const WITH_EXT = /^\d{3,4}[-\s]?\d{4}\s*(?:#|轉|分機|ext|x)/i
const EXT_HEAD = /分機|\bext\b|extension/i
const TW_ID = /^[A-Z][A-D1289]\d{8}$/i
const TW_ADDRESS = /(?:路|街|大道|巷|弄|段)\s*\d+\s*(?:[之-]\s*\d+\s*)?號|[縣市區鄉鎮村里].*[路街道巷弄段鄰村里].*\d\s*(?:之\s*\d+\s*)?號/
const US_ADDRESS = /^\d+[a-z]?\s+(?:[\w.'’-]+\s+){1,4}(?:st|street|ave|avenue|rd|road|blvd|boulevard|dr|drive|ln|lane|way|ct|court|pl|place|pkwy|parkway|cir|circle|ter|terrace|hwy|highway)\b|\bp\.?\s?o\.?\s?box\s*\d/i
/** 沒有欄名時看年份：西元 2014、民國 103 年以前的當生日。再後面的分不出是生日還是到職日，照顯示 */
const OLD_DATE = /^(?:19[3-9]\d|200\d|201[0-4])\s*[-/.年]\s*\d{1,2}\s*[-/.月]\s*\d{1,2}|^(?:19[3-9]\d|200\d|201[0-4])(?:0[1-9]|1[0-2])(?:0[1-9]|[12]\d|3[01])$|^\d{1,2}[-/.]\d{1,2}[-/.](?:19[3-9]\d|200\d|201[0-4])$|^(?:[a-z]{3,9}\.?\s+\d{1,2}(?:st|nd|rd|th)?,?|\d{1,2}\s+[a-z]{3,9}\.?,?)\s+(?:19[3-9]\d|200\d|201[0-4])$|^(?:民國\s*)?(?:[3-9]\d|10[0-3])\s*[-/.年]\s*\d{1,2}\s*[-/.月]\s*\d{1,2}\s*日?$/i
/** 欄名說是生日：有月也有日才算，只寫「5 月」的不是 */
const DAY = /^(?:0[1-9]|1[0-2])(?:[0-2]\d|3[01])$|\d{1,4}\s*[-/.年月]\s*\d{1,2}|^\d{6,8}$|\b(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?\s+\d{1,2}\b|\b\d{1,2}\s+(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)/i

/** 全形的數字、橫線、括號、字母換成半形；一格幾千字的只看前面 @param {unknown} v */
const plain = (v) => String(v ?? '').slice(0, 200).normalize('NFKC').replace(/[‐-―−]/g, '-').trim()

/** 拿掉隔開用的符號 @param {string} c */
const bare = (c) => c.replace(/[-\s.()]/g, '')

/** 身分證字號、居留證號最後一碼對得上 @param {string} id */
export function validId(id) {
  const at = (/** @type {string} */ c) => 'ABCDEFGHJKLMNPQRSTUVXYWZIO'.indexOf(c.toUpperCase()) + 10
  const first = at(id[0]), second = /\d/.test(id[1]) ? Number(id[1]) : at(id[1]) % 10
  let sum = Math.floor(first / 10) + (first % 10) * 9 + second * 8
  for (let i = 2; i < 9; i++) sum += Number(id[i]) * (9 - i)
  return (sum + Number(id[9])) % 10 === 0
}

/**
 * 這一欄多半是不該上大螢幕的個人資料
 * @param {string | null | undefined} label 欄名；沒有欄名時是「第 2 欄」或空的
 * @param {readonly unknown[]} values 這一欄每一格
 * @returns {boolean}
 */
export function isPrivateColumn(label, values) {
  const cells = values.map(plain).filter((c) => !EMPTY.test(c))
  // 欄名那一列沒認出來時，會是這一欄的第一格：「物流單號、900000001」
  const head = `${plain(label)} ${cells[0] && cells[0].length <= 12 && !/\d/.test(cells[0]) ? cells[0] : ''}`.trim()
  if (!cells.length) return false
  const phoneHead = PHONE_HEAD.test(head), idHead = ID_HEAD.test(head), birthHead = BIRTH_HEAD.test(head), addressHead = ADDRESS_HEAD.test(head)
  const code = CODE_HEAD.test(head) && !phoneHead && !idHead && !birthHead
  // 學號也有一個字母加九個數字的（C110156101），但是開頭都一樣；身分證字號每個人不一樣
  const ids = cells.filter((c) => TW_ID.test(c)), mixed = new Set(ids.map((c) => c.slice(0, 4).toUpperCase())).size > ids.length / 2
  // 編號開頭都一樣（2026000123、2026000124）；電話每個人不一樣
  const tens = cells.filter((c) => TEN.test(c)), dialed = new Set(tens.map((c) => c.slice(-10, -4))).size > tens.length / 2
  // 「電話分機」整欄只有分機的照樣顯示：要是完整的電話才算
  const extHead = EXT_HEAD.test(head), full = (/** @type {string} */ c) => PHONE.test(c) || MOBILE.test(bare(c))
  const hit = cells.filter((c) => {
    if (MASKED.test(c)) return false
    if (MAIL.test(c) || TW_ADDRESS.test(c) || US_ADDRESS.test(c)) return true
    const size = c.replace(/[^\da-z]/gi, '').length
    if (phoneHead && (c.replace(/\D/g, '').length >= (extHead ? 8 : 7) || (extHead && WITH_EXT.test(c)) || /line|wechat|微信|@/i.test(c))) return true
    if (idHead && size >= 6 && /\d/.test(c)) return true
    if (addressHead && /\d|[路街巷村]/.test(c)) return true
    if (birthHead) return DAY.test(c)
    if (code) return extHead && c.replace(/\D/g, '').length >= 8 // 欄名只寫「分機」，填的是完整電話：分機沒有這麼長
    return full(c) || (dialed && TEN.test(c)) || (TW_ID.test(c) && (mixed || validId(c))) || (!DATE_HEAD.test(head) && OLD_DATE.test(c))
  })
  return hit.length > cells.length / 2
}

/** 名單裡的這一欄 @param {string} label @param {readonly { extra?: Record<string, string> }[]} people */
export const isPrivateLabel = (label, people) => isPrivateColumn(label, people.map((p) => p.extra?.[label]))
