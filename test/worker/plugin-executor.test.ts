import assert from 'node:assert/strict'
import test from 'node:test'
import {
  normalizePluginMethods,
  type PluginMethodDefinition,
} from '@ai-reflow/core'
import { executePluginMethod } from '../../packages/platform/src/plugin-executor'

const AMAP_EXECUTION = {
  protocol: 'http' as const,
  adapter: 'amap-weather',
  method: 'GET',
  url: 'https://restapi.amap.com/v3/weather/weatherInfo',
  query: {
    key: '{{ credentials.AMAP_WEB_KEY }}',
    city: '{{ arguments.adcode }}',
    extensions: 'base',
  },
  outputMode: 'live',
}

function amapMethod(
  overrides: Record<string, unknown> = {},
): PluginMethodDefinition {
  return normalizePluginMethods({
    methods: [
      {
        id: 'weather_live',
        title: '实时天气',
        inputSchema: {
          type: 'object',
          required: ['adcode'],
          properties: {
            adcode: { type: 'string' },
          },
        },
        execution: {
          ...AMAP_EXECUTION,
          ...overrides,
        },
      },
    ],
  })[0]!
}

test('amap live weather is normalized into a stable output contract', async () => {
  let requestedUrl = ''
  const result = await executePluginMethod({
    method: amapMethod(),
    arguments: { adcode: '110000' },
    credentials: { AMAP_WEB_KEY: 'secret-value' },
    allowedHosts: ['restapi.amap.com'],
    fetchImpl: async (url) => {
      requestedUrl = String(url)
      return new Response(JSON.stringify({
        status: '1',
        info: 'OK',
        infocode: '10000',
        lives: [{
          province: '北京',
          city: '北京市',
          adcode: '110000',
          weather: '晴',
          temperature: '8',
          winddirection: '西北',
          windpower: '3',
          humidity: '32',
          reporttime: '2026-11-30 10:00:00',
        }],
      }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      })
    },
  })

  const url = new URL(requestedUrl)
  assert.equal(url.hostname, 'restapi.amap.com')
  assert.equal(url.searchParams.get('key'), 'secret-value')
  assert.equal(url.searchParams.get('city'), '110000')
  assert.equal(url.searchParams.get('extensions'), 'base')
  assert.deepEqual(result, {
    city: '北京市',
    province: '北京',
    adcode: '110000',
    weather: '晴',
    temperature: '8',
    windDirection: '西北',
    windPower: '3',
    humidity: '32',
    reportTime: '2026-11-30 10:00:00',
    source: 'amap',
  })
})

test('amap forecast is normalized into date ordered days', async () => {
  const result = await executePluginMethod({
    method: amapMethod({
      query: {
        key: '{{ credentials.AMAP_WEB_KEY }}',
        city: '{{ arguments.adcode }}',
        extensions: 'all',
      },
      outputMode: 'forecast',
    }),
    arguments: { adcode: '110000' },
    credentials: { AMAP_WEB_KEY: 'secret-value' },
    allowedHosts: ['restapi.amap.com'],
    fetchImpl: async () => new Response(JSON.stringify({
      status: '1',
      forecasts: [{
        province: '北京',
        city: '北京市',
        adcode: '110000',
        reporttime: '2026-11-30 10:00:00',
        casts: [{
          date: '2026-11-30',
          dayweather: '晴',
          nightweather: '多云',
          daytemp: '8',
          nighttemp: '-2',
          daywind: '西北',
          nightwind: '北',
          daypower: '3',
          nightpower: '2',
        }],
      }],
    }), {
      status: 200,
      headers: { 'content-type': 'application/json' },
    }),
  })

  assert.deepEqual(result, {
    city: '北京市',
    province: '北京',
    adcode: '110000',
    reportTime: '2026-11-30 10:00:00',
    days: [{
      date: '2026-11-30',
      dayWeather: '晴',
      nightWeather: '多云',
      dayTemp: '8',
      nightTemp: '-2',
      dayWind: '西北',
      nightWind: '北',
      dayPower: '3',
      nightPower: '2',
    }],
    source: 'amap',
  })
})

test('plugin HTTP execution enforces host allowlist before fetching', async () => {
  let called = false
  await assert.rejects(
    executePluginMethod({
      method: amapMethod({ url: 'https://evil.example.com/weather' }),
      arguments: { adcode: '110000' },
      credentials: { AMAP_WEB_KEY: 'secret-value' },
      allowedHosts: ['restapi.amap.com'],
      fetchImpl: async () => {
        called = true
        return new Response('{}')
      },
    }),
    (error: unknown) => {
      assert.equal((error as { code?: string }).code, 'PLUGIN_HOST_NOT_ALLOWED')
      return true
    },
  )
  assert.equal(called, false)
})

test('required plugin method arguments fail with a stable code', async () => {
  await assert.rejects(
    executePluginMethod({
      method: amapMethod(),
      arguments: {},
      credentials: { AMAP_WEB_KEY: 'secret-value' },
      allowedHosts: ['restapi.amap.com'],
      fetchImpl: async () => new Response('{}'),
    }),
    (error: unknown) => {
      assert.equal((error as { code?: string }).code, 'PLUGIN_ARGUMENT_REQUIRED')
      return true
    },
  )
})

