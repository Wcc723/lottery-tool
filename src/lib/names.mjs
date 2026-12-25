// 把貼上的文字變成名單（原型 core/names.js 移植）：CRLF／CR／LF、RFC 4180 的引號 CSV、Excel 複製的 TSV、一行一個名字、
// 一行用逗號或「、」隔開的名字、表頭判斷、同名、號碼範圍與「跳過這些號碼」。純函式，沒有 DOM，src/lib/names.test.mjs。
//
// 顯示用的字由呼叫端傳：沒有表頭時的欄名（defaultLabel，例如訊息檔的「第 {n} 欄」「Column {n}」）、
// 合併姓與名之後的那一欄（nameLabel）。下面的表頭字表（姓名、部門、Name、Grade…）是判斷規則，不是文案，不進訊息檔。
//
// 用法：
//   parse(text, { nameCol, header: 'auto' | true | false, defaultLabel: (i) => t('session.column', { n: i + 1 }) })
//     → { mode, rows, header, columns, nameCol, people: [{ id: 'r1', name, extra: { 部門: '部門 1' } }], skippedBlank, duplicates, count, joined, titles }
//   fromRange(1, 40, [7, 23])   → [{ id: 'n1', name: '1', extra: {} }, …]；不合法回 []，超過 MAX_RANGE 丟 RangeError
//   rangeCount(1, 40, [7, 23])  → 38（不合法回 -1）
//   parseExclude('3、7，10～12') → [3, 7, 10, 11, 12]

/**
 * @typedef {object} Person 名單上的一筆
 * @property {string} id 列號 r1、r2…（名單）、n7（號碼）；同一個人的第二筆起由 draw.create 接 #2、#3
 * @property {string} name
 * @property {Record<string, string>} extra 其他欄位：欄名 → 值
 * @property {string} [key] 同一個人有好幾筆時共用的 key（貼上留言每則各算）；沒給就是 id 去掉結尾的 #n
 */

/**
 * @typedef {object} ParseResult
 * @property {'empty' | 'csv' | 'tsv' | 'list' | 'lines'} mode 判斷出來的格式
 * @property {string[][]} rows 去掉空白列與表頭後的資料列
 * @property {string[] | null} header 表頭列；沒有表頭是 null
 * @property {string[]} columns 每一欄的名稱（表頭，或 defaultLabel 給的字），不重複
 * @property {number} nameCol 名字在哪一欄（0 起算）
 * @property {Person[]} people
 * @property {number} skippedBlank 略過的空白列與名字空白的列
 * @property {{ name: string, count: number }[]} duplicates 出現超過一次的名字
 * @property {number} count people.length
 * @property {boolean} joined joinNames 把姓與名合成一欄了
 * @property {string[]} titles 沒算進名單的標題列（表頭上面的「2026 尾牙抽獎名單」、下面又出現一次的表頭），每列第一格的字
 */

/**
 * @typedef {object} ParseOptions
 * @property {number | null} [nameCol] 指定名字在哪一欄；不給就看表頭
 * @property {'auto' | boolean} [header] 第一列是不是表頭，預設 'auto'
 * @property {(i: number) => string} [defaultLabel] 沒有表頭時第 i 欄（0 起算）的名稱；不給是 '#1'、'#2'（介面一律要傳訊息檔的字）
 * @property {boolean} [joinNames] 美式名冊：Last Name、First Name 兩欄，或每行都是「Smith, John」，合成一個名字「John Smith」
 * @property {string} [nameLabel] joinNames 合併後那一欄的名稱（例如訊息檔的「Name」）；不給沿用 First Name 那一欄的表頭
 */

export const MAX_RANGE = 100000

const HEADER_CJK = ['姓名', '名字', '名稱', '部門', '單位', '編號', '員編', '員工編號', '工號', '學號', '座號', '班級', '年級',
  '性別', '組別', '分組', '職稱', '電話', '手機', '信箱', '帳號', '暱稱', '備註', '公司', '科系', '英文名', '中文名']
/**
 * 也常常就是資料的字（總公司、台北分公司、資訊部門、三年級、行政單位）：整格就是它，或前面接的是表頭才會用的字（所屬部門、聯絡電話），才算表頭。
 * 以前只看結尾，第一個人的部門是「總公司」時整列被當成標題，那個人永遠抽不到（2026-12-25）
 */
