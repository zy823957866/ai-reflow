import assert from 'node:assert/strict'
import test from 'node:test'
import { parseMcpServerJson } from '../../apps/web/src/pages/mcp/utils'

test('parses one or more remote MCP servers from pasted JSON', () => {
  const parsed = parseMcpServerJson(JSON.stringify({
    mcpServers: {
      github: {
        url: 'https://api.githubcopilot.com/mcp/',
        headers: {
          Authorization: 'Bearer ${GITHUB_TOKEN}',
        },
      },
      docs: {
        url: 'https://mcp.example.com/docs',
      },
    },
  }))

  assert.deepEqual(parsed, [
    {
      name: 'github',
      endpoint: 'https://api.githubcopilot.com/mcp/',
      headers: {
        Authorization: 'Bearer ${GITHUB_TOKEN}',
      },
    },
    {
      name: 'docs',
      endpoint: 'https://mcp.example.com/docs',
      headers: {},
    },
  ])
})

test('rejects local stdio fields even when a remote url is present', () => {
  for (const field of ['command', 'args', 'env'] as const) {
    assert.throws(
      () => parseMcpServerJson(JSON.stringify({
        mcpServers: {
          unsafe: {
            url: 'https://mcp.example.com',
            [field]: field === 'command' ? 'npx example-mcp' : [],
          },
        },
      })),
      /本地 stdio 连接暂不支持/,
    )
  }
})

test('rejects stdio type and local command style server definitions', () => {
  assert.throws(
    () => parseMcpServerJson(JSON.stringify({
      mcpServers: {
        unsafe: {
          type: 'stdio',
          url: 'https://mcp.example.com',
        },
      },
    })),
    /本地 stdio 连接暂不支持/,
  )
})

test('rejects invalid and non-HTTPS endpoints', () => {
  assert.throws(
    () => parseMcpServerJson(JSON.stringify({
      mcpServers: {
        invalid: {
          url: 'not-a-url',
        },
      },
    })),
    /必须是合法 URL/,
  )

  assert.throws(
    () => parseMcpServerJson(JSON.stringify({
      mcpServers: {
        insecure: {
          url: 'http://mcp.example.com',
        },
      },
    })),
    /只支持 HTTPS/,
  )
})

test('rejects malformed JSON and empty server maps with clear errors', () => {
  assert.throws(() => parseMcpServerJson('{'), /JSON 格式不正确/)
  assert.throws(
    () => parseMcpServerJson(JSON.stringify({ mcpServers: {} })),
    /至少需要一个远程 MCP Server/,
  )
})
