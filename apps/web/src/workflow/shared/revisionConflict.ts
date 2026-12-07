import type { WorkflowDefinition } from '@/shared/types'

export interface RevisionConflictDetails {
  currentRevision: number
  currentDefinition: WorkflowDefinition
  currentSavedAt?: string
}

export type RevisionConflictResolution =
  | { action: 'adopt'; revision: number; savedAt?: string }
  | { action: 'retry'; revision: number }
  | { action: 'conflict' }

/**
 * 把服务端 details 收敛为可安全处理的冲突快照。
 *
 * @param details API 错误中的附加信息。
 * @returns 合法冲突快照；字段缺失时返回 null。
 */
export function readRevisionConflictDetails(
  details: unknown,
): RevisionConflictDetails | null {
  if (!details || typeof details !== 'object') return null
  const record = details as Record<string, unknown>
  if (
    typeof record.currentRevision !== 'number'
    || !record.currentDefinition
    || typeof record.currentDefinition !== 'object'
  ) {
    return null
  }
  return {
    currentRevision: record.currentRevision,
    currentDefinition: record.currentDefinition as WorkflowDefinition,
    currentSavedAt:
      typeof record.currentSavedAt === 'string' ? record.currentSavedAt : undefined,
  }
}

/**
 * 用稳定键排序比较两份工作流定义。
 *
 * @param left 第一份定义。
 * @param right 第二份定义。
 * @returns 两份定义内容是否完全一致。
 */
export function isSameWorkflowDefinition(left: unknown, right: unknown) {
  return stableSerialize(left) === stableSerialize(right)
}

/**
 * 根据服务端当前草稿决定冲突是否可自动恢复。
 *
 * @param input 本地待保存定义、上次已保存定义和服务端冲突快照。
 * @returns 可直接采用服务端版本、自动重试或保留冲突提示。
 */
export function resolveRevisionConflict(input: {
  pendingDefinition: WorkflowDefinition
  lastSavedDefinition: WorkflowDefinition
  details: RevisionConflictDetails
}): RevisionConflictResolution {
  const { pendingDefinition, lastSavedDefinition, details } = input
  if (isSameWorkflowDefinition(pendingDefinition, details.currentDefinition)) {
    return {
      action: 'adopt',
      revision: details.currentRevision,
      savedAt: details.currentSavedAt,
    }
  }
  if (isSameWorkflowDefinition(lastSavedDefinition, details.currentDefinition)) {
    return { action: 'retry', revision: details.currentRevision }
  }
  return { action: 'conflict' }
}

function stableSerialize(value: unknown): string {
  return JSON.stringify(sortValue(value))
}

function sortValue(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(sortValue)
  if (!value || typeof value !== 'object') return value
  return Object.fromEntries(
    Object.entries(value as Record<string, unknown>)
      .sort(([left], [right]) => left.localeCompare(right))
      .map(([key, item]) => [key, sortValue(item)]),
  )
}
