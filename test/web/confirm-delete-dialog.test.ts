import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import test from 'node:test'

/**
 * 读取前端源文件；缺失文件应按测试失败处理，而不是抛出未捕获异常。
 *
 * @param relativePath 相对仓库根的路径。
 * @returns 文件内容。
 */
function readSource(relativePath: string) {
  const url = new URL(`../../${relativePath}`, import.meta.url)
  assert.equal(existsSync(url), true, `缺少文件：${relativePath}`)
  return readFileSync(url, 'utf8')
}

const commonDialogSource = () => readSource('apps/web/src/components/ConfirmDeleteDialog.vue')

test('delete confirmation is a shared shadcn-vue alert dialog', () => {
  const source = commonDialogSource()

  assert.match(source, /<AlertDialog/)
  assert.match(source, /<AlertDialogContent/)
  assert.match(source, /<AlertDialogCancel/)
  assert.match(source, /variant="destructive"/)
  assert.match(source, /:disabled="pending/)
  assert.match(source, /role="alert"/)
  assert.match(source, /confirm: \[\]/)
  assert.match(source, /'update:open': \[open: boolean\]/)
})

test('all user-facing delete actions use the shared confirmation dialog', () => {
  const userSource = readSource('apps/web/src/pages/user/index.vue')
  const modelSource = readSource('apps/web/src/pages/models/index.vue')
  const knowledgeBaseSource = readSource(
    'apps/web/src/pages/knowledge-page/components/KnowledgeGroupPanel.vue',
  )
  const knowledgeDocumentSource = readSource(
    'apps/web/src/pages/knowledge-page/components/KnowledgeDocumentPanel.vue',
  )
  const knowledgeDocumentComposable = readSource(
    'apps/web/src/pages/knowledge-page/composables/useKnowledgeDocuments.ts',
  )

  for (const source of [
    userSource,
    modelSource,
    knowledgeBaseSource,
    knowledgeDocumentSource,
  ]) {
    assert.match(source, /<ConfirmDeleteDialog/)
  }
  assert.doesNotMatch(userSource, /UserDeleteConfirm/)
  assert.doesNotMatch(modelSource, /window\.confirm\(`删除/)
  assert.doesNotMatch(knowledgeBaseSource, /window\.confirm\(`删除/)
  assert.doesNotMatch(knowledgeDocumentComposable, /window\.confirm\(`删除/)
})

test('destructive uninstall and canvas node deletion use the same confirmation', () => {
  const pluginSource = readSource(
    'apps/web/src/pages/plugins/components/PluginUninstallDialog.vue',
  )
  const designerSource = readSource('apps/web/src/workflow/WorkflowDesigner.vue')

  assert.match(pluginSource, /<ConfirmDeleteDialog/)
  assert.doesNotMatch(pluginSource, /window\.confirm\(/)
  assert.match(designerSource, /<ConfirmDeleteDialog/)
  assert.match(designerSource, /nodeDeleteDialogOpen/)
  assert.doesNotMatch(
    designerSource,
    /删除 \$\{nodeIds\.length\} 个节点会同时移除关联连线/,
  )
})
