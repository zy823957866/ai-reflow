import assert from 'node:assert/strict'
import test from 'node:test'
import { hashPassword, verifyPassword } from '@ai-reflow/platform'

test('password hashing stores a scrypt digest that verifies the original value', () => {
  const first = hashPassword('123456')
  const second = hashPassword('123456')

  assert.match(first, /^scrypt\$[a-f0-9]{32}\$[a-f0-9]{128}$/)
  assert.notEqual(first, second)
  assert.equal(verifyPassword('123456', first), true)
  assert.equal(verifyPassword('654321', first), false)
})

test('password verification rejects malformed stored values', () => {
  assert.equal(verifyPassword('123456', ''), false)
  assert.equal(verifyPassword('123456', 'plain-text'), false)
  assert.equal(verifyPassword('123456', 'scrypt$bad$value'), false)
})
