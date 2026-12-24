<script setup lang="ts">
/**
 * 轉盤的扇區與字（會轉的那一層裡面）。props 只有扇區、字的排法與停著的角度：轉動中這些都不變，
 * 所以每一格只有外層 <g> 的 transform 在變，這個元件不重畫（1000 個扇區也轉得順）。
 * 沿半徑寫的字在畫面左半邊時翻過來，才會從左往右讀；照停著的角度（baseRot）算，跟原型一樣
 */
import { WHEEL_R, arcPath, mod360 } from './wheel.mjs'
import type { LabelLayout, Sector } from './wheel.mjs'
import { tone } from '../../lib/palette.mjs'

defineProps<{ secs: Sector[]; layouts: LabelLayout[]; baseRot: number; many: boolean }>()

const fill = (s: Sector) => (s.spent ? undefined : tone(s.color).base)
const ink = (s: Sector) => (s.spent ? undefined : tone(s.color).ink)
/** 一個扇區只有一個項目時，名字正著寫在指針下 */
const labelAngle = (secs: Sector[], s: Sector, baseRot: number) => (secs.length === 1 ? mod360(-baseRot) : s.mid)
const flip = (angle: number, baseRot: number) => mod360(angle + baseRot) > 180
const n = (v: number) => Math.round(v * 1000) / 1000
</script>

<template>
  <g :class="['lt-wheel-sectors', many && 'lt-wheel-sectors--many']">
    <circle v-if="secs.length === 1" cx="0" cy="0" :r="WHEEL_R" :fill="fill(secs[0])" :class="secs[0].spent && 'is-spent'" />
    <template v-else>
      <path v-for="s in secs" :key="s.id" :d="arcPath(s.start, s.end, WHEEL_R)" :fill="fill(s)" :class="s.spent && 'is-spent'" />
    </template>
  </g>
  <circle v-if="many" class="lt-wheel-sectors__ring" cx="0" cy="0" :r="WHEEL_R - 1.5" />
  <g v-else class="lt-wheel-labels">
    <template v-for="(l, i) in layouts" :key="secs[i].id">
      <g v-if="l.mode !== 'none'" :transform="`rotate(${n(labelAngle(secs, secs[i], baseRot))})`">
        <text v-if="l.mode === 'stack'" :fill="ink(secs[i])" :class="secs[i].spent && 'is-spent'" :font-size="l.size" text-anchor="middle">
          <tspan v-for="(c, k) in l.chars" :key="k" x="0" :y="l.y + l.step * k">{{ c }}</tspan>
        </text>
        <text v-else-if="l.mode === 'tangent'" :fill="ink(secs[i])" :class="secs[i].spent && 'is-spent'" :font-size="l.size" text-anchor="middle" x="0" :y="l.y" :text-decoration="l.under ? 'underline' : undefined">{{ l.text }}</text>
        <text
          v-else
          :fill="ink(secs[i])"
          :class="secs[i].spent && 'is-spent'"
          :font-size="l.size"
          dominant-baseline="central"
          :transform="flip(labelAngle(secs, secs[i], baseRot), baseRot) ? 'rotate(90)' : 'rotate(-90)'"
          :x="flip(labelAngle(secs, secs[i], baseRot), baseRot) ? -l.x : l.x"
          y="0"
          :text-anchor="flip(labelAngle(secs, secs[i], baseRot), baseRot) ? 'start' : 'end'"
        >{{ l.text }}</text>
      </g>
    </template>
  </g>
</template>
