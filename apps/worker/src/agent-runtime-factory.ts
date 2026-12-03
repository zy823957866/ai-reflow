import {
  AgentModelError,
  createAgentChatProvider,
  createAgentRuntime,
  type AgentRuntimeDependencies,
  type AgentToolHistoryPort,
  type AgentToolHistoryRecord,
} from '@ai-reflow/capabilities'
import type {
  AgentInvokeInput,
  NodeRuntimeServices,
} from '@ai-reflow/core'
import {
  AgentInvocationRepository,
  readModelApiKey,
  type DatabaseClient,
} from '@ai-reflow/platform'
import { PostgresSaver } from '@langchain/langgraph-checkpoint-postgres'

type Checkpointer = NonNullable<
  AgentRuntimeDependencies['checkpointer']
>

/**
 * 使用 worker 的 PostgreSQL 连接创建 LangGraph checkpoint。
 * @param connectionString 数据库连接串。
 * @returns 已完成 schema 初始化的 PostgresSaver。
 */
export async function createPostgresAgentCheckpointer(
  connectionString: string,
): Promise<PostgresSaver> {
  const checkpointer = PostgresSaver.fromConnString(connectionString)
  await checkpointer.setup()
  return checkpointer
}

/**
 * 将 invocation 工具历史端口接到 agent_tool_calls 表。
 * @param invocationId 外部 invocation ID。
 * @param repository Agent invocation 仓库。
 * @returns 运行时工具幂等端口。
 */
export function createPostgresToolHistoryPort(
  invocationId: string,
  repository: AgentInvocationRepository,
): AgentToolHistoryPort {
  return {
    async get(idempotencyKey) {
      const cached = await repository.completedToolCall(
        invocationId,
        idempotencyKey,
      )
      if (!cached || cached.error || !cached.finishedAt) {
        return undefined
      }
      return {
        idempotencyKey,
        toolCallId: cached.toolCallId,
        toolName: cached.toolName,
        result: cached.result,
        finishedAt: cached.finishedAt,
      } satisfies AgentToolHistoryRecord
    },
    async started(idempotencyKey) {
      return repository.startedToolCall(invocationId, idempotencyKey)
    },
    async start(record) {
      await repository.startToolCall(invocationId, {
        id: record.toolCallId,
        name: record.toolName,
        arguments: record.arguments,
        status: 'started',
        idempotencyKey: record.idempotencyKey,
        startedAt: record.startedAt,
      })
    },
    async save(record) {
      await repository.finishToolCall(invocationId, {
        id: record.toolCallId,
        name: record.toolName,
        arguments: {},
        status: 'succeeded',
        idempotencyKey: record.idempotencyKey,
        result: record.result,
        finishedAt: record.finishedAt,
      })
    },
  }
}

/**
 * 只有真正写入 agent_invocations 的调用才能使用 Postgres 工具历史。
 * 工作流 Agent 节点目前以 run/node 为标识，不创建 invocation 行。
 */
export function shouldUseInvocationToolHistory(
  input: Pick<AgentInvokeInput, 'kind'>,
) {
  return input.kind === 'chat' || input.kind === 'external'
}

export interface AgentRuntimeFactoryInput {
  sql: DatabaseClient
  userId: string
  services: NodeRuntimeServices
  checkpointer?: Checkpointer
  env?: NodeJS.ProcessEnv
}

/**
 * 创建共享 Agent runtime 和队列仓库。
 * @param input 数据库、运行服务和 checkpoint。
 * @returns workflow node 与 chat consumer 共用运行时。
 */
export function createAgentRuntimeFactory(
  input: AgentRuntimeFactoryInput,
) {
  const invocations = new AgentInvocationRepository(
    input.sql,
    input.userId,
  )
  const chat = createAgentChatProvider({
    env: input.env,
    async resolveConnection(connectionId) {
      const [connection] = await input.sql<Array<{
        provider: string
        default_model: string
        base_url: string | null
        enabled: boolean
        credential_id: string | null
        credential_metadata: { type?: string } | null
      }>>`
        select
          m.provider, m.default_model, m.base_url, m.enabled,
          m.credential_id, c.metadata as credential_metadata
        from model_connections m
        left join credentials c on c.id = m.credential_id
        where m.user_id = ${input.userId}
          and m.public_id = ${connectionId}
        limit 1
      `
      if (!connection?.enabled) {
        throw new AgentModelError(
          'MODEL_NOT_READY',
          `模型连接 ${connectionId} 不可用。`,
        )
      }
      const apiKey =
        connection.credential_id &&
        connection.credential_metadata?.type === 'model-api-key'
          ? await readModelApiKey(
              input.sql,
              input.userId,
              connection.credential_id,
            )
          : null
      return {
        provider: connection.provider,
        model: connection.default_model,
        baseUrl: connection.base_url ?? undefined,
        apiKey: apiKey ?? undefined,
      }
    },
  })
  const runtime = createAgentRuntime({
    chat,
    knowledge: input.services.knowledge,
    skills: input.services.skills,
    localRunner: input.services.localRunner,
    mcp: input.services.mcp,
    plugins: input.services.plugins,
    checkpointer: input.checkpointer,
    toolHistory: (invocation: AgentInvokeInput) =>
      shouldUseInvocationToolHistory(invocation)
        ? createPostgresToolHistoryPort(
            invocation.invocationId,
            invocations,
          )
        : undefined,
  })
  return { runtime, invocations }
}
