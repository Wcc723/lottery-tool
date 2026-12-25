// 簽到表左右兩排（編號、姓名、編號、姓名）：以前只收第一個姓名欄，右邊那排的人永遠抽不到（2026-12-25 正式站找到）
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { parse } from './names.mjs'
import { readBulk } from '../features/wheel/wheel.mjs'

const text = (/** @type {string} */ s) => s.replace(/\|/g, '\t').replace(/⏎/g, '\n')
/** 名字(旁邊的欄) @param {string} s @param {any} [o] */
const read = (s, o) => { const r = parse(text(s), o); return { who: r.people.map((p) => [p.name, ...Object.values(p.extra).filter(Boolean)].join('/')).join(' '), sides: r.sides && [r.sides.n, r.sides.on, r.sides.guess].join(), columns: r.columns.join() } }

/** 名稱、貼上的字、應該讀到誰（名字/旁邊的欄）、幾欄,收了沒,是不是猜的 @type {[string, string, string, string | null, any?][]} */
const CASES = [
  ['編號、姓名兩排', '編號|姓名|編號|姓名⏎1|王小明|3|陳大文⏎2|李小華|4|阿傑', '王小明/1 李小華/2 陳大文/3 阿傑/4', '2,true,false'],
  ['只算第一欄', '編號|姓名|編號|姓名⏎1|王小明|3|陳大文⏎2|李小華|4|阿傑', '王小明/1/3/陳大文 李小華/2/4/阿傑', '2,false,false', { sides: 'first' }],
  ['部門跟著右邊的人', '姓名|部門|姓名|部門⏎王小明|業務|陳大文|人資⏎李小華|研發|阿傑|財務', '王小明/業務 李小華/研發 陳大文/人資 阿傑/財務', '2,true,false'],
  ['三排、右邊沒填滿', '編號|姓名|簽名|編號|姓名|簽名|編號|姓名|簽名⏎1|王小明||3|陳大文||5|林美玲|⏎2|李小華||4|阿傑|||', '王小明/1 李小華/2 陳大文/3 阿傑/4 林美玲/5', '3,true,false'],
  ['中間空一欄、空白列、右排比較短', '編號|姓名||編號|姓名⏎1|王小明||4|陳大文⏎||||⏎2|李小華|||⏎3|張美玲||5|', '王小明/1 李小華/2 張美玲/3 陳大文/4', '2,true,false'],
  ['合併儲存格的標題', '2026 尾牙簽到表|||⏎編號|姓名|編號|姓名⏎1|王小明|3|陳大文⏎2|李小華|4|阿傑', '王小明/1 李小華/2 陳大文/3 阿傑/4', '2,true,false'],
  ['下一頁又印一次欄名', '編號|姓名|編號|姓名⏎1|王小明|3|陳大文⏎2|李小華|4|阿傑⏎編號|姓名|編號|姓名⏎5|林美玲|7|黃雅婷⏎6|吳承恩||', '王小明/1 李小華/2 林美玲/5 吳承恩/6 陳大文/3 阿傑/4 黃雅婷/7', '2,true,false'],
  ['桌次兩個人共用', '桌次|姓名|姓名⏎1|王小明|陳大文⏎2|李小華|阿傑', '王小明/1 李小華/2 陳大文/1 阿傑/2', '2,true,false'],
  ['編號只有一欄：不知道右邊的人幾號，留空白', '編號|姓名|姓名⏎1|王小明|陳大文⏎2|李小華|阿傑', '王小明/1 李小華/2 陳大文 阿傑', '2,true,false'],
  ['左右欄位順序不同', '姓名|編號|編號|姓名⏎王小明|1|3|陳大文⏎李小華|2|4|阿傑', '王小明/1 李小華/2 陳大文/3 阿傑/4', '2,true,false'],
  ['CSV', '編號,姓名,編號,姓名⏎1,王小明,3,陳大文⏎2,李小華,4,阿傑', '王小明/1 李小華/2 陳大文/3 阿傑/4', '2,true,false'],
  ['英文', 'No.|Name|No.|Name⏎1|Mia Clark|3|Noah Reed⏎2|Ava Stone|4|Liam Fox', 'Mia Clark/1 Ava Stone/2 Noah Reed/3 Liam Fox/4', '2,true,false'],
  ['英文的 First、Last 各兩排', 'First Name|Last Name|First Name|Last Name⏎Mia|Clark|Noah|Reed⏎Ava|Stone|Liam|Fox', 'Mia Clark Ava Stone Noah Reed Liam Fox', '2,true,false', { joinNames: true }],
  ['同名但是編號不同：兩個人', '編號|姓名|編號|姓名⏎1|王小明|2|王小明', '王小明/1 王小明/2', '2,true,false'],
  ['推薦人姓名不收、不提醒', '姓名|推薦人姓名⏎王小明|陳大文⏎李小華|林美玲', '王小明/陳大文 李小華/林美玲', null],
  ['姓名（中文）、姓名（英文）是同一個人', '姓名（中文）|姓名（英文）⏎王小明|Ming⏎李小華|Hua', '王小明/Ming 李小華/Hua', null],
  ['右邊把同一個人再寫一次', '編號|姓名|部門|姓名⏎1|王小明|業務|王小明⏎2|李小華|研發|李小華', '王小明/1/業務/王小明 李小華/2/研發/李小華', null],
  ['右邊那欄整欄空白', '編號|姓名|編號|姓名⏎1|王小明|3|⏎2|李小華|4|', '王小明/1/3 李小華/2/4', null],
  ['沒有欄名：不自動收', '王小明|陳大文⏎李小華|林志豪⏎張美玲|黃雅婷', '王小明/陳大文 李小華/林志豪 張美玲/黃雅婷', '2,false,true'],
  ['沒有欄名，按了加進來', '王小明|陳大文⏎李小華|林志豪⏎張美玲|黃雅婷', '王小明 李小華 張美玲 陳大文 林志豪 黃雅婷', '2,true,true', { sides: 'all' }],
  ['沒有欄名、有編號，按了加進來', '1|王小明|3|陳大文⏎2|李小華|4|林志豪', '王小明/1 李小華/2 陳大文/3 林志豪/4', '2,true,true', { sides: 'all' }],
  ['沒有欄名的姓名、部門：不提醒', '王小明|業務部⏎李小華|研發部⏎張美玲|業務部', '王小明/業務部 李小華/研發部 張美玲/業務部', null],
  ['沒有欄名、第一欄是編號：先抽左邊的名字，不抽編號', '1|王小明|3|陳美玲⏎2|林志豪|4|張雅婷', '王小明/1/3/陳美玲 林志豪/2/4/張雅婷', '2,false,true'],
  ['沒有欄名、右排只填一位', '1|林怡君|3|陳志明⏎2|王大偉||', '林怡君/1/3/陳志明 王大偉/2', '2,false,true'],
  ['同一列同名又同號，是同一個人又寫一次', '編號|姓名|編號|姓名⏎1|林怡君|1|林怡君⏎2|王大偉|2|王大偉', '林怡君/1/1/林怡君 王大偉/2/2/王大偉', null],
  ['第二個姓名是主管：只提醒', '員工編號|姓名|主管編號|姓名⏎1|王小明|91|王主管⏎2|李小華|91|王主管', '王小明/1/91/王主管 李小華/2/91/王主管', '2,false,true'],
  ['第二個姓名是主管，自己按了加進來', '員工編號|姓名|主管編號|姓名⏎1|王小明|91|王主管⏎2|李小華|92|李主管', '王小明/1/91 李小華/2/92 王主管 李主管', '2,true,true', { sides: 'all' }],
  ['第二個姓名是眷屬：只提醒', '姓名|部門|眷屬|姓名⏎王小明|業務部|配偶|陳美玲⏎李小華|研發部|子女|李大寶', '王小明/業務部/配偶/陳美玲 李小華/研發部/子女/李大寶', '2,false,true'],
  ['眷屬那排也有電話：還是只提醒', '姓名|電話|眷屬|姓名|電話⏎王小明|0912345678|妻|陳美玲|0922345678', '王小明/0912345678/妻/陳美玲/0922345678', '2,false,true'],
  ['右排少了部門，編號有重複：是兩排', '編號|姓名|部門|編號|姓名⏎1|王小明|業務部|3|陳大文⏎2|李小華|研發部|4|林志豪', '王小明/1/業務部 李小華/2/研發部 陳大文/3 林志豪/4', '2,true,false'],
  ['旁邊的欄名看不懂：只提醒', '直屬編號|姓名|姓名⏎1|王小明|陳大文⏎2|李小華|林志豪', '王小明/1/陳大文 李小華/2/林志豪', '2,false,true'],
  ['英文的「姓, 名」不是兩排', 'Smith Jr, John Paul⏎Jones Jr, Mary Ann', 'John Paul Smith Jr Mary Ann Jones Jr', null, { joinNames: true, sides: 'all' }],
  ['下一頁的標題不會中獎', '姓名|姓名⏎王小明|陳美玲⏎尾牙簽到表|⏎姓名|姓名⏎林志豪|張雅婷', '王小明 林志豪 陳美玲 張雅婷', '2,true,false'],
  ['中間空一欄，只有右排有編號', '姓名||編號|姓名⏎王小明||8|陳美玲⏎李小華||9|林志豪', '王小明 李小華 陳美玲/8 林志豪/9', '2,true,false'],
  ['只算第一欄，左邊是空的就沒有人', '姓名|姓名⏎|陳美玲', '', '1,false,false', { sides: 'first' }],
  ['同一列剛好兩位同名', '姓名|姓名⏎王小明|王小明⏎李小華|陳美玲', '王小明 李小華 王小明 陳美玲', '2,true,false'],
  ['一行一個不受影響', '王小明⏎李小華', '王小明 李小華', null],
]
for (const [name, list, who, sides, opts] of CASES) test(`左右兩排：${name}`, () => { const r = read(list, opts); assert.deepEqual([r.who, r.sides], [who, sides]) })

test('左右兩排：以前存的「抽第 4 欄」不會只剩右邊那排；選編號就抽兩排的編號', () => {
  const list = '編號|姓名|編號|姓名⏎1|王小明|3|陳大文⏎2|李小華|4|阿傑'
  assert.equal(read(list, { nameCol: 3 }).who, '王小明/1 李小華/2 陳大文/3 阿傑/4')
  assert.equal(read(list, { nameCol: 0 }).who, '1/王小明 2/李小華 3/陳大文 4/阿傑')
  assert.equal(read(list).columns, '編號,姓名')
})

test('左右兩排：貼到轉盤，兩排的人都在轉盤上', () => {
  assert.deepEqual(readBulk(text('編號|姓名|編號|姓名⏎1|王小明|3|陳大文⏎2|李小華|4|阿傑')).rows.map((x) => x.name), ['王小明', '李小華', '陳大文', '阿傑'])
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
    const got = parse(rows.join('\n')).people.map((p) => [p.extra['編號'], p.name, ...(dept ? [p.extra['部門']] : [])].join('/'))
    assert.deepEqual(got.sort(), who.map((w) => w.join('/')).sort(), rows.join('⏎'))
  }
})
