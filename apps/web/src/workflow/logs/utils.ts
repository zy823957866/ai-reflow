import type { RunRecord, RunStatus } from '@/shared/types'

/**
 * 从数字字段读取有限 Token 数。
 *
 * @param value 待读取值。
 * @returns 合法 Token 数或 undefined。
 */
function finiteTokenCount(value: unknown) {
  const count = Number(value)
  return Number.isFinite(count) && count >= 0 ? count : undefined
}

/**
 * 递归汇总运行或节点 usage 中的 Token。
 *
 * @param usage 运行元数据中的 usage。
 * @returns 汇总 Token 数或 undefined。
 */
function tokenCountFromUsage(usage: unknown): number | undefined {
  const direct = finiteTokenCount(usage)
  if (direct !== undefined) return direct
  if (!usage || typeof usage !== 'object') return undefined

  const record = usage as Record<string, unknown>
  const total = finiteTokenCount(record.totalTokens)
  if (total !== undefined) return total

  const input = finiteTokenCount(record.inputTokens)
  const output = finiteTokenCount(record.outputTokens)
  if (input !== undefined || output !== undefined) {
    return (input ?? 0) + (output ?? 0)
  }

  const nested = Object.values(record)
    .map(tokenCountFromUsage)
    .filter((value): value is number => value !== undefined)
  return nested.length ? nested.reduce((sum, value) => sum + value, 0) : undefined
}

/**
 * 读取一次运行的总 Token 数。
 *
 * 优先使用服务端直接记录的总数，其次汇总 metadata.usage 中的节点用量。
 *
 * @param run 运行记录。
 * @returns Token 数或 undefined。
 */
export function runTokenCount(run: RunRecord) {
  const direct = finiteTokenCount(run.metadata.tokens)
  if (direct !== undefined) return direct

  const runUsage = tokenCountFromUsage(run.metadata.usage)
  if (runUsage !== undefined) return runUsage

  const nodeUsage = run.nodeRuns
    .map((node) => tokenCountFromUsage(node.usage))
    .filter((value): value is number => value !== undefined)
  return nodeUsage.length
    ? nodeUsage.reduce((sum, value) => sum + value, 0)
    : undefined
}

/**
 * 按状态过滤当前工作流运行。
 *
 * @param runs 运行记录。
 * @param status 目标状态或 all。
 * @returns 保留原顺序的过滤结果。
 */
export function filterRunsByStatus(
  runs: RunRecord[],
  status: RunStatus | 'all',
) {
  return status === 'all' ? runs : runs.filter((run) => run.status === status)
}

/**
 * 生成用户或账号列文案。
 *
 * @param run 运行记录。
 * @param currentUserName 当前登录用户名。
 * @returns 执行人、当前账号或系统。
 */
export function runActorLabel(run: RunRecord, currentUserName?: string) {
  const actor = run.metadata.actor
  return typeof actor === 'string' && actor.trim()
    ? actor
    : currentUserName?.trim() || '系统'
}

/**
 * 读取运行失败的可展示错误。
 *
 * 优先采用具体错误；运行级错误只有兜底信息时，回退到失败节点。
 *
 * @param run 运行记录。
 * @returns 错误码、消息和可选节点信息。
 */
export function runFailureSummary(run: RunRecord) {
  const failedNode = run.nodeRuns.find(
    (node) => node.status === 'failed' && node.error?.message,
  )
  const runError = run.error
  const runErrorIsOpaque =
    runError?.code === 'INTERNAL_ERROR'
    || runError?.message === '[object Object]'
  const error = runError && !runErrorIsOpaque
    ? runError
    : failedNode?.error ?? runError
  if (!error) return undefined

  const nodeId = runError && !runErrorIsOpaque
    ? runError.nodeId
    : failedNode?.nodeId ?? runError?.nodeId
  const nodeTitle = nodeId
    ? run.nodeRuns.find((node) => node.nodeId === nodeId)?.title
    : undefined
  return {
    code: error.code,
    message: error.message,
    ...(nodeId ? { nodeId } : {}),
    ...(nodeTitle ? { nodeTitle } : {}),
  }
}
