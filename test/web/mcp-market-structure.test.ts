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
})
