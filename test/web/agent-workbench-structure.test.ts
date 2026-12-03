import assert from 'node:assert/strict'
import { existsSync, readFileSync, readdirSync } from 'node:fs'
import path from 'node:path'
import test from 'node:test'

const root = path.resolve(import.meta.dirname, '../..')
const pageRoot = path.join(root, 'apps/web/src/pages/agents-page')

function readPageFile(relativePath: string) {
  return readFileSync(path.join(pageRoot, relativePath), 'utf8')
}

function listPageSources(directory = pageRoot): string[] {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const absolute = path.join(directory, entry.name)
    if (entry.isDirectory()) return listPageSources(absolute)
    return /\.(?:ts|vue)$/.test(entry.name) ? [absolute] : []
  })
}

test('agent routes opt into the full-width application shell', () => {
  const layout = readFileSync(
    path.join(root, 'apps/web/src/components/AppLayout.vue'),
    'utf8',
  )
  assert.match(layout, /fullWidthRoutes[\s\S]*'agents'/)
  assert.match(layout, /fullWidthRoutes[\s\S]*'agent-workbench'/)
})

test('the workbench renders conversation, chat and config panes in order', () => {
  const workbenchPath = path.join(pageRoot, 'components/AgentWorkbenchPage.vue')
  assert.equal(existsSync(workbenchPath), true)
  const workbench = readPageFile('components/AgentWorkbenchPage.vue')
  const panes = [...workbench.matchAll(/data-pane="([^"]+)"/g)].map(
    (match) => match[1],
  )
  assert.deepEqual(panes, ['conversations', 'chat', 'config'])
  assert.doesNotMatch(workbench, /AgentSidebar/)

  for (const source of listPageSources()) {
    const content = readFileSync(source, 'utf8')
    assert.doesNotMatch(content, /min-width:\s*1540px/)
    assert.doesNotMatch(content, /\bwideSettings\b/)
  }
})

test('conversation list has a back button and filter-row create action', () => {
  const conversations = readPageFile('components/ConversationList.vue')
  assert.match(conversations, /title="返回 Agent 列表"/)
  assert.match(conversations, /<ChevronLeft/)
  assert.match(conversations, /aria-label="筛选会话"[\s\S]*title="新建会话"/)
  assert.doesNotMatch(conversations, /个会话/)
  assert.doesNotMatch(conversations, /Settings2|title="Agent 配置"/)
  assert.match(
    conversations,
    /data-conversation-preview[\s\S]*data-conversation-time/,
  )
  assert.doesNotMatch(
    conversations,
    />\s*\{\{\s*conversation\.messageCount\s*\}\}\s*</,
  )
})

test('chat panel explains a stale conversation snapshot and offers a new conversation', () => {
  const chat = readPageFile('components/AgentChatPanel.vue')
  assert.match(chat, /snapshotStale/)
  assert.match(chat, /snapshotRevision/)
  assert.match(chat, /latestRevision/)
  assert.match(chat, /新建会话/)
  assert.match(chat, /create-conversation/)
  assert.match(
    chat,
    /defineProps<\{[\s\S]*snapshotStale[\s\S]*snapshotRevision[\s\S]*latestRevision/,
  )
  assert.match(chat, /'create-conversation':\s*\[\]/)

  const workbench = readPageFile('components/AgentWorkbenchPage.vue')
  assert.match(workbench, /:snapshot-stale="snapshotStale"/)
  assert.match(workbench, /:snapshot-revision="activeConversation\?\.revision"/)
  assert.match(workbench, /:latest-revision="selectedAgent\?\.revision"/)
})

test('agent settings expose prompt, knowledge and capability sections', () => {
  const settings = readPageFile('components/AgentSettingsPanel.vue')
  assert.match(settings, /系统提示词/)
  assert.match(settings, /模型与提示词/)
  assert.doesNotMatch(settings, /基本信息|运行边界|Settings2/)
  assert.match(settings, /AgentKnowledgePicker/)
  assert.match(settings, /AgentMcpToolPicker/)
  assert.match(settings, /AgentPluginMethodPicker/)
  assert.match(settings, /AgentSkillPicker/)
  assert.match(settings, /OutputSchemaEditor/)
  assert.match(settings, /grid-cols-6/)
  for (const tab of ['模型', '知识库', 'MCP', '插件', '技能', '输出']) {
    assert.match(settings, new RegExp(`label: '${tab}'`))
  }
  assert.doesNotMatch(settings, /label: '基础'|label: '能力'/)
  assert.doesNotMatch(settings, /系统指令/)
  assert.match(
    settings,
    /<header[\s\S]*title="保存配置"[\s\S]*<\/header>/,
  )
  assert.match(settings, /未保存/)
  assert.match(settings, /!agent \|\| !dirty/)
  assert.doesNotMatch(settings, /<footer[\s\S]*保存配置[\s\S]*<\/footer>/)
  assert.match(settings, /maxSteps:\s*8/)
  assert.match(settings, /timeoutMs:\s*120_000/)
  assert.match(settings, /memory:\s*\{\s*mode:\s*'run'\s*\}/)

  const knowledge = readPageFile('components/AgentKnowledgePicker.vue')
  assert.match(knowledge, /MultiSelectDropdown/)
  assert.match(knowledge, /description/)
})

test('MCP tools, plugin methods and skills use grouped multi-select pickers', () => {
  for (const file of [
    'components/MultiSelectDropdown.vue',
    'components/SelectedResourceList.vue',
    'components/AgentMcpToolPicker.vue',
    'components/AgentPluginMethodPicker.vue',
    'components/AgentSkillPicker.vue',
  ]) {
    assert.equal(existsSync(path.join(pageRoot, file)), true, file)
  }

  const dropdown = readPageFile('components/MultiSelectDropdown.vue')
  assert.match(dropdown, /group/)
  assert.match(dropdown, /全选/)

  for (const file of [
    'components/AgentMcpToolPicker.vue',
    'components/AgentPluginMethodPicker.vue',
    'components/AgentSkillPicker.vue',
  ]) {
    const source = readPageFile(file)
    assert.match(source, /MultiSelectDropdown/)
    assert.match(source, /SelectedResourceList/)
  }
})

test('skill selection fails closed when a local runtime is not ready', () => {
  const picker = readPageFile('components/AgentSkillPicker.vue')
  const settings = readPageFile('components/AgentSettingsPanel.vue')

  assert.match(picker, /skillRuntimeAvailability/)
  assert.match(picker, /unavailableReason/)
  assert.match(picker, /runtime\?\.bins/)
  assert.match(settings, /skillRuntimeAvailability/)
  assert.match(settings, /availability\.available/)
  assert.match(settings, /请先完成本机依赖安装与授权/)
})

test('output schema editor exposes a read-only Zod preview and config dialog', () => {
  const editor = readPageFile('components/OutputSchemaEditor.vue')
  for (const text of [
    '输出结构',
    'Zod Schema',
    '配置输出结构',
    '字段',
    '类型',
    '必填',
    '描述',
    '保存',
  ]) {
    assert.match(editor, new RegExp(text))
  }
  assert.match(editor, /DialogContent/)
  assert.match(editor, /renderZodSchema/)
  assert.doesNotMatch(editor, /Textarea/)
  assert.match(editor, /object/)
  assert.match(editor, /array/)
  assert.match(editor, /children/)
  assert.match(editor, /schema-grid/)
  assert.match(editor, /schema-control/)
  assert.doesNotMatch(editor, /\{\{[^}]*\}\} 个子字段/)
})
