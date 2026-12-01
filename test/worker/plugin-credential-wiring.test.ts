import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'

function readSource(relativePath: string) {
  return readFileSync(
    new URL(`../../${relativePath}`, import.meta.url),
    'utf8',
  )
}

test('worker plugin execution resolves database credentials through the shared helper', () => {
  const source = readSource('apps/worker/src/runtime-services.ts')

  assert.match(source, /resolvePluginCredentialValue/)
  assert.doesNotMatch(source, /readExternalSecretReference/)
  assert.match(source, /PLUGIN_CREDENTIAL_MISSING/)
})

test('plugin debugging resolves database credentials through the shared helper', () => {
  const source = readSource('packages/platform/src/plugin-debug.ts')

  assert.match(source, /resolvePluginCredentialValue/)
  assert.doesNotMatch(source, /readExternalSecretReference/)
  assert.match(source, /PLUGIN_CREDENTIAL_MISSING/)
})
