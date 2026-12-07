import { createHash } from 'node:crypto'
import type {
  AgentDefinition,
  AgentMcpToolConfig,
  AgentPluginMethodConfig,
  NodeRuntimeServices,
  SkillRuntimeRequirement,
} from '@ai-reflow/core'
import { pluginMethodToolName } from '@ai-reflow/core'

export interface AgentLocalToolSource {
  kind: 'local-bin'
  installId: string
  bin: string
}

export interface AgentToolSchema {
  name: string
  description: string
  parameters: Record<string, unknown>
}

export interface AgentRunnableTool extends AgentToolSchema {
  source: AgentMcpToolConfig | AgentPluginMethodConfig | AgentLocalToolSource
  execute(
    argumentsValue: Record<string, unknown>,
    signal: AbortSignal,
  ): Promise<unknown>
  /**
   * 任务结束时的一次性收尾。仅在确实执行过外部工具时才需要实现。
   */
  cleanup?(): Promise<void>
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

export interface AgentLocalSkill {
  installId: string
  name: string
  contentHash: string
  grantId: string
  runtime: SkillRuntimeRequirement
}

type AgentLocalRunnerPort = NonNullable<NodeRuntimeServices['localRunner']>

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
 * 为技能声明的本机二进制创建结构化工具。
 *
 * 参数通过 argv 数组传递，不提供通用 Shell。
 */
export function createLocalAgentTools(
  port: AgentLocalRunnerPort | undefined,
  skills: AgentLocalSkill[],
): AgentRunnableTool[] {
  if (!port || !skills.length) return []
  const tools: AgentRunnableTool[] = []
  const names = new Set<string>()
  for (const skill of skills) {
    for (const bin of skill.runtime.bins) {
      const name = localBinaryToolName(bin)
      const browserUse = bin === 'browser-use'
      if (names.has(name)) {
        throw new Error(`AGENT_TOOL_DUPLICATE: 工具 ${name} 重复。`)
      }
      names.add(name)
      let usedBrowserUse = false
      tools.push({
        name,
        description: browserUse
          ? '在用户已授权的本机 Runner 上执行 browser-use。'
            + '常规调用必须传 args: []，Python 脚本通过 stdin 传入。'
            + '不要传 "-" 或 "exec" 参数。'
            + '不要调用 name_session()，当前 CLI 不支持该辅助函数。'
            + '仅诊断时传 args: ["--doctor"] 或 ["--reload"]。'
            + '如果错误提示 Chrome remote debugging off，'
            + '先运行一次 --doctor；仍失败就停止重试，'
            + '并告知用户启用 chrome://inspect/#remote-debugging。'
          : `在用户已授权的本机 Runner 上执行 ${bin}（技能 ${skill.name}）。`
            + '参数必须以 args 数组传入，不经过 Shell。',
        parameters: {
          type: 'object',
          properties: {
            args: {
              type: 'array',
              items: { type: 'string' },
              description: browserUse
                ? 'browser-use 通常传空数组；仅诊断标志使用 --doctor 或 --reload。'
                : `${bin} 的命令行参数，按 argv 原样传入。`,
            },
            stdin: {
              type: 'string',
              description: browserUse
                ? 'browser-use 要执行的 Python 脚本，例如 print(page_info())。'
                : '可选标准输入文本。',
            },
            timeoutMs: {
              type: 'integer',
              minimum: 50,
              maximum: 600_000,
              description: '可选执行超时，单位毫秒。',
            },
          },
          required: ['args'],
          additionalProperties: false,
        },
        source: {
          kind: 'local-bin',
          installId: skill.installId,
          bin,
        },
        async execute(argumentsValue, signal) {
          const args = localArguments(argumentsValue.args)
          const stdin =
            typeof argumentsValue.stdin === 'string'
              ? argumentsValue.stdin
              : undefined
          const timeoutMs =
            typeof argumentsValue.timeoutMs === 'number'
              ? Math.min(
                  600_000,
                  Math.max(50, Math.trunc(argumentsValue.timeoutMs)),
                )
              : undefined
          if (browserUse) usedBrowserUse = true
          const result = await port.call({
            installId: skill.installId,
            grantId: skill.grantId,
            bin,
            args,
            ...(stdin !== undefined ? { stdin } : {}),
            ...(timeoutMs !== undefined ? { timeoutMs } : {}),
            signal,
          })
          if (!result.ok) {
            const error = new Error(
              result.error?.message ?? `本机工具 ${bin} 执行失败。`,
            ) as Error & {
              code?: string
              output?: string
              exitCode?: number
            }
            error.code = result.error?.code ?? 'LOCAL_RUNNER_TOOL_FAILED'
            if (typeof result.output === 'string') {
              error.output = result.output
            }
            if (typeof result.exitCode === 'number') {
              error.exitCode = result.exitCode
            }
            throw error
          }
          return result
        },
        ...(bin === 'browser-use'
          ? {
              async cleanup() {
                if (!usedBrowserUse) return
                const doctor = await port.call({
                  installId: skill.installId,
                  grantId: skill.grantId,
                  bin,
                  args: ['--doctor'],
                  timeoutMs: 20_000,
                })
                if (
                  !doctor.ok
                  || typeof doctor.output !== 'string'
                  || !/own Chromium\s+open/i.test(doctor.output)
                ) {
                  return
                }
                await port.call({
                  installId: skill.installId,
                  grantId: skill.grantId,
                  bin,
                  args: ['--reload'],
                  timeoutMs: 30_000,
                })
              },
            }
          : {}),
      })
    }
  }
  return tools
}

/**
 * 将二进制名转换为模型工具名。
 */
export function localBinaryToolName(bin: string) {
  const normalized = bin.replace(/[^A-Za-z0-9_]/g, '_')
  return `local__${normalized}`.slice(0, 64)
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

function localArguments(value: unknown) {
  if (
    !Array.isArray(value)
    || value.length > 200
    || value.some((item) => typeof item !== 'string' || item.length > 20_000)
  ) {
    const error = new Error(
      'LOCAL_RUNNER_ARGS_INVALID: args 必须是字符串数组。',
    ) as Error & { code?: string }
    error.code = 'LOCAL_RUNNER_ARGS_INVALID'
    throw error
  }
  return value
}
