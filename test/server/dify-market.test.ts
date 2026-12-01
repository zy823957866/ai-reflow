import assert from 'node:assert/strict'
import test from 'node:test'
import { AppError } from '@ai-reflow/core'
import {
  clearDifySearchCache,
  downloadDifyPlugin,
  fetchDifyPluginDetail,
  searchDifyToolPlugins,
} from '../../apps/server/src/dify-market'

const PUBLIC_LOOKUP = async () => [
  { address: '93.184.216.34', family: 4 },
]

test('Dify market search fixes category to tool, maps items and caches results', async () => {
  clearDifySearchCache()
  const calls: Array<{ url: string; init?: RequestInit }> = []
  const fetchImpl = async (input: string | URL | Request, init?: RequestInit) => {
    calls.push({ url: String(input), init })
    return jsonResponse({
      code: 0,
      data: {
        plugins: [{
          plugin_id: 'langgenius/jina_tool',
          org: 'langgenius',
          name: 'jina_tool',
          label: { en_US: 'Jina AI', zh_Hans: 'Jina AI' },
          brief: { en_US: 'Search', zh_Hans: '搜索' },
          latest_version: '0.0.15',
          install_count: 277_063,
          tags: [{ name: 'search' }],
          version_updated_at: '2026-10-24T05:09:31.074521Z',
        }],
        total: 1,
      },
    })
  }
  const query = {
    q: 'jina',
    page: 1,
    pageSize: 20,
    sort: 'install_count' as const,
  }

  const page = await searchDifyToolPlugins(query, {
    fetchImpl,
    lookupImpl: PUBLIC_LOOKUP,
  })
  const cached = await searchDifyToolPlugins(query, {
    fetchImpl,
    lookupImpl: PUBLIC_LOOKUP,
  })

  assert.equal(calls.length, 1)
  assert.equal(page.total, 1)
  assert.deepEqual(page.items[0], {
    pluginId: 'langgenius/jina_tool',
    name: 'Jina AI',
    publisher: 'langgenius',
    brief: '搜索',
    iconUrl: 'https://marketplace.dify.ai/api/v1/plugins/langgenius/jina_tool/icon',
    version: '0.0.15',
    installCount: 277_063,
    tags: ['search'],
    updatedAt: '2026-10-24T05:09:31.074521Z',
  })
  assert.deepEqual(cached, page)
  const body = JSON.parse(String(calls[0]?.init?.body))
  assert.equal(body.category, 'tool')
  assert.equal(body.sort_by, 'install_count')
  assert.equal(body.sort_order, 'DESC')
  assert.equal(calls[0]?.init?.redirect, 'manual')
  clearDifySearchCache()
})

test('Dify market requests use a dedicated direct dispatcher', async () => {
  clearDifySearchCache()
  const originalFetch = globalThis.fetch
  let dispatcher: unknown
  globalThis.fetch = async (_input, init) => {
    dispatcher = (init as RequestInit & { dispatcher?: unknown }).dispatcher
    return jsonResponse({
      code: 0,
      data: {
        plugins: [],
        total: 0,
      },
    })
  }
  try {
    await searchDifyToolPlugins(
      { q: '', page: 1, pageSize: 20, sort: 'install_count' },
      { lookupImpl: PUBLIC_LOOKUP },
    )
  } finally {
    globalThis.fetch = originalFetch
    clearDifySearchCache()
  }

  assert.ok(dispatcher, 'Dify 市场请求应绕开全局代理 dispatcher')
})

test('Dify market maps rate limits, missing plugins and invalid payloads', async () => {
  await assert.rejects(
    searchDifyToolPlugins(
      { q: 'x', page: 1, pageSize: 20, sort: 'install_count' },
      {
        fetchImpl: async () => new Response(null, { status: 429 }),
        lookupImpl: PUBLIC_LOOKUP,
      },
    ),
    (error: unknown) =>
      error instanceof AppError && error.code === 'DIFY_MARKET_RATE_LIMITED',
  )
  await assert.rejects(
    fetchDifyPluginDetail('langgenius/missing', {
      fetchImpl: async () => new Response(null, { status: 404 }),
      lookupImpl: PUBLIC_LOOKUP,
    }),
    (error: unknown) =>
      error instanceof AppError &&
      error.code === 'DIFY_MARKET_NOT_FOUND' &&
      error.status === 404,
  )
  await assert.rejects(
    fetchDifyPluginDetail('langgenius/jina_tool', {
      fetchImpl: async () => jsonResponse({ code: 0, data: {} }),
      lookupImpl: PUBLIC_LOOKUP,
    }),
    (error: unknown) =>
      error instanceof AppError && error.code === 'DIFY_MARKET_PAYLOAD_INVALID',
  )
})

test('Dify market reports timeout and blocks private DNS results', async () => {
  await assert.rejects(
    searchDifyToolPlugins(
      { q: 'x', page: 1, pageSize: 20, sort: 'updated_at' },
      {
        fetchImpl: async () => {
          const error = new Error('timeout')
          error.name = 'TimeoutError'
          throw error
        },
        lookupImpl: PUBLIC_LOOKUP,
      },
    ),
    (error: unknown) =>
      error instanceof AppError && error.code === 'DIFY_MARKET_TIMEOUT',
  )
  await assert.rejects(
    fetchDifyPluginDetail('langgenius/jina_tool', {
      fetchImpl: async () => jsonResponse({ code: 0, data: {} }),
      lookupImpl: async () => [{ address: '127.0.0.1', family: 4 }],
    }),
    (error: unknown) =>
      error instanceof AppError && error.code === 'PRIVATE_NETWORK_HOST_BLOCKED',
  )
})

test('Dify package download rejects oversized packages before reading', async () => {
  await assert.rejects(
    downloadDifyPlugin('langgenius/jina_tool', '0.0.15', {
      fetchImpl: async () => new Response(new Uint8Array([1]), {
        status: 200,
        headers: { 'content-length': String(21 * 1024 * 1024) },
      }),
      lookupImpl: PUBLIC_LOOKUP,
    }),
    (error: unknown) =>
      error instanceof AppError &&
      error.code === 'DIFY_PACKAGE_TOO_LARGE' &&
      error.status === 413,
  )
})

function jsonResponse(value: unknown) {
  return new Response(JSON.stringify(value), {
    status: 200,
    headers: { 'content-type': 'application/json' },
  })
}
