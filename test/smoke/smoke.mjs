import { spawn } from 'node:child_process'
import { existsSync } from 'node:fs'
import { mkdir, rm } from 'node:fs/promises'
import { createRequire } from 'node:module'
import path from 'node:path'
import { chromium } from '@playwright/test'

const baseUrl = process.env.SMOKE_BASE_URL ?? 'http://127.0.0.1:4173'
const outputDir = path.resolve('.artifacts/smoke')
const chromePath = 'C:/Program Files/Google/Chrome/Application/chrome.exe'
const smokeUserNo = process.env.SMOKE_USER_NO ?? 'admin'
const smokePassword = process.env.SMOKE_PASSWORD ?? '123456'
const fullWidthRoutes = new Set([
  'agents',
  'agent-workbench',
  'knowledge',
  'users',
  'models',
  'skills',
  'plugins',
  'plugins-dify',
])
let previewProcess

/**
 * 等待本地预览服务可访问。
 * @param timeoutMs 最大等待时间。
 * @returns 服务就绪时完成。
 */
async function waitForServer(timeoutMs = 20000) {
  const startedAt = Date.now()
  while (Date.now() - startedAt < timeoutMs) {
    try {
      const response = await fetch(baseUrl)
      if (response.ok) return
    } catch {
      // Preview server is still starting.
    }
    await new Promise((resolve) => setTimeout(resolve, 250))
  }
  throw new Error(`预览服务启动超时：${baseUrl}`)
}

/**
 * 创建已登录的浏览器上下文，避免截图落在登录页。
 * @param browser Playwright 浏览器实例。
 * @param options 浏览器上下文参数。
 * @returns 带会话 Cookie 的上下文。
 */
async function createAuthedContext(browser, options) {
  const context = await browser.newContext(options)
  const response = await context.request.post(`${baseUrl}/api/auth/login`, {
    data: { userNo: smokeUserNo, password: smokePassword },
  })
  if (!response.ok()) {
    await context.close()
    throw new Error(`Smoke 登录失败：HTTP ${response.status()}`)
  }
  const hasSession = (await context.cookies()).some(
    (cookie) => cookie.name === 'reflow_session',
  )
  if (!hasSession) {
    const setCookie = response.headers()['set-cookie']
    const pair = setCookie?.split(';')[0]
    const separator = pair?.indexOf('=') ?? -1
    if (!pair || separator < 0) {
      await context.close()
      throw new Error('Smoke 登录成功但未获取到会话 Cookie')
    }
    await context.addCookies([{
      name: pair.slice(0, separator),
      value: decodeURIComponent(pair.slice(separator + 1)),
      url: baseUrl,
      path: '/',
      httpOnly: true,
      sameSite: 'Lax',
    }])
  }
  return context
}

/**
 * 启动构建产物预览服务。
 * @returns 启动完成时完成。
 */
async function startPreview() {
  if (process.env.SMOKE_BASE_URL) return
  if (!existsSync(path.resolve('apps/web/dist/index.html'))) {
    throw new Error('未找到 apps/web/dist/index.html，请先运行 pnpm build。')
  }
  const webRequire = createRequire(path.resolve('apps/web/package.json'))
  const vitePackage = webRequire.resolve('vite/package.json')
  const viteCli = path.join(path.dirname(vitePackage), 'bin/vite.js')
  previewProcess = spawn(process.execPath, [viteCli, 'preview', '--host', '127.0.0.1', '--port', '4173'], {
    cwd: path.resolve('apps/web'),
    stdio: 'ignore',
    windowsHide: true,
  })
  await waitForServer()
}

/**
 * 关闭脚本启动的预览服务。
 */
function stopPreview() {
  previewProcess?.kill()
}

/**
 * 检查页面是否产生横向溢出。
 * @param page Playwright 页面。
 * @returns 溢出详情。
 */
async function horizontalOverflow(page) {
  return page.evaluate(() => ({
    viewport: window.innerWidth,
    documentWidth: document.documentElement.scrollWidth,
    overflowing: document.documentElement.scrollWidth > window.innerWidth + 1,
  }))
}

/**
 * 查找所有直接渲染可见文字且字号低于阈值的元素。
 * @param page Playwright 页面。
 * @param minimum 最小字号。
 * @returns 字号违规列表。
 */
async function visibleFontViolations(page, minimum) {
  return page.evaluate((threshold) => {
    return [...document.querySelectorAll('body *')]
      .filter((element) => {
        if (element.closest('[aria-hidden="true"]')) return false
        const style = window.getComputedStyle(element)
        if (style.display === 'none' || style.visibility === 'hidden' || Number(style.opacity) === 0) return false
        const rect = element.getBoundingClientRect()
        if (!rect.width || !rect.height) return false
        const text = [...element.childNodes]
          .filter((node) => node.nodeType === Node.TEXT_NODE)
          .map((node) => node.textContent?.trim() ?? '')
          .join(' ')
          .trim()
        return text.length > 0
      })
      .map((element) => {
        const style = window.getComputedStyle(element)
        return {
          tag: element.tagName.toLowerCase(),
          text: [...element.childNodes]
            .filter((node) => node.nodeType === Node.TEXT_NODE)
            .map((node) => node.textContent?.trim() ?? '')
            .join(' ')
            .replace(/\s+/g, ' ')
            .slice(0, 48),
          size: Number.parseFloat(style.fontSize),
        }
      })
      .filter((item) => item.size < threshold - 0.05)
  }, minimum)
}

