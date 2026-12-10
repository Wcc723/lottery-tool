/**
 * 轉盤的音效（站長 2026-12-10「旋轉時可以加入音效」，選「用本站音效庫的音檔」）：
 *   - 指針每經過一格響一聲（tick），停下時響一聲（end）。音是本站音效庫（www.casper.tw/sound-effects/）的音檔，
 *     放在 sfx/ 跟著建置打包成同源的 /lottery-tool/assets/…（Web Audio 要 fetch 音檔；img.casper.tw 沒有 CORS 標頭，抓不到）。
 *     ui-click-wooden 與 fanfare-trophy-bell：站長 2026-12-10 在本機聽過說「這樣沒有問題，可以上線」
 *     （其他候選音在 workspace docs/projects/lottery-tool/review-2026-12-10-wheel/sound.html），換音只改下面 SOUNDS
 *   - Web Audio：轉盤上有項目時（prepare，use-wheel.ts 呼叫）才把音檔抓成 ArrayBuffer，空的轉盤不抓；不建 AudioContext，
 *     Chrome 才不會在 console 警告。第一次按「轉」（使用者手勢）才建 AudioContext、resume、decode，iOS Safari 才放得出聲。
 *     context 不是 running（suspended，或 iOS 接電話、切 App 之後的 interrupted）每次按「轉」都再 resume；被關掉就重建。
 *     抓不到、decode 失敗不記住，下次按「轉」再試。不支援就安靜，轉盤照常
 *   - 停下的聲音：音檔還在 decode 或 resume 還沒好（第一轉；減少動態效果時同一刻就公布）就等，最多 END_WAIT_MS
 *   - 開關：工具列「音效」鈕（aria-pressed），預設開。選擇存在這台裝置（localStorage cs-lottery-tool-wheel-sound，'0' 是關），
 *     跟進度分開：「清除進度」不會把關掉的音效打開。SSR 與 hydration 一律畫「開」，掛載後才讀
 *   - 喀聲最短間隔 TICK_GAP_MS：轉很快、格子很多時不會連成一片。頁面在背景（document.hidden）不放聲
 *   - 音量（gain）照兩個音檔量到的平均響度對齊（ffmpeg volumedetect），之後照站長試聽再調
 */
import { onBeforeUnmount, onMounted, ref } from 'vue'
import { persistKeyFor } from '../../lib/persist.mjs'
import tickUrl from './sfx/ui-click-wooden.mp3'
import endUrl from './sfx/fanfare-trophy-bell.mp3'

type SoundName = 'tick' | 'end'

/** 音效庫的 id（追得到出處）、打包後的網址、音量 */
export const SOUNDS: Record<SoundName, { id: string; url: string; gain: number }> = {
  tick: { id: 'ui-click-wooden', url: tickUrl, gain: 0.45 },
  end: { id: 'fanfare-trophy-bell', url: endUrl, gain: 0.5 },
}
/** 兩聲喀之間至少隔幾毫秒 */
export const TICK_GAP_MS = 40
/** 停下的聲音最多等音檔與 resume 多久（超過就不放，免得晚很久才響） */
const END_WAIT_MS = 1500
/** 開關存在這台裝置的名字（key 是 cs-lottery-tool-wheel-sound） */
const PREF_NAME = 'wheel-sound'

type Ctx = AudioContext
type CtxCtor = new () => Ctx

function audioCtor(): CtxCtor | null {
  if (typeof window === 'undefined') return null
  const w = window as unknown as { AudioContext?: CtxCtor; webkitAudioContext?: CtxCtor }
  return w.AudioContext ?? w.webkitAudioContext ?? null
}
function storage(): Storage | null {
  try { return typeof window !== 'undefined' ? window.localStorage : null } catch { return null }
}

