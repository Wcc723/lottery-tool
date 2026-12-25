// 簽到表左右兩排（編號、姓名、編號、姓名）：以前只收第一個姓名欄，右邊那排的人永遠抽不到（2026-12-25 正式站找到）。
// 右邊一律先問，不自動收：編號接得下去的，右邊還是可能是眷屬、廠商、同一批人的英文名。抽到不該抽的人比多按一下嚴重
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { parse, sameSides } from './names.mjs'
import { readBulk } from '../features/wheel/wheel.mjs'

const text = (/** @type {string} */ s) => s.replace(/\|/g, '\t').replace(/⏎/g, '\n')
/** 名字(旁邊的欄) @param {string} s @param {any} [o] */
const read = (s, o) => { const r = parse(text(s), o); return { who: r.people.map((p) => [p.name, ...Object.values(p.extra).filter(Boolean)].join('/')).join(' '), sides: r.sides && [r.sides.n, r.sides.on, r.sides.ask].join(), columns: r.columns.join() } }

/** 名稱、貼上的字、應該讀到誰（名字/旁邊的欄）、幾欄,右邊收了沒,要不要問 @type {[string, string, string, string | null, any?][]} */
const CASES = [
  ['編號、姓名兩排', '編號|姓名|編號|姓名⏎1|王小明|3|陳大文⏎2|李小華|4|阿傑', '王小明/1 李小華/2 陳大文/3 阿傑/4', '2,true,false'],
  ['只算第一欄', '編號|姓名|編號|姓名⏎1|王小明|3|陳大文⏎2|李小華|4|阿傑', '王小明/1/3/陳大文 李小華/2/4/阿傑', '2,false,false', { sides: 'first' }],
  ['姓名、部門兩排，沒有編號：先問', '姓名|部門|姓名|部門⏎王小明|業務|陳大文|人資⏎李小華|研發|阿傑|財務', '王小明/業務/陳大文/人資 李小華/研發/阿傑/財務', '2,false,true'],
  ['姓名、部門兩排，沒有編號，主辦人說要收', '姓名|部門|姓名|部門⏎王小明|業務|陳大文|人資⏎李小華|研發|阿傑|財務', '王小明/業務 李小華/研發 陳大文/人資 阿傑/財務', '2,true,false', { sides: 'all' }],
  ['三排、右邊沒填滿', '編號|姓名|簽名|編號|姓名|簽名|編號|姓名|簽名⏎1|王小明||3|陳大文||5|林美玲|⏎2|李小華||4|阿傑|||', '王小明/1 李小華/2 陳大文/3 阿傑/4 林美玲/5', '3,true,false'],
  ['中間空一欄、空白列、右排比較短', '編號|姓名||編號|姓名⏎1|王小明||4|陳大文⏎||||⏎2|李小華|||⏎3|張美玲||5|', '王小明/1 李小華/2 張美玲/3 陳大文/4', '2,true,false'],
  ['表頭上面還有一列：先問', '2026 尾牙簽到表|||⏎編號|姓名|編號|姓名⏎1|王小明|3|陳大文⏎2|李小華|4|阿傑', '王小明/1/3/陳大文 李小華/2/4/阿傑', '2,false,true'],
  ['表頭上面還有一列，主辦人說要收', '2026 尾牙簽到表|||⏎編號|姓名|編號|姓名⏎1|王小明|3|陳大文⏎2|李小華|4|阿傑', '王小明/1 李小華/2 陳大文/3 阿傑/4', '2,true,false', { sides: 'all' }],
  ['下一頁又印一次欄名：先問', '編號|姓名|編號|姓名⏎1|王小明|3|陳大文⏎2|李小華|4|阿傑⏎編號|姓名|編號|姓名⏎5|林美玲|7|黃雅婷⏎6|吳承恩||', '王小明/1/3/陳大文 李小華/2/4/阿傑 林美玲/5/7/黃雅婷 吳承恩/6', '2,false,true'],
  ['下一頁又印一次欄名，主辦人說要收', '編號|姓名|編號|姓名⏎1|王小明|3|陳大文⏎2|李小華|4|阿傑⏎編號|姓名|編號|姓名⏎5|林美玲|7|黃雅婷⏎6|吳承恩||', '王小明/1 李小華/2 林美玲/5 吳承恩/6 陳大文/3 阿傑/4 黃雅婷/7', '2,true,false', { sides: 'all' }],
  ['桌次兩個人共用：先問', '桌次|姓名|姓名⏎1|王小明|陳大文⏎2|李小華|阿傑', '王小明/1/陳大文 李小華/2/阿傑', '2,false,true'],
  ['桌次兩個人共用，主辦人說要收', '桌次|姓名|姓名⏎1|王小明|陳大文⏎2|李小華|阿傑', '王小明/1 李小華/2 陳大文/1 阿傑/2', '2,true,false', { sides: 'all' }],
  ['編號只有一欄：先問', '編號|姓名|姓名⏎1|王小明|陳大文⏎2|李小華|阿傑', '王小明/1/陳大文 李小華/2/阿傑', '2,false,true'],
  ['編號只有一欄，主辦人說要收', '編號|姓名|姓名⏎1|王小明|陳大文⏎2|李小華|阿傑', '王小明/1 李小華/2 陳大文 阿傑', '2,true,false', { sides: 'all' }],
  ['左右欄位順序不同：先問', '姓名|編號|編號|姓名⏎王小明|1|3|陳大文⏎李小華|2|4|阿傑', '王小明/1/3/陳大文 李小華/2/4/阿傑', '2,false,true'],
  ['左右欄位順序不同，主辦人說要收', '姓名|編號|編號|姓名⏎王小明|1|3|陳大文⏎李小華|2|4|阿傑', '王小明/1 李小華/2 陳大文/3 阿傑/4', '2,true,false', { sides: 'all' }],
  ['CSV', '編號,姓名,編號,姓名⏎1,王小明,3,陳大文⏎2,李小華,4,阿傑', '王小明/1 李小華/2 陳大文/3 阿傑/4', '2,true,false'],
  ['英文', 'No.|Name|No.|Name⏎1|Mia Clark|3|Noah Reed⏎2|Ava Stone|4|Liam Fox', 'Mia Clark/1 Ava Stone/2 Noah Reed/3 Liam Fox/4', '2,true,false'],
  ['英文的 First、Last 各兩排：先問', 'First Name|Last Name|First Name|Last Name⏎Mia|Clark|Noah|Reed⏎Ava|Stone|Liam|Fox', 'Mia Clark/Noah/Reed Ava Stone/Liam/Fox', '2,false,true', { joinNames: true }],
  ['英文的 First、Last 各兩排，主辦人說要收', 'First Name|Last Name|First Name|Last Name⏎Mia|Clark|Noah|Reed⏎Ava|Stone|Liam|Fox', 'Mia Clark Ava Stone Noah Reed Liam Fox', '2,true,false', { joinNames: true, sides: 'all' }],
  ['同名但是編號不同：兩個人', '編號|姓名|編號|姓名⏎1|王小明|2|王小明', '王小明/1 王小明/2', '2,true,false'],
  ['推薦人姓名不收、不提醒', '姓名|推薦人姓名⏎王小明|陳大文⏎李小華|林美玲', '王小明/陳大文 李小華/林美玲', null],
  ['姓名（中文）、姓名（英文）是同一個人', '姓名（中文）|姓名（英文）⏎王小明|Ming⏎李小華|Hua', '王小明/Ming 李小華/Hua', null],
  ['右邊把同一個人再寫一次', '編號|姓名|部門|姓名⏎1|王小明|業務|王小明⏎2|李小華|研發|李小華', '王小明/1/業務/王小明 李小華/2/研發/李小華', null],
  ['右邊那欄整欄空白', '編號|姓名|編號|姓名⏎1|王小明|3|⏎2|李小華|4|', '王小明/1/3 李小華/2/4', null],
  ['沒有欄名：先問', '王小明|陳大文⏎李小華|林志豪⏎張美玲|黃雅婷', '王小明/陳大文 李小華/林志豪 張美玲/黃雅婷', '2,false,true'],
  ['沒有欄名，按了加進來', '王小明|陳大文⏎李小華|林志豪⏎張美玲|黃雅婷', '王小明 李小華 張美玲 陳大文 林志豪 黃雅婷', '2,true,false', { sides: 'all' }],
  ['沒有欄名、有編號，按了加進來', '1|王小明|3|陳大文⏎2|李小華|4|林志豪', '王小明/1 李小華/2 陳大文/3 林志豪/4', '2,true,false', { sides: 'all' }],
  ['沒有欄名的姓名、部門：不提醒', '王小明|業務部⏎李小華|研發部⏎張美玲|業務部', '王小明/業務部 李小華/研發部 張美玲/業務部', null],
  ['沒有欄名、第一欄是編號：先抽左邊的名字，不抽編號', '1|王小明|3|陳美玲⏎2|林志豪|4|張雅婷', '王小明/1/3/陳美玲 林志豪/2/4/張雅婷', '2,false,true'],
  ['沒有欄名、右排只填一位', '1|林怡君|3|陳志明⏎2|王大偉||', '林怡君/1/3/陳志明 王大偉/2', '2,false,true'],
  ['同一列同名又同號，是同一個人又寫一次', '編號|姓名|編號|姓名⏎1|林怡君|1|林怡君⏎2|王大偉|2|王大偉', '林怡君/1/1/林怡君 王大偉/2/2/王大偉', null],
  ['第二個姓名是主管：先問', '員工編號|姓名|主管編號|姓名⏎1|王小明|91|王主管⏎2|李小華|91|王主管', '王小明/1/91/王主管 李小華/2/91/王主管', '2,false,true'],
  ['第二個姓名是主管，自己按了加進來', '員工編號|姓名|主管編號|姓名⏎1|王小明|91|王主管⏎2|李小華|92|李主管', '王小明/1/91 李小華/2/92 王主管 李主管', '2,true,false', { sides: 'all' }],
  ['第二個姓名是眷屬：先問', '姓名|部門|眷屬|姓名⏎王小明|業務部|配偶|陳美玲⏎李小華|研發部|子女|李大寶', '王小明/業務部/配偶/陳美玲 李小華/研發部/子女/李大寶', '2,false,true'],
  ['眷屬那排也有電話：先問', '姓名|電話|眷屬|姓名|電話⏎王小明|0912345678|妻|陳美玲|0922345678', '王小明/0912345678/妻/陳美玲/0922345678', '2,false,true'],
  ['右排少了部門：先問', '編號|姓名|部門|編號|姓名⏎1|王小明|業務部|3|陳大文⏎2|李小華|研發部|4|林志豪', '王小明/1/業務部/3/陳大文 李小華/2/研發部/4/林志豪', '2,false,true'],
  ['右排少了部門，主辦人說要收', '編號|姓名|部門|編號|姓名⏎1|王小明|業務部|3|陳大文⏎2|李小華|研發部|4|林志豪', '王小明/1/業務部 李小華/2/研發部 陳大文/3 林志豪/4', '2,true,false', { sides: 'all' }],
  ['手機有重複，但多一欄親屬：先問', '姓名|手機|姓名|手機|親屬⏎王小明|0912|陳小華|0923|配偶⏎李小美|0922|林小珍|0924|兒子', '王小明/0912/陳小華/0923/配偶 李小美/0922/林小珍/0924/兒子', '2,false,true'],
  ['手機有重複，但多一欄看不懂的：先問', '姓名|手機|姓名|手機|隨行⏎王小明|0912|陳小華|0923|是⏎李小美|0922|林小珍|0924|是', '王小明/0912/陳小華/0923/是 李小美/0922/林小珍/0924/是', '2,false,true'],
  ['旁邊的欄名看不懂：先問', '直屬編號|姓名|姓名⏎1|王小明|陳大文⏎2|李小華|林志豪', '王小明/1/陳大文 李小華/2/林志豪', '2,false,true'],
  ['英文的「姓, 名」不是兩排', 'Smith Jr, John Paul⏎Jones Jr, Mary Ann', 'John Paul Smith Jr Mary Ann Jones Jr', null, { joinNames: true, sides: 'all' }],
  ['下一頁的標題不會中獎：先問', '姓名|姓名⏎王小明|陳美玲⏎尾牙簽到表|⏎姓名|姓名⏎林志豪|張雅婷', '王小明/陳美玲 林志豪/張雅婷', '2,false,true'],
  ['下一頁的標題不會中獎，主辦人說要收', '姓名|姓名⏎王小明|陳美玲⏎尾牙簽到表|⏎姓名|姓名⏎林志豪|張雅婷', '王小明 林志豪 陳美玲 張雅婷', '2,true,false', { sides: 'all' }],
  ['中間空一欄，只有右排有編號：先問', '姓名||編號|姓名⏎王小明||8|陳美玲⏎李小華||9|林志豪', '王小明/8/陳美玲 李小華/9/林志豪', '2,false,true'],
  ['中間空一欄，只有右排有編號，主辦人說要收', '姓名||編號|姓名⏎王小明||8|陳美玲⏎李小華||9|林志豪', '王小明 李小華 陳美玲/8 林志豪/9', '2,true,false', { sides: 'all' }],
  ['只算第一欄，左邊是空的就沒有人', '姓名|姓名⏎|陳美玲', '', '1,false,false', { sides: 'first' }],
  ['同一列剛好兩位同名：先問', '姓名|姓名⏎王小明|王小明⏎李小華|陳美玲', '王小明/王小明 李小華/陳美玲', '2,false,true'],
  ['同一列剛好兩位同名，主辦人說要收', '姓名|姓名⏎王小明|王小明⏎李小華|陳美玲', '王小明 李小華 王小明 陳美玲', '2,true,false', { sides: 'all' }],
  ['隊長也寫「編號」，只是上面那列沒貼到：編號沒有接下去，先問', '編號|姓名|編號|姓名⏎1|王小明|1|王大同⏎2|陳怡君|2|李美玉', '王小明/1/1/王大同 陳怡君/2/2/李美玉', '2,false,true'],
  ['姓名、電話、姓名、電話：右邊可能是緊急聯絡人，先問', '姓名|電話|姓名|電話⏎王小明|0912345678|王大同|0922345678⏎陳怡君|0933345678|李美玉|0944345678', '王小明/0912345678/王大同/0922345678 陳怡君/0933345678/李美玉/0944345678', '2,false,true'],
  ['員工編號、主管的員工編號：不是接下去的號碼，先問', '員工編號|姓名|員工編號|姓名⏎101|王小明|201|王大同⏎102|陳怡君|202|李美玉', '王小明/101/201/王大同 陳怡君/102/202/李美玉', '2,false,true'],
  ['上面一列寫報名者、緊急聯絡人：先問', '報名者||緊急聯絡人|⏎編號|姓名|編號|姓名⏎1|王小明|3|王大同⏎2|陳怡君|4|李美玉', null, '2,false,true'],
  ['一列兩個人、號碼橫著走（1、2／3、4）：可能是一人帶一個眷屬，先問', '編號|姓名|編號|姓名⏎1|王小明|2|陳大文⏎3|李小華|4|阿傑', '王小明/1/2/陳大文 李小華/3/4/阿傑', '2,false,true'],
  ['分機剛好連號：先問', '分機|姓名|分機|姓名⏎11|王小明|13|陳大文⏎12|李小華|14|阿傑', '王小明/11/13/陳大文 李小華/12/14/阿傑', '2,false,true'],
  ['有人沒寫號碼：先問', '編號|姓名|編號|姓名⏎1|王小明|3|陳大文⏎2|李小華||阿傑', '王小明/1/3/陳大文 李小華/2/阿傑', '2,false,true'],
  ['選過別欄又選回第一個姓名欄：那不是在說右邊不算，還是要問', '姓名|隊長|姓名⏎王小明||王大同⏎陳怡君||李美玉', '王小明/王大同 陳怡君/李美玉', '2,false,true', { nameCol: 0 }],
  ['已經自己選了抽右邊那欄：不用再問', '姓名|隊長|姓名⏎王小明||王大同⏎陳怡君||李美玉', '王大同/王小明 李美玉/陳怡君', null, { nameCol: 2 }],
  ['英文名冊有編號、姓、名：不收右邊時抽的還是名字，不是編號', 'No.|First Name|Last Name|No.|First Name|Last Name⏎7|Mia|Clark|12|Noah|Reed⏎8|Ava|Stone|15|Liam|Fox', 'Mia Clark/7/12/Noah/Reed Ava Stone/8/15/Liam/Fox', '2,false,true', { joinNames: true }],
  ['一行一個不受影響', '王小明⏎李小華', '王小明 李小華', null],
]
for (let [name, list, who, sides, opts] of CASES) test(`左右兩排：${name}`, () => { 
  // 寫著「收了」的，都是主辦人說要收之後的樣子；還沒說之前只有左邊，而且一定要問
  if (sides?.endsWith('true,false') && !opts?.sides) {
    const before = read(list, opts), left = parse(text(list), { ...opts, sides: 'first' }).people.map((p) => p.name)
    assert.deepEqual([before.sides, parse(text(list), opts).people.map((p) => p.name)], [sides.replace('true,false', 'false,true'), left])
    opts = { ...opts, sides: 'all' }
  }
  const r = read(list, opts)
  assert.deepEqual([who === null ? null : r.who, r.sides], [who, sides])
})

