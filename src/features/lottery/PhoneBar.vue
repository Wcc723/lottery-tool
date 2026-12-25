<script setup lang="ts">
/**
 * 手機的開獎列（Mobile、MobileReady 設計稿的底部列）：目前或第一個獎項、還剩幾位可抽、一顆大按鈕（開始抽獎、繼續開獎、抽下一位、
 * 下一個獎項、結束並看結果）。只在 639px 以下顯示。
 * 不固定在視窗底部（build-plan 第 12 節：會跟 AdSense 的底部錨定廣告疊在一起），跟著工具卡的內容走，放在設定畫面的最後。
 * 主持台開著時不出現（主持台有自己的大按鈕）；保險起見揭曉動畫還在跑時（session.ui.rolling）按了不動作。
 * 狀態的組法在 setup.mjs 的 phoneBar（有測試），字在 messages/home 的 draw.bar.*
 */
import { computed, useId } from 'vue'
import { useI18n } from '../../i18n'
import { toneStyle } from '../../lib/palette.mjs'
import type { DrawEvent, Prize } from '../../lib/draw.mjs'
import { useSession } from './use-session'
import { holdPress, tooSoon } from './press.mjs'
import type { SetupPrize } from './session.mjs'
import { phoneBar, type Validation } from './setup.mjs'
import HomeIcon from './HomeIcon.vue'

const props = defineProps<{ validation: Validation; /** 設定改過了的提醒；沒改過是空字串 */ stale: string }>()
const emit = defineEmits<{ start: []; continue: []; why: [] }>()
const i18n = useI18n()
const { t } = i18n
const session = useSession()
const whyId = useId()

const nameOf = (p: Prize | SetupPrize) => ('implicit' in p ? session.prizeName(p) : p.name.trim() || t('session.prize.untitled'))
const model = computed(() => {
  void session.rev
  return phoneBar({
    event: session.event as DrawEvent | null, hostOpen: session.ui.hostOpen, prizes: session.setup.prizes, quickCount: session.setup.quickCount,
    count: session.pool.count, mode: session.mode, validation: props.validation, batch: session.setup.options.batch, stale: !!props.stale,
  }, nameOf)
})
const text = (x: { key: string; params?: Record<string, string | number> } | null) => (x ? t(`draw.bar.${x.key}`, x.params) : '')
/** 「還剩 128 人可抽」：數字加粗，前後的字照訊息檔 */
const count = computed(() => {
  const c = model.value.count
  const full = t(`draw.bar.${c.key}.${c.unit}`, { n: c.n })
  const num = i18n.n(c.n)
  const at = full.indexOf(num)
  return at < 0 ? { pre: full, num: '', post: '' } : { pre: full.slice(0, at), num, post: full.slice(at + num.length) }
})
const busy = computed(() => session.ui.rolling && session.ui.hostOpen)
const note = computed(() => (model.value.why ? t(model.value.why) : model.value.stale ? props.stale : ''))

function onPress() {
  const m = model.value
  if (busy.value || tooSoon()) return
  if (m.disabled) {
    emit('why')
    return
  }
  switch (m.action) {
    case 'draw': session.drawNext(); break
    case 'next': holdPress(); session.nextPrize(); break
    case 'end': session.endEvent(); break
    case 'continue': emit('continue'); break
    default: emit('start')
  }
}
</script>

<template>
  <section class="lt-bar" :aria-label="t('draw.bar.label')">
    <div class="lt-bar__status" :aria-live="session.ui.hostOpen ? 'polite' : undefined">
      <span
        :class="['lt-dot', 'lt-dot--lg', model.dashed && 'lt-dot--empty']"
        :style="model.dashed ? undefined : toneStyle(model.tone ?? 'blue')"
        aria-hidden="true"
      />
      <div class="lt-bar__text">
        <span class="lt-bar__name">{{ text(model.name) }}</span>
        <span v-if="model.sub" class="lt-bar__sub">{{ text(model.sub) }}</span>
      </div>
      <span class="lt-bar__count">{{ count.pre }}<strong>{{ count.num }}</strong>{{ count.post }}</span>
    </div>
    <button
      type="button"
      class="b3d lt-bar__btn"
      :aria-disabled="busy || model.disabled ? 'true' : undefined"
      :aria-describedby="model.disabled ? whyId : undefined"
      @click="onPress"
    >
      {{ text(model.label) }}
    </button>
    <p v-if="note" :id="whyId" class="lt-bar__why">
      <HomeIcon name="info" :size="16" /><span>{{ note }}</span>
    </p>
  </section>
</template>

<style>
@layer cs.components {
  .lt-bar { display: none; }
  @media (max-width: 639px) {
    .lt-bar {
      display: flex; flex-direction: column; gap: 10px; padding: 14px 14px calc(14px + var(--cs-shadow-depth));
      border: var(--cs-size-border) solid var(--cs-line); border-radius: var(--cs-radius-tile); background: var(--cs-gray-50);
    }
    .lt-bar__status { display: flex; align-items: center; gap: 10px; min-width: 0; }
    .lt-bar__text { display: flex; flex: 1; flex-direction: column; min-width: 0; }
    .lt-bar__name { overflow: hidden; color: var(--cs-text); font-size: 16px; font-weight: 800; line-height: 1.4; text-overflow: ellipsis; white-space: nowrap; }
    .lt-bar__sub { color: var(--cs-text-2); font-size: 13px; line-height: 1.4; }
    .lt-bar__count { flex: none; color: var(--cs-text-2); font-size: 14px; text-align: end; }
    .lt-bar__count strong { margin-inline: .2em; color: var(--cs-text); font-family: var(--cs-font-mono); font-size: 18px; }
    .lt-bar__btn { inline-size: 100%; min-block-size: 60px; font-size: 20px; font-weight: 800; }
    .lt-bar__btn[aria-disabled='true'] { --face: var(--cs-line); --edge: var(--cs-line-2); --on: var(--cs-gray-700); --hover: var(--cs-line); cursor: not-allowed; }
    .lt-bar__why { display: flex; align-items: center; justify-content: center; gap: 6px; color: var(--cs-text-2); font-size: 13px; line-height: 1.5; text-align: center; }
  }
}
</style>
