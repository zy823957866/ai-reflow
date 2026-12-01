import { createHash } from 'node:crypto'
import type {
  AgentDefinition,
  AgentMcpToolConfig,
  AgentPluginMethodConfig,
} from '@ai-reflow/core'
import { pluginMethodToolName } from '@ai-reflow/core'

export interface AgentToolSchema {
  name: string
  description: string
  parameters: Record<string, unknown>
}

export interface AgentRunnableTool extends AgentToolSchema {
  source: AgentMcpToolConfig | AgentPluginMethodConfig
  execute(
    argumentsValue: Record<string, unknown>,
    signal: AbortSignal,
  ): Promise<unknown>
}

export interface AgentMcpPort {
  call(input: {
    serverId: string
    toolName: string
    arguments: Record<string, unknown>
    timeoutMs?: number
    signal?: AbortSignal
  }): Promise<unknown>
}

export interface AgentPluginPort {
  call(input: {
    entryId: string
    methodId: string
    arguments: Record<string, unknown>
    timeoutMs?: number
    signal?: AbortSignal
  }): Promise<{
    result: unknown
    source: string
    protocol: 'http' | 'mcp' | 'transform' | 'daemon'
  }>
}

export interface AgentToolHistoryRecord {
  idempotencyKey: string
  toolCallId: string
  toolName: string
  result: unknown
  finishedAt: string
}

export interface AgentToolHistoryStartRecord {
  idempotencyKey: string
  toolCallId: string
  toolName: string
  arguments: Record<string, unknown>
  startedAt: string
}

export interface AgentToolHistoryPort {
  get(idempotencyKey: string): Promise<AgentToolHistoryRecord | undefined>
  /**
   * 检查工具是否已进入执行态但没有落库结果。
   * 返回 true 时运行时必须 fail closed，避免重复外部副作用。
   */
  started?(idempotencyKey: string): Promise<boolean>
  start?(record: AgentToolHistoryStartRecord): Promise<void>
  save(record: AgentToolHistoryRecord): Promise<void>
}

export interface AgentToolCallIdentity {
  id?: string
  name: string
  arguments: Record<string, unknown>
}

/**
 * 将 Agent 配置转换为可绑定到模型且可在服务端执行的工具。
 * @param definition Agent 定义。
 * @param mcp MCP 调用端口。
 * @returns 不包含凭据的工具描述。
 */
export function createAgentTools(
  definition: AgentDefinition,
  mcp?: AgentMcpPort,
  plugins?: AgentPluginPort,
): AgentRunnableTool[] {
  const names = new Set<string>()
  const tools: AgentRunnableTool[] = definition.mcpTools.map((source) => {
    if (names.has(source.toolName)) {
      throw new Error(`AGENT_TOOL_DUPLICATE: 工具 ${source.toolName} 重复。`)
    }
    names.add(source.toolName)
    return {
      name: source.toolName,
      description: source.description ?? `调用 ${source.toolName}`,
      parameters: source.parameters ?? {
        type: 'object',
        properties: {},
      },
      source,
      async execute(
        argumentsValue: Record<string, unknown>,
        signal: AbortSignal,
      ) {
        if (!mcp) {
          throw new Error('MCP_SERVICE_NOT_CONFIGURED: MCP 客户端未配置。')
        }
        return mcp.call({
          serverId: source.serverId,
          toolName: source.toolName,
          arguments: argumentsValue,
          timeoutMs: definition.timeoutMs,
          signal,
        })
      },
    }
  })
  for (const source of definition.pluginMethods ?? []) {
    const name = pluginMethodToolName(source.entryId, source.methodId)
    if (names.has(name)) {
      throw new Error(`AGENT_TOOL_DUPLICATE: 工具 ${name} 重复。`)
    }
    names.add(name)
    const hidden = new Set(source.hiddenArguments ?? [])
    tools.push({
      name,
      description:
        source.description
        ?? `调用插件方法 ${source.methodId}`,
      parameters: visiblePluginSchema(source.inputSchema, hidden),
      source,
      async execute(argumentsValue, signal) {
        if (!plugins) {
          throw new Error('PLUGIN_SERVICE_NOT_CONFIGURED: 插件执行服务未配置。')
        }
        const visibleArguments = Object.fromEntries(
          Object.entries(argumentsValue).filter(([key]) => !hidden.has(key)),
        )
        const result = await plugins.call({
          entryId: source.entryId,
          methodId: source.methodId,
          arguments: {
            ...(source.defaultArguments ?? {}),
            ...visibleArguments,
          },
          timeoutMs: definition.timeoutMs,
          signal,
        })
        return result.result
      },
    })
  }
  return tools
}

/**
 * 生成稳定工具幂等键，恢复时参数变化不会错误复用旧结果。
 * @param input invocation 与工具调用标识。
 * @returns 可写入数据库的幂等键。
 */
export function toolIdempotencyKey(input: {
  invocationId: string
  call: AgentToolCallIdentity
}) {
  const digest = createHash('sha256')
    .update(
      stableStringify({
        id: input.call.id ?? '',
        name: input.call.name,
        arguments: input.call.arguments,
      }),
    )
    .digest('hex')
    .slice(0, 24)
  return `${input.invocationId}:${input.call.id ?? digest}:${digest}`
}

function stableStringify(value: unknown): string {
  if (value === null || typeof value !== 'object') {
    return JSON.stringify(value) ?? String(value)
  }
  if (Array.isArray(value)) {
    return `[${value.map(stableStringify).join(',')}]`
  }
  const entries = Object.entries(value as Record<string, unknown>).sort(
    ([left], [right]) => left.localeCompare(right),
  )
  return `{${entries
    .map(
      ([key, item]) =>
        `${JSON.stringify(key)}:${stableStringify(item)}`,
    )
    .join(',')}}`
}

function visiblePluginSchema(
  schema: Record<string, unknown> | undefined,
  hidden: Set<string>,
) {
  const source =
    schema && typeof schema === 'object' && !Array.isArray(schema)
      ? structuredClone(schema)
      : {
          type: 'object',
          properties: {},
        }
  if (!hidden.size) return source
  const properties =
    source.properties && typeof source.properties === 'object' && !Array.isArray(source.properties)
      ? source.properties as Record<string, unknown>
      : {}
  source.properties = Object.fromEntries(
    Object.entries(properties).filter(([key]) => !hidden.has(key)),
  )
  if (Array.isArray(source.required)) {
    source.required = source.required.filter(
      (key) => typeof key === 'string' && !hidden.has(key),
    )
  }
  return source
}
