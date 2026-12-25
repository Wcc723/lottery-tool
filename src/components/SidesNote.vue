<script setup lang="ts">
/**
 * 左右兩排的名冊（編號、姓名、編號、姓名）：說明每一欄姓名算進來了沒，按一下改回來。抽獎名單、分組、座位表共用。
 * 有一模一樣的姓名欄名、旁邊的欄名也重複時預設都收；沒有欄名的、第二個姓名看起來是主管或眷屬的，只提醒、不自動收（lib/names.mjs 的 sides）
 */
import { computed } from 'vue'
import { useI18n } from '../i18n'
import type { ParseResult } from '../lib/names.mjs'

const props = defineProps<{ sides: ParseResult['sides'] }>()
const emit = defineEmits<{ choose: [sides: 'auto' | 'all' | 'first'] }>()
const { t } = useI18n()
const view = computed(() => {
  const s = props.sides
  if (!s) return null
  if (s.on) return { warn: false, text: t('tool.sides.on', { n: s.n }), button: t('tool.sides.first'), next: 'first' as const }
  return s.guess
    ? { warn: true, text: t('tool.sides.guess'), button: t('tool.sides.add'), next: 'all' as const }
    : { warn: true, text: t('tool.sides.off'), button: t('tool.sides.all'), next: 'auto' as const }
})
</script>

<template>
  <p v-if="view" class="lt-sides" :class="{ 'lt-sides--warn': view.warn }">
    <span>{{ view.text }}</span>
    <button type="button" class="lt-sides__btn" @click="emit('choose', view.next)">{{ view.button }}</button>
  </p>
</template>

<style>
@layer cs.components {
  .lt-sides { display: flex; flex-wrap: wrap; align-items: center; gap: 0 10px; margin-block: -8px; color: var(--cs-text-2); font-size: 14px; }
  .lt-sides--warn { color: var(--cs-text); font-weight: 600; }
  .lt-sides__btn { min-block-size: 44px; padding: 0 6px; border: 0; background: none; color: var(--cs-link, inherit); font: inherit; font-weight: 600; text-decoration: underline; text-underline-offset: 3px; cursor: pointer; }
}
</style>
