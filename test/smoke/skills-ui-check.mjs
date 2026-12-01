import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { mkdir } from 'node:fs/promises'
import { chromium } from '@playwright/test'

const baseUrl = process.env.WEB_URL ?? 'http://localhost:5174'
const outputDirectory = 'artifacts/skills-ui-check'
const chromePath = process.env.CHROME_PATH
  ?? 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe'
const audit = {
  status: 'pass',
  riskLevel: 'none',
  summary: '未发现需要阻断的风险。',
  findings: [],
  auditedAt: '2026-12-01T00:00:00.000Z',
}
const skills = [
  {
    id: 'vercel-labs/skills/find-skills',
    name: 'find-skills',
    source: 'vercel-labs/skills',
    slug: 'find-skills',
    publisher: 'vercel-labs',
    summary: '帮助你从技能仓库中发现、比较并选择合适的工作方法。',
    type: 'prompt',
    visibility: 'verified',
    version: '1.0.0',
    status: 'available',
    official: true,
    installCount: 1280,
    firstSeenAt: '2026-11-20T00:00:00.000Z',
    license: 'MIT',
    contentHash: 'a'.repeat(64),
    audit,
  },
  {
    id: 'vercel-labs/skills/skill-creator',
    name: 'skill-creator',
    source: 'vercel-labs/skills',
    slug: 'skill-creator',
    publisher: 'vercel-labs',
    summary: '编写结构清晰、可复用的技能说明与资源。',
    type: 'prompt',
    visibility: 'community',
    version: '1.2.0',
    status: 'available',
    official: false,
    installCount: 920,
    firstSeenAt: '2026-11-18T00:00:00.000Z',
    license: 'MIT',
    contentHash: 'b'.repeat(64),
    audit,
  },
  {
    id: 'anthropics/skills/frontend-design',
    name: 'frontend-design',
    source: 'anthropics/skills',
    slug: 'frontend-design',
    publisher: 'anthropics',
    summary: '为前端界面提供排版、布局与交互细节的设计指导。',
    type: 'tool',
    visibility: 'community',
    version: '0.9.2',
    status: 'available',
    official: false,
    installCount: 764,
    firstSeenAt: '2026-11-16T00:00:00.000Z',
    license: 'Apache-2.0',
    contentHash: 'c'.repeat(64),
    audit: {
      ...audit,
      status: 'warn',
      riskLevel: 'low',
      summary: '包含网络访问声明，建议安装前复核。',
    },
  },
  {
    id: 'openai/skills/data-analysis',
    name: 'data-analysis',
    source: 'openai/skills',
    slug: 'data-analysis',
    publisher: 'openai',
    summary: '对表格数据执行清洗、统计与结果解释。',
    type: 'code',
    visibility: 'official',
    version: '2.0.0',
    status: 'available',
    official: true,
    installCount: 430,
    firstSeenAt: '2026-11-12T00:00:00.000Z',
    license: 'MIT',
    contentHash: 'd'.repeat(64),
    audit,
  },
]
const sourceFacets = [...new Set(skills.map((item) => item.source))]
  .map((value) => ({
    value,
    count: skills.filter((item) => item.source === value).length,
  }))
