// node --test src/lib/keys.test.mjs：全域快捷鍵要不要理 keydown（原型 ns.js 的 shouldIgnoreKey）。用最小的假 DOM，不開瀏覽器
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { isActivationKey, isTypingTarget, shouldIgnoreKey, topModal } from './keys.mjs'

/**
 * 假元素：tag、屬性、父元素；closest 只認這裡用到的選擇器
 * @param {string} tag
 * @param {Record<string, string>} [attrs]
 * @param {any} [parent]
 */
function el(tag, attrs = {}, parent = null) {
  /** @type {any} */
  const node = {
    tag, attrs, parent, ownerDocument: null,
    /** @param {string} sel */
    matches(sel) {
      if (sel === ':modal') return attrs.modal === 'true'
      return sel.split(',').map((s) => s.trim()).some((s) => {
        if (s === tag) return true
        if (s === 'a[href]') return tag === 'a' && 'href' in attrs
        if (s === 'dialog[open]') return tag === 'dialog' && 'open' in attrs
        const m = /^\[([a-z-]+)(?:="([^"]*)")?\]$/.exec(s)
        return !!m && m[1] in attrs && (m[2] === undefined || attrs[m[1]] === m[2])
      })
    },
    /** @param {string} sel */
    closest(sel) {
      for (let n = node; n; n = n.parent) if (n.matches(sel)) return n
      return null
    },
    /** @param {any} other */
    contains(other) {
      for (let n = other; n; n = n.parent) if (n === node) return true
      return false
    },
  }
  return node
}

/** 假 document：querySelectorAll('dialog[open]') 回開著的 dialog @param {any[]} all */
function doc(all) {
  const d = { querySelectorAll: (/** @type {string} */ sel) => all.filter((n) => n.matches(sel)) }
  for (const n of all) n.ownerDocument = d
  return d
}

/** @param {string} key @param {any} target @param {object} [more] */
const ev = (key, target, more = {}) => ({ key, target, defaultPrevented: false, ...more })

test('打字、修飾鍵、輸入法選字、已處理的事件都不理', () => {
  const body = el('body')
  const input = el('input', {}, body)
  const editable = el('div', { contenteditable: 'true' }, body)
  doc([body, input, editable])
  assert.equal(shouldIgnoreKey(ev(' ', input)), true)
  assert.equal(shouldIgnoreKey(ev('z', editable)), true)
  assert.equal(shouldIgnoreKey(ev(' ', body, { ctrlKey: true })), true)
  assert.equal(shouldIgnoreKey(ev(' ', body, { metaKey: true })), true)
  assert.equal(shouldIgnoreKey(ev(' ', body, { isComposing: true })), true)
  assert.equal(shouldIgnoreKey(ev(' ', body, { defaultPrevented: true })), true)
  assert.equal(shouldIgnoreKey(null), true)
  assert.equal(shouldIgnoreKey(ev(' ', body)), false)
  assert.equal(isTypingTarget(input), true)
  assert.equal(isTypingTarget(body), false)
})

test('空白鍵、Enter 按在按鈕或分頁上留給那個元件，字母照樣理', () => {
  const body = el('body')
  const button = el('button', {}, body)
  const tab = el('a', { role: 'tab' }, body)
  const span = el('span', {}, button)
  doc([body, button, tab, span])
  assert.equal(shouldIgnoreKey(ev(' ', button)), true)
  assert.equal(shouldIgnoreKey(ev('Enter', span)), true, '按鈕裡面的元素也算')
  assert.equal(shouldIgnoreKey(ev('Spacebar', tab)), true)
  assert.equal(shouldIgnoreKey(ev('z', button)), false)
  assert.equal(isActivationKey('Enter'), true)
  assert.equal(isActivationKey('n'), false)
})

test('modal dialog 開著：root 在那個 dialog 裡才理；非 modal 的 dialog 不擋', () => {
  const body = el('body')
  const stage = el('dialog', { open: '', modal: 'true' }, body)
  const stageRoot = el('div', {}, stage)
  const focus = el('div', {}, stageRoot)
  const hostRoot = el('section', {}, body)
  doc([body, stage, stageRoot, focus, hostRoot])
  assert.equal(shouldIgnoreKey(ev(' ', focus), { root: stageRoot }), false, '投影畫面的空白鍵')
  assert.equal(shouldIgnoreKey(ev(' ', focus), { root: hostRoot }), true, '投影開著時主持台的快捷鍵不理')
  assert.equal(shouldIgnoreKey(ev(' ', focus)), true, '沒給 root 的全頁快捷鍵不理')

  const confirm = el('dialog', { open: '', modal: 'true' }, body)
  const ok = el('div', {}, confirm)
  doc([body, stage, stageRoot, focus, hostRoot, confirm, ok])
  assert.equal(topModal(ok.ownerDocument, ok), confirm)
  assert.equal(shouldIgnoreKey(ev(' ', ok), { root: stageRoot }), true, '投影上面又開了確認框')

  const nonModal = el('dialog', { open: '' }, body)
  const inner = el('div', {}, nonModal)
  doc([body, nonModal, inner, hostRoot])
  assert.equal(shouldIgnoreKey(ev(' ', inner), { root: hostRoot }), false)
  assert.equal(topModal(null, null), null)
})
