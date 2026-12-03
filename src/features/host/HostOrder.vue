<script setup lang="ts">
/**
 * 主持台右邊的「開獎順序」（站長 2026-12-03：「得獎者」框框拿掉，只留開獎順序，盡量省略重複、次要的資訊）：
 *   - 每個獎一列：名稱、已抽／名額；目前的獎標 aria-current，名額滿了的打勾、不能選（aria-disabled）
 *   - 每一列都是按鈕：點一下直接改抽那個獎（emit select → session.selectPrize），抽完按下一個獎項回到原本輪到的獎
 *     （lib/draw.mjs 的 peekNext）。揭曉動畫還在轉時不理
 *   - 目前那個獎的下面列出它的得獎者與「不在場，重抽」（HostWinList）
 *   - 沒設獎項的一場（只有一項不限名額的抽籤）不列開獎順序，標題改成「已抽出」，只列得獎者
 * 完整的得獎名單（含抽完的獎）在首頁的得獎名單，這裡不重複列。
 */
import { computed, useTemplateRef } from 'vue'
import * as draw from '../../lib/draw.mjs'
import type { DrawEvent, PrizeGroup } from '../../lib/draw.mjs'
import { toneStyle } from '../../lib/palette.mjs'
import { useHostText } from './use-host-text'
import HostIcon from './HostIcon.vue'
import HostWinList from './HostWinList.vue'

const props = defineProps<{
  event: DrawEvent
  /** session.rev：事件每變一次加一（事件物件是 markRaw，要靠它重算） */
  rev: number
  /** 揭曉動畫還沒停的紀錄 id */
  hidden: ReadonlySet<string>
  /** 揭曉中：按鈕不理 */
  busy: boolean
}>()
const openId = defineModel<string | null>('openId', { default: null })
const emit = defineEmits<{
  absent: [payload: { id: string; putBack: boolean }]
  select: [prizeId: string]
}>()

const tx = useHostText()
const { t } = tx
const headingEl = useTemplateRef<HTMLElement>('heading')
const hintId = 'lt-host-order-hint'

const view = computed(() => {
  void props.rev
  const ev = props.event
  const rows = draw.winnersByPrize(ev)
  const g = draw.progress(ev)
  const implicit = rows.length === 1 && !!rows[0].prize.implicit
  const recs = g.prize ? draw.recordsOf(ev, g.prize.id).filter((r) => !props.hidden.has(r.id)) : []
  return {
    rows,
    implicit,
    recs,
    curWon: recs.filter((r) => r.status === 'won').length,
    canPick: !implicit && rows.some((w) => w.selectable),
    total: g.totalQuota == null
      ? t('host.order.totalOpen', { n: g.totalWon })
      : t('host.order.total', { won: g.totalWon, quota: g.totalQuota }),
  }
})

/** 列上的數字：目前的獎跟著揭曉動畫（還沒停的不算） */
function countText(w: PrizeGroup) {
  const won = w.state === 'current' ? view.value.curWon : w.won
  return w.quota == null ? t('host.order.won', { n: won }) : t('host.order.wonOf', { won, quota: w.quota })
}
/** 不能選的列：名額滿了（目前的獎點了也不會怎樣，但不標成不能用） */
const locked = (w: PrizeGroup) => w.state !== 'current' && !w.selectable
function select(w: PrizeGroup) {
  if (props.busy || !w.selectable) return
  emit('select', w.prize.id)
}

defineExpose({ focusHeading: () => headingEl.value?.focus() })
</script>

<template>
  <section class="lt-host__order" aria-labelledby="lt-host-order-h">
    <div class="lt-host__order-head">
      <h3 id="lt-host-order-h" ref="heading" class="lt-host__h3" tabindex="-1">{{ view.implicit ? t('host.winners.titleQuick') : t('host.order.h') }}</h3>
      <span class="lt-host__order-total">{{ view.total }}</span>
    </div>
    <p v-if="view.canPick" :id="hintId" class="lt-host__order-hint">{{ t('host.order.hint') }}</p>

    <ol v-if="!view.implicit" class="lt-host__order-list">
      <li
        v-for="w in view.rows"
        :key="w.prize.id"
        :class="['lt-host__order-item', `is-${w.state}`, w.state === 'done' && 'lt-host__done']"
        :style="toneStyle(w.prize.color)"
      >
        <button
          type="button"
          class="lt-host__order-row"
          :aria-current="w.state === 'current' ? 'step' : undefined"
          :aria-disabled="locked(w) || (busy && w.state !== 'current') || undefined"
          :aria-describedby="w.selectable && view.canPick ? hintId : undefined"
          @click="select(w)"
        >
          <span class="lt-host__order-mark" aria-hidden="true">
            <HostIcon v-if="w.full" name="check-circle" :size="18" />
            <span v-else class="lt-host__dot" />
          </span>
          <span class="lt-host__order-name">
            <span v-if="w.prize.bonus" class="lt-host__bonus-tag">{{ t('host.order.bonus') }}</span>{{ tx.prize(w.prize) }}
          </span>
          <span class="lt-host__order-n">{{ countText(w) }}<span v-if="w.full" class="cs-vh">{{ t('host.order.fullState') }}</span></span>
        </button>
        <HostWinList
          v-if="w.state === 'current' && view.recs.length"
          v-model:openId="openId"
          :event="event"
          :recs="view.recs"
          :busy="busy"
          @absent="emit('absent', $event)"
        />
      </li>
    </ol>
    <!-- 沒設獎項：只列抽出的人 -->
    <HostWinList
      v-else-if="view.recs.length"
      v-model:openId="openId"
      :event="event"
      :recs="view.recs"
      :busy="busy"
      @absent="emit('absent', $event)"
    />
  </section>
</template>
