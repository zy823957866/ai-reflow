import assert from 'node:assert/strict'
import test from 'node:test'
import { parsePluginSnapshotText } from '../../apps/web/src/pages/plugins/snapshot.ts'

test('plugin snapshot rejects invalid JSON with a localized message', () => {
  assert.throws(
    () => parsePluginSnapshotText('abc'),
    /插件快照不是合法 JSON/,
  )
})

test('plugin snapshot rejects empty and non-object values', () => {
  assert.throws(
    () => parsePluginSnapshotText('  '),
    /请粘贴插件 JSON 快照/,
  )
  assert.throws(
    () => parsePluginSnapshotText('[]'),
    /插件快照必须是 JSON 对象/,
  )
  assert.throws(
    () => parsePluginSnapshotText('null'),
    /插件快照必须是 JSON 对象/,
  )
})

test('plugin snapshot accepts a JSON object', () => {
  assert.deepEqual(
    parsePluginSnapshotText('{"id":"plugin_example"}'),
    { id: 'plugin_example' },
  )
})
