// 各語系貼名單、匯入檔案時才用得到的規則：表頭的字、檔案編碼的退路。這些是判斷規則，不是文案，不進訊息檔。
// 沒列在這裡的語系（zh-tw、en）回 undefined，lib/names.mjs、core/text-file.mjs、features/wheel/wheel.mjs 照原本的規則走，
// 結果一個字都不變（src/lib/list-locale.test.mjs 逐項比對）。純函式，沒有 DOM。

/**
 * @typedef {object} ListWords 名單第一列是不是表頭：整格剛好是 exact 的字，或結尾是 suffix 的字（最長 10 個字）
 * @property {ReadonlySet<string>} names 名字那一欄
 * @property {readonly string[]} nameSuffix
 * @property {ReadonlySet<string>} others 其他欄
 * @property {readonly string[]} otherSuffix
 */

/**
 * @typedef {object} ListLocale
 * @property {ListWords} words 名單（抽獎）的表頭
 * @property {ReadonlySet<string>} wheelNames 轉盤貼上 CSV、試算表時的名稱欄
 * @property {ReadonlySet<string>} wheelOthers 轉盤的其他欄
 * @property {string} encoding 不是 UTF-8 的文字檔用哪個編碼讀
 */

const JA_NAMES = ['氏名', '氏名漢字', '漢字氏名', '名前', 'お名前', 'なまえ', 'おなまえ', '姓名', '姓', '名称', 'フルネーム', '参加者', '参加者名', '出席者', '出席者名',
  '対象者', '対象者名', '応募者', '応募者名', '担当者', '担当者名', 'メンバー', 'メンバー名', '生徒名', '児童名', '園児名', '学生名', '社員名', '会員名', '選手名', 'お客様名', '顧客名',
  'ニックネーム', 'ハンドルネーム', 'ユーザー名', 'アカウント名', '表示名']
const JA_OTHERS = ['名', 'ふりがな', 'フリガナ', 'カナ', 'かな', 'よみがな', '氏名カナ', '氏名かな', '氏名フリガナ', '氏名ふりがな', '所属', '所属部署', '部署', '部門', '課', '係', '役職', '職種', '会社', '会社名', '団体名', '支店', '店舗',
  '番号', 'ID', '学年', 'クラス', '組', '班', '年', 'チーム', 'グループ', '席', '座席', 'テーブル', '性別', '年齢', '電話', '携帯', 'メール', 'メールアドレス',
  '住所', '都道府県', '出欠', '備考', 'メモ']

/** @type {Readonly<Record<string, ListLocale>>} */
const LIST_LOCALES = Object.freeze({
  // 日文：
  //   - 結尾比對只收「氏名」「名前」「番号」「部署名」這幾個。「Aチーム」「営業部門」「1年1組」常常就是要抽的那一筆，只有整格剛好是「チーム」才當表頭
  //   - 日本 Windows 的 Excel 存的 CSV 是 Shift_JIS（CP932），用 Big5 讀會變成亂碼
  ja: Object.freeze({
    words: Object.freeze({
      names: new Set(JA_NAMES), nameSuffix: Object.freeze(['氏名', '名前']),
      others: new Set(JA_OTHERS), otherSuffix: Object.freeze(['番号', '部署名']),
    }),
    wheelNames: new Set([...JA_NAMES, '項目', '項目名', '景品', '景品名', '賞品', '賞品名', '商品', '商品名', '品名', '品目', '賞', '賞名', '選択肢', '候補', 'メニュー', 'アイテム', '内容', 'お題']),
    wheelOthers: new Set([...JA_OTHERS, '重み', '比率', '確率', '在庫', '数', '個数', '数量', '本数', '単価', '出席番号', '社員番号', '席番号', '順番']),
    encoding: 'shift_jis',
  }),
})

/** 這個語系的規則；沒有特別規則的語系回 undefined @param {string | null | undefined} code @returns {ListLocale | undefined} */
export const listLocale = (code) => (code && Object.hasOwn(LIST_LOCALES, code) ? LIST_LOCALES[code] : undefined)

const MAX_SUFFIX_CELL = 10
/** @param {string} c @param {ReadonlySet<string>} exact @param {readonly string[]} suffix */
const matches = (c, exact, suffix) => exact.has(c) || (c.length <= MAX_SUFFIX_CELL && suffix.some((w) => c.length > w.length && c.endsWith(w)))
/** 「氏名（漢字）」「氏名 (カナ)」當成「氏名漢字」「氏名カナ」；「社員番号（任意）」去掉括號再比一次 @param {string} c */
const bare = (c) => c.replace(/\s*[（(][^（()）]*[）)]$/, '')
/** @param {string} c */
const joined = (c) => c.replace(/[\s（()）]/g, '')

/** 這格是名字那一欄的表頭 @param {string} cell 去掉前後空白與結尾冒號的字 @param {ListWords} words */
export const isNameWord = (cell, words) => {
  if (matches(cell, words.names, words.nameSuffix)) return true
  const [j, b] = [joined(cell), bare(cell)]
  return b !== cell && !words.others.has(j) && (words.names.has(j) || matches(b, words.names, words.nameSuffix))
}
/** 這格是表頭（名字或其他欄） @param {string} cell @param {ListWords} words */
export const isHeaderWord = (cell, words) => isNameWord(cell, words) || words.others.has(joined(cell)) || matches(bare(cell), words.others, words.otherSuffix)

/**
 * 第一列是不是表頭。一格剛好像表頭還不夠：「かな」是常見的名字，「かな,営業部」是一個人。
 * 有名字那一欄的字，或至少兩格是表頭的字才算；只有一欄時，整格要是表頭的字，讀音（かな、カナ）不算。
 * @param {readonly string[]} cells 去掉前後空白與結尾冒號的字
 * @param {(cell: string) => boolean} isName 名字那一欄（names.mjs 的 isNameHeader，含 Name 這類拉丁字母的）
 * @param {(cell: string) => boolean} isHeader 任何一欄（isHeaderCell）
 */
export function isHeaderRow(cells, isName, isHeader) {
  const filled = cells.filter((c) => c !== '')
  if (filled.some(isName)) return true
  const hits = filled.filter(isHeader)
  return filled.length > 1 ? hits.length > 1 : hits.length === 1 && !/^(かな|カナ)$/.test(filled[0])
}

/** 有表頭、找不到名字那一欄，第一欄又是編號（社員番号、ID）時，改抽第一個不是「其他欄」的欄；都沒有就照舊第一欄 @param {readonly string[]} header @param {ListWords} words */
export function nameColFallback(header, words) {
  const isNo = (/** @type {string} */ c) => /^(id|no\.?|#)$/i.test(c) || bare(c).endsWith('番号')
  if (!header.length || !isNo(header[0])) return 0
  const i = header.findIndex((c, k) => k > 0 && c !== '' && !isNo(c) && !isHeaderWord(c, words))
  return i > 0 ? i : 0
}
