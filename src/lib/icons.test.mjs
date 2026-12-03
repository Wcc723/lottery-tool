// node --test src/lib/icons.test.mjs：圖示（原型 core.test.mjs 的 icons）
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { ICONS, ICON_NAMES, ICON_SVG_ATTRS, iconShapes, iconStroke, iconSvg } from './icons.mjs'

const REQUIRED = ['list', 'hash', 'wheel', 'team', 'chat', 'seat', 'copy', 'download', 'undo', 'redo', 'fullscreen', 'projector',
  'plus', 'minus', 'trash', 'drag', 'close', 'check', 'play', 'pause', 'edit', 'shuffle', 'user-x', 'gift', 'chevron-up',
  'chevron-down', 'keyboard', 'info', 'settings', 'eye', 'eye-off', 'print', 'upload', 'warning']

test('原型用到的圖示都在，字串是 aria-hidden 的線條 SVG', () => {
  for (const n of REQUIRED) {
    assert.ok(ICONS[n], `圖示 ${n}`)
    assert.match(iconSvg(n), /^<svg aria-hidden="true" focusable="false" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor"/)
  }
  assert.match(iconSvg('plus', { size: 16 }), /width="16" height="16" .*stroke-width="2.5"/)
  assert.equal(ICON_NAMES.length, Object.keys(ICONS).length)
  assert.equal(ICON_SVG_ATTRS['aria-hidden'], 'true')
})

test('iconShapes 拆成節點：只有 path、circle、rect，屬性是常數', () => {
  for (const n of ICON_NAMES) {
    const shapes = iconShapes(n)
    assert.ok(shapes.length > 0, n)
    for (const s of shapes) {
      assert.ok(['path', 'circle', 'rect'].includes(s.tag), `${n} 有 ${s.tag}`)
      for (const v of Object.values(s.attrs)) assert.doesNotMatch(v, /[<>"]/)
    }
  }
  assert.deepEqual(iconShapes('check'), [{ tag: 'path', attrs: { d: 'M5 12l5 5 9-10' } }])
  assert.equal(iconShapes('check'), iconShapes('check'), '有快取')
  assert.equal(iconStroke('drag'), 3)
  assert.equal(iconStroke('copy'), 2)
})
