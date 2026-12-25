import test from 'node:test'
import assert from 'node:assert/strict'
import { parse } from './names.mjs'

// 第一列到底是欄名還是第一個人（2026-12-25）。兩種錯都不能有：把欄名、時間戳記當成人；把第一個人（備註欄寫著「請填寫您的姓名」）當成欄名，他永遠抽不到。
// 1. 另外兩家 AI 審這次修正時找到的例子  2. 隨機名單，標準答案已知，種子固定

/** | 是 Tab，⏎ 是換行 @param {string} s */
const paste = (s) => s.replace(/\|/g, '\t').replace(/⏎/g, '\n')
const CASES = [
  ['1 請填本名', '王小明|請填本名⏎陳美玲|已報到⏎林志豪|素食⏎張雅婷|攜伴1人', '王小明,陳美玲,林志豪,張雅婷'],
  ['2 只填暱稱？', '王小明|只填暱稱？⏎陳美玲|已報到⏎林志豪|已報到⏎張雅婷|素食', '王小明,陳美玲,林志豪,張雅婷'],
  ['3 本名（不確定？）', '王小明|本名（不確定？）⏎陳美玲|已報到⏎林志豪|素食⏎張雅婷|素食', '王小明,陳美玲,林志豪,張雅婷'],
  ['4 暱稱（未填）', '王小明|暱稱（未填）⏎陳美玲|已報到⏎林志豪|素食⏎張雅婷|素食', '王小明,陳美玲,林志豪,張雅婷'],
  ['4b 帳號（未填）', '王小明|帳號（未填）⏎陳美玲|已報到⏎林志豪|素食⏎張雅婷|素食', '王小明,陳美玲,林志豪,張雅婷'],
  ['5 real name?', 'Alex Chen|real name?⏎Ben Lin|confirmed⏎Chloe Wu|vegetarian⏎David Ho|VIP', 'Alex Chen,Ben Lin,Chloe Wu,David Ho'],
  ['5b full name please', 'Alex Chen|full name please⏎Ben Lin|confirmed⏎Chloe Wu|vegetarian⏎David Ho|VIP', 'Alex Chen,Ben Lin,Chloe Wu,David Ho'],
  ['6 自由填答', '填表時間（自動記錄）|請填寫本次抽獎姓名|最想抽到的特別大獎⏎2026/12/25 下午 2:15:03|王小明|掃地機器人⏎2026/12/25 下午 2:16:10|陳美玲|無線吸塵器⏎2026/12/25 下午 2:18:45|林志豪|氣炸鍋⏎2026/12/25 下午 2:20:01|張雅婷|咖啡機', '王小明,陳美玲,林志豪,張雅婷'],
  ['7 活動的姓名', '請問參加本次活動的姓名？⏎王小明⏎陳美玲⏎林志豪', '王小明,陳美玲,林志豪'],
  ['7b LINE 群組暱稱', '請填寫您的 LINE 群組暱稱⏎王小明⏎陳美玲⏎林志豪', '王小明,陳美玲,林志豪'],
  ['8 以便核對', '電子郵件地址|請填寫您的姓名以便核對？⏎ming@example.com|王小明⏎mei@example.com|陳美玲⏎hao@example.com|林志豪', '王小明,陳美玲,林志豪'],
  ['9 IG 帳號？', '電子郵件地址|請問您的 IG 帳號？⏎ming@example.com|@ming_123⏎mei@example.com|@mei_456⏎hao@example.com|@hao_789', '@ming_123,@mei_456,@hao_789'],
  ['9b 英文名？', '電子郵件地址|您的英文名？⏎ming@example.com|Ming⏎mei@example.com|Mei⏎hao@example.com|Hao', 'Ming,Mei,Hao'],
  ['10 單欄逗號說明', '您的姓名，不會公開，僅供抽獎⏎王小明⏎陳美玲⏎林志豪', '王小明,陳美玲,林志豪'],
  ['11 標題＋括號逗號', '2026 尾牙抽獎名單⏎您的姓名（不會公開，僅供抽獎）⏎王小明⏎陳美玲⏎林志豪', '王小明,陳美玲,林志豪'],
  ['11b 標題＋1、', '2026 尾牙抽獎名單⏎1、請問您的姓名⏎王小明⏎陳美玲⏎林志豪', '王小明,陳美玲,林志豪'],
  ['12 兩組括號', '【姓名】（僅供抽獎使用）⏎王小明⏎陳美玲⏎林志豪', '王小明,陳美玲,林志豪'],
  ['13 同行友人', '時間戳記|請問同行友人的姓名？|請問您的姓名？⏎2026/12/25 下午 2:15:03|陳大華|王小明⏎2026/12/25 下午 2:16:10|李國強|陳美玲⏎2026/12/25 下午 2:18:45|張志明|林志豪', '王小明,陳美玲,林志豪'],
  ['13b 推薦人中文姓名', '時間戳記|推薦人中文姓名|您的姓名⏎2026/12/25 下午 2:15:03|陳大華|王小明⏎2026/12/25 下午 2:16:10|李國強|陳美玲', '王小明,陳美玲'],
  ['13c 緊急聯絡人真實姓名', '時間戳記|緊急聯絡人真實姓名|姓名⏎2026/12/25 下午 2:15:03|陳大華|王小明⏎2026/12/25 下午 2:16:10|李國強|陳美玲', '王小明,陳美玲'],
  ['14 MS 多半 anonymous', '電子郵件|名稱|請問您的姓名⏎admin@company.com|管理員|王大明⏎anonymous|anonymous|陳美玲⏎anonymous|anonymous|林志豪⏎anonymous|anonymous|張雅婷⏎anonymous|anonymous|李佳蓉', '王大明,陳美玲,林志豪,張雅婷,李佳蓉'],
  ['15 user name', 'Email Address|Please enter your user name:⏎alice@example.com|alice_tw⏎bob@example.com|bob_99⏎carol@example.com|carol_lin', 'alice_tw,bob_99,carol_lin'],
  ['15b display name', 'Email Address|Please enter your display name⏎alice@example.com|alice_tw⏎bob@example.com|bob_99⏎carol@example.com|carol_lin', 'alice_tw,bob_99,carol_lin'],
  ['x 聯絡姓名＋暱稱', '聯絡姓名|暱稱⏎王小明|小明⏎林怡君|小君', '王小明,林怡君'],
  ['x 聯絡姓名＋暱稱', '聯絡姓名|暱稱⏎王小明|小明⏎林怡君|小君', '王小明,林怡君'],
  ['x 聯絡人名字＋暱稱', '聯絡人名字|暱稱⏎王小明|小明⏎林怡君|小君', '王小明,林怡君'],
  ['第一位的備註是題目', '王小明|請填寫您的姓名⏎林怡君|⏎張小華|', '王小明,林怡君,張小華'],
  ['第一位的備註是題目 後面有確認', '王小明|請問您的姓名？⏎林怡君|已確認', '王小明,林怡君'],
  ['暱稱名單 備註是題目', '小美|請問您的姓名⏎阿傑|已確認', '小美,阿傑'],
  ['帳號名單 備註是題目', '@mimi|請填寫您的姓名⏎@jack|已確認', '@mimi,@jack'],
  ['英文 備註是題目', 'Alice Chen|Please enter your name⏎Ben Lee|Confirmed', 'Alice Chen,Ben Lee'],
  ['同一個人留三次', '姓名|推薦人姓名⏎王小明|陳美玲⏎王小明|李志明⏎王小明|林怡君', '王小明,王小明,王小明'],
  ['姓名大多沒填', '姓名|推薦人姓名⏎王小明|陳美玲⏎|李志明⏎|林怡君', '王小明'],
  ['同一個人 暱稱不同', '姓名|暱稱⏎王小明|小王⏎王小明|小明⏎王小明|明哥', '王小明,王小明,王小明'],
  ['for the draw', 'Timestamp|Your name for the draw|Email Address⏎12/25/2026 14:01:00|Alice Chen|alice@example.org⏎12/25/2026 14:02:00|Ben Lee|ben@example.org', 'Alice Chen,Ben Lee'],
  ['簽到表接著貼表單', '姓名|部門⏎王小明|行銷部⏎時間戳記|請問您的姓名⏎2026/12/25 14:02:00|林怡君', '王小明,林怡君'],
  ['表單接著貼簽到表', '時間戳記|請問您的姓名⏎2026/12/25 14:02:00|王小明⏎姓名|部門⏎林怡君|行銷部', '王小明,林怡君'],
  ['同一張表貼兩次', '時間戳記|請填寫姓名⏎2026/12/25 14:01:00|王小明⏎時間戳記|請填寫姓名⏎2026/12/25 14:02:00|林怡君', '王小明,林怡君'],
  ['為何', '請問您的姓名為何？⏎王小明⏎林怡君', '王小明,林怡君'],
  ['請填姓名 同名', '請填姓名⏎王小明⏎王小明', '王小明,王小明'],
  ['帳號有底線', 'the_name⏎mia_88⏎noah.r', 'the_name,mia_88,noah.r'],
  ['第一行的帳號是 user_name', 'user_name|業務部⏎mia_88|研發部', 'user_name,mia_88'],
  ['問題籤', '請問您的姓名？⏎請問您的興趣？⏎最喜歡的電影是哪一部？', '請問您的姓名？,請問您的興趣？,最喜歡的電影是哪一部？'],
  ['英文問題籤', "What is your name?⏎What is your favorite food?⏎Where did you grow up?", 'What is your name?,What is your favorite food?,Where did you grow up?'],
  ['公司名稱在客戶名稱前面', '公司名稱|客戶名稱⏎大同公司|王小明⏎小美企業|李小華', '王小明,李小華'],
  ['編號、單位名稱、客戶名稱', '編號|單位名稱|客戶名稱⏎1|大同公司|王小明⏎2|小美企業|李小華', '王小明,李小華'],
  ['店名在店員名字前面', '門市名稱|店員名字⏎信義店|王小明⏎板橋店|李小華', '王小明,李小華'],
  ['資料庫匯出的 full_name', 'id|full_name|email⏎1|Mia Clark|m@x.co⏎2|Noah Reed|n@x.co', 'Mia Clark,Noah Reed'],
  ['一個人填匿名', '姓名|推薦人姓名⏎郭子涵|陳雅玲⏎匿名|吳怡萱⏎洪詩晴|陳雅玲', '郭子涵,匿名,洪詩晴'],
  ['居住地在暱稱前面', '居住地|LINE 暱稱⏎台中|小夏⏎高雄|Kiki', '小夏,Kiki'],
  ['居住地在姓名或暱稱前面', '居住地|姓名或暱稱⏎台中|小夏⏎高雄|Kiki', '小夏,Kiki'],
  ['欄名寫著重複', '員工編號|姓名（重複）⏎201|林采蓉⏎317|林采蓉', '林采蓉,林采蓉'],
  ['請勿填暱稱', '時間戳記|姓名，請勿填暱稱|暱稱⏎2026/12/25 10:02|林采蓉|小蓉⏎2026/12/25 10:03|郭子涵|阿涵', '林采蓉,郭子涵'],
  ['姓名大多沒填 旁邊有 LINE 暱稱', '姓名|請問您的LINE暱稱⏎郭子涵|小郭⏎|小火⏎|晴晴', '郭子涵'],
]
for (const [name, text, want] of CASES) test(`欄名還是人：${name}`, () => assert.equal(parse(paste(text)).people.map((p) => p.name).join(','), want))

