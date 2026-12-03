<script setup lang="ts">
/**
 * 「指定誰坐這裡」：從名單選一位學生坐這個座位，預設勾「固定在這個座位」。鍵盤與觸控都能用（拖放的替代做法）。
 * 原本坐這裡的人換到對方原來的座位；對方原本沒有座位時，他就變成沒有座位（use-seats.ts 的 seatChosen）
 */
import { computed, ref, useId, useTemplateRef } from 'vue'
import { useI18n } from '../../i18n'
import SeatsDialog from './SeatsDialog.vue'
import type { SeatsStore } from './use-seats'

const props = defineProps<{ store: SeatsStore }>()
const { t, locale } = useI18n()
const dlg = useTemplateRef<InstanceType<typeof SeatsDialog>>('dlg')
const seat = ref(0)
const choice = ref('')
const pin = ref(true)
const selId = useId()

const title = computed(() => t('chooser.title', { where: props.store.at(seat.value) }))
const options = computed(() => {
  const s = props.store.state.value
  const pinned = props.store.pinnedSet.value
  const collator = new Intl.Collator(locale)
  return s.students
    .map((st) => {
      const name = props.store.nameOf(st.id)
      const at = s.seats.indexOf(st.id)
      const label = at < 0 ? t('chooser.optionNone', { name })
        : t(pinned.has(st.id) ? 'chooser.optionPinned' : 'chooser.option', { name, where: props.store.at(at) })
      return { id: st.id, name, label }
    })
    .sort((a, b) => collator.compare(a.name, b.name))
})

function open(i: number) {
  const s = props.store.state.value
  seat.value = i
  choice.value = s.seats[i] ?? s.students[0]?.id ?? ''
  pin.value = true
  void dlg.value?.open()
}
function apply(close: () => void) {
  const id = choice.value
  const i = seat.value
  close()
  if (id) props.store.seatChosen(id, i, pin.value)
}
defineExpose({ open })
</script>

<template>
  <SeatsDialog ref="dlg" :title="title">
    <div class="lt-field">
      <label class="lt-label" :for="selId">{{ t('chooser.student') }}</label>
      <select :id="selId" v-model="choice" class="lt-select" autofocus>
        <option v-for="o in options" :key="o.id" :value="o.id">{{ o.label }}</option>
      </select>
    </div>
    <label class="lt-check">
      <input v-model="pin" type="checkbox">
      <span>{{ t('chooser.pin') }}</span>
    </label>
    <p class="lt-seats-hint">{{ t('chooser.hint') }}</p>
    <template #actions="{ close }">
      <button type="button" class="b3d-lite" @click="close()">{{ t('chooser.cancel') }}</button>
      <button type="button" class="b3d" @click="apply(close)">{{ t('chooser.apply') }}</button>
    </template>
  </SeatsDialog>
</template>
