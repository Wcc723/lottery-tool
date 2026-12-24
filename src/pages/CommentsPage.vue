<script setup lang="ts">
/**
 * 留言抽獎 /lottery-tool/comments/（只有 zh-tw）。原本是首頁的 #comments，站長 2026-12-03「這個也用獨立路由」搬到這裡；
 * 舊網址由首頁的 use-mode-hash.ts 換過來。抽獎本身跟首頁同一套（LotteryHome mode="comments"：獎項、選項、開始抽獎、
 * 開獎台、投影、得獎名單、CSV），留言的部分是 features/comments/。
 *
 * - 抽獎狀態（use-session.ts）看 useI18n().page 知道是這一頁：自動保存 cs-lottery-tool-comments、「儲存」cs-lottery-tool-comments-saves，
 *   範例獎項得獎者、備取；留言規則經 session.attachExtra 跟著一起存（use-comments.ts）
 * - 這裡先呼叫 useComments()：範例留言整理出來的帳號在工具卡畫出來之前就交給抽獎，SSR 一開始就是「抽獎名單 235 人」
 * - 留言的元件 SSR 就畫（這頁的主角），開獎台與投影照首頁，直接包進頁面、不延後載入（理由在 HomePage.vue）
 * - 訊息：這頁的 meta、h1、lead、nav、sections 與 comments.*；獎項、開獎台、投影這些首頁也用的字經 tool.config.mjs 的 messagesFrom 帶進來
 *
 * 組裝：PageHero → ToolCard（抽法選單加 LotteryHome）→ 投影 → 說明 → 其他抽籤工具
 */
import PageHero from '../components/PageHero.vue'
import ToolCard from '../components/ToolCard.vue'
import Sections from '../components/Sections.vue'
import MoreTools from '../components/MoreTools.vue'
import CopyButton from '../components/CopyButton.vue'
import { useI18n } from '../i18n'
import { useSession } from '../features/lottery/use-session'
import LotteryHome from '../features/lottery/LotteryHome.vue'
import HostConsole from '../features/host/HostConsole.vue'
import ProjectorStage from '../features/projector/ProjectorStage.vue'
import { useComments } from '../features/comments/use-comments'
import CommentsPanel from '../features/comments/CommentsPanel.vue'
import CommentsResult from '../features/comments/CommentsResult.vue'
import CommentsAnnouncement from '../features/comments/CommentsAnnouncement.vue'
import CommentsDisclaimer from '../features/comments/CommentsDisclaimer.vue'

const { t } = useI18n()
const session = useSession()
const store = useComments()
</script>

<template>
  <PageHero />
  <ToolCard page="comments">
    <LotteryHome mode="comments">
      <template #comments="{ split }">
        <CommentsPanel :split="split" />
      </template>
      <template #commentsSide="{ split }">
        <template v-if="split">
          <CommentsResult />
          <CommentsAnnouncement />
        </template>
      </template>
      <template #commentsEnd="{ split }">
        <CommentsDisclaimer v-if="split" />
      </template>
      <!-- 手機抽完停在「結果」，公告在「留言」那一頁很下面：這裡也放一顆複製公告（2026-12-24 體驗巡檢） -->
      <template #commentsResults="{ split }">
        <CopyButton
          v-if="!split && store.announcement"
          class="lt-res__announce" :text="() => store.announcement?.text ?? ''" :label="t('comments.announce.copy')" data-lt-comments="copy-results"
        />
      </template>
      <template #host>
        <HostConsole />
      </template>
    </LotteryHome>
  </ToolCard>
  <ProjectorStage v-if="session.ui.projector !== 'closed'" />
  <div class="cs-prose">
    <Sections />
  </div>
  <MoreTools />
</template>
