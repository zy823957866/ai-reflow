import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import test from 'node:test'

function readSource(relativePath: string) {
  const url = new URL(`../../${relativePath}`, import.meta.url)
  assert.equal(existsSync(url), true, `缺少文件：${relativePath}`)
  return readFileSync(url, 'utf8')
}

test('plugins route uses the split page module', () => {
  const router = readSource('apps/web/src/router/index.ts')

  assert.match(router, /@\/pages\/plugins\/index\.vue/)
  assert.doesNotMatch(router, /@\/pages\/PluginsPage\.vue/)
})

test('plugin market owns request, types, utils and focused components', () => {
  const expectedFiles = [
    'apps/web/src/pages/plugins/index.vue',
    'apps/web/src/pages/plugins/api/index.ts',
    'apps/web/src/pages/plugins/types.ts',
    'apps/web/src/pages/plugins/utils.ts',
    'apps/web/src/pages/plugins/openapi.ts',
    'apps/web/src/pages/plugins/composables/usePluginMarket.ts',
    'apps/web/src/pages/plugins/components/PluginMarketCard.vue',
    'apps/web/src/pages/plugins/components/PluginMethodList.vue',
    'apps/web/src/pages/plugins/components/PluginDetailDrawer.vue',
    'apps/web/src/pages/plugins/components/PluginCredentialDialog.vue',
    'apps/web/src/pages/plugins/components/PluginUninstallDialog.vue',
    'apps/web/src/pages/plugins/components/PluginWorkflowPickerDialog.vue',
    'apps/web/src/pages/plugins/components/PluginImportDialog.vue',
  ]

  for (const path of expectedFiles) {
    assert.equal(existsSync(new URL(`../../${path}`, import.meta.url)), true, path)
  }

  const page = readSource('apps/web/src/pages/plugins/index.vue')
  for (const component of [
    'PluginMarketCard',
    'PluginDetailDrawer',
    'PluginCredentialDialog',
    'PluginWorkflowPickerDialog',
    'PluginImportDialog',
  ]) {
    assert.match(page, new RegExp(component))
  }

  const pageLines = page.split(/\r?\n/).length
  assert.ok(
    pageLines < 520,
    `插件页面应只负责布局和事件绑定，当前 ${pageLines} 行`,
  )
})

test('market methods expose parameters and a per-method add action', () => {
  const methods = readSource(
    'apps/web/src/pages/plugins/components/PluginMethodList.vue',
  )
  const utils = readSource('apps/web/src/pages/plugins/utils.ts')

  assert.match(utils, /inputSchema/)
  assert.match(methods, /pluginMethodParameters/)
  assert.match(methods, />\s*添加\s*</)
  assert.match(methods, /method\.available/)
})

test('plugin detail exposes a per-method debug console', () => {
  const drawer = readSource(
    'apps/web/src/pages/plugins/components/PluginDetailDrawer.vue',
  )
  const methods = readSource(
    'apps/web/src/pages/plugins/components/PluginMethodList.vue',
  )
  const panel = readSource(
    'apps/web/src/pages/plugins/components/PluginMethodDebugPanel.vue',
  )

  assert.match(drawer, /label: '调试'/)
  assert.match(methods, /PluginMethodDebugPanel/)
  assert.match(methods, /debug-plugin-method-/)
  assert.match(panel, /debugPluginMethod/)
  assert.match(panel, /pluginMethodParameters/)
  assert.match(panel, /durationMs/)
})

test('amap credential guidance requires a Web service key', () => {
  const dialog = readSource(
    'apps/web/src/pages/plugins/components/PluginCredentialDialog.vue',
  )

  assert.match(dialog, /Web服务/)
  assert.match(dialog, /Web端/)
})

