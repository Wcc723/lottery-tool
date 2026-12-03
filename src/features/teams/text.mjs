// 分組的句子（原型 views/teams.js 的 message()、summaryText、balanceDesc、appliedLine、offLine、footText、toText、toCsvRows）。
// 原型的 STR.zh、STR.en 字典搬進 messages/teams/<code>.json，這裡只決定「哪種情況用哪個 key、帶哪些數字」，字一律從 t 來：
//   元件傳 useI18n() 的 t；測試傳讀 JSON 的 t（text.test.mjs），所以兩個語系的訊息檔都在單元測試裡實際組過一次。
// 純函式，沒有 DOM。key 的說明寫在 messages/teams/zh-tw.json 的結構裡；改 key 要兩個語系一起改（i18n:check 會擋）。
//
// 用法：
//   summaryText(t, 24, { mode: 'count', count: 6 })    →「24 人分成 6 組，每組剛好 4 人。」
//   problemText(t, problem)                            → { title, text, fixLabel }
//   appliedLine(t, [{ kind: 'apart', labels }], stats)  →「已套用：…。」
import { groupSizes, valueOf } from './groups.mjs'

/** @typedef {(key: string, params?: Record<string, string | number>) => string} T 讀這頁訊息檔的 t（$plural 用 params.n 選形式） */
/** @typedef {import('./groups.mjs').Problem} Problem */
/** @typedef {import('./groups.mjs').Fix} Fix */
/** @typedef {import('./groups.mjs').BalanceStats} BalanceStats */
/** @typedef {import('../../lib/names.mjs').Person} Person */
/** @typedef {'apart' | 'together' | 'balance'} RuleKind */
/** @typedef {{ kind: 'apart' | 'together', labels: string[] } | { kind: 'balance', column: string }} AppliedLabelled 結果套用的條件，人換成畫面上的名字 */

/**
 * 照訊息檔的三個樣式接起來（像 Intl.ListFormat 的 pair、middle、end）
 * @param {readonly string[]} items
 * @param {(a: string, b: string) => string} pair
 * @param {(a: string, b: string) => string} middle
 * @param {(a: string, b: string) => string} end
 */
function fold(items, pair, middle, end) {
  if (!items.length) return ''
  if (items.length === 1) return items[0]
  if (items.length === 2) return pair(items[0], items[1])
  let out = middle(items[0], items[1])
  for (let i = 2; i < items.length - 1; i++) out = middle(out, items[i])
  return end(out, items[items.length - 1])
}

/** 名字清單：「用戶 A、用戶 B、用戶 C」「Student A, Student B, and Student C」 @param {T} t @param {readonly string[]} items */
export const joinList = (t, items) => fold(items,
  (a, b) => t('list.pair', { a, b }), (a, b) => t('list.middle', { a, b }), (a, b) => t('list.end', { a, b }))

/** 不加「和」的清單（欄名、組裡的人、頁尾的數字）：一律用 middle @param {T} t @param {readonly string[]} items */
export const joinPlain = (t, items) => fold(items,
  (a, b) => t('list.middle', { a, b }), (a, b) => t('list.middle', { a, b }), (a, b) => t('list.middle', { a, b }))

/** 「已套用」那一句的分句之間 @param {T} t @param {readonly string[]} items */
const joinApplied = (t, items) => fold(items,
  (a, b) => t('groups.applied.join.pair', { a, b }), (a, b) => t('groups.applied.join.middle', { a, b }), (a, b) => t('groups.applied.join.end', { a, b }))

/** 兩句接成一段（en 中間有空白，zh 沒有） @param {T} t @param {string} first @param {string} second */
const then = (t, first, second) => (!first ? second : !second ? first : t('problems.then', { first, second }))

/** @param {T} t @param {number} n */
export const peopleCount = (t, n) => t('roster.count', { n })
/** @param {T} t @param {number} i 0 起算 */
export const groupName = (t, i) => t('groups.name', { n: i + 1 })
/** @param {T} t @param {number} groupCount @param {number} n */
export const metaText = (t, groupCount, n) => t('groups.meta', { g: groupCount, people: peopleCount(t, n) })
/** 條件種類的名字（不同組、同一組、依欄位平均分） @param {T} t @param {RuleKind} kind */
export const kindLabel = (t, kind) => t(`rules.kinds.${kind}`)
/** 欄位的值；空白的格子顯示「空白」 @param {T} t @param {string} v */
export const valueLabel = (t, v) => (v === '' ? t('groups.blank') : v)

/** 一鍵改好的按鈕字 @param {T} t @param {Fix | null | undefined} fix */
export const fixLabel = (t, fix) => (!fix ? null : fix.mode === 'size' ? t('fix.size', { n: fix.size }) : t('fix.count', { n: fix.count }))
/** 句子裡的改法（en 小寫開頭） @param {T} t @param {Fix} fix */
const fixInline = (t, fix) => (fix.mode === 'size' ? t('fix.sizeInline', { n: fix.size }) : t('fix.countInline', { n: fix.count }))
/** 按了改好之後播報的字 @param {T} t @param {Fix} fix */
export const fixDone = (t, fix) => (fix.mode === 'size' ? t('fix.sizeDone', { n: fix.size }) : t('fix.countDone', { n: fix.count }))

