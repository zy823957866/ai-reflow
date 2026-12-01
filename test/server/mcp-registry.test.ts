import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import {
  fetchRegistryPage,
  syncOfficialRegistry,
} from '../../apps/server/src/mcp-registry'

const registryPayload = {
  servers: [
    {
      server: {
        name: 'io.github.github/github-mcp-server',
        version: '1.2.0',
        description: 'GitHub MCP Server',
        remotes: [
          {
            type: 'streamable-http',
            url: 'https://api.githubcopilot.com/mcp/',
          },
        ],
        packages: [
          {
            registryType: 'npm',
            identifier: '@github/github-mcp-server',
            version: '1.2.0',
            runtimeArguments: [{ value: '--token' }],
          },
        ],
      },
      _meta: {
        'io.modelcontextprotocol.registry/official': {
          status: 'active',
          publishedAt: '2026-11-20T08:00:00.000Z',
          isLatest: true,
        },
      },
    },
  ],
  metadata: { nextCursor: 'cursor-2' },
}

test('registry page fetch uses latest version, limit and cursor', async () => {
  let requested: URL | undefined
  const result = await fetchRegistryPage(
    { limit: 50, cursor: 'cursor-1' },
    {
      fetch: async (input) => {
        requested = new URL(String(input))
        return jsonResponse(registryPayload)
      },
    },
  )

  assert.ok(requested)
  assert.equal(requested.origin, 'https://registry.modelcontextprotocol.io')
  assert.equal(requested.pathname, '/v0/servers')
  assert.equal(requested.searchParams.get('version'), 'latest')
  assert.equal(requested.searchParams.get('limit'), '50')
  assert.equal(requested.searchParams.get('cursor'), 'cursor-1')
  assert.equal(result.nextCursor, 'cursor-2')
  assert.equal(result.items[0]?.slug, 'github-mcp-server')
  assert.doesNotMatch(JSON.stringify(result.items), /runtimeArguments/)
})

test('registry page fetch rejects non-2xx and oversized responses', async () => {
  await assert.rejects(
    fetchRegistryPage({}, {
      fetch: async () => new Response('nope', { status: 503 }),
    }),
    /503/,
  )
  await assert.rejects(
    fetchRegistryPage({}, {
      fetch: async () => new Response('{}', {
        status: 200,
        headers: { 'content-length': String(11 * 1024 * 1024) },
      }),
    }),
    /10 MB/,
  )
})

test('sync reads every page before replacing the repository snapshot', async () => {
  const calls: Array<{ limit?: number; cursor?: string }> = []
  const saved: unknown[][] = []
  const repository = {
    async syncOfficialServers(items: unknown[]) {
      saved.push(items)
    },
  }

  const result = await syncOfficialRegistry(repository, {
    fetchPage: async (query) => {
      calls.push(query)
      return query.cursor
        ? { items: [], nextCursor: undefined }
        : { items: [{ publicId: 'one' }], nextCursor: 'next' }
    },
  })

  assert.deepEqual(calls, [
    { limit: 100, cursor: undefined },
    { limit: 100, cursor: 'next' },
  ])
  assert.equal(result.synced, 1)
  assert.equal(saved.length, 1)
  assert.equal(saved[0]?.length, 1)
})

test('sync failure does not overwrite the previous snapshot', async () => {
  let called = false
  const repository = {
    async syncOfficialServers() {
      called = true
    },
  }

  await assert.rejects(
    syncOfficialRegistry(repository, {
      fetchPage: async () => {
        throw new Error('registry unavailable')
      },
    }),
    /registry unavailable/,
  )
  assert.equal(called, false)
})

test('server exposes the MCP market and unified connection routes', () => {
  const source = readFileSync(
    new URL('../../apps/server/src/main.ts', import.meta.url),
    'utf8',
  )
  for (const route of [
    "@Get('mcp/market')",
    "@Get('mcp/market/:id')",
    "@Post('mcp/market/sync')",
    "@Post('mcp/market/:id/connect-plan')",
    "@Post('mcp/connections/from-plan')",
    "@Post('mcp/connections/manual')",
    "@Post('mcp/connections/:id/refresh-tools')",
  ]) {
    assert.match(source, new RegExp(route.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')))
  }
})

function jsonResponse(value: unknown) {
  return new Response(JSON.stringify(value), {
    status: 200,
    headers: { 'content-type': 'application/json' },
  })
}
