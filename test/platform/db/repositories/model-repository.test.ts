import assert from 'node:assert/strict'
import test from 'node:test'
import { AppError } from '@ai-reflow/core'

test('model removal rejects active agent and conversation references', async () => {
  const { ModelRepository } = await import(
    '../../../../packages/platform/src/db/repositories/model-repository'
  )
  let began = 0
  const sql = Object.assign(
    (strings: TemplateStringsArray) => {
      const query = strings.join('?')
      if (query.includes('from model_connections m')) {
        return [{
          id: '018f0000-0000-7000-8000-000000000001',
          public_id: 'mc_old',
          user_id: '018f0000-0000-7000-8000-000000000002',
          credential_id: null,
          credential_metadata: null,
        }]
      }
      if (query.includes('as versions')) {
        return [{
          versions: 0,
          drafts: 0,
          agents: 1,
          conversations: 1,
        }]
      }
      return []
    },
    {
      async begin() {
        began += 1
        throw new Error('referenced model connections must not be deleted')
      },
    },
  )
  const repository = new ModelRepository(
    sql as never,
    '018f0000-0000-7000-8000-000000000002',
  )

  await assert.rejects(
    repository.remove('mc_old'),
    (error: unknown) =>
      error instanceof AppError &&
      error.code === 'MODEL_IN_USE' &&
      error.status === 409 &&
      error.details?.agents === 1 &&
      error.details?.conversations === 1,
  )
  assert.equal(began, 0)
})
