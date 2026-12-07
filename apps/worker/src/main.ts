import { randomUUID } from 'node:crypto'
import {
  createCapabilityRegistry,
  createEmbeddingProvider,
} from '@ai-reflow/capabilities'
import type { NodeRuntimeServices } from '@ai-reflow/core'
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
} from '@ai-reflow/platform'
import type { PostgresSaver } from '@langchain/langgraph-checkpoint-postgres'
import {
  createAgentRuntimeFactory,
  createPostgresAgentCheckpointer,
} from './agent-runtime-factory'
import { createRuntimeServices } from './runtime-services'
import { BoundedCache } from './execution-cache'
import { executionForTask } from './execution-scope'
import { executeClaimedRun } from './run-execution'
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
      await runQueue.expireHumanTasks()
      return runQueue.claimNext(workerId)
    },
    async execute(run) {
      const execution = executionForTask(executionFor, run)
      await executeClaimedRun(
        run,
        execution.services,
        execution.runs,
        executors,
        workerId,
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
