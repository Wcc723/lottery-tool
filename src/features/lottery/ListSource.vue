<script setup lang="ts">
/**
 * 「抽獎名單」那欄的名單（Main、Mobile 設計稿）：貼上的輸入框、人數、欄位說明與「調整欄位」、同名提醒、匯入檔案（TextDropZone）、
 * 清空與載入範例，手機多一個「貼上」鈕。名單文字直接寫進 session.setup.listText，解析結果看 session.parsed。
 * 匯入或拖進檔案時如果在號碼模式，換回名單模式（改 location.hash，跟點分頁一樣）
 */
import { computed, nextTick, ref, useId, useTemplateRef, watch } from 'vue'
import { useI18n } from '../../i18n'
import { parse, sameSides } from '../../lib/names.mjs'
import { isPrivateLabel } from '../../lib/private-column.mjs'
import { overSample } from '../../lib/over-sample.mjs'
import { announce } from '../../composables/use-announce'
import SidesNote from '../../components/SidesNote.vue'
import TextDropZone from '../../components/TextDropZone.vue'
import { MASCOT } from '../../components/brand.mjs'
import { useSession } from './use-session'
import { useHomeUi } from './home-ui'
import { canAdjustColumns, columnNote, newList, sameName, sampleOf, skippedRows } from './setup.mjs'
import { otherList } from './session.mjs'
import HomeIcon from './HomeIcon.vue'

const { t } = useI18n()
const session = useSession()
const ui = useHomeUi()
const textarea = useTemplateRef<HTMLTextAreaElement>('textarea')
const nameColSelect = useTemplateRef<HTMLSelectElement>('nameColSelect')
const colsOpen = ref(false)
const ids = { text: useId(), empty: useId(), colnote: useId(), skipped: useId(), cols: useId(), nameCol: useId(), showCol: useId(), dup: useId(), hidden: useId() }

const parsed = computed(() => session.parsed)
const empty = computed(() => !session.setup.listText.trim())
const isSample = computed(() => session.setup.listText === ui.samples.listText)
const canCols = computed(() => canAdjustColumns(parsed.value))
const extras = computed(() => parsed.value.columns.filter((_, i) => i !== parsed.value.nameCol))

/** 看不準哪一欄是姓名：寫清楚現在會抽到什麼，欄位選單直接打開 */
const unsureText = computed(() => {
  const p = parsed.value
  return p.unsure ? t('list.column.note', { name: p.columns[p.nameCol] ?? '', sample: sampleOf(p) }) : ''
})
watch(parsed, (p) => { if (p.unsure) colsOpen.value = true }, { immediate: true })

const colNoteText = computed(() => {
  const c = columnNote(parsed.value, session.showLabel)
  if (!c) return ''
  if (c.kind === 'header') return t('list.colNote.header', { name: c.name })
  return c.show ? t('list.colNote.columnsShow', { n: c.cols, name: c.name, show: c.show }) : t('list.colNote.columns', { n: c.cols, name: c.name })
})
/** 沒算進名單的標題列，寫出是哪幾列 */
const skippedText = computed(() => {
  const { titles, header } = skippedRows(parsed.value)
  const names = titles ? titles.names.join(t('list.dup.separator')) + (titles.more ? t('list.dup.more') : '') : ''
  return [titles && t('list.colNote.titles', { n: titles.n, names }), header && t('list.colNote.header', { name: header })].filter(Boolean).join(' ')
})
/** 電話、信箱這類欄預設不上大螢幕：寫出來，不然主辦人以為壞了。抽哪一欄還沒說的先不寫 */
const hiddenText = computed(() => {
  const list = parsed.value.unsure || !parsed.value.count ? [] : session.hiddenLabels
  return list.length ? t('list.colNote.hidden', { list: list.map((name) => t('list.colNote.hiddenItem', { name })).join(t('list.dup.separator')) }) : ''
})
const dupText = computed(() => {
  const d = sameName(parsed.value.duplicates, session.showLabel)
  if (!d) return ''
  const names = d.names.join(t('list.dup.separator')) + (d.more ? t('list.dup.more') : '')
  return d.show ? t('list.dup.withShow', { n: d.count, names, show: d.show }) : t('list.dup.noShow', { n: d.count, names })
})
/** 只描述畫面上看得到的說明（藏起來的字被 aria-describedby 指到一樣會念） */
const describedBy = computed(() => {
  if (empty.value) return ids.empty
  return [(unsureText.value || colNoteText.value) && ids.colnote, hiddenText.value && ids.hidden, skippedText.value && ids.skipped, dupText.value && ids.dup].filter(Boolean).join(' ') || undefined
})

