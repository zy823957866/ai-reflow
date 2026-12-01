import assert from 'node:assert/strict'
import test from 'node:test'
import { AppError } from '@ai-reflow/core'
import {
  isSecretRef,
  normalizeAuthHeader,
  resolveMcpEnvToken,
  resolveSecretRef,
} from '../../packages/platform/src/secrets'

test('secret://env resolves an environment variable', async () => {
  const value = await resolveSecretRef('secret://env/PLUGIN_API_KEY', {
    PLUGIN_API_KEY: 'sk-test',
  })

  assert.equal(value, 'sk-test')
})

test('secret://env reports a missing variable', async () => {
  await assert.rejects(
    resolveSecretRef('secret://env/MISSING_KEY', {}),
    (error: unknown) => error instanceof AppError && error.code === 'SECRET_NOT_FOUND',
  )
})

test('secret://workspace is rejected until the runtime supports it', async () => {
  await assert.rejects(
    resolveSecretRef('secret://workspace/linear', {}),
    (error: unknown) =>
      error instanceof AppError && error.code === 'SECRET_SOURCE_UNSUPPORTED',
  )
})

test('isSecretRef only matches complete references', () => {
  assert.equal(isSecretRef('secret://env/PLUGIN_API_KEY'), true)
  assert.equal(isSecretRef('Bearer secret://env/PLUGIN_API_KEY'), false)
  assert.equal(isSecretRef('secret://env/PLUGIN API KEY'), false)
})

test('MCP token fallback follows the plugin slug convention', () => {
  assert.equal(
    resolveMcpEnvToken('writing-diary', null, {
      AI_REFLOW_MCP_WRITING_DIARY_TOKEN: 'token-a',
    }),
    'token-a',
  )
  assert.equal(
    resolveMcpEnvToken('writing-diary', null, {}),
    undefined,
  )
})

test('bare authorization tokens gain a Bearer prefix', () => {
  assert.equal(normalizeAuthHeader('Authorization', 'sk-test'), 'Bearer sk-test')
  assert.equal(normalizeAuthHeader('authorization', 'Bearer sk-test'), 'Bearer sk-test')
  assert.equal(normalizeAuthHeader('X-API-Key', 'sk-test'), 'sk-test')
})
