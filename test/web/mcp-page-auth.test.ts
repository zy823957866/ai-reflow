import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'

const pageSource = readFileSync(
  new URL('../../apps/web/src/pages/McpPage.vue', import.meta.url),
  'utf8',
)
const apiSource = readFileSync(
  new URL('../../apps/web/src/services/reflowApi.ts', import.meta.url),
  'utf8',
)

test('mcp add dialog offers bearer and api-key authentication', () => {
  assert.match(pageSource, /<SelectItem value="none">/)
  assert.match(pageSource, /<SelectItem value="bearer">/)
  assert.match(pageSource, /<SelectItem value="api-key">/)
})

test('bearer servers submit an authorization header mapped to the secret ref', () => {
  assert.match(pageSource, /newServer\.authType === 'bearer'/)
  assert.match(pageSource, /\{ Authorization: secretRef \}/)
  assert.match(apiSource, /authType\?: 'none' \| 'bearer' \| 'api-key'/)
  assert.match(apiSource, /headers\?: Record<string, string>/)
})