function setList(text: string) {
  session.setup.listText = text
  session.setup.listOptions = { nameCol: null, header: 'auto', showCol: null, sides: 'auto' }
  colsOpen.value = false
}
/** 這一下之前選取了整份名單：貼上、打字都是換一份。input 的時候已經看不出剛才選了什麼 */
let whole = false
function onBeforeInput(e: Event) {
  const el = e.target as HTMLTextAreaElement
  whole = !!el.value.trim() && !el.value.slice(0, el.selectionStart).trim() && !el.value.slice(el.selectionEnd).trim()
}
function onInput(e: Event) {
  const text = (e.target as HTMLTextAreaElement).value
  const all = whole
  whole = false
  if (all || newList(session.setup.listText, text)) setList(text)
  else editList(text)
}
/** 改原來的名單（打字、手機的「貼上」接在後面）：右邊換成另一批人就重問，不沿用上一次的回答。手機以前沒重問，接上去的那份右邊默默不算（2026-12-26） */
function editList(text: string) {
  const was = session.parsed, before = session.setup.listText
  session.setup.listText = text
  if (was.sides && !sameSides(was, session.parsed)) session.setup.listOptions = { ...session.setup.listOptions, sides: 'auto' }
  // 欄名留著、下面換成別的一批人：上一批選過「電話要顯示」，不能沿用到這一批。選部門這種的照舊
  const show = session.setup.listOptions.showCol
  if (show && otherList(before, text) && isPrivateLabel(show, session.parsed.people)) session.setup.listOptions = { ...session.setup.listOptions, showCol: null }
}
/** 還是範例時，貼上、拖進來的整份換掉範例。手機的「貼上」鈕（onPaste）本來就這樣 */
function replaceSample(text: string) {
  setList(text)
  announce(t('list.live.pasted', { n: session.parsed.count }))
}
const onOver = (e: ClipboardEvent | DragEvent) => overSample(e, isSample.value, replaceSample)
const sidesNote = useTemplateRef<InstanceType<typeof SidesNote>>('sidesNote')
function focus() {
  textarea.value?.focus()
}

async function clearList() {
  const count = parsed.value.count
  if (!isSample.value && count >= 2) {
    const ok = await ui.confirm({
      title: t('list.clearConfirm.title'), message: t('list.clearConfirm.message', { n: count }), confirm: t('list.clearConfirm.confirm'), danger: true,
    })
    if (!ok) return
  }
  setList('')
  announce(t('list.live.cleared'))
  await nextTick()
  focus()
}
function loadSample() {
  setList(ui.samples.listText)
  announce(t('list.live.sampleLoaded', { n: session.parsed.count }))
  focus()
}

