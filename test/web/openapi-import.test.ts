import assert from 'node:assert/strict'
import test from 'node:test'
import {
  buildPluginSnapshotFromOpenApi,
  parseOpenApiText,
  pluginIdFromName,
} from '../../apps/web/src/pages/plugins/openapi'

test('openapi operations become independently callable plugin methods', () => {
  const snapshot = buildPluginSnapshotFromOpenApi({
    openapi: '3.0.3',
    info: {
      title: '天气服务',
      version: '1.2',
      description: '按城市查询天气',
    },
    servers: [{ url: 'https://api.weather.test/v1' }],
    paths: {
      '/weather/{city}': {
        get: {
          operationId: 'getWeather',
          summary: '查询实时天气',
          parameters: [
            {
              name: 'city',
              in: 'path',
              required: true,
              schema: { type: 'string' },
            },
            {
              name: 'units',
              in: 'query',
              schema: { type: 'string', enum: ['metric', 'imperial'] },
            },
          ],
        },
      },
    },
  }, {
    category: '便利生活',
    credentialKey: 'WEATHER_API_KEY',
    credentialHeader: 'Authorization',
    credentialPrefix: 'Bearer',
  })

  assert.equal(snapshot.id, 'plugin_openapi')
  assert.equal(snapshot.name, '天气服务')
  assert.equal(snapshot.category, '便利生活')
  assert.deepEqual(snapshot.permissions, {
    network: ['api.weather.test'],
    secrets: ['WEATHER_API_KEY'],
  })
  const methods = snapshot.methods as Array<Record<string, unknown>>
  assert.equal(methods.length, 1)
  assert.equal(methods[0]!.id, 'getWeather')
  const execution = methods[0]!.execution as Record<string, unknown>
  assert.equal(
    execution.url,
    'https://api.weather.test/v1/weather/{{ arguments.city }}',
  )
  assert.deepEqual(execution.query, {
    units: '{{ arguments.units }}',
  })
  assert.deepEqual(execution.headers, {
    Authorization: 'Bearer {{ credentials.WEATHER_API_KEY }}',
  })
})

test('openapi text accepts yaml and derives a stable plugin id', () => {
  const document = parseOpenApiText(`
openapi: 3.0.1
info:
  title: 天气 API
  version: 1.0.0
servers:
  - url: https://weather.example.com
paths:
  /live:
    get:
      operationId: live
      responses:
        "200":
          description: ok
`)
  const snapshot = buildPluginSnapshotFromOpenApi(document, {
    category: '便利生活',
  })
  assert.equal(snapshot.name, '天气 API')
  assert.equal(pluginIdFromName('天气 API'), 'plugin_api')
})

test('openapi query credentials and schema refs are resolved', () => {
  const snapshot = buildPluginSnapshotFromOpenApi({
    openapi: '3.0.3',
    info: {
      title: '高德风格天气',
      version: '1.0.0',
    },
    servers: [{ url: 'https://restapi.example.com/v3' }],
    components: {
      schemas: {
        Weather: {
          type: 'object',
          required: ['city'],
          properties: {
            city: { type: 'string', description: '城市' },
          },
        },
      },
    },
    paths: {
      '/weather': {
        get: {
          operationId: 'weather',
          parameters: [
            {
              name: 'city',
              in: 'query',
              required: true,
              schema: { type: 'string' },
            },
          ],
          responses: {
            '200': {
              description: 'ok',
              content: {
                'application/json': {
                  schema: { $ref: '#/components/schemas/Weather' },
                },
              },
            },
          },
        },
      },
    },
  }, {
    category: '便利生活',
    credentialKey: 'WEATHER_KEY',
    credentialLocation: 'query',
    credentialHeader: 'key',
  })

  const method = (snapshot.methods as Array<Record<string, unknown>>)[0]!
  const execution = method.execution as Record<string, unknown>
  assert.deepEqual(execution.query, {
    city: '{{ arguments.city }}',
    key: '{{ credentials.WEATHER_KEY }}',
  })
  const output = method.outputSchema as Record<string, unknown>
  const properties = output.properties as Record<string, unknown>
  assert.deepEqual(properties.city, {
    type: 'string',
    description: '城市',
  })
})

test('swagger 2 body parameters become input fields and request body', () => {
  const snapshot = buildPluginSnapshotFromOpenApi({
    swagger: '2.0',
    info: {
      title: '消息服务',
      version: '1.0',
    },
    host: 'api.example.com',
    basePath: '/v1',
    schemes: ['https'],
    securityDefinitions: {
      QueryKey: {
        type: 'apiKey',
        in: 'query',
        name: 'api_key',
      },
    },
    paths: {
      '/messages': {
        post: {
          operationId: 'sendMessage',
          parameters: [
            {
              name: 'body',
              in: 'body',
              required: true,
              schema: { $ref: '#/definitions/Message' },
            },
          ],
          responses: {
            '200': { description: 'ok' },
          },
        },
      },
    },
    definitions: {
      Message: {
        type: 'object',
        required: ['text'],
        properties: {
          text: { type: 'string' },
          urgent: { type: 'boolean' },
        },
      },
    },
  }, {
    category: '社交',
    credentialKey: 'MESSAGE_KEY',
  })

  const method = (snapshot.methods as Array<Record<string, unknown>>)[0]!
  const input = method.inputSchema as Record<string, unknown>
  const properties = input.properties as Record<string, unknown>
  assert.deepEqual(Object.keys(properties), ['text', 'urgent'])
  assert.deepEqual(input.required, ['text'])
  const execution = method.execution as Record<string, unknown>
  assert.deepEqual(execution.body, {
    text: '{{ arguments.text }}',
    urgent: '{{ arguments.urgent }}',
  })
  assert.deepEqual(execution.query, {
    api_key: '{{ credentials.MESSAGE_KEY }}',
  })
})
