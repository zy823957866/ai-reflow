import assert from 'node:assert/strict'
import test from 'node:test'
import { loadEnvironment } from '@ai-reflow/platform'

const baseEnvironment = {
  DATABASE_URL: 'postgresql://postgres:postgres@127.0.0.1:5432/reflow',
  DEFAULT_USER_ID: '00000000-0000-7000-8000-000000000001',
  ENCRYPTION_KEY: '0123456789abcdef',
}

test('an empty SESSION_SECRET is treated as unset', () => {
  const environment = loadEnvironment({
    ...baseEnvironment,
    SESSION_SECRET: '',
  })

  assert.equal(environment.SESSION_SECRET, undefined)
})

test('a configured SESSION_SECRET is preserved', () => {
  const environment = loadEnvironment({
    ...baseEnvironment,
    SESSION_SECRET: 'a-separate-session-secret',
  })

  assert.equal(environment.SESSION_SECRET, 'a-separate-session-secret')
})
