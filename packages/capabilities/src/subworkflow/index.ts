import {
  BaseNodeExecutor,
  NodeExecutionError,
  resolveVariables,
  type NodeExecutionContext,
} from '@ai-reflow/core'

type NodeConfig = Record<string, unknown>

/**
 * 调用同 workspace 内已发布工作流的子流程节点。
 */
export class SubworkflowExecutor extends BaseNodeExecutor<NodeConfig> {
  readonly type = 'subworkflow'

  /**
   * 解析版本、输入映射与递归限制后执行子工作流。
   *
   * @param context 父节点运行上下文。
   * @param config 子工作流节点配置。
   * @returns 子运行输出、运行 ID、状态和 usage。
   */
  protected async doExecute(
    context: NodeExecutionContext,
    config: NodeConfig,
  ) {
    if (!context.services?.subworkflow) {
      throw new NodeExecutionError({
        code: 'SUBWORKFLOW_RUNTIME_NOT_CONFIGURED',
        message: '运行环境未提供子工作流执行服务。',
        nodeType: this.type,
      })
    }

    const nodeId = context.currentNodeId ?? 'subworkflow'
    const resolved = resolveVariables(config, scopeOf(context), {
      missingStrategy: 'keep',
    })
    const workflowId = requiredString(resolved, 'workflowId', this.type)
    const versionPolicy =
      resolved.versionPolicy === 'latest' ? 'latest' : 'pinned'
    const version = optionalPositiveInteger(resolved.version)
    const versionId = optionalString(resolved.versionId)
    if (versionPolicy === 'pinned' && !version && !versionId) {
      throw new NodeExecutionError({
        code: 'SUBWORKFLOW_VERSION_REQUIRED',
        message: '固定版本策略必须指定子工作流版本。',
        nodeType: this.type,
        details: { field: 'version' },
      })
    }

    const depth = (context.workflowDepth ?? 0) + 1
    const maxDepth = boundedInteger(resolved.maxDepth, 5, 1, 20)
    const workflowPath = context.workflowPath ?? [context.workflowId]
    const allowCycle = resolved.allowCycle === true
    if (!allowCycle && workflowPath.includes(workflowId)) {
      throw new NodeExecutionError({
        code: 'SUBWORKFLOW_CYCLE',
        message: `子工作流调用形成环路：${[...workflowPath, workflowId].join(' -> ')}。`,
        nodeType: this.type,
        details: { workflowPath: [...workflowPath, workflowId] },
      })
    }
    if (depth > maxDepth) {
      throw new NodeExecutionError({
        code: 'SUBWORKFLOW_DEPTH_EXCEEDED',
        message: `子工作流嵌套超过 ${maxDepth} 层。`,
        nodeType: this.type,
        details: { depth, maxDepth },
      })
    }

    const inputMapping = recordValue(resolved.inputMapping)
    const input = resolveVariables(inputMapping, scopeOf(context), {
      missingStrategy: 'keep',
    })
    const inheritWorkspace = resolved.inheritWorkspace !== false
    const result = await context.services.subworkflow.invoke({
      workflowId,
      versionPolicy,
      version,
      versionId,
      input,
      variables: inheritWorkspace ? structuredClone(context.variables) : {},
      timeoutMs: positiveInteger(resolved.timeoutMs),
      maxDepth,
      allowCycle,
      depth,
      workflowPath: [...workflowPath, workflowId],
      parentRunId: context.runId,
      parentNodeId: nodeId,
      runKind: context.runKind,
      trigger: context.trigger,
      signal: context.signal,
    })

    const output: Record<string, unknown> = {
      output: result.output ?? {},
      childRunId: result.runId,
      status: result.status,
      usage: result.usage ?? {},
    }
    if (result.status !== 'succeeded' || result.error) {
      const error = result.error ?? {
        code: 'SUBWORKFLOW_EXECUTION_FAILED',
        message: '子工作流执行失败。',
      }
      if (resolved.errorPropagation === 'collect') {
        return {
          output: { ...output, error },
          handle: 'error',
        }
      }
      throw new NodeExecutionError({
        code: 'SUBWORKFLOW_EXECUTION_FAILED',
        message: `子工作流执行失败：${error.message}`,
        nodeType: this.type,
        details: {
          childRunId: result.runId,
          status: result.status,
          error,
        },
      })
    }

    const outputMapping = recordValue(resolved.outputMapping)
    if (Object.keys(outputMapping).length) {
      const mapped = resolveVariables(
        outputMapping,
        {
          ...scopeOf(context),
          node: {
            ...context.outputs,
            [nodeId]: { output },
          },
        },
        { missingStrategy: 'keep' },
      )
      for (const [key, value] of Object.entries(mapped)) {
        context.variables[key] = value
      }
      output.mapped = mapped
    }
    return { output }
  }
}

