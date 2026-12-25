// 分組頁的狀態（原型 views/teams.js 的 defaultState、loadSample、runSplit、makeResult、serialize、restore）。純函式，state.test.mjs。
//
// 範例（站長 2026-12-02「看起更假一點」）：名字是 tool 的 sample.student（用戶 A、Student A），多一欄中性的分類
// （zh 班級：甲班、乙班；en Homeroom：Room A、Room B），新增「依欄位平均分」時有欄可選。條件預設是空的，不放範例條件
// （站長 2026-12-03「不要有範例，預設是空的」）。範例的分組結果用固定種子算，SSR 與 hydration 一定一樣。
//
// 存的形狀（toSaved、fromSaved）：自動保存（key cs-lottery-tool-teams，use-persist.ts）與「儲存」的各份（use-saves.ts）共用。
// 名單文字、分法、條件（用名字記人）、最後一次的結果。
// 讀回來的東西可能被改過，fromSaved 每個欄位各自驗；不合的用預設值。另一個語系的範例原封不動時，不帶過來（換成這個語系的範例）。
import { parse } from '../../lib/names.mjs'
import { seeded, withSource } from '../../lib/rng.mjs'
import { sampleNames } from '../../lib/sample.mjs'
import { check, labelsFor, redraw, resolveRules, split } from './groups.mjs'

/** @typedef {import('../../lib/names.mjs').Person} Person */
/** @typedef {import('../../lib/names.mjs').ParseResult} ParseResult */
/** @typedef {import('./groups.mjs').Problem} Problem */
/** @typedef {import('./groups.mjs').Rule} Rule */
/** @typedef {import('./groups.mjs').DupLabel} DupLabel */
/** @typedef {import('./groups.mjs').NameRef} NameRef */
/** @typedef {'apart' | 'together' | 'balance'} RuleKind */

/**
 * @typedef {{ id: string, kind: 'apart' | 'together', names: NameRef[] } | { id: string, kind: 'balance', column: string, col: number | null }} TeamsRule
 * 畫面上的一條條件。id 只在這次打開頁面時有意義（不存）；col 是沒有表頭時那一欄的位置（第 2 欄這類預設欄名才記）
 */
/** @typedef {{ kind: 'apart' | 'together', names: NameRef[] } | { kind: 'balance', column: string, col: number | null }} TeamsRuleBody 一條條件除了 id 的部分 */
/** @typedef {{ kind: 'apart' | 'together', ids: string[] } | { kind: 'balance', column: string }} AppliedRule 結果當時套用的條件（用 id 記人） */

/**
 * @typedef {object} TeamsResult 一次分組的結果（存起來的形狀，只有 JSON）
 * @property {Person[]} people 分進組的人（id、name、extra）
 * @property {string[][]} groups 每組的人的 id
 * @property {AppliedRule[]} applied 這次套用的條件
 * @property {RuleKind[]} off 這次沒套用的條件種類
 * @property {string[]} columns 名字以外的欄（CSV 用）
 * @property {string} nameLabel 名字那一欄的表頭；沒有表頭是 ''
 * @property {boolean} sample 範例名單分的（標「範例」）
 */

/**
 * @typedef {object} TeamsState
 * @property {string} listText
 * @property {'auto' | 'all' | 'first'} [sides] 左右兩排的名冊收不收右邊那排（lib/names.mjs）
 * @property {'count' | 'size'} split
 * @property {number} count 分幾組
 * @property {number} size 每組幾人
 * @property {TeamsRule[]} rules
 * @property {number} seq 下一條條件的編號
 * @property {string | null} sample 名單是哪個語系的範例、還沒改過；改過就是 null
 * @property {TeamsResult | null} result
 * @property {Problem | null} error 上次按「開始分組」時整體做不到的原因
 * @property {boolean} stale 結果之後名單或設定改過了
 */

/** @typedef {{ person: string, nameHeader: string, column: string, values: [string, string] }} SampleText 範例的字（訊息檔） */
/** @typedef {{ defaultLabel: (i: number) => string, joinNames?: boolean, nameLabel?: string, sides?: 'auto' | 'all' | 'first' }} ParseText 解析名單用的字 */

export const TEAMS_VERSION = 1
export const DEFAULT_COUNT = 6
export const DEFAULT_SIZE = 4
export const MAX_STEP = 100000
/** 存檔讀回來的上限（壞掉或被改過的資料不讓頁面卡住） */
export const LIMITS = { listText: 500000, rules: 50, names: 1000, people: 5000 }
/** 範例的分組用固定種子：SSR 與瀏覽器算出一樣的結果 */
export const SAMPLE_SEED = 20261202