/**
 * 验收统一 Header、内容宽度与可见字号。
 * @param page Playwright 页面。
 * @param name 路由名称。
 * @param failures 失败列表。
 */
async function auditStandardPage(page, name, failures) {
  const minimumFontSize = name === 'agents' || name === 'agent-workbench' ? 12 : 10
  const violations = await visibleFontViolations(page, minimumFontSize)
  for (const item of violations.slice(0, 8)) {
    failures.push(`${name} 可见文字字号 ${item.size}px < ${minimumFontSize}px：<${item.tag}> ${item.text}`)
  }
  if (violations.length > 8) failures.push(`${name} 另有 ${violations.length - 8} 处字号违规`)
  if (name === 'editor') return

  const header = page.getByTestId('app-header')
  if (!(await header.count())) {
    failures.push(`${name} 缺少统一 Header`)
    return
  }

  const before = await header.boundingBox()
  const mainScroll = await page.locator('main').first().evaluate((element) => {
    const beforeTop = element.scrollTop
    element.scrollTop = Math.min(element.scrollHeight, element.clientHeight + 240)
    return { beforeTop, afterTop: element.scrollTop }
  })
  await page.waitForTimeout(120)
  const after = await header.boundingBox()
  if (!before || !after || Math.abs(after.y - before.y) > 1) {
    failures.push(`${name} Header 滚动后未保持固定`)
  }
  await page.locator('main').first().evaluate((element, top) => {
    element.scrollTop = top
  }, mainScroll.beforeTop)

  const contentBox = await page.getByTestId('app-content').boundingBox()
  if (!fullWidthRoutes.has(name) && contentBox && contentBox.width > 1441) {
    failures.push(`${name} 内容宽度 ${contentBox.width}px > 1440px`)
  }
}

/**
 * 清理 smoke 创建的临时知识库，避免验收中断后残留数据。
 * @param name 临时知识库名称。
 * @param request 已登录的 API 请求上下文。
 */
async function cleanupKnowledgeBase(name, request) {
  try {
    const response = await request.get(
      `${baseUrl}/api/knowledge-bases?search=${encodeURIComponent(name)}`,
    )
    if (!response.ok()) return
    const items = await response.json()
    const match = items.find((item) => item.name === name)
    if (match) {
      await request.delete(`${baseUrl}/api/knowledge-bases/${match.id}`)
    }
  } catch {
    // 清理失败不覆盖主验收结果。
  }
}

/**
 * 通过页面创建、编辑、上传并删除临时知识库。
 * @param page Playwright 页面。
 * @param groupPanel 可见的知识库分组面板。
 * @param failures 失败列表。
 * @param outputDir 截图目录。
 */
async function auditKnowledgeCrud(page, groupPanel, failures, outputDir) {
  const name = `Smoke 临时知识库 ${Date.now()}`
  let createdId = ''
  try {
    await groupPanel.getByRole('button', { name: '新建', exact: true }).click()
    await page.locator('input[placeholder="例如：售后政策中心"]').fill(name)
    await page.locator('textarea[placeholder="说明文档范围与使用场景"]').fill('用于自动验收临时创建的数据。')
    const createResponsePromise = page.waitForResponse((response) =>
      response.url().endsWith('/api/knowledge-bases') &&
      response.request().method() === 'POST',
    )
    await page.getByRole('button', { name: '创建知识库', exact: true }).click()
    const createResponse = await createResponsePromise
    if (!createResponse.ok()) {
      failures.push(`知识库创建失败：HTTP ${createResponse.status()}`)
      return
    }
    const created = await createResponse.json()
    createdId = String(created.id ?? '')
    await page.waitForTimeout(350)
    if (!(await groupPanel.getByRole('button', { name: new RegExp(name) }).isVisible())) {
      failures.push('知识库创建后未出现在分组列表')
    }

    await groupPanel.getByRole('button', { name: '编辑', exact: true }).click()
    await page.locator('textarea[placeholder="说明文档范围与使用场景"]').fill('已通过编辑验收。')
    const updateResponsePromise = page.waitForResponse((response) =>
      response.url().includes(`/api/knowledge-bases/${createdId}`) &&
      response.request().method() === 'PATCH',
    )
    await page.getByRole('button', { name: '保存修改', exact: true }).click()
    const updateResponse = await updateResponsePromise
    if (!updateResponse.ok()) failures.push(`知识库编辑失败：HTTP ${updateResponse.status()}`)

    const documentPanel = page.locator('[data-testid="knowledge-grid"] > section').nth(1)
    await documentPanel.getByRole('button', { name: '上传文档', exact: true }).click()
    const uploadDialog = page.getByRole('dialog').filter({ hasText: '上传文档' }).first()
    const uploadInput = uploadDialog.locator('input[type="file"]')
    await uploadInput.setInputFiles({
      name: 'smoke-upload.txt',
      mimeType: 'text/plain',
      buffer: Buffer.from('知识库上传自动验收内容。'),
    })
    await page.waitForTimeout(250)
    if (!(await uploadDialog.getByText('smoke-upload.txt', { exact: true }).isVisible())) {
      failures.push('知识库上传弹窗未接收文件')
    }
    await page.screenshot({ path: path.join(outputDir, 'knowledge-crud-upload-1440x900.png'), fullPage: true })
    await uploadDialog.getByRole('button', { name: '取消', exact: true }).click()

    const deleteResponsePromise = page.waitForResponse((response) =>
      response.url().includes(`/api/knowledge-bases/${createdId}`) &&
      response.request().method() === 'DELETE',
    )
    await groupPanel.getByRole('button', { name: '删除', exact: true }).click()
    await page.getByTestId('confirm-delete-knowledge-base').click()
    const deleteResponse = await deleteResponsePromise
    if (!deleteResponse.ok()) {
      failures.push(`知识库删除失败：HTTP ${deleteResponse.status()}`)
    } else {
      createdId = ''
    }
  } catch (error) {
    failures.push(`知识库 CRUD/上传流程异常：${error instanceof Error ? error.message : String(error)}`)
  } finally {
    if (createdId) await cleanupKnowledgeBase(name, page.context().request)
  }
}

