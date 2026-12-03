import assert from 'node:assert/strict'
import { mkdir, mkdtemp, stat, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import {
  loadRunnerConfig,
  saveRunnerConfig,
} from '../../apps/local-runner/src/config'

test('runner credentials round-trip through the private config file', async () => {
  const home = await mkdtemp(join(tmpdir(), 'ai-reflow-runner-home-'))
  const config = {
    apiUrl: 'http://127.0.0.1:3000',
    runnerId: 'lrn_1',
    token: `lr_${'x'.repeat(43)}`,
    name: 'Windows',
    workspace: join(home, 'workspace'),
  }

  const path = await saveRunnerConfig(config, home)

  assert.deepEqual(await loadRunnerConfig(home), config)
  if (process.platform !== 'win32') {
    assert.equal((await stat(path)).mode & 0o777, 0o600)
  }
})

test('config loader rejects a malformed runner token', async () => {
  const home = await mkdtemp(join(tmpdir(), 'ai-reflow-runner-home-'))
  await mkdir(join(home, '.ai-reflow'), { recursive: true })
  await writeFile(join(home, '.ai-reflow', 'local-runner.json'), JSON.stringify({
    apiUrl: 'http://127.0.0.1:3000',
    runnerId: 'lrn_1',
    token: 'not-a-runner-token',
    name: 'Windows',
    workspace: join(home, 'workspace'),
  }))

  await assert.rejects(
    () => loadRunnerConfig(home),
    /LOCAL_RUNNER_CONFIG_INVALID/,
  )
})
