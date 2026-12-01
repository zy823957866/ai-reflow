import assert from 'node:assert/strict'
import test from 'node:test'
import { ToolExecutor } from '@ai-reflow/capabilities'
import type { NodeExecutionContext } from '@ai-reflow/core'

test('HTTP tool resolves secret:// in url, headers and body', async (t) => {
  const original = globalThis.fetch
  t.after(() => {
    globalThis.fetch = original
  })
  let captured: { url: string; init: RequestInit } | undefined
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    captured = { url: String(input), init: init ?? {} }
    return new Response(JSON.stringify({ ok: true }), {
      status: 200,
      headers: { 'content-type': 'application/json' },
    })
  }) as typeof fetch

  const executor = new ToolExecutor()
  const result = await executor.execute(
    createContext({
      TARGET_URL: 'https://api.example.com/hook',
      API_TOKEN: 'sk-test',
      BODY_VALUE: 'resolved-body',
    }),
    'tool_1',
    {
      kind: 'http',
      method: 'POST',
      url: 'https://api.example.com/hook?key=secret://env/API_TOKEN',
      headers: { Authorization: 'Bearer secret://env/API_TOKEN' },
      body: { value: 'prefix-secret://env/BODY_VALUE suffix' },
    },
  )

  assert.equal(captured?.url, 'https://api.example.com/hook?key=sk-test')
  assert.equal(
    (captured?.init.headers as Record<string, string>).Authorization,
    'Bearer sk-test',
  )
  assert.deepEqual(JSON.parse(String(captured?.init.body)), {
    value: 'prefix-resolved-body suffix',
  })
  assert.deepEqual(result.output.result, { ok: true })
})

test('HTTP tool resolves inline and whole secret references before request', async (t) => {
  const original = globalThis.fetch
  t.after(() => {
    globalThis.fetch = original
  })
  let captured: { url: string; init: RequestInit } | undefined
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    captured = { url: String(input), init: init ?? {} }
    return new Response(JSON.stringify({ ok: true }), {
      status: 200,
      headers: { 'content-type': 'application/json' },
    })
  }) as typeof fetch

  const executor = new ToolExecutor()
  await executor.execute(
    createContext({
      TARGET_URL: 'https://api.example.com/hook',
      API_TOKEN: 'sk-test',
      BODY_VALUE: 'resolved-body',
    }),
    'tool_1',
    {
      kind: 'http',
      method: 'POST',
      url: 'https://api.example.com/hook?key=secret://env/API_TOKEN',
      headers: {
        Authorization: 'secret://env/API_TOKEN',
        'X-Inline': 'Token secret://env/API_TOKEN',
      },
      body: { value: 'prefix-secret://env/BODY_VALUE suffix' },
    },
  )

  assert.equal(
    captured?.url,
    'https://api.example.com/hook?key=sk-test',
  )
  assert.equal(
    (captured?.init.headers as Record<string, string>).Authorization,
    'Bearer sk-test',
  )
  assert.equal(
    (captured?.init.headers as Record<string, string>)['X-Inline'],
    'Token sk-test',
  )
  assert.deepEqual(JSON.parse(String(captured?.init.body)), {
    value: 'prefix-resolved-body suffix',
  })
})

test('HTTP tool rejects private hosts unless explicitly allowed', async (t) => {
  const original = globalThis.fetch
  const previous = process.env.AI_REFLOW_ALLOW_PRIVATE
  t.after(() => {
    globalThis.fetch = original
    if (previous === undefined) delete process.env.AI_REFLOW_ALLOW_PRIVATE
    else process.env.AI_REFLOW_ALLOW_PRIVATE = previous
  })
  delete process.env.AI_REFLOW_ALLOW_PRIVATE

  const executor = new ToolExecutor()
  await assert.rejects(
    executor.execute(createContext({}), 'tool_1', {
      kind: 'http',
      url: 'http://127.0.0.1:8790/healthz',
    }),
    (error: unknown) =>
      error instanceof Error && error.name === 'NodeExecutionError' &&
      (error as { code?: string }).code === 'HTTP_PRIVATE_HOST_BLOCKED',
  )

  globalThis.fetch = (async () =>
    new Response(JSON.stringify({ status: 'ok' }), {
      status: 200,
      headers: { 'content-type': 'application/json' },
    })) as typeof fetch
  process.env.AI_REFLOW_ALLOW_PRIVATE = 'true'

  const result = await executor.execute(createContext({}), 'tool_2', {
    kind: 'http',
    url: 'http://127.0.0.1:8790/healthz',
  })
  assert.deepEqual(result.output.result, { status: 'ok' })
})

test('HTTP tool requires a secret resolver for secret:// references', async () => {
  const executor = new ToolExecutor()
  await assert.rejects(
    executor.execute(createContext(undefined), 'tool_1', {
      kind: 'http',
      url: 'secret://env/TARGET_URL',
    }),
    (error: unknown) =>
      error instanceof Error &&
      (error as { code?: string }).code === 'SECRET_SOURCE_UNSUPPORTED',
  )
})

test('plugin tool delegates to the installed method service', async () => {
  const executor = new ToolExecutor()
  const context = createContext(undefined)
  let captured: Record<string, unknown> | undefined
  context.services = {
    plugins: {
      async call(input) {
        captured = input as unknown as Record<string, unknown>
        return {
          result: {
            city: '北京市',
            weather: '晴',
          },
          source: 'plugin_amap_weather',
          protocol: 'http',
        }
      },
    },
  }

  const result = await executor.execute(context, 'tool_plugin', {
    kind: 'plugin',
    entryId: 'plugin_amap_weather',
    methodId: 'weather_live',
    arguments: { adcode: '110000' },
  })

  assert.equal(captured?.entryId, 'plugin_amap_weather')
  assert.equal(captured?.methodId, 'weather_live')
  assert.deepEqual(captured?.arguments, { adcode: '110000' })
  assert.deepEqual(result.output, {
    result: {
      city: '北京市',
      weather: '晴',
    },
    structuredContent: {
      city: '北京市',
      weather: '晴',
    },
    isError: false,
    kind: 'plugin',
    source: 'plugin_amap_weather',
    methodId: 'weather_live',
    protocol: 'http',
  })
})

function createContext(env: Record<string, string> | undefined): NodeExecutionContext {
  return {
    runId: 'run_01',
    userId: '00000000-0000-7000-8000-000000000001',
    workflowId: 'wf_01',
    runKind: 'preview',
    trigger: 'manual_preview',
    input: {},
    variables: {},
    outputs: {},
    signal: new AbortController().signal,
    async emit() {},
    services: env
      ? {
          secrets: {
            async resolve(ref: string) {
              const name = ref.replace('secret://env/', '')
              const value = env[name]
              if (!value) throw new Error(`missing ${name}`)
              return value
            },
          },
        }
      : undefined,
  }
}
