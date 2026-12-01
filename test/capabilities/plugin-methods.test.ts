import assert from 'node:assert/strict'
import test from 'node:test'
import {
  normalizePluginMethods,
  pluginMethodAddability,
  pluginMethodNodeType,
  pluginMethodToolName,
  projectPluginMethod,
} from '@ai-reflow/core'
import { buildPluginMethodRegistration } from '../../apps/web/src/workflow/plugins/pluginNodes'

test('legacy manifest tools become independently addable methods', () => {
  const methods = normalizePluginMethods({
    tools: [
      {
        name: 'search_issues',
        description: '按 JQL 搜索 Issue。',
        nodeType: 'custom:search',
      },
    ],
  })

  assert.deepEqual(methods, [
    {
      id: 'search_issues',
      title: 'search_issues',
      description: '按 JQL 搜索 Issue。',
      nodeType: 'custom:search',
      inputSchema: {
        type: 'object',
        properties: {},
        additionalProperties: false,
      },
      outputSchema: {
        type: 'object',
        properties: {},
      },
      annotations: {
        readOnly: false,
        destructive: false,
        idempotent: false,
        openWorld: false,
      },
    },
  ])
})

test('explicit plugin methods keep execution metadata and schemas', () => {
  const [method] = normalizePluginMethods({
    methods: [
      {
        id: 'weather_live',
        title: '实时天气',
        description: '查询城市实时天气。',
        inputSchema: {
          type: 'object',
          required: ['adcode'],
          properties: {
            adcode: { type: 'string', title: '行政区编码' },
          },
        },
        annotations: {
          readOnly: true,
          openWorld: true,
        },
        execution: {
          protocol: 'http',
          adapter: 'amap-weather',
          method: 'GET',
          url: 'https://restapi.amap.com/v3/weather/weatherInfo',
          query: {
            city: '{{ arguments.adcode }}',
            extensions: 'base',
            key: '{{ credentials.AMAP_WEB_KEY }}',
          },
        },
      },
    ],
  })

  assert.equal(method?.id, 'weather_live')
  assert.equal(method?.title, '实时天气')
  assert.equal(method?.nodeType, 'plugin:weather_live')
  assert.deepEqual(method?.annotations, {
    readOnly: true,
    destructive: false,
    idempotent: false,
    openWorld: true,
  })
  assert.deepEqual(method?.execution, {
    protocol: 'http',
    adapter: 'amap-weather',
    method: 'GET',
    url: 'https://restapi.amap.com/v3/weather/weatherInfo',
    query: {
      city: '{{ arguments.adcode }}',
      extensions: 'base',
      key: '{{ credentials.AMAP_WEB_KEY }}',
    },
  })
})

test('install projection exposes stable node identity but strips execution secrets template', () => {
  const descriptor = projectPluginMethod({
    pluginEntryId: 'plugin_amap_weather',
    pluginName: '高德天气',
    installId: 'pi_123',
    installEnabled: true,
    requiredCredentialKeys: ['AMAP_WEB_KEY'],
    configuredCredentialKeys: [],
    method: normalizePluginMethods({
      methods: [
        {
          id: 'weather_forecast',
          title: '未来天气预报',
          execution: {
            protocol: 'http',
            url: 'https://restapi.amap.com/v3/weather/weatherInfo',
          },
        },
      ],
    })[0]!,
  })

  assert.equal(descriptor.nodeType, 'plugin:plugin_amap_weather:weather_forecast')
  assert.equal(descriptor.credentialState, 'missing')
  assert.equal(descriptor.available, false)
  assert.equal(descriptor.pluginName, '高德天气')
  assert.equal('execution' in descriptor, false)
})

test('method node types and model tool names are stable and collision resistant', () => {
  assert.equal(
    pluginMethodNodeType('plugin_amap_weather', 'weather_live'),
    'plugin:plugin_amap_weather:weather_live',
  )
  assert.equal(
    pluginMethodToolName('plugin_amap_weather', 'weather_live'),
    'amap_weather__weather_live',
  )
})

test('method addability blocks disabled methods but allows credential setup', () => {
  const base = {
    pluginEntryId: 'plugin_demo',
    pluginName: '示例插件',
    installId: 'install_public',
    methodId: 'current',
    name: '当前方法',
    description: '',
    nodeType: 'plugin:plugin_demo:current',
    inputSchema: {},
    outputSchema: {},
    annotations: {
      readOnly: true,
      destructive: false,
      idempotent: true,
      openWorld: false,
    },
  }

  assert.equal(
    pluginMethodAddability({
      ...base,
      credentialState: 'ready',
      protocol: 'http',
      available: false,
    }, true),
    'blocked',
  )
  assert.equal(
    pluginMethodAddability({
      ...base,
      credentialState: 'missing',
      protocol: 'http',
      available: false,
    }, true),
    'configure_credentials',
  )
  assert.equal(
    pluginMethodAddability({
      ...base,
      credentialState: 'not_installed',
      protocol: 'unavailable',
      available: false,
    }, false),
    'install',
  )
  assert.equal(
    pluginMethodAddability({
      ...base,
      credentialState: 'ready',
      protocol: 'http',
      available: true,
    }, true),
    'add',
  )
})

test('plugin method registration exposes only the method schema and default arguments', () => {
  const registration = buildPluginMethodRegistration({
    pluginEntryId: 'plugin_amap_weather',
    pluginName: '高德天气',
    installId: 'pi_123',
    methodId: 'weather_live',
    name: '实时天气',
    description: '查询城市实时天气。',
    nodeType: 'plugin:plugin_amap_weather:weather_live',
    inputSchema: {
      type: 'object',
      required: ['adcode'],
      properties: {
        adcode: {
          type: 'string',
          title: '行政区编码',
          default: '110000',
          'x-variable': true,
        },
      },
    },
    outputSchema: {
      type: 'object',
      properties: {
        city: { type: 'string', description: '城市名称' },
        temperature: { type: 'string', description: '实时温度' },
      },
    },
    annotations: {
      readOnly: true,
      destructive: false,
      idempotent: true,
      openWorld: true,
    },
    credentialState: 'ready',
    protocol: 'http',
    available: true,
  })

  assert.equal(registration.manifest.type, 'plugin:plugin_amap_weather:weather_live')
  assert.equal(registration.manifest.displayName, '高德天气 · 实时天气')
  assert.equal(registration.manifest.pluginEntryId, 'plugin_amap_weather')
  assert.equal(registration.manifest.methodId, 'weather_live')
  assert.deepEqual(registration.manifest.configFields.map((field) => field.key), ['adcode'])
  assert.equal(registration.manifest.configFields[0]?.required, true)
  assert.equal(registration.manifest.configFields[0]?.variable, true)
  assert.deepEqual(registration.manifest.outputFields.map((field) => field.name), [
    'city',
    'temperature',
  ])
  assert.deepEqual(registration.defaults, {
    kind: 'plugin',
    entryId: 'plugin_amap_weather',
    methodId: 'weather_live',
    argumentKeys: ['adcode'],
    timeoutMs: 30000,
    adcode: '110000',
  })
})
