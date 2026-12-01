import assert from 'node:assert/strict'
import { createCipheriv, createHash, randomBytes } from 'node:crypto'
import test from 'node:test'

process.env.DATABASE_URL ??= 'postgres://test:test@127.0.0.1:5432/test'
process.env.DEFAULT_USER_ID ??= '018f0000-0000-7000-8000-000000000001'
process.env.ENCRYPTION_KEY ??= 'test-encryption-key-123456'

const {
  decryptPluginCredential,
  resolvePluginCredentialValue,
  storePluginCredential,
} = await import(
  '../../../../packages/platform/src/db/repositories/credential-store'
)

const userId = '018f0000-0000-7000-8000-000000000001'
const encryptionKey = process.env.ENCRYPTION_KEY!

test('plugin credentials decrypt only for their plugin and key', () => {
  const row = encryptedRow('jina-secret-key', encryptionKey)
  const metadata = {
    external: false,
    type: 'plugin-credential',
    entryId: 'dify_langgenius_jina_tool',
    credentialKey: 'api_key',
  }

  assert.equal(
    decryptPluginCredential({ ...row, metadata }, encryptionKey, {
      entryId: 'dify_langgenius_jina_tool',
      credentialKey: 'api_key',
    }),
    'jina-secret-key',
  )
  assert.equal(
    decryptPluginCredential({ ...row, metadata }, encryptionKey, {
      entryId: 'dify_langgenius_jina_tool',
      credentialKey: 'other_key',
    }),
    null,
  )
  assert.equal(
    decryptPluginCredential({ ...row, metadata }, encryptionKey, {
      entryId: 'another_plugin',
      credentialKey: 'api_key',
    }),
    null,
  )
  assert.equal(
    decryptPluginCredential({
      ...row,
      metadata: { ...metadata, type: 'model-api-key' },
    }, encryptionKey, {
      entryId: 'dify_langgenius_jina_tool',
      credentialKey: 'api_key',
    }),
    null,
  )
})

test('plugin credentials are encrypted with a bounded masked hint', async () => {
  const { tx, calls } = createTransaction()
  const result = await storePluginCredential(tx as never, userId, {
    entryId: 'dify_langgenius_jina_tool',
    credentialKey: 'api_key',
    value: 'jina-secret-1234',
    authType: 'api-key',
    source: 'Jina AI',
  })

  assert.equal(result.credentialId, 'credential-1')
  assert.match(result.maskedHint, /Jina AI · •••• 1234$/)
  assert.equal(JSON.stringify(calls).includes('jina-secret-1234'), false)

  const insert = calls.find((call) => call.query.includes('insert into credentials'))
  assert.ok(insert)
  const metadata = insert.values.find(
    (value) => value && typeof value === 'object' && '__jsonb' in value,
  ) as { __jsonb: Record<string, unknown> } | undefined
  assert.deepEqual(metadata?.__jsonb, {
    external: false,
    type: 'plugin-credential',
    entryId: 'dify_langgenius_jina_tool',
    credentialKey: 'api_key',
  })
  assert.ok(insert.values.some((value) =>
    typeof value === 'string' && value.startsWith('plugin-credential-')))
})

test('short plugin credentials never expose their value in the mask', async () => {
  const { tx } = createTransaction()
  const result = await storePluginCredential(tx as never, userId, {
    entryId: 'plugin_demo',
    credentialKey: 'api_key',
    value: 'abc',
    authType: 'api-key',
    source: '示例插件',
  })

  assert.equal(result.maskedHint, '示例插件 · ••••')
})

test('plugin credential resolver prefers the database and falls back to env refs', async () => {
  const configured = await resolvePluginCredentialValue(
    sqlReturning(encryptedRow('database-secret', encryptionKey), {
      external: false,
      type: 'plugin-credential',
      entryId: 'plugin_demo',
      credentialKey: 'api_key',
    }) as never,
    userId,
    {
      entryId: 'plugin_demo',
      credentialKey: 'api_key',
      credentialId: 'credential-1',
    },
  )
  assert.deepEqual(configured, {
    value: 'database-secret',
    source: 'database',
  })

  process.env.LEGACY_PLUGIN_KEY = 'legacy-secret'
  const legacy = await resolvePluginCredentialValue(
    sqlReturning(
      encryptedRow('secret://env/LEGACY_PLUGIN_KEY', encryptionKey),
      {
        external: true,
        secretRefName: 'LEGACY_PLUGIN_KEY',
      },
    ) as never,
    userId,
    {
      entryId: 'plugin_demo',
      credentialKey: 'api_key',
      credentialId: 'credential-2',
    },
  )
  assert.deepEqual(legacy, {
    value: 'legacy-secret',
    source: 'environment',
  })
})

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