/**
 * 範例名單的人數與組數（照設計稿 TeamsZh、TeamsEn）。en 照設計稿多一人（25 人分 6 組，示範人數不整除的說明）
 * @type {Record<string, { count: number, groups: number }>}
 */
export const SAMPLE_PLANS = {
  'zh-tw': { count: 24, groups: 6 },
  en: { count: 25, groups: 6 },
}
/** @param {string} locale */
export const samplePlan = (locale) => SAMPLE_PLANS[locale] ?? SAMPLE_PLANS['zh-tw']

/** 範例名單的文字：表頭一列，之後「用戶 A,甲班」，兩個值輪流 @param {SampleText} text @param {number} count */
export function sampleList(text, count) {
  const names = sampleNames(count, text.person, { repeat: [] })
  return [`${text.nameHeader},${text.column}`, ...names.map((n, i) => `${n},${text.values[i % 2]}`)].join('\n')
}

/** 輸入框的提示字：三個範例名字一行一個 @param {SampleText} text */
export const placeholderText = (text) => sampleNames(3, text.person, { repeat: [] }).join('\n')

/** 解析名單（en 的美式名冊「Last, First」合成一個名字，由呼叫端開 joinNames） @param {string} listText @param {ParseText} opts @returns {ParseResult} */
export const parseRoster = (listText, opts) => parse(listText || '', { defaultLabel: opts.defaultLabel, joinNames: !!opts.joinNames, nameLabel: opts.nameLabel, sides: opts.sides })

/** 名單除了名字以外的欄 @param {ParseResult} parsed */
export const otherColumns = (parsed) => parsed.columns.filter((_, i) => i !== parsed.nameCol)

/** 新條件的 id @param {TeamsState} state */
export function nextRuleId(state) {
  state.seq += 1
  return `r${state.seq}`
}

/**
 * 結果的形狀（存得起來）
 * @param {ParseResult} parsed @param {readonly (readonly Person[])[]} groups @param {readonly Rule[]} applied @param {readonly RuleKind[]} off @param {boolean} sample
 * @returns {TeamsResult}
 */
export function makeResult(parsed, groups, applied, off, sample) {
  const ids = new Set(groups.flat().map((p) => p.id))
  return {
    people: parsed.people.filter((p) => ids.has(p.id)).map((p) => ({ id: p.id, name: p.name, extra: { ...p.extra } })),
    groups: groups.map((gr) => gr.map((p) => p.id)),
    applied: applied.map((r) => (r.kind === 'balance' ? { kind: 'balance', column: r.column } : { kind: r.kind, ids: [...r.ids] })),
    off: [...off],
    columns: otherColumns(parsed),
    nameLabel: parsed.header ? parsed.columns[parsed.nameCol] : '',
    sample: !!sample,
  }
}

/**
 * 按「開始分組」：做不到的條件先拿掉（check 找得到的），分的時候才發現排不出來的條件也一條一條拿掉並記下原因（dynamic）
 * @param {{ parsed: ParseResult, rules: readonly TeamsRule[], split: 'count' | 'size', count: number, size: number, sample: boolean, dupLabel?: DupLabel }} input
 * @returns {{ result: TeamsResult | null, error: Problem | null, dynamic: Record<string, Problem> }}
 */
export function runSplit(input) {
  const { parsed, rules } = input
  const people = parsed.people
  const resolved = resolveRules(rules, people, { dupLabel: input.dupLabel, columns: parsed.columns, hasHeader: !!parsed.header })
  const labels = labelsFor(people, input.dupLabel)
  const options = { mode: input.split, count: input.count, size: input.size, labels }
  const chk = check(people, options, resolved)
  if (chk.error) return { result: null, error: chk.error, dynamic: {} }
  const bad = new Set(chk.problems.map((p) => p.rule))
  const active = resolved.map((_, i) => i).filter((i) => !bad.has(i))
  /** @type {Record<string, Problem>} */
  const dynamic = {}
  /** @type {ReturnType<typeof split> | null} */
  let res = null
  for (let guard = 0; guard <= rules.length; guard++) {
    res = split(people, options, active.map((i) => resolved[i]))
    if (!('error' in res)) break
    if (res.error.rule < 0 || res.error.rule >= active.length) break
    const ri = active[res.error.rule]
    dynamic[rules[ri].id] = { ...res.error, rule: ri }
    active.splice(res.error.rule, 1)
  }
  if (!res || 'error' in res) return { result: null, error: res && 'error' in res ? res.error : null, dynamic }
  const applied = active.map((i) => resolved[i])
  const off = resolved.filter((_, i) => !active.includes(i)).map((r) => r.kind)
  return { result: makeResult(parsed, res.groups, applied, off, input.sample), error: null, dynamic }
}

