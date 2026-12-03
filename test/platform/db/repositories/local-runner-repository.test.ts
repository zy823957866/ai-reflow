import assert from 'node:assert/strict'
import test from 'node:test'
import { AppError } from '@ai-reflow/core'
import { LocalRunnerRepository } from '@ai-reflow/platform'

const userId = '018f0000-0000-7000-8000-000000000001'

test('pairing rejects an invalid or expired code', async () => {
  const sql = createSql(async () => [])
  const repository = new LocalRunnerRepository(sql as never, userId)

  await assert.rejects(
    () => repository.pair({
      code: 'ABC123-DEF456',
      name: 'Windows',
      capabilities: {
        version: '0.1.0',
        os: 'win32',
        arch: 'x64',
        bins: [],
      },
    }),
    (error: unknown) =>
      error instanceof AppError
      && error.code === 'LOCAL_RUNNER_PAIRING_INVALID',
  )
})

test('pairing persists its expiry as an ISO timestamp', async () => {
  const calls: Array<{ query: string; values: unknown[] }> = []
  const sql = createSql(async (query, values) => {
    calls.push({ query, values })
    return []
  })
  const repository = new LocalRunnerRepository(sql as never, userId)

  const pairing = await repository.createPairingCode()

  const insert = calls.find((call) =>
    call.query.includes('insert into local_runner_pairing_codes'),
  )
  assert.ok(insert)
  assert.equal(insert.values[2], pairing.expiresAt)
  assert.equal(typeof insert.values[2], 'string')
})

test('prompt-only skills do not require a runner', async () => {
  const sql = createSql(async () => [])
  const repository = new LocalRunnerRepository(sql as never, userId)

  const status = await repository.runtimeStatus('ski_review', undefined)

  assert.deepEqual(status, {
    status: 'prompt_only',
    missingBins: [],
    runnerOnline: false,
  })
})

test('runtime status reports missing bins from the active runner', async () => {
  const sql = createSql(async (query) => {
    if (query.includes('from local_runners')) {
      return [{
        id: 'runner-row-1',
        public_id: 'lrn_1',
        name: 'Windows',
        status: 'active',
        os: 'win32',
        arch: 'x64',
        version: '0.1.0',
        capabilities: { bins: ['node'] },
        last_seen_at: new Date(),
        created_at: new Date(),
      }]
    }
    return []
  })
  const repository = new LocalRunnerRepository(sql as never, userId)

  const status = await repository.runtimeStatus('ski_browser', {
    bins: ['browser-use'],
    installs: [],
  })

  assert.equal(status.status, 'missing_bin')
  assert.deepEqual(status.missingBins, ['browser-use'])
  assert.equal(status.runnerOnline, true)
})

test('job wait returns a completed runner result', async () => {
  const sql = createSql(async (query) => {
    if (query.includes('from local_runner_jobs')) {
      return [{
        public_id: 'lrj_1',
        kind: 'exec_bin',
        payload: {},
        timeout_ms: 1000,
        expires_at: new Date(Date.now() + 60_000),
        status: 'succeeded',
        result: {
          ok: true,
          output: 'opened',
          exitCode: 0,
        },
        error: null,
      }]
    }
    return []
  })
  const repository = new LocalRunnerRepository(sql as never, userId)

  const result = await repository.waitForJob('lrj_1', 1000)

  assert.deepEqual(result, {
    ok: true,
    output: 'opened',
    exitCode: 0,
  })
})

test('claim only selects jobs for the authenticated runner', async () => {
  const queries: string[] = []
  const sql = createSql(async (query) => {
    queries.push(query)
    return []
  })
  const repository = new LocalRunnerRepository(sql as never, userId)

  await repository.claim('lrn_1')

  const claimQuery = queries.find((query) =>
    query.includes('from local_runner_jobs'),
  )
  assert.match(claimQuery ?? '', /lr\.public_id = \?/)
  assert.match(claimQuery ?? '', /lr\.status = 'active'/)
})

