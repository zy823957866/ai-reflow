import assert from 'node:assert/strict'
import test from 'node:test'
import { AppError } from '@ai-reflow/core'
import { SkillRepository } from '@ai-reflow/platform'

const userId = '018f0000-0000-7000-8000-000000000001'

test('fixed skill versions remain scoped to the current user visibility', async () => {
  const queries: string[] = []
  const sql = createSql(async (query) => {
    if (query.includes('from skill_versions v')) {
      return [{
        skill_id: 'acme/tools/review',
        version: '1.0.0',
        content_hash: 'a'.repeat(64),
        manifest: {
          name: 'Review',
          body: 'Check code.',
          runtime: {
            bins: ['review-cli'],
            installs: [],
          },
        },
        scripts: [],
      }]
    }
    return []
  }, queries)
  const repository = new SkillRepository(sql as never, userId, {} as never)

  const skill = await repository.runtimeSkill({
    skillId: 'acme/tools/review',
    contentHash: 'a'.repeat(64),
  })

  assert.equal(skill.name, 'Review')
  assert.deepEqual(skill.runtime, {
    bins: ['review-cli'],
    installs: [],
  })
  assert.match(queries[0] ?? '', /join skills s/)
  assert.match(
    queries[0] ?? '',
    /s\.owner_user_id is null or s\.owner_user_id =/,
  )
})

test('installed skill reads honor the pinned content hash', async () => {
  const queries: string[] = []
  const sql = createSql(async (query) => {
    if (query.includes('from skill_installs si')) {
      return [{
        skill_id: 'acme/tools/review',
        version: '1.0.0',
        content_hash: 'b'.repeat(64),
        manifest: { name: 'Review', body: 'Pinned body.' },
        scripts: [],
      }]
    }
    return []
  }, queries)
  const repository = new SkillRepository(sql as never, userId, {} as never)

  const skill = await repository.runtimeSkill({
    installId: 'ski_review',
    contentHash: 'b'.repeat(64),
  })

  assert.equal(skill.contentHash, 'b'.repeat(64))
  assert.match(queries[0] ?? '', /v\.content_hash =/)
})

test('local skills only appear in the catalog while installed', async () => {
  const queries: string[] = []
  const sql = createSql(async () => [], queries)
  const repository = new SkillRepository(sql as never, userId, {} as never)

  await repository.listCatalog()

  const sqlText = queries.join('\n')
  assert.match(sqlText, /s\.owner_user_id is null\s+or/)
  assert.match(sqlText, /from skill_installs/)
  assert.match(sqlText, /uninstalled_at is null/)
  assert.match(sqlText, /from skill_catalog_dismissals/)
})

test('skill install summaries expose the pinned manifest description', async () => {
  const sql = createSql(async (query) => {
    if (!query.includes('from skill_installs')) return []
    return [{
      id: 'install-row-1',
      public_id: 'ski_description',
      skill_id: 'acme/tools/review',
      version: '1.0.0',
      previous_version: null,
      version_id: 'version-1',
      enabled: true,
      status: 'active',
      manifest_snapshot: {
        name: 'Review',
        description: '检查代码变更并给出可执行建议。',
        runtime: {
          bins: ['review-cli'],
          installs: [],
        },
      },
      created_at: new Date('2026-12-01T00:00:00.000Z'),
      updated_at: new Date('2026-12-01T00:00:00.000Z'),
      skill_name: 'Review',
      skill_source: 'acme/tools',
      skill_slug: 'review',
      skill_type: 'prompt',
      content_hash: 'a'.repeat(64),
      audit_status: 'pass',
      audit_risk: 'none',
      audit_summary: '通过',
      audit_findings: [],
      audit_at: new Date('2026-12-01T00:00:00.000Z'),
      mount_count: 0,
    }]
  })
  const repository = new SkillRepository(sql as never, userId, {} as never)

  const [install] = await repository.listInstalls()

  assert.equal(install.description, '检查代码变更并给出可执行建议。')
  assert.deepEqual(install.runtime, {
    bins: ['review-cli'],
    installs: [],
  })
})

test('legacy install snapshots derive runtime requirements from SKILL.md', async () => {
  const skillMd = [
    '---',
    'name: browser-use',
    'description: Browser automation',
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
  ].join('\n')
  const sql = createSql(async (query) => {
    if (!query.includes('from skill_installs')) return []
    return [{
      id: 'install-row-legacy',
      public_id: 'ski_legacy',
      skill_id: 'browser-use/browser-use/browser-use',
      version: 'f109c38',
      previous_version: null,
      version_id: 'version-legacy',
      enabled: true,
      status: 'active',
      manifest_snapshot: {
        name: 'browser-use',
        description: 'Browser automation',
        runtime: null,
        files: [{
          path: 'SKILL.md',
          size: skillMd.length,
          sha256: 'a'.repeat(64),
          text: skillMd,
        }],
      },
      created_at: new Date('2026-12-01T00:00:00.000Z'),
      updated_at: new Date('2026-12-01T00:00:00.000Z'),
      skill_name: 'browser-use',
      skill_source: 'browser-use/browser-use',
      skill_slug: 'browser-use',
      skill_type: 'prompt',
      content_hash: 'a'.repeat(64),
      audit_status: 'warn',
      audit_risk: 'medium',
      audit_summary: '需要本机执行',
      audit_findings: [],
      audit_at: new Date('2026-12-01T00:00:00.000Z'),
      mount_count: 0,
    }]
  })
  const repository = new SkillRepository(sql as never, userId, {} as never)

  const [install] = await repository.listInstalls()

  assert.deepEqual(install.runtime, {
    bins: ['browser-use'],
    installs: [{
      id: 'uv',
      kind: 'uv',
      package: 'browser-use',
      bins: ['browser-use'],
    }],
  })
  assert.equal(install.runtimeStatus?.status, 'runner_offline')
})

