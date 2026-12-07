<script setup lang="ts">
/**
 * 首頁 /lottery-tool/（zh-tw）與 /lottery-tool/en/：工具本身，不是入口頁（站長 2026-12-02）。
 * 同頁模式：名單抽獎（#list，預設）與號碼 1 到 N（#numbers），兩個語系都有（features/modes/modes.mjs 的 HOME_MODES）。
 * SSR 一律畫名單抽獎，hydration 之後才套用 hash（use-mode-hash.ts），並同步進 session.mode。
 * 留言抽獎 2026-12-03 搬到自己的頁（pages/CommentsPage.vue，/lottery-tool/comments/）；舊網址 #comments 由 use-mode-hash.ts 換過去。
 *
 * 組裝：PageHero → ToolCard（抽法選單加 LotteryHome：設定、選項、得獎名單、手機分頁與開獎列）→ 示範動畫 → 說明 → 其他抽籤工具。
 * 主持控制台、投影是別的功能做的大元件，用 defineAsyncComponent 延後載入（build-plan 第 5 節），按了才下載：
 *   - HostConsole：session.ui.hostOpen 時取代工具卡裡的設定面板
 *   - ProjectorStage：session.ui.projector 不是 'closed' 時掛上（自己開 StageDialog）
 */
import { defineAsyncComponent, watch } from 'vue'
import PageHero from '../components/PageHero.vue'
import ToolCard from '../components/ToolCard.vue'
import Sections from '../components/Sections.vue'
import MoreTools from '../components/MoreTools.vue'
import { useI18n } from '../i18n'
import { useModeHash } from '../features/modes/use-mode-hash'
import { useSession } from '../features/lottery/use-session'
import type { HomeMode } from '../features/lottery/session.mjs'
import LotteryHome from '../features/lottery/LotteryHome.vue'
import DemoAnimation from '../features/lottery/DemoAnimation.vue'

const HostConsole = defineAsyncComponent(() => import('../features/host/HostConsole.vue'))
const ProjectorStage = defineAsyncComponent(() => import('../features/projector/ProjectorStage.vue'))

const i18n = useI18n()
// 「尾牙、春酒多獎項怎麼抽？」那段連到部落格的尾牙抽獎文章（站長 2026-12-06，只有繁中：字串 sections.party.blog 只寫在 zh-tw，
// tool.config.mjs 的 perLocaleKeys 限定語系，en 沒有這個 key 就不出這段）。日期段來自部落格的檔名，文章上線日改了這裡要一起改，上線後不能再改
const WEIYA_POST = 'https://www.casper.tw/life/2026/12/06/weiya-lottery-ideas/'
const { mode } = useModeHash(i18n.locale, i18n.entry.nav)
const session = useSession()
watch(mode, (m) => { session.mode = m as HomeMode }, { immediate: true })
</script>

<template>
  <PageHero />
  <ToolCard page="home" :mode="mode">
    <LotteryHome :mode="mode">
      <template #host>
        <HostConsole />
      </template>
    </LotteryHome>
  </ToolCard>
  <ProjectorStage v-if="session.ui.projector !== 'closed'" />
  <DemoAnimation />
  <div class="cs-prose">
    <Sections>
      <template v-if="i18n.has('sections.party.blog')" #party>
        <p><a :href="WEIYA_POST">{{ i18n.t('sections.party.blog') }}</a></p>
      </template>
    </Sections>
  </div>
  <MoreTools />
</template>
