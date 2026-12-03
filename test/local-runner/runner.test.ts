import assert from 'node:assert/strict'
import { mkdtemp } from 'node:fs/promises'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import type { LocalRunnerCapabilities } from '@ai-reflow/core'
import { startRunner } from '../../apps/local-runner/src/runner'

test('runner reports installed declared bins before any grant', async () => {
  const heartbeats: LocalRunnerCapabilities[] = []
  let resolveHeartbeats: () => void = () => undefined
  const heartbeatsSeen = new Promise<void>((resolve) => {
    resolveHeartbeats = resolve
  })
  const server = createServer((request, response) => {
    let body = ''
    request.on('data', (chunk) => {
      body += String(chunk)
    })
    request.on('end', () => {
      response.setHeader('content-type', 'application/json')
      if (request.url?.endsWith('/local-runner/heartbeat')) {
        const payload = JSON.parse(body) as {
          capabilities: LocalRunnerCapabilities
        }
        heartbeats.push(payload.capabilities)
        if (heartbeats.length >= 2) resolveHeartbeats()
        response.end(JSON.stringify({
          allowedBins: [],
          declaredBins: ['node'],
        }))
        return
      }
      if (request.url?.endsWith('/local-runner/jobs/claim')) {
        response.end(JSON.stringify({ job: null }))
        return
      }
      response.statusCode = 404
      response.end(JSON.stringify({ error: { code: 'NOT_FOUND' } }))
    })
  })
  await new Promise<void>((resolve) => {
    server.listen(0, '127.0.0.1', resolve)
  })
  const address = server.address()
  assert.ok(address && typeof address === 'object')
  const controller = new AbortController()
  const run = startRunner({
    apiUrl: `http://127.0.0.1:${address.port}`,
    runnerId: 'lrn_test',
    token: `lr_${'a'.repeat(30)}`,
    name: 'test',
    workspace: await mkdtemp(join(tmpdir(), 'ai-reflow-runner-')),
  }, {
    signal: controller.signal,
    pollIntervalMs: 10,
    logger: () => undefined,
  })

  await heartbeatsSeen
  controller.abort()
  await run
  await new Promise<void>((resolve) => server.close(() => resolve()))

  assert.deepEqual(heartbeats[0]?.bins, [])
  assert.deepEqual(heartbeats.at(-1)?.bins, ['node'])
})
