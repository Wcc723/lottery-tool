<script setup lang="ts">
/**
 * 項目（桌機是轉盤右邊那一欄，手機在轉盤下面；站長 2026-12-03「排版改用兩欄，可以點擊彈出視窗修改項目」）。
 *   - 精簡列表：每列是一個按鈕，顏色、名稱、權重與庫存的小標示（權重不是 1、有設庫存才出現），有項目設了權重時加上機率
 *   - 點一列打開 WheelItemDialog 改名稱、顏色、權重、庫存或刪除；「新增」也用同一個對話框；「貼上清單」一次加很多個
 *   - 拿掉的項目可以放回；「抽中自動移除」開關；清空項目要確認（貼上、清空的對話框在 WheelTool：emit）
 *   - 轉動中全部不能改（扇區不能在動畫底下變）
 *   - 一個項目都沒有時（一打開、清空項目、清除進度之後）：站長 2026-12-10「如果是空的時候，新增按鈕再明顯一點」，
 *     項目欄直接是一個大輸入框（貼上或打字，一律權重 1，use-wheel.ts 的 quickAdd）、「加入轉盤」與「一個一個新增」兩顆大按鈕，
 *     下面可以拖放或選 CSV、TXT 檔（讀進輸入框，焦點回到輸入框）。標題列的「貼上清單」「新增」這時不出現。加進去之後焦點到轉盤中間的「轉」。
 *     不用 <form>：SSR 就畫出來，hydration 前按到也不會送出整頁；Ctrl 或 ⌘ 加 Enter 也能加入。項目又變空時，上次打的字與錯誤不留
 * 對話框關掉後焦點回到那一列；刪掉了就到同一個位置的下一列，沒有了回「新增」
 */
import { computed, nextTick, ref, useId, useTemplateRef, watch } from 'vue'
import { useI18n } from '../../i18n'
import { useWheel } from './use-wheel'
import { MAX_ITEMS, weightOf } from './wheel.mjs'
import type { WheelItem } from './wheel.mjs'
import { tone } from '../../lib/palette.mjs'
import { MASCOT } from '../../components/brand.mjs'
import TextDropZone from '../../components/TextDropZone.vue'
import SidesNote from '../../components/SidesNote.vue'
import WheelIcon from './WheelIcon.vue'
import WheelItemDialog from './WheelItemDialog.vue'
import type { ItemDialogResult } from './WheelItemDialog.vue'

const emit = defineEmits<{ paste: []; clear: [] }>()
const { t } = useI18n()
const w = useWheel()
const root = ref<HTMLElement | null>(null)
const dialog = useTemplateRef<InstanceType<typeof WheelItemDialog>>('dialog')
const uid = useId()
const ids = { h: `${uid}-h`, sw: `${uid}-sw`, quick: `${uid}-quick`, quickHint: `${uid}-quick-hint`, quickErr: `${uid}-quick-err` }
const quickText = ref('')
const quickError = ref('')

const shown = computed(() => w.state.items.filter((it) => !it.out))
const removed = computed(() => w.state.items.filter((it) => it.out))
const busy = computed(() => w.spinning.value)
const soldOut = (it: WheelItem) => it.stock != null && it.stock <= 0
const named = (it: WheelItem) => it.name.trim() !== ''

const rowButtons = () => Array.from(root.value?.querySelectorAll<HTMLElement>('[data-wheel-row]') ?? [])
const addButton = () => root.value?.querySelector<HTMLElement>('[data-wheel-add]') ?? null

function openItem(id: string | null) {
  if (busy.value) return
  dialog.value?.open(id)
}

/** 對話框關掉之後：焦點回到那一列（新增的話回「新增」），刪掉了就到同一個位置 */
async function onDone(r: ItemDialogResult) {
  await nextTick()
  if (r.action === 'deleted') {
    const rows = rowButtons()
    ;(rows[Math.min(r.index, rows.length - 1)] ?? addButton())?.focus()
    return
  }
  const row = r.id ? root.value?.querySelector<HTMLElement>(`[data-wheel-row="${CSS.escape(r.id)}"]`) : null
  ;(row ?? addButton())?.focus()
}