/** 結果的人照組排好 @param {TeamsResult} r @returns {Person[][]} */
export function resultGroups(r) {
  const byId = new Map(r.people.map((p) => [p.id, p]))
  return r.groups.map((ids) => ids.map((id) => byId.get(id) ?? { id, name: String(id), extra: {} }))
}

/** 結果當時平均分的那一欄 @param {TeamsResult} r */
export const resultBalanceColumn = (r) => {
  const b = r.applied.find((a) => a.kind === 'balance')
  return b && b.kind === 'balance' ? b.column : null
}

/**
 * 只重分一組：回新的結果（不動原本的）與換了幾個人
 * @param {TeamsResult} r @param {number} gi
 */
export function redrawResult(r, gi) {
  const out = redraw(resultGroups(r), gi, r.applied)
  return { result: { ...r, groups: out.groups.map((gr) => gr.map((p) => p.id)) }, moved: out.moved, total: out.total, members: out.groups[gi] ?? [] }
}

/**
 * 一開始的狀態（「清除進度」也回到這裡）：這個語系的範例名單與分好的範例結果（固定種子），沒有條件
 * @param {string} locale @param {SampleText} text @param {ParseText} parseText @param {DupLabel} [dupLabel]
 * @returns {TeamsState}
 */
export function sampleState(locale, text, parseText, dupLabel) {
  const plan = samplePlan(locale)
  const listText = sampleList(text, plan.count)
  const parsed = parseRoster(listText, parseText)
  /** @type {TeamsState} */
  const state = {
    listText, sides: 'auto', split: 'count', count: plan.groups, size: DEFAULT_SIZE, rules: [], seq: 0,
    sample: locale, result: null, error: null, stale: false,
  }
  const run = withSource(seeded(SAMPLE_SEED), () => runSplit({ parsed, rules: [], split: 'count', count: plan.groups, size: DEFAULT_SIZE, sample: true, dupLabel }))
  state.result = run.result
  return state
}

// ── 保存與讀回 ─────────────────────────────────────────────────────────────

/** 存起來的形狀 @param {TeamsState} state */
export function toSaved(state) {
  return {
    listText: state.listText,
    sides: state.sides ?? 'auto',
    split: state.split,
    count: state.count,
    size: state.size,
    rules: state.rules.map((r) => (r.kind === 'balance' ? { kind: 'balance', column: r.column, col: r.col } : { kind: r.kind, names: r.names.map((x) => ({ name: x.name, nth: x.nth })) })),
    sample: state.sample,
    result: state.result,
    stale: state.stale,
  }
}

const isObj = (/** @type {unknown} */ x) => !!x && typeof x === 'object' && !Array.isArray(x)
const isStr = (/** @type {unknown} */ x) => typeof x === 'string'
/** @param {unknown} v @param {number} fallback */
const stepValue = (v, fallback) => (Number.isInteger(v) && /** @type {number} */ (v) >= 2 && /** @type {number} */ (v) <= MAX_STEP ? /** @type {number} */ (v) : fallback)

/** @param {unknown} x @returns {NameRef | null} */
function nameRef(x) {
  if (!isObj(x)) return null
  const o = /** @type {Record<string, unknown>} */ (x)
  if (!isStr(o.name) || !o.name) return null
  const nth = Number.isInteger(o.nth) && /** @type {number} */ (o.nth) >= 0 ? /** @type {number} */ (o.nth) : 0
  return { name: /** @type {string} */ (o.name), nth }
}

/** @param {unknown} x @returns {TeamsRuleBody | null} */
function savedRule(x) {
  if (!isObj(x)) return null
  const o = /** @type {Record<string, unknown>} */ (x)
  if (o.kind === 'balance') {
    const col = Number.isInteger(o.col) && /** @type {number} */ (o.col) >= 0 ? /** @type {number} */ (o.col) : null
    return { kind: 'balance', column: isStr(o.column) ? /** @type {string} */ (o.column) : '', col }
  }
  if (o.kind !== 'apart' && o.kind !== 'together') return null
  const names = (Array.isArray(o.names) ? o.names : []).slice(0, LIMITS.names).map(nameRef).filter((r) => !!r)
  return { kind: o.kind, names: /** @type {NameRef[]} */ (names) }
}

