/**
 * 分組頁的狀態與動作（原型 views/teams.js 第 924 到 1767 行的非 DOM 部分）。TeamsTool.vue 的 setup 呼叫一次。
 *
 *   - 一開始是這個語系的範例名單（state.mjs 的 sampleState，固定種子，沒有條件）：SSR 與 hydration 一樣，掛載後才讀保存的資料
 *   - 自動保存：usePersist('teams')，key cs-lottery-tool-teams，掛載後一律存（站長 2026-12-03）；「清除進度」刪掉並回到範例。
 *     「儲存」：useSaves('teams')，使用者命名、可以存多份（components/SaveBar.vue）。兩邊用同一組 toSaved、fromSaved：
 *     名單文字、分法、條件（用名字記人）、最後一次的結果。另一個語系原封不動的範例不帶過來（fromSaved 回 'sample'）
 *   - 每個看得到的字都從訊息檔來（t），句子怎麼組在 text.mjs；給螢幕閱讀器的播報用 composables/use-announce.ts
 *   - 名單、條件、結果都不放進網址或 GA 事件
 */
import { computed, onMounted, reactive, ref, watch } from 'vue'
import { useI18n } from '../../i18n'
import { usePersist } from '../../composables/use-persist'
import { useSaves } from '../../composables/use-saves'
import { announce } from '../../composables/use-announce'
import { csvFilename, csvStringify } from '../../lib/csv.mjs'
import { downloadCsv } from '../../core/download'
import { newList, sameSides, toInt } from '../../lib/names.mjs'
import type { ToneKey } from '../../lib/palette.mjs'
import { balanceStats, check, duplicateNames, groupSizes, labelsFor, refFor, resolveRules } from './groups.mjs'
import type { Fix, Problem } from './groups.mjs'
import {
  MAX_STEP, TEAMS_VERSION, fromSaved, nextRuleId, otherColumns, parseRoster, placeholderText, redrawResult, resultBalanceColumn,
  resultGroups, runSplit, sampleState, toSaved,
} from './state.mjs'
import type { ParseText, SampleText, TeamsRule, TeamsRuleBody, TeamsState } from './state.mjs'
import {
  appliedLine, balanceDesc, fixDone, footText, groupName, joinList, joinPlain, kindLabel, metaText, offLine, peopleCount, problemText,
  summaryText, toCsvRows, toText,
} from './text.mjs'
import type { AppliedLabelled, RuleKind, T } from './text.mjs'

/** 組卡的顏色：照設計稿（靛、紫、粉、紅、橘、黃），之後是 v4 色票其他的 */
export const GROUP_TONES: ToneKey[] = ['indigo', 'purple', 'pink', 'red', 'orange', 'yellow', 'green', 'teal', 'cyan']

export type ProblemView = ReturnType<typeof problemText>

/** 條件一列要畫的東西 */
export interface RuleRow {
  id: string
  kind: RuleKind
  kindLabel: string
  /** 名單裡找得到的人（畫面上的名字） */
  chips: string[]
  /** 名單裡找不到的人 */
  missing: string[]
  editLabel: string
  deleteLabel: string
  /** 沒有問題、但有人找不到時的提醒 */
  missingNote: string
  /** 平均分：目前的欄（名單沒有這欄時是 ''） */
  column: string
  /** 平均分：值的說明（每組甲班、乙班人數接近） */
  desc: string
  problem: ProblemView | null
  fix: Fix | null
}

/** 一張組卡 */
export interface GroupCard {
  name: string
  members: { id: string; label: string }[]
  foot: string
  redoLabel: string
  tone: ToneKey
}

/** 新增或編輯條件的對話框送回來的東西（人用 id） */
export type RulePayload = { kind: 'apart' | 'together'; ids: string[] } | { kind: 'balance'; column: string }