test('market cards stay compact and expose lifecycle actions', () => {
  const card = readSource(
    'apps/web/src/pages/plugins/components/PluginMarketCard.vue',
  )
  const market = readSource(
    'apps/web/src/pages/plugins/composables/usePluginMarket.ts',
  )

  assert.doesNotMatch(card, /expanded|ChevronDown|PluginMethodList|favorite/)
  assert.match(card, /install\.enabled \? '禁用' : '启用'/)
  assert.match(card, />\s*删除\s*</)
  assert.doesNotMatch(card, /:disabled="!install\.enabled"/)
  assert.doesNotMatch(card, /Trash2|ArrowUpRight|PowerOff|<Power\b/)
  assert.doesNotMatch(card, /variant="outline"/)
  assert.match(card, />\s*详情\s*</)
  assert.match(card, /@click="\$emit\('toggle'/)
  assert.match(card, /@click="\$emit\('uninstall', entry, install\)"/)
  assert.doesNotMatch(market, /entries\.slice\(0, 1\)/)
})

test('every market card removes its catalog entry through the delete dialog', () => {
  const card = readSource(
    'apps/web/src/pages/plugins/components/PluginMarketCard.vue',
  )
  const dialog = readSource(
    'apps/web/src/pages/plugins/components/PluginUninstallDialog.vue',
  )
  const api = readSource('apps/web/src/services/reflowApi.ts')

  assert.match(card, /@click="\$emit\('uninstall', entry, install\)"/)
  assert.match(dialog, /deleteRegistryEntry/)
  assert.doesNotMatch(dialog, /uninstallPlugin/)
  assert.match(api, /export function deleteRegistryEntry/)
  assert.match(api, /method: 'DELETE'|apiDelete<\{ deleted: true \}>/)
})

test('plugin market uses top category tabs and right-aligned filters', () => {
  const page = readSource('apps/web/src/pages/plugins/index.vue')

  assert.match(
    page,
    /grid-cols-\[repeat\(auto-fill,minmax\(340px,1fr\)\)\]/,
  )
  assert.match(page, /aria-label="插件分类"/)
  assert.match(page, /v-for="categoryOption in categories"/)
  assert.match(page, /justify-between gap-3/)
  assert.match(page, /aria-label="启用状态筛选"/)
  assert.match(page, /aria-label="插件排序"/)
  assert.doesNotMatch(page, /PluginMarketSidebar|PluginInstalledList/)
  assert.doesNotMatch(page, /安装管理|已安装|收藏/)
})

test('market cards do not render unverified popularity or pricing badges', () => {
  const card = readSource(
    'apps/web/src/pages/plugins/components/PluginMarketCard.vue',
  )

  assert.doesNotMatch(card, /次安装/)
  assert.doesNotMatch(card, />\s*免费\s*</)
})

test('plugin market uses the shared category taxonomy without header counters', () => {
  const page = readSource('apps/web/src/pages/plugins/index.vue')
  const utils = readSource('apps/web/src/pages/plugins/utils.ts')

  for (const category of [
    '智能硬件',
    '新闻阅读',
    '便利生活',
    '图像',
    '实用工具',
    '网页搜索',
    '科学与教育',
    '社交',
    '游戏与娱乐',
    '金融与商业',
    '音视频',
  ]) {
    assert.match(utils, new RegExp(category))
  }
  assert.doesNotMatch(page, /PluginCategoryBar/)
  assert.match(page, /v-for="categoryOption in categories"/)
  assert.doesNotMatch(page, /个插件/)
  assert.doesNotMatch(page, /个可执行方法/)
  assert.doesNotMatch(page, /安装一次插件/)
})

test('plugin market errors are surfaced as toasts instead of page banners', () => {
  const page = readSource('apps/web/src/pages/plugins/index.vue')
  const market = readSource(
    'apps/web/src/pages/plugins/composables/usePluginMarket.ts',
  )
  const importDialog = readSource(
    'apps/web/src/pages/plugins/components/PluginImportDialog.vue',
  )

  assert.doesNotMatch(page, /v-if="error"/)
  assert.match(market, /notifyError/)
  assert.match(importDialog, /notifyError/)
  assert.doesNotMatch(importDialog, /localError/)
})

test('plugin methods fall back to registry when an older API returns 404', () => {
  const api = readSource('apps/web/src/services/reflowApi.ts')

  assert.match(api, /listPluginMethodsCompat/)
  assert.match(api, /cause\.status !== 404/)
  assert.match(api, /entry\.methods/)
})

test('market registry requests do not filter by the non-existent plugin kind', () => {
  const marketApi = readSource(
    'apps/web/src/pages/plugins/api/index.ts',
  )
  const api = readSource('apps/web/src/services/reflowApi.ts')

  assert.doesNotMatch(marketApi, /kind:\s*'plugin'/)
  assert.doesNotMatch(api, /kind:\s*'plugin'/)
  assert.match(marketApi, /listRegistryEntries\(\{\s*limit:\s*100\s*\}\)/)
})

test('workflow node picker groups plugin methods without implementation metadata', () => {
  const picker = readSource('apps/web/src/workflow/palette/NodePicker.vue')
  const designer = readSource('apps/web/src/workflow/WorkflowDesigner.vue')
  const canvas = readSource('apps/web/src/workflow/canvas/FlowCanvas.vue')

  assert.match(picker, /pluginGroups/)
  assert.match(picker, /activePlugin/)
  assert.match(picker, /itemLabel/)
  assert.doesNotMatch(picker, /manifest\.phase/)
  assert.doesNotMatch(picker, />\s*添加\s*</)
  assert.match(designer, /NodePicker/)
  assert.doesNotMatch(designer, /NodePalette/)
  assert.match(designer, /insertNodeOnEdge/)
  assert.match(canvas, /only-render-visible-elements/)
  assert.match(canvas, /InsertableEdge/)
  assert.doesNotMatch(canvas, /syncFromDefinition/)
})

test('market add flow reuses install, credential and workflow dialogs', () => {
  const market = readSource(
    'apps/web/src/pages/plugins/composables/usePluginMarket.ts',
  )

  assert.match(market, /installForEntry/)
  assert.match(market, /pluginNeedsCredentials/)
  assert.match(market, /PluginWorkflowPickerDialog/)
  assert.match(market, /appendPluginMethodNode/)
  assert.match(market, /updateWorkflow/)
  assert.doesNotMatch(market, /window\.confirm\(/)
})

test('market imports validated plugin snapshots through a focused dialog', () => {
  const page = readSource('apps/web/src/pages/plugins/index.vue')
  const market = readSource(
    'apps/web/src/pages/plugins/composables/usePluginMarket.ts',
  )
  const dialog = readSource(
    'apps/web/src/pages/plugins/components/PluginImportDialog.vue',
  )

  assert.match(page, /openImport/)
  assert.match(page, /PluginImportDialog/)
  assert.match(market, /importPluginSnapshot/)
  assert.match(dialog, /type="file"/)
  assert.match(dialog, /OpenAPI/)
  assert.match(dialog, /JSON 快照/)
  assert.match(dialog, /buildPluginSnapshotFromOpenApi/)
})

test('plugin import entry is limited to administrators in the market UI', () => {
  const page = readSource('apps/web/src/pages/plugins/index.vue')

  assert.match(page, /useAuthStore/)
  assert.match(page, /v-if="auth\.isAdmin"/)
})

test('web plugin modules do not import the server-only core package', () => {
  for (const path of [
    'apps/web/src/pages/plugins/composables/usePluginMarket.ts',
    'apps/web/src/pages/plugins/components/PluginMethodList.vue',
    'apps/web/src/pages/agents-page/components/AgentPluginMethodPicker.vue',
  ]) {
    assert.doesNotMatch(
      readSource(path),
      /from ['"]@ai-reflow\/core['"]/,
      `${path} 必须使用前端本地方法判定，避免打包服务端依赖`,
    )
  }
})

test('credential continuation does not lose the pending method when audit fails', () => {
  const market = readSource(
    'apps/web/src/pages/plugins/composables/usePluginMarket.ts',
  )
  const start = market.indexOf('async function completeCredential')
  const end = market.indexOf('function openWorkflowPicker')
  const flow = market.slice(start, end)

  assert.ok(start >= 0 && end > start)
  assert.match(flow, /try\s*\{[\s\S]*refreshEntryAudit[\s\S]*\}\s*catch/)
  assert.match(flow, /openWorkflowPicker\(\)/)
})

test('plugin lifecycle changes refresh registry method availability', () => {
  const market = readSource(
    'apps/web/src/pages/plugins/composables/usePluginMarket.ts',
  )

  for (const handler of [
    'activateEntry',
    'completeCredential',
    'toggleInstall',
    'completeUninstall',
  ]) {
    const start = market.indexOf(`async function ${handler}`)
    const next = market.indexOf('\n  async function ', start + 1)
    const fallback = market.indexOf('\n  function ', start + 1)
    const end = [next, fallback]
      .filter((position) => position > start)
      .sort((left, right) => left - right)[0] ?? market.length
    const flow = market.slice(start, end)

    assert.ok(start >= 0, `缺少生命周期处理函数：${handler}`)
    assert.match(
      flow,
      /await load\(\)/,
      `${handler} 完成后必须刷新 registry 方法可用性`,
    )
  }
})

test('pending plugin methods survive lifecycle refresh', () => {
  const market = readSource(
    'apps/web/src/pages/plugins/composables/usePluginMarket.ts',
  )

  for (const handler of ['activateEntry', 'completeCredential']) {
    const start = market.indexOf(`async function ${handler}`)
    const end = market.indexOf('\n  async function ', start + 1)
    const flow = market.slice(start, end)
    const preserve = flow.indexOf('const pending = pendingMethod.value')
    const refresh = flow.indexOf('await load()')

    assert.ok(start >= 0, `缺少生命周期处理函数：${handler}`)
    assert.ok(refresh >= 0, `${handler} 缺少 registry 刷新`)
    assert.ok(
      preserve >= 0 && preserve < refresh,
      `${handler} 必须在异步刷新前保留待添加方法`,
    )
  }
})

test('agent settings exposes plugin methods without a raw MCP JSON editor', () => {
  const settings = readSource(
    'apps/web/src/pages/agents-page/components/AgentSettingsPanel.vue',
  )
  const picker = readSource(
    'apps/web/src/pages/agents-page/components/AgentPluginMethodPicker.vue',
  )

  assert.match(settings, /AgentPluginMethodPicker/)
  assert.match(settings, /pluginMethods/)
  assert.doesNotMatch(settings, /mcpToolsText/)
  assert.match(picker, /listPluginMethods/)
  assert.match(picker, /defaultArguments/)
  assert.match(picker, /hiddenArguments/)
  assert.match(picker, /MultiSelectDropdown/)
  assert.match(picker, /SelectedResourceList/)
})

test('MCP connection is part of primary navigation', () => {
  const menu = readSource('apps/web/src/components/Menu.vue')

  assert.match(menu, /to: '\/mcp'/)
  assert.match(menu, /label: 'MCP 连接'/)
  assert.doesNotMatch(menu, /MCP 调用/)
})

test('plugin activation reports the pending credential step instead of claiming enabled', () => {
  const composable = readSource(
    'apps/web/src/pages/plugins/composables/usePluginMarket.ts',
  )

  assert.match(composable, /插件已接入，配置凭据后启用/)
  assert.match(composable, /pluginNeedsCredentials\(install\)/)
})
