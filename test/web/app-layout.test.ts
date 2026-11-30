import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'

const appLayoutSource = readFileSync(
  new URL('../../apps/web/src/components/AppLayout.vue', import.meta.url),
  'utf8',
)
const menuSource = readFileSync(
  new URL('../../apps/web/src/components/Menu.vue', import.meta.url),
  'utf8',
)

test('application header exposes the global logout action', () => {
  assert.match(
    appLayoutSource,
    /<header[\s\S]*data-testid="logout-button"[\s\S]*<\/header>/,
  )
  assert.match(
    appLayoutSource,
    /import \{[^}]*\bLogOut\b[^}]*\} from 'lucide-vue-next'/,
  )
  assert.match(appLayoutSource, /await auth\.logout\(\)/)
  assert.match(appLayoutSource, /router\.replace\('\/login'\)/)
})

test('logout button is icon only', () => {
  assert.doesNotMatch(appLayoutSource, />退出登录</)
  assert.match(appLayoutSource, /aria-label="退出登录"/)
})

test('sidebar no longer duplicates the logout action', () => {
  assert.doesNotMatch(menuSource, /data-testid="logout-button"/)
  assert.doesNotMatch(menuSource, /\bLogOut\b/)
})