/**
 * 問題的句子：title 是粗體的一句，text 是說明與改法（可以是空字串），fixLabel 是一鍵改好的按鈕字
 * @param {T} t
 * @param {Pick<Problem, 'code' | 'data'> & { fix?: Fix | null }} p
 * @returns {{ title: string, text: string, fixLabel: string | null, message: string }}
 */
export function problemText(t, p) {
  const d = p.data ?? {}
  const fix = p.fix ?? null
  const off = t('problems.offUntil')
  /** @type {{ title: string, text: string }} */
  let m
  switch (p.code) {
    case 'empty': m = { title: t('problems.empty'), text: '' }; break
    case 'too-few-people': m = { title: t('problems.tooFewPeople'), text: '' }; break
    case 'bad-count': m = { title: t('problems.badCount'), text: '' }; break
    case 'bad-size': m = { title: t('problems.badSize'), text: '' }; break
    case 'too-many-groups': m = { title: t('problems.tooManyGroups', { n: d.n, g: d.g }), text: '' }; break
    case 'size-too-big': m = { title: t('problems.sizeTooBig', { n: d.n, size: d.s }), text: '' }; break
    case 'one-group': m = { title: t('problems.oneGroup', { size: d.s }), text: '' }; break
    case 'together-too-big': {
      const which = `${d.mode === 'size' ? 'size' : 'count'}${d.even ? 'Even' : 'Uneven'}`
      const has = t(`problems.togetherTooBig.${which}`, { g: d.g, size: d.s, max: d.max })
      const remove = t('problems.remove', { n: Math.max(1, d.k - d.max) })
      const how = fix ? t('problems.togetherTooBig.fixOr', { fix: fixInline(t, fix), remove }) : t('problems.togetherTooBig.removeOnly', { remove })
      m = { title: t('problems.togetherTooBig.title', { k: d.k }), text: then(t, then(t, has, how), off) }
      break
    }
    case 'together-pack':
      m = { title: t('problems.togetherPack.title', { g: d.g }), text: then(t, t('problems.togetherPack.text'), off) }
      break
    case 'apart-too-many': {
      const remove = t('problems.remove', { n: Math.max(1, d.m - d.g) })
      const how = fix ? t('problems.apartTooMany.fixOr', { fix: fixInline(t, fix), remove }) : t('problems.apartTooMany.removeOnly', { remove })
      m = { title: t('problems.apartTooMany.title', { m: d.m, g: d.g }), text: then(t, how, off) }
      break
    }
    case 'conflict':
      m = { title: t('problems.conflict.title', { a: d.a, b: d.b }), text: then(t, t('problems.conflict.text'), off) }
      break
    case 'too-few-names': {
      const missing = Array.isArray(d.missing) ? d.missing : []
      m = { title: t('problems.tooFewNames.title'), text: missing.length ? then(t, t('problems.tooFewNames.missing', { list: joinList(t, missing) }), off) : off }
      break
    }
    case 'balance-column':
      if (!d.hasColumns) m = { title: t('problems.balanceNoColumns.title'), text: then(t, t('problems.balanceNoColumns.text'), off) }
      else m = { title: d.column ? t('problems.balanceMissing', { column: d.column }) : t('problems.balancePick.title'), text: then(t, t('problems.balancePick.text'), off) }
      break
    case 'balance-duplicate': m = { title: t('problems.balanceDuplicate.title'), text: t('problems.balanceDuplicate.text') }; break
    case 'unsatisfiable': m = { title: t('problems.unsatisfiable.title'), text: then(t, t('problems.unsatisfiable.text'), off) }; break
    default: m = { title: t('problems.unknown.title'), text: t('problems.unknown.text') }
  }
  return { ...m, fixLabel: fixLabel(t, fix), message: then(t, m.title, m.text) }
}

/**
 * 步進器下面那一句：怎麼分、每組幾人；設定不合時是錯誤的那一句
 * @param {T} t
 * @param {number} n
 * @param {import('./groups.mjs').SplitOptions} options
 */
export function summaryText(t, n, options) {
  if (!n) return t('split.summary.empty')
  if (n < 2) return problemText(t, { code: 'too-few-people', data: {} }).title
  const gs = groupSizes(n, options)
  if ('error' in gs) return problemText(t, { code: gs.error.code, data: gs.error.data }).title
  const { count: g, extra: r, base: b } = gs
  const part = (/** @type {number} */ k, /** @type {number} */ size) => t('split.summary.part', { n: k, size })
  if (gs.mode === 'count') {
    if (!r) return t('split.summary.countExact', { n, g, size: b })
    return t('split.summary.countUneven', { n, g, big: part(r, b + 1), small: part(g - r, b) })
  }
  const size = gs.size ?? b
  if (gs.kind === 'exact') return t('split.summary.sizeExact', { size, n, g })
  if (gs.kind === 'join') return r === 1 ? t('split.summary.sizeJoinOne', { size, n, g }) : t('split.summary.sizeJoin', { size, n, g, r })
  return t('split.summary.sizeExtra', { size, n, g, r })
}