export function useWheelSound(locale: string) {
  /** 音效開著（工具列的鈕） */
  const enabled = ref(true)
  const key = persistKeyFor(PREF_NAME, locale)

  let ctx: Ctx | null = null
  const raw: Partial<Record<SoundName, Promise<ArrayBuffer | null>>> = {}
  const buffers: Partial<Record<SoundName, AudioBuffer>> = {}
  const decoding: Partial<Record<SoundName, Promise<void>>> = {}
  let lastTick = -Infinity
  let disposed = false

  /** 音檔先抓下來（不 decode）；抓過就不再抓，抓不到就忘掉，下次再抓 */
  function fetchAll() {
    if (typeof fetch !== 'function') return
    for (const name of Object.keys(SOUNDS) as SoundName[]) {
      if (raw[name]) continue
      const p = fetch(SOUNDS[name].url).then((r) => (r.ok ? r.arrayBuffer() : null)).catch(() => null)
      raw[name] = p
      void p.then((ab) => { if (!ab && raw[name] === p) delete raw[name] })
    }
  }
  /** 轉盤上有項目了（use-wheel.ts）：音效開著就先把音檔抓下來 */
  function prepare() {
    if (enabled.value) fetchAll()
  }

  function decode(name: SoundName) {
    if (!ctx || buffers[name] || decoding[name]) return
    const c = ctx
    fetchAll()
    decoding[name] = (raw[name] ?? Promise.resolve(null))
      // decodeAudioData 會把 ArrayBuffer 轉移掉：給它一份副本，這份留著
      .then((ab) => (ab ? c.decodeAudioData(ab.slice(0)) : null))
      .then((buf) => { if (buf && !disposed) buffers[name] = buf })
      .catch(() => {})
      // 沒解出來（抓不到、壞檔）：不記住，下次按「轉」再試
      .finally(() => { if (!buffers[name]) delete decoding[name] })
  }

  /** 在使用者手勢裡呼叫（按「轉」）：建 AudioContext、resume、開始 decode。關著時什麼都不做 */
  function unlock() {
    if (!enabled.value || disposed) return
    if (ctx && ctx.state === 'closed') ctx = null
    if (!ctx) {
      const C = audioCtor()
      if (!C) return
      try { ctx = new C() } catch { ctx = null; return }
    }
    // suspended，或 iOS Safari 的 interrupted（接電話、切 App 之後）：都要在手勢裡 resume
    if (ctx.state !== 'running') void ctx.resume().catch(() => {})
    decode('tick')
    decode('end')
  }

  function play(name: SoundName) {
    if (!enabled.value || !ctx || ctx.state !== 'running') return
    if (typeof document !== 'undefined' && document.hidden) return
    const buf = buffers[name]
    if (!buf) return
    try {
      const src = ctx.createBufferSource()
      src.buffer = buf
      const g = ctx.createGain()
      g.gain.value = SOUNDS[name].gain
      src.connect(g).connect(ctx.destination)
      src.start()
    } catch { /* 放不出來就算了 */ }
  }

  /** 指針經過一格（use-wheel.ts 的每一格動畫算出來的） */
  function tick(now: number) {
    if (now - lastTick < TICK_GAP_MS) return
    lastTick = now
    play('tick')
  }
  /** 轉盤停下、公布結果。第一轉音檔可能還在 decode、resume 還沒好：等一下再放，最多 END_WAIT_MS */
  function end() {
    lastTick = -Infinity
    const c = ctx
    if (!enabled.value || !c) return
    if (buffers.end && c.state === 'running') { play('end'); return }
    const asked = Date.now()
    void Promise.all([decoding.end ?? null, c.state === 'running' ? null : c.resume().catch(() => {})]).then(() => {
      if (ctx === c && Date.now() - asked <= END_WAIT_MS) play('end')
    })
  }

  function toggle() {
    enabled.value = !enabled.value
    try { storage()?.setItem(key, enabled.value ? '1' : '0') } catch { /* 存不了就只在這一頁有效 */ }
    // 打開的那一下也是手勢：先抓音檔、順便 unlock，下一轉一開始就有聲音
    if (enabled.value) unlock()
  }

  onMounted(() => {
    try { if (storage()?.getItem(key) === '0') enabled.value = false } catch { /* 讀不到就照預設開 */ }
  })
  onBeforeUnmount(() => {
    disposed = true
    void ctx?.close().catch(() => {})
    ctx = null
  })

  return { enabled, prepare, unlock, tick, end, toggle }
}

export type WheelSound = ReturnType<typeof useWheelSound>