/**
 * 验收知识库桌面三栏，以及窄屏下保留 1200px 工作区的横向滚动。
 * @param browser Playwright 浏览器实例。
 * @param failures 失败列表。
 * @param outputDir 截图目录。
 */
async function auditKnowledgeLayouts(browser, failures, outputDir) {
  const desktop = await createAuthedContext(browser, { viewport: { width: 1440, height: 900 } })
  const page = await desktop.newPage()
  await openRoute(page, '/knowledge')
  const desktopGrid = page.locator('[data-testid="knowledge-grid"]:visible')
  if (!(await desktopGrid.count())) {
    failures.push('知识库桌面端未显示三栏布局')
  } else {
    const panels = page.locator('[data-testid="knowledge-grid"] > section')
    const panelBoxes = []
    for (let index = 0; index < 3; index += 1) {
      const panel = panels.nth(index)
      const box = await panel.boundingBox()
      if (!box || box.height < 420) failures.push(`知识库桌面端第 ${index + 1} 栏未占满内容区高度`)
      if (box) panelBoxes.push(box)
      const scrollable = await panel.evaluate((element) => {
        const candidates = [element, ...element.querySelectorAll('*')]
        return candidates.some((candidate) => {
          const style = window.getComputedStyle(candidate)
          return ['auto', 'scroll'].includes(style.overflowY) && candidate.clientHeight >= 80
        })
      })
      if (!scrollable) failures.push(`知识库桌面端第 ${index + 1} 栏缺少独立滚动容器`)
    }
    if (
      panelBoxes.length === 3 &&
      (Math.abs(panelBoxes[0].y - panelBoxes[1].y) > 2 ||
        Math.abs(panelBoxes[1].y - panelBoxes[2].y) > 2 ||
        panelBoxes[0].x >= panelBoxes[1].x ||
        panelBoxes[1].x >= panelBoxes[2].x)
    ) {
      failures.push('知识库桌面端三栏未按左中右并排')
    }
    const gridWidth = (await desktopGrid.boundingBox())?.width ?? 0
    if (gridWidth < 1199) failures.push('知识库桌面端栅格宽度小于 1200px')
  }

  const productKnowledge = page.getByRole('button', { name: /产品文档/ }).first()
  if ((await productKnowledge.count()) && (await productKnowledge.isVisible())) {
    await productKnowledge.click()
    await page.waitForTimeout(350)
    const previewButton = page.getByTitle('查看切片与原文').first()
    if ((await previewButton.count()) && (await previewButton.isVisible())) {
      await previewButton.click()
      await page.waitForTimeout(350)
      if (!(await page.getByLabel('关闭预览').isVisible())) failures.push('知识库文档预览未打开')
      await page.getByLabel('关闭预览').click()
    } else {
      failures.push('知识库已选分组未显示文档预览入口')
    }
  } else {
    failures.push('知识库没有可用的“产品文档”样例分组')
  }

  const searchInput = desktopGrid.locator('textarea[placeholder="输入要检索的问题..."]')
  if ((await searchInput.count()) && (await searchInput.isVisible())) {
    await searchInput.fill('售后政策如何申请退款？')
    await page.getByRole('button', { name: '运行检索', exact: true }).click()
    await page.waitForTimeout(500)
  } else {
    failures.push('知识库桌面端缺少检索测试面板')
  }
  await auditKnowledgeCrud(page, page.locator('[data-testid="knowledge-grid"] > section').first(), failures, outputDir)
  await page.screenshot({ path: path.join(outputDir, 'knowledge-desktop-audit-1440x900.png'), fullPage: true })
  await desktop.close()

  const tablet = await createAuthedContext(browser, { viewport: { width: 1024, height: 768 } })
  const tabletPage = await tablet.newPage()
  await openRoute(tabletPage, '/knowledge')
  const tabletLayout = await tabletPage.locator('[data-testid="knowledge-grid"]').evaluate((element) => {
    const container = element.parentElement
    return {
      gridWidth: element.getBoundingClientRect().width,
      panelCount: element.children.length,
      overflowX: container ? window.getComputedStyle(container).overflowX : '',
      containerClientWidth: container?.clientWidth ?? 0,
      containerScrollWidth: container?.scrollWidth ?? 0,
    }
  }).catch(() => null)
  if (!tabletLayout) {
    failures.push('知识库平板端缺少桌面三栏工作区')
  } else {
    if (tabletLayout.gridWidth < 1199) failures.push('知识库平板端栅格被压缩到 1200px 以下')
    if (tabletLayout.panelCount !== 3) failures.push('知识库平板端栏位数量不为 3')
    if (tabletLayout.overflowX !== 'auto') failures.push('知识库平板端缺少横向滚动容器')
    if (tabletLayout.containerScrollWidth <= tabletLayout.containerClientWidth) {
      failures.push('知识库平板端 1200px 工作区无法横向滚动')
    }
  }
  const tabletOverflow = await horizontalOverflow(tabletPage)
  if (tabletOverflow.overflowing) failures.push(`知识库平板端横向溢出 ${tabletOverflow.documentWidth}px > ${tabletOverflow.viewport}px`)
  await tabletPage.screenshot({ path: path.join(outputDir, 'knowledge-tablet-1024x768.png'), fullPage: true })
  await tablet.close()

  const mobile = await createAuthedContext(browser, { viewport: { width: 390, height: 844 } })
  const mobilePage = await mobile.newPage()
  await openRoute(mobilePage, '/knowledge')
  const mobileLayout = await mobilePage.locator('[data-testid="knowledge-grid"]').evaluate((element) => {
    const container = element.parentElement
    return {
      gridWidth: element.getBoundingClientRect().width,
      overflowX: container ? window.getComputedStyle(container).overflowX : '',
      containerClientWidth: container?.clientWidth ?? 0,
      containerScrollWidth: container?.scrollWidth ?? 0,
    }
  }).catch(() => null)
  if (!mobileLayout) {
    failures.push('知识库手机端缺少桌面三栏工作区')
  } else {
    if (mobileLayout.gridWidth < 1199) failures.push('知识库手机端栅格被压缩到 1200px 以下')
    if (mobileLayout.overflowX !== 'auto') failures.push('知识库手机端缺少横向滚动容器')
    if (mobileLayout.containerScrollWidth <= mobileLayout.containerClientWidth) {
      failures.push('知识库手机端 1200px 工作区无法横向滚动')
    }
  }
  const mobileOverflow = await horizontalOverflow(mobilePage)
  if (mobileOverflow.overflowing) failures.push(`知识库手机端横向溢出 ${mobileOverflow.documentWidth}px > ${mobileOverflow.viewport}px`)
  await mobilePage.screenshot({ path: path.join(outputDir, 'knowledge-mobile-390x844.png'), fullPage: true })
  await mobile.close()
}