/** 大輸入框登記給 use-wheel（沒有項目時按「轉」，焦點跳過來） */
function setQuickField(el: unknown) {
  w.quickField.value = el instanceof HTMLElement ? el : null
}
/** 「加入轉盤」：照貼上清單的規則加進來，焦點到轉盤中間的「轉」 */
async function submitQuick() {
  const r = w.quickAdd(quickText.value)
  if (!r.ok) {
    if (r.reason === 'busy') return
    quickError.value = r.reason === 'tooMany' ? t('dialogs.paste.tooMany', { max: MAX_ITEMS, n: r.count }) : t('dialogs.paste.empty')
    w.quickField.value?.focus()
    return
  }
  quickText.value = ''
  quickError.value = ''
  await nextTick()
  root.value?.closest('.lt-wheel')?.querySelector<HTMLElement>('.lt-wheel__main [data-wheel-spin]')?.focus()
}
async function onQuickFile(text: string) {
  quickText.value = text
  quickError.value = ''
  await nextTick()
  w.quickField.value?.focus()
}
// 加進去之後（不管從哪裡加的）大輸入框收起來：上次打的字與錯誤清掉，下次空了再出現時是乾淨的
watch(() => w.state.items.length, (n) => {
  if (n) {
    quickText.value = ''
    quickError.value = ''
  }
})

function setSidesNote(el: unknown) {
  w.sidesNote.value = el as { focus: () => void } | null
}
async function onSides(sides: 'all' | 'first') {
  w.answerSides(sides)
  await nextTick()
  if (!w.askSides.value) addButton()?.focus()
}
/** 按完那一列就收起來了：焦點到「新增」 */
async function everyCell() {
  w.useEveryCell()
  await nextTick()
  if (!w.oneColumnOn.value) addButton()?.focus() // 超過上限沒換成：留在原地，上面有提醒
}
async function restore(id: string) {
  w.restore(id)
  await nextTick()
  addButton()?.focus()
}
async function restoreAll() {
  w.restoreAll()
  await nextTick()
  addButton()?.focus()
}
</script>

