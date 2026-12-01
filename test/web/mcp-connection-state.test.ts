import assert from 'node:assert/strict'
import test from 'node:test'
import {
  canEnableMcpConnection,
  canSyncMcpConnection,
  toggleToolAllowlist,
} from '../../apps/web/src/pages/mcp/utils'

test('only a tested connection can be enabled', () => {
  assert.equal(canEnableMcpConnection('connected'), true)
  for (const status of ['draft', 'testing', 'failed', undefined]) {
    assert.equal(canEnableMcpConnection(status), false)
  }
})

test('bulk sync skips disabled and untested connections', () => {
  assert.equal(
    canSyncMcpConnection({ enabled: true, provisioningStatus: 'connected' }),
    true,
  )
  assert.equal(
    canSyncMcpConnection({ enabled: false, provisioningStatus: 'connected' }),
    false,
  )
  assert.equal(
    canSyncMcpConnection({ enabled: true, provisioningStatus: 'failed' }),
    false,
  )
})

test('tool allowlist toggles one tool and preserves the rest', () => {
  const tools = [
    { name: 'search', enabled: true },
    { name: 'write', enabled: false },
    { name: 'read', enabled: true },
  ]

  assert.deepEqual(toggleToolAllowlist(tools, 'write'), ['search', 'write', 'read'])
  assert.deepEqual(
    toggleToolAllowlist(
      tools.map((tool) => ({ ...tool, enabled: true })),
      'write',
    ),
    ['search', 'read'],
  )
})
