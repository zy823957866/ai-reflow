import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import {
  buildMcpEndpoint,
  buildWorkflowRunsEndpoint,
  endpointHost,
  resolveApiOrigin,
} from '../../apps/web/src/utils/publicEndpoint'

test('resolveApiOrigin prefers a configured origin and strips trailing slashes', () => {
  const origin = resolveApiOrigin({
    configuredOrigin: ' https://api.example.com/ ',
    pageOrigin: 'https://app.example.com',
    isDev: false,
  })

  assert.equal(origin, 'https://api.example.com')
})

test('resolveApiOrigin falls back to the page origin in production', () => {
  const origin = resolveApiOrigin({
    pageOrigin: 'https://app.example.com',
    isDev: false,
  })

  assert.equal(origin, 'https://app.example.com')
})

test('resolveApiOrigin falls back to the local API port during development', () => {
  const origin = resolveApiOrigin({
    pageOrigin: 'http://127.0.0.1:5173',
    isDev: true,
  })

  assert.equal(origin, 'http://127.0.0.1:8787')
})

test('buildMcpEndpoint points at the resolved API origin', () => {
  assert.equal(
    buildMcpEndpoint('https://api.example.com/'),
    'https://api.example.com/mcp',
  )
})

test('buildWorkflowRunsEndpoint keeps the workflow id in the path', () => {
  assert.equal(
    buildWorkflowRunsEndpoint('https://api.example.com', 'workflow-1'),
    'https://api.example.com/api/workflows/workflow-1/runs',
  )
})

test('endpointHost exposes only the host and port', () => {
  assert.equal(endpointHost('https://api.example.com:9443/mcp'), 'api.example.com:9443')
})

const mcpPageSource = readFileSync(
  new URL('../../apps/web/src/pages/McpPage.vue', import.meta.url),
  'utf8',
)
const trialPageSource = readFileSync(
  new URL('../../apps/web/src/pages/TrialPage.vue', import.meta.url),
  'utf8',
)

test('pages resolve the public endpoint instead of hardcoding loopback', () => {
  assert.doesNotMatch(mcpPageSource, /127\.0\.0\.1:8787/)
  assert.doesNotMatch(trialPageSource, /127\.0\.0\.1:8787/)
  assert.match(mcpPageSource, /resolveRuntimeApiOrigin/)
  assert.match(trialPageSource, /resolveRuntimeApiOrigin/)
})