<template>
  <section ref="root" class="lt-wheel-items" :aria-labelledby="ids.h">
    <div class="lt-wheel-head">
      <h2 :id="ids.h" class="lt-wheel-head__title">{{ t('items.h2') }}</h2>
      <span class="lt-wheel-head__count" data-wheel-count>{{ w.itemsSummary.value }}</span>
      <div v-if="w.state.items.length" class="lt-wheel-head__actions">
        <button type="button" class="lt-wheel-textbtn" :disabled="busy" data-wheel-paste @click="emit('paste')">
          <WheelIcon name="clipboard" :size="16" />{{ t('items.paste') }}
        </button>
        <button type="button" class="b3d-lite lt-btn-sm lt-wheel-items__add" aria-haspopup="dialog" :disabled="busy" data-wheel-add @click="openItem(null)">
          <WheelIcon name="plus" :size="16" />{{ t('items.add') }}
        </button>
      </div>
    </div>

    <div v-if="w.oneColumnOn.value" class="lt-wheel-items__note" data-wheel-onecol>
      <p>{{ t('items.oneColumn.note') }}</p>
      <button type="button" class="lt-wheel-textbtn" data-wheel-everycell @click="everyCell">{{ t('items.oneColumn.all') }}</button>
    </div>
    <SidesNote v-if="w.askSides.value" :ref="setSidesNote" :sides="w.askSides.value" :count="w.state.items.length" @choose="onSides" />

    <ul v-if="shown.length" class="lt-wheel-items__list" :aria-labelledby="ids.h">
      <li v-for="it in shown" :key="it.id">
        <button
          type="button"
          :class="['lt-wheel-items__row', soldOut(it) && 'is-soldout']"
          aria-haspopup="dialog"
          :disabled="busy"
          :data-wheel-row="it.id"
          @click="openItem(it.id)"
        >
          <span :class="['lt-wheel-items__dot', soldOut(it) && 'is-empty']" :style="{ '--lt-dot': tone(it.color).base }" aria-hidden="true" />
          <span :class="['lt-wheel-items__name', !named(it) && 'is-untitled']">{{ w.displayName(it) }}</span>
          <span v-if="weightOf(it) !== 1" class="lt-wheel-items__tag" data-wheel-weight>{{ t('items.weightTag', { n: weightOf(it) }) }}</span>
          <span v-if="it.stock != null" :class="['lt-wheel-items__tag', 'lt-wheel-items__tag--stock', soldOut(it) && 'is-soldout']" data-wheel-stock>
            {{ soldOut(it) ? t('items.soldOut') : t('items.left', { n: it.stock }) }}
          </span>
          <span v-if="w.weighted.value" class="lt-wheel-items__pct" data-wheel-pct>{{ w.pctText(it.id) }}</span>
          <WheelIcon class="lt-wheel-items__edit" name="edit" :size="16" />
        </button>
      </li>
    </ul>

    <div v-if="!w.state.items.length" class="lt-wheel-quick" data-wheel-empty>
      <div class="lt-wheel-quick__head">
        <img :src="MASCOT.think.src" alt="" width="56" height="56">
        <p class="lt-wheel-quick__title">{{ t('items.emptyTitle') }}</p>
      </div>
      <div class="lt-field">
        <label class="lt-label" :for="ids.quick">{{ t('items.quick.label') }}</label>
        <textarea
          :id="ids.quick"
          :ref="setQuickField"
          v-model="quickText"
          class="lt-textarea lt-wheel-quick__input"
          rows="6"
          spellcheck="false"
          :placeholder="t('items.quick.placeholder')"
          :disabled="busy"
          :aria-invalid="quickError ? 'true' : undefined"
          :aria-describedby="quickError ? `${ids.quickHint} ${ids.quickErr}` : ids.quickHint"
          data-wheel-quick
          @input="quickError = ''"
          @keydown.enter.ctrl.prevent="submitQuick"
          @keydown.enter.meta.prevent="submitQuick"
        />
        <span :id="ids.quickHint" class="lt-wheel-quick__hint">{{ t('items.quick.hint') }}</span>
      </div>
      <p v-if="quickError" :id="ids.quickErr" class="lt-wheel-quick__error" role="alert">{{ quickError }}</p>
      <div class="lt-wheel-quick__actions">
        <button type="button" class="b3d lt-wheel-quick__btn" :disabled="busy" data-wheel-quick-submit @click="submitQuick">
          <WheelIcon name="check" :size="18" />{{ t('items.quick.submit') }}
        </button>
        <button type="button" class="b3d-lite lt-wheel-quick__btn" aria-haspopup="dialog" :disabled="busy" data-wheel-add @click="openItem(null)">
          <WheelIcon name="plus" :size="18" />{{ t('items.quick.addOne') }}
        </button>
      </div>
      <TextDropZone compact @text="onQuickFile" />
    </div>

    <div v-if="removed.length" class="lt-wheel-items__removed" data-wheel-removed>
      <div class="lt-wheel-items__removed-head">
        <span class="lt-wheel-items__removed-title">{{ t('items.removed.title', { n: removed.length }) }}</span>
        <button type="button" class="lt-wheel-textbtn" :disabled="busy" data-wheel-restore-all @click="restoreAll">
          <WheelIcon name="undo" :size="16" />{{ t('items.removed.restoreAll') }}
        </button>
      </div>
      <ul class="lt-wheel-items__chips" :aria-label="t('items.removed.listLabel')">
        <li v-for="it in removed" :key="it.id">
          <button
            type="button"
            class="lt-wheel-items__chip"
            :disabled="busy"
            :aria-label="t('items.removed.restoreLabel', { name: it.name.trim() || t('items.removed.noName') })"
            @click="restore(it.id)"
          >
            <span class="lt-wheel-items__chip-name">{{ it.name.trim() || t('items.removed.noName') }}</span>
            <span class="lt-wheel-items__chip-act" aria-hidden="true">{{ t('items.removed.restore') }}</span>
          </button>
        </li>
      </ul>
    </div>

    <div class="lt-wheel-items__panel">
      <div class="lt-wheel-opt">
        <div class="lt-wheel-opt__text">
          <span :id="ids.sw" class="lt-wheel-opt__title">{{ t('items.autoRemove') }}</span>
          <span :id="`${ids.sw}-d`" class="lt-wheel-opt__desc">{{ t('items.autoRemoveHint') }}</span>
        </div>
        <button
          type="button"
          class="lt-wheel-switch"
          role="switch"
          :aria-checked="w.state.options.autoRemove ? 'true' : 'false'"
          :aria-labelledby="ids.sw"
          :aria-describedby="`${ids.sw}-d`"
          :disabled="busy"
          data-wheel-autoremove
          @click="w.toggle('autoRemove')"
        >
          <span class="lt-wheel-switch__track" aria-hidden="true"><span class="lt-wheel-switch__knob" /></span>
        </button>
      </div>
    </div>

    <div v-if="w.state.items.length" class="lt-wheel-items__tools">
      <button type="button" class="lt-wheel-textbtn lt-wheel-textbtn--danger" :disabled="busy" data-wheel-clear-items @click="emit('clear')">
        <WheelIcon name="trash" :size="16" />{{ t('items.clear') }}
      </button>
    </div>

    <WheelItemDialog ref="dialog" @done="onDone" />
  </section>
