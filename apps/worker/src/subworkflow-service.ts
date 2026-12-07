import {
  NodeExecutionError,
  type BaseNodeExecutor,
  type NodeExecutionContext,
  type NodeRuntimeServices,
  type RunEvent,
  type RunKind,
  type RunTrigger,
  type WorkflowDefinition,
  type WorkflowVersion,
} from '@ai-reflow/core'
import { compileWorkflow, executeWorkflow } from '@ai-reflow/engine'

interface ResolvedSubworkflowVersion {
  versionId: string
  version: number
  definition: WorkflowDefinition
}

interface ChildRun {
  id: string
  publicId: string
  userId: string
  workflowPublicId: string
  workflowVersionId: string | null
  definition: WorkflowDefinition
  runKind: RunKind
  trigger: RunTrigger
  input: Record<string, unknown>
  metadata: Record<string, unknown>
}

interface SubworkflowServiceDependencies {
  resolveVersion(input: {
    workflowId: string
    versionPolicy: 'pinned' | 'latest'
    version?: number
    versionId?: string
  }): Promise<ResolvedSubworkflowVersion>
  beginRun(input: {
    workflowId: string
    workflowVersionId: string
    definition: WorkflowDefinition
    input: Record<string, unknown>
    runKind: RunKind
    trigger: RunTrigger
    timeoutMs: number
    metadata: Record<string, unknown>
  }): Promise<ChildRun>
  startRun(run: ChildRun): Promise<unknown>
  completeRun(
    runId: string,
    result: {
      status: 'succeeded' | 'failed' | 'cancelled'
      output?: Record<string, unknown>
      error?: unknown
      usage?: Record<string, unknown>
    },
  ): Promise<void>
  failRun(runId: string, error: unknown): Promise<void>
  appendEvent?(
    runId: string,
    event: Omit<RunEvent, 'seq' | 'runId' | 'at'>,
  ): Promise<void>
  executors: Map<string, BaseNodeExecutor<Record<string, unknown>>>
  services: NodeRuntimeServices
}

/**
 * 根据版本策略选择子工作流不可变版本。
 *
 * @param versions 按版本号倒序排列的已发布版本。
 * @param input 固定版本、版本号或版本 ID。
 * @returns 选中的版本。
 */
export function selectSubworkflowVersion(
  versions: WorkflowVersion[],
  input: {
    workflowId: string
    versionPolicy: 'pinned' | 'latest'
    version?: number
    versionId?: string
  },
) {
  if (!versions.length) {
    throw new NodeExecutionError({
      code: 'SUBWORKFLOW_VERSION_NOT_FOUND',
      message: `子工作流 ${input.workflowId} 没有已发布版本。`,
      nodeType: 'subworkflow',
    })
  }
  if (input.versionPolicy === 'latest') return versions[0]
  if (!input.version && !input.versionId) {
    throw new NodeExecutionError({
      code: 'SUBWORKFLOW_VERSION_REQUIRED',
      message: '固定版本策略必须指定子工作流版本。',
      nodeType: 'subworkflow',
      details: { field: 'version' },
    })
  }
  const selected = input.versionId
    ? versions.find((version) => version.id === input.versionId)
    : versions.find((version) => version.version === input.version)
  if (!selected) {
    throw new NodeExecutionError({
      code: 'SUBWORKFLOW_VERSION_NOT_FOUND',
      message: `子工作流 ${input.workflowId} 的固定版本不存在。`,
      nodeType: 'subworkflow',
      details: {
        version: input.version,
        versionId: input.versionId,
      },
    })
  }
  return selected
}

/**
 * 创建可被 subworkflow 节点调用的子运行执行服务。
 *
 * @param dependencies 版本、运行仓储、执行器和共享运行时服务。
 * @returns 子工作流调用端口。
 */