test('左右兩排：說要收之後，以前存的「抽第 4 欄」不會只剩右邊那排；選編號就抽兩排的編號', () => {
  const list = '編號|姓名|編號|姓名⏎1|王小明|3|陳大文⏎2|李小華|4|阿傑'
  assert.equal(read(list, { nameCol: 3, sides: 'all' }).who, '王小明/1 李小華/2 陳大文/3 阿傑/4')
  assert.equal(read(list, { nameCol: 0, sides: 'all' }).who, '1/王小明 2/李小華 3/陳大文 4/阿傑')
  assert.equal(read(list, { sides: 'all' }).columns, '編號,姓名')
  assert.deepEqual([read(list, { nameCol: 3 }).who, read(list, { nameCol: 3 }).sides], ['陳大文/1/王小明/3 阿傑/2/李小華/4', null], '自己選了抽右邊那欄，照他的')
})

test('左右兩排：沒有欄名、右邊有兩欄人名時，第一欄不是編號就不換欄', () => {
  const right = [['陳怡君', '王大同'], ['林志豪', '李美玉'], ['吳雅婷', '周文德']]
  for (const first of [['永順機械', '康泰生技', '祥和印刷'], ['阿凱', '小雨', '米糕'], ['佐藤 美咲', '鈴木 大輔', '田中 健太'], ['巴奈·伊斯坦', '尤幹·瓦旦', '馬耀·拉米'], ['Amy Chen', 'Ben Lin', 'Cindy Wu']]) {
    assert.deepEqual(parse(right.map((r, i) => [first[i], ...r].join('\t')).join('\n')).people.map((p) => p.name), first)
  }
  const no = parse(right.map((r, i) => [i + 1, ...r].join('\t')).join('\n'))
  assert.deepEqual([no.people.map((p) => p.name), no.sides?.ask], [['陳怡君', '林志豪', '吳雅婷'], true])
})