let s = 0
const R = (n) => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return (s >>> 7) % n }, P = (a) => a[R(a.length)]
const zh = [...'陳林黃張李王吳劉蔡楊許鄭謝郭洪邱曾廖賴徐'], g = [...'小怡雅志家俊淑美文宇欣承冠佳宜柏翰筑瑋豪婷君明華芬玲'], nick = ['阿傑', '小美', '大雄', '胖虎', '小夫', '阿肥', '豆豆', '毛毛', '奶茶', '阿寶', '小葵', '花花'], en = ['Mia Clark', 'Noah Reed', 'Zoe Lin', 'Liam Wu', 'Emma Stone', 'Ava Chen', 'Leo Park', 'Ella Ford', 'Owen Hall', 'Ruby Cole'], first = ['Mia', 'Noah', 'Zoe', 'Liam', 'Emma', 'Ava', 'Leo', 'Ella', 'Owen', 'Ruby'], hd = ['@mia_88', '@noah.r', '@zoe_l', '@leo77', '@ava.c', '@ruby_c', '@owen_h']
const people = { zh: () => P(zh) + P(g) + P(g), nick: () => P(nick), en: () => P(en), first: () => P(first), hd: () => P(hd) }
const Q = { zh: ['姓名', '請問您的姓名', '請問您的姓名？', '請填寫姓名', '請填姓名', '1. 姓名', '您的姓名（必填）', '請輸入您的真實姓名', '貴姓大名', '參加者姓名', '要參加抽獎的姓名', '姓名（請填真實姓名）', '您的大名', '請問怎麼稱呼您？', '員工姓名 *', '您的姓名，中獎時核對身分用', '姓名 Name', '真實姓名？'], en: ['Name', 'Your name', 'What is your full name?', 'Full Name *', 'Please enter your name', '1. Your name', 'Name (required)', 'Your name for the raffle', 'First and last name', 'Participant name'] }
const other = { zh: [['部門', ['業務部', '研發部', '人資部', '行銷部', '財務部']], ['請問您的部門', ['業務部', '研發部', '人資部']], ['電話', null, () => '09' + (10000000 + R(89999999))], ['您的手機號碼？', null, () => '09' + (10000000 + R(89999999))], ['電子郵件地址', null, () => `u${R(9999)}@example.com`], ['員編', null, () => 'A' + (100 + R(899))], ['是否攜伴', ['是', '否']], ['葷素', ['葷', '素']], ['備註', ['', '', '素食', '晚到']], ['最想抽到的獎品', ['掃地機器人', '氣炸鍋', '現金', '咖啡機']], ['推薦人姓名', null, () => people.zh()], ['出生年月日', null, () => `19${70 + R(29)}/${1 + R(12)}/${1 + R(28)}`]],
  en: [['Department', ['Sales', 'Marketing', 'Finance', 'HR']], ['Email Address', null, () => `u${R(9999)}@example.com`], ['Phone number', null, () => '555-01' + (10 + R(89))], ['Favorite prize', ['Toaster', 'Gift card', 'Headphones']], ['Are you bringing a guest?', ['Yes', 'No']], ['Emergency contact name', null, () => P(en)]] }
