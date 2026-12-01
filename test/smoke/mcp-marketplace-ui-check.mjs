import assert from 'node:assert/strict'
import { mkdir } from 'node:fs/promises'
import { chromium } from '@playwright/test'

const baseUrl = process.env.WEB_URL ?? 'http://localhost:5173'
const output = 'artifacts/mcp-marketplace-check'
const chromePath = process.env.CHROME_PATH
  ?? 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe'

const entries = [
  {
    id: 'curated_github',
    internalId: '01a2312d-0000-7000-8000-000000000101',
    publicId: 'curated:github',
    sourceName: 'io.github.github/github-mcp-server',
    source: { kind: 'curated', name: '精选目录' },
    slug: 'github',
    name: 'github',
    title: 'GitHub',
    description: '查询仓库、Issue、Pull Request 与代码搜索，支持个人访问令牌认证。',
    publisher: 'GitHub',
    publisherVerified: true,
    official: true,
    featured: true,
    iconUrl: '',
    websiteUrl: 'https://github.com',
    repositoryUrl: 'https://github.com/github/github-mcp-server',
    categories: ['开发工具', '代码'],
    transportKinds: ['streamable-http'],
    authKinds: ['bearer'],
    toolPreview: [
      { name: 'search_repositories', title: '搜索仓库', description: '按关键词搜索仓库。' },
      { name: 'create_issue', title: '创建 Issue', description: '在指定仓库创建 Issue。' },
    ],
    riskLevel: 'medium',
    latestVersion: '0.8.2',
    status: 'active',
    manifestHash: 'sha256:' + 'a'.repeat(64),
    createdAt: '2026-11-20T00:00:00.000Z',
    updatedAt: '2026-12-01T00:00:00.000Z',
  },
  {
    id: 'curated_context7',
    internalId: '01a2312d-0000-7000-8000-000000000102',
    publicId: 'curated:context7',
    sourceName: 'context7',
    source: { kind: 'curated', name: '精选目录' },
    slug: 'context7',
    name: 'context7',
    title: 'Context7',
    description: '为编码助手提供最新版本文档与代码示例。',
    publisher: 'Upstash',
    publisherVerified: true,
    official: true,
    featured: true,
    iconUrl: '',
    websiteUrl: 'https://context7.com',
    repositoryUrl: 'https://github.com/upstash/context7',
    categories: ['开发工具', '文档'],
    transportKinds: ['streamable-http'],
    authKinds: ['none'],
    toolPreview: [
      { name: 'resolve-library-id', title: '解析库', description: '查找文档库标识。' },
    ],
    riskLevel: 'low',
    latestVersion: '1.4.0',
    status: 'active',
    manifestHash: 'sha256:' + 'b'.repeat(64),
    createdAt: '2026-11-21T00:00:00.000Z',
    updatedAt: '2026-12-01T00:00:00.000Z',
  },
  {
    id: 'curated_dify',
    internalId: '01a2312d-0000-7000-8000-000000000103',
    publicId: 'curated:dify',
    sourceName: 'dify',
    source: { kind: 'curated', name: '精选目录' },
    slug: 'dify-app',
    name: 'dify-app',
    title: 'Dify 应用',
    description: '连接 Dify App Access Point。完整地址可能包含凭证，仅在服务端加密保存。',
    publisher: 'Dify',
    publisherVerified: true,
    official: true,
    featured: true,
    iconUrl: '',
    websiteUrl: 'https://dify.ai',
    repositoryUrl: '',
    categories: ['AI 应用'],
    transportKinds: ['streamable-http'],
    authKinds: ['none'],
    toolPreview: [],
    riskLevel: 'high',
    latestVersion: 'latest',
    status: 'active',
    manifestHash: 'sha256:' + 'c'.repeat(64),
    template: {
      transport: 'streamable-http',
      authType: 'none',
      endpointIsSecret: true,
      requiresEndpoint: true,
      endpointPlaceholder: 'https://your-dify-app/mcp?token=...',
    },
    createdAt: '2026-11-22T00:00:00.000Z',
    updatedAt: '2026-12-01T00:00:00.000Z',
  },
  {
    id: 'curated_coze',
    internalId: '01a2312d-0000-7000-8000-000000000104',
    publicId: 'curated:coze',
    sourceName: 'coze',
    source: { kind: 'curated', name: '精选目录' },
    slug: 'coze-mcp',
    name: 'coze-mcp',
    title: '扣子 MCP',
    description: '使用扣子提供的远程 MCP 地址与 Bearer Token。',
    publisher: '扣子',
    publisherVerified: false,
    official: false,
    featured: true,
    iconUrl: '',
    websiteUrl: 'https://www.coze.cn',
    repositoryUrl: '',
    categories: ['AI 应用'],
    transportKinds: ['streamable-http'],
    authKinds: ['bearer'],
    toolPreview: [],
    riskLevel: 'medium',
    latestVersion: 'latest',
    status: 'active',
    manifestHash: 'sha256:' + 'd'.repeat(64),
    template: {
      transport: 'streamable-http',
      authType: 'bearer',
      requiresEndpoint: true,
      endpointPlaceholder: 'https://mcp.coze.cn/sse',
    },
    createdAt: '2026-11-23T00:00:00.000Z',
    updatedAt: '2026-12-01T00:00:00.000Z',
  },
  {
    id: 'io.github.upstash/context7',
    internalId: '01a2312d-0000-7000-8000-000000000105',
    publicId: 'registry:context7',
    sourceName: 'io.github.upstash/context7',
    source: { kind: 'official_registry', name: 'MCP Registry' },
    slug: 'context7-registry',
    name: 'io.github.upstash/context7',
    title: 'Context7 Registry',
    description: '官方 Registry 同步条目，工具清单在连接后读取。',
    publisher: 'io.github.upstash',
    publisherVerified: true,
    official: false,
    featured: false,
    iconUrl: '',
    websiteUrl: '',
    repositoryUrl: 'https://github.com/upstash/context7',
    categories: ['开发工具'],
    transportKinds: ['streamable-http', 'sse'],
    authKinds: ['none', 'bearer'],
    toolPreview: [],
    riskLevel: 'unknown',
    latestVersion: '1.5.0',
    status: 'active',
    manifestHash: 'sha256:' + 'e'.repeat(64),
    createdAt: '2026-11-24T00:00:00.000Z',
    updatedAt: '2026-12-01T00:00:00.000Z',
  },
  {
    id: 'io.modelcontextprotocol/filesystem',
    internalId: '01a2312d-0000-7000-8000-000000000106',
    publicId: 'registry:filesystem',
    sourceName: 'io.modelcontextprotocol/filesystem',
    source: { kind: 'official_registry', name: 'MCP Registry' },
    slug: 'filesystem',
    name: 'io.modelcontextprotocol/filesystem',
    title: 'Filesystem',
    description: '文件系统工具，当前仅有本地包元数据。',
    publisher: 'Model Context Protocol',
    publisherVerified: true,
    official: false,
    featured: false,
    iconUrl: '',
    websiteUrl: '',
    repositoryUrl: 'https://github.com/modelcontextprotocol/servers',
    categories: ['文件'],
    transportKinds: [],
    authKinds: [],
    toolPreview: [],
    riskLevel: 'unknown',
    latestVersion: '2026.11.1',
    status: 'active',
    manifestHash: 'sha256:' + 'f'.repeat(64),
    createdAt: '2026-11-25T00:00:00.000Z',
    updatedAt: '2026-12-01T00:00:00.000Z',
  },
]