test('左右兩排：上面一列寫 A組、B組，欄名那一列有兩格「姓名」就認得出來，不會抽到日期、桌號', () => {
  for (const [left, no] of [['日期', '12/1'], ['隊伍', 'A1'], ['桌號', '3'], ['Table', 'A1']]) {
    const r = parse(`A組\t\tB組\n${left}\t姓名\t姓名\n${no}\t王小明\t陳大文\n${no}\t李小華\t林志豪`)
    assert.deepEqual([r.header?.join(), r.people.slice(-2).map((p) => p.name).join(), r.sides?.ask], [`${left},姓名,姓名`, '王小明,李小華', true], left)
  }
})

test('左右兩排：編號接得下去，右邊也可能不是同仁：一律先問，列得出右邊是誰', () => {
  const L = ['江承恩', '彭雅琪', '游志偉']
  for (const right of [['周大同', '吳美玉', '蔡春生'], ['阿嬤', '媽媽', '寶寶'], ['晨岳印刷', '禾沐設計', '拓宇物流'], ['Kevin', 'Jason', 'Amy'], ['教務處', '學務處', '資訊組'], ['李美玉(眷)', '吳建宏(眷)', '陳小安(眷)'], ['江小安', '彭小樂', '游小米']]) {
    const r = parse([['編號', '姓名', '編號', '姓名'], ...L.map((l, i) => [i + 1, l, i + 4, right[i]])].map((x) => x.join('\t')).join('\n'))
    assert.deepEqual([r.people.map((p) => p.name), r.sides], [L, { n: 2, on: false, ask: true, who: right, more: 3 }])
  }
})

