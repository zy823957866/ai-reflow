import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import test from 'node:test'

function readSource(relativePath: string) {
  return readFileSync(new URL(`../../${relativePath}`, import.meta.url), 'utf8')
}

test('primary navigation follows the current product order', () => {
  const menu = readSource('apps/web/src/components/Menu.vue')
  const plugins = menu.indexOf("to: '/plugins'")
  const mcp = menu.indexOf("to: '/mcp'")
  const agents = menu.indexOf("to: '/agents'")
  const skills = menu.indexOf("to: '/skills'")

  assert.ok(plugins >= 0, '侧边栏缺少插件市场入口')
  assert.ok(mcp > agents, 'MCP 连接应位于智能体下方')
  assert.ok(plugins > mcp, '插件市场应位于 MCP 连接下方')
  assert.ok(skills > plugins, '技能市场应位于插件市场下方')
  assert.match(menu, /label: 'MCP 连接'/)
  assert.match(menu, /label: '智能体'/)
  assert.doesNotMatch(menu, /label: 'Agent'/)
})

test('MCP and agent routes use the new product names', () => {
  const router = readSource('apps/web/src/router/index.ts')

  assert.match(router, /path: '\/mcp'[\s\S]*title: 'MCP 连接'/)
  assert.match(router, /path: '\/agents'[\s\S]*title: '智能体'/)
})

test('MCP page only renders configured connections and manual add', () => {
  const page = readSource('apps/web/src/pages/McpPage.vue')
  const connections = readSource('apps/web/src/pages/mcp/McpConnectionsPage.vue')

  assert.match(page, /<McpConnectionsPage\s*\/>/)
  assert.match(connections, /listMcpServersPage/)
  assert.match(connections, /手动添加 MCP/)
  assert.doesNotMatch(connections, /MCP 市场/)
  assert.doesNotMatch(connections, /Dify/)
  assert.doesNotMatch(connections, /扣子/)
  assert.doesNotMatch(connections, /网关/)
  assert.doesNotMatch(connections, /目录导入/)
  assert.doesNotMatch(connections, /view === 'market'/)
})

test('MCP connection cards mirror the plugin market grid', () => {
  const connections = readSource('apps/web/src/pages/mcp/McpConnectionsPage.vue')
  const card = readSource('apps/web/src/pages/mcp/components/McpConnectionCard.vue')

  assert.match(connections, /repeat\(auto-fill,minmax\(340px,1fr\)\)/)
  assert.match(connections, /statusFilter/)
  assert.match(connections, /搜索名称、slug 或地址/)
  assert.match(card, /<article/)
  assert.match(card, /server\.enabled \? '禁用' : '启用'/)
  assert.match(card, />\s*删除\s*</)
  assert.match(card, />\s*详情\s*</)
  assert.doesNotMatch(card, /测试连接/)
  assert.doesNotMatch(card, /<Switch/)
})

test('MCP detail exposes connection config and a focused tool console', () => {
  const connections = readSource('apps/web/src/pages/mcp/McpConnectionsPage.vue')

  assert.match(connections, /连接配置/)
  assert.match(connections, /connectionConfigText/)
  assert.match(connections, /认证与密钥/)
  assert.match(connections, /保存并测试/)
  assert.match(connections, /mcp-tool-debug/)
  assert.match(connections, /mcp-tool-schema/)
  assert.doesNotMatch(connections, />\s*测试连接\s*</)
})

test('manual add dialog offers only custom form and JSON import', () => {
  const dialog = readSource('apps/web/src/pages/mcp/components/McpManualAddDialog.vue')

  assert.match(dialog, /表单填写/)
  assert.match(dialog, /JSON 导入/)
  assert.match(dialog, /parseMcpServerJson/)
  assert.match(dialog, /provisionMcpManual/)
  assert.match(dialog, /Streamable HTTP/)
  assert.match(dialog, /SSE/)
  assert.doesNotMatch(dialog, /Dify/)
  assert.doesNotMatch(dialog, /扣子/)
  assert.doesNotMatch(dialog, /网关/)
  assert.doesNotMatch(dialog, /从目录导入/)
})

test('legacy MCP market views are removed from the web app', () => {
  const removed = [
    'apps/web/src/pages/mcp/components/McpMarketView.vue',
    'apps/web/src/pages/mcp/components/McpMarketCard.vue',
    'apps/web/src/pages/mcp/components/McpDetailDrawer.vue',
    'apps/web/src/pages/mcp/components/McpManualAddView.vue',
    'apps/web/src/pages/mcp/composables/useMcpMarket.ts',
  ]

  for (const relativePath of removed) {
    assert.equal(
      existsSync(new URL(`../../${relativePath}`, import.meta.url)),
      false,
      `${relativePath} 应已删除`,
    )
  }
})