/**
 * 「依欄位平均分」那一列的說明：值不多就列出來（每組甲班、乙班人數接近），多就只寫欄名
 * @param {T} t @param {string} column @param {readonly string[]} values
 */
export function balanceDesc(t, column, values) {
  const vals = (values ?? []).filter((v) => v !== '')
  if (vals.length && vals.length <= 4) return t('rules.desc.short', { values: joinList(t, vals) })
  return t('rules.desc.column', { column })
}

/**
 * 結果上面那一句「已套用：…」
 * @param {T} t
 * @param {readonly AppliedLabelled[]} applied
 * @param {BalanceStats | null} stats
 */
export function appliedLine(t, applied, stats) {
  /** @type {string[]} */
  const parts = []
  for (const r of applied ?? []) {
    if (r.kind === 'apart') parts.push(t('groups.applied.apart', { list: joinList(t, r.labels) }))
    else if (r.kind === 'together') parts.push(t('groups.applied.together', { list: joinList(t, r.labels) }))
    else if (r.kind === 'balance' && stats) {
      const vals = stats.values.map((v) => valueLabel(t, v))
      if (stats.uniform && stats.per.length) {
        parts.push(t('groups.applied.balanceUniform', { values: joinList(t, vals), n: stats.per[0][stats.values[0]] }))
      } else if (stats.exact && stats.per.length) {
        const counts = stats.values.map((v) => t('groups.foot.part', { value: valueLabel(t, v), n: stats.per[0][v] }))
        parts.push(t('groups.applied.balanceExact', { counts: joinPlain(t, counts) }))
      } else if (stats.maxSpread <= 1 || !stats.worst) {
        parts.push(t('groups.applied.balanceEven', { column: stats.column }))
      } else {
        parts.push(t('groups.applied.balanceRough', { column: stats.column, value: valueLabel(t, stats.worst.value), min: stats.worst.min, max: stats.worst.max }))
      }
    }
  }
  if (!parts.length) return t('groups.applied.none')
  return t('groups.applied.line', { list: joinApplied(t, parts) })
}

/** 分組當時沒套用的條件 @param {T} t @param {readonly RuleKind[]} offKinds */
export function offLine(t, offKinds) {
  const k = (offKinds ?? []).length
  if (!k) return ''
  if (k === 1) return t('groups.off.one', { kind: kindLabel(t, offKinds[0]) })
  return t('groups.off.many', { n: k })
}

/**
 * 卡片最下面一行：平均分那一欄在這組的人數（甲班 2、乙班 2），數字欄列出這組的值，沒有就是人數
 * @param {T} t @param {readonly Person[]} members @param {number} gi @param {BalanceStats | null} stats
 */
export function footText(t, members, gi, stats) {
  if (!stats) return peopleCount(t, members.length)
  if (stats.numeric) {
    const vals = members.map((p) => valueOf(p, stats.column)).sort((a, b) => Number(a) - Number(b))
    return t('groups.foot.numbers', { column: stats.column, values: joinPlain(t, vals.map((v) => valueLabel(t, v))) })
  }
  const c = stats.per[gi] ?? {}
  return joinPlain(t, stats.values.map((v) => t('groups.foot.part', { value: valueLabel(t, v), n: c[v] || 0 })))
}

/**
 * 複製的文字：第一行是標題，之後一組一行
 * @param {T} t @param {readonly (readonly Person[])[]} groups @param {Record<string, string>} labels
 */
export function toText(t, groups, labels) {
  const n = groups.reduce((s, g) => s + g.length, 0)
  const lines = [t('groups.text.title', { meta: metaText(t, groups.length, n) })]
  groups.forEach((gr, i) => {
    lines.push(t('groups.text.line', { group: groupName(t, i), list: joinPlain(t, gr.map((p) => labels[p.id] || p.name)) }))
  })
  return lines.join('\n')
}

/**
 * CSV 的列：組別、順序、名字、其他欄（名字那一欄照名單的表頭，沒有表頭用訊息檔的字）
 * @param {T} t @param {readonly (readonly Person[])[]} groups @param {readonly string[]} columns @param {string} [nameLabel]
 * @returns {(string | number)[][]}
 */
export function toCsvRows(t, groups, columns, nameLabel) {
  const cols = columns ?? []
  /** @type {(string | number)[][]} */
  const rows = [[t('groups.csv.group'), t('groups.csv.order'), nameLabel || t('groups.csv.name'), ...cols]]
  groups.forEach((gr, i) => {
    gr.forEach((p, j) => { rows.push([groupName(t, i), j + 1, p.name, ...cols.map((c) => valueOf(p, c))]) })
  })
  return rows
}
