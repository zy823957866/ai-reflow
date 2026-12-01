import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'

const pageSource = readFileSync(
  new URL('../../apps/web/src/pages/models/index.vue', import.meta.url),
  'utf8',
)
const dialogSource = readFileSync(
  new URL('../../apps/web/src/pages/models/components/ModelConnectionDialog.vue', import.meta.url),
  'utf8',
)
const apiSource = readFileSync(
  new URL('../../apps/web/src/pages/models/api/index.ts', import.meta.url),
  'utf8',
)

test('models page keeps a single action error surface', () => {
  assert.doesNotMatch(pageSource, /loadError/)
})

test('model dialog places API Key above Base URL', () => {
  const apiKeyIndex = dialogSource.indexOf('id="model-connection-api-key"')
  const baseUrlIndex = dialogSource.indexOf('id="model-connection-base-url"')
  assert.ok(apiKeyIndex >= 0, 'API Key 输入框必须存在。')
  assert.ok(baseUrlIndex >= 0, 'Base URL 输入框必须存在。')
  assert.ok(apiKeyIndex < baseUrlIndex, 'API Key 必须位于 Base URL 之前。')
})

test('default model is an editable combobox with provider discovery', () => {
  assert.match(dialogSource, /role="combobox"/)
  assert.match(dialogSource, /拉取供应商可用模型/)
  assert.match(dialogSource, /discoverModelConnection/)
})

test('edit dialog loads the saved API Key into the form', () => {
  assert.match(dialogSource, /revealModelConnectionApiKey/)
  assert.match(dialogSource, /loadStoredApiKey/)
  assert.match(dialogSource, /apiKey !== originalApiKey/)
  assert.match(apiSource, /revealModelConnectionApiKey/)
})

test('model connection form no longer lets users edit capabilities', () => {
  assert.doesNotMatch(dialogSource, /capabilities/)
  assert.doesNotMatch(dialogSource, /CheckboxGroup/)
  assert.doesNotMatch(apiSource, /capabilities/)
})
