<script setup lang="ts">
/**
 * 「儲存」與「清除進度」的一排按鈕（站長 2026-12-03）：
 *   - 儲存：開對話框，輸入名稱（預設是現在的日期時間）存成新的一份；同一個對話框列出這頁存過的各份，可以載入、改名、刪除。
 *     載入會取代目前的畫面：hasData 為 true（預設）時先在那一列問一次。存了、載入了，對話框關掉，按鈕旁邊出現一行狀態
 *   - 清除進度：確認後送出 clear，頁面刪掉自動保存（persist.clear()）並重設畫面。存好的各份不受影響
 *   - 瀏覽器不讓網頁存資料時，顯示 tool.storage.blocked
 * 資料：composables/use-saves.ts（saves 參數）；自動保存：composables/use-persist.ts。
 *
 * 用法：
 *   const persist = usePersist('wheel', { version: 1, save, load, onClear: reset })
 *   const saves = useSaves('wheel', { version: 1, save, load })
 *   <SaveBar :saves="saves" :blocked="persist.blocked.value" @clear="persist.clear()" />
 * slot（預設）：放在同一排、兩個按鈕前面的其他按鈕（例如匯出 CSV）。
 * 對話框只在打開時畫內容，SSR 只畫兩個按鈕與空的狀態列，不碰 localStorage。
 */
import { computed, nextTick, onBeforeUnmount, ref, useId, useTemplateRef } from 'vue'
import { useI18n } from '../i18n'
import { MAX_SAVE_NAME, cleanSaveName, formatSaveTime } from '../lib/saves.mjs'
import { ICON_SVG_ATTRS, iconShapes, iconStroke } from '../lib/icons.mjs'
import type { SaveMeta, SaveResult, Saves } from '../composables/use-saves'

const props = withDefaults(defineProps<{
  saves: Saves
  /** 自動保存被瀏覽器擋下來（persist.blocked.value） */
  blocked?: boolean
  /** 目前畫面上有東西：載入前要先問。預設 true */
  hasData?: boolean
  /** 顯示「清除進度」。預設 true；想只在有存檔時出現就傳 persist.saved.value */
  clearable?: boolean
}>(), { blocked: false, hasData: true, clearable: true })
const emit = defineEmits<{
  /** 使用者確認了「清除進度」：頁面刪掉自動保存、重設畫面 */
  clear: []
  /** 存成新的一份之後，參數是名稱 */
  saved: [name: string]
  /** 載入一份之後（畫面已換掉），參數是名稱 */
  loaded: [name: string]
}>()

const i18n = useI18n()
const { t } = i18n
const uid = useId()
const titleId = `${uid}-title`
const nameId = `${uid}-name`
const listId = `${uid}-list`
const clearTitleId = `${uid}-clear`
const clearTextId = `${uid}-clear-text`
const dialog = useTemplateRef<HTMLDialogElement>('dialog')
const clearDialog = useTemplateRef<HTMLDialogElement>('clearDialog')

const isOpen = ref(false)
const clearOpen = ref(false)
const draftName = ref('')
const suggested = ref('')
const editing = ref<string | null>(null)
const renameDraft = ref('')
const asking = ref<{ id: string; kind: 'load' | 'remove' } | null>(null)
/** 對話框裡的狀態（錯誤、改名、刪除） */
const message = ref('')
/** 按鈕旁邊的狀態（存好了、載入了、清除了），過一陣子消失 */
const status = ref('')
let statusTimer: ReturnType<typeof setTimeout> | null = null

const items = computed(() => props.saves.items.value)
const full = computed(() => props.saves.full.value)
const showBlocked = computed(() => props.blocked || props.saves.blocked.value)
const closeShapes = iconShapes('close')
const closeStroke = iconStroke('close')

const timeOf = (item: SaveMeta) => formatSaveTime(item.savedAt, i18n.locale)
const nameIdOf = (item: SaveMeta) => `${uid}-n-${item.id}`

function setStatus(text: string) {
  if (statusTimer) clearTimeout(statusTimer)
  status.value = text
  statusTimer = setTimeout(() => { status.value = ''; statusTimer = null }, 6000)
}
onBeforeUnmount(() => { if (statusTimer) clearTimeout(statusTimer) })

function focusIn(selector: string, select = false) {
  void nextTick(() => {
    const el = dialog.value?.querySelector<HTMLElement>(selector)
    el?.focus()
    if (select && el instanceof HTMLInputElement) el.select()
  })
}

function errorText(r: SaveResult): string {
  switch (r) {
    case 'full': return t('tool.saves.full', { n: props.saves.max })
    case 'failed': return t('tool.saves.failed')
    case 'blocked': return t('tool.storage.blocked')
    case 'invalid': return t('tool.saves.invalid')
    default: return ''
  }
}