/**
 * 构造父工作流变量作用域。
 *
 * @param context 节点运行上下文。
 * @returns 可用变量根对象。
 */
function scopeOf(context: NodeExecutionContext): Record<string, unknown> {
  return {
    input: context.input,
    node: context.outputs,
    vars: context.variables,
    run: {
      id: context.runId,
      kind: context.runKind,
      trigger: context.trigger,
    },
    workflow: {
      id: context.workflowId,
      version: context.workflowVersionId,
    },
  }
}

/**
 * 读取必填字符串配置。
 *
 * @param config 节点配置。
 * @param key 字段名。
 * @param nodeType 节点类型。
 * @returns 去除首尾空白后的字符串。
 */
function requiredString(
  config: NodeConfig,
  key: string,
  nodeType: string,
) {
  const value = optionalString(config[key])
  if (!value) {
    throw new NodeExecutionError({
      code: 'NODE_CONFIG_INVALID',
      message: `${nodeType}.${key} 必须是非空字符串。`,
      nodeType,
      details: { field: key },
    })
  }
  return value
}

/**
 * 将非空字符串去除首尾空白。
 *
 * @param value 原始值。
 * @returns 字符串或 undefined。
 */
function optionalString(value: unknown) {
  if (typeof value !== 'string') return undefined
  const trimmed = value.trim()
  return trimmed || undefined
}

/**
 * 读取对象配置，兼容旧的 JSON 字符串。
 *
 * @param value 原始配置。
 * @returns 普通对象。
 */
function recordValue(value: unknown): Record<string, unknown> {
  if (value && typeof value === 'object' && !Array.isArray(value)) {
    return value as Record<string, unknown>
  }
  if (typeof value !== 'string' || !value.trim()) return {}
  try {
    const parsed: unknown = JSON.parse(value)
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
      ? parsed as Record<string, unknown>
      : {}
  } catch {
    return {}
  }
}

/**
 * 将版本号规范化为正整数。
 *
 * @param value 原始版本值。
 * @returns 正整数或 undefined。
 */
function optionalPositiveInteger(value: unknown) {
  if (value === undefined || value === null || value === '') return undefined
  const parsed = Number(value)
  return Number.isInteger(parsed) && parsed > 0 ? parsed : undefined
}

/**
 * 读取可缺省正整数配置。
 *
 * @param value 原始值。
 * @returns 正整数或 undefined。
 */
function positiveInteger(value: unknown) {
  return optionalPositiveInteger(value)
}

/**
 * 读取有范围限制的正整数配置。
 *
 * @param value 原始值。
 * @param fallback 缺省值。
 * @param min 最小值。
 * @param max 最大值。
 * @returns 合法的整数。
 */
function boundedInteger(
  value: unknown,
  fallback: number,
  min: number,
  max: number,
) {
  const parsed = Number(value)
  if (!Number.isFinite(parsed)) return fallback
  return Math.min(max, Math.max(min, Math.trunc(parsed)))
}