export function createSubworkflowService(
  dependencies: SubworkflowServiceDependencies,
): NonNullable<NodeRuntimeServices['subworkflow']> {
  return {
    async invoke(input) {
      if (input.signal?.aborted) {
        throw new NodeExecutionError({
          code: 'RUN_CANCELLED',
          message: '父运行已取消，无法继续执行子工作流。',
          nodeType: 'subworkflow',
          retryable: false,
        })
      }
      const version = await dependencies.resolveVersion({
        workflowId: input.workflowId,
        versionPolicy: input.versionPolicy,
        version: input.version,
        versionId: input.versionId,
      })
      const timeoutMs = Math.min(
        600_000,
        Math.max(1_000, input.timeoutMs ?? 300_000),
      )
      const child = await dependencies.beginRun({
        workflowId: input.workflowId,
        workflowVersionId: version.versionId,
        definition: version.definition,
        input: input.input,
        runKind: input.runKind,
        trigger: input.trigger,
        timeoutMs,
        metadata: {
          parentRunId: input.parentRunId,
          parentNodeId: input.parentNodeId,
          workflowDepth: input.depth,
          workflowPath: input.workflowPath,
          timeoutMs,
        },
      })

      const planResult = compileWorkflow(child.definition)
      if (!planResult.plan) {
        const error = {
          code: 'SUBWORKFLOW_COMPILE_FAILED',
          message: '子工作流无法生成执行计划。',
          retryable: false,
          details: { issues: planResult.validation.errors },
        }
        await dependencies.failRun(child.id, error)
        await dependencies.appendEvent?.(child.publicId, {
          type: 'run.failed',
          status: 'failed',
          payload: { error },
        })
        return {
          runId: child.publicId,
          status: 'failed' as const,
          error,
          versionId: version.versionId,
          version: version.version,
        }
      }

      try {
        await dependencies.startRun(child)
        const timeoutSignal = AbortSignal.timeout(timeoutMs)
        const signal = input.signal
          ? AbortSignal.any([input.signal, timeoutSignal])
          : timeoutSignal
        const context: NodeExecutionContext = {
          runId: child.publicId,
          userId: child.userId,
          workflowId: child.workflowPublicId,
          workflowVersionId: child.workflowVersionId ?? undefined,
          workflowDepth: input.depth,
          workflowPath: input.workflowPath,
          runKind: child.runKind,
          trigger: child.trigger,
          input: child.input,
          variables: structuredClone(input.variables ?? {}),
          outputs: {},
          services: dependencies.services,
          signal,
          async emit(event) {
            await dependencies.appendEvent?.(child.publicId, event)
          },
        }
        const result = await executeWorkflow({
          plan: planResult.plan,
          context,
          executors: dependencies.executors,
        })
        if (result.status === 'waiting') {
          const error = {
            code: 'SUBWORKFLOW_HUMAN_UNSUPPORTED',
            message: '子工作流包含人工介入，暂不支持在父运行内挂起。',
            retryable: false,
          }
          await dependencies.failRun(child.id, error)
          await dependencies.appendEvent?.(child.publicId, {
            type: 'run.failed',
            status: 'failed',
            payload: { error },
          })
          return {
            runId: child.publicId,
            status: 'failed' as const,
            error,
            versionId: version.versionId,
            version: version.version,
          }
        }
        const terminalResult = result as typeof result & {
          status: 'succeeded' | 'failed' | 'cancelled'
        }
        await dependencies.completeRun(child.id, terminalResult)
        await dependencies.appendEvent?.(child.publicId, {
          type:
            terminalResult.status === 'succeeded'
              ? 'run.completed'
              : terminalResult.status === 'failed'
                ? 'run.failed'
                : 'run.cancelled',
          status: terminalResult.status,
          payload: {
            output: terminalResult.output,
            error: terminalResult.error,
            usage: terminalResult.usage,
          },
        })
        return {
          runId: child.publicId,
          status: terminalResult.status,
          output: terminalResult.output,
          usage: terminalResult.usage,
          error: terminalResult.error,
          versionId: version.versionId,
          version: version.version,
        }
      } catch (error) {
        await dependencies.failRun(child.id, error)
        await dependencies.appendEvent?.(child.publicId, {
          type: 'run.failed',
          status: 'failed',
          payload: {
            error:
              error instanceof Error
                ? {
                    code: 'SUBWORKFLOW_EXECUTION_FAILED',
                    message: error.message,
                  }
                : {
                    code: 'SUBWORKFLOW_EXECUTION_FAILED',
                    message: String(error),
                  },
          },
        })
        throw error
      }
    },
  }
}