const ALSO_DATA = new Set(['部門', '單位', '公司', '班級', '年級', '組別', '分組', '科系', '電話', '手機', '備註', '英文名', '中文名'])
const HEADER_PREFIX = /^(所屬|所在|服務|任職|就讀|目前|現職|現任|原|您的|你的|員工|學生|會員|同仁|公司|個人|工作|隸屬|家長|緊急|緊急聯絡|主要|聯絡|連絡|行動|主辦|協辦|參賽|參加|報名|推薦|畢業|其他|派駐|抽獎)$/
/** 「無帳號」「未填姓名」「缺英文名」「待補電話」是備註欄的資料 */
const NOT_HEADER = /^(無|沒|未|不|缺|少|待|補|漏|忘|請|需|要|改|換|更正|更改|同名|重複|共用|確認|核對|查)/
const HEADER_LATIN = ['name', 'names', 'first name', 'last name', 'full name', 'given name', 'family name', 'student', 'students',
  'student name', 'department', 'dept', 'team', 'gender', 'sex', 'group', 'grade', 'class', 'email', 'e-mail', 'id',
  'number', 'title', 'role', 'nickname', 'seat', 'company', 'phone', 'note', 'notes', 'period']
const NAME_CJK = ['姓名', '名字', '名稱', '暱稱', '帳號', '英文名', '中文名']
const NAME_LATIN = /^((first|last|full|given|student|display|employee|staff|member|guest|participant|attendee|contact|your) |user ?)?names?$|^students?$|^nickname$|^username$/

/** 全形數字換成半形 @param {unknown} s @returns {string} */
export function normalizeDigits(s) {
  return String(s ?? '').replace(/[０-９]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xFEE0))
}

/** @param {unknown} c */
const cleanCell = (c) => String(c ?? '').replace(/[:：]\s*$/, '').trim()
/** @param {string} s */
const isCjk = (s) => /[㐀-鿿豈-﫿]/.test(s)
/**
 * 比對欄名用的字：去掉前後的必填星號、中文字中間的空格（「姓　名」「部 門」是 Excel 常見的排法）、
 * 「姓名（必填）」的括號、「姓名 Name」的另一種語言。括號和雙語只認「姓名」「Name」，「公司（台北）」是資料
 * @param {unknown} cell
 */
function headerText(cell) {
  let c = cleanCell(cell).replace(/^[*＊※\s]+|[*＊\s]+$/g, '')
  if (isCjk(c) && !/[a-z\d]/i.test(c)) c = c.replace(/\s+/g, '')
  c = c.replace(/^((?:.*姓\s*名)|名字|(?:[a-z]+ )?names?)\s*[（(［[][^）)］\]]*[）)］\]]$/i, '$1').replace(/\s+$/, '')
  c = c.replace(/^(.*姓\s*名|名字)\s*[/／|｜]?\s*(?:[a-z]+ )?names?$/i, '$1').replace(/^(?:[a-z]+ )?names?\s*[/／|｜]?\s*(姓\s*名|名字)$/i, '$1')
  return isCjk(c) ? c.replace(/\s+/g, '') : c.toLowerCase().replace(/\s+/g, ' ')
}

/** 這格看起來像表頭（姓名、部門、Name、Grade…，中文也認「員工姓名」「所屬部門」） @param {unknown} cell */
export function isHeaderCell(cell) {
  const c = headerText(cell)
  if (!c || c[0] === '@') return false
  if (isCjk(c)) {
    if (c.length > 8) return false
    return HEADER_CJK.some((w) => {
      if (c === w) return true
      if (c.length <= w.length || c.slice(-w.length) !== w) return false
      const before = c.slice(0, -w.length)
      return ALSO_DATA.has(w) ? HEADER_PREFIX.test(before) : !NOT_HEADER.test(before)
    })
  }
  return HEADER_LATIN.includes(c) || NAME_LATIN.test(c)
}

/** 這格表頭是名字那一欄 @param {unknown} cell */
export function isNameHeader(cell) {
  const c = headerText(cell)
  if (!c || !isHeaderCell(cell)) return false
  return isCjk(c) ? NAME_CJK.some((w) => c.endsWith(w)) : NAME_LATIN.test(c)
}

/** 人的姓名欄：「姓名」「學生姓名」「Full Name」。「公司名稱」「員工帳號」不算 @param {unknown} cell */
const isRealName = (cell) => { const c = headerText(cell); return isNameHeader(cell) && (isCjk(c) ? /(姓名|名字|英文名|中文名)$/.test(c) : /names?$/.test(c) && !/^(user ?|display )/.test(c)) }
/** 只可能是欄名、不會是資料的名字欄（Student 也常是身分欄的資料，「共用帳號」也是） @param {unknown} cell */
const isSureName = (cell) => isRealName(cell) || /^(名稱|暱稱|帳號|(user|display) ?name|nickname)$/.test(isNameHeader(cell) ? headerText(cell) : '')
/** 整格就是「姓名」「Name」：放在哪一列都不會是人 @param {unknown} cell */
const isPlainName = (cell) => /^(姓名|名字|中文姓名|英文姓名|員工姓名|學生姓名|(full |employee |student )?names?)$/.test(headerText(cell))

