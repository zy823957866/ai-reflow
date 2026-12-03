import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'

const dialogSource = readFileSync(
  new URL('../../apps/web/src/pages/mcp/components/McpManualAddDialog.vue', import.meta.url),
  'utf8',
)
const apiSource = readFileSync(
  new URL('../../apps/web/src/services/reflowApi.ts', import.meta.url),
  'utf8',
)
const pageSource = readFileSync(
  new URL('../../apps/web/src/pages/mcp/McpConnectionsPage.vue', import.meta.url),
  'utf8',
)

test('mcp add dialog offers bearer and custom header authentication', () => {
  assert.match(dialogSource, /<SelectItem value="none">/)
  assert.match(dialogSource, /<SelectItem value="bearer">/)
  assert.match(dialogSource, /<SelectItem value="custom-header">/)
  assert.doesNotMatch(dialogSource, /<SelectItem value="api-key">/)
})

test('secrets are submitted once to the manual provisioning endpoint', () => {
  assert.match(
    dialogSource,
    /token: !usingManaged && form\.authType === 'bearer' \? form\.token : undefined/,
  )
  assert.match(dialogSource, /provisionMcpManual/)
  assert.match(dialogSource, /clearSecrets/)
  assert.match(apiSource, /token\?: string/)
})

test('mcp add dialog can reuse a managed key', () => {
  assert.match(dialogSource, /<SelectItem value="managed">/)
  assert.match(dialogSource, /keyId: usingManaged \? form\.keyId : undefined/)
  assert.match(dialogSource, /system settings|系统设置/)
  assert.match(apiSource, /keyId\?: string/)
})

test('no-auth connections can reveal the auth panel to bind a managed key', () => {
  assert.match(pageSource, /selectedServer\.authType === 'none' && !showAuthPanel/)
  assert.match(pageSource, /@click="authPanelRequested = true"/)
  assert.match(
    pageSource,
    /authPanelRequested\.value \|\| \(server\.authType \?\? 'none'\) !== 'none'/,
  )
})
