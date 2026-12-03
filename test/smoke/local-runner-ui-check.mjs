import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { mkdir } from 'node:fs/promises'
import path from 'node:path'
import { chromium } from '@playwright/test'

const baseUrl = process.env.SMOKE_BASE_URL ?? 'http://127.0.0.1:5173'
const chromePath = 'C:/Program Files/Google/Chrome/Application/chrome.exe'
const outputDir = path.resolve('.artifacts/local-runner-ui')

await mkdir(outputDir, { recursive: true })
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
  const login = await context.request.post(`${baseUrl}/api/auth/login`, {
    data: { userNo: 'admin', password: '123456' },
  })
  assert.equal(login.ok(), true, `登录失败：HTTP ${login.status()}`)

  const installs = await list(context, '/api/skill-installs')
  const localInstall = installs.find(
    (item) => item.runtime?.bins?.length,
  )
  assert.ok(localInstall, '没有带本机运行时的已安装技能')
  const agents = await list(context, '/api/agents')
  const localAgent = agents.find((agent) =>
    agent.config?.skills?.some(
      (skill) => skill.installId === localInstall.installId,
    ),
  )
  assert.ok(localAgent, '没有挂载本机运行技能的 Agent')

  const page = await context.newPage()
  await page.goto(`${baseUrl}/skills`, { waitUntil: 'networkidle' })
  await page.getByRole('tab', { name: /已安装/ }).click()
  await page.getByText('本机运行器', { exact: true }).waitFor()
  await page.getByText(localInstall.name, { exact: true }).first().waitFor()

  const runnerPanel = page.locator('section').filter({
    has: page.getByText('本机运行器', { exact: true }),
  }).first()
  const panelText = await runnerPanel.innerText()
  const expectedLabel = runtimeLabel(localInstall.runtimeStatus?.status)
  assert.match(
    panelText,
    new RegExp(expectedLabel),
    `Runner 面板缺少状态：${expectedLabel}`,
  )
  assert.match(panelText, new RegExp(localInstall.runtime.bins[0]))
  const pairButton = page.getByRole('button', { name: '生成配对码' })
  const revokeButton = page.getByRole('button', { name: '撤销本机运行器' })
  assert.equal(
    await pairButton.isVisible() || await revokeButton.isVisible(),
    true,
    'Runner 面板缺少配对或撤销入口',
  )

  const skillRow = page.locator('article').filter({
    has: page.getByText(localInstall.name, { exact: true }),
  }).first()
  assert.match(await skillRow.innerText(), new RegExp(expectedLabel))
  const disabledButtons = await skillRow
    .locator('button[disabled]')
    .evaluateAll((nodes) => nodes.map((node) => node.getAttribute('title')))
  if (localInstall.runtimeStatus?.status === 'ready') {
    assert.equal(disabledButtons.length, 0, '可执行技能不应禁用挂载')
  } else {
    assert.ok(
      disabledButtons.length > 0,
      '不可用技能的挂载按钮必须禁用',
    )
  }

  const overflow = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    clientWidth: document.documentElement.clientWidth,
  }))
  assert.ok(
    overflow.scrollWidth <= overflow.clientWidth + 1,
    `技能页横向溢出：${JSON.stringify(overflow)}`,
  )
  await page.screenshot({
    path: path.join(outputDir, `skills-${viewport.name}.png`),
    fullPage: true,
  })

  const agentConversations = await list(
    context,
    `/api/agents/${localAgent.id}/conversations`,
  )
  const staleConversation = agentConversations.find(
    (conversation) =>
      Number.isInteger(conversation.revision)
      && conversation.revision !== localAgent.revision,
  )
  const targetConversation = staleConversation ?? agentConversations[0]
  await page.goto(
    `${baseUrl}/agents/${localAgent.id}`
    + (targetConversation
      ? `?conversation=${targetConversation.id}`
      : ''),
    { waitUntil: 'networkidle' },
  )
  if (staleConversation) {
    const banner = page.locator('span:visible').filter({
      hasText: /当前会话固定使用 r\d+ 快照/,
    }).first()
    await banner.waitFor()
    assert.match(await banner.innerText(), /技能改动需新建会话后生效/)
    const createConversation = page.getByRole('button', {
      name: '新建会话',
    }).filter({ visible: true }).first()
    assert.equal(
      await createConversation.isVisible(),
      true,
    )
    await page.screenshot({
      path: path.join(outputDir, `agent-revision-${viewport.name}.png`),
      fullPage: true,
    })
  }

  if (viewport.name === 'mobile') {
    await page.getByText('配置', { exact: true }).first().click()
  }
  await page.getByRole('tab', { name: '技能' })
    .filter({ visible: true })
    .first()
    .click()
  if (localInstall.runtimeStatus?.status === 'ready') {
    await page.getByText(
      '已选本地技能会调用已授权的本机二进制：',
    ).first().waitFor()
  } else {
    await page.getByText(
      new RegExp(`${localInstall.name}：${runtimeReason(
        localInstall.runtimeStatus?.status,
      )}`),
    ).first().waitFor()
  }
  await page.screenshot({
    path: path.join(outputDir, `agent-skill-picker-${viewport.name}.png`),
    fullPage: true,
  })
  await page.getByText('选择技能', { exact: true })
    .filter({ visible: true })
    .first()
    .click()
  const option = page.locator('label').filter({
    hasText: localInstall.name,
  }).filter({ visible: true }).first()
  await option.waitFor()
  assert.match(
    await option.innerText(),
    new RegExp(
      localInstall.runtimeStatus?.status === 'ready'
        ? runtimeLabel(localInstall.runtimeStatus.status)
        : runtimeReason(localInstall.runtimeStatus?.status),
    ),
    'Agent 技能选择器没有说明运行时状态',
  )
  const checkbox = option.getByRole('checkbox')
  assert.match(
    await checkbox.evaluate((node) => node.outerHTML),
    /aria-checked="true"/,
    '当前已选中的本地技能应显示为已选中，允许用户取消',
  )
  await checkbox.click()
  const uncheckedMarkup = await checkbox.evaluate((node) => node.outerHTML)
  if (localInstall.runtimeStatus?.status === 'ready') {
    assert.doesNotMatch(
      uncheckedMarkup,
      /disabled|aria-disabled="true"|data-disabled/,
      `可执行的本机技能应允许重新选中：${uncheckedMarkup}`,
    )
    await checkbox.click()
  } else {
    assert.match(
      uncheckedMarkup,
      /disabled|aria-disabled="true"|data-disabled/,
      `不可用的本机技能必须禁止再次选中：${uncheckedMarkup}`,
    )
  }

  report.push({
    viewport: viewport.name,
    installId: localInstall.installId,
    runtime: localInstall.runtime,
    runtimeStatus: localInstall.runtimeStatus,
    agentId: localAgent.id,
    staleConversation: staleConversation?.id ?? null,
  })
  await context.close()
}

await browser.close()
console.log(JSON.stringify(report, null, 2))

function runtimeLabel(status) {
  return {
    prompt_only: '无需本机执行',
    ready: '本机可执行',
    runner_offline: 'Runner 未连接',
    missing_bin: '缺少本机依赖',
    grant_required: '等待授权',
    unsupported: '依赖不受支持',
    unknown: '运行时状态未知',
  }[status ?? 'unknown']
}

function runtimeReason(status) {
  return {
    ready: '',
    runner_offline: '启动并连接本机 Runner 后才能执行该技能。',
    missing_bin: '请先安装技能依赖',
    grant_required: '请先显式完成授权',
    unsupported: '当前 Runner 不支持',
  }[status ?? 'unknown'] ?? '尚未获取本机运行时状态'
}

async function list(context, url) {
  const response = await context.request.get(`${baseUrl}${url}`)
  assert.equal(response.ok(), true, `读取 ${url} 失败：HTTP ${response.status()}`)
  const body = await response.json()
  return Array.isArray(body) ? body : body.items ?? []
}

