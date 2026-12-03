// tool-card.json（主站首頁規格 F.2）。這裡只算記憶體裡的卡片，不寫任何真的檔案；最後一個測試讀這個專案提交的檔。
import { test } from 'node:test'
import assert from 'node:assert/strict'
import config from '../../src/tool.config.mjs'
import { CARD_COMMENT, CARD_FILE, CARD_STALE, cardCheckProblems, cardJson, cardPlan, makeReadText, markFileProblems, toolCard } from './card.mjs'
import { buildPlan, makeReadJson } from './plan.mjs'
import { SLUG, TODAY, fixtureConfig, fixtureMessages, liveSite, stampAll } from '../audit/fixture.mjs'
import { MESSAGES_DIR, featureProblems } from './plan.mjs'

const readFrom = (m) => (rel) => m.get(rel) ?? null

test('skeleton：locales 是空的；其他欄位照 tool.config.mjs，順序照 F.2', () => {
  const cfg = fixtureConfig()
  const card = toolCard(cfg, cardPlan(cfg, { readJson: readFrom(fixtureMessages()), today: TODAY }))
  assert.deepEqual(Object.keys(card), ['$comment', 'schema', 'slug', 'stage', 'listed', 'shell', 'rootLocale', 'xDefaultLocale', 'ghost', 'keywords', 'locales'])
  assert.deepEqual(card, {
    $comment: CARD_COMMENT, schema: 1, slug: SLUG, stage: 'skeleton', listed: true, shell: 'shared', rootLocale: 'zh-tw', xDefaultLocale: 'en',
    ghost: 'spot1', keywords: ['測試'], locales: {},
  })
  assert.ok(!cardJson(card).includes('$meta'), 'tools.json 不能出現 $meta（範本 J3）')
  assert.ok(cardJson(card).endsWith('}\n'))
})

test('live：首頁實際發布、也在 locales 的語系，name 與 summary 取 tool 訊息檔；listed 照 card', () => {
  const { cfg, messages, legal } = liveSite()
  const card = toolCard(cfg, cardPlan(cfg, { readJson: readFrom(messages), today: TODAY, legal }))
  assert.equal(card.stage, 'live')
  assert.deepEqual(card.locales, {
    'zh-tw': { url: `https://www.casper.tw/${SLUG}/`, name: '測試工具', summary: '測試用的字數工具' },
    'zh-cn': { url: `https://www.casper.tw/${SLUG}/zh-cn/`, name: '测试工具', summary: '测试用的字数工具' },
  })
  const off = { ...cfg, card: { ...cfg.card, listed: false } }
  assert.equal(toolCard(off, cardPlan(off, { readJson: readFrom(messages), today: TODAY, legal })).listed, false)
})

test('card.mark：卡片寫完整網址、不寫 ghost；檔案要在 public/ 底下，不在就不寫卡片、i18n:check 失敗', () => {
  const base = fixtureConfig()
  const cfg = { ...base, card: { mark: 'brand/card-340.webp', keywords: ['測試'], listed: true } }
  const m = fixtureMessages()
  const card = toolCard(cfg, cardPlan(cfg, { readJson: readFrom(m), today: TODAY }))
  assert.deepEqual(Object.keys(card), ['$comment', 'schema', 'slug', 'stage', 'listed', 'shell', 'rootLocale', 'xDefaultLocale', 'mark', 'keywords', 'locales'])
  assert.equal(card.mark, `https://www.casper.tw/${SLUG}/brand/card-340.webp`)
  assert.deepEqual(markFileProblems(base, () => false), [], '用小幽靈時不檢查檔案')
  assert.deepEqual(markFileProblems(cfg, (rel) => rel === 'public/brand/card-340.webp'), [])
  assert.match(markFileProblems(cfg, () => false).join(), /public\/brand\/card-340\.webp 不存在/)
  const text = new Map([[CARD_FILE, cardJson(card)]])
  assert.match(cardCheckProblems({ config: cfg, readJson: readFrom(m), readText: readFrom(text), today: TODAY }).join(), /不存在/)
  text.set('public/brand/card-340.webp', 'RIFF')
  assert.deepEqual(cardCheckProblems({ config: cfg, readJson: readFrom(m), readText: readFrom(text), today: TODAY }), [])
})

// 介紹區塊（F.2，外語全站首頁的大區塊）：card.images 加 tool 訊息檔的 feature；只有寫了 feature 的語系有 intro、highlights、cta
const FEATURE = {
  'zh-tw': { intro: '貼上文字就算出字數。', highlights: ['不用註冊', '中英文都算'], cta: '開始算字數' },
}
const IMAGES = [{ src: `https://img.casper.tw/${SLUG}/feature-a.webp`, width: 960, height: 600 }]
const withFeature = (codes) => (m, cfg) => {
  const out = new Map(m)
  for (const code of codes) {
    const rel = `${MESSAGES_DIR}/tool/${code}.json`
    out.set(rel, { ...out.get(rel), feature: FEATURE[code] })
  }
  return stampAll(out, cfg, cfg.locales)
}

