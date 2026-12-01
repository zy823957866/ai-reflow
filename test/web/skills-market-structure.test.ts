import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import test from 'node:test'

function readSource(relativePath: string) {
  const url = new URL(`../../${relativePath}`, import.meta.url)
  assert.equal(existsSync(url), true, `缺少文件：${relativePath}`)
  return readFileSync(url, 'utf8')
}

test('skills navigation sits directly above the plugin market', () => {
  const menu = readSource('apps/web/src/components/Menu.vue')
  const skillsIndex = menu.indexOf("to: '/skills'")
  const pluginsIndex = menu.indexOf("to: '/plugins'")

  assert.ok(skillsIndex >= 0, '侧边栏缺少技能市场入口')
  assert.ok(pluginsIndex >= 0, '侧边栏缺少插件市场入口')
  assert.ok(skillsIndex < pluginsIndex, '技能市场应位于插件市场上方')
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
    'apps/web/src/pages/skills/composables/useSkillMarket.ts',
    'apps/web/src/pages/skills/components/SkillMarketCard.vue',
    'apps/web/src/pages/skills/components/SkillDetailDrawer.vue',
  ]) {
    assert.equal(
      existsSync(new URL(`../../${path}`, import.meta.url)),
      true,
      path,
    )
  }
})

test('skills market reads the real catalog and supports search and filters', () => {
  const page = readSource('apps/web/src/pages/skills/index.vue')
  const api = readSource('apps/web/src/pages/skills/api/index.ts')
  const market = readSource(
    'apps/web/src/pages/skills/composables/useSkillMarket.ts',
  )

  assert.match(api, /listSkills/)
  assert.match(api, /\/api\/skills|listSkills\(\)/)
  assert.match(page, /aria-label="技能类型"/)
  assert.match(page, /aria-label="技能来源筛选"/)
  assert.match(page, /aria-label="技能排序"/)
  assert.match(page, /SkillMarketCard/)
  assert.match(page, /SkillDetailDrawer/)
  assert.match(market, /filterSkillEntries/)
  assert.match(market, /sortSkillEntries/)
  assert.doesNotMatch(page, /扣子|coze/i)
})

test('skill cards and drawer expose catalog metadata without fake install actions', () => {
  const card = readSource(
    'apps/web/src/pages/skills/components/SkillMarketCard.vue',
  )
  const drawer = readSource(
    'apps/web/src/pages/skills/components/SkillDetailDrawer.vue',
  )
  const utils = readSource('apps/web/src/pages/skills/utils.ts')

  assert.match(card, /skillVisibilityLabel/)
  assert.match(card, /entry\.version/)
  assert.match(drawer, /目录信息/)
  assert.match(drawer, /接入边界/)
  assert.match(drawer, /复制标识/)
  assert.doesNotMatch(card, />\s*安装\s*</)
  assert.doesNotMatch(drawer, />\s*安装\s*</)
  assert.match(utils, /prompt/)
  assert.match(utils, /tool/)
  assert.match(utils, /code/)
})