export function useTeams() {
  const i18n = useI18n()
  const locale = i18n.locale
  const t: T = (key, params) => i18n.t(key, params)

  const sampleText: SampleText = {
    person: t('tool.sample.student'), nameHeader: t('roster.nameHeader'), column: t('sample.column'), values: [t('sample.valueA'), t('sample.valueB')],
  }
  // en 的美式名冊（Last Name、First Name 兩欄，或每行「Smith, John」）合成一個名字（原型 #en-teams 的做法）
  const parseText: ParseText = { defaultLabel: (i) => t('roster.column', { n: i + 1 }), joinNames: locale === 'en', nameLabel: t('roster.nameHeader') }
  const dupLabel = (name: string, n: number) => t('roster.dupLabel', { name, n })

  const state = reactive<TeamsState>(sampleState(locale, sampleText, parseText, dupLabel))
  /** 按「開始分組」時才發現排不出來的條件（rule id → 問題）；名單或設定一改就清掉 */
  const dynamic = ref<Record<string, Problem>>({})
  /** 每次重新分組加一：組卡整組重畫並播進場動畫 */
  const resultSeq = ref(0)
  /** 結果下面的一句提醒（只重分一組卻換不了人時） */
  const notice = ref('')

  const parsed = computed(() => parseRoster(state.listText, { ...parseText, sides: state.sides }))
  const people = computed(() => parsed.value.people)
  const columns = computed(() => otherColumns(parsed.value))
  const labels = computed(() => labelsFor(people.value, dupLabel))
  const resolved = computed(() => resolveRules(state.rules, people.value, { dupLabel, columns: parsed.value.columns, hasHeader: !!parsed.value.header }))
  const splitOptions = computed(() => ({ mode: state.split, count: state.count, size: state.size }))
  const checked = computed(() => check(people.value, { ...splitOptions.value, labels: labels.value }, resolved.value))

  const placeholder = placeholderText(sampleText)
  const countText = computed(() => peopleCount(t, people.value.length))
  const columnsText = computed(() => (parsed.value.columns.length >= 2 ? t('roster.columns', { n: parsed.value.columns.length, list: joinPlain(t, parsed.value.columns) }) : ''))
  const dupesText = computed(() => {
    const d = duplicateNames(people.value)
    return d.length ? t('roster.dupes', { list: joinPlain(t, d) }) : ''
  })
  const summary = computed(() => summaryText(t, people.value.length, splitOptions.value))
  const summaryBad = computed(() => people.value.length >= 2 && 'error' in groupSizes(people.value.length, splitOptions.value))
  const stepValue = computed(() => (state.split === 'count' ? state.count : state.size))
  const stepMax = computed(() => (people.value.length >= 2 ? people.value.length : 100))

  const ruleRows = computed<RuleRow[]>(() => {
    const byRule = new Map<number, Problem>()
    for (const p of checked.value.problems) byRule.set(p.rule, p)
    return state.rules.map((rule, i) => {
      const res = resolved.value[i]
      const p = byRule.get(i) ?? dynamic.value[rule.id] ?? null
      const problem = p ? problemText(t, p) : null
      const kl = kindLabel(t, rule.kind)
      const base = { id: rule.id, kind: rule.kind, kindLabel: kl, chips: [] as string[], missing: [] as string[], editLabel: '', missingNote: '', column: '', desc: '', problem, fix: p?.fix ?? null }
      if (res.kind === 'balance') {
        const ok = columns.value.includes(res.column)
        const stats = ok ? balanceStats([people.value], res.column, people.value) : null
        return {
          ...base, column: ok ? res.column : '', desc: stats ? balanceDesc(t, res.column, stats.values) : '',
          deleteLabel: ok ? t('rules.deleteBalance', { column: res.column }) : t('rules.deleteLabel', { kind: kl }),
        }
      }
      const chips = res.ids.map((id) => labels.value[id] ?? id)
      return {
        ...base, chips, missing: res.missing,
        editLabel: t('rules.editLabel', { kind: kl, list: joinPlain(t, [...chips, ...res.missing]) }),
        deleteLabel: t('rules.deleteLabel', { kind: kl }),
        missingNote: !problem && res.missing.length ? t('rules.missing', { list: joinList(t, res.missing) }) : '',
      }
    })
  })
  const hasBalance = computed(() => state.rules.some((r) => r.kind === 'balance'))

  const view = computed(() => {
    const r = state.result
    if (!r) return null
    const groups = resultGroups(r)
    const col = resultBalanceColumn(r)
    const stats = col ? balanceStats(groups, col, r.people) : null
    const lbl = labelsFor(r.people, dupLabel)
    const applied: AppliedLabelled[] = r.applied.map((a) => (a.kind === 'balance' ? a : { kind: a.kind, labels: a.ids.map((id) => lbl[id] ?? id) }))
    const cards: GroupCard[] = groups.map((members, i) => ({
      name: groupName(t, i),
      members: members.map((p) => ({ id: p.id, label: lbl[p.id] ?? p.name })),
      foot: footText(t, members, i, stats),
      redoLabel: t('groups.redoLabel', { n: i + 1 }),
      tone: GROUP_TONES[i % GROUP_TONES.length],
    }))
    return {
      groups, labels: lbl, cards, sample: r.sample,
      meta: metaText(t, groups.length, r.people.length),
      applied: appliedLine(t, applied, stats),
      off: offLine(t, r.off),
    }
  })
  const errorText = computed(() => (state.error ? problemText(t, state.error).message : ''))

  // ── 保存 ────────────────────────────────────────────────────────────────
  /** 回到一開始的範例（「清除進度」之後） */
  function reset() {
    Object.assign(state, sampleState(locale, sampleText, parseText, dupLabel))
    dynamic.value = {}
    notice.value = ''
  }
  /** 讀回的資料套上畫面（自動保存與「儲存」共用）；另一個語系原封不動的範例換成這個語系的範例 */
  function load(data: unknown): boolean {
    const back = fromSaved(data, locale)
    if (!back) return false
    if (back === 'sample') reset()
    else {
      Object.assign(state, back)
      dynamic.value = {}
      notice.value = ''
    }
    return true
  }
  const save = () => toSaved(state)
  const persist = usePersist('teams', {
    locale,
    version: TEAMS_VERSION,
    save,
    load,
    watch: () => [state.listText, state.sides, state.split, state.count, state.size, state.rules, state.result, state.sample],
    onClear: reset,
  })
  const saves = useSaves('teams', { locale, version: TEAMS_VERSION, save, load })
  /** 畫面上有使用者自己的東西：載入另一份之前要先問（只有範例時不問） */
  const hasData = computed(() => (!state.sample && people.value.length > 0) || state.rules.length > 0)

  // ── 名單與設定 ──────────────────────────────────────────────────────────
  function changed() {
    if (state.result) state.stale = true
    dynamic.value = {}
    notice.value = ''
  }
  /** 左右兩排的名冊：右邊那排算不算 */
  function setSides(sides: 'all' | 'first') {
    state.sides = sides
    changed()
    announce(t('tool.sides.live', { n: parsed.value.count }))
  }
  function setList(text: string) {
    const was = parsed.value, other = newList(state.listText, text)
    state.listText = text
    if (other || (was.sides && !sameSides(was, parsed.value))) state.sides = 'auto'
    state.sample = null
    changed()
  }
  function importText(text: string, name: string) {
    setList(String(text).replace(/^﻿/, ''))
    announce(t('roster.live.imported', { name }))
  }
  function clearList() {
    state.listText = ''
    state.sides = 'auto'
    state.sample = null
    state.result = null
    state.error = null
    state.stale = false
    dynamic.value = {}
    notice.value = ''
    announce(t('roster.live.cleared'))
  }
  function setSplit(mode: 'count' | 'size') {
    if (state.split === mode) return
    state.split = mode
    changed()
  }
  /** 步進器的 − ＋ */
  function stepBy(d: number) {
    const key = state.split === 'count' ? 'count' : 'size'
    const v = Math.min(stepMax.value, Math.max(2, (state[key] || 2) + d))
    if (v === state[key]) return
    state[key] = v
    changed()
  }
  /** 輸入框打的數字；不合法回 false（畫面標 aria-invalid，失焦時換回目前的值） */
  function setStep(raw: unknown): boolean {
    const v = toInt(raw)
    if (!(v >= 2 && v <= MAX_STEP)) return false
    const key = state.split === 'count' ? 'count' : 'size'
    if (state[key] !== v) { state[key] = v; changed() }
    return true
  }
  function applyFix(fix: Fix) {
    if (fix.mode === 'size') { state.split = 'size'; state.size = fix.size }
    else { state.split = 'count'; state.count = fix.count }
    changed()
    announce(fixDone(t, fix))
  }

  // ── 條件 ────────────────────────────────────────────────────────────────
  function ruleFrom(payload: RulePayload): TeamsRuleBody {
    if (payload.kind === 'balance') {
      const i = parsed.value.columns.indexOf(payload.column)
      return { kind: 'balance', column: payload.column, col: !parsed.value.header && i >= 0 ? i : null }
    }
    const list = people.value
    const names = payload.ids.map((id) => list.find((p) => p.id === id)).filter((p) => !!p).map((p) => refFor(p!, list))
    return { kind: payload.kind, names }
  }
  function addRule(payload: RulePayload) {
    state.rules.push({ id: nextRuleId(state), ...ruleFrom(payload) } as TeamsRule)
    changed()
    announce(t('rules.live.added'))
  }
  function updateRule(id: string, payload: RulePayload) {
    const i = state.rules.findIndex((r) => r.id === id)
    if (i < 0) return
    state.rules[i] = { id, ...ruleFrom(payload) } as TeamsRule
    changed()
    announce(t('rules.live.saved'))
  }
  function deleteRule(id: string) {
    state.rules = state.rules.filter((r) => r.id !== id)
    changed()
    announce(t('rules.live.deleted'))
  }
  /** 平均分那一列直接換欄 */
  function setBalanceColumn(id: string, column: string) {
    const i = state.rules.findIndex((r) => r.id === id)
    if (i < 0 || state.rules[i].kind !== 'balance') return
    state.rules[i] = { id, ...ruleFrom({ kind: 'balance', column }) } as TeamsRule
    changed()
  }
  /** 對話框要的：這條的人（id）或欄 */
  function ruleSelection(id: string | null): { kind: RuleKind; ids: string[]; column: string } {
    const i = id ? state.rules.findIndex((r) => r.id === id) : -1
    if (i < 0) return { kind: 'apart', ids: [], column: columns.value[0] ?? '' }
    const res = resolved.value[i]
    if (res.kind === 'balance') return { kind: 'balance', ids: [], column: columns.value.includes(res.column) ? res.column : (columns.value[0] ?? '') }
    return { kind: res.kind, ids: [...res.ids], column: '' }
  }

  // ── 分組與結果 ──────────────────────────────────────────────────────────
  /** 開始分組（全部重分也是它）。分好回 true */
  function run(): boolean {
    const out = runSplit({ parsed: parsed.value, rules: state.rules, split: state.split, count: state.count, size: state.size, sample: !!state.sample, dupLabel })
    dynamic.value = out.dynamic
    notice.value = ''
    state.stale = false
    if (!out.result) {
      state.result = null
      // 錯誤那一塊是 role="alert"，出現時報讀器自己會念
      state.error = out.error
      return false
    }
    state.result = out.result
    state.error = null
    resultSeq.value += 1
    announce(t('groups.live.done', { meta: metaText(t, out.result.groups.length, out.result.people.length) }))
    return true
  }
  /** 只重分第 gi 組 */
  function redrawGroup(gi: number) {
    const r = state.result
    if (!r) return
    const out = redrawResult(r, gi)
    state.result = out.result
    const lbl = labelsFor(out.result.people, dupLabel)
    const msg = out.moved === 0 ? t('groups.live.none', { group: gi + 1 })
      : out.moved < out.total ? t('groups.live.partial', { group: gi + 1, n: out.moved })
        : t('groups.live.redone', { group: gi + 1, list: joinPlain(t, out.members.map((p) => lbl[p.id] ?? p.name)) })
    notice.value = out.moved < out.total ? msg : ''
    announce(msg)
  }
  const copyText = () => (view.value ? toText(t, view.value.groups, view.value.labels) : '')
  function exportCsv() {
    const r = state.result
    if (!r || !view.value) return
    downloadCsv(csvStringify(toCsvRows(t, view.value.groups, r.columns, r.nameLabel)), csvFilename('teams'))
  }

  // 新冒出來的問題念給螢幕閱讀器（掛載前與第一次不念）
  let announced: Set<string> | null = null
  onMounted(() => {
    announced = new Set(ruleRows.value.filter((r) => r.problem).map((r) => `${r.id}:${r.problem!.title}`))
  })
  watch(ruleRows, (rows) => {
    if (!announced) return
    const now = new Set<string>()
    for (const r of rows) {
      if (!r.problem) continue
      const k = `${r.id}:${r.problem.title}`
      now.add(k)
      if (!announced.has(k)) announce(r.problem.title)
    }
    announced = now
  })

  return {
    t, locale, state, persist, saves, hasData, placeholder, notice, resultSeq,
    parsed, people, columns, labels, countText, columnsText, dupesText, summary, summaryBad, stepValue, stepMax,
    ruleRows, hasBalance, view, errorText,
    setList, setSides, importText, clearList, setSplit, stepBy, setStep, applyFix,
    addRule, updateRule, deleteRule, setBalanceColumn, ruleSelection, run, redrawGroup, copyText, exportCsv,
  }
}