test('MCP detail and tool test use right-side shadcn drawers', () => {
  const connections = readSource('apps/web/src/pages/mcp/McpConnectionsPage.vue')

  assert.match(connections, /<Drawer[\s\S]*direction="right"/)
  assert.match(connections, /DrawerTitle/)
  assert.match(connections, /DrawerClose/)
  assert.match(connections, /测试调用/)
  assert.match(connections, /保存并测试/)
  assert.match(connections, /listMcpKeys/)
  assert.doesNotMatch(connections, /mcp\.json/)
  assert.doesNotMatch(connections, /复制配置/)
  assert.doesNotMatch(connections, /工作流即工具/)
  assert.doesNotMatch(connections, /最近调用/)
  assert.doesNotMatch(connections, /listMcpCalls/)
  assert.doesNotMatch(connections, /WorkflowMcpExposure/)
})

test('manual add dialog keeps a single close control', () => {
  const dialog = readSource('apps/web/src/pages/mcp/components/McpManualAddDialog.vue')

  assert.match(dialog, /:show-close="false"/)
  assert.match(dialog, /aria-label="关闭"/)
  assert.match(dialog, /使用已保存密钥/)
})

test('system settings exposes managed MCP keys', () => {
  const page = readSource('apps/web/src/pages/models/index.vue')
  const list = readSource('apps/web/src/pages/models/components/ManagedKeyList.vue')
  const api = readSource('apps/web/src/services/reflowApi.ts')
  const server = readSource('apps/server/src/main.ts')

  assert.match(page, /密钥管理/)
  assert.match(page, /ManagedKeyList/)
  assert.match(page, /listMcpKeys/)
  assert.match(page, /createMcpKey/)
  assert.match(page, /updateMcpKey/)
  assert.match(page, /deleteMcpKey/)
  assert.match(list, /新增密钥/)
  assert.match(api, /\/api\/mcp\/keys/)
  assert.match(server, /@Get\('mcp\/keys'\)/)
  assert.match(server, /@Post\('mcp\/keys'\)/)
  assert.match(server, /@Patch\('mcp\/keys\/:id'\)/)
  assert.match(server, /@Delete\('mcp\/keys\/:id'\)/)
})

test('managed key edit dialog loads the saved value and toggles visibility', () => {
  const dialog = readSource('apps/web/src/pages/models/components/ManagedKeyDialog.vue')
  const api = readSource('apps/web/src/services/reflowApi.ts')
  const server = readSource('apps/server/src/main.ts')

  assert.match(dialog, /revealMcpKey/)
  assert.match(dialog, /showKey/)
  assert.match(dialog, /EyeOff/)
  assert.match(dialog, /Eye/)
  assert.match(dialog, /showKey \? 'text' : 'password'/)
  assert.match(dialog, /originalKey/)
  assert.match(api, /\/api\/mcp\/keys\/\$\{encodeURIComponent\(keyId\)\}\/secret/)
  assert.match(server, /@Get\('mcp\/keys\/:id\/secret'\)/)
  assert.match(server, /Cache-Control/)
})

test('managed keys split MCP and ENV categories', () => {
  const page = readSource('apps/web/src/pages/models/index.vue')
  const list = readSource('apps/web/src/pages/models/components/ManagedKeyList.vue')
  const dialog = readSource('apps/web/src/pages/models/components/ManagedKeyDialog.vue')
  const api = readSource('apps/web/src/services/reflowApi.ts')
  const connections = readSource('apps/web/src/pages/mcp/McpConnectionsPage.vue')

  assert.match(api, /ManagedSecretCategory/)
  assert.match(api, /category: ManagedSecretCategory/)
  assert.match(api, /envKey\?: string/)
  assert.match(page, /keyCategory/)
  assert.match(page, /:category="keyCategory"/)
  assert.match(page, /category: input\.category/)
  assert.match(list, /keyCategoryTabs/)
  assert.match(list, /MCP/)
  assert.match(list, /ENV/)
  assert.match(list, /filteredKeys/)
  assert.match(list, /update:category/)
  assert.match(dialog, /managed-key-env-key/)
  assert.match(dialog, /环境变量名/)
  assert.match(dialog, /form\.envKey/)
  assert.match(dialog, /category === 'env'/)
  assert.match(dialog, /\^\[A-Z_\]\[A-Z0-9_\]\*\$/)
  assert.match(connections, /key\.category === 'mcp'/)
})

test('inbound call audit and workflow exposure are removed', () => {
  const server = readSource('apps/server/src/main.ts')
  const api = readSource('apps/web/src/services/reflowApi.ts')
  const schemas = readSource('packages/core/src/schemas.ts')
  const migration = readSource('packages/platform/src/db/migrations/0023_drop_inbound_mcp_tables.sql')

  assert.doesNotMatch(server, /mcp\/calls/)
  assert.doesNotMatch(server, /mcp-exposure/)
  assert.doesNotMatch(server, /access-tokens/)
  assert.doesNotMatch(api, /listMcpCalls/)
  assert.doesNotMatch(api, /WorkflowMcpExposure/)
  assert.doesNotMatch(schemas, /workflowMcpExposureSchema/)
  assert.doesNotMatch(schemas, /workflowMcpTokenRotationSchema/)
  assert.doesNotMatch(schemas, /mcpAccessTokenCreateSchema/)
  assert.match(migration, /drop table if exists mcp_call_audit/)
  assert.match(migration, /drop table if exists workflow_mcp_exposures/)
})
