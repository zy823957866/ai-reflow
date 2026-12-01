import assert from 'node:assert/strict'
import test from 'node:test'
import { connectionMatchesMarketEntry } from '../../apps/web/src/pages/mcp/utils'

const entry = {
  id: 'curated_context7',
  internalId: '01a2312d-751f-705c-ab39-f7e8fc622213',
}

test('market connection matching accepts internal and public entry ids', () => {
  assert.equal(connectionMatchesMarketEntry(entry, entry.internalId), true)
  assert.equal(connectionMatchesMarketEntry(entry, entry.id), true)
  assert.equal(connectionMatchesMarketEntry(entry, 'other-entry'), false)
  assert.equal(connectionMatchesMarketEntry(entry, undefined), false)
})
