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
  createManagedMcpKey,
  isMcpEndpointProtocolAllowed,
  readManagedEnvSecret,
  revealManagedMcpKey,
  toMcpConnectionDto,
  updateManagedMcpKey,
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

test('GitHub MCP seed and curated template both require bearer auth', () => {
  const seed = readFileSync(
    new URL('../../packages/platform/src/db/seed.ts', import.meta.url),
    'utf8',
  )
  const curated = readFileSync(
    new URL('../../packages/platform/src/mcp-market/curated.ts', import.meta.url),
    'utf8',
  )

  assert.match(
    seed,
    /\$\{'mcp_github'\}[\s\S]{0,700}?\$\{'https:\/\/api\.githubcopilot\.com\/mcp\/'\},\s*\$\{'bearer'\}/,
  )
  assert.match(
    curated,
    /publicId: 'curated_github'[\s\S]*?authType: 'bearer'/,
  )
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

test('managed MCP keys encrypt plaintext and keep metadata server-side', async () => {
  const { tx, calls } = createManagedKeyTransaction()
  const created = await createManagedMcpKey(tx as never, userId, {
    name: 'GitHub 生产 Token',
    authType: 'bearer',
    key: 'ghp_managed_secret',
    description: 'GitHub MCP',
  })

  assert.equal(created.name, 'GitHub 生产 Token')
  assert.equal(created.authType, 'bearer')
  assert.match(created.maskedHint, /•••• CRET$/)
  assert.equal(JSON.stringify(calls).includes('ghp_managed_secret'), false)
  const insert = calls.find((call) =>
    call.query.includes('insert into credentials'))
  const metadata = insert?.values.find(
    (value) => value && typeof value === 'object' && '__jsonb' in value,
  ) as { __jsonb: Record<string, unknown> } | undefined
  assert.deepEqual(metadata?.__jsonb, {
    external: false,
    type: 'mcp-auth',
    category: 'mcp',
    managed: true,
    label: 'GitHub 生产 Token',
    authType: 'bearer',
    description: 'GitHub MCP',
  })
})

test('managed MCP key values are decrypted only for the edit form', async () => {
  const encrypted = encryptedRow('ghp_managed_secret', encryptionKey)
  const { tx } = createManagedKeyTransaction({
    authType: 'bearer',
    headerName: '',
    encryptedValue: encrypted,
  })

  const value = await revealManagedMcpKey(
    tx as never,
    userId,
    'credential-key',
  )

  assert.equal(value, 'ghp_managed_secret')
})

test('managed custom header keys reveal only the configured header value', async () => {
  const encrypted = encryptedRow(
    JSON.stringify({ 'X-API-Key': 'header-secret' }),
    encryptionKey,
  )
  const { tx } = createManagedKeyTransaction({
    authType: 'custom-header',
    headerName: 'X-API-Key',
    encryptedValue: encrypted,
  })

  const value = await revealManagedMcpKey(
    tx as never,
    userId,
    'credential-key',
  )

  assert.equal(value, 'header-secret')
})

test('managed MCP key auth changes require a replacement secret', async () => {
  const { tx } = createManagedKeyTransaction({
    authType: 'bearer',
    headerName: '',
  })

  await assert.rejects(
    updateManagedMcpKey(tx as never, userId, 'credential-key', {
      authType: 'custom-header',
      headerName: 'X-API-Key',
    }),
    (error: unknown) =>
      error instanceof Error
      && 'code' in error
      && error.code === 'MCP_KEY_VALUE_REQUIRED',
  )
})

test('managed MCP key auth changes update bound connections', async () => {
  const { tx, calls } = createManagedKeyTransaction({
    authType: 'bearer',
    headerName: '',
  })

  const updated = await updateManagedMcpKey(
    tx as never,
    userId,
    'credential-key',
    {
      authType: 'custom-header',
      headerName: 'X-API-Key',
      key: 'replacement-secret',
    },
  )

  assert.equal(updated.authType, 'custom-header')
  assert.equal(updated.headerName, 'X-API-Key')
  assert.equal(updated.usedBy, 2)
  assert.ok(calls.some((call) =>
    call.query.includes('update mcp_connections')
    && call.values.includes('custom-header')))
  assert.equal(JSON.stringify(calls).includes('replacement-secret'), false)
})

test('managed ENV secrets encrypt values and preserve variable metadata', async () => {
  const { tx, calls } = createEnvSecretTransaction()
  const created = await createManagedMcpKey(tx as never, userId, {
    name: 'GitHub Classic Token',
    category: 'env',
    envKey: 'GITHUB_TOKEN',
    key: 'ghp_env_secret',
    description: 'GitHub API',
  })

  assert.equal(created.category, 'env')
  assert.equal(created.envKey, 'GITHUB_TOKEN')
  assert.equal(created.usedBy, 0)
  assert.equal(JSON.stringify(calls).includes('ghp_env_secret'), false)
  const insert = calls.find((call) =>
    call.query.includes('insert into credentials'))
  const metadata = insert?.values.find(
    (value) => value && typeof value === 'object' && '__jsonb' in value,
  ) as { __jsonb: Record<string, unknown> } | undefined
  assert.deepEqual(metadata?.__jsonb, {
    external: false,
    type: 'env-secret',
    category: 'env',
    managed: true,
    label: 'GitHub Classic Token',
    envKey: 'GITHUB_TOKEN',
    description: 'GitHub API',
  })
})

test('managed ENV secrets reject duplicate variable names', async () => {
  const { tx } = createEnvSecretTransaction({ duplicate: true })

  await assert.rejects(
    createManagedMcpKey(tx as never, userId, {
      name: '重复 Token',
      category: 'env',
      envKey: 'GITHUB_TOKEN',
      key: 'ghp_duplicate',
    }),
    (error: unknown) =>
      error instanceof Error
      && 'code' in error
      && error.code === 'ENV_SECRET_KEY_EXISTS',
  )
})

test('managed ENV secrets decrypt only the requested variable', async () => {
  const encrypted = encryptedRow('ghp_managed_secret', encryptionKey)
  const value = await readManagedEnvSecret(
    sqlReturning(encrypted, {
      external: false,
      type: 'env-secret',
      category: 'env',
      managed: true,
      label: 'GitHub Classic Token',
      envKey: 'GITHUB_TOKEN',
    }) as never,
    userId,
    'GITHUB_TOKEN',
  )

  assert.equal(value, 'ghp_managed_secret')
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

function createManagedKeyTransaction(options?: {
  authType: 'bearer' | 'api-key' | 'custom-header'
  headerName: string
  encryptedValue?: ReturnType<typeof encryptedRow>
}) {
  const calls: Array<{ query: string; values: unknown[] }> = []
  const existing = options
    ? {
        id: 'credential-key',
        ciphertext: options.encryptedValue?.ciphertext ?? 'encrypted-value',
        iv: options.encryptedValue?.iv ?? 'encrypted-iv',
        auth_tag: options.encryptedValue?.auth_tag ?? 'encrypted-tag',
        masked_hint: 'MCP 密钥 · •••• old',
        metadata: {
          external: false,
          type: 'mcp-auth',
          managed: true,
          label: 'GitHub 生产 Token',
          authType: options.authType,
          ...(options.headerName ? { headerName: options.headerName } : {}),
        },
        created_at: new Date('2026-11-20T00:00:00.000Z'),
        updated_at: new Date('2026-12-01T00:00:00.000Z'),
      }
    : undefined
  const tx = (
    strings: TemplateStringsArray,
    ...values: unknown[]
  ) => {
    const query = strings.join('?')
    calls.push({ query, values })
    if (query.includes('::jsonb')) {
      return { __jsonb: JSON.parse(String(values[0])) }
    }
    if (query.includes('from credentials')) {
      return existing ? [existing] : []
    }
    if (query.includes('insert into credentials')) {
      return [{
        id: 'credential-created',
        created_at: new Date('2026-12-01T00:00:00.000Z'),
        updated_at: new Date('2026-12-01T00:00:00.000Z'),
      }]
    }
    if (query.includes('update credentials')) {
      const metadata = values.find(
        (value) => value && typeof value === 'object' && '__jsonb' in value,
      ) as { __jsonb: Record<string, unknown> } | undefined
      return [{
        id: 'credential-key',
        masked_hint: 'MCP 密钥 · •••• cret',
        metadata: metadata?.__jsonb ?? {},
        created_at: existing?.created_at,
        updated_at: new Date('2026-12-02T00:00:00.000Z'),
      }]
    }
    if (query.includes('count(*)::int as used_by')) {
      return [{ used_by: 2 }]
    }
    return []
  }
  return { tx, calls }
}

function createEnvSecretTransaction(options?: {
  duplicate?: boolean
}) {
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
    if (query.includes("metadata->>'envKey'")) {
      return options?.duplicate ? [{ id: 'credential-existing' }] : []
    }
    if (query.includes('insert into credentials')) {
      return [{
        id: 'credential-created',
        created_at: new Date('2026-12-01T00:00:00.000Z'),
        updated_at: new Date('2026-12-01T00:00:00.000Z'),
      }]
    }
    return []
  }
  return { tx, calls }
}
