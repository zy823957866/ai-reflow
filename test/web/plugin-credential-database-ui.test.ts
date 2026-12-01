import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'

function readSource(relativePath: string) {
  return readFileSync(
    new URL(`../../${relativePath}`, import.meta.url),
    'utf8',
  )
}

test('Dify preview collects real credential values and activates the plugin', () => {
  const page = readSource('apps/web/src/pages/plugins/dify/index.vue')
  const api = readSource('apps/web/src/services/reflowApi.ts')
  const field = readSource(
    'apps/web/src/pages/plugins/components/PluginCredentialField.vue',
  )

  assert.match(page, /credentialValues/)
  assert.match(page, /credentialKeys/)
  assert.match(page, /activate:\s*true/)
  assert.match(page, /credentials:/)
  assert.match(page, /PluginCredentialField/)
  assert.match(page, /clearCredentialInputs/)
  assert.match(field, /props\.field\.type === 'select'/)
  assert.match(field, /['"]password['"]/)
  assert.match(field, /EyeOff|Eye/)
  assert.doesNotMatch(page, /secret:\/\/env\//)
  assert.doesNotMatch(page, /envName/)
  assert.match(api, /credentialKeys:\s*string\[\]/)
  assert.match(api, /type:\s*'secret-input' \| 'select' \| 'text-input'/)
  assert.doesNotMatch(api, /envName:\s*string/)
})

test('plugin credential dialog submits plaintext values for database encryption', () => {
  const dialog = readSource(
    'apps/web/src/pages/plugins/components/PluginCredentialDialog.vue',
  )
  const field = readSource(
    'apps/web/src/pages/plugins/components/PluginCredentialField.vue',
  )

  assert.match(dialog, /加密保存到数据库/)
  assert.match(dialog, /value:\s*/)
  assert.match(dialog, /PluginCredentialField/)
  assert.match(field, /['"]password['"]/)
  assert.doesNotMatch(dialog, /secret:\/\/env\//)
  assert.doesNotMatch(dialog, /isDifyPlugin/)
  assert.doesNotMatch(dialog, /defaultCredentialRef/)
})
