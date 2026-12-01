import assert from 'node:assert/strict'
import test from 'node:test'
import { McpRepository } from '@ai-reflow/platform'

const userId = '018f0000-0000-7000-8000-000000000001'

test('cursor pagination walks 1000 connections exactly once', async () => {
  const repo = new McpRepository(createSql(buildRows(1000)), userId)
  const seen = new Set<string>()
  let cursor: string | undefined
  let pages = 0

  for (;;) {
    const page = await repo.page({ limit: 200, cursor })
    pages += 1
    assert.equal(page.total, 1000)
    for (const item of page.items) {
      assert.equal(seen.has(item.id), false, `duplicate ${item.id}`)
      seen.add(item.id)
    }
    if (!page.nextCursor) break
    cursor = page.nextCursor
    assert.ok(pages < 10, 'pagination did not terminate')
  }

  assert.equal(seen.size, 1000)
  assert.equal(pages, 5)
})

test('cursor pagination keeps search and status filters', async () => {
  const repo = new McpRepository(createSql(buildRows(60)), userId)
  const page = await repo.page({ search: 'server-01', limit: 10 })

  assert.equal(page.total, 10)
  assert.ok(page.items.every((item) => item.name.includes('server-01')))

  const healthy = await repo.page({ status: 'healthy', limit: 5 })
  assert.equal(healthy.total, 20)
  assert.ok(healthy.items.every((item) => item.status === 'healthy'))
})

function buildRows(count: number) {
  return Array.from({ length: count }, (_, index) => {
    const id = `mcp_${String(index).padStart(4, '0')}`
    return {
      id: `018f0000-0000-7000-8000-${String(index).padStart(12, '0')}`,
      public_id: id,
      scope_type: 'workspace',
      scope_id: null,
      name: `server-${String(index % 100).padStart(3, '0')}`,
      slug: `server-${String(index % 100).padStart(3, '0')}`,
      description: '',
      transport: 'streamable-http' as const,
      endpoint: `https://plugin-${index}.example.com/mcp`,
      command: null,
      args: [],
      auth_type: 'bearer',
      credential_id: null,
      credential_name: null,
      headers: {},
      allowed_hosts: ['plugin.example.com'],
      tool_allowlist: [],
      timeouts: {},
      retry_policy: {},
      enabled: true,
      health_status: (index % 3 === 0
        ? 'healthy'
        : index % 3 === 1
          ? 'degraded'
          : 'offline') as 'healthy' | 'degraded' | 'offline',
      last_checked_at: null,
      // 每 10 条共享一个时间戳，覆盖 createdAt 相同、按 id 兜底的游标分支。
      created_at: new Date(2026, 0, 1 + Math.floor(index / 10)),
      updated_at: new Date(2026, 0, 1 + Math.floor(index / 10)),
      tool_count: 2,
      call_count: 0,
      latency_ms: 12,
    }
  })
}

function createSql(rows: Array<Record<string, unknown>>) {
  return ((_strings: TemplateStringsArray) => Promise.resolve(rows)) as never
}