/** 活動、名單的標題才會有的字。公司名稱要寫到「有限公司」：只寫「大同」分不出是標題還是人 */
const TITLE_RE = /名單|名冊|名條|清單|總表|一覽|抽獎|摸彩|尾牙|春酒|晚會|活動|聚餐|餐敘|年會|大會|旅遊|報名|簽到|出席|參加|製表|日期|時間|人數|有限公司|年度|學年|(?<![a-z\d_])20\d\d(?!\d)|\b(raffle|roster|list|party|giveaway|drawing|attendees|participants|employees|entries|sign[- ]?(up|in)|date)\b/i
/** 合併儲存格的標題：單位的名字 */
const ORG_RE = /(集團|公司|企業|醫院|診所|學校|大學|國小|國中|高中|工會|協會|基金會|委員會|福委會|中心)$|\b(inc|corp|llc|ltd|company|school|church|club)\.?$/i
/** @param {string[]} r */
const filled = (r) => r.filter((c) => c !== '')
/**
 * 表頭上面的這一列是標題，不是人。寧可認不出來：認錯會有人抽不到，沒認出來的留在名單裡
 *   - 只有一格有字：寫著名單、尾牙、年份，或是從表格複製的合併儲存格（後面跟著空的格子）而且是單位的名字
 *   - 「部門　業務部」「日期：1/16」這種說明列
 * @param {string[]} r
 * @param {number} width 表頭有幾格
 */
function isTitleRow(r, width) {
  const cells = filled(r)
  if (/^@|^[\d\s]+$/.test(cells[0])) return false // 帳號、代號
  if (cells.length === 1) return TITLE_RE.test(cells[0]) || (width > 1 && r.length >= width && ORG_RE.test(cells[0])) || /^(部門|單位|公司|班級|地點|主辦)[^:：]{0,4}[:：]/.test(cells[0])
  return isHeaderCell(cells[0]) || TITLE_RE.test(cells[0])
}

/**
 * 表頭在第幾列，沒有回 -1。Excel 的名單常在表頭上面放一兩列標題，以前只看第一列，
 * 「2026 尾牙抽獎名單」和「姓名」就變成可以抽的人（2026-12-25）
 * @param {string[][]} rows 去掉空白列之後
 */
function headerRow(rows) {
  if (rows[0]?.some(isSureName)) return 0
  for (let k = 1; k < Math.min(rows.length, 5); k++) {
    const cells = filled(rows[k])
    // 上面已經有好幾格的人了：整列都是欄名，或第一格和另一格是欄名（「班別、姓名、桌號、T恤尺寸」）才算，「林怡、學員、姓名」是備註欄寫著姓名的人
    const field = (/** @type {string} */ c) => isHeaderCell(c) || MORE_HEADER.test(headerText(c))
    const many = rows.slice(0, k).some((r) => filled(r).length > 1 && !isTitleRow(r, rows[k].length))
    const sure = cells.length === 1 ? isPlainName(cells[0]) : cells.some(isSureName) && (many ? cells.every(headerLike) || (field(cells[0]) && cells.filter(field).length >= 2) : cells.filter(headerLike).length >= 2)
    if (sure) return k
  }
  return looksLikeHeader(rows) ? 0 : -1
}

