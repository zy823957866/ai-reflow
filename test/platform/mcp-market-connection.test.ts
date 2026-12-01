import assert from 'node:assert/strict'
import { createCipheriv, createHash, randomBytes } from 'node:crypto'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import {
  mcpConnectPlanSchema,
  mcpManualConnectionSchema,
} from '@ai-reflow/core'
import {
  allowPrivateMcpEndpoints,
  assertMcpEndpointProtocolAllowed,
  isMcpEndpointProtocolAllowed,
  toMcpConnectionDto,
  type McpConnectionRow,
} from '@ai-reflow/platform'

process.env.DATABASE_URL ??= 'postgres://test:test@127.0.0.1:5432/test'
process.env.DEFAULT_USER_ID ??= '018f0000-0000-7000-8000-000000000001'
process.env.ENCRYPTION_KEY ??= 'test-encryption-key-123456'

const userId = '018f0000-0000-7000-8000-000000000001'
const encryptionKey = process.env.ENCRYPTION_KEY!

test('migration adds market tables, provisioning fields and MCP plan kinds', () => {
  const migration = readFileSync(
    new URL(
      '../../packages/platform/src/db/migrations/0022_mcp_marketplace.sql',
      import.meta.url,
    ),
    'utf8',
  )

  for (const table of [
    'mcp_market_sources',
    'mcp_market_entries',
    'mcp_market_versions',
  ]) {
    assert.match(migration, new RegExp(`create table if not exists ${table}`))
  }
  for (const column of [
    'market_entry_id',
    'market_version',
    'install_source',
    'manifest_hash',
    'provisioning_status',
    'last_sync_at',
    'endpoint_credential_id',
    'endpoint_is_secret',
    'endpoint_label',
  ]) {
    assert.match(migration, new RegExp(column))
  }
  assert.match(migration, /mcp_connect/)
  assert.match(migration, /mcp_upgrade/)
})

test('connection schemas only accept remote MCP settings', () => {
  const manual = {
    name: 'Dify 应用',
    slug: 'dify-app',
    transport: 'streamable-http',
    endpoint: 'https://dify.example.com/mcp?token=secret',
    authType: 'none',
    endpointIsSecret: true,
  }
  assert.equal(mcpManualConnectionSchema.safeParse(manual).success, true)
  assert.equal(
    mcpConnectPlanSchema.safeParse({ transport: 'sse' }).success,
    true,
  )

  for (const forbidden of [
    { ...manual, transport: 'stdio' },
    { ...manual, command: 'npx @example/mcp' },
    { ...manual, args: ['--token', 'secret'] },
    { ...manual, env: { TOKEN: 'secret' } },
  ]) {
    assert.equal(mcpManualConnectionSchema.safeParse(forbidden).success, false)
  }
  assert.equal(
    mcpConnectPlanSchema.safeParse({ transport: 'stdio' }).success,
    false,
  )
})

test('Dify endpoint DTO exposes only the sanitized host', () => {
  const dto = toMcpConnectionDto(connectionRow({
    endpoint: 'https://dify.example.com',
    endpoint_is_secret: true,
    endpoint_label: 'dify.example.com',
    credential_name: 'mcp-endpoint-random',
  }))

  assert.equal(dto.endpoint, '')
  assert.equal(dto.endpointLabel, 'dify.example.com')
  assert.equal(dto.host, 'dify.example.com')
  assert.equal(dto.provisioningStatus, 'draft')
  assert.equal(dto.installSource, 'curated')
  assert.doesNotMatch(JSON.stringify(dto), /token|secret/)
})

test('failed provisioning disables the connection', () => {
  const repository = readFileSync(
    new URL(
      '../../packages/platform/src/db/repositories/mcp-repository.ts',
      import.meta.url,
    ),
    'utf8',
  )
  const failureIndex = repository.indexOf("provisioning_status = 'failed'")

  assert.ok(failureIndex >= 0, '缺少失败状态更新')
  assert.match(
    repository.slice(failureIndex, failureIndex + 400),
    /enabled = false/,
  )
})

