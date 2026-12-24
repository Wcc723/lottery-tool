<script setup lang="ts">
/**
 * 投影模式（設計稿 ProjectorReveal.dc.html 淺色揭曉、ProjectorWaiting.dc.html 深色等待，原型 views/projector.*）。
 * 只有同頁投影（站長 2026-12-02），一律用 components/StageDialog.vue：<dialog>.showModal() 進 top layer，蓋得住錨定廣告，
 * 外面整頁 inert。session.ui.projector 決定開關：不是 'closed' 就打開，變回 'closed' 就關；Esc、角落的「離開」、P 鍵都會關，
 * 關掉時呼叫 session.closeProjector()，焦點回到打開它的按鈕（找不到時回主持台的大按鈕，接著按空白鍵就是抽）。
 *
 * 首頁負責人掛：<ProjectorStage v-if="session.ui.projector !== 'closed'" />（建議 defineAsyncComponent），一直掛著也可以。
 * 開始抽獎之前也能開（首頁的「投影模式」鈕呼叫 session.openProjector('waiting')）：畫面用現在的設定預覽，按空白鍵就開始並抽第一位。
 * 揭曉、等待、全部抽完都是淺色（站長 2026-12-03「投影不要一下暗、一下亮」），舞台的底色固定 light。
 */
import { nextTick, onMounted, useTemplateRef, watch } from 'vue'
import StageDialog from '../../components/StageDialog.vue'
import { useI18n } from '../../i18n'
import { useSession } from '../lottery/use-session'
import ConfirmDialog from '../lottery/ConfirmDialog.vue'
import type { ConfirmOptions } from '../lottery/home-ui'
import ProjectorScreen from './ProjectorScreen.vue'

const session = useSession()
const { t } = useI18n()
const stage = useTemplateRef<InstanceType<typeof StageDialog>>('stage')
const confirmDlg = useTemplateRef<InstanceType<typeof ConfirmDialog>>('confirmDlg')
const confirm = (o: ConfirmOptions) => confirmDlg.value?.ask(o) ?? Promise.resolve(false)
let opener: HTMLElement | null = null

function sync() {
  const s = stage.value
  if (!s) return
  const want = session.ui.projector !== 'closed'
  if (want && !s.isOpen) {
    const a = document.activeElement
    opener = a instanceof HTMLElement && a !== document.body ? a : null
    s.open()
  } else if (!want && s.isOpen) {
    s.close()
  }
}
onMounted(sync)
watch(() => session.ui.projector, () => nextTick(sync))

const shown = (el: Element | null): el is HTMLElement => el instanceof HTMLElement && el.isConnected && el.getClientRects().length > 0

function onClose() {
  if (session.ui.projector !== 'closed') session.closeProjector()
  const back = opener
  opener = null
  nextTick(() => {
    // 瀏覽器自己把焦點還回去了就不動；打開它的按鈕不見了（例如開始抽獎後設定面板收起來）就回主持台的大按鈕，沒有才回「投影模式」鈕
    const a = document.activeElement
    if (a && a !== document.body && shown(a)) return
    const target = shown(back) ? back : document.querySelector('.lt-host__draw:not(:disabled)') ?? document.querySelector('[data-lt-host-projector]')
    if (shown(target)) target.focus({ preventScroll: true })
  })
}
</script>

<template>
  <StageDialog ref="stage" :label="t('projector.label')" tone="light" @close="onClose">
    <template #default="{ close, toggleFullscreen, fullscreen, canFullscreen }">
      <ProjectorScreen
        :close="close"
        :toggle-fullscreen="toggleFullscreen"
        :fullscreen="fullscreen"
        :can-fullscreen="canFullscreen"
        :confirm="confirm"
      />
      <ConfirmDialog ref="confirmDlg" />
    </template>
  </StageDialog>
</template>