/** 一看就是資料的格子：常見的姓加兩個字、Email、員編、電話 */
const PERSON_RE = /^[陳林黃張李王吳劉蔡楊許鄭謝郭洪邱曾廖賴徐周葉蘇莊呂江何羅高蕭潘簡朱鍾彭游詹胡施沈余趙盧梁顏柯翁魏孫戴范方宋鄧杜傅侯曹薛丁卓馬阮董溫唐藍石蔣田康鄒白涂尤巫韓龔嚴黎姚][㐀-鿿]{2}$/
const DATA_RE = /@|^[a-z]{0,3}[- ]?\d{3,}$|^[\d() +-]{7,}$/i
/** 不是人名的字：部門、桌次、職稱的結尾，或整格是部門、男女。只看結尾會碰巧撞到人名，所以要一整欄大多是這種才算 */
const GROUP_RE = /(部|處|課|組|班|室|科|系|隊|店|廠|桌|中心|年級|公司|門市|辦公室|經理|主任|專員|助理|秘書|總監|工程師|設計師|[部處課組科店廠]長)$|^(人資|人事|研發|行銷|財務|會計|業務|工程|客服|資訊|總務|法務|企劃|採購|行政|生產|品管|管理|男|女|葷|素|葷食|素食|hr|it|sales|marketing|finance)$/i
/** 「張經理」「黃主任」是人，不是職稱欄 */
const CALLED_RE = /^[陳林黃張李王吳劉蔡楊許鄭謝郭洪邱曾廖賴徐周葉蘇莊呂江何羅高蕭潘簡朱鍾彭游詹胡施沈余趙盧梁顏柯翁魏孫戴范方宋鄧杜傅侯曹薛丁卓馬阮董溫唐藍石蔣田康鄒白涂尤巫韓龔嚴黎姚](經理|主任|專員|助理|秘書|總監|工程師|設計師|[部處課組科店廠]長)$/
/** 員編、電話、Email */
const CODE_RE = /^[a-z]{0,3}[- ]?\d+$|^[\d() +-]{7,}$|^[^@\s]+@[^@\s]+$/i
/** 指人的欄名。單獨看不算表頭：「員工」「會員」也是身分欄的資料 @param {unknown} cell */
const isPersonHeader = (cell) => /^(本名|中文|花名|學員|夥伴|玩家|代表|校友|學生|員工|同仁|同學|會員|人員|成員|組員|隊員|來賓|貴賓|聯絡人|參加者|參加人|與會者|出席者|出席人|報名者|報名人|得獎者|得獎人|中獎人|participants?|employees?|members?|guests?|attendees?|students?)$/.test(headerText(cell))
/** 旁邊還有別的欄時，「提名者」「領獎人」「社員」也是指人的欄名；只有一欄時不算，「抽獎達人」是暱稱 @param {string} cell */
const isPersonColumn = (cell) => { const c = headerText(cell); return isPersonHeader(c) || (/^[㐀-鿿]{1,3}(者|人|員|對象)$/.test(c) && !PERSON_RE.test(c)) }
/** 別的欄名：單獨出現看不出是表頭，整列都是欄名時才算數 */
const MORE_HEADER = /^(班別|桌次|桌號|隊名|處別|科別|社團|名次|序號|分機|地址|電子郵件|郵件|餐點|葷素|狀態|簽到|簽名|分隊|小隊|隊別|梯次|攤號|攤位|房號|車號|車次|樓層|區域|地區|縣市|備註欄|是否.{1,4})$/
/** @param {string} cell */
const headerLike = (cell) => isHeaderCell(cell) || isPersonColumn(cell) || MORE_HEADER.test(headerText(cell))
/** 寫著「名稱」「帳號」但不是人：部門名稱、公司名稱、員工帳號 @param {string} cell */
const isOrgName = (cell) => /^(公司|廠商|部門|單位|班級|組別|分組|科系|學校|課程|活動|獎品|商品|產品|門市|店|隊伍|社團)名稱$|^員工帳號$/.test(headerText(cell))
/** 名單是廠商、公司時，這幾欄只是窗口：「廠商名稱、聯絡人」抽的是廠商 @param {string} cell */
const isContact = (cell) => /^(聯絡人|連絡人|聯絡窗口|代表|代表人|負責人|承辦人|窗口)$/.test(headerText(cell))
/** 表單匯出的「請填寫姓名」。備註欄也會這樣寫，所以只在單欄的第一行、或已經確定是表頭時看 @param {string} cell */
const isPrompt = (cell) => /^請(填寫|輸入|填入|留下)(您的|你的)?(中文|真實)?(姓名|名字|暱稱|帳號|名稱)$/.test(headerText(cell))
/** @param {string} cell */
const isOtherName = (cell) => /(英文名|中文名)$/.test(headerText(cell))
/**
 * 名字在表頭的哪一欄；看不出來回 -1。由左到右第一個像人名的欄（姓名、暱稱、帳號），再來是「員工」「參加者」、「英文名」，
 * 最後才是「部門名稱」：「部門名稱、姓名」以前抽到部門（2026-12-25）
 * @param {string[]} header
 */
export function nameColOf(header) {
  const vendor = header.some((c) => /^(公司|廠商|店家|商家|攤商)名稱$/.test(headerText(c)))
  for (const is of [(/** @type {string} */ c) => (isNameHeader(c) && !isOrgName(c) && !isOtherName(c)) || isPrompt(c), (/** @type {string} */ c) => isPersonColumn(c) && !isContact(c), isOtherName, vendor ? isNameHeader : isPersonColumn, isNameHeader, isPersonColumn]) {
    const i = header.findIndex(is)
    if (i >= 0) return i
  }
  return -1
}

