import assert from 'node:assert/strict'
import test from 'node:test'
import { difyImportRequestSchema } from '../../apps/server/src/dify-market'

test('Dify import accepts activation with plaintext credentials', () => {
  assert.deepEqual(
    difyImportRequestSchema.parse({
      pluginId: 'langgenius/jina_tool',
      methodIds: ['jina_reader'],
      activate: true,
      credentials: [{
        key: 'api_key',
        value: 'jina-secret',
        authType: 'api-key',
      }],
    }),
    {
      pluginId: 'langgenius/jina_tool',
      methodIds: ['jina_reader'],
      activate: true,
      credentials: [{
        key: 'api_key',
        value: 'jina-secret',
        authType: 'api-key',
      }],
    },
  )
})

test('Dify import rejects credentials without activation', () => {
  assert.equal(
    difyImportRequestSchema.safeParse({
      pluginId: 'langgenius/jina_tool',
      methodIds: ['jina_reader'],
      credentials: [{ key: 'api_key', value: 'jina-secret' }],
    }).success,
    false,
  )
})

test('Dify import rejects empty or legacy credential shapes', () => {
  for (const credentials of [
    [{ key: 'api_key', value: '   ' }],
    [{ key: 'api_key', secretRef: 'secret://env/JINA_API_KEY' }],
  ]) {
    assert.equal(
      difyImportRequestSchema.safeParse({
        pluginId: 'langgenius/jina_tool',
        methodIds: ['jina_reader'],
        activate: true,
        credentials,
      }).success,
      false,
    )
  }
})
