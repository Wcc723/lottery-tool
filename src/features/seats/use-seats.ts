/**
 * 換座位的狀態與動作（SeatsTool.vue 用，一頁一份，放在元件裡，不放模組層級）。
 *
 *   - 座位表是 seats.mjs 的 SeatState，每次改動都換成新的物件（shallowRef），畫面跟著重畫
 *   - SSR 與 hydration 一律是範例班級（messages/tool 的 sample.student：用戶 A、Student A…），掛載後才讀 localStorage
 *   - 自動保存：usePersist('seats')，key cs-lottery-tool-seats，掛載後一律存（站長 2026-12-03）；「清除進度」刪掉並回到範例班級。
 *     「儲存」：useSaves('seats')，使用者命名、可以存多份（components/SaveBar.vue）；兩邊用同一組 toSaved、fromSaved
 *   - 每個動作都用 announce() 念給螢幕報讀器，字在 messages/seats 的 live.*；兩句接在一起用 live.both
 *   - 焦點要移到哪裡由 SeatsTool 決定（focus 參數），這裡只說「移到第 i 個座位」「移到加入名單」
 *   - 日期（列印與複製的標題）只在瀏覽器、操作之後算：SSR 與瀏覽器的時區可能不同
 */
import { computed, onMounted, ref, shallowRef, watch } from 'vue'
import { useI18n } from '../../i18n'
import { usePersist } from '../../composables/use-persist'
import { useSaves } from '../../composables/use-saves'
import { announce } from '../../composables/use-announce'
import { prefersReducedMotion } from '../../composables/use-reduced-motion'
import { csvFilename, csvStringify } from '../../lib/csv.mjs'
import { formatDate } from '../../lib/format.mjs'
import { downloadCsv } from '../../core/download'
import {
  SAVE_VERSION, applyRoster, clearRoster, counts as countsOf, displayOrder, fromSaved, nameMap, parseRoster, pinnedList,
  place, resize, sampleNames, sampleState, setFront, setPin, shuffle, swap, toSaved,
  type Front, type SeatState,
} from './seats.mjs'
import { conventions, csvRows, joinList, linePos, toText } from './text.mjs'

export type Selection = { kind: 'seat'; index: number } | { kind: 'student'; id: string }
export type DragSource = { kind: 'seat'; index: number } | { kind: 'student'; id: string }
/** 左右兩排的名冊收不收右邊那排（lib/names.mjs） */
export type Sides = 'auto' | 'all' | 'first'
export type FocusTarget = { seat: number } | { unpin: number } | 'add' | 'edit' | 'pinned'

/** 換座位的動畫多久（毫秒）；減少動態效果時不播 */
const SHUFFLE_MS = 900
/** 工具列下面的提醒顯示多久 */
const FLASH_MS = 5000