/**
 * 验收普通输入框与复合搜索框的焦点轮廓。
 * @param page Playwright 页面。
 * @param failures 失败列表。
 */
async function auditFormFocus(page, failures) {
  const shellInput = page.locator('[data-testid="knowledge-grid"] input[placeholder="搜索知识库..."]')
  if (!(await shellInput.count())) {
    failures.push('知识库复合搜索框不存在')
    return
  }
  const shell = shellInput.locator('xpath=..')
  await page.getByRole('heading', { name: '知识库分组' }).click()
  await page.waitForTimeout(220)
  const shellBlurred = await shell.evaluate((element) => {
    const style = window.getComputedStyle(element)
    return {
      borderColor: style.borderTopColor,
      borderWidth: Number.parseFloat(style.borderTopWidth),
      outlineWidth: Number.parseFloat(style.outlineWidth),
      boxShadow: style.boxShadow,
    }
  })
  await shellInput.focus()
  await page.waitForTimeout(220)
  const shellFocused = await shell.evaluate((element) => {
    const style = window.getComputedStyle(element)
    const inputStyle = window.getComputedStyle(element.querySelector('input'))
    return {
      borderColor: style.borderTopColor,
      outlineWidth: Number.parseFloat(style.outlineWidth),
      outlineColor: style.outlineColor,
      inputBorderWidth: Number.parseFloat(inputStyle.borderTopWidth),
      inputOutlineWidth: Number.parseFloat(inputStyle.outlineWidth),
      inputBoxShadow: inputStyle.boxShadow,
    }
  })
  if (
    shellBlurred.borderWidth !== 1 ||
    shellBlurred.outlineWidth !== 2 ||
    shellBlurred.boxShadow !== 'none' ||
    shellFocused.borderColor !== shellBlurred.borderColor ||
    shellFocused.outlineWidth !== 2 ||
    shellFocused.outlineColor === 'rgba(0, 0, 0, 0)' ||
    shellFocused.inputBorderWidth !== 0 ||
    shellFocused.inputOutlineWidth !== 0 ||
    shellFocused.inputBoxShadow !== 'none'
  ) {
    failures.push(`知识库复合搜索框焦点样式异常：${JSON.stringify({ shellBlurred, shellFocused })}`)
  }

  const newButton = page
    .locator('[data-testid="knowledge-grid"] > section')
    .first()
    .getByRole('button', { name: '新建', exact: true })
  await newButton.click()
  const regularInput = page.locator('input[placeholder="例如：售后政策中心"]')
  if (!(await regularInput.count())) {
    failures.push('知识库表单输入框不存在')
    return
  }
  const controlSpacing = await page.evaluate(() => {
    const input = document.querySelector('input[placeholder="例如：售后政策中心"]')
    const textarea = document.querySelector('textarea[placeholder="说明文档范围与使用场景"]')
    if (!input || !textarea) return null
    const inputStyle = window.getComputedStyle(input)
    const textareaStyle = window.getComputedStyle(textarea)
    return {
      inputHeight: input.getBoundingClientRect().height,
      inputPaddingTop: Number.parseFloat(inputStyle.paddingTop),
      inputPaddingLeft: Number.parseFloat(inputStyle.paddingLeft),
      textareaHeight: textarea.getBoundingClientRect().height,
      textareaPaddingTop: Number.parseFloat(textareaStyle.paddingTop),
      textareaPaddingLeft: Number.parseFloat(textareaStyle.paddingLeft),
    }
  })
  if (
    !controlSpacing ||
    controlSpacing.inputHeight < 34 ||
    controlSpacing.inputPaddingTop < 6 ||
    controlSpacing.inputPaddingLeft < 8 ||
    controlSpacing.textareaHeight < 70 ||
    controlSpacing.textareaPaddingTop < 6 ||
    controlSpacing.textareaPaddingLeft < 8
  ) {
    failures.push(`知识库表单控件内边距或高度异常：${JSON.stringify(controlSpacing)}`)
  }
  await regularInput.blur()
  await page.waitForTimeout(220)
  const inputBlurred = await regularInput.evaluate((element) => {
    const style = window.getComputedStyle(element)
    return {
      borderColor: style.borderTopColor,
      borderWidth: Number.parseFloat(style.borderTopWidth),
      outlineWidth: Number.parseFloat(style.outlineWidth),
      outlineColor: style.outlineColor,
      boxShadow: style.boxShadow,
    }
  })
  await regularInput.focus()
  await page.waitForTimeout(220)
  const inputFocused = await regularInput.evaluate((element) => {
    const style = window.getComputedStyle(element)
    return {
      borderColor: style.borderTopColor,
      outlineWidth: Number.parseFloat(style.outlineWidth),
      outlineColor: style.outlineColor,
      boxShadow: style.boxShadow,
    }
  })
  if (
    inputBlurred.borderWidth !== 1 ||
    inputBlurred.outlineWidth !== 2 ||
    inputBlurred.outlineColor !== 'rgba(0, 0, 0, 0)' ||
    inputBlurred.boxShadow !== 'none' ||
    inputFocused.borderColor !== inputBlurred.borderColor ||
    inputFocused.outlineWidth !== 2 ||
    inputFocused.outlineColor === 'rgba(0, 0, 0, 0)' ||
    inputFocused.boxShadow !== 'none'
  ) {
    failures.push(`知识库普通输入框焦点样式异常：${JSON.stringify({ inputBlurred, inputFocused })}`)
  }
  await page.getByRole('button', { name: '取消', exact: true }).click()
}

