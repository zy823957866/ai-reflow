import assert from 'node:assert/strict'
import test from 'node:test'
import type { AgentDefinition } from '@ai-reflow/core'
import { createAgentTools } from '../../../packages/capabilities/src/agent/tools'

test('agent plugin methods expose visible arguments and inject hidden defaults', async () => {
  const calls: Array<{
    entryId: string
    methodId: string
    arguments: Record<string, unknown>
  }> = []
  const tools = createAgentTools(
    definition({
      pluginMethods: [
        {
          entryId: 'plugin_amap_weather',
          methodId: 'weather_live',
          description: '查询指定城市的实时天气。',
          inputSchema: {
            type: 'object',
            required: ['adcode'],
            properties: {
              adcode: {
                type: 'string',
                description: '行政区编码',
              },
              extensions: {
                type: 'string',
                description: '内部返回字段模式',
              },
            },
          },
          defaultArguments: {
            extensions: 'base',
          },
          hiddenArguments: ['extensions'],
        },
      ],
    }),
    undefined,
    {
      async call(input) {
        calls.push({
          entryId: input.entryId,
          methodId: input.methodId,
          arguments: input.arguments,
        })
        return {
          result: { city: '北京市', weather: '晴' },
          source: input.entryId,
          protocol: 'http',
        }
      },
    },
  )

  assert.equal(tools.length, 1)
  assert.equal(tools[0]?.name, 'amap_weather__weather_live')
  assert.equal(tools[0]?.description, '查询指定城市的实时天气。')
  assert.deepEqual(tools[0]?.parameters, {
    type: 'object',
    required: ['adcode'],
    properties: {
      adcode: {
        type: 'string',
        description: '行政区编码',
      },
    },
  })

  const result = await tools[0]!.execute(
    { adcode: '310000', extensions: 'all' },
    new AbortController().signal,
  )

  assert.deepEqual(result, { city: '北京市', weather: '晴' })
  assert.deepEqual(calls, [
    {
      entryId: 'plugin_amap_weather',
      methodId: 'weather_live',
      arguments: {
        adcode: '310000',
        extensions: 'base',
      },
    },
  ])
})

test('agent plugin method tool names cannot collide with legacy MCP tools', () => {
  assert.throws(
    () =>
      createAgentTools(
        definition({
          mcpTools: [
            {
              serverId: 'legacy',
              toolName: 'amap_weather__weather_live',
            },
          ],
          pluginMethods: [
            {
              entryId: 'plugin_amap_weather',
              methodId: 'weather_live',
            },
          ],
        }),
      ),
    /AGENT_TOOL_DUPLICATE/,
  )
})

test('agent model arguments override visible parameter defaults', async () => {
  let received: Record<string, unknown> | undefined
  const tools = createAgentTools(
    definition({
      pluginMethods: [
        {
          entryId: 'plugin_amap_weather',
          methodId: 'weather_live',
          inputSchema: {
            type: 'object',
            required: ['adcode'],
            properties: {
              adcode: { type: 'string' },
            },
          },
          defaultArguments: {
            adcode: '110000',
          },
        },
      ],
    }),
    undefined,
    {
      async call(input) {
        received = input.arguments
        return {
          result: {},
          source: input.entryId,
          protocol: 'http',
        }
      },
    },
  )

  await tools[0]!.execute(
    { adcode: '310000' },
    new AbortController().signal,
  )

  assert.deepEqual(received, { adcode: '310000' })
})

function definition(
  overrides: Partial<AgentDefinition> = {},
): AgentDefinition {
  return {
    instructions: '你是天气助手。',
    modelConnectionId: 'mc_test',
    mcpTools: [],
    pluginMethods: [],
    maxSteps: 8,
    timeoutMs: 30_000,
    memory: { mode: 'run' },
    ...overrides,
  }
}
