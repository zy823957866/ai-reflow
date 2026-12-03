import assert from 'node:assert/strict'
import test from 'node:test'
import {
  skillRuntimeAvailability,
  skillRuntimeStatusLabel,
} from '../../apps/web/src/pages/skills/runtime'

test('prompt-only skills are selectable without a local runner', () => {
  const availability = skillRuntimeAvailability({})

  assert.equal(availability.available, true)
  assert.equal(availability.status, 'prompt_only')
  assert.equal(availability.label, '无需本机执行')
})

test('ready local skills expose an executable runtime state', () => {
  const availability = skillRuntimeAvailability({
    runtime: { bins: ['browser-use'], installs: [] },
    runtimeStatus: {
      status: 'ready',
      missingBins: [],
      runnerOnline: true,
      runnerId: 'lrn_1',
      grantId: 'srg_1',
    },
  })

  assert.equal(availability.available, true)
  assert.equal(availability.status, 'ready')
  assert.equal(availability.label, '本机可执行')
})

test('offline, missing, unlicensed and unsupported runtimes explain why selection is blocked', () => {
  const runtime = { bins: ['browser-use'], installs: [] }
  const cases = [
    {
      status: 'runner_offline' as const,
      online: false,
      missingBins: ['browser-use'],
      label: 'Runner 未连接',
      reason: /Runner/,
    },
    {
      status: 'missing_bin' as const,
      online: true,
      missingBins: ['browser-use'],
      label: '缺少本机依赖',
      reason: /browser-use/,
    },
    {
      status: 'grant_required' as const,
      online: true,
      missingBins: [],
      label: '等待授权',
      reason: /授权/,
    },
    {
      status: 'unsupported' as const,
      online: true,
      missingBins: [],
      label: '依赖不受支持',
      reason: /支持/,
    },
  ]

  for (const item of cases) {
    const availability = skillRuntimeAvailability({
      runtime,
      runtimeStatus: {
        status: item.status,
        missingBins: item.missingBins,
        runnerOnline: item.online,
      },
    })
    assert.equal(availability.available, false)
    assert.equal(availability.label, item.label)
    assert.match(availability.reason, item.reason)
  }
})

test('local requirements without a runtime status fail closed as unknown', () => {
  const availability = skillRuntimeAvailability({
    runtime: { bins: ['browser-use'], installs: [] },
  })

  assert.equal(availability.available, false)
  assert.equal(availability.status, 'unknown')
  assert.equal(skillRuntimeStatusLabel('unknown'), '运行时状态未知')
  assert.match(availability.reason, /刷新/)
})
