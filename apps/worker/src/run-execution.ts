import { compileWorkflow, executeWorkflow } from '@ai-reflow/engine'
import type {
  BaseNodeExecutor,
  NodeExecutionContext,
  NodeRuntimeServices,
  WorkflowRunResult,
} from '@ai-reflow/core'
import type { ClaimedRun, RunRepository } from '@ai-reflow/platform'

/**
 * 执行一个已领取的运行，并把所有生命周期事件写入 PostgreSQL。
 *
 * 人工节点挂起时只持久化检查点并释放租约，不占用 worker，
 * 也不会写入运行终态。
 *
 * @param run 已领取运行。
 * @param services 运行所属用户的运行时服务。
 * @param runs 运行所属用户的仓库。
 * @param executors 节点执行器注册表。
 * @param workerId worker 实例标识。
 * @param heartbeatIntervalMs 运行心跳间隔。
 */
export async function executeClaimedRun(
  run: ClaimedRun,
  services: NodeRuntimeServices,
  runs: RunRepository,
  executors: Map<string, BaseNodeExecutor<Record<string, unknown>>>,
  workerId: string,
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
      checkpoint: run.checkpoint,
      resume: run.resume,
    })
    if (result.status === 'waiting') {
      if (!result.suspension || !result.checkpoint) {
        throw new Error('WORKFLOW_SUSPENSION_INCOMPLETE: 挂起结果缺少检查点。')
      }
      await runs.suspendRun(run, result.suspension, result.checkpoint)
      return
    }
    const terminalResult = result as WorkflowRunResult & {
      status: 'succeeded' | 'failed' | 'cancelled'
    }
    await runs.completeRun(run.id, terminalResult)
    const terminalType =
      terminalResult.status === 'succeeded'
        ? 'run.completed'
        : terminalResult.status === 'failed'
          ? 'run.failed'
          : 'run.cancelled'
    await runs.appendEvent(run.publicId, {
      type: terminalType,
      status: terminalResult.status,
      payload: {
        output: terminalResult.output,
        error: terminalResult.error,
        usage: terminalResult.usage,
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
