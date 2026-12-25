<script setup lang="ts">
/**
 * 新增條件、編輯條件的對話框（原型 openRuleDialog）。原生 <dialog>.showModal()：外面整頁 inert、Esc 關掉、焦點留在裡面。
 *   - 新增時先選種類（不同組、同一組、依欄位平均分；名單沒有其他欄或已經有一條平均分時，平均分不能選並說原因）
 *   - 不同組、同一組：勾 2 位以上，可以打字找名字；平均分：選一欄
 *   - 送出用 commit 事件交給 TeamsTool（人用 id），關掉時焦點回到打開它的按鈕
 * 內容只在開著時畫（SSR 只有一個空的 <dialog>）
 */
import { computed, nextTick, ref, useId, useTemplateRef } from 'vue'
import { useI18n } from '../../i18n'
import type { Person } from '../../lib/names.mjs'
import TeamsIcon from './TeamsIcon.vue'
import type { RulePayload } from './use-teams'
import type { RuleKind } from './text.mjs'

const props = defineProps<{ people: Person[]; labels: Record<string, string>; columns: string[]; balanceTaken: boolean }>()
const emit = defineEmits<{ commit: [payload: RulePayload, editingId: string | null] }>()
const { t } = useI18n()

const dialog = useTemplateRef<HTMLDialogElement>('dialog')
const isOpen = ref(false)
const editingId = ref<string | null>(null)
const kind = ref<RuleKind>('apart')
const selected = ref<string[]>([])
const column = ref('')
const query = ref('')
const error = ref('')
let opener: HTMLElement | null = null
const uid = useId()
const titleId = `${uid}-title`

const KINDS: RuleKind[] = ['apart', 'together', 'balance']
const balanceReason = computed(() => (!props.columns.length ? t('dialog.noColumn') : props.balanceTaken ? t('dialog.hasBalance') : ''))
const visible = computed(() => {
  const q = query.value.trim().toLowerCase()
  return props.people.filter((p) => !q || (props.labels[p.id] ?? p.name).toLowerCase().includes(q))
})
const iconFor = (k: RuleKind) => (k === 'apart' ? 'split' : k === 'together' ? 'link' : 'scale')

/** 打開：id 是 null 時新增；selection 是這條目前的人或欄 */
async function open(id: string | null, selection: { kind: RuleKind; ids: string[]; column: string }, from?: HTMLElement | null) {
  const d = dialog.value
  if (!d || d.open) return
  opener = from ?? (document.activeElement as HTMLElement | null)
  editingId.value = id
  kind.value = selection.kind
  selected.value = [...selection.ids]
  column.value = selection.column || props.columns[0] || ''
  query.value = ''
  error.value = ''
  isOpen.value = true
  await nextTick()
  d.showModal()
  d.querySelector<HTMLElement>('[data-autofocus]')?.focus()
}
function close() { dialog.value?.close() }
function onClose() {
  isOpen.value = false
  const back = opener
  opener = null
  if (back?.isConnected) back.focus()
}
function toggle(id: string, on: boolean) {
  selected.value = on ? [...selected.value.filter((x) => x !== id), id] : selected.value.filter((x) => x !== id)
  error.value = ''
}
function setKind(k: RuleKind) {
  kind.value = k
  error.value = ''
}
function submit() {
  if (kind.value === 'balance') {
    if (!props.columns.length) { error.value = t('dialog.noColumn'); return }
    emit('commit', { kind: 'balance', column: column.value || props.columns[0] }, editingId.value)
  } else {
    const ids = props.people.filter((p) => selected.value.includes(p.id)).map((p) => p.id)
    if (ids.length < 2) { error.value = props.people.length ? t('dialog.needTwo') : t('dialog.noPeople'); return }
    emit('commit', { kind: kind.value, ids }, editingId.value)
  }
  close()
}
defineExpose({ open, close })
</script>