test('左右兩排：換成另一份、欄名一樣的名單，上一份的回答不沿用；改錯字、補一個人照舊', () => {
  const sheet = (/** @type {string} */ s) => parse(text(s)), one = sheet('姓名|姓名⏎王小明|陳大文⏎李小華|林志豪')
  assert.equal(sameSides(one, sheet('姓名|姓名⏎張美玲|黃雅婷⏎吳承恩|蔡依珊')), false)
  assert.equal(sameSides(one, sheet('姓名|姓名⏎王小明|陳大文⏎李小華|林志毫')), true)
  assert.equal(sameSides(one, sheet('姓名|姓名⏎王小明|陳大文⏎李小華|林志豪⏎吳承恩|蔡依珊')), true)
  assert.equal(sameSides(one, sheet('姓名|姓名⏎王小明|陳大文⏎李小華|林志豪⏎吳承恩|蔡依珊⏎張美玲|黃雅婷')), false, '右邊一半是新的人：重問')
  assert.equal(sameSides(sheet('姓名|姓名⏎王小明|陳大文⏎李小華|'), sheet('姓名|姓名⏎王小明|張小華⏎李小華|')), false, '右邊只有一個人又換掉了：重問')
  assert.equal(sameSides(one, sheet('姓名⏎王小明⏎李小華')), false)
})

