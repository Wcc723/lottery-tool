<script setup lang="ts">
/**
 * 左右兩排的名冊（編號、姓名、編號、姓名）：右邊那欄姓名算不算。抽獎名單、分組、座位表共用（判斷在 lib/names.mjs 的 sides）。
 *   - 右邊先不收，用問的（sides.ask），列出右邊前三個名字，按鈕寫答完會變成幾個人。還沒回答不能開始：呼叫端先看 sides.ask，要問就呼叫 focus()
 *   - 回答過了：留一行寫現在怎麼算，可以改
 */
import { nextTick, ref, useId, useTemplateRef, watch } from 'vue'
import { useI18n } from '../i18n'
import type { ParseResult } from '../lib/names.mjs'
import { whoText } from '../lib/sides-text.mjs'

const props = defineProps<{ sides: ParseResult['sides']; /** 現在名單有幾人（右邊還沒算） */ count: number }>()
const emit = defineEmits<{ choose: [sides: 'all' | 'first'] }>()
const { t } = useI18n()
const box = useTemplateRef<HTMLElement>('box')
const line = useTemplateRef<HTMLElement>('line')
const askId = useId()
const whoId = useId()
/** 還沒回答就按了開始 */
const blocked = ref(false)
watch(() => props.sides?.ask, () => { blocked.value = false })
/** 回答之後問題收起來，焦點留在原地（換成那一行的按鈕），不會掉到頁首 */
async function choose(next: 'all' | 'first') {
  emit('choose', next)
  await nextTick()
  line.value?.querySelector('button')?.focus({ preventScroll: true })
}
/** 帶到問題這裡。焦點放在整個框，不放在按鈕上：連按 Enter 不會替主辦人回答 */
async function focus() {
  blocked.value = true
  await nextTick()
  box.value?.scrollIntoView({ block: 'center' })
  box.value?.focus({ preventScroll: true })
}
defineExpose({ focus })
</script>

<template>
  <div v-if="sides?.ask" ref="box" class="lt-note lt-note--warn lt-sides-ask" role="group" tabindex="-1" :aria-labelledby="askId" :aria-describedby="whoId">
    <p :id="askId" class="lt-sides-ask__q">{{ t('tool.sides.ask') }}</p>
    <p :id="whoId">{{ whoText(t, sides.who, sides.more) }}</p>
    <p v-if="blocked" class="lt-sides-ask__must" role="alert">{{ t('tool.sides.must') }}</p>
    <div class="lt-sides-ask__btns">
      <button type="button" class="b3d-lite lt-btn-sm" data-sides="all" @click="choose('all')">{{ t('tool.sides.add', { n: count + sides.more }) }}</button>
      <button type="button" class="b3d-lite lt-btn-sm" data-sides="first" @click="choose('first')">{{ t('tool.sides.skip', { n: count }) }}</button>
    </div>
  </div>
  <p v-else-if="sides" ref="line" class="lt-sides">
    <span>{{ sides.on ? t('tool.sides.on', { n: sides.n }) : t('tool.sides.off') }}</span>
    <button type="button" class="lt-sides__btn" :data-sides="sides.on ? 'first' : 'all'" @click="choose(sides.on ? 'first' : 'all')">{{ sides.on ? t('tool.sides.first') : t('tool.sides.addAgain') }}</button>
  </p>
</template>

<style>
@layer cs.components {
  .lt-sides { display: flex; flex-wrap: wrap; align-items: center; gap: 0 10px; margin-block: -8px; color: var(--cs-text-2); font-size: 14px; }
  .lt-sides__btn { min-block-size: 44px; padding: 0 6px; border: 0; background: none; color: var(--cs-link, inherit); font: inherit; font-weight: 600; text-decoration: underline; text-underline-offset: 3px; cursor: pointer; }
  .lt-sides-ask { display: grid; gap: 6px; overflow-wrap: anywhere; }
  .lt-sides-ask__q { font-size: 16px; font-weight: 700; }
  .lt-sides-ask__must { font-weight: 600; }
  .lt-sides-ask__btns { display: flex; flex-wrap: wrap; gap: 10px 12px; margin-block-start: 6px; padding-block-end: var(--cs-shadow-depth); }
}
</style>
