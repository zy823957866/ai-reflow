import assert from 'node:assert/strict'
import test from 'node:test'
import {
  marketRemoteCountLabel,
  marketVersionLabel,
} from '../../apps/web/src/pages/mcp/utils'

test('market version labels do not render vlatest', () => {
  assert.equal(marketVersionLabel('latest'), '最新版本')
  assert.equal(marketVersionLabel(undefined), '最新版本')
  assert.equal(marketVersionLabel('1.2.3'), 'v1.2.3')
})

test('version history explains curated templates without remote entries', () => {
  assert.equal(marketRemoteCountLabel(0, true), '目录模板配置')
  assert.equal(marketRemoteCountLabel(2, false), '2 个远程配置')
  assert.equal(marketRemoteCountLabel(0, false), '暂无远程配置')
})
