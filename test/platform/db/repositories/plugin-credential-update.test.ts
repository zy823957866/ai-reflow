import assert from 'node:assert/strict'
import test from 'node:test'
import { PluginRepository } from '@ai-reflow/platform'

process.env.DATABASE_URL ??= 'postgres://test:test@127.0.0.1:5432/test'
process.env.DEFAULT_USER_ID ??= '018f0000-0000-7000-8000-000000000001'
process.env.ENCRYPTION_KEY ??= 'test-encryption-key-123456'

const userId = '018f0000-0000-7000-8000-000000000001'

test('plugin credential updates encrypt plaintext values into the database', async () => {
  const state = createRepositoryState()
  const repository = state.repository()

  await repository.updateInstall('pi_1', {
    credentials: [{
      key: 'api_key',
      value: 'sk-live-secret',
      authType: 'api-key',
    }],
  })

  const insert = state.calls.find((call) =>
    call.query.includes('insert into credentials'))
  assert.ok(insert)
  assert.equal(JSON.stringify(state.calls).includes('sk-live-secret'), false)
  assert.deepEqual(jsonbValue(insert), {
    external: false,
    type: 'plugin-credential',
    entryId: 'plugin_demo',
    credentialKey: 'api_key',
  })
  assert.ok(state.calls.some((call) =>
    call.query.includes('update plugin_credentials')))
  assert.ok(state.calls.some((call) =>
    call.query.includes('insert into plugin_audit_events')))
})

test('plugin credential updates still accept legacy secret references', async () => {
  const state = createRepositoryState()
  const repository = state.repository()

  await repository.updateInstall('pi_1', {
    credentials: [{
      key: 'api_key',
      secretRef: 'secret://env/LEGACY_PLUGIN_KEY',
    }],
  })

  const insert = state.calls.find((call) =>
    call.query.includes('insert into credentials'))
  assert.ok(insert)
  assert.deepEqual(jsonbValue(insert), {
    external: true,
    secretRefName: 'LEGACY_PLUGIN_KEY',
  })
})

test('plugin install writes the initial credential in the same transaction', async () => {
  const state = createRepositoryState()
  const repository = state.repository({ enableAfterInstall: true })

  await repository.install({
    planId: 'plan_1',
    highRiskConfirmed: true,
    credentials: [{
      key: 'api_key',
      value: 'sk-install-secret',
      authType: 'api-key',
    }],
  })

  const insert = state.calls.find((call) =>
    call.query.includes('insert into credentials'))
  assert.ok(insert)
  assert.equal(JSON.stringify(state.calls).includes('sk-install-secret'), false)
  assert.ok(state.calls.some((call) =>
    call.query.includes('insert into plugin_installs')))
  assert.ok(state.calls.some((call) =>
    call.query.includes('update plugin_installs')
    && call.values.includes('enabled')))
})

function createRepositoryState(options: { enableAfterInstall?: boolean } = {}) {
  const calls: Array<{ query: string; values: unknown[] }> = []
  let credentialReads = 0
  const tx = (
    strings: TemplateStringsArray,
    ...values: unknown[]
  ) => {
    const query = strings.join('?')
    calls.push({ query, values })
    if (query.includes('::jsonb')) {
      return { __jsonb: JSON.parse(String(values[0])) }
    }
    if (query.includes('from operation_plans')) {
      return [{
        public_id: 'plan_1',
        kind: 'plugin_install',
        payload: installPlan(),
        expires_at: new Date(Date.now() + 60_000),
        consumed_at: null,
      }]
    }
    if (query.includes('from plugin_installs pi')) {
      return [installRow()]
    }
    if (query.includes('from plugin_credentials pc')) {
      credentialReads += 1
      return [credentialRows(options.enableAfterInstall || credentialReads > 1)]
    }
    if (query.includes('insert into credentials')) {
      return [{ id: 'credential-1' }]
    }
    if (query.includes('insert into plugin_installs')) {
      return [{ id: 'install-1', public_id: 'pi_1' }]
    }
    if (query.includes('select result') && query.includes('operation_idempotency')) {
      return []
    }
    if (query.includes('from plugin_permissions')) return []
    return []
  }
  const sql = Object.assign(
    (strings: TemplateStringsArray) => {
      const query = strings.join('?')
      calls.push({ query, values: [] })
      return Promise.resolve([])
    },
    {
      async begin<T>(
        callback: (value: typeof tx) => Promise<T>,
      ) {
        return callback(tx)
      },
    },
  )
  return {
    calls,
    repository(repositoryOptions: { enableAfterInstall?: boolean } = {}) {
      if (repositoryOptions.enableAfterInstall) {
        options.enableAfterInstall = true
      }
      const repository = new PluginRepository(sql as never, userId)
      Object.assign(repository, {
        async getInstall() {
          return {
            installId: 'pi_1',
            entryId: 'plugin_demo',
            name: '示例插件',
            enabled: true,
            status: 'enabled',
            credentials: [{
              key: 'api_key',
              authType: 'api-key',
              state: 'configured',
              masked: '示例插件 · •••• CRET',
              required: true,
            }],
            permissions: {},
            affectedWorkflows: [],
            installedAt: new Date().toISOString(),
            updatedAt: new Date().toISOString(),
          }
        },
      })
      return repository
    },
  }
}

function installRow() {
  return {
    id: 'install-1',
    public_id: 'pi_1',
    entry_id: 'plugin_demo',
    version: '1.0.0',
    previous_version: null,
    status: 'config_required',
    enabled: false,
    manifest_snapshot: {
      name: '示例插件',
      permissions: { secrets: ['api_key'] },
      methods: [],
    },
    affected_workflows: [],
    installed_at: new Date(),
    updated_at: new Date(),
    entry_name: '示例插件',
  }
}

function credentialRows(configured: boolean) {
  return {
    id: 'pc-1',
    key: 'api_key',
    auth_type: 'api_key',
    credential_id: configured ? 'credential-1' : null,
    expires_at: null,
    verified_at: configured ? new Date() : null,
    masked_hint: configured ? '示例插件 · •••• CRET' : null,
  }
}

function installPlan() {
  return {
    action: 'install',
    entryId: 'plugin_demo',
    fromVersion: null,
    toVersion: '1.0.0',
    affectedWorkflowIds: [],
    dependencies: [],
    permissions: [],
    credentials: [{
      key: 'api_key',
      authType: 'api-key',
      state: 'missing',
      required: true,
    }],
    verification: {
      checksum: 'ok',
      signature: 'verified',
      license: 'MIT',
      licenseBlocked: false,
    },
    deprecated: false,
    blockers: [],
    warnings: [],
    highRisk: false,
    idempotencyKey: 'idem_test',
    manifest: {
      name: '示例插件',
      permissions: { secrets: ['api_key'] },
      methods: [],
    },
    canInstall: true,
  }
}

function jsonbValue(call: { values: unknown[] }) {
  const value = call.values.find(
    (item) => item && typeof item === 'object' && '__jsonb' in item,
  ) as { __jsonb: Record<string, unknown> } | undefined
  return value?.__jsonb
}