test('card.images 與 feature：圖在 mark 或 ghost 後面、keywords 前面；寫了 feature 的語系多 intro、highlights、cta，其他語系照舊', () => {
  const { cfg, messages, legal } = liveSite({ cfg: { card: { ghost: 'spot1', images: IMAGES, keywords: ['測試'], listed: true } }, messages: withFeature(['zh-tw']) })
  const card = toolCard(cfg, cardPlan(cfg, { readJson: readFrom(messages), today: TODAY, legal }))
  assert.deepEqual(Object.keys(card), ['$comment', 'schema', 'slug', 'stage', 'listed', 'shell', 'rootLocale', 'xDefaultLocale', 'ghost', 'images', 'keywords', 'locales'])
  assert.deepEqual(card.images, IMAGES)
  assert.deepEqual(card.locales['zh-tw'], { url: `https://www.casper.tw/${SLUG}/`, name: '測試工具', summary: '測試用的字數工具', ...FEATURE['zh-tw'] })
  assert.deepEqual(Object.keys(card.locales['zh-cn']), ['url', 'name', 'summary'], 'zh-cn 沒寫 feature')
})

test('card.images 卻沒有任何語系寫 feature：不寫卡片', () => {
  const { cfg, messages, legal } = liveSite({ cfg: { card: { ghost: 'spot1', images: IMAGES, keywords: ['測試'], listed: true } } })
  assert.throws(() => toolCard(cfg, cardPlan(cfg, { readJson: readFrom(messages), today: TODAY, legal })), /card\.images 只在至少一個發布的語系有 feature/)
})

test('featureProblems：三個一起寫、各有上限；沒有 feature 不檢查', () => {
  assert.deepEqual(featureProblems('en', { name: 'X' }), [])
  assert.deepEqual(featureProblems('en', { feature: FEATURE['zh-tw'] }), [])
  assert.match(featureProblems('en', { feature: { intro: 'a', cta: 'b' } }).join(), /缺 highlights/)
  assert.match(featureProblems('en', { feature: { ...FEATURE['zh-tw'], highlights: ['只有一條'] } }).join(), /2 到 4 條/)
  assert.match(featureProblems('en', { feature: { ...FEATURE['zh-tw'], highlights: ['a', 'a'] } }).join(), /重複/)
  assert.match(featureProblems('en', { feature: { ...FEATURE['zh-tw'], intro: 'x'.repeat(401) } }).join(), /401 字，上限 400 字/)
  assert.match(featureProblems('en', { feature: { ...FEATURE['zh-tw'], cta: '換\n行' } }).join(), /不能換行/)
  assert.match(featureProblems('en', { feature: { ...FEATURE['zh-tw'], more: 1 } }).join(), /不認得的欄位 more/)
})

test('卡片不吃 CS_STAGE：preview 的語系不進卡片；拿 preview 的 plan 來算直接丟錯', () => {
  const cfg = fixtureConfig()
  const m = fixtureMessages()
  const preview = buildPlan(cfg, { env: { CS_STAGE: 'preview' }, readJson: readFrom(m), today: TODAY })
  assert.throws(() => toolCard(cfg, preview), /stage/)
  // cardPlan 給空的 env：就算外面設了 CS_STAGE 也是 skeleton
  assert.equal(cardPlan(cfg, { readJson: readFrom(m), today: TODAY }).stage, 'skeleton')
})

test('plan 有錯就拒絕寫卡片（沒過 live 閘門的語系不能進卡片），並列出錯誤', () => {
  const cfg = fixtureConfig({ stage: 'live' })
  const p = cardPlan(cfg, { readJson: readFrom(fixtureMessages()), today: TODAY })
  assert.ok(p.errors.length)
  assert.throws(() => toolCard(cfg, p), (e) => e.message.includes('不寫 tool-card.json') && e.message.includes(p.errors[0]))
  const problems = cardCheckProblems({ config: cfg, readJson: readFrom(fixtureMessages()), readText: () => null, today: TODAY })
  assert.ok(problems.at(-1).includes('沒辦法重算'))
})

test('cardCheckProblems：缺檔、過期都失敗；跟重算的結果逐字相同才過', () => {
  const cfg = fixtureConfig()
  const m = fixtureMessages()
  const text = cardJson(toolCard(cfg, cardPlan(cfg, { readJson: readFrom(m), today: TODAY })))
  const check = (have) => cardCheckProblems({ config: cfg, readJson: readFrom(m), readText: (rel) => (rel === CARD_FILE ? have : null), today: TODAY })
  assert.deepEqual(check(text), [])
  assert.ok(check(null)[0].includes('缺 tool-card.json'))
  assert.deepEqual(check(text.replace('"spot1"', '"spot2"')), [CARD_STALE])
  assert.deepEqual(check(JSON.stringify(JSON.parse(text))), [CARD_STALE], '格式也要一樣（兩格縮排、結尾換行）')
  assert.match(CARD_STALE, /npm run i18n:card/)
})

test('這個專案提交的 tool-card.json 跟重算的結果相同（i18n:check 也擋；沒有就跳過）', (t) => {
  const have = makeReadText()(CARD_FILE)
  if (have === null) return t.skip(`沒有 ${CARD_FILE}（還沒 init 的範本本身）`)
  assert.deepEqual(cardCheckProblems({ config, readJson: makeReadJson(), readText: makeReadText() }), [])
})
