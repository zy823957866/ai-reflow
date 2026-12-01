import assert from 'node:assert/strict'
import test from 'node:test'
import { AppError } from '@ai-reflow/core'
import {
  assertCatalogUrl,
  fetchCatalogPage,
  fetchCatalogPlugin,
  toMcpServerInput,
} from '../../apps/server/src/mcp-catalog'

const PUBLIC_LOOKUP = async () => [
  { address: '93.184.216.34', family: 4 },
]

test('catalog URL requires https unless private access is allowed', () => {
  withEnv('AI_REFLOW_ALLOW_PRIVATE', undefined, () => {
    assert.throws(
      () => assertCatalogUrl('http://127.0.0.1:8790'),
      (error: unknown) =>
        error instanceof AppError &&
        ['CATALOG_URL_INSECURE', 'CATALOG_HOST_BLOCKED'].includes(error.code),
    )
    assert.equal(assertCatalogUrl('https://plugins.example.com').host, 'plugins.example.com')
  })

  withEnv('AI_REFLOW_ALLOW_PRIVATE', 'true', () => {
    assert.equal(assertCatalogUrl('http://127.0.0.1:8790').port, '8790')
  })
})

test('catalog page proxies cursor pagination through the server', async (t) => {
  const requests: string[] = []
  const original = globalThis.fetch
  t.after(() => {
    globalThis.fetch = original
  })
  globalThis.fetch = (async (input: RequestInfo | URL) => {
    requests.push(String(input))
    return new Response(JSON.stringify({
      items: [{
        mcpId: 'writing-diary',
        name: '写作日记',
        description: '记录每日写作',
        version: '0.1.0',
        tags: ['writing'],
        toolCount: 1,
        tools: [{ name: 'write_diary' }],
      }],
      nextCursor: 'writing-diary',
      total: 1,
    }), { status: 200, headers: { 'content-type': 'application/json' } })
  }) as typeof fetch

  const page = await fetchCatalogPage('https://plugins.example.com', {
    q: '日记',
    cursor: 'abc',
    limit: 20,
  }, {
    lookupImpl: PUBLIC_LOOKUP,
  })

  assert.equal(page.total, 1)
  assert.equal(page.items[0].mcpId, 'writing-diary')
  assert.equal(page.items[0].toolCount, 1)
  assert.equal(requests.length, 1)
  assert.match(requests[0], /\/v1\/catalog\?/)
  assert.match(requests[0], /q=/)
  assert.match(requests[0], /cursor=abc/)
})

test('plugin detail converts into an isolated MCP connection', async (t) => {
  const original = globalThis.fetch
  t.after(() => {
    globalThis.fetch = original
  })
  globalThis.fetch = (async () => new Response(JSON.stringify({
    mcpId: 'writing-diary',
    name: '写作日记',
    description: '记录每日写作',
    version: '0.1.0',
    tools: [
      { name: 'write_diary' },
      { name: 'read_diary' },
    ],
    mcpUrl: 'https://plugins.example.com/mcp/writing-diary',
  }), { status: 200, headers: { 'content-type': 'application/json' } })) as typeof fetch

  const plugin = await fetchCatalogPlugin(
    'https://plugins.example.com',
    'writing-diary',
    5_000,
    { lookupImpl: PUBLIC_LOOKUP },
  )
  const input = toMcpServerInput(plugin, 'secret://env/PLUGIN_API_KEY')

  assert.equal(input.slug, 'writing-diary')
  assert.equal(input.endpoint, 'https://plugins.example.com/mcp/writing-diary')
  assert.equal(input.authType, 'bearer')
  assert.deepEqual(input.allowlist, ['plugins.example.com'])
  assert.deepEqual(input.toolAllowlist, [
    'write_diary',
    'read_diary',
  ])
  assert.deepEqual(input.headers, {
    Authorization: 'secret://env/PLUGIN_API_KEY',
  })
})

test('catalog proxy rejects redirects and private DNS results', async (t) => {
  const original = globalThis.fetch
  t.after(() => {
    globalThis.fetch = original
  })

  let calls = 0
  globalThis.fetch = (async () => {
    calls++
    return new Response(null, {
      status: 302,
      headers: { location: 'http://127.0.0.1:8790/v1/catalog' },
    })
  }) as typeof fetch
  await assert.rejects(
    fetchCatalogPage('https://plugins.example.com', {}, {
      lookupImpl: PUBLIC_LOOKUP,
    }),
    (error: unknown) =>
      error instanceof AppError && error.code === 'CATALOG_REDIRECT_BLOCKED',
  )
  assert.equal(calls, 1)

  calls = 0
  await assert.rejects(
    fetchCatalogPage(
      'https://plugins.example.com',
      {},
      {
        lookupImpl: async () => [{ address: '10.0.0.8', family: 4 }],
      },
    ),
    (error: unknown) =>
      error instanceof AppError && error.code === 'CATALOG_HOST_BLOCKED',
  )
  assert.equal(calls, 0)
})

test('catalog URL blocks IPv4-mapped loopback addresses', () => {
  assert.throws(
    () => assertCatalogUrl('https://[::ffff:127.0.0.1]'),
    (error: unknown) =>
      error instanceof AppError && error.code === 'CATALOG_HOST_BLOCKED',
  )
})

test('plugin MCP URL must stay on the catalog origin', async (t) => {
  const original = globalThis.fetch
  t.after(() => {
    globalThis.fetch = original
  })
  globalThis.fetch = (async () => new Response(JSON.stringify({
    mcpId: 'writing-diary',
    name: '写作日记',
    tools: [{ name: 'write_diary' }],
    mcpUrl: 'https://evil.example.net/mcp/writing-diary',
  }), { status: 200, headers: { 'content-type': 'application/json' } })) as typeof fetch

  await assert.rejects(
    fetchCatalogPlugin(
      'https://plugins.example.com',
      'writing-diary',
      5_000,
      { lookupImpl: PUBLIC_LOOKUP },
    ),
    (error: unknown) =>
      error instanceof AppError && error.code === 'CATALOG_ORIGIN_MISMATCH',
  )
})

function withEnv(name: string, value: string | undefined, run: () => void) {
  const previous = process.env[name]
  if (value === undefined) delete process.env[name]
  else process.env[name] = value
  try {
    run()
  } finally {
    if (previous === undefined) delete process.env[name]
    else process.env[name] = previous
  }
}