test('complete only updates a job owned by the authenticated runner', async () => {
  const queries: string[] = []
  const sql = createSql(async (query) => {
    queries.push(query)
    return [{ public_id: 'lrj_1' }]
  })
  const repository = new LocalRunnerRepository(sql as never, userId)

  await repository.complete('lrn_1', 'lrj_1', {
    ok: true,
    output: 'done',
    exitCode: 0,
  })

  const updateQuery = queries.find((query) =>
    query.includes('update local_runner_jobs'),
  )
  assert.match(updateQuery ?? '', /runner_id = \(/)
  assert.match(updateQuery ?? '', /from local_runners/)
  assert.match(updateQuery ?? '', /public_id = \?/)
})

test('authorized bins are the union of active grants for the runner', async () => {
  const sql = createSql(async (query) => {
    if (query.includes('from skill_runtime_grants')) {
      return [
        { bins: ['browser-use'] },
        { bins: ['browser-use', 'node'] },
      ]
    }
    return []
  })
  const repository = new LocalRunnerRepository(sql as never, userId)

  const bins = await repository.authorizedBins('lrn_1')

  assert.deepEqual(bins, ['browser-use', 'node'])
})

test('runtime status ignores grants bound to a replaced runner', async () => {
  const sql = createSql(async (query) => {
    if (query.includes('from local_runners')) {
      return [{
        id: 'runner-row-2',
        public_id: 'lrn_2',
        name: 'New Windows',
        status: 'active',
        os: 'win32',
        arch: 'x64',
        version: '0.1.0',
        capabilities: { bins: ['browser-use'] },
        last_seen_at: new Date(),
        created_at: new Date(),
      }]
    }
    if (query.includes('from skill_runtime_grants')) {
      return query.includes('g.runner_id = ?')
        ? []
        : [{ bins: ['browser-use'] }]
    }
    return []
  })
  const repository = new LocalRunnerRepository(sql as never, userId)

  const status = await repository.runtimeStatus('ski_browser', {
    bins: ['browser-use'],
    installs: [],
  })

  assert.equal(status.status, 'grant_required')
})

test('ready runtime status returns the grant used for execution', async () => {
  const sql = createSql(async (query) => {
    if (query.includes('from local_runners')) {
      return [{
        id: 'runner-row-1',
        public_id: 'lrn_1',
        name: 'Windows',
        status: 'active',
        os: 'win32',
        arch: 'x64',
        version: '0.1.0',
        capabilities: { bins: ['browser-use'] },
        last_seen_at: new Date(),
        created_at: new Date(),
      }]
    }
    if (query.includes('from skill_runtime_grants')) {
      return [{ public_id: 'srg_1', bins: ['browser-use'] }]
    }
    return []
  })
  const repository = new LocalRunnerRepository(sql as never, userId)

  const status = await repository.runtimeStatus('ski_browser', {
    bins: ['browser-use'],
    installs: [],
  })

  assert.equal(status.status, 'ready')
  assert.equal(status.grantId, 'srg_1')
})

test('granting a legacy install reads binaries from its SKILL.md snapshot', async () => {
  const sql = createSql(async (query) => {
    if (query.includes('select id, enabled, manifest_snapshot')) {
      return [{
        id: 'install-row-legacy',
        enabled: true,
        manifest_snapshot: legacyBrowserSnapshot(),
      }]
    }
    if (query.includes('from local_runners')) {
      return [{
        id: 'runner-row-1',
        public_id: 'lrn_1',
        name: 'Windows',
        status: 'active',
        os: 'win32',
        arch: 'x64',
        version: '0.1.0',
        capabilities: { bins: ['browser-use'] },
        last_seen_at: new Date(),
        created_at: new Date(),
      }]
    }
    return []
  })
  const repository = new LocalRunnerRepository(sql as never, userId)

  const grant = await repository.grantRuntime('ski_legacy', ['browser-use'])

  assert.deepEqual(grant.bins, ['browser-use'])
  assert.match(grant.grantId, /^srg_/)
})

test('installing runtime for a legacy install uses its SKILL.md declaration', async () => {
  const sql = createSql(async (query) => {
    if (query.includes('select manifest_snapshot')) {
      return [{ manifest_snapshot: legacyBrowserSnapshot() }]
    }
    if (query.includes('from local_runners')) {
      return [{
        id: 'runner-row-1',
        public_id: 'lrn_1',
        name: 'Windows',
        status: 'active',
        os: 'win32',
        arch: 'x64',
        version: '0.1.0',
        capabilities: { bins: ['browser-use'] },
        last_seen_at: new Date(),
        created_at: new Date(),
      }]
    }
    if (query.includes('insert into local_runner_jobs')) {
      return [{
        public_id: 'lrj_legacy',
        kind: 'install_runtime',
        payload: {},
        timeout_ms: 600_000,
        expires_at: new Date(Date.now() + 60_000),
        status: 'pending',
        result: null,
        error: null,
      }]
    }
    return []
  })
  const repository = new LocalRunnerRepository(sql as never, userId)

  const job = await repository.enqueueRuntimeInstall('ski_legacy')

  assert.equal(job.kind, 'install_runtime')
  assert.equal(job.id, 'lrj_legacy')
})

test('runtime install jobs persist their expiry as an ISO timestamp', async () => {
  const calls: Array<{ query: string; values: unknown[] }> = []
  const sql = createSql(async (query, values) => {
    calls.push({ query, values })
    if (query.includes('select manifest_snapshot')) {
      return [{ manifest_snapshot: legacyBrowserSnapshot() }]
    }
    if (query.includes('from local_runners')) {
      return [activeRunnerRow()]
    }
    if (query.includes('insert into local_runner_jobs')) {
      return [{
        public_id: 'lrj_install',
        kind: 'install_runtime',
        payload: {},
        timeout_ms: 600_000,
        expires_at: new Date(Date.now() + 60_000),
        status: 'pending',
        result: null,
        error: null,
      }]
    }
    return []
  })
  const repository = new LocalRunnerRepository(sql as never, userId)

  const job = await repository.enqueueRuntimeInstall('ski_legacy')

  const insert = calls.find((call) =>
    call.query.includes('insert into local_runner_jobs'),
  )
  assert.ok(insert)
  assert.equal(typeof insert.values[4], 'string')
  assert.match(String(insert.values[4]), /^\d{4}-\d{2}-\d{2}T.*Z$/)
  assert.ok(new Date(String(insert.values[4])).getTime() > Date.now())
  assert.ok(job.expiresAt)
})

test('execution jobs persist their expiry as an ISO timestamp', async () => {
  const calls: Array<{ query: string; values: unknown[] }> = []
  const sql = createSql(async (query, values) => {
    calls.push({ query, values })
    if (query.includes('from local_runners')) {
      return [activeRunnerRow()]
    }
    if (query.includes('from skill_runtime_grants')) {
      return [{ bins: ['browser-use'] }]
    }
    if (query.includes('insert into local_runner_jobs')) {
      return [{
        public_id: 'lrj_exec',
        kind: 'exec_bin',
        payload: {},
        timeout_ms: 30_000,
        expires_at: new Date(Date.now() + 60_000),
        status: 'pending',
        result: null,
        error: null,
      }]
    }
    return []
  })
  const repository = new LocalRunnerRepository(sql as never, userId)

  const job = await repository.enqueueExec('ski_browser', 'srg_1', {
    bin: 'browser-use',
    args: ['--version'],
    timeoutMs: 30_000,
  })

  const insert = calls.find((call) =>
    call.query.includes('insert into local_runner_jobs'),
  )
  assert.ok(insert)
  assert.equal(typeof insert.values[5], 'string')
  assert.match(String(insert.values[5]), /^\d{4}-\d{2}-\d{2}T.*Z$/)
  assert.ok(new Date(String(insert.values[5])).getTime() > Date.now())
  assert.ok(job.expiresAt)
})

test('declared runtime bins include installed skills before any grant', async () => {
  const sql = createSql(async (query) => {
    if (query.includes('select manifest_snapshot')) {
      return [
        { manifest_snapshot: legacyBrowserSnapshot() },
        {
          manifest_snapshot: {
            runtime: { bins: ['node'], installs: [] },
          },
        },
        { manifest_snapshot: legacyBrowserSnapshot() },
      ]
    }
    return []
  })
  const repository = new LocalRunnerRepository(sql as never, userId)

  const bins = await repository.declaredRuntimeBins()

  assert.deepEqual(bins, ['browser-use', 'node'])
})

function legacyBrowserSnapshot() {
  return {
    name: 'browser-use',
    runtime: null,
    files: [{
      path: 'SKILL.md',
      size: 200,
      sha256: 'a'.repeat(64),
      text: [
        '---',
        'name: browser-use',
        'metadata:',
        '  openclaw:',
        '    requires:',
        '      bins: [browser-use]',
        '    install:',
        '      - id: uv',
        '        kind: uv',
        '        package: browser-use',
        '        bins: [browser-use]',
        '---',
        '# Browser Use',
      ].join('\n'),
    }],
  }
}

function activeRunnerRow() {
  return {
    id: 'runner-row-1',
    public_id: 'lrn_1',
    name: 'Windows',
    status: 'active',
    os: 'win32',
    arch: 'x64',
    version: '0.1.0',
    capabilities: { bins: ['browser-use'] },
    last_seen_at: new Date(),
    created_at: new Date(),
  }
}

function createSql(
  handler: (query: string, values: unknown[]) => Promise<unknown[]>,
) {
  const transaction = createQuery(handler)
  const sql = createQuery(handler)
  sql.begin = async <T>(
    callback: (value: typeof transaction) => Promise<T>,
  ) => callback(transaction)
  return sql
}

function createQuery(
  handler: (query: string, values: unknown[]) => Promise<unknown[]>,
) {
  const query = (async (
    strings: TemplateStringsArray | unknown[],
    ...values: unknown[]
  ) => {
    if (!Array.isArray(strings) || !('raw' in strings)) return strings
    return handler(strings.join('?'), values)
  }) as typeof querySql & {
    begin?: unknown
  }
  return query
}

const querySql = (async () => []) as unknown as (
  strings: TemplateStringsArray,
  ...values: unknown[]
) => Promise<unknown[]>
