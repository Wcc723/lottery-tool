<script setup lang="ts">
/**
 * 目前這個獎的得獎者（含不在場的），放在「開獎順序」目前那一列的下面（HostOrder）。站長 2026-12-03 拿掉了另外的「得獎者」框框，
 * 這裡只留不在場重抽要用的東西：名字、顯示的欄（部門…）、不在場與重抽的標記。
 * 每位旁邊「不在場，重抽」打開行內選單：放回名單（預設，照設定的 absentExcluded）或不放回，再按「重抽一位」。
 * 每次打開都從預設開始，不記上一次選的：不放回選錯，那個人整場抽不到，畫面看不出來；放回選錯，頂多再抽到他，再重抽就好（2026-12-27）。
 * 不在場的紀錄留著（劃掉、標「不在場」），匯出的 CSV 也有。Esc 關掉選單、焦點回到那顆按鈕。
 * recs 由 HostOrder 給：揭曉動畫還沒停的那幾筆已經拿掉，名字不會比動畫早出現。
 */
import { nextTick, ref, useTemplateRef, watch } from 'vue'
import * as draw from '../../lib/draw.mjs'
import type { DrawEvent, DrawRecord } from '../../lib/draw.mjs'
import { absentNoteKey } from './reel.mjs'
import { useHostText } from './use-host-text'

const props = defineProps<{
  event: DrawEvent
  /** 目前這個獎的紀錄（照時間，含不在場的） */
  recs: readonly DrawRecord[]
  /** 揭曉中：按鈕不理 */
  busy: boolean
}>()
const openId = defineModel<string | null>('openId', { default: null })
const emit = defineEmits<{ absent: [payload: { id: string; putBack: boolean }] }>()

const { t } = useHostText()
const listEl = useTemplateRef<HTMLElement>('list')
/** 現在打開的這份選單選了什麼：true 放回名單、false 不放回；還沒選（null）照設定。關掉就不算數 */
const choice = ref<boolean | null>(null)

const putBack = () => choice.value ?? !props.event.options.absentExcluded
const extra = (r: DrawRecord) => draw.extraText(props.event, r)
const name = (r: DrawRecord) => draw.nameText(props.event, r)
const menuId = (r: DrawRecord) => `lt-host-absent-${r.id}`

function focusIn(sel: string) {
  nextTick(() => listEl.value?.querySelector<HTMLElement>(sel)?.focus({ preventScroll: false }))
}
function toggle(r: DrawRecord) {
  if (props.busy) return
  // 值由外層給：寫進 openId 之後同一輪讀到的還是舊值，要用自己算好的 next
  const next = openId.value === r.id ? null : r.id
  openId.value = next
  if (next) focusIn(`#${menuId(r)} input:checked`)
  else focusIn(`[data-lt-absent="${r.id}"]`)
}
function cancel(id: string) {
  openId.value = null
  focusIn(`[data-lt-absent="${id}"]`)
}
function redraw(r: DrawRecord) {
  if (props.busy) return
  emit('absent', { id: r.id, putBack: putBack() })
}

/** 新的得獎者出現時捲到清單最下面（桌機的清單有最大高度） */
let lastLen = props.recs.length
watch(() => props.recs.length, (len) => {
  if (len > lastLen) nextTick(() => { const el = listEl.value; if (el) el.scrollTop = el.scrollHeight })
  lastLen = len
})
/** 換一份選單、關掉、換獎、撤銷：都從頭選 */
watch(() => [openId.value, draw.current(props.event)?.id], () => { choice.value = null }, { flush: 'sync' })
</script>

<template>
  <ol ref="list" class="lt-host__winlist">
    <template v-for="r in recs" :key="r.id">
      <li v-if="r.status === 'absent'" class="lt-host__win is-absent">
        <div class="lt-host__win-text">
          <span class="lt-host__win-line">
            <s class="lt-host__win-name">{{ name(r) }}</s>
            <span v-if="extra(r)" class="lt-host__win-extra">{{ extra(r) }}</span>
            <span class="lt-host__badge lt-host__badge--red">{{ t('host.winners.absent') }}</span>
          </span>
          <span class="lt-host__win-note">{{ t(`host.winners.note.${absentNoteKey(r)}`) }}</span>
        </div>
      </li>
      <li v-else :class="['lt-host__win', openId === r.id && 'is-open']">
        <div class="lt-host__win-row">
          <div class="lt-host__win-text">
            <span class="lt-host__win-line">
              <span class="lt-host__win-name">{{ name(r) }}</span>
              <span v-if="extra(r)" class="lt-host__win-extra">{{ extra(r) }}</span>
              <span v-if="r.replaces" class="lt-host__badge lt-host__badge--blue">{{ t('host.winners.redrawn') }}</span>
            </span>
          </div>
          <button
            type="button"
            :class="['lt-host__absent-btn', openId === r.id && 'is-open']"
            :data-lt-absent="r.id"
            :aria-expanded="openId === r.id"
            :aria-controls="openId === r.id ? menuId(r) : undefined"
            :aria-label="t('host.winners.absentBtnLabel', { name: name(r) })"
            :aria-disabled="busy || undefined"
            @click="toggle(r)"
          >{{ t('host.winners.absentBtn') }}</button>
        </div>
        <div
          v-if="openId === r.id"
          :id="menuId(r)"
          class="lt-host__absent-menu"
          role="group"
          :aria-labelledby="`${menuId(r)}-t`"
          @keydown.esc.stop.prevent="cancel(r.id)"
        >
          <span :id="`${menuId(r)}-t`" class="lt-host__absent-title">{{ t('host.winners.menuTitle', { name: name(r) }) }}</span>
          <label class="lt-host__choice">
            <input type="radio" :name="`${menuId(r)}-back`" :checked="putBack()" @change="choice = true">
            <span class="lt-host__choice-text"><span class="lt-host__choice-title">{{ t('host.winners.putBack') }}</span><span class="lt-host__choice-desc">{{ t('host.winners.putBackHint') }}</span></span>
          </label>
          <label class="lt-host__choice">
            <input type="radio" :name="`${menuId(r)}-back`" :checked="!putBack()" @change="choice = false">
            <span class="lt-host__choice-text"><span class="lt-host__choice-title">{{ t('host.winners.keepOut') }}</span><span class="lt-host__choice-desc">{{ t('host.winners.keepOutHint') }}</span></span>
          </label>
          <div class="lt-host__absent-actions">
            <button type="button" class="b3d lt-btn-sm" :aria-disabled="busy || undefined" @click="redraw(r)">{{ t('host.winners.redraw') }}</button>
            <button type="button" class="lt-host__textbtn" @click="cancel(r.id)">{{ t('host.winners.cancel') }}</button>
          </div>
        </div>
      </li>
    </template>
  </ol>
</template>
