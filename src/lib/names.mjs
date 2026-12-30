// 把貼上的文字變成名單（原型 core/names.js 移植）：CRLF／CR／LF、RFC 4180 的引號 CSV、Excel 複製的 TSV、一行一個名字、
// 一行用逗號或「、」隔開的名字、表頭判斷、同名、號碼範圍與「跳過這些號碼」。純函式，沒有 DOM，src/lib/names.test.mjs。
//
// 顯示用的字由呼叫端傳：沒有表頭時的欄名（defaultLabel，例如訊息檔的「第 {n} 欄」「Column {n}」）、
// 合併姓與名之後的那一欄（nameLabel）。下面的表頭字表（姓名、部門、Name、Grade…）是判斷規則，不是文案，不進訊息檔。
//
// 用法：
//   parse(text, { nameCol, header: 'auto' | true | false, defaultLabel: (i) => t('session.column', { n: i + 1 }) })
//     → { mode, rows, header, columns, nameCol, people: [{ id: 'r1', name, extra: { 部門: '部門 1' } }], skippedBlank, duplicates, count, joined, titles, sides }
//   fromRange(1, 40, [7, 23])   → [{ id: 'n1', name: '1', extra: {} }, …]；不合法回 []，超過 MAX_RANGE 丟 RangeError
//   rangeCount(1, 40, [7, 23])  → 38（不合法回 -1）
//   excludeSpans('3、7，10～12') → [[3, 3], [7, 7], [10, 12]]；excludeIn('3、7，10～12', 5, 11) → { inside: [7, 10, 11], outside: 2, unread: [] }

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
 * @property {null | { n: number, on: boolean, ask: boolean, who: string[], more: number }} sides 左右兩排：有幾欄姓名、右邊收進來了沒、要不要先問主辦人、右邊有誰（不重複）、說要算會多幾個人（只有要問時才算，其他是 0）
 * @property {boolean} unsure 看不準哪一欄是姓名：開抽前先問主辦人，不要默默抽錯欄
 */

/**
 * @typedef {object} ParseOptions
 * @property {number | null} [nameCol] 指定名字在哪一欄；不給就看表頭
 * @property {'auto' | boolean} [header] 第一列是不是表頭，預設 'auto'
 * @property {(i: number) => string} [defaultLabel] 沒有表頭時第 i 欄（0 起算）的名稱；不給是 '#1'、'#2'（介面一律要傳訊息檔的字）
 * @property {boolean} [joinNames] 美式名冊：Last Name、First Name 兩欄，或每行都是「Smith, John」，合成一個名字「John Smith」
 * @property {'auto' | 'all' | 'first'} [sides] 左右兩排的名冊：auto 右邊先不收、要問；all 主辦人說要收；first 主辦人說只收第一欄
 * @property {string} [nameLabel] joinNames 合併後那一欄的名稱（例如訊息檔的「Name」）；不給沿用 First Name 那一欄的表頭
 * @property {boolean} [rules] false 是轉盤：放的是獎項和餐點，不分「這一行是不是人」，電話那一行也照放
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
/** 「暱稱（未填）」「本名（不確定？）」：括號裡是主辦人的註記，這格是資料 */
const NOTED = /[（(［[](?:未填寫?|沒填寫?|沒寫|待補|待確認|待查|空白|漏填|不確定|不詳|不明|要補|需補)[?？!！]?[）)］\]]\s*$/
/**
 * 比對欄名用的字：去掉前後的必填星號、中文字中間的空格（「姓　名」「部 門」是 Excel 常見的排法）、
 * 「姓名（必填）」的括號、「姓名 Name」的另一種語言。括號和雙語只認「姓名」「Name」，「公司（台北）」是資料
 * @param {unknown} cell
 */
function headerText(cell) {
  let c = cleanCell(cell)
  if (c.length <= 400) c = c.replace(/^[*＊※\s]+|[*＊\s]+$/g, '')
  if (c.length > 400 || NOTED.test(c)) return c // 貼進來的文章不會是欄名
  if (isCjk(c) && !/[a-z\d]/i.test(c)) c = c.replace(/\s+/g, '')
  c = c.replace(/^((?:.*姓\s*名)|名字|(?:.*[a-z] ?)?(?:帳號|暱稱)|(?:[a-z]+ )?names?)\s*[（(［[][^）)］\]]*[）)］\]]$/i, '$1').replace(/\s+$/, '')
  c = c.replace(/^(.*姓\s*名|名字)\s*[/／|｜]?\s*(?:[a-z]+ )?names?$/i, '$1').replace(/^(?:[a-z]+ )?names?\s*[/／|｜]?\s*(姓\s*名|名字)$/i, '$1')
  return isCjk(c) ? c.replace(/\s+/g, '') : c.toLowerCase().replace(/\s+/g, ' ')
}

/** 問的不是這個人的名字：公司、寵物、隊伍… */
const NOT_PERSON_CJK = /公司|企業|廠商|部門|單位|處室|科系|系所|班級|組別|小組|團隊|團體|隊伍|隊名|社團|學校|店|品牌|商品|產品|活動|課程|獎品|寵物|毛孩|群組|檔案|銀行|戶名(?![稱字])|專案|機構|機關|計畫|作品/
/** 題目後面的說明 */
const EXPLAINS = /不會|不得|僅供|只供|供|請|以便|以利|用於|必填|中獎|核對|抽獎|公開|真實|證件|需|勿|若|如有|\b(?:as|for|so|we|must|this|required|please|only|will|used?)\b/i
/** 只有題目會這樣寫，備註不會 @param {unknown} cell */
const isAsked = (cell) => asksName(cell) === 2 && /請問|請教|[您你妳貴]|^\s*(?:q|第)?\s*\d{1,2}\s*題?\s*[.、:：)）]|\b(?:your?|what|who|how)\b/i.test(String(cell))
/** 「品牌名稱」「寵物的名字」。「客戶名稱」「店員名字」是人 */
const ORG_NAME = new RegExp(`(?:${NOT_PERSON_CJK.source})的?(?:名稱|名字)$`)
/** 要改、要補的註記，不是在問名字 */
const REMARK_CJK = /[無沒未缺漏補改換錯誤勿待不]|更正|同名|同上|重複|共用|核對|是否|能否|可否|願意|同意|還是|希望/
/**
 * 表單的題目在問名字：剝掉題號、星號、括號說明、客氣話、問號之後看剩下什麼。
 *   2 一看就是題目：「請問您的姓名？」「1. 大名」「What is your full name?」
 *   1 題目和註記都可能：「請填姓名」「確認姓名」「要參加抽獎的姓名」，要看那一欄下面是不是一整欄人名（namesBelow）
 *   0 不是。「請補姓名」「未填姓名」是備註欄的資料
 * 以前「請、需、要、確認」開頭的一律當資料，Google 表單的「請問您的姓名」就認不得，抽出來的是時間戳記（2026-12-25）
 * @param {unknown} cell
 * @returns {0 | 1 | 2}
 */
