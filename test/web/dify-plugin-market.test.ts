import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import test from 'node:test'

function readSource(relativePath: string) {
  const url = new URL(`../../${relativePath}`, import.meta.url)
  assert.equal(existsSync(url), true, `缺少文件：${relativePath}`)
  return readFileSync(url, 'utf8')
}

test('Dify plugin market is a dedicated admin-only route', () => {
  const router = readSource('apps/web/src/router/index.ts')
  const guard = readSource('apps/web/src/router/auth-guard.ts')
  const layout = readSource('apps/web/src/components/AppLayout.vue')

  assert.match(router, /@\/pages\/plugins\/dify\/index\.vue/)
  assert.match(
    router,
    /path:\s*'\/plugins\/dify'[\s\S]*?name:\s*'plugins-dify'[\s\S]*?adminOnly:\s*true/,
  )
  assert.match(guard, /path === '\/plugins\/dify'/)
  assert.match(layout, /'plugins-dify'/)
})

test('Dify page exposes search, sorting, pagination and preview import flow', () => {
  const page = readSource('apps/web/src/pages/plugins/dify/index.vue')

  assert.match(page, /placeholder="搜索 Dify 工具插件"/)
  assert.match(page, /value="install_count"/)
  assert.match(page, /value="updated_at"/)
  assert.match(page, /上一页/)
  assert.match(page, /下一页/)
  assert.match(page, /openPreview\(item\)/)
  assert.match(page, /Dify 插件预览/)
  assert.match(page, /needs_manual/)
  assert.match(page, /selectedMethodIds/)
  assert.match(page, /importDifyPlugin/)
  assert.match(page, /entry:\s*result\.entry\.id/)
  assert.doesNotMatch(page, /<button\b|<\/button>/)
})

test('Dify page explains when a plugin has no directly importable tools', () => {
  const page = readSource('apps/web/src/pages/plugins/dify/index.vue')

  assert.match(page, /没有可导入工具/)
  assert.match(page, /该插件的工具都需要手动适配/)
  assert.match(page, /HTTP 请求或本地 JSON/)
  assert.match(page, /本地转换/)
  assert.match(page, /importHint/)
})

test('Dify preview marks credentials as skipped when no tool is importable', () => {
  const page = readSource('apps/web/src/pages/plugins/dify/index.vue')

  assert.match(page, /不会导入/)
  assert.match(page, /该插件没有可直接导入的工具，因此凭据不会写入/)
})

test('Dify entry button is visible to administrators on the plugin market', () => {
  const page = readSource('apps/web/src/pages/plugins/index.vue')
  const adminBlock = page.slice(
    page.indexOf('v-if="auth.isAdmin"'),
    page.indexOf('</PageHeaderActions>'),
  )

  assert.match(adminBlock, /从 Dify 导入/)
  assert.match(adminBlock, /router\.push\('\/plugins\/dify'\)/)
})

test('Dify request wrappers stay in the plugin API boundary', () => {
  const api = readSource('apps/web/src/services/reflowApi.ts')
  const boundary = readSource('apps/web/src/pages/plugins/api/index.ts')
  const types = readSource('apps/web/src/pages/plugins/types.ts')

  assert.match(api, /listDifyMarketPlugins/)
  assert.match(api, /previewDifyPlugin/)
  assert.match(api, /importDifyPlugin/)
  assert.match(api, /\/api\/plugins\/dify\/market/)
  assert.match(api, /\/api\/plugins\/dify\/preview/)
  assert.match(api, /\/api\/plugins\/import\/dify/)
  assert.match(boundary, /listDifyMarketPlugins/)
  assert.match(boundary, /previewDifyPlugin/)
  assert.match(boundary, /importDifyPlugin/)
  assert.match(types, /DifyPluginPreview/)
})

test('plugin credentials are encrypted in the database', () => {
  const dialog = readSource(
    'apps/web/src/pages/plugins/components/PluginCredentialDialog.vue',
  )
  const field = readSource(
    'apps/web/src/pages/plugins/components/PluginCredentialField.vue',
  )

  assert.match(dialog, /加密保存到数据库/)
  assert.match(dialog, /value:\s*/)
  assert.match(dialog, /PluginCredentialField/)
  assert.match(field, /EyeOff|Eye/)
  assert.match(field, /['"]password['"]/)
  assert.doesNotMatch(dialog, /secret:\/\/env\//)
  assert.doesNotMatch(dialog, /isDifyPlugin|defaultCredentialRef|difyEnvName/)
  assert.match(dialog, /isAmapPlugin/)
})