/** @param {unknown} x @returns {Person | null} */
function savedPerson(x) {
  if (!isObj(x)) return null
  const o = /** @type {Record<string, unknown>} */ (x)
  if (!isStr(o.id) || !o.id || !isStr(o.name)) return null
  /** @type {Record<string, string>} */
  const extra = {}
  if (isObj(o.extra)) for (const [k, v] of Object.entries(/** @type {object} */ (o.extra))) if (isStr(v)) extra[k] = v
  return { id: /** @type {string} */ (o.id), name: /** @type {string} */ (o.name), extra }
}

/** 讀回來的結果：每組的 id 都要對得到人，每個人只出現一次；不合就當沒有結果 @param {unknown} x @returns {TeamsResult | null} */
export function savedResult(x) {
  if (!isObj(x)) return null
  const o = /** @type {Record<string, unknown>} */ (x)
  if (!Array.isArray(o.people) || !Array.isArray(o.groups) || o.people.length > LIMITS.people) return null
  const people = o.people.map(savedPerson)
  if (people.some((p) => !p)) return null
  const ids = new Set(people.map((p) => /** @type {Person} */ (p).id))
  if (ids.size !== people.length) return null
  const seen = new Set()
  /** @type {string[][]} */
  const groups = []
  for (const g of o.groups) {
    if (!Array.isArray(g)) return null
    for (const id of g) { if (!isStr(id) || !ids.has(id) || seen.has(id)) return null; seen.add(id) }
    groups.push(/** @type {string[]} */ ([...g]))
  }
  if (groups.length < 1 || seen.size !== ids.size) return null
  /** @type {AppliedRule[]} */
  const applied = []
  for (const a of Array.isArray(o.applied) ? o.applied : []) {
    if (!isObj(a)) continue
    const r = /** @type {Record<string, unknown>} */ (a)
    if (r.kind === 'balance' && isStr(r.column)) applied.push({ kind: 'balance', column: /** @type {string} */ (r.column) })
    else if ((r.kind === 'apart' || r.kind === 'together') && Array.isArray(r.ids)) applied.push({ kind: r.kind, ids: r.ids.filter((id) => isStr(id) && ids.has(id)) })
  }
  const off = (Array.isArray(o.off) ? o.off : []).filter((k) => k === 'apart' || k === 'together' || k === 'balance')
  const columns = (Array.isArray(o.columns) ? o.columns : []).filter(isStr)
  return {
    people: /** @type {Person[]} */ (people), groups, applied, off, columns,
    nameLabel: isStr(o.nameLabel) ? /** @type {string} */ (o.nameLabel) : '', sample: o.sample === true,
  }
}

/**
 * 讀回來的資料 → 這頁的狀態。不能用回 null（那個 key 會被刪掉）；
 * 另一個語系的範例原封不動時回 'sample'：保存照樣算數，畫面留在這個語系的範例
 * @param {unknown} data @param {string} locale
 * @returns {TeamsState | 'sample' | null}
 */
export function fromSaved(data, locale) {
  if (!isObj(data)) return null
  const o = /** @type {Record<string, unknown>} */ (data)
  if (!isStr(o.listText) || /** @type {string} */ (o.listText).length > LIMITS.listText) return null
  const sample = isStr(o.sample) && o.sample ? /** @type {string} */ (o.sample) : null
  if (sample && sample !== locale) return 'sample'
  /** @type {TeamsState} */
  const state = {
    listText: /** @type {string} */ (o.listText),
    sides: o.sides === 'all' || o.sides === 'first' ? o.sides : 'auto',
    split: o.split === 'size' ? 'size' : 'count',
    count: stepValue(o.count, DEFAULT_COUNT),
    size: stepValue(o.size, DEFAULT_SIZE),
    rules: [], seq: 0, sample,
    result: savedResult(o.result), error: null, stale: false,
  }
  // 名單改過、還沒重分：重新整理後提醒要還在
  state.stale = o.stale === true && state.result !== null
  for (const r of (Array.isArray(o.rules) ? o.rules : []).slice(0, LIMITS.rules)) {
    const ok = savedRule(r)
    if (ok) state.rules.push(/** @type {TeamsRule} */ ({ id: nextRuleId(state), ...ok }))
  }
  return state
}