const connection = {
  id: 'mcp_github',
  name: 'GitHub',
  slug: 'github',
  endpoint: 'https://api.githubcopilot.com/mcp',
  transport: 'streamable-http',
  status: 'healthy',
  enabled: true,
  tools: 28,
  calls: 46,
  latencyMs: 84,
  allowlist: ['api.githubcopilot.com'],
  marketEntryId: entries[0].internalId,
  marketVersion: '0.8.2',
  installSource: 'curated',
  provisioningStatus: 'connected',
  lastSyncAt: '2026-12-01T02:00:00.000Z',
}

const facets = {
  sources: [
    { value: 'curated', count: 4 },
    { value: 'official_registry', count: 2 },
  ],
  categories: [
    { value: '开发工具', count: 3 },
    { value: 'AI 应用', count: 2 },
    { value: '文件', count: 1 },
    { value: '代码', count: 1 },
    { value: '文档', count: 1 },
  ],
  auth: [
    { value: 'none', count: 3 },
    { value: 'bearer', count: 3 },
  ],
  transports: [
    { value: 'streamable-http', count: 5 },
    { value: 'sse', count: 1 },
  ],
}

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
    if (path === '/api/mcp/market') {
      const keyword = (url.searchParams.get('q') ?? '').toLowerCase()
      const source = url.searchParams.get('source')
      const items = entries.filter((entry) => {
        if (source && entry.source.kind !== source) return false
        if (!keyword) return true
        return [entry.title, entry.description, entry.publisher]
          .some((value) => value.toLowerCase().includes(keyword))
      })
      return json(route, {
        items,
        page: 1,
        pageSize: 24,
        total: items.length,
        facets,
      })
    }
    if (path.startsWith('/api/mcp/market/')) {
      const id = decodeURIComponent(path.slice('/api/mcp/market/'.length))
      const entry = entries.find((item) => item.id === id) ?? entries[0]
      return json(route, {
        ...entry,
        versions: [{
          version: entry.latestVersion,
          manifestHash: entry.manifestHash,
          remotes: entry.transportKinds.map((type) => ({
            type,
            url: `https://mcp.example.com/${entry.slug}`,
            headers: [],
          })),
          packages: [],
          status: 'active',
          syncedAt: '2026-12-01T02:00:00.000Z',
        }],
      })
    }
    if (path === '/api/mcp/servers/page') {
      return json(route, {
        items: [connection],
        total: 1,
        nextCursor: null,
      })
    }
    if (path === '/api/mcp/servers') return json(route, [connection])
    if (path === '/api/mcp/calls') return json(route, [])
    if (path === '/api/workflows') return json(route, [])
    if (/^\/api\/mcp\/servers\/[^/]+\/tools$/.test(path)) return json(route, [])
    return json(route, {})
  })

  const page = await context.newPage()
  const errors = []
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text())
  })
  page.on('pageerror', (error) => errors.push(error.message))

  await page.goto(`${baseUrl}/mcp`, { waitUntil: 'networkidle' })
  await page.getByRole('heading', { name: 'MCP 连接', level: 1 }).waitFor()
  await page.getByRole('button', { name: 'MCP 市场', exact: true }).waitFor()
  await page.getByRole('button', { name: '我的连接' }).waitFor()
  await page.getByRole('button', { name: '手动添加' }).waitFor()

  const cards = page.locator('article[role="button"]')
  await cards.first().waitFor()
  assert.equal(await cards.count(), entries.length)
  assert.equal(await page.getByText('连接后查看工具').count() >= 2, true)
  const githubCard = cards.filter({
    has: page.getByRole('heading', { name: 'GitHub', exact: true }),
  })
  assert.equal(
    await githubCard.getByText('已测试').count(),
    1,
  )

  if (viewport.name === 'desktop') {
    const links = await page.locator('aside a, nav a').evaluateAll((nodes) =>
      nodes.map((node) => node.getAttribute('href')),
    )
    const expected = ['/templates', '/plugins', '/mcp', '/agents', '/skills']
    const positions = expected.map((href) => links.indexOf(href))
    assert.ok(positions.every((position) => position >= 0), '主菜单缺少条目')
    assert.deepEqual(
      [...positions].sort((a, b) => a - b),
      positions,
      '菜单顺序应为模板市场、插件市场、MCP 连接、智能体、技能市场',
    )
  }

  await page.screenshot({ path: `${output}/${viewport.name}-market.png`, fullPage: true })

  await githubCard.click()
  const drawer = page.getByRole('dialog')
  await drawer.waitFor()
  await drawer.getByText('发布方已验证不代表安全扫描通过').waitFor()
  await page.screenshot({ path: `${output}/${viewport.name}-detail.png`, fullPage: false })
  await drawer.getByRole('button', { name: '关闭 MCP 详情' }).click()
  await drawer.waitFor({ state: 'hidden' })

  await page.getByRole('button', { name: '手动添加' }).click()
  await page.getByRole('heading', { name: '手动添加 MCP 连接' }).waitFor()
  await page.getByRole('button', { name: '使用 Dify 应用模板' }).waitFor()
  await page.getByRole('button', { name: '使用扣子 MCP 模板' }).waitFor()
  await page.screenshot({ path: `${output}/${viewport.name}-manual.png`, fullPage: true })

  await page.getByRole('button', { name: '我的连接' }).click()
  await page.getByText('外部 MCP Server', { exact: false }).first().waitFor()
  assert.match(
    (await page.getByRole('button', { name: '我的连接' }).getAttribute('class')) ?? '',
    /border-primary/,
  )
  await page.waitForTimeout(250)
  await page.screenshot({ path: `${output}/${viewport.name}-connections.png`, fullPage: true })

  const overflow = await page.evaluate(() => ({
    documentWidth: document.documentElement.scrollWidth,
    viewportWidth: document.documentElement.clientWidth,
  }))
  assert.ok(
    overflow.documentWidth <= overflow.viewportWidth + 1,
    `${viewport.name} 横向溢出 ${overflow.documentWidth}px > ${overflow.viewportWidth}px`,
  )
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
