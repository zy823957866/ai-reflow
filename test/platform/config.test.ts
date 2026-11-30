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

test('WEB_ORIGIN accepts a comma-separated origin list', () => {
  const environment = loadEnvironment({
    ...baseEnvironment,
    WEB_ORIGIN: ' https://app.example.com/ , http://127.0.0.1:5174 , https://app.example.com ',
  })

  assert.deepEqual(environment.WEB_ORIGIN, [
    'https://app.example.com',
    'http://127.0.0.1:5174',
  ])
})

test('WEB_ORIGIN rejects an origin that includes a path', () => {
  assert.throws(
    () => loadEnvironment({
      ...baseEnvironment,
      WEB_ORIGIN: 'https://app.example.com/admin',
    }),
    /WEB_ORIGIN_INVALID/,
  )
})

test('WEB_ORIGIN rejects a value without a scheme', () => {
  assert.throws(
    () => loadEnvironment({
      ...baseEnvironment,
      WEB_ORIGIN: 'app.example.com',
    }),
    /WEB_ORIGIN_INVALID/,
  )
})

test('MCP anonymous access is disabled by default', () => {
  const environment = loadEnvironment(baseEnvironment)

  assert.equal(environment.MCP_ALLOW_UNAUTHENTICATED, false)
})

test('MCP anonymous access can be enabled explicitly', () => {
  const environment = loadEnvironment({
    ...baseEnvironment,
    MCP_ALLOW_UNAUTHENTICATED: 'true',
  })

  assert.equal(environment.MCP_ALLOW_UNAUTHENTICATED, true)
})
