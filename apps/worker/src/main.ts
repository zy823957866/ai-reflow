import { randomUUID } from 'node:crypto'
import {
  createCapabilityRegistry,
  createEmbeddingProvider,
} from '@ai-reflow/capabilities'
import { compileWorkflow, executeWorkflow } from '@ai-reflow/engine'
import type {
  NodeExecutionContext,
  NodeRuntimeServices,
} from '@ai-reflow/core'
import {
  AgentConversationRepository,
  AgentInvocationRepository,
  KnowledgeIngestRepository,
  KnowledgeRepository,
  RunRepository,
  configureOutboundProxy,
  createDatabase,
  createObjectStorage,
  loadEnvironment,
  type ClaimedRun,
} from '@ai-reflow/platform'
import type { PostgresSaver } from '@langchain/langgraph-checkpoint-postgres'
import {
  createAgentRuntimeFactory,
  createPostgresAgentCheckpointer,
} from './agent-runtime-factory'
import { createRuntimeServices } from './runtime-services'
import { BoundedCache } from './execution-cache'
import { executionForTask } from './execution-scope'
import { runAgentRole } from './roles/agent-role'
import {
  createKnowledgeIngestProcessor,
  runIngestRole,
} from './roles/ingest-role'
import { runRolePool } from './roles/role-pool'

const workerId = `worker_${randomUUID().slice(0, 8)}`
configureOutboundProxy()
const config = loadEnvironment()
const database = createDatabase(
  config.DATABASE_URL,
  config.WORKER_DATABASE_POOL_MAX,
)
const runQueue = new RunRepository(database.sql)
const executors = createCapabilityRegistry()
const stopping = new AbortController()

interface UserExecution {
  services: NodeRuntimeServices
  runs: RunRepository
  agent?: {
    invocations: AgentInvocationRepository
    conversations: AgentConversationRepository
    runtime: NonNullable<NodeRuntimeServices['agent']>
  }
}

/**
 * 执行一个已领取的运行，并把所有生命周期事件写入 PostgreSQL。
 * @param run 已领取运行。
 * @param services 运行所属用户的运行时服务。
 * @param runs 运行所属用户的仓库。
 * @param heartbeatIntervalMs 运行心跳间隔。
 */
async function executeClaimedRun(
  run: ClaimedRun,
  services: NodeRuntimeServices,
  runs: RunRepository,
  heartbeatIntervalMs = 1_000,
) {
  const planResult = compileWorkflow(run.definition)
  if (!planResult.plan) {
    await runs.failClaimedRun(run.id, {
      code: 'WORKFLOW_COMPILE_FAILED',
      message: '工作流无法生成执行计划。',
      details: { issues: planResult.validation.errors },
    })
    await runs.appendEvent(run.publicId, {
      type: 'run.failed',
      status: 'failed',
      payload: { error: planResult.validation.errors },
    })
    return
  }

  const abortController = new AbortController()
  const timeoutMs = Math.max(1000, Number(run.metadata.timeoutMs ?? 120_000))
  const runTimeout = setTimeout(() => {
    void runs.appendEvent(run.publicId, {
      type: 'run.timeout',
      status: 'running',
      payload: { timeoutMs },
    })
    abortController.abort(new Error(`运行超过 ${timeoutMs}ms`))
  }, timeoutMs)
  const heartbeat = setInterval(() => {
    void runs.heartbeat(run.id, workerId).then((cancelled) => {
      if (cancelled) abortController.abort(new Error('运行已取消'))
    })
  }, heartbeatIntervalMs)

  await runs.startClaimedRun(run)
  const context: NodeExecutionContext = {
    runId: run.publicId,
    userId: run.userId,
    workflowId: run.workflowPublicId,
    workflowVersionId: run.workflowVersionId ?? undefined,
    runKind: run.runKind,
    trigger: run.trigger,
    input: run.input,
    variables: {},
    outputs: {},
    services,
    signal: abortController.signal,
    /**
     * 将节点事件统一追加到运行事件表。
     * @param event 节点事件。
     */
    async emit(event) {
      await runs.appendEvent(run.publicId, event)
    },
  }
  try {
    const result = await executeWorkflow({
      plan: planResult.plan,
      context,
      executors,
    })
    await runs.completeRun(run.id, result)
    const terminalType =
      result.status === 'succeeded'
        ? 'run.completed'
        : result.status === 'failed'
          ? 'run.failed'
          : 'run.cancelled'
    await runs.appendEvent(run.publicId, {
      type: terminalType,
      status: result.status,
      payload: {
        output: result.output,
        error: result.error,
        usage: result.usage,
      },
    })
  } catch (error) {
    await runs.failClaimedRun(run.id, error)
    await runs.appendEvent(run.publicId, {
      type: 'run.failed',
      status: 'failed',
      payload: {
        error:
          error instanceof Error
            ? { code: 'WORKER_EXECUTION_FAILED', message: error.message }
            : { code: 'WORKER_EXECUTION_FAILED', message: String(error) },
      },
    })
  } finally {
    clearTimeout(runTimeout)
    clearInterval(heartbeat)
  }
}