/**
 * 模拟知识库列表接口失败，确认错误只进入 Toast。
 * @param browser Playwright 浏览器实例。
 * @param failures 失败列表。
 * @param outputDir 截图目录。
 */
async function auditKnowledgeErrorToast(browser, failures, outputDir) {
  const context = await createAuthedContext(browser, { viewport: { width: 1440, height: 900 } })
  await context.route('**/api/knowledge-bases*', async (route) => {
    if (route.request().method() === 'GET') {
      await route.fulfill({
        status: 500,
        contentType: 'application/json',
        body: JSON.stringify({
          error: {
            code: 'SMOKE_KNOWLEDGE_FAILURE',
            message: '模拟知识库列表接口失败。',
            retryable: true,
          },
        }),
      })
      return
    }
    await route.continue()
  })
  const page = await context.newPage()
  await openRoute(page, '/knowledge')
  const toast = page.getByTestId('app-toast').first()
  await toast.waitFor({ state: 'visible', timeout: 5000 })
  const toastText = await toast.innerText()
  if (!toastText.includes('知识库列表加载失败') || !toastText.includes('SMOKE_KNOWLEDGE_FAILURE')) {
    failures.push('知识库接口失败未显示包含错误码的 Toast')
  }
  const toastBox = await toast.boundingBox()
  if (
    !toastBox ||
    toastBox.width < 300 ||
    toastBox.width > 420 ||
    toastBox.y > 120 ||
    Math.abs(toastBox.x + toastBox.width - 1424) > 2
  ) {
    failures.push(`Toast 未固定在右上角 390px 卡片区域：${JSON.stringify(toastBox)}`)
  }
  const inlineError = await page.locator('main').getByText('知识库列表加载失败', { exact: true }).count()
  if (inlineError) failures.push('知识库接口失败仍保留内联错误占位')
  if ((await page.getByTestId('app-toast').count()) > 3) failures.push('Toast 同屏超过 3 条')
  if (!(await toast.getByLabel('关闭通知').isVisible())) failures.push('Toast 缺少关闭按钮')
  await page.screenshot({ path: path.join(outputDir, 'knowledge-error-toast-1440x900.png'), fullPage: true })
  await context.close()
}

/**
 * 读取工作台可见栏位并校验从左到右并排。
 * @param page Playwright 页面。
 * @param expected 期望可见栏位数。
 * @param label 失败文案前缀。
 * @param failures 失败列表。
 * @returns 可见栏位位置。
 */
async function auditWorkbenchPanes(page, expected, label, failures) {
  if (!(await page.locator('.agent-workbench-grid:visible').count())) {
    failures.push(`${label}未显示工作台网格`)
    return []
  }
  const children = page.locator('.agent-workbench-grid:visible > *')
  const boxes = []
  for (let index = 0; index < (await children.count()); index += 1) {
    const box = await children.nth(index).boundingBox()
    if (box) boxes.push(box)
  }
  if (boxes.length < expected) {
    failures.push(`${label}可见栏位少于 ${expected} 个`)
    return boxes
  }
  for (let index = 1; index < expected; index += 1) {
    const previous = boxes[index - 1]
    const current = boxes[index]
    if (Math.abs(previous.y - current.y) > 2 || previous.x >= current.x) {
      failures.push(`${label}栏位未按左到右并排`)
      break
    }
  }
  return boxes
}

