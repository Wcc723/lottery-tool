<script setup lang="ts">
/**
 * 排數、每排幾位（Rows、Columns）的加減欄：減鈕、輸入框、加鈕。
 *   - 輸入框收全形數字（type="text" 加 inputmode="numeric"，type="number" 會把全形數字當空的）
 *   - 打字時停 0.7 秒才套用，「12」不會先變成 1 排；離開或按 Enter 馬上套用，不合法就回到原本的數字
 *   - 上下鍵加減一；到頭的按鈕用 aria-disabled，不用 disabled，焦點不會掉
 */
import { computed, onBeforeUnmount, ref, useId, watch } from 'vue'
import { clampDim, validDim } from './seats.mjs'
import SeatsIcon from './SeatsIcon.vue'

const props = defineProps<{ label: string; value: number; max: number; lessLabel: string; moreLabel: string }>()
const emit = defineEmits<{ set: [n: number] }>()
const id = useId()
const text = ref(String(props.value))
const editing = ref(false)
let timer: ReturnType<typeof setTimeout> | undefined

const atMin = computed(() => props.value <= 1)
const atMax = computed(() => props.value >= props.max)
watch(() => props.value, (v) => { if (!editing.value) text.value = String(v) })

function step(d: number) {
  const n = props.value + d
  if (n < 1 || n > props.max) return
  clearTimeout(timer)
  emit('set', n)
}
function onInput(e: Event) {
  text.value = (e.target as HTMLInputElement).value
  clearTimeout(timer)
  if (!validDim(text.value, props.max)) return
  timer = setTimeout(() => {
    if (validDim(text.value, props.max)) emit('set', clampDim(text.value, props.max, props.value))
  }, 700)
}
function commit() {
  clearTimeout(timer)
  const n = clampDim(text.value, props.max, props.value)
  if (n !== props.value) emit('set', n)
  text.value = String(n)
}
function onKey(e: KeyboardEvent) {
  if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
    e.preventDefault()
    step(e.key === 'ArrowUp' ? 1 : -1)
    text.value = String(Math.max(1, Math.min(props.max, props.value + (e.key === 'ArrowUp' ? 1 : -1))))
  } else if (e.key === 'Enter') {
    e.preventDefault()
    commit()
  }
}
onBeforeUnmount(() => clearTimeout(timer))
</script>

<template>
  <div class="lt-field lt-seats-dim">
    <label class="lt-label" :for="id">{{ label }}</label>
    <div class="lt-seats-dim__row">
      <button
        type="button"
        class="lt-seats-dim__btn"
        :aria-label="lessLabel"
        :aria-controls="id"
        :aria-disabled="atMin ? 'true' : undefined"
        @click="step(-1)"
      >
        <SeatsIcon name="minus" :size="16" />
      </button>
      <input
        :id="id"
        class="lt-seats-dim__input"
        type="text"
        inputmode="numeric"
        autocomplete="off"
        maxlength="3"
        :value="text"
        @input="onInput"
        @focus="editing = true"
        @blur="editing = false; commit()"
        @keydown="onKey"
      >
      <button
        type="button"
        class="lt-seats-dim__btn"
        :aria-label="moreLabel"
        :aria-controls="id"
        :aria-disabled="atMax ? 'true' : undefined"
        @click="step(1)"
      >
        <SeatsIcon name="plus" :size="16" />
      </button>
    </div>
  </div>
</template>

<style>
@layer cs.components {
  .lt-seats-dim__row { display: flex; align-items: center; gap: 6px; }
  .lt-seats-dim__btn {
    display: inline-flex; align-items: center; justify-content: center; inline-size: var(--cs-size-tap); block-size: var(--cs-size-tap); flex: none;
    border: var(--cs-size-border) solid var(--cs-line-2); border-radius: var(--cs-radius-input); background: var(--cs-bg); color: var(--cs-link); cursor: pointer;
  }
  .lt-seats-dim__btn:hover { background: var(--cs-soft); }
  .lt-seats-dim__btn[aria-disabled="true"] { background: var(--cs-section); border-color: var(--cs-line); color: var(--cs-gray-500); cursor: not-allowed; }
  .lt-seats-dim__input {
    inline-size: 60px; block-size: var(--cs-size-tap); padding: 0 4px;
    border: var(--cs-size-border) solid var(--cs-line-2); border-radius: var(--cs-radius-input); background: var(--cs-bg); color: var(--cs-text);
    font-family: var(--cs-font-mono); font-size: 19px; font-weight: 700; text-align: center;
  }
  .lt-seats-dim__input:hover { border-color: var(--cs-gray-400); }
  .lt-seats-dim__input:focus { border-color: var(--cs-primary); outline: none; box-shadow: 0 0 0 3px var(--cs-subtle); }
}
</style>
