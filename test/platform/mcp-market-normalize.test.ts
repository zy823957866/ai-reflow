import assert from 'node:assert/strict'
import test from 'node:test'
import {
  CURATED_MCP_MARKET,
  normalizeRegistryServer,
  sanitizeEndpoint,
} from '@ai-reflow/platform'

test('registry server metadata is normalized without executable package fields', () => {
  const entry = normalizeRegistryServer({
    server: {
      name: 'io.github.github/github-mcp-server',
      version: '1.2.0',
      description: 'GitHub MCP Server',
      repository: { url: 'https://github.com/github/github-mcp-server' },
      remotes: [
        {
          type: 'streamable-http',
          url: 'https://api.githubcopilot.com/mcp/',
          headers: [
            {
              name: 'Authorization',
              description: 'GitHub PAT',
              isRequired: true,
              isSecret: true,
            },
          ],
        },
      ],
      packages: [
        {
          registryType: 'npm',
          identifier: '@github/github-mcp-server',
          version: '1.2.0',
          transport: { type: 'stdio' },
          runtimeArguments: [{ value: '--token', isRequired: true }],
          environmentVariables: [{ name: 'GITHUB_TOKEN', isSecret: true }],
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
  })

  assert.equal(entry.sourceName, 'io.github.github/github-mcp-server')
  assert.equal(entry.slug, 'github-mcp-server')
  assert.equal(entry.title, 'Github Mcp Server')
  assert.equal(entry.publisher, 'github')
  assert.equal(entry.latestVersion, '1.2.0')
  assert.deepEqual(entry.transportKinds, ['streamable-http'])
  assert.deepEqual(entry.authKinds, ['bearer'])
  assert.equal(entry.repositoryUrl, 'https://github.com/github/github-mcp-server')
  assert.match(entry.manifestHash, /^sha256:[0-9a-f]{64}$/)
  assert.deepEqual(entry.packages, [
    {
      registryType: 'npm',
      identifier: '@github/github-mcp-server',
      version: '1.2.0',
      transport: 'stdio',
    },
  ])
  const serialized = JSON.stringify(entry)
  assert.doesNotMatch(serialized, /runtimeArguments|environmentVariables|command/)
})

test('endpoint sanitization removes credentials, query and path material', () => {
  const result = sanitizeEndpoint(
    'https://user:password@dify.example.com/mcp/private-token?token=secret#section',
  )

  assert.deepEqual(result, {
    endpoint: 'https://dify.example.com',
    endpointLabel: 'dify.example.com',
    host: 'dify.example.com',
  })
  assert.doesNotMatch(JSON.stringify(result), /password|private-token|secret|token/)
  assert.throws(() => sanitizeEndpoint('not-a-url'), /URL/)
})

test('curated catalog includes remote-ready entries for Dify and Coze', () => {
  const names = CURATED_MCP_MARKET.map((entry) => entry.name)
  for (const name of ['GitHub', 'Context7', 'DeepWiki', 'Dify', '扣子']) {
    assert.ok(names.includes(name), `精选目录缺少 ${name}`)
  }

  const serialized = JSON.stringify(CURATED_MCP_MARKET)
  assert.doesNotMatch(serialized, /Bearer\s+[A-Za-z0-9._-]{12,}/)
  assert.doesNotMatch(serialized, /token=[A-Za-z0-9._-]{8,}/)
  assert.doesNotMatch(serialized, /localhost|127\.0\.0\.1|10\.\d+\.\d+\.\d+/)

  const dify = CURATED_MCP_MARKET.find((entry) => entry.name === 'Dify')
  const coze = CURATED_MCP_MARKET.find((entry) => entry.name === '扣子')
  assert.ok(dify && coze)
  assert.equal(dify.template.endpoint, '')
  assert.equal(dify.template.endpointIsSecret, true)
  assert.equal(dify.template.requiresEndpoint, true)
  assert.equal(coze.template.endpoint, '')
  assert.equal(coze.template.requiresEndpoint, true)
})
