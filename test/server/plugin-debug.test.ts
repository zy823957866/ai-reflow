import assert from 'node:assert/strict'
import test from 'node:test'
import { pluginMethodDebugSchema } from '../../apps/server/src/plugin-debug'

test('plugin debug body accepts method arguments', () => {
  assert.deepEqual(
    pluginMethodDebugSchema.parse({ arguments: { adcode: '110000' } }),
    { arguments: { adcode: '110000' } },
  )
  assert.deepEqual(pluginMethodDebugSchema.parse({}), {})
})

test('plugin debug body rejects execution or credential overrides', () => {
  assert.equal(
    pluginMethodDebugSchema.safeParse({ arguments: {}, credentials: {} })
      .success,
    false,
  )
  assert.equal(
    pluginMethodDebugSchema.safeParse({ arguments: {}, url: 'https://x' })
      .success,
    false,
  )
})
