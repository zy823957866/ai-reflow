import assert from 'node:assert/strict'
import test from 'node:test'
import { createDatabase } from '@ai-reflow/platform'

test('database pool size can be configured by the worker', async () => {
  const database = createDatabase(
    'postgresql://postgres:postgres@127.0.0.1:5432/reflow',
    33,
  )
  const options = (
    database.sql as unknown as { options: { max: number } }
  ).options

  assert.equal(options.max, 33)
  await database.sql.end()
})
