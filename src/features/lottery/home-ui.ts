/**
 * 首頁工具卡裡各元件共用的介面狀態（不是抽獎狀態；抽獎狀態在 use-session.ts）：
 *   - notify(text, kind)：畫面上方的短提示（HomeToast，同時給報讀器念）
 *   - confirm({ title, message, confirm, danger })：確認框（ConfirmDialog），回 Promise<boolean>
 *   - choose({ title, message, confirm, other, first })：兩條路選一條，回 'yes'、'other' 或 null（取消）
 *   - isPhone：寬度 639px 以下（掛載前一律 false，SSR 與 hydration 畫的一樣）；版面用 CSS 切，這個只給行為用（新增獎項開編輯面板…）
 *   - phoneTab：手機的「名單、獎項、結果」分頁
 *   - samples：範例的字（名單、這一頁的範例獎項），訊息檔來的
 * LotteryHome.vue 提供（provide），子元件用 useHomeUi() 拿；首頁與留言抽獎頁都用。字一律從訊息檔來，這裡不放顯示用的字
 */
import { inject, onBeforeUnmount, onMounted, readonly, ref, type InjectionKey, type Ref } from 'vue'
import type { useI18n } from '../../i18n'
import { commentsSamplePrizes } from './setup.mjs'
import { sampleList, samplePrizes, type SampleText, type SetupPrize } from './session.mjs'

export type PhoneTab = 'list' | 'prizes' | 'results'
export type ToastKind = 'ok' | 'warn' | 'info'

export interface ConfirmOptions {
  title: string
  message: string
  /** 確定鈕的字（「清空」「刪除」） */
  confirm: string
  /** 刪資料的動作：確定鈕用紅色 */
  danger?: boolean
}

/** 兩條路讓使用者選，都不是「取消」：主要的放前面 */
export interface ChooseOptions extends ConfirmOptions {
  /** 另一條路的鈕（「接著抽舊名單」） */
  other: string
  /** 選之前可以先做的事，按了不關掉（「先匯出得獎名單」） */
  first?: { label: string; run: () => void }
}

export interface HomeSamples {
  text: SampleText
  /** 範例名單的文字（128 人，姓名與部門） */
  listText: string
  /** 這一頁的範例獎項：首頁是年終抽獎五項，留言抽獎頁是得獎者、備取（跟 use-session.ts 的預設值一樣） */
  prizes: SetupPrize[]
}

export interface HomeUi {
  notify(text: string, kind?: ToastKind): void
  confirm(o: ConfirmOptions): Promise<boolean>
  /** 主要的回 'yes'、另一條路回 'other'、取消回 null */
  choose(o: ChooseOptions): Promise<'yes' | 'other' | null>
  isPhone: Readonly<Ref<boolean>>
  phoneTab: Ref<PhoneTab>
  samples: HomeSamples
}

export const HOME_UI: InjectionKey<HomeUi> = Symbol('lt-home-ui')

export function useHomeUi(): HomeUi {
  const ui = inject(HOME_UI)
  if (!ui) throw new Error('useHomeUi() 要在 LotteryHome 裡面的元件呼叫')
  return ui
}

/** 跟 lottery.css 的手機寬度一樣 */
export const PHONE_QUERY = '(max-width: 639px)'

/** 手機寬度：掛載前 false，之後跟著視窗寬度變 */
export function usePhoneQuery(): Readonly<Ref<boolean>> {
  const phone = ref(false)
  let mql: MediaQueryList | null = null
  const sync = () => { phone.value = !!mql?.matches }
  onMounted(() => {
    try { mql = window.matchMedia?.(PHONE_QUERY) ?? null } catch { mql = null }
    sync()
    mql?.addEventListener?.('change', sync)
  })
  onBeforeUnmount(() => mql?.removeEventListener?.('change', sync))
  return readonly(phone)
}

type T = ReturnType<typeof useI18n>['t']
const SAMPLE_PRIZE_KEYS = ['participation', 'third', 'second', 'first', 'special'] as const

/**
 * 範例的字：跟 use-session.ts 的預設值用同一批 key（tool.sample.*、session.sample.*、prizes.commentsSample.*），所以「是不是範例」比得出來。
 * page 是 session.page：留言抽獎頁的範例獎項是得獎者、備取
 */
export function homeSamples(t: T, page: 'draw' | 'comments' = 'draw'): HomeSamples {
  const text: SampleText = {
    person: t('tool.sample.person'),
    group: t('tool.sample.group'),
    nameHeader: t('session.sample.nameHeader'),
    groupHeader: t('session.sample.groupHeader'),
    title: t('session.sample.title'),
    prizes: SAMPLE_PRIZE_KEYS.map((k) => t(`session.sample.prizes.${k}`)),
  }
  return {
    text,
    listText: sampleList(text),
    prizes: page === 'comments'
      ? commentsSamplePrizes([t('prizes.commentsSample.winners'), t('prizes.commentsSample.backup')])
      : samplePrizes(text.prizes),
  }
}
