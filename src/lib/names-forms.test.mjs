// 表單回應貼進來，抽的一定是人，不是時間戳記，也不是「請問您的姓名」這幾個字（2026-12-25：正式站抽到填表時間）。
// 題目是另一家 AI 照 Google 表單、Microsoft Forms、SurveyCake 的寫法列的，沒有看過 names.mjs 的規則。
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { asksName, parse } from './names.mjs'
import { readBulk } from '../features/wheel/wheel.mjs'

const NAME_ZH = [
  '姓名', '姓名*', '姓名 *', '姓名＊', '姓 名', '姓　名', '姓名（必填）', '姓名(必填)', '*姓名', '【必填】姓名', '1. 姓名', '1、姓名', '01. 您的姓名', 'Q1. 請問您的大名？', 'Q1：姓名（請填真實姓名）',
  '(1) 參加者姓名', '（一）姓名', '一、姓名*', '2. 請填寫您的真實姓名 *', '3) 您的中文姓名', '請問您的大名', '請問您的大名？', '請問怎麼稱呼您？', '請問該如何稱呼您呢？', '您的姓名', '您的大名', '您的稱呼', '稱呼', '稱呼（或暱稱）',
  '怎麼稱呼', '真實姓名', '真實姓名（抽獎核對用）', '中文姓名', '中文全名', '中文真實姓名*', '英文姓名', '英文名字', '中英文姓名', '姓名（中英文皆可）', '姓名 / 英文名', '姓名 Name', '姓名 / Name', '姓名 (Name)',
  '姓名（Name）*', '中文姓名 Chinese Name', '英文姓名 English Name', '全名 Full Name*', '參加者姓名 Participant Name', '員工姓名 / Employee Name', '您的姓名 Your Name', '參加抽獎者姓名',
  '抽獎人姓名', '抽獎姓名', '抽獎顯示名稱', '中獎人姓名', '中獎領獎人姓名', '得獎者姓名', '領獎人真實姓名（需與證件相符）', '抽獎用姓名／暱稱', '請留下您的大名參加抽獎！', '同仁姓名', '員工姓名', '員工中文姓名', '同仁大名',
  '同仁姓名（如為約聘請備註）', '報名同仁姓名', '尾牙參加同仁姓名', '春酒出席人員姓名', '人員姓名', '職員姓名', '參加者姓名', '參與者姓名', '報名者姓名', '報名人姓名', '出席者姓名', '簽到人姓名', '與會者姓名', '貴賓姓名', '來賓大名',
  '填表人姓名', '學生姓名', '學員姓名', '同學姓名', '孩子的姓名', '小朋友姓名', '寶貝姓名', '貴子弟姓名', '學生中文姓名（家長代填）', '上課學員姓名*', '考生姓名', '暱稱', '您的暱稱', 'LINE 名稱', 'LINE 顯示名稱', 'Line名字',
  'LINE 暱稱（方便群組通知）', 'IG 帳號', 'Instagram 帳號（抽獎公告用）', 'FB 顯示名稱', 'Threads 帳號', '社群暱稱', 'DC 名稱', 'Discord 使用者名稱', 'YouTube 帳號名稱', '蝦皮帳號', '遊戲 ID / 角色名稱',
  '會員姓名', '買家姓名', '👤 姓名', '✨ 您的姓名*', '🎉 抽獎人姓名', '✍️ 請填寫您的大名', '🙋 怎麼稱呼您？', '🎁 中獎聯絡姓名', '📌 參加者姓名（必填）', '🌟 LINE 暱稱 / 姓名', '👉 您的稱呼', '📝 報名人全名',
  '姓名（請填寫與身分證相同之全名，俾利中獎核對）', '您的姓名（不會公開，僅供本次抽獎聯繫）', '請輸入您的姓名或常用稱呼', '姓名（請勿填寫英文簡稱或綽號）', '稱呼（例如：王小明、陳小姐）', '姓名（外籍同仁請填護照英文名）', '請問您的真實姓名是？', '填寫者大名（核銷用）',
  '收件人姓名（獎品寄送用）', '領獎姓名（現場核對用）', '大名', '名字', '你的名字', '您的名字*', '姓名：', '姓名:', '姓　名：', '請問你叫什麼名字', '貴姓大名', '姓名(無則填暱稱)',
]
const NAME_EN = [
  'Name', 'Name*', 'Name *', 'Name (required)', 'Name (Required)*', 'Full Name', 'Full name*', 'Your name', 'Your Name*', 'Your Full Name',
  'What is your full name?', 'What is your name?', 'What\'s your name?', 'How should we call you?', 'How should we address you?',
  'Please enter your full name', 'Please provide your name*', 'Enter your name below:', 'Who are you?', 'May we have your name?', 'First and last name',
  'First & Last Name*', 'First Name / Last Name', 'First Name', 'Last Name', 'Legal Name (as shown on ID)', 'Preferred Name',
  'Preferred Name / Nickname', 'Display Name', 'English Name', 'Participant\'s name', 'Participant Name*', 'Attendee Name', 'Guest Name',
  'Registrant Name', 'Entrant Name', 'Raffle Participant Name', 'Winner Name (for prize pickup)', 'Contestant Name', 'Member Name', 'Employee name',
  'Employee Full Name*', 'Staff Name', 'Colleague Name', 'Student Name', 'Student\'s Full Name', 'Child\'s Name',
  'Kid\'s Name (if filling out for your child)', 'Learner Name', 'Applicant Name', '1. Name', '1. Your Full Name*', 'Q1. What is your name?',
  '01 - Full Name', '(1) Participant Name', '2) Full Name (First, Last)', '* Full Name', '[Required] Your Name', 'Q1: Full Name (No nicknames please)',
  '1. First and Last Name *', 'Nickname', 'Your Nickname / Alias', 'Instagram Handle (@username)', 'IG Handle*', 'Twitter / X Handle',
  'Discord Username', 'Slack Display Name', 'TikTok Username', 'YouTube Handle', 'Username / Gamertag', '👤 Full Name', '✨ Your Name*',
  '🎉 Raffle Entry Name', '✍️ Name (as it appears on your badge)', '🙋 What\'s your name?', 'NAME', 'full_name', 'Name:',
  'Name / Nickname (shown on screen)', 'Full Name (for lucky draw verification)', 'Name (First Name, Last Name)', 'Name (e.g., Jane Doe)',
  'Your name (will be announced if you win)', 'Recipient Name', 'Customer Name', 'Respondent Name', 'Volunteer Name', 'Speaker / Guest Name',
  'Full Name (in English)', 'Name (optional nickname in brackets)',
]
/** 不是問名字的題目，排在姓名前面 */
const OTHER_ZH = [
  '時間戳記', '填表時間', '提交時間', '建立時間', '完成時間', '電子郵件地址', '電子郵件', 'Email', 'E-mail 信箱*', '聯絡信箱（中獎通知用）', '聯絡電話', '手機號碼*', '行動電話', '分機號碼', '員工編號', '工號*', '學號',
  '身分證字號後四碼', '寄送地址', '聯絡地址（郵遞區號＋地址）', '部門', '請問您的部門', '所屬部門／單位*', '單位名稱', '公司名稱', '公司／機構名稱', '職稱', '所屬分店／據點', '就讀學校名稱', '班級／年級', '是否參加',
  '請問您是否出席本次活動？*', '參加場次', '同行人數', '攜伴人數（不含本人）', '餐點選擇', '飲食習慣（葷／素）*', '是否有食物過敏？', '交通方式', '是否需要搭乘接駁車？', '衣服尺寸（T-shirt）', '制服尺碼', '請問您是從哪裡得知本次活動的？',
  '活動滿意度評分（1-5分）', '想對公司說的話', '給主辦單位的建議', '本次最期待的獎項', '許願獎品', '備註', '其他補充說明', '您是否願意提供姓名', '是否同意公開中獎姓名？*', '是否同意於公告欄顯示真實姓名？', '中獎時是否願意公開您的名字？',
  '個資同意聲明（姓名與電話僅供抽獎使用）', '隱私權條款同意*', '是否已核對姓名與工號無誤？', '名牌是否需要加印英文名字？', '您希望獎狀上顯示中文還是英文姓名？', '是否需要開立含抬頭姓名之收據？', '推薦人', '推薦人姓名', '介紹人姓名（若無免填）',
  '邀請您參加的業務姓名', '直屬主管姓名', '緊急聯絡人', '緊急聯絡人姓名', '緊急聯絡人電話', '攜伴者姓名', '同桌親友姓名', '專案名稱', '團隊名稱', '隊伍名稱*', '活動名稱', '課程名稱', '寵物名字', '銀行帳號（匯款退費／獎金用）', '匯款帳號後五碼',
  '發票號碼', '訂單編號*', '性別', '年齡區間', '出生年月日', '居住縣市', '年資', '入職日期', '是否為本公司會員？', '您使用過我們的產品嗎？', '請問您對本次尾牙主題的看法', '是否需要停車折抵？', '2. 聯絡電話*', '3. 電子信箱 Email',
  '4. 所屬部門 / Department', '5. 是否參加抽獎？', 'Q3：飲食需求（葷／全素／蛋奶素）', '📞 聯絡手機', '📧 Email 信箱', '🏢 公司／單位', '🍱 便當口味選擇', '🚗 車牌號碼（停車用）', '序號', '編號', '桌次', '座位編號',
  '報到狀態', '抽獎資格', '繳費狀態', '分數', '填寫日期', '上傳截圖／證明檔案',
]
const OTHER_EN = [
  'Timestamp', 'Submission Time', 'Completion time', 'Email Address', 'Email*', 'Work Email', 'What is your phone number?', 'Phone Number*',
  'Mobile / Cell Phone', 'Mailing Address', 'Department', 'Department / Team*', 'Job Title', 'Role / Position', 'Employee ID', 'Staff ID #',
  'Student ID', 'Order Number', 'Ticket ID', 'Office Location', 'Company name', 'Organization Name*', 'School Name', 'Team Name', 'Project Name',
  'Manager\'s Name', 'Supervisor Name', 'Referrer Name (if any)', 'Referred by (Name)', 'Emergency contact name', 'Emergency contact phone',
  'Plus-one\'s Name', 'Companion\'s Name (Plus One)', 'Bank Account Name / Number', 'Favorite Brand Name', 'Event Name',
  'Would you like your name published if you win?', 'Do you consent to showing your name on screen?', 'Name on Credit Card / Invoice', 'Pet\'s Name',
  'Will you attend?', 'RSVP Status*', 'Number of Guests', 'Dietary Restrictions', 'Meal Preference (Veg / Non-Veg)', 'Food Allergies', 'T-shirt size',
  'Hoodie Size (S/M/L/XL)', 'Need Shuttle Bus?', 'Parking Required?', 'How did you hear about us?', 'How satisfied are you with this event? (1-5)',
  'Any comments or suggestions?', 'Additional Notes', 'Remarks', 'What prize are you hoping to win?', 'Years at the company', 'Age Group',
  'Country / Region', 'Date of Birth', '2. Email Address*', '3. Department', 'Q4: T-shirt Size', '📧 Work Email', '📞 Contact Number',
  '🏢 Company / Organization', 'Table Number', 'Seat #', 'Check-in Status', 'Score',
]
/** 第一個人的備註欄：看起來像欄名，其實是他的資料 */
const CELLS = [
  '請補姓名', '未填姓名', '姓名待確認', '要改姓名', '姓名有誤', '缺姓名', '姓名不完整', '補填真實姓名', '尚未提供姓名', '待補大名', '請確認帳號', '無帳號', '沒有 IG 帳號', '不提供電話', '未留電話', '無聯絡電話', '無信箱',
  'Email 有誤', '電話待補', '聯絡方式待確認', '總公司', '業務單位', '人事部門', '行政部', '資訊處', '行銷部', '研發單位', '客服中心', '財務會計部', '管理部', '參加者', '員工', '正式同仁', '實習生', '外包人員', '貴賓',
  '來賓', '學生', '家長代填', '推薦人介紹', '現場報到時再核對姓名', '與身分證姓名相同', '已改名請以新姓名為主', '名字有罕見字打不出來', '名牌請印英文名', '中獎勿公開姓名', '暱稱即可', '同上姓名', '姓名重複請刪除', '此人姓名已登記',
  '新進員工尚無工號', '尚未分配部門', '跨部門支援', '部門異動中', '無員工編號', '工號待補', '資料有誤請重填', '請確認聯絡資訊', '重複報名', '已取消參加', '不參加抽獎', '僅參加晚宴', '不吃牛', '全素食', '無飲食禁忌', '自行前往',
  '需搭接駁車', '不需停車', '同行一人', '未攜伴', '無', '無備註', '沒有', '不方便提供', '暫不提供', '略', '免填', '待定', '未知', '同上', '請填寫完整地址', '未提供收件地址', '無 LINE 名稱', 'FB 名稱已更改',
  '請核對英文姓名', '收件人同本人', '緊急聯絡人待補', '無推薦人', '公司名稱待確認', '學員本人',
  'name missing', 'needs name', 'check name', 'Student', 'no email', 'name TBD', 'wrong name', 'update name', 'duplicate name', 'no nickname',
  'Employee', 'Guest', 'Participant', 'Staff', 'HQ / Head Office', 'Sales Department', 'Engineering', 'HR Dept', 'no phone number',
  'missing employee ID', 'N/A', 'None', 'not provided', 'same as above', 'prefer not to say', 'no company name', 'verify account', 'no IG handle',
  'confirm full name', 'pending registration',
]
const ZH = ['王小明', '李小華', '阿傑', '歐陽菲菲', 'Amy Chen', '小熊'], EN = ['Olivia Smith', 'Noah Reed', 'Ava Stone', 'Liam', 'Mia Clark', 'Zoë']
const DEPT = ['業務部', '研發部', '業務部', '人資部', '財務部', '研發部'], TEAM = ['Sales', 'HR', 'Sales', 'Design', 'Finance', 'HR']
const at = (/** @type {number} */ i) => `2026/12/2${i} 下午 2:1${i}:03`, atEn = (/** @type {number} */ i) => `12/2${i}/2026 14:1${i}:03`
/** @param {string[][]} rows @param {string} [sep] */
const text = (rows, sep = '\t') => rows.map((r) => r.map((c) => (sep === ',' && /[,"]/.test(c) ? `"${c.replace(/"/g, '""')}"` : c)).join(sep)).join('\n')
/** @param {string[][]} rows @param {string} [sep] */
const people = (rows, sep) => parse(text(rows, sep), { defaultLabel: (i) => `第 ${i + 1} 欄` }).people.map((p) => p.name)

for (const [lang, asks, who, when, team, T, D, others, me] of /** @type {[string, string[], string[], (i: number) => string, string[], string, string, string[], string][]} */ ([
  ['中文', NAME_ZH, ZH, at, DEPT, '時間戳記', '部門', OTHER_ZH, '請問您的姓名'],
  ['英文', NAME_EN, EN, atEn, TEAM, 'Timestamp', 'Department', OTHER_EN, 'What is your full name?'],
])) {
  test(`${lang}表單問名字的 ${asks.length} 種寫法：六種排法都抽到人`, () => {
    const wrong = []
    for (const q of asks) {
      for (const [kind, rows, sep] of /** @type {[string, string[][], string?][]} */ ([
        ['單欄', [[q], ...who.map((x) => [x])]],
        ['時間、題目、部門', [[T, q, D], ...who.map((x, i) => [when(i), x, team[i]])]],
        ['時間、題目、部門（CSV）', [[T, q, D], ...who.map((x, i) => [when(i), x, team[i]])], ','],
        ['題目、部門', [[q, D], ...who.map((x, i) => [x, team[i]])]],
        ['部門、題目', [[D, q], ...who.map((x, i) => [team[i], x])]],
        ['編號、題目', [['ID', q], ...who.map((x, i) => [`A00${i}`, x])]],
      ])) { const got = people(rows, sep); if (got.join('|') !== who.join('|')) wrong.push(`${kind}：${q} → ${got.join('、')}`) }
    }
    assert.deepEqual(wrong, [])
  })
  test(`${lang}表單其他的 ${others.length} 種題目排在前面：還是抽姓名那一欄`, () => {
    assert.deepEqual(others.filter((q) => people([[T, q, me], ...who.map((x, i) => [when(i), ['是', '否', '無', '可', '是', '否'][i], x])]).join('|') !== who.join('|')), [])
  })
  test(`${lang}表單貼到轉盤：轉的是人`, () => {
    const wrong = []
    for (const q of asks) for (const sep of ['\t', ',']) { const got = readBulk(text([[T, q, D], ...who.map((x, i) => [when(i), x, team[i]])], sep)).rows.map((x) => x.name); if (got.join('|') !== who.join('|')) wrong.push(`${q} → ${got.join('、')}`) }
    assert.deepEqual(wrong, [])
  })
}
test('轉盤只貼一欄：「請問您的姓名」不上轉盤，「姓名、興趣、家鄉」是要轉的題目', () => {
  assert.deepEqual(readBulk(['請問您的姓名', ...ZH].join('\n')).rows.map((x) => x.name), ZH)
  assert.deepEqual(readBulk('姓名\n興趣\n家鄉').rows.map((x) => x.name), ['姓名', '興趣', '家鄉'])
})

test('備註欄的「請補姓名」這類字：第一個人還在名單裡', () => {
  const wrong = []
  for (const c of CELLS) {
    for (const rest of [['', '', '', '', ''], ['', '吃素', '', '已繳', ''], ['已繳費', '吃素', '晚到', '不出席', '已繳費']]) {
      for (const rows of [ZH.map((x, i) => [x, i ? rest[i - 1] : c]), ZH.map((x, i) => [x, DEPT[i], i ? rest[i - 1] : c])]) if (people(rows).join('|') !== ZH.join('|')) wrong.push(`${c} → ${people(rows).join('、')}`)
    }
  }
  assert.deepEqual(wrong, [])
})

test('兩邊都可能的字看內容：下面整欄是人名才是欄名，旁邊已經是人就是備註', () => {
  for (const q of ['請填姓名', '確認姓名', '需填姓名', '要參加抽獎的姓名']) {
    assert.deepEqual(people([['部門', q], ['業務部', '王小明'], ['研發部', '阿傑']]), ['王小明', '阿傑'], q)
    assert.deepEqual(people([['阿傑', q], ['小美', '已繳費'], ['大雄', '吃素']]), ['阿傑', '小美', '大雄'], q)
  }
  assert.deepEqual(['請問您的姓名？', '１．您的大名（必填）', '請補姓名', '陳大名', '@name', 'Company name'].map(asksName), [2, 2, 0, 0, 0, 0])
})

test('看不出名字在哪一欄時，不會去抽整欄的日期時間', () => {
  assert.deepEqual(people([['時間戳記', '想對公司說的話', '參加的人'], [at(0), '加油加油加油', '王小明'], [at(1), '加油加油加油', '阿傑'], [at(2), '加油加油加油', '小熊']]), ['王小明', '阿傑', '小熊'])
  assert.deepEqual(people([[at(0), '王小明', '業務部'], [at(1), '阿傑', '研發部']]), ['王小明', '阿傑'], '沒有複製到標題列')
  assert.deepEqual(people([['識別碼', '開始時間', '完成時間', '電子郵件', '名稱', '請問您的姓名'], ...ZH.map((x, i) => [String(i + 1), at(i), at(i), 'anonymous', 'anonymous', x])]), ZH, 'Microsoft Forms')
  assert.deepEqual(people([['ID', 'Start time', 'Name', 'What is your full name?'], ['1', atEn(0), '', 'Mia Clark'], ['2', atEn(1), '', 'Noah Reed']]), ['Mia Clark', 'Noah Reed'], 'Name 整欄空白')
  assert.deepEqual(people([['推薦人姓名', '姓名'], ['陳大文', '王小明'], ['', '李小華']]), ['王小明', '李小華'])
})

test('破冰轉盤：每一項都是問題時，第一題「What is your name?」留在轉盤上', () => {
  const ask = ['What is your name?', 'What is your favorite food?', 'Where did you grow up?']
  assert.deepEqual(readBulk(ask.join('\n')).rows.map((x) => x.name), ask)
  assert.deepEqual(readBulk(['What is your name?', 'Mia Clark', 'Noah Reed'].join('\n')).rows.map((x) => x.name), ['Mia Clark', 'Noah Reed'])
})
