// node --test src/features/comments/announce.test.mjs：得獎公告（抽完才有，沒有範例公告），複製的文字不會有被刷掉的名單
import { test } from 'node:test'
import assert from 'node:assert/strict'
import * as draw from '../../lib/draw.mjs'
import { seeded, withSource } from '../../lib/rng.mjs'
import { announcementText, eventAnnouncement, shownNames, stamp } from './announce.mjs'
import { analyze } from './parse.mjs'
import { applyRules, toPeople } from './rules.mjs'

const PASTE = [
  'user_a\n+1 @user_b\n3 天　回覆',
  'user_b\n+1 想要\n3 天　回覆',
  'user_c\n好可愛\n2 天　回覆',
  'user_d\n+1\n2 天　回覆',
  'user_a\n+1 再一次\n1 天　回覆',
  'user_e\n+1 🎄\n1 天　回覆',
].join('\n')
const LINE = /** @param {{ name: string, list: string }} p */ ({ name, list }) => `${name}：${list}`
const PRIZES = [{ id: 'w', name: '得獎者', quota: 3, color: 'green' }, { id: 'b', name: '備取', quota: 2, color: 'cyan' }]

/** @param {boolean} each */
function eventFor(each) {
  const res = applyRules(analyze(PASTE, 'ig').records, { platform: 'ig', keywords: '+1', each })
  return draw.create({ title: '聖誕抽獎', people: toPeople(res, { commentLabel: '留言' }), prizes: PRIZES, mode: 'comments' })
}

test('真的開獎：只列有人得獎的獎項，數字與時間從事件來', () => {
  const ev = eventFor(false)
  assert.equal(eventAnnouncement(ev, { prizeName: (p) => p.name }), null, '還沒有人得獎')
  withSource(seeded(7), () => draw.drawNext(ev, 3))
  const a = eventAnnouncement(ev, { prizeName: (p) => p.name })
  assert.ok(a)
  assert.equal(a.title, '聖誕抽獎')
  assert.deepEqual(a.groups.map((g) => [g.name, g.color, g.names.length]), [['得獎者', 'green', 3]])
  assert.equal(a.won, 3)
  assert.equal(a.quota, 5)
  assert.deepEqual([a.people, a.entries], [4, 4])
  assert.match(String(a.at), /^\d{4}-\d{2}-\d{2}T/)
  for (const n of a.groups[0].names) assert.match(n, /^@user_[abde]$/, '符合資格的才會得獎（user_c 沒有關鍵字）')
})

test('每則各算：符合資格的則數比人數多', () => {
  const ev = eventFor(true)
  withSource(seeded(3), () => draw.drawNext(ev, 1))
  const a = eventAnnouncement(ev, { prizeName: (p) => p.name })
  assert.deepEqual([a?.people, a?.entries], [4, 5])
})

test('沒設獎項：那一項的名稱由呼叫端給；名額不限', () => {
  const res = applyRules(analyze(PASTE, 'ig').records, { platform: 'ig', keywords: '+1' })
  const ev = draw.create({ people: toPeople(res), mode: 'comments' })
  withSource(seeded(1), () => draw.drawNext(ev, 2))
  const a = eventAnnouncement(ev, { prizeName: (p) => (p.implicit ? '得獎者' : p.name) })
  assert.equal(a?.title, '')
  assert.equal(a?.quota, null)
  assert.deepEqual(a?.groups.map((g) => [g.name, g.color, g.names.length]), [['得獎者', 'blue', 2]])
})

test('複製的文字：標題、每個獎一行、最後一行；預設遮帳號，被刷掉的名單永遠不在裡面', () => {
  const ev = eventFor(false)
  withSource(seeded(7), () => draw.drawNext(ev, 3))
  const a = eventAnnouncement(ev, { prizeName: (p) => p.name })
  assert.ok(a)
  const view = { title: '聖誕抽獎 得獎名單', groups: a.groups, foot: '共 4 人符合資格。' }
  const masked = announcementText(view, { masked: true, line: LINE, separator: '、' })
  const lines = masked.split('\n')
  assert.equal(lines[0], '聖誕抽獎 得獎名單')
  assert.match(lines[1], /^得獎者：@us\*\*\*\*[a-e]、@us\*\*\*\*[a-e]、@us\*\*\*\*[a-e]$/)
  assert.equal(lines.at(-1), '共 4 人符合資格。')
  const plain = announcementText(view, { masked: false, line: LINE, separator: '、' })
  assert.doesNotMatch(plain, /user_c/, '沒有關鍵字被刷掉的不會出現')
  assert.match(plain, /@user_[abde]/)
  assert.equal(announcementText({ title: '', groups: [], foot: '' }, { masked: true, line: LINE, separator: '、' }), '')
  assert.deepEqual(shownNames(['@user_a', '用戶 A'], true), ['@us****a', '用**A'])
})

test('抽出時間：本地時間 YYYY/MM/DD HH:MM；不合法的是空字串', () => {
  const d = new Date(2026, 11, 2, 9, 5)
  assert.equal(stamp(d.toISOString()), '2026/12/02 09:05')
  assert.equal(stamp('not a date'), '')
  assert.equal(stamp(null), '')
})