/** 資料中間又出現一次的表頭：每一格都是欄名，而且有「姓名」「Name」。備註欄寫著「姓名」的那一列是人 @param {string[]} r */
const isHeaderAgain = (r) => /[姓名]|name/i.test(r.join()) && r.some(isPlainName) && filled(r).every(headerLike)
/**
 * 兩張表接著貼：中間的表頭、表頭上面那一列「…名單」都不是人；第二張表欄位順序不一樣時，照它自己的表頭把每一欄搬到第一張表的位置，
 * 第一張表沒有的欄接在後面
 * @param {string[][]} rows
 * @param {string[]} header 多出來的欄名會加進去
 * @param {string[]} titles 略過的列記在這裡
 */
function dropRepeated(rows, header, titles) {
  const raw = header.join('\t')
  const col = Math.max(nameColOf(header), 0)
  const named = header.some(isSureName) || header.some(isPersonHeader)
  /** @type {number[] | null} */
  let from = null
  /** @type {string[][]} */
  const out = []
  for (const r of rows) {
    if ((named && r.join('\t') === raw) || isHeaderAgain(r)) {
      const last = out[out.length - 1]
      if (last && filled(last).length === 1 && /名單|名冊|名條|清單|總表|一覽/.test(filled(last)[0])) titles.push(filled(/** @type {string[]} */ (out.pop()))[0])
      titles.push(filled(r)[0])
      if (r.join('\t') === raw) { from = null; continue }
      const mine = r.map(headerText)
      const me = nameColOf(r)
      const used = new Set([me])
      from = header.map((h, i) => {
        if (i === col) return me
        const at = mine.findIndex((w, k) => w !== '' && w === headerText(h) && !used.has(k))
        if (at >= 0) used.add(at)
        return at
      })
      mine.forEach((w, k) => { if (w && !used.has(k)) { header.push(r[k]); /** @type {number[]} */ (from).push(k) } })
    } else if (!from) out.push(r)
    else {
      const x = from.map((i) => r[i] ?? '')
      // 只有一格有字的是名字，照放在名字那一欄
      out.push(!x[col] && filled(r).length === 1 ? x.map((c, i) => (i === col ? filled(r)[0] : '')) : x)
    }
  }
  return out
}

/**
 * 第一列是不是表頭。有「姓名」「Name」這種欄名就是；只有「部門」「公司」「Student」這種也可能是資料的字時，
 * 同一欄下面又出現一樣的字、或這一列還有姓名、員編、Email，就是第一個人的資料
 * @param {string[][]} rows
 */
function looksLikeHeader(rows) {
  const row = rows[0]
  if (!row) return false
  // 下面又有一樣的字就是資料；整列一模一樣的「員工、部門」是第二張表的表頭，不算
  const twice = row.length > 1 && isPersonHeader(row[0]) ? row.join('\t') : null
  if (row.length === 1 && isPrompt(row[0])) return true
  const again = (/** @type {number} */ i) => rows.some((r, k) => k > 0 && cleanCell(r[i]) === cleanCell(row[i]) && r.join('\t') !== twice)
  // 只有一欄、第一行是「參加者」「員工」，下面大多是人名。「老師、學生、家長」是抽身分，不是表頭
  if (row.length === 1 && isPersonHeader(row[0])) return !again(0) && (/^(參加|與會|出席|報名|得獎|中獎|participant|attendee|guest)/.test(headerText(row[0])) || rows.filter((r) => PERSON_RE.test(r[0])).length * 2 >= rows.length - 1)
  // 「員工、工作單位」「學生、家長電話」：第一格指人、其他格的結尾是欄名
  if (row.length > 1 && isPersonColumn(row[0]) && !again(0) && row.slice(1).some((c) => HEADER_CJK.some((w) => headerText(c).endsWith(w)))) return true
  // 「名次、得獎者、獎金」「社團、隊員」
  if (row.length > 1 && headerLike(row[0]) && row.slice(1).some((c, i) => isPersonColumn(c) && !again(i + 1))) return true
  if (!row.some(isHeaderCell)) return false
  if (row.some(isSureName)) return true
  if (row.some((c) => DATA_RE.test(c) || (PERSON_RE.test(c) && !isHeaderCell(c)))) return false
  // 「Alex, Student」：身分欄的資料
  if (/^students?$/.test(headerText(row[1] ?? '')) && row.filter(isHeaderCell).length === 1) return false
  return row.some((c, i) => isHeaderCell(c) && !again(i))
}

/**
 * 每行用全形逗號隔開、看得出是「姓名，部門」的表格 → 一行一位；看不出來回 null（每一段都當名字，照舊）。
 * 以前每個部門都變成參加者（2026-12-25）。只收有把握的：有一欄大多是部門，其他欄是部門或編號；
 * 「王小明，李小華」是兩個人，「阿傑，Mia88」也是
 * @param {string[]} lines 有字的行
 * @returns {string[][] | null}
 */
