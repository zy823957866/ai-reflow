import assert from 'node:assert/strict'
import test from 'node:test'
import { pluginInstallUpdateSchema } from '@ai-reflow/core'

test('plugin install updates accept a plaintext credential value', () => {
  assert.deepEqual(
    pluginInstallUpdateSchema.parse({
      credentials: [{
        key: 'api_key',
        value: 'sk-live-secret',
        authType: 'api-key',
      }],
    }),
    {
      credentials: [{
        key: 'api_key',
        value: 'sk-live-secret',
        authType: 'api-key',
      }],
    },
  )
})

test('plugin install updates keep accepting legacy secret references', () => {
  assert.deepEqual(
    pluginInstallUpdateSchema.parse({
      credentials: [{
        key: 'api_key',
        secretRef: 'secret://env/PLUGIN_API_KEY',
      }],
    }),
    {
      credentials: [{
        key: 'api_key',
        secretRef: 'secret://env/PLUGIN_API_KEY',
      }],
    },
  )
})

test('plugin install updates reject missing or ambiguous credential values', () => {
  assert.equal(
    pluginInstallUpdateSchema.safeParse({
      credentials: [{ key: 'api_key' }],
    }).success,
    false,
  )
  assert.equal(
    pluginInstallUpdateSchema.safeParse({
      credentials: [{
        key: 'api_key',
        value: 'sk-live-secret',
        secretRef: 'secret://env/PLUGIN_API_KEY',
      }],
    }).success,
    false,
  )
  assert.equal(
    pluginInstallUpdateSchema.safeParse({
      credentials: [{ key: 'api_key', value: '   ' }],
    }).success,
    false,
  )
})