/**
 * 验收 Agent 工作台桌面四栏、平板侧滑与移动端标签布局。
 * @param browser Playwright 浏览器实例。
 * @param failures 失败列表。
 * @param outputDir 截图目录。
 */
async function auditAgentWorkbench(browser, failures, outputDir) {
  const desktop = await createAuthedContext(browser, { viewport: { width: 1440, height: 900 } })
  let agentId = ''
  try {
    const response = await desktop.request.get(`${baseUrl}/api/agents`)
    if (!response.ok()) throw new Error(`HTTP ${response.status()}`)
    const agents = await response.json()
    agentId = Array.isArray(agents) ? String(agents[0]?.id ?? '') : ''
  } catch (error) {
    failures.push(
      `Agent 工作台无法加载验收数据：${error instanceof Error ? error.message : String(error)}`,
    )
  }
  if (!agentId) {
    failures.push('Agent 工作台缺少可验收的 Agent')
    await desktop.close()
    return
  }

  const page = await desktop.newPage()
  await openRoute(page, `/agents/${encodeURIComponent(agentId)}`)
  await auditWorkbenchPanes(page, 4, 'Agent 桌面端', failures)
  const panel = page.locator('.agent-workbench-grid:visible [data-pane="config"]')
  if (!(await panel.getByText('系统提示词', { exact: true }).count())) {
    failures.push('Agent 配置缺少“系统提示词”字段')
  }

  await panel.getByRole('button', { name: /^能力/ }).first().click()
  await page.waitForTimeout(200)
  if (!(await panel.getByText('知识检索', { exact: true }).count())) {
    failures.push('Agent 能力分区缺少知识检索')
  }
  if (!(await panel.getByRole('checkbox').count())) {
    failures.push('Agent 知识检索未渲染多选复选框')
  }

  const pluginTrigger = panel.getByRole('button', { name: '选择插件方法' }).first()
  const pluginSection = pluginTrigger.locator('xpath=ancestor::section[1]')
  for (let attempt = 0; attempt < 30; attempt += 1) {
    if (!(await pluginTrigger.isDisabled().catch(() => true))) break
    await page.waitForTimeout(100)
  }
  if (!(await pluginTrigger.count())) {
    failures.push('Agent 插件方法缺少下拉框')
  } else if (await pluginTrigger.isDisabled()) {
    failures.push('Agent 插件方法下拉框始终不可用')
  } else {
    await pluginTrigger.click()
    await page.waitForTimeout(150)
    const selectAll = pluginSection.getByRole('button', { name: '全选', exact: true }).first()
    if (!(await selectAll.count())) {
      failures.push('Agent 插件方法下拉框未按插件分组')
    } else {
      await selectAll.click()
      await page.waitForTimeout(250)
    }
    await pluginTrigger.click()
    await page.waitForTimeout(150)
  }

  const selectedTitle = pluginSection.locator('strong.truncate').first()
  if (!(await selectedTitle.count())) {
    failures.push('Agent 选中插件方法后未显示已选列表')
  } else {
    const truncation = await selectedTitle.evaluate((element) => {
      const style = window.getComputedStyle(element)
      return {
        overflow: style.overflow,
        textOverflow: style.textOverflow,
        whiteSpace: style.whiteSpace,
      }
    })
    if (
      truncation.overflow !== 'hidden' ||
      truncation.textOverflow !== 'ellipsis' ||
      truncation.whiteSpace !== 'nowrap'
    ) {
      failures.push('Agent 已选插件方法文字未单行省略')
    }
  }

  const desktopOverflow = await horizontalOverflow(page)
  if (desktopOverflow.overflowing) {
    failures.push(
      `Agent 桌面端横向溢出 ${desktopOverflow.documentWidth}px > ${desktopOverflow.viewport}px`,
    )
  }
  await auditStandardPage(page, 'agent-workbench', failures)
  await page.screenshot({
    path: path.join(outputDir, 'agent-workbench-1440x900.png'),
    fullPage: true,
  })
  await panel.getByRole('button', { name: /^输出/ }).first().click()
  await page.waitForTimeout(200)
  if (!(await panel.getByText('输出结构', { exact: true }).count())) {
    failures.push('Agent 输出分区缺少结构化 Schema 编辑器')
  }
  await panel.getByRole('button', { name: 'JSON', exact: true }).click()
  await page.waitForTimeout(150)
  const emptySchemaText = await panel.locator('textarea').inputValue()
  if (emptySchemaText.trim()) {
    failures.push('Agent 输出 Schema 为空时 JSON 视图未保持空白')
  }
  await panel.getByRole('button', { name: '输出字段', exact: true }).click()
  await page.waitForTimeout(150)
  await page.screenshot({
    path: path.join(outputDir, 'agent-workbench-output-1440x900.png'),
    fullPage: true,
  })
  await desktop.close()

  const wide = await createAuthedContext(browser, { viewport: { width: 1920, height: 1080 } })
  const widePage = await wide.newPage()
  await openRoute(widePage, `/agents/${encodeURIComponent(agentId)}`)
  const wideBoxes = await auditWorkbenchPanes(widePage, 4, 'Agent 宽屏', failures)
  if (wideBoxes.length >= 2 && (wideBoxes[0].width < 210 || wideBoxes[1].width < 370)) {
    failures.push('Agent 宽屏四栏未按 1720px 以上断点加宽')
  }
  const wideOverflow = await horizontalOverflow(widePage)
  if (wideOverflow.overflowing) {
    failures.push(
      `Agent 宽屏横向溢出 ${wideOverflow.documentWidth}px > ${wideOverflow.viewport}px`,
    )
  }
  await auditStandardPage(widePage, 'agent-workbench', failures)
  await widePage.screenshot({
    path: path.join(outputDir, 'agent-workbench-1920x1080.png'),
    fullPage: true,
  })
  await wide.close()

  const tablet = await createAuthedContext(browser, { viewport: { width: 1024, height: 768 } })
  const tabletPage = await tablet.newPage()
  await openRoute(tabletPage, `/agents/${encodeURIComponent(agentId)}`)
  await auditWorkbenchPanes(tabletPage, 2, 'Agent 平板端', failures)
  if (await tabletPage.locator('.agent-workbench-grid:visible [data-pane="config"]:visible').count()) {
    failures.push('Agent 平板端仍并排显示配置栏')
  }
  const settingsDrawer = tabletPage.locator('aside.tablet-drawer').first()
  await tabletPage.getByRole('button', { name: 'Agent 配置', exact: true }).first().click()
  await tabletPage.waitForTimeout(300)
  const settingsDrawerBox = await settingsDrawer.boundingBox()
  if (!settingsDrawerBox || settingsDrawerBox.x >= 1024) {
    failures.push('Agent 平板端 Agent 配置侧滑未打开')
  }
  const tabletOverflow = await horizontalOverflow(tabletPage)
  if (tabletOverflow.overflowing) {
    failures.push(
      `Agent 平板端横向溢出 ${tabletOverflow.documentWidth}px > ${tabletOverflow.viewport}px`,
    )
  }
  await tabletPage.screenshot({
    path: path.join(outputDir, 'agent-workbench-1024x768.png'),
    fullPage: true,
  })
  await settingsDrawer.getByRole('button', { name: '关闭配置' }).click()
  await tabletPage.waitForTimeout(250)
  const conversationsDrawer = tabletPage.locator('aside.tablet-drawer').nth(1)
  await tabletPage.getByRole('button', { name: '会话记录', exact: true }).first().click()
  await tabletPage.waitForTimeout(300)
  const conversationsDrawerBox = await conversationsDrawer.boundingBox()
  if (!conversationsDrawerBox || conversationsDrawerBox.x >= 1024) {
    failures.push('Agent 平板端会话记录侧滑未打开')
  }
  await tablet.close()

  const mobile = await createAuthedContext(browser, { viewport: { width: 390, height: 844 } })
  const mobilePage = await mobile.newPage()
  await openRoute(mobilePage, `/agents/${encodeURIComponent(agentId)}`)
  if (await mobilePage.locator('.agent-workbench-grid:visible').count()) {
    failures.push('Agent 移动端仍渲染桌面四栏')
  }
  for (const label of ['Agent', '配置', '对话', '会话']) {
    const tab = mobilePage.getByRole('button', { name: label, exact: true }).first()
    if (!(await tab.isVisible())) {
      failures.push(`Agent 移动端缺少“${label}”标签`)
    }
  }
  const agentTab = mobilePage.getByRole('button', { name: 'Agent', exact: true }).first()
  if (await agentTab.isVisible()) {
    await agentTab.click()
    await mobilePage.waitForTimeout(200)
    if (!(await mobilePage.locator('input[aria-label="搜索 Agent"]:visible').count())) {
      failures.push('Agent 移动端 Agent 标签未切换列表')
    }
  }
  const conversationTab = mobilePage.getByRole('button', { name: '会话', exact: true }).first()
  if (await conversationTab.isVisible()) {
    await conversationTab.click()
    await mobilePage.waitForTimeout(200)
    if (!(await mobilePage.locator('input[aria-label="筛选会话"]:visible').count())) {
      failures.push('Agent 移动端会话标签未切换会话记录')
    }
  }
  const settingsTab = mobilePage.getByRole('button', { name: '配置', exact: true }).first()
  if (await settingsTab.isVisible()) {
    await settingsTab.click()
    await mobilePage.waitForTimeout(200)
    if (!(await mobilePage.getByText('系统提示词', { exact: true }).count())) {
      failures.push('Agent 移动端配置标签未切换配置面板')
    }
  }
  const mobileOverflow = await horizontalOverflow(mobilePage)
  if (mobileOverflow.overflowing) {
    failures.push(
      `Agent 移动端横向溢出 ${mobileOverflow.documentWidth}px > ${mobileOverflow.viewport}px`,
    )
  }
  await mobilePage.screenshot({
    path: path.join(outputDir, 'agent-workbench-390x844.png'),
    fullPage: true,
  })
  await mobile.close()
}

