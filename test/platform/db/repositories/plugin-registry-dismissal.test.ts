import assert from 'node:assert/strict'
import test from 'node:test'
import { PluginRepository } from '@ai-reflow/platform'

const userId = '018f0000-0000-7000-8000-000000000001'

test('plugin card deletion dismisses the registry entry for the current user', async () => {
  const queries: string[] = []
  const repository = createRepository(queries, [])

  const result = await repository.dismissEntry('plugin_demo')

  assert.deepEqual(result, { deleted: true })
  assert.ok(queries.some((query) =>
    query.includes('insert into plugin_registry_dismissals')))
  assert.equal(
    queries.some((query) => query.includes('insert into plugin_audit_events')),
    false,
  )
})

test('plugin card deletion uninstalls an active install before dismissal', async () => {
  const queries: string[] = []
  const repository = createRepository(queries, [{
    id: 'install-internal',
    affected_workflows: ['workflow-1'],
  }])

  await repository.dismissEntry('plugin_demo')

  assert.ok(queries.some((query) =>
    query.includes('update plugin_installs')
    && query.includes('uninstalled_at = now()')))
  assert.ok(queries.some((query) =>
    query.includes('insert into plugin_audit_events')))
  assert.ok(queries.some((query) =>
    query.includes('insert into plugin_registry_dismissals')))
})

function createRepository(
  queries: string[],
  installRows: Array<{
    id: string
    affected_workflows: string[]
  }>,
) {
  const transaction = Object.assign(
    (strings: TemplateStringsArray) => {
      const query = strings.join('?')
      queries.push(query)
      if (query.includes('from plugin_installs')) {
        return Promise.resolve(installRows)
      }
      return Promise.resolve([])
    },
    {},
  )
  const sql = Object.assign(
    (strings: TemplateStringsArray) => {
      const query = strings.join('?')
      queries.push(query)
      if (query.includes('from registry_entries')) {
        return Promise.resolve([{
          id: 'plugin_demo',
          name: '示例插件',
          publisher: '示例团队',
          summary: '示例说明',
          visibility: 'community',
          verified: false,
          metadata: {},
          updated_at: new Date(),
        }])
      }
      return Promise.resolve([])
    },
    {
      async begin<T>(
        callback: (value: typeof transaction) => Promise<T>,
      ) {
        return callback(transaction)
      },
    },
  )
  return new PluginRepository(sql as never, userId)
}
