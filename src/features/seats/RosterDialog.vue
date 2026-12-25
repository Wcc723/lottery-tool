<script setup lang="ts">
/**
 * 全班名單的對話框：貼上或打字（一行一位）、匯入 CSV、TSV、TXT 檔（TextDropZone），即時顯示人數、欄位、同名。
 *   - 名單有好幾欄（座號、姓名…）時可以選名字在哪一欄；有「姓名」「Name」這類表頭會自動選
 *   - 英文名冊的「Smith, John」與 Last Name、First Name 兩欄合成一個名字（text.mjs 的 conventions，繁中不合併）
 *   - 「使用這份名單」才改座位表：還在名單上的人留在原位，新名字從講台前面的空位坐起
 * 名單只在瀏覽器裡，不上傳、不放進網址
 */
import { computed, ref, useId, useTemplateRef, watch } from 'vue'
import { useI18n } from '../../i18n'
import SidesNote from '../../components/SidesNote.vue'
import TextDropZone from '../../components/TextDropZone.vue'
import { announce } from '../../composables/use-announce'
import { newList, sameSides } from '../../lib/names.mjs'
import { overSample } from '../../lib/over-sample.mjs'
import { MAX_STUDENTS, parseRoster } from './seats.mjs'
import SeatsDialog from './SeatsDialog.vue'
import SeatsIcon from './SeatsIcon.vue'
import type { SeatsStore, Sides } from './use-seats'

const props = defineProps<{ store: SeatsStore }>()
const { t } = useI18n()
const dlg = useTemplateRef<InstanceType<typeof SeatsDialog>>('dlg')
const sidesNote = useTemplateRef<InstanceType<typeof SidesNote>>('sidesNote')
const draft = ref('')
const col = ref<number | null>(null)
const sides = ref<Sides>('auto')
const taId = useId()
const colId = useId()

const parsed = computed(() => parseRoster(draft.value, props.store.rosterOptions(col.value, sides.value)))
const count = computed(() => (parsed.value.names.length ? t('roster.count', { n: parsed.value.names.length }) : t('roster.none')))
const columnsText = computed(() => (parsed.value.columns.length > 1 ? t('roster.columns', { n: parsed.value.columns.length }) : ''))
const dupText = computed(() => {
  const d = parsed.value.duplicates
  if (!d.length) return ''
  return d.length === 1 ? t('roster.dupOne', { n: d[0].count, name: d[0].name }) : t('roster.dupMany', { n: d.length })
})

function open() {
  draft.value = props.store.rosterText.value
  col.value = props.store.nameCol.value
  sides.value = props.store.sides.value
  void dlg.value?.open()
}
function onCol(e: Event) {
  col.value = Number((e.target as HTMLSelectElement).value)
  if (sides.value === 'first') sides.value = 'auto' // 換名單後再切回來要重新問；「也要算」的兩排已經疊成一排，留著
}
function onSides(next: Sides) {
  sides.value = next
  col.value = null
  announce(t('tool.sides.live', { n: parsed.value.names.length }))
}
/** 換成另一份名單時，「只算第一欄」不沿用 */
watch([draft, parsed], ([now, p], [was, q]) => { if (now !== was && sides.value !== 'auto' && (newList(was, now) || (q.sides && !sameSides(q, p)))) sides.value = 'auto' })
function onText() {
  // 欄數變少時，之前選的欄可能不在了
  if (col.value != null && col.value >= parsed.value.columns.length) col.value = null
}
/** 打開時框裡是範例班級：貼上、拖進來的整份換掉，跟選檔一樣。看框裡現在的字：注音還沒選好字時 draft 還是舊的 */
const onOver = (e: ClipboardEvent | DragEvent) => overSample(e, props.store.example.value && (e.target as HTMLTextAreaElement).value === props.store.rosterText.value, onFile)
function onFile(text: string) {
  draft.value = text
  col.value = null
  sides.value = 'auto'
}
function clear() {
  draft.value = ''
  col.value = null
  sides.value = 'auto'
  document.getElementById(taId)?.focus()
}
function apply(close: () => void) {
  if (parsed.value.sides?.ask) return void sidesNote.value?.focus() // 右邊還有一欄姓名：先回答要不要算
  const text = draft.value
  const chosen = parsed.value.columns.length > 1 ? col.value : null
  close()
  props.store.applyList(text, chosen, sides.value)
}
defineExpose({ open })
</script>

<template>
  <SeatsDialog ref="dlg" :title="t('roster.title')" wide>
    <label class="lt-label" :for="taId">{{ t('roster.label') }}</label>
    <textarea
      :id="taId"
      v-model="draft"
      class="lt-textarea lt-seats-roster__text"
      rows="10"
      spellcheck="false"
      autocomplete="off"
      autofocus
      @paste="onOver"
      @drop="onOver"
      @input="onText"
    />
    <div class="lt-seats-roster__meta">
      <span class="lt-seats-pill">
        <SeatsIcon name="users" :size="16" />{{ count }}
      </span>
      <span v-if="parsed.joined" class="lt-seats-roster__info">{{ t('roster.joined') }}</span>
      <span v-else-if="columnsText" class="lt-seats-roster__info">{{ columnsText }}</span>
      <button type="button" class="lt-seats-textbtn lt-seats-textbtn--danger" @click="clear">{{ t('roster.clear') }}</button>
    </div>
    <SidesNote ref="sidesNote" :sides="parsed.sides" :count="parsed.names.length" @choose="onSides" />
    <div v-if="parsed.columns.length > 1" class="lt-field">
      <label class="lt-label" :for="colId">{{ t('roster.nameCol') }}</label>
      <select :id="colId" class="lt-select" :value="parsed.nameCol" @change="onCol">
        <option v-for="(c, k) in parsed.columns" :key="k" :value="k">{{ c }}</option>
      </select>
    </div>
    <p v-if="dupText" class="lt-note lt-note--warn" role="note">{{ dupText }}</p>
    <p v-if="parsed.dropped" class="lt-note lt-note--warn" role="note">{{ t('roster.dropped', { max: MAX_STUDENTS, n: parsed.dropped }) }}</p>
    <TextDropZone compact @text="onFile" />
    <p class="lt-seats-hint">{{ t('roster.keep') }}</p>
    <template #actions="{ close }">
      <button type="button" class="b3d-lite" @click="close()">{{ t('roster.cancel') }}</button>
      <button type="button" class="b3d" @click="apply(close)">{{ t('roster.apply') }}</button>
    </template>
  </SeatsDialog>
</template>

<style>
@layer cs.components {
  .lt-seats-roster__text { min-block-size: 200px; font-size: 16px; }
  .lt-seats-roster__meta { display: flex; flex-wrap: wrap; align-items: center; gap: 6px 12px; }
  .lt-seats-roster__meta .lt-seats-textbtn { margin-inline-start: auto; }
  .lt-seats-roster__info { color: var(--cs-text-2); font-size: 14px; }
}
</style>
