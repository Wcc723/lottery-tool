// 單元測試用的 t：直接讀 messages/teams/<code>.json 與 messages/tool/<code>.json，照 src/i18n/index.ts 的規則代入佔位符、
// 用 Intl.PluralRules 選 $plural 的形式、數字照語系格式化。找不到 key 直接丟錯（畫面上會是 ⟦missing:key⟧）。
// 只給 *.test.mjs import（檔名不是 .test.mjs，node --test 不會把它當測試跑；元件不 import 它）。
// 訊息檔用 JSON import 讀，不用 node:fs（J35 不准 src/ 裡測試檔以外的檔案 import node: 模組）。
import teamsZh from '../../i18n/messages/teams/zh-tw.json' with { type: 'json' }
import teamsEn from '../../i18n/messages/teams/en.json' with { type: 'json' }
import toolZh from '../../i18n/messages/tool/zh-tw.json' with { type: 'json' }
import toolEn from '../../i18n/messages/tool/en.json' with { type: 'json' }
import { LOCALE } from '../../shared/shell/i18n/locales.mjs'
import { formatNumber } from '../../shared/shell/i18n/format.mjs'

/** @type {Record<string, { page: any, tool: any }>} */
const FILES = { 'zh-tw': { page: teamsZh, tool: toolZh }, en: { page: teamsEn, tool: toolEn } }

/** @param {any} obj @param {string} key */
const lookup = (obj, key) => key.split('.').reduce((v, k) => (v && typeof v === 'object' ? v[k] : undefined), obj)

/**
 * @param {string} code 'zh-tw' | 'en'
 * @returns {{ t: (key: string, params?: Record<string, string | number>) => string, page: any, tool: any }}
 */
export function loadMessages(code) {
  const { page, tool } = FILES[code]
  const intl = LOCALE[code].intl
  /** @param {string} key @param {Record<string, string | number>} [params] */
  const t = (key, params = {}) => {
    let v = key.startsWith('tool.') ? lookup(tool, key.slice(5)) : lookup(page, key)
    if (v && typeof v === 'object' && !Array.isArray(v) && '$plural' in v) {
      const form = new Intl.PluralRules(intl).select(Number(params.n))
      v = v.$plural[form] ?? v.$plural.other
    }
    if (typeof v !== 'string') throw new Error(`訊息檔沒有 ${code} ${key}`)
    return v.replace(/\{([a-zA-Z_][\w.]*)\}/g, (m, name) => {
      if (!(name in params)) return m
      const p = params[name]
      return typeof p === 'number' ? formatNumber(p, code) : String(p)
    })
  }
  return { t, page, tool }
}

/** 範例與解析用的字（跟 TeamsTool.vue 一樣從訊息檔取） @param {string} code */
export function sampleTextFor(code) {
  const { t } = loadMessages(code)
  return {
    t,
    sample: /** @type {import('./state.mjs').SampleText} */ ({
      person: t('tool.sample.student'), nameHeader: t('roster.nameHeader'), column: t('sample.column'), values: [t('sample.valueA'), t('sample.valueB')],
    }),
    parse: /** @type {import('./state.mjs').ParseText} */ ({
      defaultLabel: (i) => t('roster.column', { n: i + 1 }), joinNames: code === 'en', nameLabel: t('roster.nameHeader'),
    }),
    dupLabel: (/** @type {string} */ name, /** @type {number} */ n) => t('roster.dupLabel', { name, n }),
  }
}
