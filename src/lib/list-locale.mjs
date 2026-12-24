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

const JA_NAMES = ['氏名', '名前', 'お名前', '姓名', '姓', '名称', '参加者', '参加者名', '生徒名', '児童名', '園児名', '学生名', '社員名', '会員名',
  'ニックネーム', 'ハンドルネーム', 'ユーザー名', 'アカウント名', '表示名']
const JA_OTHERS = ['名', 'ふりがな', 'フリガナ', 'カナ', 'かな', 'よみがな', '所属', '部署', '部門', '課', '係', '役職', '職種', '会社', '会社名', '団体名', '支店', '店舗',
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
    wheelNames: new Set([...JA_NAMES, '項目', '項目名', '景品', '景品名', '賞品', '賞品名', '賞', '選択肢', '候補', 'メニュー', 'アイテム', '内容', 'お題']),
    wheelOthers: new Set([...JA_OTHERS, '重み', '比率', '確率', '在庫', '数', '個数', '数量', '本数', '単価', '出席番号', '社員番号', '席番号', '順番']),
    encoding: 'shift_jis',
  }),
})

/** 這個語系的規則；沒有特別規則的語系回 undefined @param {string | null | undefined} code @returns {ListLocale | undefined} */
export const listLocale = (code) => (code && Object.hasOwn(LIST_LOCALES, code) ? LIST_LOCALES[code] : undefined)

const MAX_SUFFIX_CELL = 10
/** @param {string} c @param {ReadonlySet<string>} exact @param {readonly string[]} suffix */
const matches = (c, exact, suffix) => exact.has(c) || (c.length <= MAX_SUFFIX_CELL && suffix.some((w) => c.length > w.length && c.endsWith(w)))

/** 這格是名字那一欄的表頭 @param {string} cell 去掉前後空白與結尾冒號的字 @param {ListWords} words */
export const isNameWord = (cell, words) => matches(cell, words.names, words.nameSuffix)
/** 這格是表頭（名字或其他欄） @param {string} cell @param {ListWords} words */
export const isHeaderWord = (cell, words) => isNameWord(cell, words) || matches(cell, words.others, words.otherSuffix)
