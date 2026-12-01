import assert from 'node:assert/strict'
import test from 'node:test'
import { PluginRepository } from '@ai-reflow/platform'

test('installed market methods come from the installed manifest snapshot', async () => {
  const repository = new PluginRepository({} as never, userId)
  Object.assign(repository, {
    async credentialRows() {
      return [{
        id: 'credential-row',
        key: 'DEMO_KEY',
        auth_type: 'api_key',
        credential_id: 'credential-id',
        expires_at: null,
        verified_at: null,
        masked_hint: '****',
      }]
    },
  })

  const dto = await (
    repository as unknown as {
      toEntryDto: (
        entry: unknown,
        versions: unknown[],
        install: unknown,
      ) => Promise<{
        methods: Array<{
          methodId: string
          nodeType: string
          available: boolean
        }>
      }>
    }
  ).toEntryDto(entryRow(), [latestVersionRow()], installRow())

  assert.deepEqual(dto.methods.map((method) => method.methodId), ['current'])
  assert.equal(
    dto.methods[0]?.nodeType,
    'plugin:plugin_demo:current',
  )
  assert.equal(dto.methods[0]?.available, true)
})

const userId = '018f0000-0000-7000-8000-000000000001'

function entryRow() {
  return {
    id: 'plugin_demo',
    name: '示例插件',
    publisher: '示例团队',
    summary: '示例插件',
    visibility: 'public',
    verified: true,
    metadata: {
      kind: 'tool',
      description: '示例插件',
      capabilities: [],
    },
    updated_at: new Date('2026-11-30T00:00:00.000Z'),
  }
}

function latestVersionRow() {
  return {
    id: 'version-latest',
    entry_id: 'plugin_demo',
    version: '2.0.0',
    manifest: {
      permissions: { secrets: ['DEMO_KEY'] },
      methods: [{
        id: 'next',
        title: '新方法',
        execution: {
          protocol: 'http',
          method: 'GET',
          url: 'https://api.example.com/next',
        },
      }],
    },
    tarball_key: '',
    checksum: 'sha256:latest',
    signature: null,
    license: 'MIT',
    compatibility: {},
    deprecated: false,
    created_at: new Date('2026-11-30T00:00:00.000Z'),
  }
}

function installRow() {
  return {
    id: 'install-internal',
    public_id: 'install_public',
    entry_id: 'plugin_demo',
    version: '1.0.0',
    previous_version: null,
    status: 'enabled',
    enabled: true,
    manifest_snapshot: {
      permissions: { secrets: ['DEMO_KEY'] },
      methods: [{
        id: 'current',
        title: '当前方法',
        execution: {
          protocol: 'http',
          method: 'GET',
          url: 'https://api.example.com/current',
        },
      }],
    },
    affected_workflows: [],
    installed_at: new Date('2026-11-30T00:00:00.000Z'),
    updated_at: new Date('2026-11-30T00:00:00.000Z'),
    entry_name: '示例插件',
  }
}
