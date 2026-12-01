import assert from 'node:assert/strict'
import test from 'node:test'
import { AppError } from '@ai-reflow/core'
import {
  activateImportedDifyPlugin,
  validateDifyActivationCredentials,
} from '../../apps/server/src/dify-import'

test('Dify activation credentials must cover selected tools and declared keys', () => {
  assert.deepEqual(
    validateDifyActivationCredentials({
      declaredKeys: ['api_key', 'optional_key'],
      allowedKeys: ['api_key', 'optional_key'],
      requiredKeys: ['api_key'],
      credentials: [
        { key: 'api_key', value: 'jina-secret' },
        { key: 'optional_key', value: 'optional-value' },
      ],
    }),
    [
      { key: 'api_key', value: 'jina-secret' },
      { key: 'optional_key', value: 'optional-value' },
    ],
  )

  assert.throws(
    () => validateDifyActivationCredentials({
      declaredKeys: ['api_key'],
      requiredKeys: ['api_key'],
      credentials: [],
    }),
    (error: unknown) =>
      error instanceof AppError
      && error.code === 'DIFY_CREDENTIAL_REQUIRED',
  )
  assert.throws(
    () => validateDifyActivationCredentials({
      declaredKeys: ['api_key'],
      requiredKeys: ['api_key'],
      credentials: [{ key: 'other_key', value: 'secret' }],
    }),
    (error: unknown) =>
      error instanceof AppError
      && error.code === 'DIFY_CREDENTIAL_UNKNOWN',
  )
})

test('Dify activation installs a new plugin with credentials atomically', async () => {
  const calls: string[] = []
  const result = await activateImportedDifyPlugin({
    entryId: 'dify_langgenius_jina_tool',
    version: '0.0.15',
    credentials: [{ key: 'api_key', value: 'jina-secret' }],
    listInstalls: async () => [],
    createInstallPlan: async () => {
      calls.push('plan')
      return {
        planId: 'plan_1',
        idempotencyKey: 'idem_1',
        canInstall: true,
        blockers: [],
      }
    },
    install: async (input) => {
      calls.push('install')
      assert.equal(input.highRiskConfirmed, true)
      assert.deepEqual(input.credentials, [
        { key: 'api_key', value: 'jina-secret' },
      ])
      return { installId: 'pi_1' }
    },
    updateInstall: async () => {
      throw new Error('must not update a new install')
    },
  })

  assert.deepEqual(calls, ['plan', 'install'])
  assert.deepEqual(result, {
    install: { installId: 'pi_1' },
    activation: { status: 'enabled', blockers: [] },
  })
})

test('Dify activation updates an existing install without creating a new plan', async () => {
  const calls: string[] = []
  const result = await activateImportedDifyPlugin({
    entryId: 'dify_langgenius_jina_tool',
    version: '0.0.15',
    credentials: [{ key: 'api_key', value: 'new-secret' }],
    listInstalls: async () => [{
      entryId: 'dify_langgenius_jina_tool',
      installId: 'pi_existing',
    }],
    createInstallPlan: async () => {
      throw new Error('must not plan an existing install')
    },
    install: async () => {
      throw new Error('must not install twice')
    },
    updateInstall: async (installId, input) => {
      calls.push(installId)
      assert.deepEqual(input, {
        credentials: [{ key: 'api_key', value: 'new-secret' }],
        enabled: true,
      })
      return { installId, enabled: true }
    },
  })

  assert.deepEqual(calls, ['pi_existing'])
  assert.deepEqual(result, {
    install: { installId: 'pi_existing', enabled: true },
    activation: { status: 'enabled', blockers: [] },
  })
})

test('Dify activation reports install-plan blockers after importing', async () => {
  const result = await activateImportedDifyPlugin({
    entryId: 'dify_langgenius_jina_tool',
    version: '0.0.15',
    credentials: [{ key: 'api_key', value: 'jina-secret' }],
    listInstalls: async () => [],
    createInstallPlan: async () => ({
      planId: 'plan_1',
      idempotencyKey: 'idem_1',
      canInstall: false,
      blockers: ['依赖冲突'],
    }),
    install: async () => {
      throw new Error('blocked plans must not install')
    },
    updateInstall: async () => {
      throw new Error('blocked plans must not update')
    },
  })

  assert.deepEqual(result, {
    activation: { status: 'blocked', blockers: ['依赖冲突'] },
  })
})
