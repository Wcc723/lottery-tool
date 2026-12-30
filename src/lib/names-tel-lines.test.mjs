// node --test src/lib/names-tel-lines.test.mjs：一行名字、下一行他的電話，電話不另外算一支籤（2026-12-31）。名字和電話一律是假的
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { parse } from './names.mjs'
import { parseRoster } from '../features/teams/state.mjs'
import { readBulk } from '../features/wheel/wheel.mjs'

const T = '0912-000-101', U = '0922000102', V = '(02) 2000-0103'
/** @param {string[]} lines @param {object} [opts] */
const names = (lines, opts) => parse(lines.join('\n'), opts).people.map((p) => p.name)

test('每個人都有電話、有人沒寫、只有一個人寫：都是三個人，一人一支', () => {
  for (const list of [['王小明', T, '林志豪', U, '陳美玲', V], ['王小明', T, '林志豪', '陳美玲', V], ['王小明', '林志豪', T, '陳美玲'], ['王小明', T, '', '林志豪', U, '', '陳美玲', V, '']]) {
    const r = parse(list.join('\n'))
    assert.deepEqual(r.people.map((p) => p.name), ['王小明', '林志豪', '陳美玲'], list.join('／'))
    assert.equal(r.count, 3); assert.equal(r.skippedBlank, list.slice(0, -1).filter((l) => l === '').length, '電話那一行不算空行'); assert.deepEqual(r.duplicates, [])
  }
})

test('同名的兩個人各有電話：還是兩個人，照樣提醒同名；每個人的編號照原本那一行，不會重複', () => {
  const r = parse(['王小明', T, '王小明', U].join('\n'))
  assert.deepEqual(r.people.map((p) => [p.id, p.name]), [['r1', '王小明'], ['r3', '王小明']])
  assert.deepEqual(r.duplicates, [{ name: '王小明', count: 2 }])
})

test('電話的各種寫法：國碼、分機、遮過的、全形、通訊錄複製的、兩支、別國的', () => {
  for (const tel of ['0912000101', '912000101', '+886 912 000 101', '886912000101', '０９１２０００１０１', '\u202d0912 000 101\u202c', '0912***101', '0912-xxx-101', '02-2000-0103 #12', '02-2000-0103 轉分機 12', `${T}/${V}`, `電話：${T}`, `手機 ${T}`, 'Tel: 02-2000-0103', '手機號碼：0912-000-101', '聯絡手機：0912-000-101', '📱 0912-000-101', '0912-×××-101', '02-2000-0103 分機#12', '電話：02-2000-0103 分機：123號', '手機號：0912-000-101', '02-2000-0103x12', '02-2000-0103 x12', '(02) 2000-0103（分機 12）', '0912-34x-xxx', '(415) 555-0134', '+44 20 7946 0958', '090-0000-0101', '13800000101'])
    assert.deepEqual(names(['王小明', tel, '林志豪']), ['王小明', '林志豪'], tel)
})

test('名字的各種寫法：綽號、英文名、日文、隊名、店名', () => {
  for (const name of ['李安', '阿嬤', '張經理', 'Amy', 'Jean-Pierre Dubois', "Sean O'Brien", 'Amanda 林佩珊', '王志明(Kevin)', '田中 太郎', '古拉斯·馬亨', '김민수', '不想上班隊', '日光書店', '高中平', '王小區', '陳會員', '歐陽禮安', '小禮', '阿部', '林○明', '王 小 明', 'Will Chen', '佐々木 健', '長谷川 花子', 'Team Blue', 'Red Team'])
    assert.deepEqual(names([name, T, '林志豪']), [name, '林志豪'], name)
})

test('有一行看不懂、對不上是誰的，整份照舊，一行一支', () => {
  for (const list of [
    [T, '王小明', U, '林志豪'], ['王小明', T, U, '林志豪'], [T, U], ['王小明', '', T, '林志豪'],
    ['王小明 無', T, '林志豪 無'], ['王小明 -', T], ['王小明（素）', T], ['王小明', '同上', '林志豪', T], ['王小明', `媽媽 ${T}`],
    ['一獎', T], ['第一組', T], ['業務部', T], ['客服專線', V], ['1. 王小明', T, '2. 林志豪'], ['王小明', '12345678'], ['王小明', '2000000103'], ['王小明', '02 03 04 05 06'], ['王小明', '\u200b', T],
    ...['請假', '候補', '便當', '電風扇', '一萬元', '行銷部門', '板橋區', '高中', '王小明請假', '小明 請假', '王小明 XL', '林志豪（VIP）', '陳美玲未到', '陳美玲（Waitlist）', 'Sales Team', '小明 陳美玲'].map((w) => ['林志豪', T, w, U]), ['王小明', '02-2026-001'],
  ]) assert.equal(names(list).length, list.filter((l) => l !== '').length, list.join('／'))
  assert.deepEqual(names(['姓名', '王小明', T]), ['王小明', T], '有欄名的照舊')
})

test('分組、座位也是一人一個；轉盤放的是獎項和餐點，照舊', () => {
  const text = ['王小明', T, '林志豪', '陳美玲', V].join('\n')
  assert.deepEqual(parseRoster(text, { defaultLabel: (/** @type {number} */ i) => `第 ${i + 1} 欄` }).people.map((p) => p.name), ['王小明', '林志豪', '陳美玲'])
  assert.deepEqual(readBulk(text).rows.map((x) => x.name), text.split('\n'))
  assert.deepEqual(names(text.split('\n'), { header: false }), ['王小明', '林志豪', '陳美玲'], '取消「第一行是欄名」也一樣')
})

test('五萬個人、很長的一行都不會卡', () => {
  const t0 = performance.now()
  assert.equal(parse(Array.from({ length: 50_000 }, (_, i) => `王小明\n09${10_000_000 + i}`).join('\n')).count, 50_000)
  assert.equal(names(['王小明', `0912${' '.repeat(200_000)}x`, `王${' '.repeat(200_000)}-`]).length, 3)
  assert.ok(performance.now() - t0 < 2000)
})
