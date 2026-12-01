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

test('the workbench renders four ordered panes in one continuous grid', () => {
  const workbenchPath = path.join(pageRoot, 'components/AgentWorkbenchPage.vue')
  assert.equal(existsSync(workbenchPath), true)
  const workbench = readPageFile('components/AgentWorkbenchPage.vue')
  const panes = [...workbench.matchAll(/data-pane="([^"]+)"/g)].map(
    (match) => match[1],
  )
  assert.deepEqual(panes, ['agents', 'config', 'chat', 'conversations'])

  for (const source of listPageSources()) {
    const content = readFileSync(source, 'utf8')
    assert.doesNotMatch(content, /min-width:\s*1540px/)
    assert.doesNotMatch(content, /\bwideSettings\b/)
  }
})

test('agent settings expose prompt, knowledge and tabbed capability sections', () => {
  const settings = readPageFile('components/AgentSettingsPanel.vue')
  assert.match(settings, /系统提示词/)
  assert.match(settings, /基础/)
  assert.match(settings, /能力/)
  assert.match(settings, /输出/)
  assert.match(settings, /AgentKnowledgePicker/)
  assert.doesNotMatch(settings, /系统指令/)

  const knowledge = readPageFile('components/AgentKnowledgePicker.vue')
  assert.match(knowledge, /Checkbox/)
  assert.match(knowledge, /description/)
})

test('plugin methods and skills use grouped multi-select pickers with selected lists', () => {
  for (const file of [
    'components/MultiSelectDropdown.vue',
    'components/SelectedResourceList.vue',
    'components/AgentPluginMethodPicker.vue',
    'components/AgentSkillPicker.vue',
  ]) {
    assert.equal(existsSync(path.join(pageRoot, file)), true, file)
  }

  const dropdown = readPageFile('components/MultiSelectDropdown.vue')
  assert.match(dropdown, /group/)
  assert.match(dropdown, /全选/)

  for (const file of [
    'components/AgentPluginMethodPicker.vue',
    'components/AgentSkillPicker.vue',
  ]) {
    const source = readPageFile(file)
    assert.match(source, /MultiSelectDropdown/)
    assert.match(source, /SelectedResourceList/)
  }
})

test('output schema editor exposes visual fields and JSON editing', () => {
  const editor = readPageFile('components/OutputSchemaEditor.vue')
  for (const text of ['输出字段', '类型', '必填', '描述', 'JSON']) {
    assert.match(editor, new RegExp(text))
  }
  assert.match(editor, /object/)
  assert.match(editor, /array/)
  assert.match(editor, /children/)
})