const webCategories = {
  'find-skills': 'agent-workflows',
  'skill-creator': 'agent-workflows',
  'frontend-design': 'design',
  'data-analysis': 'databases',
}
const webCategoryLabels = {
  'agent-workflows': 'Agent 工作流',
  design: '设计与 UI',
  databases: '数据库',
}
const webSkills = skills.map((item) => ({
  id: item.id,
  name: item.name,
  source: item.source,
  slug: item.slug,
  summary: item.summary,
  category: webCategories[item.name],
  categoryLabel: webCategoryLabels[webCategories[item.name]],
  categories: [webCategories[item.name]],
  installs: item.installCount,
  official: item.official,
  sourceUrl: `https://skills.sh/${item.id}`,
}))
const webCategoryFacets = Object.keys(webCategoryLabels).map((value) => ({
  value,
  label: webCategoryLabels[value],
  count: webSkills.filter((item) => item.category === value).length,
}))
const skill = skills[0]
const previewSkill = {
  skillId: skill.id,
  slug: skill.slug,
  name: skill.name,
  description: skill.summary,
  version: skill.version,
  license: skill.license,
  path: 'skills/find-skills',
  contentHash: skill.contentHash,
  body: '# find-skills\n\n先检查仓库中的技能目录，再比较描述与文件。',
  type: 'prompt',
  files: [{
    path: 'SKILL.md',
    size: 68,
    sha256: 'b'.repeat(64),
    text: '# find-skills\n\n先检查仓库中的技能目录，再比较描述与文件。',
  }],
  scripts: [],
  audit,
}
const preview = {
  previewId: 'skp_ui',
  source: skill.source,
  sourceUrl: 'https://skills.sh/vercel-labs/skills/find-skills',
  commit: 'c'.repeat(40),
  expiresAt: '2026-12-01T01:00:00.000Z',
  skills: [
    previewSkill,
    {
      ...previewSkill,
      skillId: 'vercel-labs/skills/skill-creator',
      slug: 'skill-creator',
      name: 'skill-creator',
      description: '编写结构清晰、可复用的技能说明。',
      contentHash: 'd'.repeat(64),
      path: 'skills/skill-creator',
    },
  ],
}

await mkdir(outputDirectory, { recursive: true })
const browser = await chromium.launch({
  headless: true,
  executablePath: existsSync(chromePath) ? chromePath : undefined,
})
const report = []

