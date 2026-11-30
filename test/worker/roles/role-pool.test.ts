import assert from 'node:assert/strict'
import test from 'node:test'
import {
  nextPollDelay,
  runRolePool,
} from '../../../apps/worker/src/roles/role-pool'

test('role pool honors concurrency and drains active jobs after abort', async () => {
  const controller = new AbortController()
  let next = 1
  let active = 0
  let maxActive = 0
  let completed = 0

  await runRolePool({
    concurrency: 2,
    pollIntervalMs: 5,
    signal: controller.signal,
    async claim() {
      return next <= 4 ? { id: next++ } : null
    },
    async execute() {
      active += 1
      maxActive = Math.max(maxActive, active)
      await new Promise((resolve) => setTimeout(resolve, 10))
      active -= 1
      completed += 1
      if (completed === 4) controller.abort()
    },
  })

  assert.equal(maxActive, 2)
  assert.equal(completed, 4)
})

test('idle poll delay grows exponentially, caps, and applies jitter', () => {
  const options = {
    pollIntervalMs: 350,
    maxPollIntervalMs: 5_000,
    jitterRatio: 0.2,
    random: () => 0.5,
  }

  assert.equal(nextPollDelay(350, options), 700)
  assert.equal(nextPollDelay(700, options), 1_400)
  assert.equal(nextPollDelay(2_800, options), 5_000)
  assert.equal(nextPollDelay(5_000, options), 5_000)
  assert.equal(
    nextPollDelay(350, { ...options, random: () => 1 }),
    840,
  )
  assert.equal(
    nextPollDelay(350, { ...options, random: () => 0 }),
    560,
  )
})

test('role pool backs off while idle and resets after claiming a job', async () => {
  const controller = new AbortController()
  const sleeps: number[] = []
  let claims = 0

  await runRolePool({
    concurrency: 1,
    pollIntervalMs: 350,
    maxPollIntervalMs: 5_000,
    jitterRatio: 0,
    random: () => 0.5,
    fastPollers: 0,
    signal: controller.signal,
    async sleep(milliseconds) {
      sleeps.push(milliseconds)
    },
    async claim() {
      claims += 1
      return claims === 4 ? { id: 1 } : null
    },
    async execute() {
      controller.abort()
    },
  })

  assert.deepEqual(sleeps, [350, 700, 1_400])
})

test('role pool keeps one fast poller while other loops back off', async () => {
  const controller = new AbortController()
  const sleeps: number[] = []

  await runRolePool({
    concurrency: 2,
    pollIntervalMs: 100,
    maxPollIntervalMs: 5_000,
    jitterRatio: 0,
    random: () => 0.5,
    signal: controller.signal,
    async sleep(milliseconds) {
      sleeps.push(milliseconds)
      if (sleeps.length >= 4) controller.abort()
    },
    async claim() {
      return null
    },
    async execute() {},
  })

  assert.ok(sleeps.filter((delay) => delay === 100).length >= 2)
  assert.ok(sleeps.some((delay) => delay > 100))
})