/** 打開「儲存」對話框；頁面要用快捷鍵打開時可以從 ref 呼叫 */
function open() {
  const d = dialog.value
  if (!d || d.open) return
  props.saves.refresh()
  suggested.value = formatSaveTime(new Date(), i18n.locale)
  draftName.value = suggested.value
  editing.value = null
  asking.value = null
  message.value = ''
  isOpen.value = true
  // 內容畫好了才 showModal，焦點才落得到名稱欄
  void nextTick(() => {
    if (!d.open) d.showModal()
    focusIn('[data-save-name]', true)
  })
}
const close = () => dialog.value?.close()
function onClose() {
  isOpen.value = false
  editing.value = null
  asking.value = null
  message.value = ''
}
/** Esc：正在改名或確認時，先取消那一列，不關對話框 */
function onCancel(e: Event) {
  if (editing.value) { e.preventDefault(); cancelRename(); return }
  if (asking.value) { e.preventDefault(); cancelAsk() }
}

function add() {
  const name = cleanSaveName(draftName.value) || suggested.value
  const r = props.saves.add(name)
  if (r !== 'ok') { message.value = errorText(r); return }
  close()
  setStatus(t('tool.saves.saved', { name }))
  emit('saved', name)
}

function doLoad(item: SaveMeta) {
  const r = props.saves.load(item.id)
  if (r === 'ok') {
    close()
    setStatus(t('tool.saves.loaded', { name: item.name }))
    emit('loaded', item.name)
    return
  }
  asking.value = null
  message.value = errorText(r)
  if (r === 'missing') props.saves.refresh()
  focusIn('[data-save-name]')
}
function startLoad(item: SaveMeta) {
  message.value = ''
  if (!props.hasData) { doLoad(item); return }
  editing.value = null
  asking.value = { id: item.id, kind: 'load' }
  focusIn('[data-save-ask="yes"]')
}
function startRemove(item: SaveMeta) {
  message.value = ''
  editing.value = null
  asking.value = { id: item.id, kind: 'remove' }
  focusIn('[data-save-ask="no"]')
}
function cancelAsk() {
  const a = asking.value
  asking.value = null
  if (a) focusIn(`[data-save-id="${a.id}"][data-save-act="${a.kind}"]`)
}
function confirmAsk(item: SaveMeta) {
  const a = asking.value
  if (!a) return
  if (a.kind === 'load') { doLoad(item); return }
  const r = props.saves.remove(item.id)
  asking.value = null
  message.value = r === 'ok' || r === 'missing' ? t('tool.saves.removed', { name: item.name }) : errorText(r)
  if (r === 'missing') props.saves.refresh()
  focusIn('[data-save-name]')
}

function startRename(item: SaveMeta) {
  message.value = ''
  asking.value = null
  editing.value = item.id
  renameDraft.value = item.name
  focusIn('[data-save-rename]', true)
}
function cancelRename() {
  const id = editing.value
  editing.value = null
  if (id) focusIn(`[data-save-id="${id}"][data-save-act="rename"]`)
}
function commitRename(item: SaveMeta) {
  const name = cleanSaveName(renameDraft.value)
  if (!name || name === item.name) { cancelRename(); return }
  const r = props.saves.rename(item.id, name)
  if (r !== 'ok') { message.value = errorText(r); if (r === 'missing') props.saves.refresh(); return }
  message.value = t('tool.saves.renamed')
  cancelRename()
}

function askClear() {
  const d = clearDialog.value
  if (!d || d.open) return
  clearOpen.value = true
  // 內容畫好了才 showModal：焦點先落在「取消」（autofocus），刪資料的動作不要一按 Enter 就做了
  void nextTick(() => { if (!d.open) d.showModal() })
}
function onClearClose() { clearOpen.value = false }
function confirmClear() {
  clearDialog.value?.close()
  emit('clear')
  setStatus(t('tool.saves.cleared'))
}

defineExpose({ open })
</script>