export function useSeats(focus: (target: FocusTarget) => void) {
  const i18n = useI18n()
  const { t } = i18n
  const conv = conventions(i18n.locale)
  const pattern = t('tool.sample.student')

  const state = shallowRef<SeatState>(sampleState(pattern))
  const example = ref(true)
  const rosterText = ref(sampleNames(pattern).join('\n'))
  const nameCol = ref<number | null>(null)
  const sides = ref<Sides>('auto')
  const className = ref('')
  const sel = ref<Selection | null>(null)
  const drag = ref<DragSource | null>(null)
  const focusIdx = ref(displayOrder(state.value.rows, state.value.cols, state.value.front)[0])
  const shuffling = ref(false)
  const flash = ref('')
  const today = ref('')
  let shuffleTimer: ReturnType<typeof setTimeout> | undefined
  let flashTimer: ReturnType<typeof setTimeout> | undefined

  const names = computed(() => nameMap(state.value.students, (name, n) => t('seat.dup', { name, n })))
  const counts = computed(() => countsOf(state.value))
  const order = computed(() => displayOrder(state.value.rows, state.value.cols, state.value.front))
  const pins = computed(() => pinnedList(state.value))
  const pinnedSet = computed(() => new Set(state.value.pinned))

  /** 第 i 個座位在哪：標籤開頭用 where（Row 1, seat 2），句子裡用 at（row 1, seat 2） */
  const where = (i: number) => t('seat.where', linePos(i, state.value.cols, conv.axis))
  const at = (i: number) => t('seat.at', linePos(i, state.value.cols, conv.axis))
  const nameOf = (id: string | null | undefined) => (id ? names.value[id] ?? '' : '')
  function seatLabel(i: number) {
    const id = state.value.seats[i]
    if (!id) return t('seat.empty', { where: where(i) })
    return t(pinnedSet.value.has(id) ? 'seat.pinned' : 'seat.taken', { where: where(i), name: nameOf(id) })
  }
  const both = (a: string, b: string) => (a && b ? t('live.both', { a, b }) : a || b)
  const list = (items: string[]) => joinList(items, { sep: t('text.sep'), last: t('text.and') })
  const say = (text: string) => announce(text)

  function showFlash(text: string) {
    flash.value = text
    clearTimeout(flashTimer)
    flashTimer = setTimeout(() => { flash.value = '' }, FLASH_MS)
  }

  const title = computed(() => {
    const c = className.value.trim()
    return c ? t('print.titleNamed', { name: c }) : t('print.title')
  })
  const refreshDate = () => { today.value = formatDate(new Date(), i18n.locale) }

  // ── 保存 ────────────────────────────────────────────────────────────────
  const save = () => toSaved(state.value, { text: rosterText.value, nameCol: nameCol.value, sides: sides.value, className: className.value, example: example.value })
  /** 讀回的資料套上畫面（自動保存與「儲存」共用） */
  function load(data: unknown): boolean {
    const saved = fromSaved(data)
    if (!saved) return false
    state.value = saved.state
    rosterText.value = saved.text
    nameCol.value = saved.nameCol
    sides.value = saved.sides
    className.value = saved.className
    example.value = saved.example
    sel.value = null
    drag.value = null
    focusIdx.value = displayOrder(saved.state.rows, saved.state.cols, saved.state.front)[0]
    return true
  }
  /** 回到一開始的範例班級（「清除進度」之後） */
  function reset() {
    state.value = sampleState(pattern)
    example.value = true
    rosterText.value = sampleNames(pattern).join('\n')
    nameCol.value = null
    sides.value = 'auto'
    className.value = ''
    sel.value = null
    drag.value = null
    flash.value = ''
    focusIdx.value = displayOrder(state.value.rows, state.value.cols, state.value.front)[0]
  }
  const persist = usePersist('seats', {
    locale: i18n.locale,
    version: SAVE_VERSION,
    save,
    load,
    watch: () => [state.value, rosterText.value, nameCol.value, sides.value, className.value, example.value],
    busy: () => drag.value != null,
    onClear: reset,
  })
  const saves = useSaves('seats', { locale: i18n.locale, version: SAVE_VERSION, save, load })
  /** 畫面上有使用者自己的東西：載入另一份之前要先問（只有範例班級時不問） */
  const hasData = computed(() => !example.value && (counts.value.students > 0 || !!className.value.trim()))

  // ── 改動 ────────────────────────────────────────────────────────────────
  function commit(next: SeatState) {
    state.value = next
    if (focusIdx.value >= next.seats.length) focusIdx.value = displayOrder(next.rows, next.cols, next.front)[0]
  }

  function activateSeat(i: number) {
    const s = state.value
    const cur = sel.value
    focusIdx.value = i
    if (!cur) {
      sel.value = { kind: 'seat', index: i }
      const id = s.seats[i]
      say(id ? t('live.picked', { name: nameOf(id) }) : t('live.pickedEmpty'))
      return
    }
    if (cur.kind === 'seat') {
      if (cur.index === i) {
        sel.value = null
        say(t('live.cancelled'))
        return
      }
      const a = s.seats[cur.index]
      const b = s.seats[i]
      if (!a && !b) {
        sel.value = { kind: 'seat', index: i }
        say(t('live.pickedEmpty'))
        return
      }
      const from = cur.index
      sel.value = null
      commit(swap(s, from, i))
      say(a && b ? t('live.swapped', { a: nameOf(a), b: nameOf(b) }) : t('live.moved', { name: nameOf(a || b), where: at(a ? i : from) }))
      return
    }
    const res = place(s, cur.id, i, { pin: false })
    sel.value = null
    commit(res.state)
    say(both(t('live.placed', { name: nameOf(cur.id), where: at(i) }), res.displaced ? t('live.displacedOut', { name: nameOf(res.displaced) }) : ''))
  }

  function pickStudent(id: string) {
    if (sel.value?.kind === 'student' && sel.value.id === id) {
      sel.value = null
      say(t('live.cancelled'))
      return
    }
    sel.value = { kind: 'student', id }
    say(t('live.pickedStudent', { name: nameOf(id) }))
  }

  function cancelSelection() {
    const back = sel.value
    if (!back) return
    sel.value = null
    say(t('live.cancelled'))
    if (back.kind === 'seat') focus({ seat: back.index })
  }

  function doShuffle() {
    const s = state.value
    if (!s.students.length) {
      showFlash(t('errors.noStudents'))
      say(t('errors.noStudents'))
      focus('add')
      return
    }
    const pinnedNow = pins.value
    if (pinnedNow.length === s.students.length) {
      showFlash(t('errors.allPinned'))
      say(t('errors.allPinned'))
      return
    }
    sel.value = null
    flash.value = ''
    commit(shuffle(s))
    clearTimeout(shuffleTimer)
    shuffling.value = false
    if (!prefersReducedMotion()) {
      // 先拿掉再加回去，連按兩次也會重播
      requestAnimationFrame(() => {
        shuffling.value = true
        shuffleTimer = setTimeout(() => { shuffling.value = false }, SHUFFLE_MS)
      })
    }
    const pinnedNames = pinnedNow.map((p) => nameOf(p.id))
    let msg = t('live.shuffled')
    if (pinnedNames.length === 1) msg = both(msg, t('live.stayedOne', { name: pinnedNames[0] }))
    else if (pinnedNames.length > 1 && pinnedNames.length <= 3) msg = both(msg, t('live.stayedFew', { names: list(pinnedNames) }))
    else if (pinnedNames.length > 3) msg = both(msg, t('live.stayedMany', { n: pinnedNames.length }))
    if (state.value.unseated.length) msg = both(msg, t('live.stillNeedSeat', { n: state.value.unseated.length }))
    say(msg)
  }

  function setDims(rows: number, cols: number) {
    const s = state.value
    if (rows === s.rows && cols === s.cols) return
    const before = s.unseated.length
    const res = resize(s, rows, cols)
    sel.value = null
    commit(res.state)
    let msg = t('live.seats', { n: res.state.rows * res.state.cols })
    if (res.unpinned.length) msg = both(msg, t('live.unpinnedGone', { names: list(res.unpinned.map(nameOf)) }))
    const after = res.state.unseated.length
    if (after && after !== before) msg = both(msg, t('live.needSeat', { n: after }))
    say(msg)
  }

  function changeFront(front: Front) {
    if (front === state.value.front) return
    commit(setFront(state.value, front))
    say(t(front === 'bottom' ? 'live.frontBottom' : 'live.frontTop'))
  }

  function togglePinAt(i: number) {
    const id = state.value.seats[i]
    if (!id) return
    const on = !pinnedSet.value.has(id)
    sel.value = null
    commit(setPin(state.value, id, on))
    say(on ? t('live.pinnedTo', { name: nameOf(id), where: at(i) }) : t('live.unpinned', { name: nameOf(id) }))
    focus({ seat: i })
  }

  function unpin(id: string, k: number) {
    const name = nameOf(id)
    commit(setPin(state.value, id, false))
    say(t('live.unpinned', { name }))
    const left = pinnedList(state.value).length
    focus(left ? { unpin: Math.min(k, left - 1) } : 'pinned')
  }

  /** 放下：拖過來的學生坐這裡並固定（原型的做法），原本坐這裡的人換到他原來的座位 */
  function dropOn(i: number) {
    const d = drag.value
    drag.value = null
    if (!d) return
    const id = d.kind === 'seat' ? state.value.seats[d.index] : d.id
    if (!id || (d.kind === 'seat' && d.index === i)) return
    const name = nameOf(id)
    const res = place(state.value, id, i, { pin: true })
    sel.value = null
    focusIdx.value = i
    commit(res.state)
    say(both(t('live.pinnedTo', { name, where: at(i) }), displacedText(res)))
  }

  function displacedText(res: { displaced: string | null; displacedTo: number | null }) {
    if (!res.displaced) return ''
    const name = nameOf(res.displaced)
    return res.displacedTo != null && res.displacedTo >= 0 ? t('live.displacedTo', { name, where: at(res.displacedTo) }) : t('live.displacedOut', { name })
  }

  /** 「指定誰坐這裡」 */
  function seatChosen(id: string, i: number, pin: boolean) {
    const name = nameOf(id)
    const res = place(state.value, id, i, { pin })
    sel.value = null
    focusIdx.value = i
    commit(res.state)
    say(both(t(pin ? 'live.pinnedTo' : 'live.placed', { name, where: at(i) }), displacedText(res)))
    focus({ seat: i })
  }

  /** 名單對話框的「使用這份名單」 */
  function applyList(text: string, col: number | null, side: Sides = 'auto') {
    const r = parseRoster(text, rosterOptions(col, side))
    const wasEmpty = !state.value.students.length
    const res = applyRoster(state.value, r.names)
    example.value = false
    rosterText.value = text
    nameCol.value = col
    sides.value = side
    sel.value = null
    commit(res.state)
    const c = countsOf(res.state)
    let msg = c.students ? t('live.listCount', { n: c.students }) : t('live.listEmpty')
    if (c.students && wasEmpty) msg = both(msg, t('live.listReady'))
    else if (res.added.length) msg = both(msg, t('live.listAdded', { n: res.added.length }))
    if (c.unseated) msg = both(msg, t('live.needSeat', { n: c.unseated }))
    say(msg)
    if (!c.students) focus('add')
  }

  /** 「清除範例」：直接變成空的班級（真的名單要在名單對話框清空） */
  function clearExample() {
    example.value = false
    rosterText.value = ''
    nameCol.value = null
    sides.value = 'auto'
    sel.value = null
    commit(clearRoster(state.value))
    say(t('live.listEmpty'))
    focus('add')
  }

  function rosterOptions(col: number | null, side: Sides = 'auto') {
    return {
      defaultLabel: (i: number) => t('roster.column', { n: i + 1 }),
      joinNames: conv.joinNames,
      nameLabel: t('roster.nameHeader'),
      nameCol: col,
      sides: side,
    }
  }

  // ── 輸出 ────────────────────────────────────────────────────────────────
  function chartText() {
    refreshDate()
    return toText(state.value, {
      axis: conv.axis,
      title: title.value,
      date: today.value,
      head: (title, date) => t('text.head', { title, date }),
      front: t('text.front'),
      empty: t('text.empty'),
      line: (n, items) => t('text.line', { n, list: items }),
      sep: t('text.sep'),
      unseated: (items) => t('text.unseated', { list: items }),
      names: names.value,
    })
  }

  function exportCsv() {
    const rows = csvRows(state.value, {
      axis: conv.axis,
      header: [t('csv.line'), t('csv.pos'), t('csv.name'), t('csv.pinned')],
      yes: t('csv.yes'),
      names: names.value,
    })
    downloadCsv(csvStringify(rows), csvFilename('seats'))
  }

  /** 列印：@media print 只印座位表（SeatsSheet 的 print 版），紙張與方向交給瀏覽器的列印設定 */
  function print() {
    refreshDate()
    sel.value = null
    // 等日期與選取狀態畫上去再叫出列印視窗
    requestAnimationFrame(() => window.print())
  }

  onMounted(() => {
    refreshDate()
    window.addEventListener('beforeprint', refreshDate)
  })
  // 換了名單或列數時，正在拖的東西可能已經不在了
  watch(state, () => { if (drag.value?.kind === 'seat' && !state.value.seats[drag.value.index]) drag.value = null })

  function dispose() {
    clearTimeout(shuffleTimer)
    clearTimeout(flashTimer)
    window.removeEventListener('beforeprint', refreshDate)
  }

  return {
    conv, state, example, rosterText, nameCol, sides, className, sel, drag, focusIdx, shuffling, flash, today,
    names, counts, order, pins, pinnedSet, title, persist, saves, hasData,
    where, at, nameOf, seatLabel, rosterOptions,
    activateSeat, pickStudent, cancelSelection, doShuffle, setDims, changeFront, togglePinAt, unpin, dropOn,
    seatChosen, applyList, clearExample, chartText, exportCsv, print, dispose,
  }
}

export type SeatsStore = ReturnType<typeof useSeats>
