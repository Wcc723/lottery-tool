<script setup lang="ts">
/**
 * 組卡（設計稿 TeamsZh、TeamsEn 的「分組結果」）：每組一張，頂端是組名與「只重分這一組」，下面是人，最下面是平均分那一欄的人數。
 * 結果區與投影共用（variant 'present' 字大一點）。名字一律當文字畫，不用 v-html。
 * fresh：整組剛分好，卡片依序淡入；flash 改了 seq 時那一張閃一下（只重分一組）。減少動態效果時都不播
 */
import { nextTick, useTemplateRef, watch } from 'vue'
import { toneStyle } from '../../lib/palette.mjs'
import { prefersReducedMotion } from '../../composables/use-reduced-motion'
import TeamsIcon from './TeamsIcon.vue'
import type { GroupCard } from './use-teams'

const props = withDefaults(defineProps<{
  cards: GroupCard[]
  redoTitle: string
  variant?: 'results' | 'present'
  fresh?: boolean
  flash?: { i: number; seq: number } | null
}>(), { variant: 'results', fresh: false, flash: null })
const emit = defineEmits<{ redo: [index: number] }>()
const root = useTemplateRef<HTMLElement>('root')

watch(() => props.flash?.seq, async () => {
  const f = props.flash
  if (!f || prefersReducedMotion()) return
  await nextTick()
  const el = root.value?.querySelector<HTMLElement>(`[data-card="${f.i}"]`)
  el?.animate?.([{ opacity: 0.35, transform: 'translateY(6px) scale(.98)' }, { opacity: 1, transform: 'none' }], { duration: 320, easing: 'ease-out' })
})
</script>

<template>
  <div ref="root" :class="['lt-teams-groups', `lt-teams-groups--${variant}`, fresh && 'is-new']">
    <article
      v-for="(c, i) in cards"
      :key="i"
      :data-card="i"
      class="lt-teams-gcard"
      :style="[toneStyle(c.tone), { '--lt-teams-i': String(i) }]"
    >
      <div class="lt-teams-gcard__head">
        <h3 class="lt-teams-gcard__name">{{ c.name }}</h3>
        <button type="button" class="lt-teams-gcard__redo" :aria-label="c.redoLabel" :title="redoTitle" :data-redo="i" @click="emit('redo', i)">
          <TeamsIcon name="refresh" :size="18" :stroke="2.2" />
        </button>
      </div>
      <ol class="lt-teams-gcard__members">
        <li v-for="m in c.members" :key="m.id">{{ m.label }}</li>
      </ol>
      <p class="lt-teams-gcard__foot">{{ c.foot }}</p>
    </article>
  </div>
</template>

<style>
@layer cs.components {
  .lt-teams-groups { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(160px, 100%), 1fr)); gap: 14px; }
  .lt-teams-gcard {
    display: flex; flex-direction: column; min-width: 0; overflow: hidden;
    border: var(--cs-size-border) solid var(--lt-tone-line); border-radius: var(--cs-radius-card);
    box-shadow: 0 var(--cs-shadow-depth) 0 var(--lt-tone-line); background: var(--lt-tone-soft);
  }
  .lt-teams-gcard__head {
    display: flex; align-items: center; gap: 8px; min-block-size: 56px; padding: 6px 6px 6px 16px;
    background: var(--lt-tone); color: var(--lt-tone-ink);
  }
  .lt-teams-gcard__name { flex: 1; min-width: 0; font-size: 19px; line-height: 1.3; font-weight: 800; overflow-wrap: anywhere; }
  .lt-teams-gcard__redo {
    flex: none; display: flex; align-items: center; justify-content: center; inline-size: var(--cs-size-tap); block-size: var(--cs-size-tap);
    padding: 0; border: 0; border-radius: var(--cs-radius-input); background: var(--cs-bg); color: var(--lt-tone-text); cursor: pointer;
  }
  .lt-teams-gcard__redo:hover { background: var(--cs-section); }
  .lt-teams-gcard__redo:focus-visible { outline: var(--cs-size-focus-ring) solid var(--cs-primary); outline-offset: var(--cs-size-focus-offset); box-shadow: 0 0 0 3px var(--cs-bg); }
  .lt-teams-gcard__members {
    display: flex; flex-direction: column; gap: 2px; margin: 0; padding: 12px 16px; list-style: none;
    color: var(--cs-text); font-size: 21px; line-height: 1.5; font-weight: 700; overflow-wrap: anywhere;
  }
  .lt-teams-gcard__members:lang(en) { font-size: 20px; }
  .lt-teams-gcard__foot { margin-block-start: auto; padding: 0 16px 12px; color: var(--cs-text-2); font-size: 14px; line-height: 1.5; }

  @keyframes lt-teams-pop {
    from { opacity: 0; transform: translateY(8px) scale(.98); }
    to { opacity: 1; transform: none; }
  }
  .lt-teams-groups.is-new .lt-teams-gcard { animation: lt-teams-pop .32s ease both; animation-delay: calc(var(--lt-teams-i, 0) * 45ms); }
  @media (prefers-reduced-motion: reduce) {
    .lt-teams-groups.is-new .lt-teams-gcard { animation: none; }
  }

  /* 投影：字跟著畫面放大，坐最後一排也看得到 */
  .lt-teams-groups--present { grid-template-columns: repeat(auto-fit, minmax(min(240px, 100%), 1fr)); gap: clamp(12px, 1.6vw, 24px); }
  .lt-teams-groups--present .lt-teams-gcard__head { min-block-size: clamp(56px, 5vw, 80px); padding-inline-start: clamp(16px, 1.4vw, 24px); }
  .lt-teams-groups--present .lt-teams-gcard__name { font-size: clamp(20px, 2.2vw, 36px); }
  .lt-teams-groups--present .lt-teams-gcard__members { padding: clamp(12px, 1.2vw, 20px) clamp(16px, 1.4vw, 24px); font-size: clamp(22px, 2.6vw, 44px); line-height: 1.35; }
  .lt-teams-groups--present .lt-teams-gcard__foot { padding: 0 clamp(16px, 1.4vw, 24px) clamp(12px, 1.2vw, 18px); font-size: clamp(14px, 1.1vw, 18px); }

  @media (max-width: 639px) {
    .lt-teams-groups { grid-template-columns: repeat(auto-fit, minmax(min(140px, 100%), 1fr)); gap: 12px; }
    .lt-teams-gcard__members { padding: 10px 14px; font-size: 19px; }
    .lt-teams-gcard__members:lang(en) { font-size: 18px; }
    .lt-teams-gcard__head { padding-inline-start: 14px; }
    .lt-teams-gcard__name { font-size: 18px; }
  }

  @media (forced-colors: active) {
    .lt-teams-gcard__head { border-block-end: 1px solid CanvasText; }
  }
}
</style>
