import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import { isPublicApiPath } from '../../apps/server/src/user-api'

test('local runner endpoints expose pairing and token-authenticated jobs', async () => {
  const source = await readFile(
    new URL('../../apps/server/src/main.ts', import.meta.url),
    'utf8',
  )

  assert.match(source, /@Post\('local-runners\/pairing-codes'\)/)
  assert.match(source, /@Post\('local-runners\/pair'\)/)
  assert.match(source, /@Get\('local-runners\/current'\)/)
  assert.match(source, /@Post\('local-runner\/heartbeat'\)/)
  assert.match(source, /declaredBins: await repository\.declaredRuntimeBins/)
  assert.match(source, /@Post\('local-runner\/jobs\/claim'\)/)
  assert.match(source, /@Post\('local-runner\/jobs\/:id\/result'\)/)
  assert.match(source, /@Post\('skill-installs\/:id\/runtime-grants'\)/)
  assert.equal(isPublicApiPath('/api/local-runner/heartbeat'), true)
  assert.equal(isPublicApiPath('/api/local-runners/current'), false)
})