<template>
  <dialog ref="dialog" class="lt-teams-dlg" :aria-labelledby="titleId" @close="onClose">
    <form v-if="isOpen" class="lt-teams-dlg__form" @submit.prevent="submit">
      <div class="lt-teams-dlg__head">
        <h2 :id="titleId" class="lt-teams-dlg__title">{{ editingId ? t('dialog.edit') : t('dialog.add') }}</h2>
        <p v-if="editingId" class="lt-teams-dlg__sub">{{ t(`rules.kinds.${kind}`) }}</p>
      </div>

      <fieldset v-if="!editingId" class="lt-teams-dlg__kinds">
        <legend class="lt-label">{{ t('dialog.kind') }}</legend>
        <label v-for="k in KINDS" :key="k" :class="['lt-teams-dlg__choice', k === 'balance' && balanceReason && 'is-disabled']">
          <input
            type="radio"
            :name="`${uid}-kind`"
            :value="k"
            :checked="kind === k"
            :disabled="k === 'balance' && !!balanceReason"
            :data-autofocus="kind === k ? '' : undefined"
            @change="setKind(k)"
          >
          <TeamsIcon :name="iconFor(k)" class="lt-teams-dlg__choice-icon" />
          <span class="lt-teams-dlg__choice-text">
            <span class="lt-teams-dlg__choice-title">{{ t(`rules.kinds.${k}`) }}</span>
            <span class="lt-teams-dlg__choice-desc">{{ k === 'balance' && balanceReason ? balanceReason : t(`dialog.desc.${k}`) }}</span>
          </span>
        </label>
      </fieldset>

      <div v-if="kind !== 'balance'" class="lt-teams-dlg__picker" role="group" :aria-labelledby="`${uid}-pick`">
        <div class="lt-teams-dlg__pickhead">
          <span :id="`${uid}-pick`" class="lt-label">{{ t('dialog.pick') }}</span>
          <span class="lt-teams-dlg__count" aria-live="polite">{{ t('dialog.selected', { n: selected.length }) }}</span>
        </div>
        <template v-if="people.length">
          <input
            v-model="query"
            type="search"
            class="lt-input"
            :placeholder="t('dialog.search')"
            :aria-label="t('dialog.search')"
            :data-autofocus="editingId ? '' : undefined"
            autocomplete="off"
            @keydown.enter.prevent
          >
          <div class="lt-teams-dlg__list">
            <label v-for="p in visible" :key="p.id" class="lt-check lt-teams-dlg__pick">
              <input type="checkbox" :checked="selected.includes(p.id)" @change="toggle(p.id, ($event.target as HTMLInputElement).checked)">
              <span>{{ labels[p.id] ?? p.name }}</span>
            </label>
            <p v-if="!visible.length" class="lt-teams-dlg__text">{{ t('dialog.noMatch') }}</p>
          </div>
        </template>
        <p v-else class="lt-teams-dlg__text">{{ t('dialog.noPeople') }}</p>
      </div>

      <div v-else class="lt-field">
        <template v-if="columns.length">
          <label class="lt-label" :for="`${uid}-col`">{{ t('dialog.column') }}</label>
          <select :id="`${uid}-col`" v-model="column" class="lt-select" :data-autofocus="editingId ? '' : undefined">
            <option v-for="c in columns" :key="c" :value="c">{{ c }}</option>
          </select>
        </template>
        <p v-else class="lt-teams-dlg__text">{{ t('dialog.noColumn') }}</p>
      </div>

      <p v-if="error" class="lt-teams-dlg__error" role="alert">{{ error }}</p>

      <div class="lt-teams-dlg__actions">
        <button type="button" class="b3d-lite lt-btn-sm" @click="close">{{ t('dialog.cancel') }}</button>
        <button type="submit" class="b3d lt-btn-sm">
          <TeamsIcon :name="editingId ? 'check' : 'plus'" :size="16" />
          {{ editingId ? t('dialog.save') : t('dialog.confirm') }}
        </button>
      </div>
    </form>
  </dialog>
</template>

<style>
@layer cs.components {
  .lt-teams-dlg {
    inline-size: min(560px, calc(100vw - 32px)); max-block-size: calc(100dvh - 32px); margin: auto; padding: 0;
    border: var(--cs-size-border) solid var(--cs-line); border-radius: var(--cs-radius-card); background: var(--cs-bg); color: var(--cs-text);
    box-shadow: var(--cs-shadow-card); overflow: auto;
  }
  .lt-teams-dlg::backdrop { background: rgb(33 37 41 / .45); }
  .lt-teams-dlg__form { display: flex; flex-direction: column; gap: 16px; padding: 24px; }
  .lt-teams-dlg__head { display: flex; flex-direction: column; gap: 4px; }
  .lt-teams-dlg__title { font-size: 22px; font-weight: 800; }
  .lt-teams-dlg__sub { color: var(--cs-text-2); font-size: 15px; font-weight: 700; }
  .lt-teams-dlg__kinds { display: flex; flex-direction: column; gap: 4px; min-inline-size: 0; margin: 0; padding: 0; border: 0; }
  .lt-teams-dlg__kinds legend { margin-block-end: 6px; }
  .lt-teams-dlg__choice {
    display: flex; align-items: flex-start; gap: 12px; padding: 10px 12px; border-radius: var(--cs-radius-input); cursor: pointer;
  }
  .lt-teams-dlg__choice:hover { background: var(--cs-section); }
  .lt-teams-dlg__choice input { inline-size: 20px; block-size: 20px; flex: none; margin: 2px 0 0; accent-color: var(--cs-primary); }
  .lt-teams-dlg__choice-icon { flex: none; margin-block-start: 2px; color: var(--cs-text-2); }
  .lt-teams-dlg__choice-text { display: flex; flex-direction: column; gap: 2px; min-width: 0; }
  .lt-teams-dlg__choice-title { font-weight: 800; }
  .lt-teams-dlg__choice-desc { color: var(--cs-text-2); font-size: 14px; }
  .lt-teams-dlg__choice.is-disabled { cursor: not-allowed; }
  .lt-teams-dlg__choice.is-disabled .lt-teams-dlg__choice-title { color: var(--cs-mute); }
  .lt-teams-dlg__picker { display: flex; flex-direction: column; gap: 8px; min-width: 0; }
  .lt-teams-dlg__pickhead { display: flex; flex-wrap: wrap; align-items: baseline; gap: 4px 12px; }
  .lt-teams-dlg__count { color: var(--cs-text-2); font-size: 14px; }
  .lt-teams-dlg__list {
    display: grid; grid-template-columns: repeat(auto-fill, minmax(min(150px, 100%), 1fr)); gap: 0 12px;
    max-block-size: 280px; overflow: auto; padding: 4px 12px; border: var(--cs-size-border) solid var(--cs-line); border-radius: var(--cs-radius-input);
  }
  .lt-teams-dlg__pick { min-width: 0; overflow-wrap: anywhere; }
  .lt-teams-dlg__text { color: var(--cs-text-2); font-size: 15px; }
  .lt-teams-dlg__error { color: var(--cs-red-600); font-size: 15px; font-weight: 700; }
  .lt-teams-dlg__actions { display: flex; flex-wrap: wrap; justify-content: flex-end; gap: 12px; padding-block-end: var(--cs-shadow-depth); }
  @media (max-width: 639px) {
    .lt-teams-dlg__form { padding: 18px 16px; }
    .lt-teams-dlg__actions > * { flex: 1 1 auto; }
  }
}
</style>
