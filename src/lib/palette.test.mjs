// node --test src/lib/palette.test.mjs：色票（原型 core.test.mjs 的 palette）與 shared/tokens 對得上
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { PALETTE, PALETTE_ORDER, TONE_KEYS, isToneKey, nextTone, tone, toneCss, toneStyle } from './palette.mjs'

const tokens = JSON.parse(readFileSync(new URL('../shared/tokens/tokens.json', import.meta.url), 'utf8'))

test('十個色調、順序、nextTone', () => {
  assert.equal(PALETTE.length, 10)
  assert.equal(tone('cyan').base, '#0AA2C0')
  assert.equal(tone('nope').key, 'blue', '不認得的回藍色')
  assert.equal(nextTone(['green', 'cyan']), 'indigo')
  assert.equal(nextTone([]), 'green')
  assert.equal(nextTone(PALETTE_ORDER), 'green', '九個都用過就照數量輪')
  assert.ok(!PALETTE_ORDER.includes('blue'), '藍色留給介面')
  assert.equal(isToneKey('teal'), true)
  assert.equal(isToneKey('gold'), false)
  for (const t of PALETTE) for (const v of Object.values(t)) if (v !== t.key) assert.match(v, /^#[0-9A-F]{6}$/)
})

test('toneStyle 的變數；用到 token 的地方 fallback 跟 tokens.json 同值', () => {
  const s = toneStyle('green')
  assert.equal(s['--lt-tone'], 'var(--cs-green-500, #198754)')
  assert.equal(s['--lt-tone-ink'], '#FFFFFF')
  assert.deepEqual(Object.keys(s), ['--lt-tone', '--lt-tone-ink', '--lt-tone-soft', '--lt-tone-line', '--lt-tone-track', '--lt-tone-text', '--lt-tone-edge'])
  assert.equal(toneStyle('cyan')['--lt-tone-soft'], '#E6F6F9', 'token 沒有的照設計稿寫 hex')
  assert.equal(toneStyle('orange', '--x')['--x-ink'], 'var(--cs-gray-900, #212529)')
  for (const key of TONE_KEYS) {
    for (const field of /** @type {const} */ (['base', 'ink', 'soft', 'line', 'track', 'text', 'edge'])) {
      const css = toneCss(key, field)
      const m = /^var\(--cs-([a-z]+)-(\d+), (#[0-9A-F]{6})\)$/.exec(css)
      if (!m) { assert.equal(css, tone(key)[field]); continue }
      assert.equal(tokens.color.scale[m[1]][m[2]], m[3], `${key}.${field} 對到 --cs-${m[1]}-${m[2]}`)
      assert.equal(m[3], tone(key)[field])
    }
  }
})
