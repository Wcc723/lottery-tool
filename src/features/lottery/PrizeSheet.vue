<script setup lang="ts">
/**
 * 手機的「編輯獎項」底部面板（MobileReady 設計稿）：名稱、顏色、開獎順序（往前、往後）、刪除、完成。
 * 用 <dialog>.showModal()：在 top layer，蓋得住底部的錨定廣告，外面整頁 inert。直接改 session.setup.prizes 裡的那一項；
 * 刪除交給 PrizeEditor（同一套確認框與提示）。關掉後焦點回到那一列的名稱鈕（closed 事件）
 */
import { computed, nextTick, ref, useId, useTemplateRef } from 'vue'
import { useI18n } from '../../i18n'
import { PALETTE_ORDER, toneStyle } from '../../lib/palette.mjs'
import { announce } from '../../composables/use-announce'
import { useSession } from './use-session'
import { reorder } from './setup.mjs'
import HomeIcon from './HomeIcon.vue'

const props = defineProps<{ remove: (id: string) => Promise<boolean> }>()
const emit = defineEmits<{ closed: [id: string] }>()
const { t } = useI18n()
const session = useSession()
const dialog = useTemplateRef<HTMLDialogElement>('dialog')
const nameInput = useTemplateRef<HTMLInputElement>('nameInput')
const swatchRow = useTemplateRef<HTMLDivElement>('swatchRow')
const id = ref<string | null>(null)
const ids = { title: useId(), name: useId(), color: useId() }

const index = computed(() => session.setup.prizes.findIndex((p) => p.id === id.value))
const prize = computed(() => (index.value >= 0 ? session.setup.prizes[index.value] : null))
const total = computed(() => session.setup.prizes.length)
const label = computed(() => prize.value?.name.trim() || t('session.prize.untitled'))

async function open(pid: string, isNew = false) {
  id.value = pid
  await nextTick()
  const d = dialog.value
  if (!d || !prize.value) return
  if (!d.open) d.showModal()
  if (isNew) {
    nameInput.value?.focus()
    nameInput.value?.select()
  }
}
const close = () => dialog.value?.close()
function onClose() {
  const pid = id.value
  id.value = null
  if (pid) emit('closed', pid)
}
/** 點到面板外面的灰底：關掉 */
function onDialogClick(e: MouseEvent) {
  if (e.target === dialog.value) close()
}

function onName(e: Event) {
  if (prize.value) prize.value.name = (e.target as HTMLInputElement).value
}
function onNameDone() {
  if (prize.value) prize.value.name = prize.value.name.trim()
}

async function pick(key: string, focus = false) {
  if (!prize.value) return
  prize.value.color = key
  if (!focus) return
  await nextTick()
  swatchRow.value?.querySelector<HTMLButtonElement>(`[data-key="${key}"]`)?.focus()
}
function onSwatchKey(e: KeyboardEvent, key: string) {
  const k = ['ArrowRight', 'ArrowDown', 'ArrowLeft', 'ArrowUp'].indexOf(e.key)
  if (k < 0) return
  e.preventDefault()
  const n = PALETTE_ORDER.length
  const cur = PALETTE_ORDER.indexOf(key as (typeof PALETTE_ORDER)[number])
  void pick(PALETTE_ORDER[(cur + (k < 2 ? 1 : n - 1)) % n], true)
}

function move(delta: number) {
  const i = index.value
  const j = i + delta
  if (i < 0 || j < 0 || j >= total.value) return
  session.setup.prizes = reorder(session.setup.prizes, i, j)
  announce(t('prizes.live.moved', { name: label.value, n: j + 1 }))
}
async function onDelete() {
  if (!id.value) return
  if (await props.remove(id.value)) close()
}

defineExpose({ open, close })
</script>

