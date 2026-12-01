import assert from 'node:assert/strict'
import test from 'node:test'
import { AppError, type PluginSnapshotImport } from '@ai-reflow/core'
import { PluginRepository } from '@ai-reflow/platform'

const userId = '018f0000-0000-7000-8000-000000000001'

test('plugin snapshot import writes an immutable registry version once', async () => {
  const queries: string[] = []
  const repository = createRepository(queries, [])
  const result = await repository.importSnapshot(snapshot())

  assert.equal(result.status, 'created')
  assert.equal(result.entry.id, 'plugin_demo')
  assert.equal(result.version.version, '1.0.0')
  assert.ok(queries.some((query) => query.includes('insert into registry_entries')))
  assert.ok(queries.some((query) => query.includes('insert into registry_versions')))
})

test('plugin snapshot import is idempotent for the same checksum', async () => {
  const queries: string[] = []
  const repository = createRepository(
    queries,
    [{ checksum: snapshot().checksum }],
  )
  const result = await repository.importSnapshot(snapshot())

  assert.equal(result.status, 'unchanged')
  assert.equal(
    queries.some((query) => query.includes('insert into registry_versions')),
    false,
  )
})

test('plugin snapshot import refuses to overwrite a published version', async () => {
  const repository = createRepository(
    [],
    [{ checksum: 'sha256:different' }],
  )

  await assert.rejects(
    repository.importSnapshot(snapshot()),
    (error: unknown) =>
      error instanceof AppError &&
      error.code === 'PLUGIN_VERSION_IMMUTABLE' &&
      error.status === 409,
  )
})

function createRepository(
  queries: string[],
  versionRows: Array<{ checksum: string }>,
) {
  const transaction = Object.assign(
    (strings: TemplateStringsArray) => {
      const query = strings.join('?')
      queries.push(query)
      if (query.includes('select kind')) return Promise.resolve([])
      if (query.includes('select checksum')) {
        return Promise.resolve(versionRows)
      }
      return Promise.resolve([])
    },
    {},
  )
  const sql = {
    async begin<T>(
      callback: (value: typeof transaction) => Promise<T>,
    ) {
      return callback(transaction)
    },
  }
  const repository = new PluginRepository(sql as never, userId)
  Object.assign(repository, {
    async getEntry() {
      return { id: 'plugin_demo' }
    },
    async getVersion() {
      return { version: '1.0.0' }
    },
  })
  return repository
}

function snapshot(): PluginSnapshotImport {
  return {
    entry: {
      id: 'plugin_demo',
      name: '示例插件',
      publisher: '示例团队',
      summary: '示例说明',
      description: '示例说明',
      category: '实用工具',
      icon: 'plug',
      accent: 'sky',
      capabilities: [],
    },
    version: '1.0.0',
    license: 'MIT',
    manifest: { methods: [] },
    checksum: `sha256:${'a'.repeat(64)}`,
  }
}
