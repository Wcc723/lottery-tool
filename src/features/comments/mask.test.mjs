// node --test src/features/comments/mask.test.mjs：公告的遮帳號（設計稿的規則）
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mask, maskHandle, maskName } from './mask.mjs'

test('帳號：8 個字以上留前 4 後 2、5 到 7 個字留前 2 後 1、更短只留第 1 個', () => {
  assert.equal(mask('@user_a'), '@us****a')
  assert.equal(mask('@user_ab'), '@us****b')
  assert.equal(mask('@user_abc'), '@user****bc')
  assert.equal(mask('@my.shop'), '@my****p')
  assert.equal(mask('@abc12'), '@ab****2')
  assert.equal(mask('@bob'), '@b****')
  assert.equal(maskHandle('a'), 'a****')
})

test('Facebook 的名字：留頭尾，空白合併', () => {
  assert.equal(mask('用戶 A'), '用**A')
  assert.equal(mask('用戶  AB'), '用戶****B')
  assert.equal(mask('甲乙'), '甲*')
  assert.equal(mask('甲'), '甲*')
  assert.equal(maskName('甲乙丙'), '甲*丙')
  assert.equal(mask(''), '*')
  assert.equal(mask(null), '*')
})