async function toggleCols() {
  colsOpen.value = !colsOpen.value
  if (colsOpen.value) {
    await nextTick()
    nameColSelect.value?.focus()
  }
}
/** 改抽別欄：「右邊不算」的回答收回，不然這時換名單看不出右邊變了，切回來就默默不算。「也要算」留著，兩排已經疊成一排 */
function onNameCol(e: Event) {
  const o = session.setup.listOptions
  session.setup.listOptions = { ...o, nameCol: Number((e.target as HTMLSelectElement).value), showCol: null, sides: o.sides === 'first' ? 'auto' : o.sides }
}
function onSides(sides: 'all' | 'first') {
  session.setup.listOptions = { ...session.setup.listOptions, nameCol: null, showCol: null, sides }
  announce(t('tool.sides.live', { n: session.parsed.count }))
}
function onShowCol(e: Event) {
  session.setup.listOptions = { ...session.setup.listOptions, showCol: (e.target as HTMLSelectElement).value }
}
/**
 * 第一列是不是欄名：右邊回答過的，改了就重新問。不勾的時候看不出左右兩排，這時換掉右邊的人，勾回來會沿用舊的回答。
 * 抽哪一欄也一起重來（跟按下回答的時候一樣）：留著「抽編號」就不會問，右半邊默默不見
 */
function onHeader(e: Event) {
  const o = session.setup.listOptions
  session.setup.listOptions = { ...o, header: (e.target as HTMLInputElement).checked, showCol: null, ...(o.sides === 'all' || o.sides === 'first' ? { sides: 'auto', nameCol: null } : {}) }
}

/** 匯入檔案（選檔或拖進來）：沒有名字就說；目前有自己的名單時先問要不要取代 */
async function onImport(text: string, name: string) {
  const next = parse(text, { defaultLabel: session.columnLabel })
  if (!next.count) {
    ui.notify(t('list.import.noNames', { name }), 'warn')
    return
  }
  const cur = parsed.value.count
  if (!empty.value && !isSample.value && cur > 0) {
    const ok = await ui.confirm({
      title: t('list.import.replaceTitle', { name }),
      message: t('list.import.replaceMessage', { from: cur, to: next.count }),
      confirm: t('list.import.replace'),
    })
    if (!ok) return
  }
  setList(text)
  if (session.mode !== 'list') window.location.hash = 'list'
  if (next.columns.length > 1) colsOpen.value = true
  ui.notify(t('list.import.done', { name, n: next.count }), 'ok')
}

/** 手機的「貼上」：讀剪貼簿；讀不到（沒權限、iOS 的選單被取消）就請使用者在框裡長按貼上 */
async function onPaste() {
  let text = ''
  try { text = (await navigator.clipboard?.readText?.()) ?? '' } catch { text = '' }
  if (!text.trim()) {
    focus()
    ui.notify(t('list.pasteFallback'))
    return
  }
  if (empty.value || isSample.value) setList(text)
  else editList(`${session.setup.listText.replace(/\s*$/, '')}\n${text}`)
  ui.notify(t('list.live.pasted', { n: session.parsed.count }), 'ok')
}

/** 「去選欄位」：打開欄位選單，焦點放在「抽哪一欄」 */
async function pickColumn() {
  colsOpen.value = true
  await nextTick()
  nameColSelect.value?.scrollIntoView({ block: 'center' })
  nameColSelect.value?.focus({ preventScroll: true })
}

defineExpose({ focus, pickColumn, askSides: () => sidesNote.value?.focus() })
</script>