function commaTable(lines) {
  if (lines.length < 2 || lines.some((l) => /[、\t]/.test(l))) return null
  const rows = lines.map((l) => l.split('，').map((c) => c.trim()))
  const width = Math.max(...rows.map((r) => r.length))
  if (width < 2 || rows.filter((r) => r.length === width).length < rows.length * 0.8) return null
  if (rows[0].length > 1 && rows[0].every(headerLike) && nameColOf(rows[0]) >= 0) return rows
  /** 這一欄大多是這種 @param {number} i @param {(c: string) => boolean} is */
  const mostly = (i, is) => rows.filter((r) => is(r[i] ?? '')).length >= rows.length * 0.8
  const group = (/** @type {string} */ c) => GROUP_RE.test(c) && !CALLED_RE.test(c)
  const rest = Array.from({ length: width - 1 }, (_, i) => i + 1)
  return !mostly(0, group) && rest.some((i) => mostly(i, group)) && rest.every((i) => mostly(i, (c) => c === '' || group(c) || CODE_RE.test(c))) ? rows : null
}

/**
 * RFC 4180 的解析，分隔字可以換。引號沒關上回 null
 * @param {string} text
 * @param {string} delim
 * @param {boolean} quotes
 * @returns {string[][] | null}
 */
function delimited(text, delim, quotes) {
  /** @type {string[][]} */
  const rows = []
  /** @type {string[]} */
  let row = []
  let field = ''
  let inQuotes = false
  let i = 0
  const n = text.length
  while (i < n) {
    const c = text[i]
    if (inQuotes) {
      if (c === '"') {
        if (text[i + 1] === '"') { field += '"'; i += 2; continue }
        inQuotes = false; i++; continue
      }
      field += c; i++; continue
    }
    if (quotes && c === '"' && field.trim() === '') { inQuotes = true; field = ''; i++; continue }
    if (c === delim) { row.push(field); field = ''; i++; continue }
    if (c === '\r' || c === '\n') {
      row.push(field); rows.push(row); row = []; field = ''
      i += (c === '\r' && text[i + 1] === '\n') ? 2 : 1
      continue
    }
    field += c; i++
  }
  if (inQuotes) return null
  if (field !== '' || row.length) { row.push(field); rows.push(row) }
  return rows
}

/**
 * 原始的 RFC 4180 列（不判斷表頭、不去空白）；引號沒關上回 null
 * @param {unknown} text
 * @param {string} [delim] 預設 ','
 * @returns {string[][] | null}
 */
export const parseDelimited = (text, delim = ',') => delimited(String(text ?? ''), delim, true)

/** @param {string[]} labels */
function uniqueLabels(labels) {
  /** @type {Record<string, boolean>} */
  const seen = Object.create(null)
  return labels.map((l) => {
    const base = l
    let k = 2
    while (seen[l]) { l = `${base} ${k}`; k++ }
    seen[l] = true
    return l
  })
}

const FIRST_RE = /^(first|given)( ?names?)?$/
const LAST_RE = /^(last|family|sur)( ?names?)?$/

/**
 * 名與姓在哪兩欄，或 null。有表頭：First Name 加 Last Name（given、family、surname 也算）。
 * 沒表頭：每一行都是「Last, First」（逗號後有空白、兩格都短、沒有數字或 @），美國學校名冊常見的匯出格式
 * @param {string[] | null} header
 * @param {string[][]} rows
 * @param {string} mode
 * @param {string[]} nonEmpty
 * @returns {{ first: number, last: number } | null}
 */
function nameParts(header, rows, mode, nonEmpty) {
  if (header) {
    let f = -1
    let l = -1
    header.forEach((h, i) => {
      const c = cleanCell(h).toLowerCase().replace(/\s+/g, ' ')
      if (f < 0 && FIRST_RE.test(c)) f = i
      else if (l < 0 && LAST_RE.test(c)) l = i
    })
    return f >= 0 && l >= 0 ? { first: f, last: l } : null
  }
  if (mode !== 'csv' || !rows.length) return null
  /** @param {string} c */
  const short = (c) => !!c && c.length <= 30 && !/[\d@]/.test(c) && c.split(/\s+/).length <= 3
  if (!rows.every((r) => r.length === 2 && short(r[0]) && short(r[1]))) return null
  if (!nonEmpty.every((l) => /^[^,]+,\s+\S[^,]*$/.test(l.trim()))) return null
  return { first: 1, last: 0 }
}

/**
 * 貼上的文字 → 名單
 * @param {unknown} input
 * @param {ParseOptions} [opts]
 * @returns {ParseResult}
 */