</template>

<style>
@layer cs.components {
  .lt-wheel-items { display: flex; flex-direction: column; gap: 10px; min-inline-size: 0; }
  .lt-wheel-items .lt-wheel-items__add { gap: 6px; }

  /* 精簡列表：每列一個按鈕，太多時在框裡捲 */
  .lt-wheel-items__list {
    display: flex; flex-direction: column; gap: 4px; margin: 0; padding: 4px; list-style: none;
    max-block-size: 440px; overflow-y: auto; overscroll-behavior: contain;
    border: var(--cs-size-border) solid var(--cs-line); border-radius: var(--cs-radius-tile);
  }
  .lt-wheel-items__row {
    display: flex; align-items: center; gap: 8px; inline-size: 100%; min-block-size: var(--cs-size-tap); padding: 6px 10px;
    border: 0; border-radius: var(--cs-radius-input); background: transparent; color: var(--cs-text); text-align: start; cursor: pointer;
  }
  .lt-wheel-items__row:hover { background: var(--cs-section); }
  .lt-wheel-items__row:focus-visible { outline: none; box-shadow: inset 0 0 0 var(--cs-size-focus-ring) var(--cs-primary); }
  .lt-wheel-items__row:disabled { opacity: .6; cursor: not-allowed; }
  .lt-wheel-items__dot { flex: none; inline-size: 12px; block-size: 12px; border-radius: var(--cs-radius-pill); background: var(--lt-dot, var(--cs-gray-500)); }
  .lt-wheel-items__dot.is-empty { background: transparent; border: 2px dashed var(--cs-mute); }
  .lt-wheel-items__name { flex: 1 1 auto; min-inline-size: 0; font-size: 16px; font-weight: 700; overflow-wrap: anywhere; }
  .lt-wheel-items__name.is-untitled { color: var(--cs-text-2); font-weight: 500; }
  .lt-wheel-items__row.is-soldout .lt-wheel-items__name { color: var(--cs-text-2); text-decoration: line-through; }
  .lt-wheel-items__tag {
    flex: none; padding: 1px 8px; border-radius: var(--cs-radius-pill); background: var(--cs-soft); color: var(--cs-blue-800);
    font-size: 13px; font-weight: 700; white-space: nowrap;
  }
  .lt-wheel-items__tag--stock { background: var(--cs-yellow-50); color: var(--cs-yellow-800); }
  .lt-wheel-items__tag--stock.is-soldout { background: var(--cs-section); color: var(--cs-text-2); }
  .lt-wheel-items__pct { flex: none; min-inline-size: 3.5ch; color: var(--cs-text-2); font-family: var(--cs-font-mono); font-size: 13px; font-weight: 700; text-align: end; }
  .lt-wheel-items__edit { flex: none; color: var(--cs-mute); }
  .lt-wheel-items__row:hover .lt-wheel-items__edit, .lt-wheel-items__row:focus-visible .lt-wheel-items__edit { color: var(--cs-link); }

  /* 空的時候：大輸入框與兩顆大按鈕（站長 2026-12-10） */
  .lt-wheel-quick {
    display: flex; flex-direction: column; gap: 12px; padding: 16px;
    border: var(--cs-size-border) solid var(--cs-blue-200); border-radius: var(--cs-radius-tile); background: var(--cs-soft);
  }
  .lt-wheel-quick__head { display: flex; align-items: center; gap: 10px; }
  .lt-wheel-quick__head img { flex: none; inline-size: 56px; block-size: 56px; object-fit: contain; }
  .lt-wheel-quick__title { font-size: 18px; font-weight: 800; line-height: 1.4; }
  .lt-wheel-quick__input { background: var(--cs-bg); }
  .lt-wheel-quick__hint { color: var(--cs-text-2); font-size: 14px; line-height: 1.6; }
  .lt-wheel-quick__error { color: var(--cs-red-600); font-size: 15px; font-weight: 700; }
  .lt-wheel-quick__actions { display: flex; flex-wrap: wrap; gap: 12px; padding-block-end: var(--cs-shadow-depth); }
  .lt-wheel-quick .lt-wheel-quick__btn { flex: 1 1 auto; gap: 8px; }

  .lt-wheel-items__removed { display: flex; flex-direction: column; gap: 6px; padding: 10px 12px; border: var(--cs-size-border) dashed var(--cs-line-2); border-radius: var(--cs-radius-tile); }
  .lt-wheel-items__note {
    display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 4px 12px; margin-block-end: 8px; padding: 8px 14px;
    border-radius: var(--cs-radius-input); background: var(--cs-yellow-100); color: var(--cs-yellow-800); font-size: 15px; line-height: 1.6;
  }
  .lt-wheel-items__note p { margin: 0; flex: 1 1 14em; }
  .lt-wheel-items__note .lt-wheel-textbtn { margin-inline: -8px; }
  .lt-wheel-items__removed-head { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }
  .lt-wheel-items__removed-title { color: var(--cs-text-2); font-size: 14px; font-weight: 700; }
  .lt-wheel-items__chips { display: flex; flex-wrap: wrap; gap: 6px; margin: 0; padding: 0; list-style: none; }
  .lt-wheel-items__chip {
    display: inline-flex; align-items: center; gap: 8px; min-block-size: var(--cs-size-tap); padding: 0 14px;
    border: var(--cs-size-border) solid var(--cs-line); border-radius: var(--cs-radius-pill); background: var(--cs-section);
    color: var(--cs-text-2); font-size: 14px; font-weight: 700; cursor: pointer;
  }
  .lt-wheel-items__chip:hover { border-color: var(--cs-blue-200); }
  .lt-wheel-items__chip:disabled { opacity: .6; cursor: not-allowed; }
  .lt-wheel-items__chip-name { text-decoration: line-through; overflow-wrap: anywhere; }
  .lt-wheel-items__chip-act { color: var(--cs-link); }

  .lt-wheel-items__panel { display: flex; flex-direction: column; gap: 6px; padding: 12px 14px; border-radius: var(--cs-radius-tile); background: var(--cs-section); }
  .lt-wheel-items__tools { display: flex; flex-wrap: wrap; gap: 4px 8px; margin-inline-start: -8px; }
  @media (max-width: 767px) {
    .lt-wheel-items__list { max-block-size: 360px; }
  }
}
</style>
