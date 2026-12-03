<script setup lang="ts">
/**
 * 「三步驟開獎」與示範動畫（Main 設計稿）：左邊三個步驟，右邊名字滾動後停在得獎者、跳出名字與部門。
 * 只是 CSS 動畫，名字是範例（訊息檔 tool.sample.person、tool.sample.group 的樣式，跟名單的範例一樣假）。
 * 停下來的情況：使用者按「暫停示範」、系統設定減少動態效果（不播，直接顯示結果並說明）、主持台或投影開著、
 * 分頁在背景、示範不在畫面上（IntersectionObserver）。SSR 一律畫成在播的樣子，掛載後才依實際情況停。整塊對報讀器是裝飾
 */
import { computed, onBeforeUnmount, onMounted, ref, useId, useTemplateRef } from 'vue'
import { useI18n } from '../../i18n'
import { sampleGroup, sampleNames } from '../../lib/sample.mjs'
import { useReducedMotion } from '../../composables/use-reduced-motion'
import { useSession } from './use-session'
import HomeIcon from './HomeIcon.vue'

const { t, tm } = useI18n()
const session = useSession()
const reduced = useReducedMotion()
const stage = useTemplateRef<HTMLDivElement>('stage')
const headingId = useId()
const paused = ref(false)
const onScreen = ref(true)
const pageVisible = ref(true)

/** 第 9 到 15 位的範例名字（避開名單前面重複的用戶 C、用戶 F），最後一個是得獎者 */
const WINNER = 15
const names = sampleNames(WINNER + 1, t('tool.sample.person'), { repeat: [] }).slice(WINNER - 6)
const winner = names[names.length - 1]
const pop = t('draw.demo.pop', { name: winner, group: sampleGroup(WINNER, t('tool.sample.group')) })
const prize = t('draw.demo.prize', { prize: t('session.sample.prizes.third'), n: 3, total: 5 })
const steps = computed(() => {
  const v = tm('draw.demo.steps')
  return Array.isArray(v) ? v.filter((s): s is string => typeof s === 'string') : []
})
const running = computed(() => !reduced.value && !paused.value && onScreen.value && pageVisible.value
  && !session.ui.hostOpen && session.ui.projector === 'closed')

let io: IntersectionObserver | null = null
const onVisibility = () => { pageVisible.value = document.visibilityState !== 'hidden' }
onMounted(() => {
  onVisibility()
  document.addEventListener('visibilitychange', onVisibility)
  if (typeof IntersectionObserver === 'function' && stage.value) {
    io = new IntersectionObserver((entries) => { onScreen.value = entries.some((e) => e.isIntersecting) })
    io.observe(stage.value)
  }
})
onBeforeUnmount(() => {
  document.removeEventListener('visibilitychange', onVisibility)
  io?.disconnect()
})
</script>

<template>
  <section class="lt-demo" :aria-labelledby="headingId">
    <div class="lt-demo__text">
      <h2 :id="headingId" class="lt-demo__title">{{ t('draw.demo.h2') }}</h2>
      <ol class="lt-demo__steps">
        <li v-for="(s, i) in steps" :key="i">{{ s }}</li>
      </ol>
      <button v-if="!reduced" type="button" class="b3d-lite lt-btn-sm lt-demo__btn" @click="paused = !paused">
        <HomeIcon :name="paused ? 'play' : 'pause'" :size="16" />{{ paused ? t('draw.demo.play') : t('draw.demo.pause') }}
      </button>
      <p v-else class="lt-hint">{{ t('draw.demo.reduced') }}</p>
    </div>
    <div ref="stage" :class="['lt-demo__stage', !running && 'is-paused', reduced && 'is-still']" aria-hidden="true">
      <span class="lt-demo__prize">{{ prize }}</span>
      <div class="lt-demo__window">
        <div class="lt-demo__roll">
          <div v-for="(name, i) in names" :key="i" :class="['lt-demo__name', i === names.length - 1 && 'is-win']">{{ name }}</div>
        </div>
      </div>
      <span class="lt-demo__pop">{{ pop }}</span>
    </div>
  </section>
</template>

<style>
@layer cs.components {
  .lt-demo {
    display: grid; grid-template-columns: repeat(auto-fit, minmax(min(380px, 100%), 1fr)); align-items: center; gap: 28px;
    margin-block-start: 40px; padding: 28px; border-radius: var(--cs-radius-card); background: var(--cs-section);
  }
  .lt-demo__text { display: flex; flex-direction: column; gap: 12px; min-width: 0; }
  .lt-demo__title { font-size: 24px; line-height: 1.4; }
  .lt-demo__steps { display: flex; flex-direction: column; gap: 8px; margin: 0; padding-inline-start: 22px; font-size: 16px; line-height: 1.7; }
  .lt-demo__btn { align-self: flex-start; }
  .lt-demo__stage {
    display: flex; flex-direction: column; align-items: center; gap: 14px; min-width: 0; padding: 22px;
    border: var(--cs-size-border) solid var(--cs-line); border-radius: var(--cs-radius-card); background: var(--cs-bg); box-shadow: var(--cs-shadow-card);
  }
  .lt-demo__prize { color: var(--cs-text-2); font-size: 14px; font-weight: 700; }
  .lt-demo__window {
    position: relative; inline-size: 100%; max-inline-size: 360px; block-size: 56px; overflow: hidden;
    border: var(--cs-size-border) solid var(--cs-subtle); border-radius: var(--cs-radius-button); background: var(--cs-soft);
  }
  .lt-demo__roll { transform: translateY(-336px); animation: lt-demo-roll 3.6s cubic-bezier(.2, .7, .2, 1) infinite; }
  .lt-demo__name { display: flex; align-items: center; justify-content: center; block-size: 56px; color: var(--cs-blue-900); font-size: 24px; font-weight: 800; }
  .lt-demo__name.is-win { color: var(--cs-primary); }
  .lt-demo__pop {
    padding: 6px 14px; border-radius: var(--cs-radius-pill); background: var(--cs-green-50); color: var(--cs-green-600);
    font-size: 15px; font-weight: 700; animation: lt-demo-pop 3.6s ease-out infinite;
  }
  .lt-demo__stage.is-paused .lt-demo__roll, .lt-demo__stage.is-paused .lt-demo__pop { animation-play-state: paused; }
  .lt-demo__stage.is-still .lt-demo__roll, .lt-demo__stage.is-still .lt-demo__pop { animation: none; }
  @keyframes lt-demo-roll { 0%, 12% { transform: translateY(0); } 78%, 100% { transform: translateY(-336px); } }
  @keyframes lt-demo-pop { 0%, 74% { opacity: 0; transform: scale(.9); } 80%, 100% { opacity: 1; transform: scale(1); } }
  @media (prefers-reduced-motion: reduce) {
    .lt-demo__roll, .lt-demo__pop { animation: none; }
  }
  @media (max-width: 639px) {
    .lt-demo { gap: 20px; margin-block-start: 32px; padding: 20px 16px; }
    .lt-demo__title { font-size: 20px; }
    .lt-demo__stage { padding: 18px 14px; }
  }
}
</style>