test('MCP endpoints require HTTPS unless private dev access is enabled', () => {
  assert.equal(isMcpEndpointProtocolAllowed('https:', false), true)
  assert.equal(isMcpEndpointProtocolAllowed('http:', false), false)
  assert.equal(isMcpEndpointProtocolAllowed('http:', true), true)
  assert.equal(isMcpEndpointProtocolAllowed('ftp:', true), false)
  assert.equal(allowPrivateMcpEndpoints({ AI_REFLOW_ALLOW_PRIVATE: 'yes' }), true)
  assert.equal(allowPrivateMcpEndpoints({ AI_REFLOW_ALLOW_PRIVATE: '' }), false)

  assert.equal(
    assertMcpEndpointProtocolAllowed('https://example.com/mcp', false).hostname,
    'example.com',
  )
  assert.throws(
    () => assertMcpEndpointProtocolAllowed('http://example.com/mcp', false),
    (error: unknown) =>
      error instanceof Error
      && 'code' in error
      && error.code === 'MCP_ENDPOINT_PROTOCOL_UNSUPPORTED',
  )
  assert.equal(
    assertMcpEndpointProtocolAllowed('http://127.0.0.1:3000/mcp', true).port,
    '3000',
  )
  assert.throws(
    () => assertMcpEndpointProtocolAllowed('ftp://example.com/mcp', true),
    (error: unknown) =>
      error instanceof Error
      && 'code' in error
      && error.code === 'MCP_ENDPOINT_PROTOCOL_UNSUPPORTED',
  )
})

test('MCP endpoint secrets are encrypted before persistence', async () => {
  const {
    readMcpSecret,
    storeMcpSecret,
  } = await import(
    '../../packages/platform/src/db/repositories/credential-store'
  )
  const { tx, calls } = createTransaction()
  const stored = await storeMcpSecret(tx as never, userId, {
    type: 'mcp-endpoint',
    value: 'https://dify.example.com/mcp/private?token=secret-value',
    label: 'dify.example.com',
  })

  assert.equal(stored.credentialId, 'credential-1')
  assert.doesNotMatch(JSON.stringify(calls), /secret-value|private/)
  const insert = calls.find((call) => call.query.includes('insert into credentials'))
  const metadata = insert?.values.find(
    (value) => value && typeof value === 'object' && '__jsonb' in value,
  ) as { __jsonb: Record<string, unknown> } | undefined
  assert.equal(metadata?.__jsonb.type, 'mcp-endpoint')
  assert.equal(metadata?.__jsonb.host, 'dify.example.com')

  const decrypted = await readMcpSecret(
    sqlReturning(
      encryptedRow(
        'https://dify.example.com/mcp/private?token=secret-value',
        encryptionKey,
      ),
      {
        external: false,
        type: 'mcp-endpoint',
        host: 'dify.example.com',
      },
    ) as never,
    userId,
    'credential-1',
    'mcp-endpoint',
  )
  assert.equal(
    decrypted,
    'https://dify.example.com/mcp/private?token=secret-value',
  )
})

function connectionRow(
  overrides: Partial<McpConnectionRow> = {},
): McpConnectionRow {
  return {
    id: '018f0000-0000-7000-8000-000000000010',
    public_id: 'mcp_dify',
    scope_type: 'workspace',
    scope_id: null,
    name: 'Dify',
    slug: 'dify',
    description: '',
    transport: 'streamable-http',
    endpoint: 'https://dify.example.com',
    command: null,
    args: [],
    auth_type: 'none',
    credential_id: null,
    credential_name: null,
    headers: {},
    allowed_hosts: [],
    tool_allowlist: [],
    timeouts: {},
    retry_policy: {},
    enabled: false,
    health_status: 'offline',
    last_checked_at: null,
    market_entry_id: 'entry-dify',
    market_version: 'latest',
    install_source: 'curated',
    manifest_hash: `sha256:${'a'.repeat(64)}`,
    provisioning_status: 'draft',
    provisioning_error: {},
    last_sync_at: null,
    endpoint_credential_id: 'credential-endpoint',
    endpoint_is_secret: false,
    endpoint_label: '',
    created_at: new Date('2026-12-01T00:00:00.000Z'),
    updated_at: new Date('2026-12-01T00:00:00.000Z'),
    tool_count: 0,
    call_count: 0,
    latency_ms: null,
    ...overrides,
  }
}

function encryptedRow(value: string, keyValue: string) {
  const key = createHash('sha256').update(keyValue).digest()
  const iv = randomBytes(12)
  const cipher = createCipheriv('aes-256-gcm', key, iv)
  return {
    ciphertext: Buffer.concat([
      cipher.update(value, 'utf8'),
      cipher.final(),
    ]).toString('base64'),
    iv: iv.toString('base64'),
    auth_tag: cipher.getAuthTag().toString('base64'),
  }
}

function sqlReturning(
  row: ReturnType<typeof encryptedRow>,
  metadata: Record<string, unknown>,
) {
  return () => Promise.resolve([{ ...row, metadata }])
}

function createTransaction() {
  const calls: Array<{ query: string; values: unknown[] }> = []
  const tx = (
    strings: TemplateStringsArray,
    ...values: unknown[]
  ) => {
    const query = strings.join('?')
    calls.push({ query, values })
    if (query.includes('::jsonb')) {
      return { __jsonb: JSON.parse(String(values[0])) }
    }
    if (query.includes('insert into credentials')) {
      return [{ id: 'credential-1' }]
    }
    return []
  }
  return { tx, calls }
}