test('dismissing a catalog skill uninstalls it and hides it for the user', async () => {
  const queries: string[] = []
  const sql = createSql(async (query) => {
    if (query.includes('from skills')) {
      if (query.includes('owner_user_id')) {
        return [{ id: 'acme/tools/review' }]
      }
      return []
    }
    if (query.includes('select id, public_id')) {
      return [{
        id: 'install-1',
        public_id: 'ski_1',
        skill_id: 'acme/tools/review',
        version: '1.0.0',
        enabled: true,
      }]
    }
    if (query.includes('select public_id')) {
      return [{ public_id: 'ski_1' }]
    }
    if (query.includes('from skill_mounts')) return [{ count: 0 }]
    return []
  }, queries)
  const repository = new SkillRepository(sql as never, userId, {} as never)

  const result = await repository.dismissCatalogSkill('acme/tools/review')

  assert.deepEqual(result, { deleted: true })
  const sqlText = queries.join('\n')
  assert.match(sqlText, /update skill_installs/)
  assert.match(sqlText, /insert into skill_catalog_dismissals/)
})

test('uninstall is blocked while an Agent mount still exists', async () => {
  const sql = createSql(async (query) => {
    if (query.includes('from skill_installs') && query.includes('public_id')) {
      return [{
        id: 'install-1',
        public_id: 'ski_1',
        skill_id: 'acme/tools/review',
        version: '1.0.0',
        enabled: true,
      }]
    }
    if (query.includes('from skill_mounts')) return [{ count: 1 }]
    return []
  })
  const repository = new SkillRepository(sql as never, userId, {} as never)

  await assert.rejects(
    () => repository.uninstall('ski_1'),
    (error: unknown) =>
      error instanceof AppError &&
      error.code === 'SKILL_IN_USE' &&
      error.status === 409,
  )
})

test('an unexpired preview can create more than one install plan', async () => {
  const previewRow = {
    id: 'preview-1',
    public_id: 'skp_1',
    user_id: userId,
    source: 'acme/tools',
    source_url: 'https://github.com/acme/tools',
    ref: null,
    commit_sha: 'a'.repeat(40),
    storage_key: 'preview.json',
    archive_key: 'archive.zip',
    skill_count: 1,
    expires_at: new Date(Date.now() + 60_000),
    consumed_at: new Date(),
  }
  const artifact = {
    source: 'acme/tools',
    sourceUrl: 'https://github.com/acme/tools',
    commit: 'a'.repeat(40),
    skills: [{
      skillId: 'acme/tools/review',
      slug: 'review',
      name: 'Review',
      description: 'Check code.',
      version: '1.0.0',
      license: 'MIT',
      path: 'skills/review',
      contentHash: 'b'.repeat(64),
      body: '# Review',
      type: 'prompt',
      files: [],
      scripts: [],
      audit: {
        status: 'pass',
        riskLevel: 'none',
        summary: '通过',
        findings: [],
      },
    }],
  }
  const sql = createSql(async (query) => {
    if (query.includes('from skill_import_previews')) return [previewRow]
    if (query.includes('from skill_installs')) return []
    return []
  })
  const storage = {
    async get() {
      return new TextEncoder().encode(JSON.stringify(artifact))
    },
  }
  const repository = new SkillRepository(sql as never, userId, storage as never)

  const first = await repository.createInstallPlan(
    'skp_1',
    ['acme/tools/review'],
  )
  const second = await repository.createInstallPlan(
    'skp_1',
    ['acme/tools/review'],
  )

  assert.equal(first.canInstall, true)
  assert.equal(second.canInstall, true)
  assert.notEqual(first.planId, second.planId)
})

function createSql(
  handler: (query: string) => Promise<unknown[]>,
  queries: string[] = [],
) {
  const transaction = createQuery(handler, queries)
  const sql = createQuery(handler, queries)
  sql.begin = async <T>(
    callback: (value: typeof transaction) => Promise<T>,
  ) => callback(transaction)
  return sql
}

function createQuery(
  handler: (query: string) => Promise<unknown[]>,
  queries: string[],
) {
  const query = (async (
    strings: TemplateStringsArray | unknown[],
    ...values: unknown[]
  ) => {
    if (!Array.isArray(strings) || !('raw' in strings)) return strings
    const text = strings.join('?')
    queries.push(text)
    return handler(text, values)
  }) as typeof querySql & {
    begin?: unknown
  }
  return query
}

const querySql = (async () => []) as unknown as (
  strings: TemplateStringsArray,
  ...values: unknown[]
) => Promise<unknown[]>