test('左右兩排：表頭上面已經有整列的人，下面那兩欄都是人名，還是認得出表頭，也會問', () => {
  const r = parse('1\t王小明\t李小華\n票號\t姓名\t姓名\n2\t林怡君\t陳大文')
  assert.deepEqual([r.people.map((p) => p.name).join(), r.sides?.ask, r.sides?.who.join()], ['王小明,林怡君', true, '李小華,陳大文'])
})

test('左右兩排：問的時候說的人數，跟按下去之後一樣（同名的各算一個、右邊有空格）', () => {
  for (const list of ['姓名|姓名⏎王小明|陳大文⏎李小華|陳大文⏎吳承恩|', '編號|姓名|編號|姓名⏎1|王小明|3|陳大文⏎2|李小華||', '王小明|陳大文⏎李小華|林志豪']) {
    const ask = parse(text(list)), all = parse(text(list), { sides: 'all' })
    assert.deepEqual([ask.sides?.ask, ask.count + (ask.sides?.more ?? 0)], [true, all.count], list)
  }
})

test('左右兩排：備註欄剛好有兩格寫著「姓名」的人，不是欄名', () => {
  assert.equal(parse('王明\t已填\t已填\n李華\t姓名\t姓名\n陳美\t已填\t已填').people.map((p) => p.name).join(), '王明,李華,陳美')
  assert.equal(parse('王小明\t\t已填\n李小華\t姓名\t姓名\n陳小美\t已填\t已填').people.map((p) => p.name).join(), '王小明,李小華,陳小美')
})

