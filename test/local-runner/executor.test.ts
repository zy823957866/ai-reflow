import assert from 'node:assert/strict'
import { chmod, copyFile, mkdir, mkdtemp } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import {
  executeJob,
  resolveExecutable,
} from '../../apps/local-runner/src/executor'

test('executeJob rejects a binary outside the active grant allowlist', async () => {
  const workspace = await mkdtemp(join(tmpdir(), 'ai-reflow-runner-'))
  let resolved = false

  const result = await executeJob(
    {
      id: 'lrj_1',
      kind: 'exec_bin',
      payload: {
        bin: 'node',
        args: ['-e', 'console.log("should not run")'],
        timeoutMs: 2_000,
      },
      timeoutMs: 2_000,
      expiresAt: new Date(Date.now() + 60_000).toISOString(),
    },
    {
      allowedBins: ['browser-use'],
      workspace,
      resolveBinary: () => {
        resolved = true
        return process.execPath
      },
    },
  )

  assert.equal(resolved, false)
  assert.equal(result.ok, false)
  assert.equal(result.error?.code, 'LOCAL_RUNNER_BIN_NOT_ALLOWED')
})

test('executeJob runs an allowed binary with a structured argument list', async () => {
  const workspace = await mkdtemp(join(tmpdir(), 'ai-reflow-runner-'))

  const result = await executeJob(
    {
      id: 'lrj_2',
      kind: 'exec_bin',
      payload: {
        bin: 'node',
        args: ['-e', 'console.log(process.env.BH_OWNER)'],
        timeoutMs: 2_000,
      },
      timeoutMs: 2_000,
      expiresAt: new Date(Date.now() + 60_000).toISOString(),
    },
    {
      allowedBins: ['node'],
      workspace,
      resolveBinary: () => process.execPath,
    },
  )

  assert.equal(result.ok, true)
  assert.equal(result.exitCode, 0)
  assert.match(result.output ?? '', /ai-reflow/)
})

test('executeJob disables interactive telemetry by default', async () => {
  const workspace = await mkdtemp(join(tmpdir(), 'ai-reflow-runner-'))

  const result = await executeJob(
    {
      id: 'lrj_env',
      kind: 'exec_bin',
      payload: {
        bin: 'node',
        args: [
          '-e',
          'console.log(process.env.ANONYMIZED_TELEMETRY, process.env.BH_TELEMETRY)',
        ],
        timeoutMs: 2_000,
      },
      timeoutMs: 2_000,
      expiresAt: new Date(Date.now() + 60_000).toISOString(),
    },
    {
      allowedBins: ['node'],
      workspace,
      resolveBinary: () => process.execPath,
    },
  )

  assert.equal(result.ok, true)
  assert.match(result.output ?? '', /false 0/)
})

test('executeJob terminates a command after its timeout', async () => {
  const workspace = await mkdtemp(join(tmpdir(), 'ai-reflow-runner-'))

  const result = await executeJob(
    {
      id: 'lrj_3',
      kind: 'exec_bin',
      payload: {
        bin: 'node',
        args: ['-e', 'setInterval(() => {}, 1000)'],
        timeoutMs: 120,
      },
      timeoutMs: 120,
      expiresAt: new Date(Date.now() + 60_000).toISOString(),
    },
    {
      allowedBins: ['node'],
      workspace,
      resolveBinary: () => process.execPath,
    },
  )

  assert.equal(result.ok, false)
  assert.equal(result.error?.code, 'LOCAL_RUNNER_TIMEOUT')
})

test('executeJob truncates output at the configured byte limit', async () => {
  const workspace = await mkdtemp(join(tmpdir(), 'ai-reflow-runner-'))

  const result = await executeJob(
    {
      id: 'lrj_4',
      kind: 'exec_bin',
      payload: {
        bin: 'node',
        args: ['-e', 'process.stdout.write("x".repeat(10000))'],
        timeoutMs: 2_000,
      },
      timeoutMs: 2_000,
      expiresAt: new Date(Date.now() + 60_000).toISOString(),
    },
    {
      allowedBins: ['node'],
      workspace,
      maxOutputBytes: 1_024,
      resolveBinary: () => process.execPath,
    },
  )

  assert.equal(result.ok, false)
  assert.equal(result.error?.code, 'LOCAL_RUNNER_OUTPUT_LIMIT')
  assert.ok((result.output?.length ?? 0) <= 1_024)
})

test('runtime installation only accepts a plain uv package specifier', async () => {
  const workspace = await mkdtemp(join(tmpdir(), 'ai-reflow-runner-'))

  const result = await executeJob(
    {
      id: 'lrj_5',
      kind: 'install_runtime',
      payload: {
        install: {
          kind: 'uv',
          package: 'browser-use --index-url https://example.com',
        },
      },
      timeoutMs: 2_000,
      expiresAt: new Date(Date.now() + 60_000).toISOString(),
    },
    {
      allowedBins: [],
      workspace,
    },
  )

  assert.equal(result.ok, false)
  assert.equal(result.error?.code, 'LOCAL_RUNNER_INSTALL_INVALID')
})

test('binary resolution rejects path separators', async () => {
  await assert.rejects(
    () => resolveExecutable('../node'),
    (error: unknown) =>
      error instanceof Error
      && error.message.includes('LOCAL_RUNNER_BIN_INVALID'),
  )
})

test('binary resolution finds uv tools outside PATH', async () => {
  const home = await mkdtemp(join(tmpdir(), 'ai-reflow-home-'))
  const binDir = join(home, '.local', 'bin')
  await mkdir(binDir, { recursive: true })
  const fileName = process.platform === 'win32'
    ? 'ai-reflow-probe.exe'
    : 'ai-reflow-probe'
  const target = join(binDir, fileName)
  await copyFile(process.execPath, target)
  if (process.platform !== 'win32') await chmod(target, 0o755)

  const resolved = await resolveExecutable(
    'ai-reflow-probe',
    {
      PATH: '',
      USERPROFILE: home,
      HOME: home,
    },
  )

  assert.equal(resolved.toLowerCase(), target.toLowerCase())
})