<template>
  <div class="lt-list">
    <div class="lt-list__head">
      <label class="lt-label lt-list__label" :for="ids.text">
        <span class="lt-home__wide">{{ t('list.label') }}</span>
        <span class="lt-home__narrow">{{ t('list.labelShort') }}</span>
      </label>
      <span v-if="isSample && session.mode === 'list'" class="lt-badge lt-badge--yellow">{{ t('list.sampleBadge') }}</span>
    </div>
    <div class="lt-list__box">
      <div v-if="empty" :id="ids.empty" class="lt-list__empty">
        <img class="lt-list__mascot" :src="MASCOT.think.src" alt="" width="72" height="72">
        <p class="lt-list__empty-title">{{ t('list.empty') }}</p>
        <p class="lt-list__empty-text">{{ t('list.emptyHint') }}</p>
      </div>
      <textarea
        :id="ids.text"
        ref="textarea"
        class="lt-textarea lt-list__text"
        rows="9"
        spellcheck="false"
        autocomplete="off"
        :value="session.setup.listText"
        :aria-describedby="describedBy"
        @paste="onOver"
        @drop="onOver"
        @beforeinput="onBeforeInput"
        @input="onInput"
      />
    </div>
    <div class="lt-list__countrow">
      <span class="lt-pill"><HomeIcon name="users" :size="16" />{{ t('list.count', { n: parsed.count }) }}</span>
      <span v-if="colNoteText && !unsureText" :id="ids.colnote" class="lt-list__colnote">{{ colNoteText }}</span>
      <button
        v-if="canCols"
        type="button"
        class="lt-textbtn"
        :aria-expanded="colsOpen && canCols ? 'true' : 'false'"
        :aria-controls="ids.cols"
        @click="toggleCols"
      >
        <HomeIcon name="settings" :size="16" />{{ t('list.columns.toggle') }}
      </button>
    </div>
    <p v-if="unsureText" :id="ids.colnote" class="lt-note lt-note--warn lt-list__dup lt-list__unsure">
      <HomeIcon name="warning" />
      <span>{{ unsureText }}</span>
    </p>
    <p v-if="hiddenText" :id="ids.hidden" class="lt-list__colnote" data-lt-hidden>{{ hiddenText }}</p>
    <SidesNote ref="sidesNote" :sides="parsed.sides" :count="parsed.count" @choose="onSides" />
    <p v-if="skippedText" :id="ids.skipped" class="lt-list__colnote">{{ skippedText }}</p>
    <div v-if="colsOpen && canCols" :id="ids.cols" class="lt-list__cols">
      <div class="lt-field">
        <label class="lt-label" :for="ids.nameCol">{{ t('list.columns.nameCol') }}</label>
        <select :id="ids.nameCol" ref="nameColSelect" class="lt-select" :value="String(parsed.nameCol)" @change="onNameCol">
          <option v-for="(c, i) in parsed.columns" :key="i" :value="String(i)">{{ c }}</option>
        </select>
      </div>
      <div class="lt-field">
        <label class="lt-label" :for="ids.showCol">{{ t('list.columns.showCol') }}</label>
        <select :id="ids.showCol" class="lt-select" :value="session.showLabel ?? ''" :disabled="!extras.length" @change="onShowCol">
          <option value="">{{ t('list.columns.showNone') }}</option>
          <option v-for="c in extras" :key="c" :value="c">{{ c }}</option>
        </select>
      </div>
      <label class="lt-check lt-list__header-check">
        <input type="checkbox" :checked="!!parsed.header" @change="onHeader">{{ t('list.columns.header') }}
      </label>
    </div>
    <p v-if="dupText" :id="ids.dup" class="lt-note lt-note--warn lt-list__dup">
      <HomeIcon name="warning" />
      <span>{{ dupText }}</span>
    </p>
    <div class="lt-list__files">
      <button type="button" class="b3d-lite lt-list__paste" @click="onPaste">
        <HomeIcon name="clipboard" />{{ t('list.paste') }}
      </button>
      <TextDropZone compact @text="onImport">
        <button v-if="!empty" type="button" class="lt-textbtn lt-list__end" @click="clearList">{{ t('list.clear') }}</button>
        <button v-else type="button" class="lt-textbtn lt-list__end" @click="loadSample">{{ t('list.loadSample') }}</button>
      </TextDropZone>
    </div>
  </div>
</template>