test('左右兩排：第二個姓名旁邊寫什麼都不自動收，問的時候列得出右邊是誰', () => {
  // 說法列不完，不靠字詞判斷：隨便一個欄名，旁邊的欄沒有一模一樣就要問
  for (const w of ['隊長', '班導', '桌長', '科長', '代班', '領隊', '隊輔', '房東', '車主', '房務', '組員', 'Team Lead', 'Roommate', 'Dependent', 'Deputy', 'Candidate', 'Class Rep', '甲乙丙']) {
    for (const head of [['編號', '姓名', w, '姓名'], ['編號', '姓名', `${w}編號`, '姓名'], ['姓名', w, '姓名'], ['部門', '姓名', w, '部門', '姓名']]) {
      const at = head.lastIndexOf('姓名'), row = (/** @type {number} */ i) => head.map((h, c) => (h === '姓名' ? (c === at ? ['王大同', '李美玉', '林春生', '黃阿滿'] : ['王小明', '陳怡君', '林志豪', '黃雅婷'])[i] : c === at - 1 && h === w ? '' : String(i + 1 + c * 4)))
      const r = parse([head, ...[0, 1, 2, 3].map(row)].map((x) => x.join('\t')).join('\n'))
      assert.deepEqual([r.people.map((p) => p.name).join(), r.sides?.on, r.sides?.ask, r.sides?.who.join()], ['王小明,陳怡君,林志豪,黃雅婷', false, true, '王大同,李美玉,林春生,黃阿滿'], head.join())
    }
  }
})

