import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import test from 'node:test'

function readSource(relativePath: string) {
  const url = new URL(`../../${relativePath}`, import.meta.url)
  assert.equal(existsSync(url), true, `缺少文件：${relativePath}`)
  return readFileSync(url, 'utf8')
}

test('skills navigation follows the agent workbench', () => {
  const menu = readSource('apps/web/src/components/Menu.vue')
  const skillsIndex = menu.indexOf("to: '/skills'")
  const agentsIndex = menu.indexOf("to: '/agents'")

  assert.ok(skillsIndex >= 0, '侧边栏缺少技能市场入口')
  assert.ok(agentsIndex >= 0, '侧边栏缺少智能体入口')
  assert.ok(skillsIndex > agentsIndex, '技能市场应位于智能体下方')
  assert.match(menu, /label: '技能市场'/)
  assert.match(menu, /Sparkles/)
})

test('skills route uses a split page module and full-width layout', () => {
  const router = readSource('apps/web/src/router/index.ts')
  const layout = readSource('apps/web/src/components/AppLayout.vue')

  assert.match(router, /@\/pages\/skills\/index\.vue/)
  assert.match(router, /path: '\/skills'/)
  assert.match(router, /title: '技能市场'/)
  assert.match(layout, /'skills'/)
})

test('skills market owns focused page modules', () => {
  for (const path of [
    'apps/web/src/pages/skills/index.vue',
    'apps/web/src/pages/skills/api/index.ts',
    'apps/web/src/pages/skills/types.ts',
    'apps/web/src/pages/skills/utils.ts',
    'apps/web/src/pages/skills/runtime.ts',
    'apps/web/src/pages/skills/composables/useSkillMarket.ts',
    'apps/web/src/pages/skills/components/SkillMarketCard.vue',
    'apps/web/src/pages/skills/components/SkillRunnerPanel.vue',
    'apps/web/src/pages/skills/components/WebSkillCard.vue',
    'apps/web/src/pages/skills/components/SkillDetailDrawer.vue',
    'apps/web/src/pages/skills/components/SkillImportView.vue',
    'apps/web/src/pages/skills/components/LocalSkillImportDialog.vue',
  ]) {
    assert.equal(
      existsSync(new URL(`../../${path}`, import.meta.url)),
      true,
      path,
    )
  }
})

test('skills market reads the catalog with dropdown filters and a card grid', () => {
  const page = readSource('apps/web/src/pages/skills/index.vue')
  const api = readSource('apps/web/src/pages/skills/api/index.ts')
  const market = readSource(
    'apps/web/src/pages/skills/composables/useSkillMarket.ts',
  )

  assert.match(api, /listSkills/)
  assert.match(page, /aria-label="技能分类"/)
  assert.match(page, /aria-label="技能来源"/)
  assert.match(page, /aria-label="搜索技能"/)
  assert.match(page, /sourceOptions/)
  assert.match(page, /grid-cols-1/)
  assert.match(page, /md:grid-cols-2/)
  assert.match(page, /xl:grid-cols-3/)
  assert.match(page, /SkillMarketCard/)
  assert.match(page, /SkillDetailDrawer/)
  assert.match(page, /importMode/)
  assert.match(page, /SkillImportView/)
  assert.match(page, /导入技能/)
  assert.match(market, /filterSkillEntries/)
  assert.match(market, /sortSkillEntries/)
  assert.match(market, /filters\.source/)
  assert.doesNotMatch(page, /导入网页技能/)
  assert.doesNotMatch(page, /安全审计筛选|技能排序/)
  assert.doesNotMatch(page, /扣子|coze/i)
})