export function asksName(cell) {
  if (String(cell ?? '').length > 200) return 0 // 題目不會這麼長，貼進來的文章不用逐字比
  const raw = String(cell ?? '').normalize('NFKC').replace(/[\p{Extended_Pictographic}\u{FE0F}\u{200B}-\u{200D}\u{FEFF}]/gu, '').trim()
  if (!raw || raw.length > 80 || raw[0] === '@') return 0
  if (NOTED.test(raw)) return 0
  const open = raw.replace(/\([^()]*\)|\[[^[\]]*\]|[【〔{][^】〕}]*[】〕}]/g, ' ').trim()
  // 整題都在括號裡：「【姓名】」「【姓名】（僅供抽獎使用）」
  const inside = raw.match(/[([【〔{][^)\]】〕}]*/g)?.find((x) => /姓名|名字|大名|暱稱|name/i.test(x)) ?? raw
  let c = (open.replace(/[^\p{L}]/gu, '') ? open : inside.replace(/[()[\]【】〔〕{}]/g, ' ')).replace(/^[\s*※★☆●◆■•·_\-—~#>]+/, '')
  const plain = c
  c = c.replace(/^(?:第\s*)?q?\s*\d{1,2}\s*(?:題\s*[.、:]?|[.、:)\-]|(?=\s))\s*/i, '').replace(/^[一二三四五六七八九十]{1,2}\s*[、.]\s*/, '')
  const numbered = c !== plain && c !== ''
  const end = c.replace(/[\s*※★☆●◆■•·_\-—~:。.!,，、]+$/, '')
  c = end.replace(/[\s?!~:。.*]+$/, '')
  const question = /\?/.test(open.slice(open.indexOf(c) + c.length)) || /\?[\s*]*$/.test(end)
  // 「您的姓名，不會公開，僅供抽獎」：後面是說明
  c = c.replace(/[,，;；。].*$/, (t) => (EXPLAINS.test(t) ? '' : t)).trim()
  if (!c) return 0
  // 「full_name」是資料庫匯出的欄名，「the_name」是帳號：看下面的內容
  if (!isCjk(c)) { const n = asksNameLatin(c, numbered || question); return n && /_/.test(c) ? 1 : n }
  // 「中文姓名 Name」「姓名/Name」：另一種語言拿掉
  c = c.replace(/\s+/g, '').replace(/[/|]?(?:your|full|chinese|english)*names?$/i, '').replace(/^(?:your|full)*names?[/|]?(?=[㐀-鿿])/i, '')
  // 「請問參加本次活動的姓名」「LINE 群組暱稱」問的還是這個人
  c = c.replace(/(?:要|欲)?(?:參加|報名|出席)(?:本次|這次|此次|本屆|今年)?(?:的)?(?:活動|課程|抽獎|尾牙|聚餐|團隊)(?:者|人員|人)?的?(?=姓名|名字|大名|暱稱)/, '').replace(/^(.*[a-z].*)(?:群組|社團|社群)(?=.?暱稱$)/i, '$1')
  if (NOT_PERSON_CJK.test(c) || c.length > 24) return 0
  const polite = /^(?:請問|請教|敬請|麻煩|煩請|勞煩|請)?(?:您|你|妳|貴)?(?:先|再)?(?:填寫|填入|填上|填|輸入|留下|留|提供|寫下|寫上|寫|告知|告訴我們|告訴我|登記|註明|簽)?(?:一下|以下|下)?(?:您們?|你們?|妳|貴(?!姓)|本人|個人|自己|參加[者人]?|報名[者人]?)?的?/
  const ask = /** @type {RegExpExecArray} */ (polite.exec(c))[0]
  const rest = c.slice(ask.length).replace(/(姓名|大名|名字|暱稱)(?:以[便利]|僅?供|俾利|方便|參加|作為|即可).*$/, '$1').replace(/(?:是|叫|為)?(?:什麼|甚麼|哪位|誰|何)?(?:呢|哦|喔|唷|啊)?$/, '')
  if (/^(?:請問)?(?:要|該|應該)?(?:如何|怎麼|怎樣)稱呼/.test(c) || /^(?:請問)?(?:您|你|妳)(?:的名字)?(?:是|叫)(?:什麼名字|誰|哪位)$/.test(c)) return 2
  if (/(?:貴姓|尊姓)大名$/.test(c)) return 2
  const sure = /請問|請教|您|你|妳/.test(ask) || numbered || question
  if (REMARK_CJK.test(ask + rest) || /[只僅][填寫有留給]/.test(c)) return 0
  // 「大名」「全名」「稱呼」：「陳大名」是人，單獨寫也可能是暱稱，看下面的內容
  if (/^(?:貴?姓|尊姓)?大名$|^(?:中文|英文)?(?:全名|本名|真名)$|^稱呼$|^貴?姓$/.test(rest)) return sure || ask.length > 1 ? 2 : 1
  if (/^(?:人名|綽號)$|^[㐀-鿿]{0,8}名單$/.test(rest)) return 1
  if (/^[㐀-鿿]{1,5}(?:大名|全名|稱呼)$/.test(rest) && !PERSON_RE.test(rest)) return sure ? 2 : 1
  if (!/(?:姓名|名字|暱稱)欄?位?(?:(?:或|與|和|及|[/、,|&+])[㐀-鿿a-z]{1,6})?$/i.test(rest)) return 0
  return sure && !/確認|需要?|^要/.test(rest) ? 2 : 1
}
/** 英文的題目，先把「Please enter your」這種開頭剝掉 @param {string} text @param {boolean} marked 有題號或問號 @returns {0 | 1 | 2} */
function asksNameLatin(text, marked) {
  let c = text.toLowerCase().replace(/[’`]/g, "'").replace(/_/g, ' ').replace(/\s+/g, ' ')
  if (/\b(no|not|needs?|check|missing|confirm|wrong|add|fix|update|verify|unknown|same|duplicate|changed?|company|business|organi[sz]ation|department|dept|team|school|group|event|product|item|pet|dog|cat|file|store|brand|project|street|user(?! ?name)|class|course|domain|host|manager|supervisor|emergency|referr\w*|sponsor|teacher|coach|companion|plus one)\b/.test(c)) return 0
  const lead = /^(?:(?:please|kindly|can you|could you|may (?:we|i) have|can (?:we|i) (?:get|have)|we need|tell us|let us know|enter|provide|type|write|fill in|list|give us|share|submit|print|sign|what is|what's|whats|what are) )*(?:(?:your|you|the|ur) )*/.exec(c)?.[0] ?? ''
  if (/^who (?:are|is) (?:you|this|entering|attending)$|^what (?:should|do|can|may) (?:we|i|people) call you$|^how (?:should|would|can|may) (?:we|you like us to) (?:address|call) you$/.test(c)) return 2
  c = c.slice(lead.length).replace(/ (?:please|here|below)$/, '').replace(/ (?:exactly )?as (?:shown|it appears|written|printed|on)\b.*$/, '').replace(/ (?:for|in|to enter|to join) (?:the |this |our )?(?:prize |lucky |holiday |christmas )?(?:draw|raffle|giveaway|drawing|contest|lottery|entry|list|record|records)$/, '')
  if (/^(?:first (?:and|&|\/|\+) last|first,? last|full|full legal|legal|preferred|real|given|chinese|english|complete)(?: names?)?$/.test(c)) return /name/.test(c) || lead ? 2 : 0
  if (/^names? (?:of|for) (?:the |each |every |this )?(?:participants?|attendees?|employees?|students?|guests?|persons?|entrants?|winners?|members?|child|kids?|people|players?|raffle(?: entry)?|drawing)(?: (?:entering|attending))?$/.test(c)) return 2
  if (/^first names? ?(?:[\/&+]|and|,) ?last names?$/.test(c)) return 2
  if (/^(?:[a-z']+ (?:[\/&] )?){0,4}(?:nick ?name|alias|handle|user ?name|gamertag|(?:screen|display) name)(?: ?[\/&] ?[a-z ]{2,16})?$/.test(c)) return marked || lead ? 2 : 1
  if (!/^(?:[a-z']+ (?:[\/&] )?){0,3}names?(?:,? (?:and|&|or|\/) (?:nickname|surname|initials?))?$/.test(c) || /^(?:first|last|given|family|middle|nick) names?$/.test(c)) return 0
  return marked || lead ? 2 : /^names?$|'s? names?$|^(?:employee|staff|student|member|guest|participant|attendee|entrant|contestant|winner|player|child|kid|volunteer|customer|client|person|raffle|entry) names?$/.test(c) ? 2 : 1
}

/** 這格看起來像表頭（姓名、部門、Name、Grade…，中文也認「員工姓名」「所屬部門」「請問您的姓名？」） @param {unknown} cell */
export function isHeaderCell(cell) {
  return asksName(cell) === 2 ? headerText(cell)[0] !== '@' : isHeaderWord(cell)
}
/** 結尾就是欄名的字，不看是不是問句 @param {unknown} cell */
function isHeaderWord(cell) {
  const c = headerText(cell)
  if (!c || c[0] === '@') return false
  if (isCjk(c)) {
    // 「請問您的部門」「您的部門？」：客氣話先拿掉；「Threads 帳號」的英文算一個字
    const t = c.replace(/^(?:請問)?(?:您|你|妳)(?:的|所屬的?|所在的?)?(?=.)|^請問(?=.)|[?？]$/g, '')
    if (t.replace(/[a-z]+/gi, 'a').length > 8) return false
    return HEADER_CJK.some((w) => {
      if (t === w) return true
      if (t.length <= w.length || t.slice(-w.length) !== w) return false
      const before = t.slice(0, -w.length)
      return ALSO_DATA.has(w) ? HEADER_PREFIX.test(before) : !NOT_HEADER.test(before) && !/[未勿無]|同上|是否|願意/.test(before)
    })
  }
  return HEADER_LATIN.includes(c) || NAME_LATIN.test(c)
}

/** 這格表頭是名字那一欄 @param {unknown} cell */
export function isNameHeader(cell) {
  const c = headerText(cell)
  if (!c || !isHeaderCell(cell)) return false
  if (asksName(cell) === 2) return true
  return isCjk(c) ? NAME_CJK.some((w) => c.replace(/[?？]$/, '').endsWith(w)) : NAME_LATIN.test(c)
}

/** 人的姓名欄：「姓名」「學生姓名」「Full Name」。「公司名稱」「員工帳號」不算 @param {unknown} cell */
const isRealName = (cell) => { if (asksName(cell) === 2) return true; const c = headerText(cell); return isNameHeader(cell) && (isCjk(c) ? /(姓名|名字|英文名|中文名)$/.test(c) : /names?$/.test(c) && !/^(user ?|display )/.test(c)) }
/** 只可能是欄名、不會是資料的名字欄（Student 也常是身分欄的資料，「共用帳號」也是） @param {unknown} cell */
const isSureName = (cell) => isRealName(cell) || /^(名稱|暱稱|帳號|(user|display) ?name|nickname)$/.test(isNameHeader(cell) ? headerText(cell) : '')
/** 不用看旁邊就知道是欄名：「姓名」「學生姓名」「暱稱」「Full name」 @param {unknown} cell */
const isPlainSure = (cell) => { const c = headerText(cell); return isCjk(c) ? /^(?!請|需|要|確認|補|麻煩|煩請|敬請|勞煩|填[寫入上]|輸入|留下)[㐀-鿿]{0,6}(姓名|名字)$|^(英文名|中文名|名稱|暱稱|帳號)$/.test(c) && !REMARK_CJK.test(c) : NAME_LATIN.test(c) && /name/.test(c) }
/** 整格就是「姓名」「Name」：放在哪一列都不會是人 @param {unknown} cell */
const isPlainName = (cell) => /^(姓名|名字|中文姓名|英文姓名|員工姓名|學生姓名|(full |employee |student )?names?)$/.test(headerText(cell))

/** 活動、名單的標題才會有的字。公司名稱要寫到「有限公司」：只寫「大同」分不出是標題還是人 */
const TITLE_RE = /名單|名冊|名條|清單|總表|一覽|抽獎|摸彩|尾牙|春酒|晚會|活動|聚餐|餐敘|年會|大會|旅遊|報名|簽到|出席|參加|製表|日期|時間|人數|有限公司|年度|學年|(?:^|[^a-z\d_])20\d\d(?!\d)|\b(raffle|roster|list|party|giveaway|drawing|attendees|participants|employees|entries|sign[- ]?(up|in)|date)\b/i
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

/** 日期時間：表單的時間戳記「2026/12/25 下午 2:15:03」，Excel 沒設格式時是 46381.594 @param {string} c */
const isWhen = (c) => /^\d{1,4}\s*[/.\-年]\s*\d{1,2}\s*[/.\-月]\s*\d{1,4}\s*日?(?:[\sT,]*(?:上午|下午|凌晨|早上|中午|晚上|[ap]\.?m\.?)?\s*\d{1,2}[:：]\d{2}(?:[:：]\d{2}(?:\.\d+)?)?.{0,12})?$|^(?:上午|下午)?\s*\d{1,2}[:：]\d{2}(?:[:：]\d{2})?\s*(?:[ap]\.?m\.?)?$|^4\d{4}\.\d+$/i.test(c)
/** 這一欄前 60 列的內容 @param {string[][]} rows 不含表頭 @param {number} i */
const below = (rows, i) => rows.slice(0, 60).map((r) => r[i] ?? '')
/** 備註、報到狀態、餐點：不是人名 */
const STATUS_RE = /[?？]|姓名|名字|全名|暱稱|\bname\b|^[已未待不沒無晚早]|確認|報到|出席|攜伴|葷|素|^(?:ok|yes|no|n\/a|vip|paid|unpaid|pending|done|confirmed|vegetarian|vegan|checked in|attending|absent)\b|\bno\b/i
/** 一看就是人名：常見的姓加兩個字，或兩個大寫開頭的英文字 @param {string} c */
const personLike = (c) => PERSON_RE.test(c) || CALLED_RE.test(c) || /^\p{Lu}[\p{Ll}'’-]+(?: \p{Lu}[\p{L}.'’-]*)+$/u.test(c)
/** 題目，不是人名：「最想抽到的獎」「Favorite prize」 */
const QUESTION_RE = /[?？]|獎|禮|最|想|喜歡|希望|哪|幾|嗎|多少|時間|日期|\b(?:favou?rite|prize|gift|which|how|would|will|are|do|size|preference|choice|time|date|address|number|title|team|answer)\b/i
/** 像人名、暱稱的字，不是部門、代號、日期 @param {string} c */
const nameish = (c) => PERSON_RE.test(c) || CALLED_RE.test(c) || /^[a-z]{2,}\d{1,3}$/i.test(c) || (!STATUS_RE.test(c) && /^@?[\p{L}][\p{L}\p{M}\p{N}\s.'’·．_-]{1,29}$/u.test(c) && !GROUP_RE.test(c) && !CODE_RE.test(c))
/** 整欄大多是人名：有填、像名字、不是「是／否」那種一直重複的 @param {string[][]} rows 不含表頭 @param {number} i @param {boolean} [loose] 欄名已經在問名字了，同一個人留好幾次也算 */
function namesBelow(rows, i, loose) {
  const all = below(rows, i)
  const has = all.filter((c) => c !== '')
  return has.length > 0 && has.length >= all.length * 0.7 && has.filter(nameish).length >= has.length * 0.7 && (new Set(has).size * 2 > has.length || (!!loose && (has.length < 3 || new Set(has).size > 1 || personLike(has[0]))))
}
/** 整欄都是日期時間 @param {string[][]} rows 不含表頭 @param {number} i */
const whenBelow = (rows, i) => { const has = below(rows, i).filter((c) => c !== ''); return has.length > 0 && has.filter(isWhen).length >= has.length * 0.9 }
/** 編號、日期、部門那種一看就不是人的字 @param {string} c */
const notPerson = (c) => isWhen(c) || CODE_RE.test(c) || (GROUP_RE.test(c) && !CALLED_RE.test(c))
/** 英文的部門、公司、地點：「Human Resources」兩個字都大寫開頭，但不是人 */
const EN_GROUP_RE = /\b(?:resources?|services?|technology|departments?|dept|teams?|office|engineering|marketing|sales|finance|accounting|support|operations|design|development|research|group|division|cent(?:er|re)|company|inc|llc|ltd|corp|school|class|grade|street|road|city|table|admin(?:istration)?|management|relations|affairs)\b/i
/** 「王小明 Amy」「Amy 王小明」「王小明（Amy）」拿掉英文名 @param {string} c */
const cjkPart = (c) => (c.length > 40 ? c : c.replace(/^[a-z][a-z.'’-]*(?: [a-z][a-z.'’-]*)?[ _-]*(?=[㐀-鿿])/i, '').replace(/([㐀-鿿])[ _-]*[（(]?[a-z][a-z .'’-]*[)）]?$/i, '$1'))
/** 一格看起來是人名，兩個字的「李安」、有英文名的「王小明 Amy」、「王先生」也算 @param {string} c */
const someone = (c) => (personLike(c) && !EN_GROUP_RE.test(c)) || (SHORT_NAME_RE.test(c) && !GROUP_RE.test(c)) || TITLED_RE.test(c) || (/[a-z]/i.test(c) && !GROUP_RE.test(c) && PERSON_RE.test(cjkPart(c)) && !GROUP_RE.test(cjkPart(c)))
/** 「Amy1」「ben7057」：英文暱稱、帳號加數字，不是編號。員編是一個字母或全部大寫的「A01」「EMP001」 */
const NICK_RE = /^(?=.*[a-z])[A-Za-z]{2,3}\d+$/
/** 「高雄店」「陳文科」：姓開頭、又像分店或科別，單看一格分不出來 @param {string} c */
const either = (c) => PERSON_RE.test(c) && GROUP_RE.test(c) && !CALLED_RE.test(c)
/**
 * 欄名看不出哪一欄是姓名（沒有欄名，或「部門、誰」）時，看內容再確認一次。以前一律抽第一欄：
 * 「1、王小明、業務部」抽到 1，「業務部、王小明」抽到業務部，都沒說（2026-12-26）
 *   - 現在這一欄看得出是人名：就是它
 *   - 現在這一欄是編號、日期，而且剛好只有另一欄整欄是人名：換那一欄
 *   - 部門、組別、分店、桌次：可能就是要抽組別，也可能真的有人叫這個名字，先問，不自己換
 *   - 分不出來（像暱稱、好幾欄都像、整欄是日期、同樣的字一直重複）：不換，unsure 讓畫面先問。
 *     重複的可能是主管或地點，也可能是同一個人登記好幾次、旁邊是推薦人，看不出來
 * 只有編號和信箱、旁邊沒有像人名的，抽編號是對的，不問
 * @param {string[][]} rows 不含表頭 @param {number} col 現在這一欄 @param {number} width
 * @returns {{ col: number, unsure: boolean }}
 */
function byContent(rows, col, width) {
  /** @param {number} i */
  const cells = (i) => below(rows, i).filter((c) => c !== '')
  const now = cells(col)
  if (width < 2 || !now.length) return { col, unsure: false }
  const others = Array.from({ length: width }, (_, i) => i).filter((i) => i !== col)
  /** 整欄大多是人名的。只有「高雄店」「林口店」這種的不算 */
  const named = others.filter((i) => {
    const has = cells(i)
    return has.length >= Math.min(rows.length, 60) * 0.7 && has.filter((c) => someone(c) && !either(c)).length >= has.length * 0.6 && !has.some((c) => isWhen(c) || CODE_RE.test(c))
  })
  /** 而且幾乎不重複：一直重複的可能是主管 */
  const people = named.filter((i) => new Set(cells(i)).size >= cells(i).length * 0.9)
  const again = now.length > 1 && new Set(now).size <= now.length * 0.5
  if (now.filter((c) => someone(c) && !either(c)).length >= now.length * 0.3) return { col, unsure: again && people.length > 0 }
  // 有「業務部」「台北店」這種一定不是人的，才當成分組往下看；沒有的話可能真的有人叫陳文科，先問
  if (now.filter(someone).length >= now.length * 0.3 && !now.some((c) => notPerson(c) && !either(c))) return { col, unsure: named.length > 0 }
  const no = now.filter(notPerson).length >= now.length * 0.8
  // 每一格（不只前 60 列）都是編號、日期才自己換，混一格別的就先問：可能是人名（「王小明、台北店」漏了編號），「歐陽經理」「尚文科」「業務部」字面上也分不出來
  if (named.length === 1 && people.length === 1 && rows.every((r) => !r[col] || isWhen(r[col]) || (CODE_RE.test(r[col]) && !NICK_RE.test(r[col])))) return { col: people[0], unsure: false }
  return { col, unsure: people.length > 0 || whenBelow(rows, col) || (no && (named.length > 0 || others.some((i) => namesBelow(rows, i) && !cells(i).some((c) => EN_GROUP_RE.test(c))))) }
}
/** 欄名和它下面一定會是的內容。兩個都對得上，第一列就是標題 @type {[RegExp, (c: string) => boolean][]} */
const TYPED = [
  [/(時間|日期|時間戳記?|生日|出生年月日)$|\b(time|date|timestamp|birthday|submitted(?: at)?)$/i, isWhen],
  [/(郵件|信箱|郵件地址|郵件信箱)$|\be-?mail(?: address)?$/i, (c) => /^[^\s@]+@[^\s@]+$/.test(c)],
  [/(電話|手機|電話號碼|手機號碼)$|\b(phone|mobile|cell)(?: number)?$/i, (c) => /^[\d() +-]{7,}$/.test(c)],
]
/**
 * 第一列已經有一個人的資料：「王小明、請填寫您的姓名」是第一個人和他的備註，不是標題。
 * 認錯他就永遠抽不到，還會改抽備註那一欄（2026-12-25）
 * @param {string[][]} rows
 */
function hasPerson(rows) {
  const row = rows[0]
  const rest = rows.slice(1, 120).filter((r) => r.join('\t') !== row.join('\t'))
  /** 這一欄下面有幾成一看就是人名 @param {number} i */
  const share = (i) => { const has = below(rest, i).filter((c) => c !== ''); return has.filter(personLike).length / Math.max(below(rest, i).length, 1) }
  const asked = row.map((c, i) => (asksName(c) ? i : -1)).filter((i) => i >= 0)
  return row.some((c, j) => {
    if (c === '' || headerLike(c) || asksName(c) || isSomeoneElse(c) || QUESTION_RE.test(c)) return false
    if (isWhen(c) || DATA_RE.test(c) || (personLike(c) && (!rest.length || share(j) >= 0.5))) return true
    if (!nameish(c) || !namesBelow(rest, j, true)) return false
    // 兩欄都像名字：哪一欄比較像人，另一欄就是備註；分不出來時只信「請問您的姓名」這種問句
    const best = Math.max(0, ...asked.map(share))
    return share(j) === best ? !asked.some((i) => (isAsked(row[i]) || isHeaderWord(row[i])) && namesBelow(rest, i, true)) : share(j) > best
  })
}
/** 表單自己的欄名：沒有人會在備註寫「時間戳記」 */
const FORM_LABEL = /^(?:時間戳記?|填表時間|填答時間|提交時間|送出時間|作答時間|回覆時間|開始時間|完成時間|電子郵件地址|timestamp|submitted(?: at)?|submission (?:date|time)|start time|completion time|email address)$/i
/** 欄名去掉括號、星號、問號 @param {string} c */
const labelOf = (c) => cleanCell(c.slice(0, 200)).replace(/[(（[【].*$|[?？*＊\s]+$/g, '')
/** 「時間戳記」下面真的是日期時間 @param {string[]} row @param {string[][]} rest */
const isFormRow = (row, rest) => row.some((c, i) => FORM_LABEL.test(labelOf(c)) && TYPED.some(([name, is]) => { const has = below(rest, i).filter((x) => x !== ''); return name.test(labelOf(c)) && has.length > 0 && (is(has[0]) || has.filter(is).length >= has.length * 0.8) }))
/**
 * 第一列是表單、表格的標題，但是單看字認不準的：
 *   - 「請填姓名」「確認姓名」：下面整欄是人名
 *   - 「時間戳記」「電子郵件地址」：下面整欄是日期時間、信箱
 * 同一列已經有別人的資料（人名、日期、信箱、員編、部門）就是第一個人，不是標題
 * @param {string[][]} rows
 */
function formHeader(rows) {
  const row = rows[0]
  const rest = rows.slice(1, 120).filter((r) => r.join('\t') !== row.join('\t')) // 同一張表貼兩次
  if (!rest.length) return false
  if (isFormRow(row, rest)) return true
  if (row.some((c) => isWhen(c) || (!headerLike(c) && !asksName(c) && (DATA_RE.test(c) || PERSON_RE.test(c) || CALLED_RE.test(c) || GROUP_RE.test(c))))) return false
  const person = hasPerson(rows)
  return row.some((c, i) => {
    if (row.length === 1 && /^(全名|本名|真名)$|^(?!(full|employee|student|member|guest|participant|attendee|customer)_name$).*_/.test(headerText(c))) return false // 只有一欄時也可能是暱稱、帳號
    if (asksName(c)) return !person && namesBelow(rest, i, true)
    const has = below(rest, i).filter((x) => x !== '')
    const label = labelOf(c)
    return !person && !REMARK_CJK.test(label) && !/^(no|without|missing|needs?|wrong|same|check|bad|invalid)\b/i.test(label) && TYPED.some(([name, is]) => name.test(label) && has.length > 0 && has.filter(is).length >= has.length * 0.8)
  })
}

/** 一欄都是題目（破冰問題、問題籤）：第一題是「What is your name?」也是要抽的，不是欄名 @param {string[][]} rows */
export const isQuestionList = (rows) => { const q = rows.slice(0, 60).filter((r) => r.length === 1 && /[?？]\s*$/.test(r[0])).length; return q > 1 && q >= Math.min(rows.length, 60) * 0.4 }

/** 這一欄除了第 k 列，過半是人名 @param {string[][]} rows @param {number} i @param {number} k */
const mostlyNames = (rows, i, k) => { const c = rows.flatMap((r, j) => (j !== k && r[i] ? [r[i]] : [])); return c.length > 0 && c.filter(personLike).length * 2 > c.length }

/**
 * 表頭在第幾列，沒有回 -1。Excel 的名單常在表頭上面放一兩列標題，以前只看第一列，
 * 「2026 尾牙抽獎名單」和「姓名」就變成可以抽的人（2026-12-25）
 * @param {string[][]} rows 去掉空白列之後
 */
function headerRow(rows) {
  if (!rows[0]) return -1
  if (isQuestionList(rows)) return -1
  if (rows[0].some((c) => isSureName(c) && (rows[0].length === 1 || asksName(c) === 0 || isPlainSure(c)))) return 0
  if (formHeader(rows)) return 0
  // 「Player、LINE 暱稱」：有一格本來就認得是欄名時，旁邊要真的一看就是人名才算
  const person = rows[0].length > 1 && rows[0].some((c) => asksName(c) > 0) && hasPerson(rows) && (!rows[0].some((c) => asksName(c) === 1 && isHeaderWord(c) && !/[請您你妳?？]/.test(c)) || rows[0].some((c) => personLike(c) && !headerLike(c) && !asksName(c)))
  for (let k = 1; k < Math.min(rows.length, 5); k++) {
    const cells = filled(rows[k])
    // 一列裡有兩格就叫「姓名」，上面只有「A組、（空）、B組」這種沒填滿的列，或那兩欄其他列大多是人名，就是欄名那一列。上面已經有好幾格的人了：整列都是欄名，或第一格和另一格是欄名（「班別、姓名、桌號、T恤尺寸」）才算，「林怡、學員、姓名」是備註欄寫著姓名的人
    const field = (/** @type {string} */ c) => isHeaderCell(c) || MORE_HEADER.test(headerText(c))
    const many = rows.slice(0, k).some((r) => filled(r).length > 1 && !isTitleRow(r, rows[k].length))
    const sure = cells.length === 1 ? isPlainName(cells[0]) || (asksName(cells[0]) === 2 && rows.slice(0, k).every((r) => isTitleRow(r, rows[k].length))) : (cells.filter(isPlainName).length > 1 && !cells.some((c) => SURNAME_RE.test(c)) && (rows.slice(0, k).every((r) => filled(r).length < cells.length) || rows[k].every((c, i) => !isPlainName(c) || mostlyNames(rows, i, k)))) || cells.some(isSureName) && (many ? cells.every(headerLike) || (field(cells[0]) && cells.filter(field).length >= 2) : cells.filter(headerLike).length >= 2)
    if (sure || (rows.slice(0, k).every((r) => isTitleRow(r, rows[k].length)) && formHeader(rows.slice(k)))) return k
  }
  return !person && looksLikeHeader(rows) ? 0 : -1
}

/** 一看就是資料的格子：常見的姓加兩個字、Email、員編、電話 */
const PERSON_RE = /^[陳林黃張李王吳劉蔡楊許鄭謝郭洪邱曾廖賴徐周葉蘇莊呂江何羅高蕭潘簡朱鍾彭游詹胡施沈余趙盧梁顏柯翁魏孫戴范方宋鄧杜傅侯曹薛丁卓馬阮董溫唐藍石蔣田康鄒白涂尤巫韓龔嚴黎姚][㐀-鿿]{2}$/
/** 常見的姓加一到兩個字：「李華」也算 */
const SURNAME_RE = new RegExp(PERSON_RE.source.replace('{2}', '{1,2}'))
const DATA_RE = /@|^[a-z]{0,3}[- ]?\d{3,}$|^[\d() +-]{7,}$/i
/** 常見的姓加一個字：「李安」。剛好也是地名的不算。只拿來看一整欄 */
const SHORT_NAME_RE = new RegExp(`(?!^(?:高雄|林口|林園|石門|石碇|石岡|田中|田尾|蘇澳|蘇州|溫州|江西|江蘇|馬公|梁山)$)${PERSON_RE.source.replace('{2}$', '$')}`)
/** 「王先生」「陳小姐」「林小明老師」 */
const TITLED_RE = new RegExp(PERSON_RE.source.replace('[㐀-鿿]{2}$', '[㐀-鿿]{0,2}(?:先生|小姐|女士|太太|老師|同學)$'))
/** 不是人名的字：部門、桌次、職稱的結尾，或整格是部門、男女。只看結尾會碰巧撞到人名，所以要一整欄大多是這種才算 */
const GROUP_RE = /(部|處|課|組|班|室|科|系|隊|店|廠|桌|中心|年級|公司|門市|辦公室|經理|主任|專員|助理|秘書|總監|工程師|設計師|[部處課組科店廠]長)$|^(人資|人事|研發|行銷|財務|會計|業務|工程|客服|資訊|總務|法務|企劃|採購|行政|生產|品管|管理|男|女|葷|素|葷食|素食|hr|it|sales|marketing|finance)$/i
/** 「張經理」「黃主任」是人，不是職稱欄 */
const CALLED_RE = /^[陳林黃張李王吳劉蔡楊許鄭謝郭洪邱曾廖賴徐周葉蘇莊呂江何羅高蕭潘簡朱鍾彭游詹胡施沈余趙盧梁顏柯翁魏孫戴范方宋鄧杜傅侯曹薛丁卓馬阮董溫唐藍石蔣田康鄒白涂尤巫韓龔嚴黎姚](經理|主任|專員|助理|秘書|總監|工程師|設計師|[部處課組科店廠]長)$/
/** 員編、電話、Email */
const CODE_RE = /^[a-z]{0,3}[- ]?\d+$|^[\d() +-]{7,}$|^[^@\s]+@[^@\s]+$/i
/** 指人的欄名。單獨看不算表頭：「員工」「會員」也是身分欄的資料 @param {unknown} cell */
const isPersonHeader = (cell) => /^(本名|中文|花名|學員|夥伴|玩家|代表|校友|學生|員工|同仁|同學|會員|人員|成員|組員|隊員|來賓|貴賓|聯絡人|參加者|參加人|與會者|出席者|出席人|報名者|報名人|參賽者|得獎者|得獎人|中獎人|participants?|employees?|members?|guests?|attendees?|students?)$/.test(headerText(cell))
/** 旁邊還有別的欄時，「提名者」「領獎人」「社員」也是指人的欄名；只有一欄時不算，「抽獎達人」是暱稱 @param {string} cell */
const isPersonColumn = (cell) => { const c = headerText(cell); return isPersonHeader(c) || (/^[㐀-鿿]{1,3}(者|人|員|對象)$/.test(c) && !PERSON_RE.test(c)) }
/** 別的欄名：單獨出現看不出是表頭，整列都是欄名時才算數 */
const MORE_HEADER = /^(班別|桌次|桌號|隊名|處別|科別|社團|名次|序號|分機|地址|電子郵件|郵件|餐點|葷素|狀態|簽到|簽名|分隊|小隊|隊別|梯次|攤號|攤位|房號|車號|車次|樓層|區域|地區|縣市|備註欄|是否.{1,4})$/
/** @param {string} cell */
const headerLike = (cell) => isHeaderCell(cell) || isPersonColumn(cell) || MORE_HEADER.test(headerText(cell))
/** 寫著「名稱」「帳號」但不是人：部門名稱、公司名稱、員工帳號 @param {string} cell */
const isOrgName = (cell) => /^(公司|廠商|部門|單位|班級|組別|分組|科系|學校|課程|活動|獎品|商品|產品|門市|店|隊伍|社團)名稱$|^員工帳號$/.test(headerText(cell)) || ORG_NAME.test(headerText(cell))
/** 名單是廠商、公司時，這幾欄只是窗口：「廠商名稱、聯絡人」抽的是廠商 @param {string} cell */
const isContact = (cell) => /^(聯絡人|連絡人|聯絡窗口|代表|代表人|負責人|承辦人|窗口)$/.test(headerText(cell))
/** 表單匯出的「請填寫姓名」。備註欄也會這樣寫，所以只在單欄的第一行、或已經確定是表頭時看 @param {string} cell */
const isPrompt = (cell) => /^請(填|填寫|輸入|填入|留下)(您的|你的)?(中文|真實)?(姓名|名字|暱稱|帳號|名稱)$/.test(headerText(cell))
/** 題目問的是別人：「推薦人姓名」「緊急聯絡人姓名」，有自己的姓名欄時不抽這一欄 @param {string} cell */
const isSomeoneElse = (cell) => /(推薦|推荐|介紹|攜伴|同桌|親友|伴侶|聯絡|連絡|家長|監護|主管|同行|陪同|眷屬|配偶|代填|填表|代理|代領)(人|者|友人|親友|朋友|同事)?的?(中文|英文|真實)?(姓名|名字|大名|全名)/.test(headerText(cell)) || /\b(referr\w*|emergency|manager|supervisor|parent|guardian|spouse|contact|companion|plus one)\b/i.test(String(cell))
/** @param {string} cell */
const isOtherName = (cell) => /(英文名|中文名)$/.test(headerText(cell))
/**
 * 名字在表頭的哪一欄；看不出來回 -1。由左到右第一個像人名的欄（姓名、暱稱、帳號），再來是「員工」「參加者」、「英文名」，
 * 最後才是「部門名稱」：「部門名稱、姓名」以前抽到部門（2026-12-25）。
 * 給了 rows 會先略過下面整欄空白、整欄都一樣（Microsoft Forms 的「名稱」全是 anonymous）、或整欄是日期時間的
 * @param {string[]} header
 * @param {string[][]} [rows] 表頭以外的列
 */
export function nameColOf(header, rows = []) {
  const vendor = header.some((c) => /^(公司|廠商|店家|商家|攤商)名稱$/.test(headerText(c)))
  /** @param {string} c */
  const own = (c) => (isNameHeader(c) && !isOrgName(c) && !isOtherName(c)) || isPrompt(c) || (asksName(c) > 0 && /^\s*(?:中文|真實)?(?:姓名|名字)\s*[,，;；。]/.test(c)) // 「姓名，請勿填暱稱」
  const data = rows.slice(0, 120).filter((r) => r.join('\t') !== header.join('\t'))
  const has = header.map((_, i) => below(data, i).filter((c) => c !== ''))
  const useful = header.map((_, i) => has[i].length > 0 && has[i].filter((c) => /^(anonymous|匿名)$/i.test(c)).length * 2 < has[i].length && !whenBelow(data, i))
  const real = (/** @type {string} */ c) => own(c) && (isRealName(c) || isPrompt(c)) && !isSomeoneElse(c)
  const asks = (/** @type {string} */ c, /** @type {number} */ i) => asksName(c) > 0 && namesBelow(data, i, true)
  const order = [own, (/** @type {string} */ c, /** @type {number} */ i) => asks(c, i) && !isSomeoneElse(c), asks,
    (/** @type {string} */ c) => isPersonColumn(c) && !isContact(c), isOtherName, vendor ? isNameHeader : isPersonColumn, isNameHeader, isPersonColumn]
  for (const ok of rows.length ? [(/** @type {number} */ i) => useful[i], () => true] : [() => true]) {
    for (const is of order) {
      const i = header.findIndex((c, k) => ok(k) && is(c, k))
      if (i < 0) continue
      // 「推薦人姓名、請問您的姓名」：先看到的是別人的名字，旁邊有自己的就換過去
      const mine = isSomeoneElse(header[i]) ? header.findIndex((c, k) => ok(k) && !/暱稱|綽號|nick/i.test(c) && (real(c) || (asks(c, k) && !isSomeoneElse(c)))) : -1
      if (mine >= 0) return mine
      // Microsoft Forms 的「名稱」大多空白，旁邊「請問您的姓名」才有填
      const fuller = has[i].length * 2 < data.length ? header.findIndex((c, k) => k !== i && ok(k) && isAsked(c) && !isSomeoneElse(c) && !/暱稱|帳號|nick|user ?name|account/i.test(c) && has[k].length * 2 >= data.length) : -1
      return fuller >= 0 ? fuller : i
    }
  }
  return -1
}

/** 資料中間又出現一次的表頭：每一格都是欄名，而且有「姓名」「Name」。備註欄寫著「姓名」的那一列是人 @param {string[]} r @param {string[]} [next] 下一列 */
const isHeaderAgain = (r, next) => (/[姓名]|name/i.test(r.join()) && r.some(isPlainName) && filled(r).every(headerLike)) || (!!next && /[名稱]|name/i.test(r.join()) && r.some((c) => asksName(c) > 0 || isPlainName(c)) && isFormRow(r, [next]))
/**
 * 兩張表接著貼：中間的表頭、表頭上面那一列「…名單」都不是人；第二張表欄位順序不一樣時，照它自己的表頭把每一欄搬到第一張表的位置，
 * 第一張表沒有的欄接在後面
 * @param {string[][]} rows
 * @param {string[]} header 多出來的欄名會加進去
 * @param {string[]} titles 略過的列記在這裡
 */
function dropRepeated(rows, header, titles) {
  const raw = header.join('\t')
  const col = Math.max(nameColOf(header, rows), 0)
  const named = header.some((c) => isSureName(c) || isPersonHeader(c) || asksName(c) > 0)
  /** @type {number[] | null} */
  let from = null
  /** @type {string[][]} */
  const out = []
  for (const [k, r] of rows.entries()) {
    if ((named && r.join('\t') === raw) || isHeaderAgain(r, rows[k + 1])) {
      const last = out[out.length - 1]
      if (last && filled(last).length === 1 && /名單|名冊|名條|清單|總表|一覽|簽到表|報到表/.test(filled(last)[0])) titles.push(filled(/** @type {string[]} */ (out.pop()))[0])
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
  if (row.length === 1 && isPersonHeader(row[0])) return !again(0) && (/^(參加|參賽|與會|出席|報名|得獎|中獎|participant|attendee|guest)/.test(headerText(row[0])) || rows.filter((r) => PERSON_RE.test(r[0])).length * 2 >= rows.length - 1)
  // 「員工、工作單位」「學生、家長電話」：第一格指人、其他格的結尾是欄名
  if (row.length > 1 && isPersonColumn(row[0]) && !again(0) && row.slice(1).some((c) => HEADER_CJK.some((w) => headerText(c).endsWith(w)))) return true
  // 「名次、得獎者、獎金」「社團、隊員」
  if (row.length > 1 && headerLike(row[0]) && row.slice(1).some((c, i) => isPersonColumn(c) && !again(i + 1))) return true
  if (!row.some(isHeaderCell)) return false
  if (row.some(isSureName)) return true
  if (row.some((c) => DATA_RE.test(c) || (PERSON_RE.test(c) && !isHeaderCell(c)))) return false
  // 「Alex, Student」：身分欄的資料
  if (row.slice(1).some((c) => /^students?$/.test(headerText(c))) && row.filter(isHeaderCell).length === 1) return false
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

/** 兩格欄名一模一樣才算同一種欄：「姓名（中文）」「姓名（英文）」不是 @param {string} c */
const sameLabel = (c) => cleanCell(c).replace(/\s+/g, ' ').toLowerCase()
/** 只有一欄、放在姓名前面時，整列共用的：桌次、組別、日期。編號、電話是某一個人的，不共用 */
const SHARED_RE = /桌|組|隊|班|年級|科|部門|單位|梯次|場次|區|車|房|日期|時間|戳記|table|team|group|class|room|session|date|time|dep/i

/**
 * 簽到表左右兩排（編號、姓名、編號、姓名）：每一排接到前一排下面，旁邊的編號、部門跟著同一個人走。
 * 以前只收第一個姓名欄，右邊那排的人永遠抽不到（2026-12-25）
 * @param {string[]} keys 每一欄的名稱；沒有表頭時自己編（一排一組）
 * @param {string[]} labels 顯示用的欄名
 * @param {string[][]} rows
 * @param {number[]} at 姓名在哪幾欄
 * @returns {{ labels: string[], rows: string[][], name: number }}
 */
function stackSides(keys, labels, rows, at) {
  const width = Math.max(labels.length, ...rows.map((r) => r.length))
  /** @param {number} i */
  const empty = (i) => !(keys[i] ?? '') && rows.every((r) => !(r[i] ?? ''))
  /** 只出現一次的欄跟著左邊最近的姓名欄；中間隔著整欄空白的，是右邊那一排的 @param {number} i */
  const near = (i) => {
    const g = Math.max(at.findLastIndex((a) => a <= i), 0)
    for (let b = at[g] + 1; b < i; b++) if (empty(b) && g + 1 < at.length) return g + 1
    return g
  }
  /** @type {{ key: string, label: string, from: number[] }[]} 合併後的每一欄：各排從哪一欄拿（-1 沒有） */
  const cols = []
  for (let i = 0; i < width; i++) {
    const key = keys[i] ?? ''
    const same = key ? keys.flatMap((k, j) => (k === key ? [j] : [])) : [i]
    // 兩排中間空的那一欄
    if (empty(i)) continue
    const label = labels[i] ?? ''
    if (same.length === at.length) { if (same[0] === i) cols.push({ key, label, from: same }) }
    else if (same.length === 1 && i < at[0] && SHARED_RE.test(label)) cols.push({ key, label, from: at.map(() => i) })
    else {
      const side = near(i)
      const old = cols.find((c) => c.key === key && c.from[side] === -1 && c.from.some((f) => f >= 0) && !c.from.includes(i))
      if (old) old.from[side] = i
      else cols.push({ key, label, from: at.map((_, g) => (g === side ? i : -1)) })
    }
  }
  const name = cols.findIndex((c) => c.from[0] === at[0])
  /** @type {string[][]} */
  const out = []
  /** @param {string[]} r @param {number} g */
  const side = (r, g) => cols.map((c) => (c.from[g] >= 0 ? r[c.from[g]] ?? '' : ''))
  at.forEach((_, g) => {
    if (!g) { out.push(...rows.map((r) => side(r, 0))); return }
    const mine = rows.filter((r) => r[at[g]])
    // 整排都跟左邊一模一樣：右邊又列一次姓名方便對，不是另一批人
    if (mine.every((r) => { const [a, b] = [side(r, 0), side(r, g)]; return a[name] === b[name] && cols.every((c, k) => c.from[g] < 0 || c.from[0] < 0 || !a[k] || !b[k] || a[k] === b[k]) })) return
    out.push(...mine.map((r) => side(r, g)))
  })
  return { labels: cols.map((c) => c.label), rows: out, name }
}

/** 一模一樣的姓名欄名在哪幾欄；只有一欄時回空的 @param {string[]} header @param {string[][]} rows */
function nameSides(header, rows) {
  const col = nameColOf(header, rows)
  if (col < 0) return []
  const key = sameLabel(header[col])
  const at = header.flatMap((h, i) => (sameLabel(h) === key ? [i] : []))
  return at.length > 1 && !at.some((i) => whenBelow(rows, i)) ? at : []
}

/**
 * 主辦人說過右邊要不要算，名單又改了：右邊過半還是同一批人，或只差一個名字（改錯字、補一個人）才沿用。右邊只有一個人又換掉了，看不出是不是同一位，重問。換成另一份、欄名剛好一樣的名單要重問，不然會照上一份的回答把別人收進來
 * @param {Pick<ParseResult, 'sides'>} was @param {Pick<ParseResult, 'sides'>} now
 */
export function sameSides(was, now) {
  const [a, b] = [was.sides?.who ?? [], new Set(now.sides?.who ?? [])]
  const [same, most] = [a.filter((x) => b.has(x)).length, Math.max(a.length, b.size)]
  return same > 0 && (same * 2 > most || same >= most - 1)
}

/**
 * 沒有欄名的兩排分不出來，不自動收；兩欄以上看起來都是人名、而且幾乎不重複（部門會重複）時，回那幾欄，讓畫面問
 * @param {string[][]} rows
 * @param {number} col 現在抽的那一欄
 */
function guessSides(rows, col) {
  if (rows.length < 2) return []
  /** 左邊那一欄全是號碼：「1、王小明、3、陳大文」的右排只寫了一位也算一排 @param {number} i */
  const numbered = (i) => i > 0 && rows.some((r) => r[i - 1]) && rows.every((r) => !r[i - 1] || /^\d{1,5}$/.test(r[i - 1]))
  const at = Array.from({ length: Math.max(...rows.map((r) => r.length)) }, (_, i) => i).filter((i) => {
    const has = rows.map((r) => r[i] ?? '').filter((c) => c !== '')
    return (has.length >= 2 || (has.length === 1 && numbered(i))) && has.length >= rows.length / 3 && has.filter(personLike).length >= has.length * 0.6 && !has.some((c) => isWhen(c) || CODE_RE.test(c)) && new Set(has).size >= has.length * 0.9
  })
  return at.length > 1 && at[0] === col ? at : []
}

/**
 * 原始的 RFC 4180 列（不判斷表頭、不去空白）；引號沒關上回 null
 * @param {unknown} text
 * @param {string} [delim] 預設 ','
 * @returns {string[][] | null}

 */
export const parseDelimited = (text, delim = ',') => delimited(String(text ?? ''), delim, true)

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

/** 全形、橫線、看不見的字（通訊錄複製的電話前後會有）先弄成一樣 @param {string} line */
const flatLine = (line) => line.normalize('NFKC').replace(/\p{Cf}/gu, '').replace(/[‐-―−─━]/g, '-').trim()
/** 電話前面的字、後面的分機（「分機#12」「x12」） */
const TEL_LABEL = /^(?:[☎☏✆📞📱]\ufe0f?\s*)?(?:(?:聯絡|連絡|行動|公司|住家|家用|家裡|個人)?(?:電話|手機|市話)(?:號碼?)?|(?:聯絡|連絡)方式|行動|(?:tel|phone|mobile|cell)(?:phone| phone| no\.?| number)?(?![a-z]))?\s*[:.]?\s*/iu
const TEL_EXT = /\s*\(?(?:#|轉分機|轉|分機|ext(?:ension)?\.?)[\s:#.]*\d{1,6}\s?號?\)?$/i
const TEL_EXT_X = /\s*x\s?\d{1,6}$/i
/** 只留數字以後：台灣手機（Excel 吃掉開頭的 0 也算）、市話、886 開頭、日本和韓國手機、中國手機 */
const TEL_DIGITS = /^(?:0?9\d{8}|02\d{8}|0[3-8]\d{7,8}|886(?:0?9\d{8}|0?2\d{8}|0?[3-8]\d{7,8})|0(?:[5-9]|1)0\d{8}|1[3-9]\d{9})$/
const TEL_US = /^(?:1[-\s.])?(?:\([2-9]\d{2}\)\s?|[2-9]\d{2}[-\s.])\d{3}[-\s.]\d{4}$/
/** 自己遮過的「0912***678」「0912-×××-678」當成有寫 @param {string} text */
const isTelText = (text) => {
  const s = text.replace(/[*●○•◯〇×✕✖╳□■_?#xo]/gi, '0')
  if (!/^\(?\+?\d[-\d\s.()]*$/.test(s)) return false
  const d = s.replace(/\D/g, ''), groups = s.split(/\D+/).filter((x) => x !== '')
  if (groups.length > 5 || !groups.some((x) => x.length > 2)) return false // 「02 03 04 05 06」是幾個號碼
  return s.includes('+') ? d.length > 8 && d.length < 16 : TEL_DIGITS.test(d) || TEL_US.test(s)
}
/** 整行只有電話，用斜線寫兩支也算。十碼連寫的美國電話、八碼跟編號分不出來，不算 @param {string} line 弄成一樣以後的 */
const isTelLine = (line) => line.length < 60 && /\d{2}/.test(line) && line.split('/').every((part) => {
  const s = part.trim().replace(TEL_LABEL, '')
  return isTelText(s) || isTelText(s.replace(TEL_EXT, '')) || isTelText(s.replace(TEL_EXT_X, ''))
})
/** 不是誰的名字：「同上」「LINE 聯絡」「現場」「台北」「高中」 */
const NOT_NAME_RE = /^(?:同[上前左]|一樣|空白|以[上下]|[總合小共]計|[總合]共|謝謝|感[謝恩]|備[註用]|注意|說明|確定|可以|收到|請問|另外|方便[嗎]?$|現場|線上|網路|其他|其它|會員|[高國]中$|國小|大學|幼稚園|(?:none|null|total|thanks?|line|end)(?![\p{L}])|(?:[台臺][北中南東]|基隆|新北|桃園|新竹|苗栗|彰化|南投|雲林|嘉義|高雄|屏東|宜蘭|花蓮|澎湖|金門|馬祖|連江)[市縣場站]?$|(?:林口|林園|石[門碇岡])區$)|聯絡|連絡|聯繫|主辦|承辦|窗口|客服|專線|代領|現金|直播|粉[絲專]/iu
/** 結尾是這些的是狀態、餐點、獎品、單位，不是名字：「請假」「王小明候補」「行銷部門」「電風扇」「一萬元」。「王志元」先認成人名，不看這裡 */
const NOT_NAME_END = new RegExp(`(?:${['候補|[備正]取|取消|缺[席考]|請假中?|遲到|[到入]場|到席|[已未沒][到來繳付領報取]|不[來到]|不參加|晚到|早退|代[抽收打簽填班]|[親自]取|親領|領取|取貨|宅配|郵寄|匯款|轉帳|繳費|付[款清]|作廢|失格|重[複抽]|放棄|棄權|退[賽出]|排除|拒絕|補[登報充上]|追加|新[增進]|加一|加碼抽?',
  '[全奶蛋辛]素|茶水|便當|雞腿飯|[午晚早]餐|接送|停車|車位|多一位|帶小孩|攜家帶眷|[家眷]屬|夫妻檔?|另一半|工讀生|員工',
  '部門|單位|人力資源|資訊科技|企劃|[委協工友]會|福委|[上下]午|中午|(?:[上下]午|[早中晚午])場|第.{1,3}梯次?',
  '紅包|[券卷票元]|大樂透|幸運兒|電視|電風扇|電鍋|吹風機|氣炸鍋|電源|耳機|平板|電腦|筆電|機器人|保溫[杯瓶]|[旅行李]箱|年終|元旦|新年|跨年|[誕秋]節|生日(?:快樂)?|星期.|[週周].|^..區',
  '代碼|號碼?|訂單|座位|簽名表|抽籤|問卷(?:調查)?|資料|事項|通訊錄|電話簿'].join('|')})$`)
/** 複姓、「小禮」「阿部」、遮過的「林○明」：裡面有「禮」「部」這種字也是名字 */
const NICK_NAME_RE = new RegExp(`^(?:歐陽|司馬|司徒|上官|諸葛|皇甫|夏侯|東方|令狐|慕容|張簡|范姜)[㐀-鿿]{1,2}$|^[小阿](?![計孩姐費組隊])[㐀-鿿]$|${PERSON_RE.source.replace('[㐀-鿿]{2}$', '(?:[○〇◯OX*]{1,2}[㐀-鿿]?|[㐀-鿿][○〇◯OX*])$')}`)
/** 「Team Blue」「Blue Team」是隊名，「Sales Team」是部門 */
const TEAM_RE = /^team (?!leaders?$|lead$|members?$|names?$)(?=\p{L})|^(?:red|blue|green|yellow|orange|purple|pink|black|white|gold|silver) team$/iu
const HAN_SPACED = /\p{Script=Han}[ -]+\p{Script=Han}/u
/** 「田中 太郎」「佐々木 健」「三ヶ島 翔」「王 小 明」 */
const SPACED_NAME = /^[\p{Script=Han}ヶヵケノの]{1,3}[ -]+\p{Script=Han}{1,3}$|^\p{Script=Han}(?: \p{Script=Han}){2}$/u
/** 名字後面又寫了別的：「王小明 無」「王小明 -」「王小明 素」「王小明 XL」「王小明(VIP)」「王小明 停車位一個」。「田中 太郎」「Amanda 林佩珊」「王志明(Kevin)」是一個名字 @param {string} line */
const hasMore = (line) => {
  const parts = line.replace(/\)$/, '').split(/ *\(|[ -]+/)
  return parts.length > 1 && (parts.some((p) => p === '' || (!PERSON_RE.test(p) && (STATUS_RE.test(p) || GROUP_RE.test(p) || NOT_NAME_RE.test(p) || NOT_NAME_END.test(p))))
    || (/\p{Script=Han}/u.test(line) && /^(?:[A-Z]{1,2}|X*[SML]|V*IP|[A-Z]EO)$/.test(parts[parts.length - 1]))
    || /^(?:wait(?:ing|list(?:ed)?)?|standby|backup|reserved?|guest|staff|member|manager|leader|intern|late|cancel(?:l?ed)?)$/i.test(parts[parts.length - 1])
    || (HAN_SPACED.test(line) && (parts.some((p) => PERSON_RE.test(p)) || !SPACED_NAME.test(line))))
}
/** 整行只有一個名字：人名、綽號、英文名、隊名、店名（「不想上班隊」）。看不準的說不是 @param {string} line 弄成一樣以後的 */
const isNameLine = (line) => {
  if (NOT_NAME_RE.test(line)) return false
  if (PERSON_RE.test(line) || CALLED_RE.test(line) || SHORT_NAME_RE.test(line) || NICK_NAME_RE.test(line)) return true
  if (!/^\p{L}[\p{L}\p{M} .'’·‧・-]{1,29}(?:\([a-z][a-z .'’-]*\))?$/iu.test(line) || NOT_NAME_END.test(line) || TITLE_RE.test(line) || headerLike(line) || hasMore(line)) return false
  const en = line.replace(TEAM_RE, '')
  return !QUESTION_RE.test(en.replace(/想(?=.*隊$)|\b(?:will|do)\b/gi, '')) && !EN_GROUP_RE.test(en) && (/[隊店社]$/.test(line) || !(STATUS_RE.test(line.replace(/素(?!食)/g, '')) || GROUP_RE.test(line)))
}
/**
 * 一行名字、下一行他的電話：電話跟著上一行那個人，不另外算一支籤（以前一個人兩支，沒寫電話的只有一支，2026-12-31）。
 * 整份每一行不是名字就是電話、每支電話的正上方都是名字才算；有一行看不懂、電話在最前面、兩支電話連著、中間空一行，都回 null，照舊
 * @param {string[]} lines
 * @returns {Set<number> | null} 電話是第幾行（0 起算，空白行不算）
 */
function telsUnder(lines) {
  const flat = lines.map(flatLine)
  if (!flat.some(isTelLine)) return null
  /** @type {Set<number>} */
  const out = new Set()
  let above = '', k = 0
  for (const [i, line] of flat.entries()) {
    const kind = lines[i].trim() === '' ? '' : isTelLine(line) ? 'tel' : isNameLine(line) ? 'name' : 'no'
    if (kind === 'no' || (kind === 'tel' && above !== 'name')) return null
    if (kind === 'tel') out.add(k)
    if (kind) k++
    above = kind
  }
  return out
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
  const result = { mode: 'empty', rows: [], header: null, columns: [], nameCol: 0, people: [], skippedBlank: 0, duplicates: [], count: 0, joined: false, titles: [], unsure: false, sides: null }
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
        // 第一行是題目：「1、姓名」「您的姓名（不會公開，僅供抽獎）」不拆成好幾個人
        if (/[、，]/.test(l) && !(nonEmpty.indexOf(l) < 3 && asksName(l))) for (const t of l.split(/[、，]/)) rows.push([t])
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
      const col = Math.max(nameColOf(head, rows), 0)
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

  // 左右兩排：右邊先不收，交給畫面問（opts.sides 是主辦人按的）。編號接得下去（1 到 5、6 到 10）的標準簽到表也要問：
  // 右邊可能是阿嬤、贊助廠商、同一批人的英文名，看不出來。抽到不該抽的人比多按一下嚴重（2026-12-25）
  /** @type {ParseResult['sides']} */
  let sides = null
  let guessed = 0 // 看表頭看不出來時，名字在哪一欄
  let left = -1 // 只算第一欄
  if (rows.length && mode !== 'list' && mode !== 'lines') {
    const at = header ? nameSides(header, rows) : []
    // 英文的「Smith Jr, John Paul」是姓和名，不是兩個人。第一欄整欄是號碼才從第二欄找起：「客戶公司、窗口、業務」「LINE 暱稱、推薦人、店長」抽的還是第一欄（2026-12-25）
    const guess = header || headerOpt === true || (opts.joinNames && nameParts(header, rows, mode, nonEmpty)) ? [] : guessSides(rows, rows.some((r) => r[0]) && rows.every((r) => !r[0] || /^\d{1,5}$/.test(r[0])) ? 1 : 0)
    /** 右邊有哪些人 @param {number[]} cols */
    const who = (cols) => [...new Set(cols.slice(1).flatMap((i) => rows.map((r) => r[i] ?? '').filter((c) => c !== '')))]
    /** 自己選了抽別欄：照他的，不提右邊。選的是第一欄姓名還是要問，那不等於說過右邊不算 @param {number} i */
    const other = (i) => typeof opts.nameCol === 'number' && opts.nameCol !== i
    if (at.length && header) {
      const one = stackSides(header.map(sameLabel), header, rows, at)
      const on = opts.sides === 'all'
      // 右邊只是把同一個人再寫一次：沒有多出來的人，照原來的讀
      if (one.rows.length > rows.length && (on || !other(at[0]))) {
        // 沒有人的那一排（表格印了、沒人簽）不算
        sides = { n: at.filter((i) => rows.some((r) => (r[i] ?? '') !== '')).length, on, ask: !on && opts.sides !== 'first', who: who(at), more: 0 }
        if (on) {
          header = one.labels
          rows = one.rows
        } else left = at[0]
      }
    } else if (guess.length && (opts.sides === 'all' || !other(guess[0]))) {
      sides = { n: guess.length, on: opts.sides === 'all', ask: !opts.sides?.match(/all|first/), who: who(guess), more: 0 }
      guessed = guess[0] // 「1、王小明、3、陳大文」沒有欄名：抽名字，不抽編號
      if (sides.on) {
        const step = guess[1] - guess[0]
        const width = Math.max(...rows.map((r) => r.length))
        // 每一排一樣寬時照位置對；不一樣寬的只收名字
        const even = guess.every((g, k) => g === guess[0] + k * step) && guess[0] < step
        const keys = Array.from({ length: width }, (_, i) => (even ? `c${i % step}` : guess.includes(i) ? 'name' : `x${i}`))
        const one = stackSides(keys, keys, rows, guess)
        rows = one.rows
        guessed = one.name
      }
    }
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
  let unsure = false
  if (typeof opts.nameCol === 'number' && opts.nameCol >= 0 && opts.nameCol < colCount) {
    nameCol = Math.floor(opts.nameCol)
  } else {
    const hi = left >= 0 && !joined ? left : header ? nameColOf(header, rows) : -1 // 姓和名合成一欄之後，名字在第一欄
    if (hi >= 0) nameCol = hi
    else if (guessed) nameCol = guessed
    else if (whenBelow(rows, 0)) {
      // 看不出名字在哪一欄，第一欄又整欄是日期時間（表單的時間戳記）：那不會是人，換成像人名的那一欄
      const cols = Array.from({ length: colCount }, (_, i) => i)
      const i = cols.findIndex((k) => namesBelow(rows, k))
      nameCol = Math.max(i >= 0 ? i : cols.findIndex((k) => !whenBelow(rows, k) && below(rows, k).some((c) => c !== '')), 0)
    }
    if (hi < 0 && !sides && !joined) ({ col: nameCol, unsure } = byContent(rows, nameCol, colCount))
  }

  const tels = mode === 'lines' && !header && !titles.length && opts.rules !== false ? telsUnder(lines) : null
  /** @type {Person[]} */
  const people = []
  rows.forEach((r, idx) => {
    if (tels?.has(idx)) return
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

  // 說要算會變成幾個人：真的照「要算」讀一次，跟按下去之後一樣
  if (sides?.ask) sides.more = parse(input, { ...opts, sides: 'all' }).count - people.length
  return { mode, rows, header, columns: labels, nameCol, people, skippedBlank: skipped, duplicates, count: people.length, joined: !!joined, titles, unsure, sides }
}

/**
 * 整份換掉了，不是在改原來的名單：清空，或第一行和最後一行都不一樣。這時「抽哪一欄」要重新判斷：
 * 沿用上一份的欄位，新名單會抽到部門那一欄（2026-12-25）。只有一行時改一個字首尾就都變了，看不出來，不算；
 * 全選再貼上的由 ListSource 的 beforeinput 看選取範圍
 * @param {string} before
 * @param {string} after
 */
export function newList(before, after) {
  /** @param {string} s */
  const ends = (s) => { const l = s.split(/\r\n|\r|\n/).filter((x) => x.trim()); return [l[0] ?? '', l[l.length - 1] ?? ''] }
  const [a, b] = [ends(before), ends(after)]
  return !after.trim() || (/\S\s*[\r\n]\s*\S/.test(before) && a[0] !== b[0] && a[1] !== b[1])
}

/**
 * 整數；全形數字也收。不是整數回 NaN
 * @param {unknown} v
 * @returns {number}
 */
export function toInt(v) {
  const s = typeof v === 'number' ? '' : normalizeDigits(v).trim()
  const n = typeof v === 'number' ? Math.floor(v) : /^-?\d+$/.test(s) ? parseInt(s, 10) : NaN
  // 超過 2 的 53 次方，加一還是同一個數：從 a 數到 b 的迴圈永遠停不下來，整頁卡死
  return Number.isSafeInteger(n) ? n : NaN
}

/**
 * 要跳過的號碼怎麼讀：「3, 7, 10-12」→ [[3, 3], [7, 7], [10, 12]]，由小到大、重疊與相連的合在一起。
 * 收「、，；」、全形數字、~ ～ － 到 至，也收大家順手會寫的「7號」「#7」「第 7 號」「No.7」「7/23」「7 和 23」「20-」。
 * 看不懂的放進 unread，畫面要講：以前默默略過，寫「7號」的人以為跳過了，7 號照樣抽得到（2026-12-25）
 * 只算到區間，不攤開：以前攤開時合計只算前 10 萬個，「1-155000」後面的不聲不響不算，該排除的還抽得到（2026-12-24）
 * @param {unknown} text
 * @returns {{ spans: [number, number][], unread: string[] }}
 */
export function readExclude(text) {
  // 先把連續空白併成一個：直接用 \s* 夾著找連接符號，貼到幾萬個空白時每打一個字都會卡
  const s = normalizeDigits(text ?? '').replace(/\s+/g, ' ')
    .replace(/(\d) ?(?:號碼?|号|番)/g, '$1 ').replace(/(?:第|[#＃№]|座號|編號|號碼|\bno\.?) ?(?=\d)/gi, ' ').replace(/ {2,}/g, ' ')
    .replace(/(\d) ?(?:[/／&＆+＋和跟與及]|and\b) ?(?=\d)/gi, '$1 ').replace(/(\d) ?(?:to|through) ?(?=\d)/gi, '$1-')
    .replace(/ {2,}/g, ' ').replace(/ ?(?:[-－–—~～〜]|到|至) ?/g, '-')
  const num = (/** @type {string} */ v) => Math.min(parseInt(v, 10), Number.MAX_VALUE)
  /** @type {[number, number][]} */
  const all = []
  /** @type {Set<string>} */
  const unread = new Set()
  for (const p of s.split(/[,，、;；\s]+/)) {
    const m = /^(\d+)(?:-(\d*))?$/.exec(p)
    if (!m) { if (p) unread.add(p); continue }
    const a = num(m[1])
    const b = m[2] ? num(m[2]) : a // 「20-」還沒打完：先算 20
    all.push(a <= b ? [a, b] : [b, a])
  }
  all.sort((x, y) => x[0] - y[0])
  /** @type {[number, number][]} */
  const out = []
  for (const [a, b] of all) {
    const last = out.at(-1)
    if (last && a <= last[1] + 1) last[1] = Math.max(last[1], b)
    else out.push([a, b])
  }
  return { spans: out, unread: [...unread] }
}
/** @param {unknown} text @returns {[number, number][]} */
export const excludeSpans = (text) => readExclude(text).spans

/**
 * 排除的號碼有哪些落在 from 到 to（含）、範圍外有幾個。from 到 to 最多 MAX_RANGE 個，呼叫端先檢查
 * @param {unknown} text
 * @param {number} from
 * @param {number} to
 * @returns {{ inside: number[], outside: number, unread: string[] }}
 */
export function excludeIn(text, from, to) {
  /** @type {number[]} */
  const inside = []
  let total = 0
  const { spans, unread } = readExclude(text)
  for (const [a, b] of spans) {
    total += b - a + 1
    const lo = Math.max(a, from)
    const n = Math.min(b, to) - lo + 1
    for (let i = 0; i < n; i++) inside.push(lo + i)
  }
  return { inside, outside: Math.min(total - inside.length, Number.MAX_SAFE_INTEGER), unread }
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