/**
 * 启动 workflow 队列消费角色。
 * @param executionFor 按任务用户选择运行时服务和仓库。
 */
async function runWorkflowRole(
  executionFor: (userId: string) => UserExecution,
) {
  console.log(
    `Workflow role 已启动：concurrency=${config.WORKER_WORKFLOW_CONCURRENCY}`,
  )
  await runRolePool({
    concurrency: config.WORKER_WORKFLOW_CONCURRENCY,
    pollIntervalMs: config.WORKER_POLL_INTERVAL_MS,
    maxPollIntervalMs: config.WORKER_MAX_POLL_INTERVAL_MS,
    jitterRatio: config.WORKER_POLL_JITTER_RATIO,
    signal: stopping.signal,
    async claim() {
      return runQueue.claimNext(workerId)
    },
    async execute(run) {
      const execution = executionForTask(executionFor, run)
      await executeClaimedRun(
        run,
        execution.services,
        execution.runs,
        config.WORKER_HEARTBEAT_INTERVAL_MS,
      )
    },
    onError(error, phase) {
      console.error(`Workflow role ${phase} failed`, error)
    },
  })
  console.log('Workflow role 已停止')
}

async function bootstrap() {
  let checkpointer: PostgresSaver | undefined
  const needsAgentRuntime =
    config.WORKER_ROLES.includes('workflow') ||
    config.WORKER_ROLES.includes('agent')
  if (needsAgentRuntime) {
    checkpointer = await createPostgresAgentCheckpointer(
      config.DATABASE_URL,
    )
  }

  const executionCache = new BoundedCache<string, UserExecution>(
    config.WORKER_EXECUTION_CACHE_MAX,
  )
  const userExecutionFor = (userId: string): UserExecution => {
    const cached = executionCache.get(userId)
    if (cached) return cached

    let services = createRuntimeServices(database.sql, userId)
    let agent: UserExecution['agent']
    if (needsAgentRuntime) {
      if (!checkpointer) {
        throw new Error('AGENT_CHECKPOINTER_MISSING: Agent 运行时未初始化。')
      }
      const runtimeFactory = createAgentRuntimeFactory({
        sql: database.sql,
        userId,
        services,
        checkpointer,
      })
      services = createRuntimeServices(
        database.sql,
        userId,
        runtimeFactory.runtime,
      )
      agent = {
        invocations: runtimeFactory.invocations,
        conversations: new AgentConversationRepository(
          database.sql,
          userId,
        ),
        runtime: runtimeFactory.runtime,
      }
    }
    const execution = {
      services,
      runs: new RunRepository(database.sql, userId),
      agent,
    }
    executionCache.set(userId, execution)
    return execution
  }

  const tasks: Array<Promise<void>> = []
  if (config.WORKER_ROLES.includes('workflow')) {
    tasks.push(runWorkflowRole(userExecutionFor))
  }
  if (config.WORKER_ROLES.includes('agent')) {
    tasks.push(
      runAgentRole({
        invocations: new AgentInvocationRepository(database.sql),
        executionFor(userId) {
          const execution = userExecutionFor(userId)
          if (!execution.agent) {
            throw new Error('AGENT_RUNTIME_MISSING: Agent 运行时未初始化。')
          }
          return execution.agent
        },
        workerId,
        concurrency: config.WORKER_AGENT_CONCURRENCY,
        pollIntervalMs: config.WORKER_POLL_INTERVAL_MS,
        maxPollIntervalMs: config.WORKER_MAX_POLL_INTERVAL_MS,
        jitterRatio: config.WORKER_POLL_JITTER_RATIO,
        heartbeatIntervalMs: config.WORKER_HEARTBEAT_INTERVAL_MS,
        draftFlushIntervalMs: config.WORKER_DRAFT_FLUSH_INTERVAL_MS,
        signal: stopping.signal,
      }),
    )
  }
  if (config.WORKER_ROLES.includes('ingest')) {
    const storage = createObjectStorage()
    const ingestCache = new BoundedCache<
      string,
      {
        jobs: KnowledgeIngestRepository
        process: ReturnType<typeof createKnowledgeIngestProcessor>
      }
    >(config.WORKER_EXECUTION_CACHE_MAX)
    const ingestExecutionFor = (userId: string) => {
      const cached = ingestCache.get(userId)
      if (cached) return cached
      const execution = {
        jobs: new KnowledgeIngestRepository(database.sql, userId),
        process: createKnowledgeIngestProcessor({
          storage,
          chunks: new KnowledgeRepository(database.sql, userId),
          embeddings(job) {
            return createEmbeddingProvider({
              provider: job.embeddingProvider,
              model: job.embeddingModel,
              dimensions: job.embeddingDimension,
              baseUrl:
                process.env.EMBEDDING_BASE_URL ??
                process.env.OLLAMA_BASE_URL ??
                'http://127.0.0.1:11434',
              apiKey: process.env.EMBEDDING_API_KEY,
            })
          },
        }),
      }
      ingestCache.set(userId, execution)
      return execution
    }
    tasks.push(
      runIngestRole({
        jobs: new KnowledgeIngestRepository(database.sql),
        executionFor: ingestExecutionFor,
        workerId,
        concurrency: config.WORKER_INGEST_CONCURRENCY,
        pollIntervalMs: config.WORKER_POLL_INTERVAL_MS,
        maxPollIntervalMs: config.WORKER_MAX_POLL_INTERVAL_MS,
        jitterRatio: config.WORKER_POLL_JITTER_RATIO,
        heartbeatIntervalMs: config.WORKER_HEARTBEAT_INTERVAL_MS,
        signal: stopping.signal,
      }),
    )
  }

  console.log(
    `AI Reflow worker 已启动：${workerId}，roles=${config.WORKER_ROLES.join(',')}`,
  )
  await Promise.all(tasks)

  try {
    await checkpointer?.end()
  } finally {
    await database.sql.end()
  }
  console.log(`AI Reflow worker 已停止：${workerId}`)
}

function shutdown(signal: string) {
  if (stopping.signal.aborted) return
  console.log(`AI Reflow worker 收到 ${signal}，等待在途任务结束。`)
  stopping.abort()
}

process.on('SIGINT', () => shutdown('SIGINT'))
process.on('SIGTERM', () => shutdown('SIGTERM'))

void bootstrap().catch(async (error) => {
  console.error(error)
  process.exitCode = 1
  try {
    await database.sql.end()
  } catch {
    // The original startup error is more useful than a close error.
  }
})
