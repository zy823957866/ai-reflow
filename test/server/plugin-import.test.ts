import assert from 'node:assert/strict'
import test from 'node:test'
import { AppError } from '@ai-reflow/core'
import { preparePluginSnapshot } from '../../apps/server/src/plugin-import'

test('plugin snapshot import normalizes methods and computes a stable checksum', () => {
  const snapshot = preparePluginSnapshot(validSnapshot())
  const same = preparePluginSnapshot(validSnapshot())

  assert.equal(snapshot.entry.id, 'plugin_demo_weather')
  assert.equal(snapshot.entry.publisher, '示例团队')
  assert.equal(snapshot.version, '1.0.0')
  assert.match(snapshot.checksum, /^sha256:[0-9a-f]{64}$/)
  assert.equal(snapshot.checksum, same.checksum)
  assert.equal(snapshot.manifest.methods instanceof Array, true)
  assert.equal(snapshot.manifest.methods[0].nodeType, 'plugin:plugin_demo_weather:current')
})

test('plugin snapshot import rejects an HTTP host outside network permissions', () => {
  assert.throws(
    () =>
      preparePluginSnapshot(
        validSnapshot({
          permissions: {
            network: ['other.example.com'],
            secrets: ['DEMO_KEY'],
          },
        }),
      ),
    (error: unknown) =>
      error instanceof AppError &&
      error.code === 'PLUGIN_IMPORT_HOST_NOT_ALLOWED' &&
      error.status === 422,
  )
})

test('plugin snapshot import rejects undeclared credential templates', () => {
  assert.throws(
    () =>
      preparePluginSnapshot(
        validSnapshot({
          permissions: {
            network: ['api.example.com'],
          },
        }),
      ),
    (error: unknown) =>
      error instanceof AppError &&
      error.code === 'PLUGIN_IMPORT_SECRET_NOT_DECLARED' &&
      error.status === 422,
  )
})

test('plugin snapshot import rejects reserved server secret names', () => {
  assert.throws(
    () =>
      preparePluginSnapshot(
        validSnapshot({
          permissions: {
            network: ['api.example.com'],
            secrets: ['ENCRYPTION_KEY'],
          },
          methods: [
            {
              id: 'current',
              execution: {
                protocol: 'http',
                method: 'GET',
                url: 'https://api.example.com/weather',
                query: {
                  key: '{{ credentials.ENCRYPTION_KEY }}',
                },
              },
            },
          ],
        }),
      ),
    (error: unknown) =>
      error instanceof AppError &&
      error.code === 'PLUGIN_IMPORT_SECRET_RESERVED' &&
      error.status === 422,
  )
})

test('plugin snapshot import accepts the built-in Dify JSON transform adapter', () => {
  const snapshot = preparePluginSnapshot(
    validSnapshot({
      permissions: {},
      methods: [{
        id: 'json_parse',
        title: 'JSON 解析',
        execution: {
          protocol: 'transform',
          adapter: 'dify-json',
          operation: 'parse',
        },
      }],
    }),
  )

  assert.equal(
    snapshot.manifest.methods[0]?.execution?.protocol,
    'transform',
  )
  assert.equal(
    snapshot.manifest.methods[0]?.execution?.operation,
    'parse',
  )
})

test('plugin snapshot import rejects unknown transform adapters', () => {
  assert.throws(
    () =>
      preparePluginSnapshot(
        validSnapshot({
          permissions: {},
          methods: [{
            id: 'unsafe_transform',
            execution: {
              protocol: 'transform',
              adapter: 'eval-python',
              operation: 'parse',
            },
          }],
        }),
      ),
    (error: unknown) =>
      error instanceof AppError && error.code === 'PLUGIN_IMPORT_INVALID',
  )
})

function validSnapshot(
  overrides: Record<string, unknown> = {},
): Record<string, unknown> {
  return {
    id: 'plugin_demo_weather',
    name: '示例天气',
    publisher: '示例团队',
    summary: '查询示例天气。',
    description: '用于验证插件快照导入。',
    version: '1.0.0',
    category: '实用工具',
    icon: 'cloud',
    accent: 'sky',
    license: 'MIT',
    capabilities: ['天气'],
    permissions: {
      network: ['api.example.com'],
      secrets: ['DEMO_KEY'],
    },
    methods: [
      {
        id: 'current',
        title: '实时天气',
        description: '查询当前天气。',
        inputSchema: {
          type: 'object',
          required: ['city'],
          properties: {
            city: {
              type: 'string',
            },
          },
        },
        execution: {
          protocol: 'http',
          method: 'GET',
          url: 'https://api.example.com/weather',
          query: {
            city: '{{ arguments.city }}',
            key: '{{ credentials.DEMO_KEY }}',
          },
        },
      },
    ],
    ...overrides,
  }
}