<style>
@layer cs.components {
  .lt-list { display: flex; flex-direction: column; gap: 12px; min-width: 0; }
  .lt-list__head { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; min-block-size: 32px; }
  .lt-list__label { margin-inline-end: auto; }
  .lt-list__box { position: relative; border-radius: var(--cs-radius-input); background: var(--cs-bg); }
  .lt-list__text { position: relative; z-index: 1; min-block-size: 260px; background: transparent; font-family: inherit; }
  .lt-list__empty {
    position: absolute; inset: 0; z-index: 0; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 4px;
    padding: 12px; text-align: center; pointer-events: none;
  }
  .lt-list__mascot { inline-size: 72px; block-size: 72px; }
  .lt-list__empty-title { font-size: 16px; font-weight: 700; }
  .lt-list__empty-text { color: var(--cs-text-2); font-size: 14px; line-height: 1.5; }
  .lt-list__countrow { display: flex; flex-wrap: wrap; align-items: center; gap: 6px 10px; min-block-size: 32px; }
  .lt-list__colnote { color: var(--cs-text-2); font-size: 14px; line-height: 1.6; }
  .lt-list__cols {
    display: flex; flex-wrap: wrap; align-items: flex-end; gap: 12px 16px; padding: 14px 16px;
    border: var(--cs-size-border) solid var(--cs-line); border-radius: var(--cs-radius-tile); background: var(--cs-section);
  }
  .lt-list__cols .lt-field { flex: 1 1 160px; }
  .lt-list__header-check { flex: 1 1 100%; }
  .lt-list__dup { display: flex; gap: 8px; align-items: flex-start; }
  .lt-list__dup .lt-icon { flex: none; margin-block-start: 3px; color: var(--cs-yellow-800); }
  .lt-list__files { display: flex; flex-direction: column; gap: 10px; }
  .lt-list__paste { display: none; }
  .lt-list__end { margin-inline-start: auto; }

  /* 首頁共用的小元件 */
  .lt-pill {
    display: inline-flex; align-items: center; gap: 6px; min-block-size: 32px; padding: 4px 12px; border-radius: var(--cs-radius-pill);
    background: var(--cs-soft); color: var(--cs-blue-800); font-size: 14px; font-weight: 700; white-space: nowrap;
  }
  .lt-badge {
    display: inline-flex; align-items: center; padding: 2px 10px; border-radius: var(--cs-radius-pill); font-size: 13px; font-weight: 700;
    line-height: 1.6; white-space: nowrap; background: var(--cs-section); color: var(--cs-text-2);
  }
  .lt-badge--yellow { background: var(--cs-yellow-100); color: var(--cs-yellow-800); }
  .lt-badge--red { background: var(--cs-red-50); color: var(--cs-red-700); }
  .lt-badge--blue { background: var(--cs-soft); color: var(--cs-blue-700); }
  .lt-textbtn {
    display: inline-flex; align-items: center; gap: 6px; min-block-size: var(--cs-size-tap); padding: 0 8px; border: 0; border-radius: var(--cs-radius-sm);
    background: transparent; color: var(--cs-link); font: inherit; font-size: 15px; font-weight: 700; cursor: pointer;
  }
  .lt-textbtn:hover { background: var(--cs-soft); }
  .lt-textbtn--danger { color: var(--cs-red-600); }
  .lt-textbtn--danger:hover { background: var(--cs-red-50); }
  .lt-hint { color: var(--cs-text-2); font-size: 14px; line-height: 1.6; }
  .lt-icon { flex: none; }
  .lt-home__narrow { display: none; }

  @media (max-width: 639px) {
    .lt-home__wide { display: none; }
    .lt-home__narrow { display: inline; }
    .lt-list__text { block-size: 196px; min-block-size: 0; resize: none; }
    .lt-list__countrow { min-block-size: 0; }
    .lt-list__files { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); }
    .lt-list__paste { display: inline-flex; }
    .lt-list__files .lt-drop { padding: 0; border: 0; background: transparent; }
    .lt-list__files .lt-drop__btn { inline-size: 100%; }
    .lt-list__files .lt-drop__private, .lt-list__files .lt-drop__hint { display: none; }
  }
}
</style>
