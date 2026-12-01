import assert from 'node:assert/strict'
import test from 'node:test'
import { NodeExecutionError } from '@ai-reflow/core'
import { resolveMcpRequestHeaders } from '../../apps/worker/src/mcp-headers'

const env = {
  MCP_WEATHER_API_TOKEN: 'api-key-value',
} as NodeJS.ProcessEnv

test('worker uses X-API-Key for api-key MCP connections', async () => {
  const headers = await resolveMcpRequestHeaders(
    {
      slug: 'weather-api',
      headers: {},
      auth_type: 'api-key',
      credential_name: null,
    },
    env,
  )

  assert.equal(headers['X-API-Key'], 'api-key-value')
  assert.equal(headers.Authorization, undefined)
})

test('worker rejects plaintext custom MCP headers', async () => {
  await assert.rejects(
    resolveMcpRequestHeaders(
      {
        slug: 'weather-api',
        headers: { Authorization: 'Bearer plaintext-token' },
        auth_type: 'bearer',
        credential_name: null,
      },
      env,
    ),
    (error: unknown) =>
      error instanceof NodeExecutionError &&
      error.code === 'MCP_HEADER_SECRET_REQUIRED',
  )
})
