import assert from 'node:assert/strict'
import test from 'node:test'
import { BoundedCache } from '../../apps/worker/src/execution-cache'

test('bounded cache evicts the least recently used entry', () => {
  const cache = new BoundedCache<string, number>(2)

  cache.set('a', 1)
  cache.set('b', 2)
  assert.equal(cache.get('a'), 1)

  cache.set('c', 3)

  assert.equal(cache.size, 2)
  assert.equal(cache.get('a'), 1)
  assert.equal(cache.get('b'), undefined)
  assert.equal(cache.get('c'), 3)
})

test('bounded cache refreshes an existing key without growing', () => {
  const cache = new BoundedCache<string, number>(2)

  cache.set('a', 1)
  cache.set('b', 2)
  cache.set('a', 10)

  assert.equal(cache.size, 2)
  assert.equal(cache.get('a'), 10)
})