export function parse(input, opts = {}) {
  const headerOpt = opts.header == null ? 'auto' : opts.header
  const defaultLabel = opts.defaultLabel ?? ((/** @type {number} */ i) => `#${i + 1}`)
  const text = String(input ?? '').replace(/^﻿/, '')
  const lines = text.split(/\r\n|\r|\n/)
  const nonEmpty = lines.filter((l) => l.trim() !== '')
  /** @type {ParseResult} */
  const result = { mode: 'empty', rows: [], header: null, columns: [], nameCol: 0, people: [], skippedBlank: 0, duplicates: [], count: 0, joined: false, titles: [] }
  if (!nonEmpty.length) return result
  while (lines.length && lines[lines.length - 1].trim() === '') lines.pop()

  /** @type {string[][]} */
  let rows
  /** @type {ParseResult['mode']} */
  let mode
  /** @type {string[] | null} */
  let forcedHeader = null
  if (nonEmpty.some((l) => l.includes('\t'))) {
    mode = 'tsv'
    rows = delimited(text, '\t', true) || delimited(text, '\t', false) || []
  } else if (nonEmpty.length === 1) {
    const line = nonEmpty[0]
    if (/[,，、;；]/.test(line)) {
      // 一行有引號的 CSV（"Wang, Xiao Ming",Lee）：引號裡的逗號不切
      const quoted = line.includes('"') && !/[，、;；]/.test(line) ? delimited(line, ',', true) : null
      const tokens = quoted && quoted.length === 1 ? quoted[0] : line.split(/[,，、;；]/)
      const filled = tokens.filter((t) => t.trim() !== '')
      if (headerOpt === true || (headerOpt !== false && filled.length > 1 && filled.every(isHeaderCell))) {
        mode = 'csv'
        rows = []
        forcedHeader = filled.map(cleanCell)
      } else {
        mode = 'list'
        rows = tokens.map((t) => [t])
      }
    } else {
      mode = 'lines'
      rows = [[line]]
    }
  } else {
    const withComma = nonEmpty.filter((l) => l.includes(',')).length
    if (withComma >= Math.ceil(nonEmpty.length / 2)) {
      mode = 'csv'
      rows = delimited(text, ',', true) || delimited(text, ',', false) || []
    } else if (commaTable(nonEmpty)) {
      mode = 'csv'
      rows = /** @type {string[][]} */ (commaTable(nonEmpty))
    } else {
      mode = 'lines'
      rows = []
      for (const l of lines) {
        if (/[、，]/.test(l)) for (const t of l.split(/[、，]/)) rows.push([t])
        else rows.push([l])
      }
    }
  }

  let skipped = 0
  rows = rows.map((r) => r.map((c) => String(c).trim())).filter((r) => {
    const keep = r.some((c) => c !== '')
    if (!keep) skipped++
    return keep
  })

  let header = forcedHeader
  /** @type {string[]} */
  const titles = []
  if (!header && rows.length && headerOpt !== false) {
    const at = headerRow(rows)
    if (at >= 0 || headerOpt === true) {
      const above = rows.splice(0, Math.max(at, 0) + 1)
      const head = /** @type {string[]} */ (above.pop())
      const col = Math.max(nameColOf(head), 0)
      header = head
      // 表頭上面看起來是人的（自己先打幾個人、下面再貼表格）留在名單裡；只有一格有字就是名字，放到名字那一欄
      const own = above.filter((r) => !isTitleRow(r, head.length) || (titles.push(filled(r)[0]), false))
      rows.unshift(...own.map((r) => {
        if (filled(r).length === 1) return head.map((_, i) => (i === col ? filled(r)[0] : ''))
        // 上面這幾列沒有自己的表頭，欄位順序可能跟下面的表不一樣：名字那一欄是空的、是部門、或第一格才像人名，就跟第一格對調
        const here = r[col] ?? ''
        const from = !here ? Math.max(r.findIndex((c) => PERSON_RE.test(c)), 0) : (GROUP_RE.test(here) && !CALLED_RE.test(here) && !GROUP_RE.test(r[0])) || (PERSON_RE.test(r[0]) && !PERSON_RE.test(here)) ? 0 : col
        return Array.from({ length: Math.max(r.length, head.length) }, (_, i) => (i === col ? r[from] : i === from ? here : r[i] ?? ''))
      }))
    }
    if (header) rows = dropRepeated(rows, header, titles)
    else rows = rows.filter((r) => !isHeaderAgain(r) || (titles.push(filled(r)[0]), false))
  }

  const joined = opts.joinNames && typeof opts.nameCol !== 'number' ? nameParts(header, rows, mode, nonEmpty) : null
  if (joined) {
    const { first: jf, last: jl } = joined
    /** @param {string[]} r */
    const rest = (r) => r.filter((_, i) => i !== jf && i !== jl)
    const firstHeader = header ? cleanCell(header[jf]) : ''
    rows = rows.map((r) => [[r[jf] || '', r[jl] || ''].filter(Boolean).join(' '), ...rest(r)])
    if (header) header = [opts.nameLabel || firstHeader, ...rest(header)]
  }

  let colCount = header ? header.length : 0
  for (const r of rows) if (r.length > colCount) colCount = r.length
  if (colCount < 1) colCount = 1

  const labels = uniqueLabels(Array.from({ length: colCount }, (_, ci) => {
    const h = header && header[ci] ? cleanCell(header[ci]) : ''
    return h || defaultLabel(ci)
  }))

  let nameCol = 0
  if (typeof opts.nameCol === 'number' && opts.nameCol >= 0 && opts.nameCol < colCount) {
    nameCol = Math.floor(opts.nameCol)
  } else if (header) {
    const hi = nameColOf(header)
    if (hi >= 0) nameCol = hi
  }

  /** @type {Person[]} */
  const people = []
  rows.forEach((r, idx) => {
    const name = (r[nameCol] || '').trim()
    if (!name) { skipped++; return }
    /** @type {Record<string, string>} */
    const extra = {}
    for (let c = 0; c < colCount; c++) {
      if (c === nameCol) continue
      extra[labels[c]] = r[c] || ''
    }
    people.push({ id: `r${idx + 1}`, name, extra })
  })

  /** @type {Map<string, number>} */
  const counts = new Map()
  for (const p of people) counts.set(p.name, (counts.get(p.name) || 0) + 1)
  /** @type {{ name: string, count: number }[]} */
  const duplicates = []
  counts.forEach((count, name) => { if (count > 1) duplicates.push({ name, count }) })

  return { mode, rows, header, columns: labels, nameCol, people, skippedBlank: skipped, duplicates, count: people.length, joined: !!joined, titles }
}

