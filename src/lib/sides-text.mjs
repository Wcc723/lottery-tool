// @ts-check
// 右邊那欄姓名有誰：「右邊這欄有 20 人：王大同、李美玉、林春生…」。提問框（SidesNote）和轉盤共用；太長的名字截短
const SHOWN = 3
const MAX = 24

/**
 * @param {(key: string, params?: Record<string, string | number>) => string} t
 * @param {string[]} all 右邊那欄的人（lib/names.mjs 的 sides.who，不重複）
 * @param {number} more 說要算會多幾個人（同名的各算一個）
 */
export function whoText(t, all, more) {
  const names = all.slice(0, SHOWN).map((n) => { const c = [...n]; return c.length > MAX ? `${c.slice(0, MAX - 1).join('')}…` : n })
  return t('tool.sides.who', { n: more, names: names.join(t('tool.sides.sep')) + (all.length > SHOWN ? '…' : '') })
}
