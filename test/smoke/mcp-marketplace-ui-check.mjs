import assert from 'node:assert/strict'
import { mkdir } from 'node:fs/promises'
import { chromium } from '@playwright/test'

const baseUrl = process.env.WEB_URL ?? 'http://localhost:5173'
const output = 'artifacts/mcp-marketplace-check'
const chromePath = process.env.CHROME_PATH
  ?? 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe'

const connections = [
  {
    id: 'mcp_github',
    name: 'GitHub',
    slug: 'github',
    description: '查询仓库、Issue 与 Pull Request，使用个人访问令牌认证。',
    endpoint: 'https://api.githubcopilot.com/mcp',
    endpointLabel: 'api.githubcopilot.com',
    host: 'api.githubcopilot.com',
    transport: 'streamable-http',
    status: 'healthy',
    enabled: true,
    tools: 28,
    calls: 46,
    latencyMs: 84,
    authType: 'bearer',
    allowlist: ['api.githubcopilot.com'],
    installSource: 'manual',
    provisioningStatus: 'connected',
    lastSyncAt: '2026-12-01T02:00:00.000Z',
    createdAt: '2026-11-20T00:00:00.000Z',
    updatedAt: '2026-12-01T00:00:00.000Z',
  },
  {
    id: 'mcp_docs',
    name: '内部文档',
    slug: 'docs',
    description: '团队文档检索，尚未完成首次连接测试。',
    endpoint: 'https://mcp.example.com/docs',
    endpointLabel: 'mcp.example.com',
    host: 'mcp.example.com',
    transport: 'sse',
    status: 'offline',
    enabled: false,
    tools: 6,
    calls: 3,
    latencyMs: 340,
    authType: 'none',
    allowlist: ['mcp.example.com'],
    installSource: 'manual',
    provisioningStatus: 'draft',
    createdAt: '2026-11-28T00:00:00.000Z',
    updatedAt: '2026-12-01T00:00:00.000Z',
  },
]

const toolSchemaProperties = Object.fromEntries(
  Array.from({ length: 48 }, (_, index) => [
    `query_${index + 1}`,
    {
      type: 'string',
      description: `用于验证大型 inputSchema 滚动性能的第 ${index + 1} 个参数。`,
    },
  ]),
)

const tools = [
  {
    id: 'tool_search',
    name: 'search_repositories',
    title: '搜索仓库',
    description: '按关键词搜索 GitHub 仓库。',
    readOnly: true,
    destructive: false,
    calls: 12,
    latencyMs: 95,
    schema: {
      type: 'object',
      properties: toolSchemaProperties,
      required: ['query_1'],
    },
    schemaHash: `sha256:${'a'.repeat(64)}`,
    enabled: true,
  },
]

const keys = [
  {
    id: 'key_github',
    name: 'GitHub 生产 Token',
    category: 'mcp',
    authType: 'bearer',
    maskedHint: '•••• 9f3c',
    usedBy: 1,
    description: 'GitHub MCP 生产环境',
    createdAt: '2026-11-20T00:00:00.000Z',
    updatedAt: '2026-12-01T00:00:00.000Z',
  },
  {
    id: 'key_github_env',
    name: 'GitHub Classic Token',
    category: 'env',
    envKey: 'GITHUB_TOKEN',
    authType: 'bearer',
    maskedHint: 'ENV 密钥 · •••• cBKF6',
    usedBy: 0,
    description: 'GitHub API 技能导入',
    createdAt: '2026-12-02T00:00:00.000Z',
    updatedAt: '2026-12-02T00:00:00.000Z',
  },
]

await mkdir(output, { recursive: true })
const browser = await chromium.launch({
  headless: true,
  executablePath: chromePath,
})
const report = []

