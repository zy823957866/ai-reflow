import assert from 'node:assert/strict'
import test from 'node:test'
import { resolveSkillImportToken } from '../../apps/server/src/skill-import-auth'

test('skill import token prefers GITHUB_TOKEN from managed ENV secrets', async () => {
  const lookups: string[] = []
  const token = await resolveSkillImportToken(
    null as never,
    'user-1',
    {
      environment: {
        GITHUB_TOKEN: 'env-github',
        GH_TOKEN: 'env-gh',
      },
      readEnvSecret: async (_sql, _userId, key) => {
        lookups.push(key)
        return key === 'GITHUB_TOKEN' ? 'db-github' : 'db-gh'
      },
    },
  )

  assert.equal(token, 'db-github')
  assert.deepEqual(lookups, ['GITHUB_TOKEN'])
})

test('skill import token falls back to GH_TOKEN from managed ENV secrets', async () => {
  const lookups: string[] = []
  const token = await resolveSkillImportToken(
    null as never,
    'user-1',
    {
      environment: {},
      readEnvSecret: async (_sql, _userId, key) => {
        lookups.push(key)
        return key === 'GH_TOKEN' ? 'db-gh' : null
      },
    },
  )

  assert.equal(token, 'db-gh')
  assert.deepEqual(lookups, ['GITHUB_TOKEN', 'GH_TOKEN'])
})

test('skill import token falls back to process environment variables', async () => {
  const token = await resolveSkillImportToken(
    null as never,
    'user-1',
    {
      environment: {
        GITHUB_TOKEN: ' ',
        GH_TOKEN: 'env-gh',
      },
      readEnvSecret: async () => null,
    },
  )

  assert.equal(token, 'env-gh')
})