<template>
  <dialog ref="dialog" class="lt-sheet" :aria-labelledby="ids.title" @close="onClose" @click="onDialogClick">
    <div v-if="prize" class="lt-sheet__inner" :style="toneStyle(prize.color)">
      <div class="lt-sheet__head">
        <span class="lt-dot lt-dot--xl" aria-hidden="true" />
        <div class="lt-sheet__titles">
          <h2 :id="ids.title" class="lt-sheet__title">{{ t('prizes.sheet.title') }}</h2>
          <p class="lt-sheet__sub">{{ t('prizes.sheet.position', { n: index + 1, total }) }}</p>
        </div>
      </div>
      <div class="lt-field">
        <label class="lt-label" :for="ids.name">{{ t('prizes.sheet.name') }}</label>
        <input
          :id="ids.name"
          ref="nameInput"
          class="lt-input lt-sheet__name"
          type="text"
          autocomplete="off"
          :value="prize.name"
          :placeholder="t('prizes.namePlaceholder')"
          @input="onName"
          @change="onNameDone"
        >
      </div>
      <div class="lt-field">
        <span :id="ids.color" class="lt-label">{{ t('prizes.sheet.color') }}</span>
        <div ref="swatchRow" class="lt-sheet__swatches" role="radiogroup" :aria-labelledby="ids.color">
          <button
            v-for="key in PALETTE_ORDER"
            :key="key"
            type="button"
            role="radio"
            class="lt-swatch"
            :style="toneStyle(key)"
            :data-key="key"
            :aria-checked="prize.color === key ? 'true' : 'false'"
            :aria-label="t(`prizes.colors.${key}`)"
            :tabindex="prize.color === key ? 0 : -1"
            @click="pick(key)"
            @keydown="onSwatchKey($event, key)"
          >
            <HomeIcon v-if="prize.color === key" name="check" :size="20" />
          </button>
        </div>
      </div>
      <div class="lt-sheet__order">
        <span class="lt-sheet__order-label">{{ t('prizes.sheet.order') }}</span>
        <button type="button" class="b3d-lite lt-btn-sm" :disabled="index <= 0" @click="move(-1)">
          <HomeIcon name="arrow-up" :size="16" />{{ t('prizes.sheet.up') }}
        </button>
        <button type="button" class="b3d-lite lt-btn-sm" :disabled="index >= total - 1" @click="move(1)">
          <HomeIcon name="arrow-down" :size="16" />{{ t('prizes.sheet.down') }}
        </button>
      </div>
      <div class="lt-sheet__actions">
        <button type="button" class="lt-textbtn lt-textbtn--danger" @click="onDelete">
          <HomeIcon name="trash" />{{ t('prizes.sheet.delete') }}
        </button>
        <button type="button" class="b3d lt-sheet__done" @click="close">{{ t('prizes.sheet.done') }}</button>
      </div>
    </div>
  </dialog>
</template>

<style>
@layer cs.components {
  .lt-sheet {
    inline-size: 100%; max-inline-size: 560px; margin: auto auto 0; padding: 0; border: 0;
    border-radius: var(--cs-radius-card) var(--cs-radius-card) 0 0; background: var(--cs-bg); color: var(--cs-text);
    box-shadow: 0 -8px 32px rgb(3 22 51 / .2);
  }
  .lt-sheet::backdrop { background: rgb(3 22 51 / .45); }
  .lt-sheet__inner { display: flex; flex-direction: column; gap: 16px; padding: 20px 16px calc(16px + env(safe-area-inset-bottom)); }
  .lt-sheet__head { display: flex; align-items: center; gap: 12px; }
  .lt-sheet__title { font-size: 19px; line-height: 1.4; }
  .lt-sheet__sub { color: var(--cs-text-2); font-size: 14px; }
  .lt-sheet__name { font-weight: 700; }
  .lt-sheet__swatches { display: flex; flex-wrap: wrap; gap: 10px; }
  .lt-swatch {
    display: inline-flex; align-items: center; justify-content: center; inline-size: 44px; block-size: 44px; padding: 0; border: 0;
    border-radius: 50%; background: var(--lt-tone); color: var(--lt-tone-ink); box-shadow: inset 0 0 0 2px rgb(0 0 0 / .08); cursor: pointer;
  }
  .lt-swatch[aria-checked='true'] { box-shadow: 0 0 0 3px var(--cs-bg), 0 0 0 5px var(--cs-text); }
  .lt-sheet__order { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; padding-block-end: var(--cs-shadow-depth); }
  .lt-sheet__order-label { margin-inline-end: auto; color: var(--cs-text-2); font-size: 14px; font-weight: 700; }
  .lt-sheet__actions { display: flex; align-items: center; justify-content: space-between; gap: 12px; padding-block-end: var(--cs-shadow-depth); }
  .lt-sheet__done { min-block-size: 52px; padding-inline: 32px; font-size: 17px; }
}
</style>
