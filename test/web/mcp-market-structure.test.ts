import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'

function readSource(relativePath: string) {
  return readFileSync(new URL(`../../${relativePath}`, import.meta.url), 'utf8')
}

test('primary navigation places MCP between plugins and agents', () => {
  const menu = readSource('apps/web/src/components/Menu.vue')
  const plugins = menu.indexOf("to: '/plugins'")
  const mcp = menu.indexOf("to: '/mcp'")
  const agents = menu.indexOf("to: '/agents'")
  const skills = menu.indexOf("to: '/skills'")

  assert.ok(plugins >= 0, '侧边栏缺少插件市场入口')
  assert.ok(mcp > plugins, 'MCP 连接应位于插件市场下方')
  assert.ok(agents > mcp, '智能体应位于 MCP 连接下方')
  assert.ok(skills > agents, '技能市场应位于智能体下方')
  assert.match(menu, /label: 'MCP 连接'/)
  assert.match(menu, /label: '智能体'/)
  assert.doesNotMatch(menu, /label: 'Agent'/)
})

test('MCP and agent routes use the new product names', () => {
  const router = readSource('apps/web/src/router/index.ts')

  assert.match(router, /path: '\/mcp'[\s\S]*title: 'MCP 连接'/)
  assert.match(router, /path: '\/agents'[\s\S]*title: '智能体'/)
})

test('MCP page exposes market, connections and manual views', () => {
  const page = readSource('apps/web/src/pages/McpPage.vue')

  assert.match(page, /MCP 市场/)
  assert.match(page, /我的连接/)
  assert.match(page, /手动添加/)
  assert.match(page, /view === 'market'/)
  assert.match(page, /view === 'connections'/)
  assert.match(page, /view === 'manual'/)
  assert.match(page, /provisioningStatus/)
  assert.match(page, /canEnableMcpConnection/)
  assert.match(page, /canSyncMcpConnection/)
  assert.match(page, /toggleToolAllowlist/)
  assert.match(page, /toolAllowlist/)
})

test('MCP market view exposes search, facets and responsive cards', () => {
  const market = readSource('apps/web/src/pages/mcp/components/McpMarketView.vue')

  assert.match(market, /v-model="filters\.search"/)
  assert.match(market, /aria-label="市场来源筛选"/)
  assert.match(market, /aria-label="市场分类筛选"/)
  assert.match(market, /aria-label="市场认证方式筛选"/)
  assert.match(market, /aria-label="市场传输协议筛选"/)
  assert.match(market, /grid-cols-1/)
  assert.match(market, /md:grid-cols-2/)
  assert.match(market, /xl:grid-cols-3/)
  assert.match(market, /清除筛选/)
})

test('MCP cards use connection language and never invent unknown tool counts', () => {
  const card = readSource('apps/web/src/pages/mcp/components/McpMarketCard.vue')
  const utils = readSource('apps/web/src/pages/mcp/utils.ts')

  assert.match(card, /连接/)
  assert.doesNotMatch(card, />\s*安装\s*</)
  assert.match(card, /本地安装暂不支持/)
  assert.match(utils, /连接后查看工具/)
})

test('MCP detail drawer collects credentials and shows safety guidance', () => {
  const drawer = readSource('apps/web/src/pages/mcp/components/McpDetailDrawer.vue')

  assert.match(drawer, /createMcpConnectPlan/)
  assert.match(drawer, /provisionMcpFromPlan/)
  assert.match(drawer, /endpointIsSecret/)
  assert.match(drawer, /Bearer/)
  assert.match(drawer, /自定义 Header/)
  assert.match(drawer, /发布方已验证不代表安全扫描通过/)
  assert.match(drawer, /连接已测试，确认后可在我的连接中启用/)
  assert.match(drawer, /查看我的连接/)
})

test('MCP manual view provides Dify, Coze, HTTP and JSON connection flows', () => {
  const manual = readSource('apps/web/src/pages/mcp/components/McpManualAddView.vue')
  const page = readSource('apps/web/src/pages/McpPage.vue')

  assert.match(manual, /Dify 应用/)
  assert.match(manual, /扣子 MCP/)
  assert.match(manual, /自定义 HTTP/)
  assert.match(manual, /JSON/)
  assert.match(manual, /本地 stdio 连接暂不支持/)
  assert.match(manual, /parseMcpServerJson/)
  assert.match(manual, /provisionMcpManual/)
  assert.match(manual, /查看我的连接/)

  assert.match(page, /<McpMarketView/)
  assert.match(page, /<McpManualAddView/)
})

test('MCP marketplace API client exposes plan and provisioning routes', () => {
  const api = readSource('apps/web/src/services/reflowApi.ts')

  assert.match(api, /listMcpMarket/)
  assert.match(api, /getMcpMarketEntry/)
  assert.match(api, /createMcpConnectPlan/)
  assert.match(api, /provisionMcpFromPlan/)
  assert.match(api, /provisionMcpManual/)
  assert.match(api, /refreshMcpConnectionTools/)
})