<template>
  <div class="lt-savebar">
    <slot />
    <button type="button" class="b3d-lite lt-btn-sm" aria-haspopup="dialog" @click="open">{{ t('tool.saves.open') }}</button>
    <button v-if="clearable" type="button" class="lt-savebar__clear" aria-haspopup="dialog" @click="askClear">{{ t('tool.saves.clear') }}</button>
    <span class="lt-savebar__status" role="status">{{ status }}</span>
    <p v-if="showBlocked" class="lt-savebar__blocked">{{ t('tool.storage.blocked') }}</p>

    <dialog ref="dialog" class="lt-dialog lt-saves" :aria-labelledby="titleId" @close="onClose" @cancel="onCancel">
      <template v-if="isOpen">
        <div class="lt-dialog__head">
          <h2 :id="titleId" class="lt-dialog__title">{{ t('tool.saves.title') }}</h2>
          <button type="button" class="lt-dialog__x" :aria-label="t('tool.saves.close')" @click="close">
            <svg v-bind="ICON_SVG_ATTRS" width="20" height="20" :stroke-width="closeStroke">
              <component :is="s.tag" v-for="(s, i) in closeShapes" :key="i" v-bind="s.attrs" />
            </svg>
          </button>
        </div>

        <form class="lt-saves__new" @submit.prevent="add">
          <label :for="nameId" class="lt-label">{{ t('tool.saves.name') }}</label>
          <div class="lt-saves__row">
            <input
              :id="nameId" v-model="draftName" data-save-name class="lt-input" type="text" autocomplete="off" enterkeyhint="done"
              :maxlength="MAX_SAVE_NAME" :placeholder="suggested" :disabled="full"
            >
            <button type="submit" class="b3d" :disabled="full">{{ t('tool.saves.add') }}</button>
          </div>
          <p v-if="full" class="lt-saves__note">{{ t('tool.saves.full', { n: saves.max }) }}</p>
        </form>

        <section v-if="items.length" class="lt-saves__list" :aria-labelledby="listId">
          <h3 :id="listId" class="lt-saves__h">{{ t('tool.saves.count', { n: items.length }) }}</h3>
          <ul>
            <li v-for="item in items" :key="item.id" class="lt-saves__item">
              <form v-if="editing === item.id" class="lt-saves__row" @submit.prevent="commitRename(item)">
                <input
                  v-model="renameDraft" data-save-rename class="lt-input" type="text" autocomplete="off" enterkeyhint="done"
                  :maxlength="MAX_SAVE_NAME" :aria-label="t('tool.saves.name')"
                >
                <span class="lt-saves__btns">
                  <button type="submit" class="b3d-lite lt-btn-sm">{{ t('tool.saves.done') }}</button>
                  <button type="button" class="b3d-lite lt-btn-sm" @click="cancelRename">{{ t('tool.saves.cancel') }}</button>
                </span>
              </form>
              <template v-else-if="asking?.id === item.id">
                <p class="lt-saves__ask">{{ t(asking.kind === 'load' ? 'tool.saves.loadAsk' : 'tool.saves.removeAsk', { name: item.name }) }}</p>
                <span class="lt-saves__btns">
                  <button
                    type="button" data-save-ask="yes" :class="['b3d', 'lt-btn-sm', asking.kind === 'remove' && 'lt-saves__danger']"
                    @click="confirmAsk(item)"
                  >
                    {{ t(asking.kind === 'load' ? 'tool.saves.load' : 'tool.saves.remove') }}
                  </button>
                  <button type="button" data-save-ask="no" class="b3d-lite lt-btn-sm" @click="cancelAsk">{{ t('tool.saves.cancel') }}</button>
                </span>
              </template>
              <template v-else>
                <span class="lt-saves__info">
                  <span :id="nameIdOf(item)" class="lt-saves__name">{{ item.name }}</span>
                  <time v-if="timeOf(item) !== item.name" class="lt-saves__time" :datetime="item.savedAt">{{ timeOf(item) }}</time>
                </span>
                <span class="lt-saves__btns">
                  <button
                    type="button" class="b3d-lite lt-btn-sm" :data-save-id="item.id" data-save-act="load"
                    :aria-describedby="nameIdOf(item)" @click="startLoad(item)"
                  >
                    {{ t('tool.saves.load') }}
                  </button>
                  <button
                    type="button" class="lt-saves__text" :data-save-id="item.id" data-save-act="rename"
                    :aria-describedby="nameIdOf(item)" @click="startRename(item)"
                  >
                    {{ t('tool.saves.rename') }}
                  </button>
                  <button
                    type="button" class="lt-saves__text" :data-save-id="item.id" data-save-act="remove"
                    :aria-describedby="nameIdOf(item)" @click="startRemove(item)"
                  >
                    {{ t('tool.saves.remove') }}
                  </button>
                </span>
              </template>
            </li>
          </ul>
        </section>

        <p class="lt-saves__msg" role="status">{{ message }}</p>
      </template>
    </dialog>

    <dialog ref="clearDialog" class="lt-dialog" :aria-labelledby="clearTitleId" :aria-describedby="clearTextId" @close="onClearClose">
      <template v-if="clearOpen">
        <h2 :id="clearTitleId" class="lt-dialog__title">{{ t('tool.saves.clearTitle') }}</h2>
        <p :id="clearTextId" class="lt-dialog__text">{{ t('tool.saves.clearText') }}</p>
        <div class="lt-dialog__actions">
          <button type="button" class="b3d-lite" autofocus @click="clearDialog?.close()">{{ t('tool.saves.cancel') }}</button>
          <button type="button" class="b3d lt-saves__danger" @click="confirmClear">{{ t('tool.saves.clearConfirm') }}</button>
        </div>
      </template>
    </dialog>
  </div>
</template>