test('optional query parameters are omitted instead of failing the request', async () => {
  let requestedUrl = ''
  await executePluginMethod({
    method: amapMethod({
      query: {
        key: '{{ credentials.AMAP_WEB_KEY }}',
        city: '{{ arguments.adcode }}',
        extensions: '{{ arguments.extensions }}',
      },
    }),
    arguments: { adcode: '110000' },
    credentials: { AMAP_WEB_KEY: 'secret-value' },
    allowedHosts: ['restapi.amap.com'],
    fetchImpl: async (url) => {
      requestedUrl = String(url)
      return new Response(JSON.stringify({
        status: '1',
        lives: [{ city: '北京市' }],
      }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      })
    },
  })

  const url = new URL(requestedUrl)
  assert.equal(url.searchParams.get('city'), '110000')
  assert.equal(url.searchParams.has('extensions'), false)
})

test('amap business errors do not expose the API key', async () => {
  await assert.rejects(
    executePluginMethod({
      method: amapMethod(),
      arguments: { adcode: '110000' },
      credentials: { AMAP_WEB_KEY: 'secret-value' },
      allowedHosts: ['restapi.amap.com'],
      fetchImpl: async () => new Response(JSON.stringify({
        status: '0',
        info: 'INVALID_USER_KEY',
        infocode: '10001',
      }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      }),
    }),
    (error: unknown) => {
      const detail = error as { code?: string; message?: string }
      assert.equal(detail.code, 'AMAP_WEATHER_ERROR')
      assert.equal(detail.message?.includes('secret-value'), false)
      return true
    },
  )
})

test('amap platform mismatch explains that a Web service key is required', async () => {
  await assert.rejects(
    executePluginMethod({
      method: amapMethod(),
      arguments: { adcode: '110000' },
      credentials: { AMAP_WEB_KEY: 'web-client-key' },
      allowedHosts: ['restapi.amap.com'],
      fetchImpl: async () => new Response(JSON.stringify({
        status: '0',
        info: 'USERKEY_PLAT_NOMATCH',
        infocode: '10009',
      }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      }),
    }),
    (error: unknown) => {
      const detail = error as { code?: string; message?: string }
      assert.equal(detail.code, 'AMAP_KEY_PLATFORM_MISMATCH')
      assert.match(detail.message ?? '', /Web服务/)
      return true
    },
  )
})

test('plugin HTTP execution resolves inline credential templates', async () => {
  let captured: { url: string; headers: HeadersInit | undefined } | undefined
  await executePluginMethod({
    method: amapMethod({
      url: 'https://restapi.amap.com/v3/weather/weatherInfo?key={{ credentials.AMAP_WEB_KEY }}',
      query: {
        city: '{{ arguments.adcode }}',
        extensions: 'base',
      },
      headers: {
        Authorization: 'Bearer {{ credentials.AMAP_WEB_KEY }}',
      },
    }),
    arguments: { adcode: '110000' },
    credentials: { AMAP_WEB_KEY: 'secret-value' },
    allowedHosts: ['restapi.amap.com'],
    fetchImpl: async (url, init) => {
      captured = { url: String(url), headers: init?.headers }
      return new Response(JSON.stringify({
        status: '1',
        lives: [{ city: '北京市' }],
      }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      })
    },
  })

  const url = new URL(captured!.url)
  assert.equal(url.searchParams.get('key'), 'secret-value')
  assert.equal(
    new Headers(captured!.headers).get('authorization'),
    'Bearer secret-value',
  )
})

test('plugin HTTP execution rejects private hosts even when allowlisted', async () => {
  let called = false
  await assert.rejects(
    executePluginMethod({
      method: amapMethod({
        url: 'http://127.0.0.1:8790/weather',
      }),
      arguments: { adcode: '110000' },
      credentials: { AMAP_WEB_KEY: 'secret-value' },
      allowedHosts: ['127.0.0.1'],
      fetchImpl: async () => {
        called = true
        return new Response('{}')
      },
    }),
    (error: unknown) => {
      assert.equal(
        (error as { code?: string }).code,
        'PLUGIN_PRIVATE_HOST_BLOCKED',
      )
      return true
    },
  )
  assert.equal(called, false)
})

test('plugin HTTP execution rejects hostnames resolving to private addresses', async () => {
  let called = false
  await assert.rejects(
    executePluginMethod({
      method: amapMethod({
        url: 'https://internal.example/weather',
      }),
      arguments: { adcode: '110000' },
      credentials: { AMAP_WEB_KEY: 'secret-value' },
      allowedHosts: ['internal.example'],
      lookupImpl: async () => [{ address: '10.0.0.8', family: 4 }],
      fetchImpl: async () => {
        called = true
        return new Response('{}')
      },
    }),
    (error: unknown) => {
      assert.equal(
        (error as { code?: string }).code,
        'PLUGIN_PRIVATE_HOST_BLOCKED',
      )
      return true
    },
  )
  assert.equal(called, false)
})

test('plugin HTTP execution enforces its own timeout', async (t) => {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(new Error('outer timeout')), 200)
  t.after(() => clearTimeout(timer))
  await assert.rejects(
    executePluginMethod({
      method: amapMethod(),
      arguments: { adcode: '110000' },
      credentials: { AMAP_WEB_KEY: 'secret-value' },
      allowedHosts: ['restapi.amap.com'],
      timeoutMs: 10,
      signal: controller.signal,
      fetchImpl: async (_url, init) =>
        new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener(
            'abort',
            () => reject(init.signal?.reason),
            { once: true },
          )
        }),
    }),
    (error: unknown) => {
      assert.equal((error as { code?: string }).code, 'PLUGIN_TIMEOUT')
      return true
    },
  )
})
