import assert from 'node:assert/strict'
import test from 'node:test'
import {
  createMcpServerSchema,
  updateMcpServerSchema,
} from '@ai-reflow/core'

test('MCP connection headers require secret references', () => {
  const base = {
    name: '写作日记',
    slug: 'writing-diary',
    transport: 'streamable-http',
    endpoint: 'https://plugins.example.com/mcp',
  }

  assert.equal(
    createMcpServerSchema.safeParse({
      ...base,
      headers: { Authorization: 'secret://env/PLUGIN_API_KEY' },
    }).success,
    true,
  )
  assert.equal(
    createMcpServerSchema.safeParse({
      ...base,
      headers: { Authorization: 'Bearer plaintext-token' },
    }).success,
    false,
  )
  assert.equal(
    updateMcpServerSchema.safeParse({
      headers: { 'X-API-Key': 'plaintext-token' },
    }).success,
    false,
  )
})