test('skill cards and drawer expose install, audit and source actions', () => {
  const card = readSource(
    'apps/web/src/pages/skills/components/SkillMarketCard.vue',
  )
  const drawer = readSource(
    'apps/web/src/pages/skills/components/SkillDetailDrawer.vue',
  )
  const utils = readSource('apps/web/src/pages/skills/utils.ts')
  const page = readSource('apps/web/src/pages/skills/index.vue')
  const importer = readSource('apps/web/src/pages/skills/components/SkillImportView.vue')
  const localImporter = readSource(
    'apps/web/src/pages/skills/components/LocalSkillImportDialog.vue',
  )

  assert.match(card, /skillAuditLabel/)
  assert.match(card, /entry\.version/)
  assert.match(card, /compactNumber\(entry\.installCount\)/)
  assert.match(card, /entry\.official/)
  assert.doesNotMatch(card, /repoStars|收藏|>Star<|\bStar\b/)
  assert.match(card, /删除技能/)
  assert.match(card, /\$emit\('delete'/)
  assert.doesNotMatch(card, /v-if="entry\.installed"\s+type="button"/)
  assert.match(drawer, /安全审计/)
  assert.match(drawer, /文件树/)
  assert.match(drawer, /版本历史/)
  assert.doesNotMatch(drawer, /许可证|entry\.license/)
  assert.match(drawer, /安装到我的空间/)
  assert.match(drawer, /<footer/)
  assert.match(drawer, /确认安装/)
  assert.match(drawer, /挂载/)
  assert.match(drawer, /createSkillInstallPlan/)
  assert.match(page, /已安装/)
  assert.match(page, /checkSkillUpdate/)
  assert.match(page, /uninstallSkill|removeInstall/)
  assert.match(page, /ConfirmDeleteDialog/)
  assert.match(page, /删除技能/)
  assert.match(page, /requestDeleteEntry/)
  assert.match(page, /deleteCatalogSkill/)
  assert.match(page, /去发现/)
  assert.match(importer, /aria-label="网页技能分类"/)
  assert.match(importer, /aria-label="网页技能来源"/)
  assert.match(importer, /aria-label="搜索网页技能"/)
  assert.match(importer, /listWebSkills/)
  assert.match(importer, /WebSkillCard/)
  assert.match(importer, /previewSkillImport/)
  assert.match(importer, /LocalSkillImportDialog/)
  assert.match(importer, /本地导入/)
  assert.match(importer, /md:grid-cols-2/)
  assert.match(importer, /xl:grid-cols-3/)
  assert.doesNotMatch(importer, /分支 \/ Tag|等待解析技能来源|owner\/repo、GitHub tree/)
  assert.match(localImporter, /webkitGetAsEntry/)
  assert.match(localImporter, /showDirectoryPicker/)
  assert.match(localImporter, /AlertDialogContent/)
  assert.match(localImporter, /确认导入/)
  assert.doesNotMatch(localImporter, /webkitdirectory/)
  assert.match(localImporter, /zipSync/)
  assert.match(localImporter, /previewLocalSkillImport/)
  assert.match(localImporter, /createSkillInstallPlan/)
  assert.match(localImporter, /installSkills/)
  assert.match(localImporter, /安全审计/)
  assert.match(utils, /prompt/)
  assert.match(utils, /script/)
})

test('installed skills expose runner pairing, runtime grants and revision state', () => {
  const page = readSource('apps/web/src/pages/skills/index.vue')
  const panel = readSource(
    'apps/web/src/pages/skills/components/SkillRunnerPanel.vue',
  )
  const api = readSource('apps/web/src/pages/skills/api/index.ts')

  assert.match(page, /SkillRunnerPanel/)
  assert.match(page, /runtime\?\.bins/)
  assert.match(panel, /getLocalRunnerCurrent/)
  assert.match(panel, /createLocalRunnerPairingCode/)
  assert.match(panel, /revokeLocalRunner/)
  assert.match(panel, /grantSkillRuntime/)
  assert.match(panel, /installSkillRuntime/)
  assert.match(panel, /本机运行器/)
  assert.match(panel, /生成配对码/)
  assert.match(panel, /确认授权/)
  assert.match(panel, /撤销本机运行器/)
  assert.match(api, /getLocalRunnerCurrent/)
  assert.match(api, /createLocalRunnerPairingCode/)
  assert.match(api, /grantSkillRuntime/)
  assert.match(api, /installSkillRuntime/)
})
