/**
 * 轉盤畫面（WheelStage.vue）要讀的東西。轉盤頁（use-wheel.ts）與是非轉盤頁（use-yesno.ts）各自算好、provide 給它，
 * 所以兩頁共用同一個轉盤，狀態與規則分開
 */
import { inject, provide, type InjectionKey, type Ref } from 'vue'
import type { LabelLayout, Sector } from './wheel.mjs'

export interface WheelStageStore {
  /** rot 是停著的角度（轉動中不變） */
  state: { rot: number }
  /** 畫面上現在的角度（轉動中每一格都變） */
  curRot: Readonly<Ref<number>>
  secs: Readonly<Ref<Sector[]>>
  layouts: Readonly<Ref<LabelLayout[]>>
  many: Readonly<Ref<boolean>>
  showReading: Readonly<Ref<boolean>>
  reading: Readonly<Ref<string>>
  ariaLabel: Readonly<Ref<string>>
  canSpin: Readonly<Ref<boolean>>
  spin: () => void
}

const KEY: InjectionKey<WheelStageStore> = Symbol('lt-wheel-stage')

export const provideWheelStage = (store: WheelStageStore): void => { provide(KEY, store) }

export function useWheelStage(): WheelStageStore {
  const store = inject(KEY)
  if (!store) throw new Error('useWheelStage() 要在 provideWheelStage() 底下的元件呼叫')
  return store
}
