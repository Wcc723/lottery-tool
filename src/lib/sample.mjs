// 範例資料：一看就是假的（站長 2026-12-02「可以看起更假一點（比如說用戶 A、用戶 B」）。
// 名字的樣式在訊息檔 messages/tool 的 sample.*（zh-tw「用戶 {x}」、en「User {x}」「Student {x}」），這裡只負責編號，
// 各功能的 sample.mjs 用這裡的函式組自己的範例，不自己發明假名字。純函式，src/lib/sample.test.mjs。

/** 試算表欄名：0 → A、25 → Z、26 → AA、27 → AB、701 → ZZ、702 → AAA */
export function columnLabel(i) {
  if (!Number.isInteger(i) || i < 0) throw new RangeError(`columnLabel 要非負整數：${i}`)
  let n = i + 1
  let out = ''
  while (n > 0) {
    const r = (n - 1) % 26
    out = String.fromCharCode(65 + r) + out
    n = Math.floor((n - 1) / 26)
  }
  return out
}

/** 把樣式裡的 {x}、{n} 換掉：fill('用戶 {x}', { x: 'A' }) → '用戶 A' */
export const fill = (pattern, values) => String(pattern).replace(/\{(\w+)\}/g, (m, k) => (k in values ? String(values[k]) : m))

/**
 * count 個範例名字：用戶 A、用戶 B…用戶 Z、用戶 AA…（照 pattern）。
 * repeat 列的位置（0 起算）會再出現一次，示範「同名」提醒：預設 [2, 5] 是用戶 C、用戶 F 各兩個。
 * 重複的那個放在原本那個後面第 5 個位置，總數剛好是 count
 */
export function sampleNames(count, pattern, { repeat = [2, 5] } = {}) {
  const reps = repeat.filter((r) => r < count - repeat.length)
  const unique = Array.from({ length: Math.max(0, count - reps.length) }, (_, i) => fill(pattern, { x: columnLabel(i) }))
  const out = [...unique]
  for (const r of [...reps].sort((a, b) => b - a)) out.splice(Math.min(r + 6, out.length), 0, unique[r])
  return out.slice(0, count)
}

/** 第 i 個人的範例分組：部門 1 到部門 groups 輪流（照 pattern，例如「部門 {n}」） */
export const sampleGroup = (i, pattern, groups = 4) => fill(pattern, { n: (i % groups) + 1 })

/** 留言範例的帳號：@user_a、@user_b…@user_aa（全小寫、ASCII，跟語系無關） */
export const sampleHandle = (i) => `@user_${columnLabel(i).toLowerCase()}`
