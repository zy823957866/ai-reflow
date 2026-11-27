import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import test from 'node:test'
import { resolveMcpRequestUserId } from '@ai-reflow/platform'

const userId = '018f0000-0000-7000-8000-000000000001'

test('an MCP token resolves to the exposure owner', async () => {
  const calls: Array<{ query: string; values: unknown[] }> = []
  const sql = createOwnerLookupSql(calls, [{ user_id: userId }])

  const ownerId = await resolveMcpRequestUserId(
    sql,
    'Bearer inbound-token',
    undefined,
  )

  assert.equal(ownerId, userId)
  assert.equal(calls.length, 1)
  assert.match(calls[0].query, /u\.status = 1/)
  assert.match(calls[0].query, /u\.deleted_at is null/)
  assert.ok(
    calls[0].values.includes(
      createHash('sha256').update('inbound-token').digest('hex'),
    ),
  )
  assert.equal(calls[0].values.includes('inbound-token'), false)
})

test('an unknown MCP token has no owner', async () => {
  const sql = createOwnerLookupSql([], [])

  const ownerId = await resolveMcpRequestUserId(
    sql,
    undefined,
    'unknown-token',
  )

  assert.equal(ownerId, null)
})

test('a request without an MCP token skips the owner lookup', async () => {
  const calls: Array<{ query: string; values: unknown[] }> = []
  const sql = createOwnerLookupSql(calls, [{ user_id: userId }])

  const ownerId = await resolveMcpRequestUserId(sql, undefined, undefined)

  assert.equal(ownerId, null)
  assert.equal(calls.length, 0)
})

function createOwnerLookupSql(
  calls: Array<{ query: string; values: unknown[] }>,
  rows: Array<{ user_id: string }>,
) {
  return ((strings: TemplateStringsArray, ...values: unknown[]) => {
    calls.push({ query: strings.join('?'), values })
    return Promise.resolve(rows)
  }) as never
}