test('左右兩排：貼到轉盤，先放左邊，說要加才兩排都放', () => {
  const r = readBulk(text('編號|姓名|編號|姓名⏎1|王小明|3|陳大文⏎2|李小華|4|阿傑'))
  assert.deepEqual([r.rows.map((x) => x.name), r.who, r.all?.map((x) => x.name)], [['王小明', '李小華'], ['陳大文', '阿傑'], ['王小明', '李小華', '陳大文', '阿傑']])
})

test('左右兩排：隨機簽到表，1 到 4 排、人數不整除、有空白列，一個都不能少、不能多，編號和部門跟對人', () => {
  let seed = 20261226
  const rnd = (/** @type {number} */ n) => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return (seed >>> 7) % n }
  const SUR = '陳林黃張李王吳劉蔡楊', GIVEN = '雅婷志豪俊傑淑芬家豪怡君明哲', DEPT = ['業務部', '研發部', '人資部']
  for (let k = 0; k < 3000; k++) {
    const sides = 1 + rnd(4), n = sides + rnd(30), dept = rnd(2), gap = rnd(3) === 0
    const who = Array.from({ length: n }, (_, i) => [String(i + 1), SUR[rnd(10)] + GIVEN[rnd(14)] + GIVEN[rnd(14)], ...(dept ? [DEPT[rnd(3)]] : [])])
    const high = Math.ceil(n / sides), head = ['編號', '姓名', ...(dept ? ['部門'] : [])], blank = head.map(() => '')
    const join = (/** @type {string[][]} */ parts) => parts.flatMap((x, i) => (gap && i ? ['', ...x] : x)).join('\t')
    const rows = [join(Array(sides).fill(head)), ...Array.from({ length: high }, (_, r) => join(Array.from({ length: sides }, (_, c) => who[c * high + r] ?? blank)))]
    if (rnd(3) === 0) rows.splice(1 + rnd(rows.length), 0, '')
    if (rnd(4) === 0) rows.unshift('2026 尾牙簽到表')
    const auto = parse(rows.join('\n'))
    assert.equal(!!auto.sides?.ask, n > high, rows.join('⏎')) // 右邊有人就要問
    const got = (auto.sides?.ask ? parse(rows.join('\n'), { sides: 'all' }) : auto).people.map((p) => [p.extra['編號'], p.name, ...(dept ? [p.extra['部門']] : [])].join('/'))
    assert.deepEqual(got.sort(), who.map((w) => w.join('/')).sort(), rows.join('⏎'))
  }
})