for (const viewport of [
  { name: 'desktop', width: 1440, height: 1000 },
  { name: 'mobile', width: 390, height: 844 },
]) {
  const context = await browser.newContext({
    viewport: { width: viewport.width, height: viewport.height },
  })
  let localImportRequests = 0
  let discoverDeleteRequests = 0
  await context.route('**/*', async (route) => {
    const request = route.request()
    const path = new URL(request.url()).pathname
    if (!path.startsWith('/api/')) return route.continue()
    if (path === '/api/auth/me') return json(route, {
      id: '00000000-0000-7000-8000-000000000001',
      username: 'admin',
      userNo: 'ADMIN001',
      role: 'admin',
      status: 1,
      createdAt: '2026-11-27T00:00:00.000Z',
      updatedAt: '2026-11-27T00:00:00.000Z',
    })
    if (path === '/api/skills') {
      const url = new URL(request.url())
      const keyword = (url.searchParams.get('q') ?? '').toLowerCase()
      const type = url.searchParams.get('type')
      const source = url.searchParams.get('source')
      const items = skills.filter((item) => {
        if (type && item.type !== type) return false
        if (source && item.source !== source) return false
        if (!keyword) return true
        return [
          item.id,
          item.name,
          item.summary,
          item.publisher,
          item.source,
        ].some((value) => value.toLowerCase().includes(keyword))
      })
      return json(route, {
        items: items.map((item) => item.id === skill.id
          ? {
              ...item,
              installed: {
                installId: 'ski_ui',
                enabled: true,
                version: item.version,
              },
            }
          : item),
        total: items.length,
        page: 1,
        pageSize: 24,
        facets: { sources: sourceFacets },
      })
    }
    if (path === '/api/skills/web') {
      const url = new URL(request.url())
      const keyword = (url.searchParams.get('q') ?? '').toLowerCase()
      const category = url.searchParams.get('category')
      const source = url.searchParams.get('source')
      const items = webSkills.filter((item) => {
        if (category && item.category !== category) return false
        if (source && item.source !== source) return false
        if (!keyword) return true
        return [
          item.id,
          item.name,
          item.summary,
          item.source,
        ].some((value) => value.toLowerCase().includes(keyword))
      })
      return json(route, {
        items,
        total: items.length,
        page: 1,
        pageSize: 24,
        facets: {
          categories: webCategoryFacets,
          sources: sourceFacets,
        },
      })
    }
    if (path === '/api/skills/detail') {
      const id = new URL(request.url()).searchParams.get('id')
      const detail = skills.find((item) => item.id === id) ?? skill
      return json(route, {
        ...detail,
        sourceUrl: preview.sourceUrl,
        readme: previewSkill.body,
        files: previewSkill.files,
        scripts: [],
        versions: [{
          version: detail.version,
          commit: preview.commit,
          contentHash: detail.contentHash,
          createdAt: '2026-12-01T00:00:00.000Z',
        }],
        audits: [detail.audit],
        related: [],
      })
    }
    if (path === '/api/skill-imports/preview') return json(route, preview)
    if (path === '/api/skill-imports/local' && request.method() === 'POST') {
      localImportRequests += 1
      return json(route, preview)
    }
    if (path === '/api/skill-install-plans') {
      return json(route, {
        planId: 'plan_ui',
        expiresAt: '2026-12-01T01:00:00.000Z',
        canInstall: true,
        blockers: [],
        skills: [{
          skillId: skill.id,
          name: skill.name,
          version: skill.version,
          contentHash: skill.contentHash,
          auditStatus: 'pass',
          auditSummary: audit.summary,
        }],
      })
    }
    if (path === '/api/skill-installs' && request.method() === 'POST') {
      return json(route, [{
        installId: 'ski_ui',
        skillId: skill.id,
        name: skill.name,
        source: skill.source,
        slug: skill.slug,
        type: skill.type,
        version: skill.version,
        contentHash: skill.contentHash,
        enabled: true,
        audit,
        mountCount: 0,
        installedAt: '2026-12-01T00:00:00.000Z',
        updatedAt: '2026-12-01T00:00:00.000Z',
      }], 201)
    }
    if (path.startsWith('/api/skills/') && request.method() === 'DELETE') {
      discoverDeleteRequests += 1
      return json(route, { deleted: true })
    }
    if (path === '/api/skill-installs') return json(route, [])
    if (path === '/api/agents') return json(route, [])
    return json(route, {})
  })

  const page = await context.newPage()
  const errors = []
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text())
  })
  page.on('pageerror', (error) => errors.push(error.message))

  await page.goto(`${baseUrl}/skills`, { waitUntil: 'networkidle' })
  await page.waitForTimeout(500)
  if (!(await page.getByRole('heading', { name: 'find-skills' }).count())) {
    await page.screenshot({
      path: `${outputDirectory}/debug-${viewport.name}.png`,
      fullPage: true,
    })
    console.log({
      viewport: viewport.name,
      url: page.url(),
      body: (await page.locator('body').innerText()).slice(0, 2000),
      errors,
    })
  }
  await page.getByRole('heading', { name: 'find-skills' }).waitFor()
  assert.equal(await page.getByText('导入网页技能').count(), 0)
  assert.equal(await page.getByText('收藏', { exact: true }).count(), 0)
  await page.getByRole('combobox', { name: '技能分类' }).waitFor()
  await page.getByRole('combobox', { name: '技能来源' }).waitFor()
  await page.getByLabel('搜索技能').waitFor()

  const cards = page.locator('article[role="button"]')
  assert.equal(await cards.count(), skills.length)
  const firstCard = cards.filter({ hasText: 'find-skills' })
  assert.equal(await firstCard.locator('.lucide-star').count(), 0)
  assert.ok(await firstCard.locator('.lucide-download').count() > 0)
  assert.equal(
    await page.getByRole('button', { name: '删除技能', exact: true }).count(),
    skills.length,
    '每张技能卡片都应支持删除',
  )
  const transformBeforeHover = await firstCard.evaluate(
    (element) => getComputedStyle(element).transform,
  )
  await firstCard.hover()
  await page.waitForTimeout(150)
  const transformAfterHover = await firstCard.evaluate(
    (element) => getComputedStyle(element).transform,
  )
  assert.equal(
    transformAfterHover,
    transformBeforeHover,
    '卡片悬浮不应产生位移动画',
  )

  await firstCard.getByRole('button', { name: '删除技能' }).click()
  const discoverDeleteDialog = page.getByRole('alertdialog')
  await discoverDeleteDialog.waitFor()
  await discoverDeleteDialog.getByRole('button', { name: '删除技能' }).click()
  await discoverDeleteDialog.waitFor({ state: 'hidden' })
  assert.equal(discoverDeleteRequests, 1, '发现页删除应调用一次目录删除接口')

  const uninstalledCard = cards.filter({ hasText: 'skill-creator' })
  await uninstalledCard.getByRole('button', { name: '删除技能' }).click()
  await discoverDeleteDialog.waitFor()
  await discoverDeleteDialog.getByRole('button', { name: '删除技能' }).click()
  await discoverDeleteDialog.waitFor({ state: 'hidden' })
  assert.equal(discoverDeleteRequests, 2, '未安装技能也应支持从目录删除')

  const boxes = await cards.evaluateAll((elements) =>
    elements.map((element) => {
      const rect = element.getBoundingClientRect()
      return { x: rect.x, y: rect.y }
    }),
  )
  const firstRow = boxes.filter((box) => Math.abs(box.y - boxes[0].y) < 4)
  if (viewport.name === 'desktop') {
    assert.ok(firstRow.length >= 2, `桌面端应有至少两列，实际 ${firstRow.length} 列`)
  } else {
    assert.equal(firstRow.length, 1, '移动端应单列展示')
  }

  await page.getByRole('combobox', { name: '技能分类' }).click()
  await page.getByRole('option', { name: '工具技能' }).click()
  await page.waitForTimeout(450)
  assert.equal(await cards.filter({ hasText: 'frontend-design' }).count(), 1)
  assert.equal(await cards.filter({ hasText: 'find-skills' }).count(), 0)

  await page.getByRole('combobox', { name: '技能分类' }).click()
  await page.getByRole('option', { name: '全部分类' }).click()
  await page.waitForTimeout(450)

  await page.getByRole('combobox', { name: '技能来源' }).click()
  await page.getByRole('option', { name: 'vercel-labs/skills', exact: true }).click()
  await page.waitForTimeout(450)
  assert.equal(await cards.filter({ hasText: 'find-skills' }).count(), 1)
  assert.equal(await cards.filter({ hasText: 'frontend-design' }).count(), 0)

  await page.getByRole('combobox', { name: '技能来源' }).click()
  await page.getByRole('option', { name: '全部来源' }).click()
  await page.waitForTimeout(450)

  await page.getByLabel('搜索技能').fill('skill-creator')
  await page.waitForTimeout(600)
  assert.equal(await cards.count(), 1)
  assert.equal(await cards.filter({ hasText: 'skill-creator' }).count(), 1)
  await page.getByLabel('搜索技能').fill('')
  await page.waitForTimeout(600)

  await page.screenshot({
    path: `${outputDirectory}/discover-${viewport.name}.png`,
    fullPage: true,
  })

  await page.getByRole('button', { name: '导入技能' }).click()
  await page.getByRole('combobox', { name: '网页技能分类' }).waitFor()
  await page.getByRole('combobox', { name: '网页技能来源' }).waitFor()
  await page.getByLabel('搜索网页技能').waitFor()
  assert.equal(await page.getByText('导入网页技能').count(), 0)

  const webCards = page.locator('article[role="button"]')
  assert.equal(await webCards.count(), webSkills.length)
  const webFirstCard = webCards.filter({ hasText: 'find-skills' })
  assert.equal(await webFirstCard.locator('.lucide-star').count(), 0)
  assert.ok(await webFirstCard.locator('.lucide-download').count() > 0)

  await page.getByRole('combobox', { name: '网页技能分类' }).click()
  await page.getByRole('option', { name: '设计与 UI' }).click()
  await page.waitForTimeout(450)
  assert.equal(await webCards.filter({ hasText: 'frontend-design' }).count(), 1)
  assert.equal(await webCards.filter({ hasText: 'find-skills' }).count(), 0)

  await page.getByRole('combobox', { name: '网页技能分类' }).click()
  await page.getByRole('option', { name: '全部分类' }).click()
  await page.waitForTimeout(450)

  await page.getByRole('combobox', { name: '网页技能来源' }).click()
  await page.getByRole('option', { name: 'vercel-labs/skills', exact: true }).click()
  await page.waitForTimeout(450)
  assert.equal(await webCards.filter({ hasText: 'find-skills' }).count(), 1)
  assert.equal(await webCards.filter({ hasText: 'frontend-design' }).count(), 0)

  await page.getByRole('combobox', { name: '网页技能来源' }).click()
  await page.getByRole('option', { name: '全部来源' }).click()
  await page.waitForTimeout(450)

  await page.getByLabel('搜索网页技能').fill('frontend')
  await page.waitForTimeout(600)
  assert.equal(await webCards.count(), 1)
  assert.equal(await webCards.filter({ hasText: 'frontend-design' }).count(), 1)
  await page.getByLabel('搜索网页技能').fill('')
  await page.waitForTimeout(600)

  await page.screenshot({
    path: `${outputDirectory}/import-${viewport.name}.png`,
    fullPage: true,
  })

  await page.evaluate(() => {
    window.showDirectoryPicker = async () => ({
      kind: 'directory',
      name: 'local-demo',
      async *values() {
        yield {
          kind: 'file',
          name: 'SKILL.md',
          async getFile() {
            return new File(['# Local demo\n'], 'SKILL.md', {
              type: 'text/markdown',
            })
          },
        }
        yield {
          kind: 'directory',
          name: 'references',
          async *values() {
            yield {
              kind: 'file',
              name: 'notes.md',
              async getFile() {
                return new File(['notes'], 'notes.md', {
                  type: 'text/markdown',
                })
              },
            }
          },
        }
      },
    })
  })
  await page.getByRole('button', { name: '本地导入' }).click()
  const localDialog = page.getByRole('dialog', { name: '导入本地技能' })
  await localDialog.waitFor()
  assert.equal(
    await localDialog.locator('input[webkitdirectory]').count(),
    0,
    '本地导入不应再使用 webkitdirectory 原生上传确认',
  )
  await localDialog.getByRole('button', { name: '选择文件夹' }).click()
  const confirmDialog = page.getByRole('alertdialog')
  await confirmDialog.waitFor()
  await page.waitForTimeout(200)
  await page.screenshot({
    path: `${outputDirectory}/local-confirm-${viewport.name}.png`,
    fullPage: false,
  })
  await confirmDialog.getByRole('button', { name: '取消' }).click()
  await confirmDialog.waitFor({ state: 'hidden' })
  await page.waitForTimeout(200)
  assert.equal(localImportRequests, 0, '取消确认时不应发送本地导入请求')

  await localDialog.getByRole('button', { name: '选择文件夹' }).click()
  await confirmDialog.waitFor()
  await confirmDialog.getByRole('button', { name: '确认导入' }).click()
  await localDialog.getByText('发现 2 个技能').waitFor()
  assert.equal(localImportRequests, 1, '确认后应发送一次本地导入请求')
  await localDialog.getByRole('button', { name: '关闭' }).click()
  await localDialog.waitFor({ state: 'hidden' })

  await page.locator('article').filter({ hasText: 'find-skills' }).click()
  await page.getByRole('dialog', { name: '技能详情' }).waitFor()
  await page.getByRole('button', { name: '安装到我的空间' }).waitFor()
  await page.screenshot({
    path: `${outputDirectory}/detail-${viewport.name}.png`,
    fullPage: false,
  })

  await page.getByRole('button', { name: '安装到我的空间' }).click()
  await page.getByText('安装计划', { exact: true }).waitFor()
  await page.screenshot({
    path: `${outputDirectory}/plan-${viewport.name}.png`,
    fullPage: false,
  })

  const overflow = await page.evaluate(() => {
    const root = document.documentElement
    return {
      documentWidth: root.scrollWidth,
      viewportWidth: root.clientWidth,
    }
  })
  assert.ok(
    overflow.documentWidth <= overflow.viewportWidth + 1,
    `${viewport.name} 横向溢出：${overflow.documentWidth}px > ${overflow.viewportWidth}px`,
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