const remarks = { zh: ['', '', '', '已報到', '素食', '晚到', '攜伴1人', '已確認', '未到', '請補姓名', '請填寫您的姓名', '請問您的姓名？', '確認姓名', '姓名？', '請填全名', '暱稱（未填）', '要改名字', '沒填姓名', '請提供真實姓名', '姓名待確認'], en: ['', '', '', 'confirmed', 'vegetarian', 'VIP', 'checked in', 'full name?', 'please enter your name', 'need full name', 'confirm name', 'name missing', 'real name please', 'What is your name?'] }
const when = (l) => l === 'zh' ? `2026/12/${10 + R(15)} ${P(['上午', '下午'])} ${1 + R(12)}:${10 + R(49)}:${10 + R(49)}` : `12/${10 + R(15)}/2026 ${R(24)}:${10 + R(49)}:${10 + R(49)}`

test('隨機名單 12,000 份：表單、簽到表、只有一欄、上面有標題、備註欄寫著「請填寫您的姓名」', () => {
  s = 20261225
  /** @type {string[]} */
  const wrong = []
  for (let t = 0; t < 12000; t++) {
    const l = R(3) ? 'zh' : 'en', kind = l === 'zh' ? P(['zh', 'zh', 'zh', 'nick', 'en', 'hd']) : P(['en', 'en', 'first', 'hd']), n = 2 + R(9)
    const names = Array.from({ length: n }, () => people[kind]()), mode = P(['form', 'form', 'header', 'header', 'remark', 'remark', 'remark', 'single', 'single-none', 'title'])
    let rows
    const cols = (k) => Array.from({ length: k }, () => P(other[l])).filter((c, i, a) => a.findIndex((d) => d[0] === c[0]) === i), val = (c) => (c[1] ? P(c[1]) : c[2]())
    if (mode === 'remark') { const extra = R(3) === 0 ? [P(l === 'zh' ? [['', ['業務部', '研發部', '人資部']], ['', null, () => 'A' + (100 + R(899))]] : [['', ['Sales', 'Marketing', 'HR']]])] : []; rows = names.map((x) => [x, ...extra.map(val), P(remarks[l])]); if (R(2)) rows[0][rows[0].length - 1] = P(remarks[l].slice(9)) }
    else if (mode === 'single' || mode === 'title') rows = [...(mode === 'title' ? [[l === 'zh' ? '2026 尾牙抽獎名單' : '2026 Holiday Raffle List']] : []), [P(Q[l])], ...names.map((x) => [x])]
    else if (mode === 'single-none') rows = names.map((x) => [x])
    else { const a = cols(1 + R(2)), b = cols(R(3)).filter((c) => !a.some((d) => d[0] === c[0])), f = mode === 'form' ? [[l === 'zh' ? P(['時間戳記', '填答時間']) : P(['Timestamp', 'Submitted at'])]] : [], left = mode === 'form' ? (R(3) ? [] : a) : R(2) ? a : []; const lf = left, rt = b; rows = [[...f.map((x) => x[0]), ...lf.map((c) => c[0]), P(Q[l]), ...rt.map((c) => c[0])], ...names.map((x) => [...f.map(() => when(l)), ...lf.map(val), x, ...rt.map(val)])] }
    const text = rows.map((r) => r.join('\t')).join('\n')
    const got = parse(text).people.map((p) => p.name).join('|')
    // 兩三個人而且全部同名、備註也一樣時分不出來，不算
    if (got !== names.join('|') && new Set(names).size > 1) wrong.push(`${mode}：${text.split('\n').slice(0, 4).join(' ⏎ ')} → ${got.slice(0, 60)}`)
  }
  assert.ok(wrong.length <= 3, `${wrong.length} 份讀錯：\n${wrong.slice(0, 8).join('\n')}`)
})