for (const viewport of [
  { name: 'desktop', width: 1440, height: 1000 },
  { name: 'mobile', width: 390, height: 844 },
]) {
  const context = await browser.newContext({ viewport })
  await context.route('**/*', (route) => {
    const request = route.request()
    const url = new URL(request.url())
    const path = url.pathname
    if (!path.startsWith('/api/')) return route.continue()
    if (path === '/api/auth/me') {
      return json(route, {
        id: '00000000-0000-7000-8000-000000000001',
        username: 'admin',
        userNo: 'ADMIN001',
        role: 'admin',
        status: 1,
        createdAt: '2026-11-27T00:00:00.000Z',
        updatedAt: '2026-11-27T00:00:00.000Z',
      })
    }
    if (path === '/api/mcp/servers/page') {
      return json(route, {
        items: connections,
        total: connections.length,
        nextCursor: null,
      })
    }
    if (path === '/api/mcp/keys') return json(route, keys)
    if (path === '/api/model-connections/model_setting') return json(route, [])
    if (/^\/api\/mcp\/servers\/[^/]+\/tools$/.test(path)) return json(route, tools)
    return json(route, {})
  })

  const page = await context.newPage()
  const errors = []
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text())
  })
  page.on('pageerror', (error) => errors.push(error.message))

  await page.goto(`${baseUrl}/mcp`, { waitUntil: 'networkidle' })
  await page.getByRole('button', { name: '手动添加 MCP' }).first().waitFor()

  assert.equal(await page.getByText('MCP 市场').count(), 0)
  assert.equal(await page.getByText('Dify 应用').count(), 0)
  assert.equal(await page.getByText('扣子 MCP').count(), 0)
  assert.equal(await page.getByText('网关设置').count(), 0)
  assert.equal(await page.getByText('从目录导入').count(), 0)

  const cards = page.locator('article')
  assert.equal(await cards.count(), connections.length)

  const githubCard = cards.filter({
    has: page.getByRole('heading', { name: 'GitHub', exact: true }),
  })
  assert.equal(await githubCard.count(), 1)
  assert.equal(await githubCard.getByText('运行中').count(), 1)
  assert.equal(
    await page.getByText('内部文档', { exact: true }).count(),
    1,
  )
  await githubCard.getByRole('button', { name: '禁用' }).waitFor()
  await githubCard.getByRole('button', { name: '删除' }).waitFor()
  await githubCard.getByRole('button', { name: '详情' }).waitFor()
  assert.equal(await page.getByRole('button', { name: '测试连接' }).count(), 0)
  assert.equal(await page.getByRole('button', { name: '启用', exact: true }).count(), 1)

  if (viewport.name === 'desktop') {
    const links = await page.locator('aside a, nav a').evaluateAll((nodes) =>
      nodes.map((node) => node.getAttribute('href')),
    )
    const expected = ['/agents', '/mcp', '/plugins', '/skills']
    const positions = expected.map((href) => links.indexOf(href))
    assert.ok(positions.every((position) => position >= 0), '主菜单缺少条目')
    assert.deepEqual(
      [...positions].sort((a, b) => a - b),
      positions,
      '菜单顺序应为智能体、MCP 连接、插件市场、技能市场',
    )
  }

  await page.screenshot({ path: `${output}/${viewport.name}-connections.png`, fullPage: true })

  const search = page.getByRole('textbox', { name: '搜索 MCP 连接' })
  await search.fill('GitHub')
  await page.waitForTimeout(150)
  assert.equal(await cards.count(), 1)
  await search.fill('')
  await page.waitForTimeout(150)
  assert.equal(await cards.count(), connections.length)

  await githubCard.click()
  const drawer = page.getByRole('dialog')
  await drawer.waitFor()
  await drawer.getByText('连接配置', { exact: true }).waitFor()
  await drawer.getByText('https://api.githubcopilot.com/mcp', { exact: true }).first().waitFor()
  assert.equal(await drawer.getByText('复制配置', { exact: true }).count(), 0)
  assert.equal(await drawer.getByText('工作流即工具', { exact: true }).count(), 0)
  assert.equal(await drawer.getByText('最近调用', { exact: true }).count(), 0)
  assert.equal(await drawer.getByRole('button', { name: '测试连接' }).count(), 0)
  await drawer.getByText('工具目录', { exact: true }).waitFor()
  await drawer.getByText('认证与密钥', { exact: true }).waitFor()
  await drawer.getByText('绑定已保存密钥', { exact: true }).waitFor()
  await drawer.getByText('search_repositories', { exact: true }).first().waitFor()
  await drawer.getByRole('button', { name: '测试调用' }).click()
  const debug = page.getByTestId('mcp-tool-debug')
  await debug.waitFor()
  await debug.getByRole('button', { name: 'Schema' }).click()
  await debug.getByTestId('mcp-tool-schema').waitFor()
  await debug.getByText('inputSchema', { exact: true }).waitFor()
  const schemaCode = debug.getByTestId('mcp-tool-schema').locator('pre')
  const schemaScroll = await schemaCode.evaluate((element) => ({
    clientHeight: element.clientHeight,
    scrollHeight: element.scrollHeight,
  }))
  assert.ok(
    schemaScroll.scrollHeight > schemaScroll.clientHeight,
    `${viewport.name} 的大型 Schema 应拥有独立滚动区`,
  )
  await schemaCode.evaluate((element) => {
    element.scrollTop = 240
  })
  assert.ok(await schemaCode.evaluate((element) => element.scrollTop > 0))
  await page.screenshot({ path: `${output}/${viewport.name}-schema.png`, fullPage: false })
  await debug.getByRole('button', { name: '关闭调试' }).click()
  await debug.waitFor({ state: 'hidden' })
  await page.screenshot({ path: `${output}/${viewport.name}-detail.png`, fullPage: false })
  await drawer.getByRole('button', { name: '关闭详情' }).click()
  await drawer.waitFor({ state: 'hidden' })

  await page.getByRole('button', { name: '手动添加 MCP' }).first().click()
  const manual = page.getByRole('dialog')
  await manual.waitFor()
  await manual.getByRole('button', { name: '表单填写' }).waitFor()
  await manual.getByRole('button', { name: 'JSON 导入' }).waitFor()
  assert.equal(await manual.getByRole('button', { name: '关闭' }).count(), 1)
  assert.equal(await manual.getByText('使用 Dify 应用模板').count(), 0)
  assert.equal(await manual.getByText('使用扣子 MCP 模板').count(), 0)
  assert.equal(await manual.getByText('网关设置').count(), 0)

  await manual.getByRole('button', { name: 'JSON 导入' }).click()
  await manual.getByText('粘贴 mcpServers JSON').waitFor()
  await page.screenshot({ path: `${output}/${viewport.name}-manual.png`, fullPage: false })
  await manual.getByRole('button', { name: '取消' }).click()
  await manual.waitFor({ state: 'hidden' })

  await page.goto(`${baseUrl}/models?section=keys`, { waitUntil: 'networkidle' })
  await page.getByRole('heading', { name: '密钥管理' }).waitFor()
  const mcpKeyTab = page.getByRole('tab', { name: /MCP/ })
  const envKeyTab = page.getByRole('tab', { name: /ENV/ })
  await mcpKeyTab.waitFor()
  await envKeyTab.waitFor()
  const visibleKey = viewport.name === 'desktop'
    ? page.locator('tbody tr:visible').getByText('GitHub 生产 Token', { exact: true })
    : page.locator('article:visible').getByText('GitHub 生产 Token', { exact: true })
  await visibleKey.waitFor()

  await envKeyTab.click()
  const visibleEnvKey = viewport.name === 'desktop'
    ? page.locator('tbody tr:visible').getByText('GitHub Classic Token', { exact: true })
    : page.locator('article:visible').getByText('GitHub Classic Token', { exact: true })
  await visibleEnvKey.waitFor()
  const visibleEnvRow = viewport.name === 'desktop'
    ? page.locator('tbody tr:visible').filter({ hasText: 'GitHub Classic Token' })
    : page.locator('article:visible').filter({ hasText: 'GitHub Classic Token' })
  await visibleEnvRow.getByText('GITHUB_TOKEN', { exact: true }).waitFor()

  await page.getByRole('button', { name: '新增密钥' }).click()
  const keyDialog = page.getByRole('dialog')
  await keyDialog.getByText('新增密钥', { exact: true }).waitFor()
  await keyDialog.getByLabel('密钥名称').waitFor()
  await keyDialog.getByLabel('环境变量名').waitFor()
  await page.screenshot({ path: `${output}/${viewport.name}-env-key.png`, fullPage: false })
  await keyDialog.getByRole('button', { name: '取消' }).click()
  await keyDialog.waitFor({ state: 'hidden' })

  await mcpKeyTab.click()
  await visibleKey.waitFor()
  await page.getByRole('button', { name: '新增密钥' }).click()
  await keyDialog.getByText('新增密钥', { exact: true }).waitFor()
  await keyDialog.getByLabel('认证方式').waitFor()
  assert.equal(await keyDialog.getByLabel('环境变量名').count(), 0)
  await page.screenshot({ path: `${output}/${viewport.name}-keys.png`, fullPage: false })
  await keyDialog.getByRole('button', { name: '取消' }).click()
  await keyDialog.waitFor({ state: 'hidden' })

  const overflow = await page.evaluate(() => ({
    documentWidth: document.documentElement.scrollWidth,
    viewportWidth: document.documentElement.clientWidth,
  }))
  assert.ok(
    overflow.documentWidth <= overflow.viewportWidth + 1,
    `${viewport.name} 横向溢出 ${overflow.documentWidth}px > ${overflow.viewportWidth}px`,
  )
  assert.deepEqual(errors, [])
  report.push({ viewport: viewport.name, errors, overflow })
  await context.close()
}

await browser.close()
console.log(JSON.stringify(report, null, 2))

function json(route, value, status = 200) {
  return route.fulfill({
    status,
    contentType: 'application/json',
    body: JSON.stringify(value),
  })
}
