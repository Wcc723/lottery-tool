// 「抽法」選單（工具卡上方那一排）的唯一來源：順序、哪些是首頁的同頁模式（#hash）、哪些是子頁。
// 站長 2026-12-02：主頁是工具，不是入口頁；順序是名單抽獎、號碼 1 到 N、轉盤、分組、留言抽獎，同一頁的模式用 #list、#numbers
// 切換、網址不變，轉盤、分組是真的連結；還沒上線的抽法不顯示；en 頁同一排是 Name picker、Numbers 1 to N、Groups、Seating chart
// （en 首頁加開號碼模式是同日的決定；名單分頁原本叫 Lucky draw，2026-12-02 照 Neon 的決定改名，workspace 的 copy/title/final.json）。
// 排座位（站長同日「也做繁中換座位」）排在分組後面：同樣是老師用的班級名單工具，en 那一排也是 Groups 接 Seating chart。
// 是非轉盤（2026-12-23，workspace 待確認 Q17「兩種轉盤照做」）接在轉盤後面：同一個轉盤，只有是與否。
// 抽號碼與數字轉盤（numpick，2026-12-24）接在兩種轉盤後面：首頁的 numbers 是照獎項抽號碼，這一頁打開就抽、不設獎項，兩個 id 不要混。
// 留言抽獎原本是首頁的 #comments，站長 2026-12-03「這個也用獨立路由」改成子頁 /lottery-tool/comments/（只有 zh-tw），位置照舊在最後；
// 舊網址 /lottery-tool/#comments 由首頁掛載後換到新網址（MOVED_HASHES、movedHashTarget，use-mode-hash.ts）。
// 純函式，src/features/modes/modes.test.mjs；tool.config.mjs 的 perLocaleKeys 也從這裡算 messages/tool 的 modes.* 要有哪些 key。

/** 全部的抽法，照分頁列的順序。hash 有值的是首頁的同頁模式，沒有的是子頁（page 是 tool.config.mjs 的頁 id） */
export const MODES = [
  { id: 'list', page: 'home', hash: 'list' },
  { id: 'numbers', page: 'home', hash: 'numbers' },
  { id: 'wheel', page: 'wheel', hash: null },
  { id: 'yesno', page: 'yesno', hash: null },
  { id: 'numpick', page: 'numpick', hash: null },
  { id: 'teams', page: 'teams', hash: null },
  { id: 'seats', page: 'seats', hash: null },
  { id: 'comments', page: 'comments', hash: null },
]

/** 首頁沒有 hash（或 hash 不認得）時的模式；SSR 一律畫這個，hash 在 onMounted 才套用，不會 hydration mismatch */
export const DEFAULT_MODE = 'list'

/**
 * 各語系首頁開哪些同頁模式；沒列的語系只有名單抽獎。en 有 Name picker 與號碼 1 到 N（站長 2026-12-02 的決定，build-plan 第 16 節）。
 * tool.config.mjs 的 perLocaleKeys 從這裡算：開了號碼的語系 messages/home 要有 numbers.*、tool 要有 modes.numbers
 */
export const HOME_MODES = { 'zh-tw': ['list', 'numbers'], en: ['list', 'numbers'] }
export const homeModesOf = (code) => HOME_MODES[code] ?? [DEFAULT_MODE]

/** 這個語系的抽法 id，照 MODES 的順序。pageIds 是這個語系有產生的頁（entry.nav 的 page），沒產生的子頁不列 */
export function modeIds(code, pageIds) {
  const home = homeModesOf(code)
  return MODES
    .filter((m) => (m.hash ? pageIds.includes(m.page) && home.includes(m.id) : pageIds.includes(m.page)))
    .map((m) => m.id)
}

/**
 * 搬成子頁的舊首頁模式：舊網址的 hash → 子頁的頁 id（tool.config.mjs）。#comments 是 2026-12-03 之前留言抽獎的網址；
 * hash 不會送到伺服器，沒辦法在伺服器轉址，由首頁掛載後換頁（use-mode-hash.ts）
 */
export const MOVED_HASHES = Object.freeze({ comments: 'comments' })

/**
 * 首頁的 hash 是搬走的模式、而且這個語系有那一頁時，回那一頁的完整網址（nav 是 plan 的 entry.nav），不然 null。
 * 只認 MOVED_HASHES 的字，網址一律取自 nav，不會把網址裡其他東西帶過去
 * @param {unknown} hash location.hash
 * @param {readonly { page: string, href: string }[]} nav
 * @returns {string | null}
 */
export function movedHashTarget(hash, nav) {
  const id = String(hash ?? '').replace(/^#/, '').trim().toLowerCase()
  const page = Object.hasOwn(MOVED_HASHES, id) ? MOVED_HASHES[/** @type {keyof typeof MOVED_HASHES} */ (id)] : null
  return (page && nav.find((n) => n.page === page)?.href) || null
}

/** location.hash → 首頁模式；不認得、或這個語系沒開的都回 DEFAULT_MODE。只接受 MODES 裡的字，不會把使用者輸入帶進畫面 */
export function modeFromHash(hash, code) {
  const id = String(hash ?? '').replace(/^#/, '').trim().toLowerCase()
  return homeModesOf(code).includes(id) ? id : DEFAULT_MODE
}

/**
 * 分頁列的每一格：{ id, href, current }。
 *   nav 是 plan 算好的 entry.nav（這個語系有產生的頁與完整網址），page 是目前的頁 id，mode 是首頁目前的模式。
 *   首頁上的同頁模式連 #hash（不換頁）；其他頁連到首頁時，名單抽獎連首頁本身、其他模式連首頁加 #hash。
 *   current：首頁的模式是 'true'（同一頁的不同狀態），子頁是 'page'，其他是 null，直接給 aria-current
 */
export function modeTabs({ code, nav, page, mode = DEFAULT_MODE }) {
  const hrefOf = new Map(nav.map((n) => [n.page, n.href]))
  const onHome = page === 'home'
  return modeIds(code, [...hrefOf.keys()]).map((id) => {
    const m = MODES.find((x) => x.id === id)
    if (m.hash) {
      const home = hrefOf.get(m.page)
      const href = onHome ? `#${m.hash}` : m.id === DEFAULT_MODE ? home : `${home}#${m.hash}`
      return { id, href, current: onHome && mode === id ? 'true' : null }
    }
    return { id, href: hrefOf.get(m.page), current: page === m.page ? 'page' : null }
  })
}