/**
 * 整數；全形數字也收。不是整數回 NaN
 * @param {unknown} v
 * @returns {number}
 */
export function toInt(v) {
  if (typeof v === 'number') return Number.isFinite(v) ? Math.floor(v) : NaN
  const s = normalizeDigits(v).trim()
  if (!/^-?\d+$/.test(s)) return NaN
  return parseInt(s, 10)
}

/**
 * 「3, 7, 10-12」→ [3, 7, 10, 11, 12]，由小到大、不重複。收「、，；」、全形數字、~ ～ － 到 至；看不懂的片段略過
 * @param {unknown} text
 * @returns {number[]}
 */
export function parseExclude(text) {
  const s = normalizeDigits(text ?? '').replace(/\s*(?:-|－|–|~|～|到|至)\s*/g, '-')
  /** @type {Set<number>} */
  const set = new Set()
  let budget = MAX_RANGE
  for (const p of s.split(/[,，、;；\s]+/)) {
    if (!p) continue
    const m = /^(\d+)-(\d+)$/.exec(p)
    if (m) {
      let a = parseInt(m[1], 10)
      let b = parseInt(m[2], 10)
      if (a > b) [a, b] = [b, a]
      for (let n = a; n <= b && budget > 0; n++, budget--) set.add(n)
      continue
    }
    if (/^\d+$/.test(p)) set.add(parseInt(p, 10))
  }
  return [...set].sort((x, y) => x - y)
}

/**
 * fromRange 會回幾個號碼；from、to 不是整數或 from > to 回 -1
 * @param {unknown} from
 * @param {unknown} to
 * @param {Iterable<number>} [exclude]
 * @returns {number}
 */
export function rangeCount(from, to, exclude) {
  const a = toInt(from)
  const b = toInt(to)
  if (Number.isNaN(a) || Number.isNaN(b) || a > b) return -1
  let total = b - a + 1
  for (const n of new Set(exclude ?? [])) if (n >= a && n <= b) total--
  return total
}

/**
 * 號碼 from 到 to（含），跳過 exclude。不合法回 []；超過 MAX_RANGE 個丟 RangeError
 * @param {unknown} from
 * @param {unknown} to
 * @param {Iterable<number>} [exclude]
 * @returns {Person[]}
 */
export function fromRange(from, to, exclude) {
  const a = toInt(from)
  const b = toInt(to)
  if (Number.isNaN(a) || Number.isNaN(b) || a > b) return []
  if (b - a + 1 > MAX_RANGE) throw new RangeError(`names.fromRange：最多 ${MAX_RANGE} 個號碼`)
  const ex = new Set(exclude ?? [])
  /** @type {Person[]} */
  const out = []
  for (let n = a; n <= b; n++) if (!ex.has(n)) out.push({ id: `n${n}`, name: String(n), extra: {} })
  return out
}