/**
 * 打开页面并等待首屏稳定。
 * @param page Playwright 页面。
 * @param route 路由地址。
 */
async function openRoute(page, route) {
  await page.goto(`${baseUrl}${route}`, { waitUntil: 'networkidle' })
  await page.waitForFunction(() => document.body.innerText.trim().length > 8)
  await page.waitForTimeout(350)
}

/**
 * 执行桌面与移动端关键路径验收。
 * @returns 验收摘要。
 */
async function runSmoke() {
  await rm(outputDir, { recursive: true, force: true })
  await mkdir(outputDir, { recursive: true })
  await startPreview()

  const browser = await chromium.launch({
    headless: true,
    executablePath: existsSync(chromePath) ? chromePath : undefined,
  })
  const failures = []
  const desktopRoutes = [
    ['home', '/'],
    ['agents', '/agents'],
    ['runs', '/runs'],
    ['knowledge', '/knowledge'],
    ['mcp', '/mcp'],
    ['models', '/models'],
    ['templates', '/templates'],
    ['plugins', '/plugins'],
    ['editor', '/workflows/wf_support'],
    ['versions', '/workflows/wf_support/versions'],
    ['trial', '/workflows/wf_support/trial?versionId=ver_support_12'],
    ['run-detail', '/runs'],
  ]

  try {
    const desktop = await createAuthedContext(browser, { viewport: { width: 1440, height: 900 } })
    const page = await desktop.newPage()
    const consoleErrors = []
    page.on('console', (message) => {
      if (message.type() === 'error') consoleErrors.push(message.text())
    })
    page.on('pageerror', (error) => consoleErrors.push(error.message))

    for (const [name, route] of desktopRoutes) {
      consoleErrors.length = 0
      await openRoute(page, route)
      if (name === 'run-detail') {
        const runLink = page.locator('a[href^="/runs/"]').first()
        if (await runLink.count()) {
          await runLink.click()
          await page.waitForLoadState('networkidle')
          await page.waitForTimeout(350)
        }
      }
      const overflow = await horizontalOverflow(page)
      if (overflow.overflowing) failures.push(`${name} 横向溢出 ${overflow.documentWidth}px > ${overflow.viewport}px`)
      await auditStandardPage(page, name, failures)
      for (const error of consoleErrors) failures.push(`${name} 控制台错误：${error}`)
      await page.screenshot({ path: path.join(outputDir, `${name}-1440x900.png`), fullPage: true })
      if (name === 'editor') {
        const firstNode = page.locator('.vue-flow__node').first()
        if (await firstNode.count()) {
          await firstNode.click()
          await page.waitForTimeout(300)
          const inspectorOverflow = await horizontalOverflow(page)
          if (inspectorOverflow.overflowing) {
            failures.push(`选中节点后横向溢出 ${inspectorOverflow.documentWidth}px > ${inspectorOverflow.viewport}px`)
          }
          await page.screenshot({
            path: path.join(outputDir, 'editor-inspector-1440x900.png'),
            fullPage: true,
          })
        } else {
          failures.push('设计器未渲染可点击节点')
        }
      }
    }

    await openRoute(page, '/workflows/wf_support/trial?versionId=ver_support_12')
    const trialText = await page.locator('body').innerText()
    if (!trialText.includes('固定版本 v12') || !trialText.includes('schemaHash')) {
      failures.push('试运行页未显示固定版本 v12 与 schemaHash')
    }
    await desktop.close()

    const wide = await createAuthedContext(browser, { viewport: { width: 1920, height: 1080 } })
    const widePage = await wide.newPage()
    await openRoute(widePage, '/')
    const wideContentBox = await widePage.getByTestId('app-content').boundingBox()
    if (!wideContentBox || wideContentBox.width > 1440.5) {
      failures.push(`宽屏内容宽度 ${wideContentBox?.width ?? 'unknown'}px 超过 1440px`)
    }
    await auditStandardPage(widePage, 'home-wide', failures)
    await widePage.screenshot({ path: path.join(outputDir, 'home-1920x1080.png'), fullPage: true })
    await wide.close()

    await auditKnowledgeLayouts(browser, failures, outputDir)
    await auditAgentWorkbench(browser, failures, outputDir)
    const focusContext = await createAuthedContext(browser, { viewport: { width: 1440, height: 900 } })
    const focusPage = await focusContext.newPage()
    await openRoute(focusPage, '/knowledge')
    await auditFormFocus(focusPage, failures)
    await focusContext.close()
    await auditKnowledgeErrorToast(browser, failures, outputDir)

    const mobile = await createAuthedContext(browser, { viewport: { width: 390, height: 844 } })
    const mobilePage = await mobile.newPage()
    await openRoute(mobilePage, '/')
    const overflow = await horizontalOverflow(mobilePage)
    if (overflow.overflowing) failures.push(`移动端首页横向溢出 ${overflow.documentWidth}px > ${overflow.viewport}px`)
    await mobilePage.getByLabel('打开导航').click()
    await mobilePage.waitForTimeout(250)
    const menuVisible = await mobilePage.locator('aside').evaluate((element) => {
      const transform = window.getComputedStyle(element).transform
      return transform === 'none' || !transform.includes('-236')
    })
    if (!menuVisible) failures.push('移动端侧栏未展开')
    await mobilePage.screenshot({ path: path.join(outputDir, 'home-mobile-menu-390x844.png'), fullPage: true })
    await openRoute(mobilePage, '/workflows/wf_support/trial?versionId=ver_support_12')
    await mobilePage.screenshot({ path: path.join(outputDir, 'trial-390x844.png'), fullPage: true })
    await mobile.close()
  } finally {
    await browser.close()
  }

  if (failures.length) throw new Error(`Smoke 验收失败：\n${failures.join('\n')}`)
  return `Smoke 验收通过：${desktopRoutes.length} 个桌面路由、移动端首页与固定版本试运行；截图位于 ${outputDir}`
}

try {
  const summary = await runSmoke()
  console.log(summary)
} finally {
  stopPreview()
}
