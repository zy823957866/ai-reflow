import type { ModelConnectionDto } from './api'

export type AgentKnowledgeStatus = 'ready' | 'indexing' | 'failed'

export interface AgentKnowledgeOption {
  id: string
  name: string
  description: string
  documents: number
  status: AgentKnowledgeStatus
}

export interface MultiSelectOption {
  id: string
  title: string
  description?: string
  disabled?: boolean
  unavailableReason?: string
}

export interface MultiSelectGroup {
  id: string
  label: string
  options: MultiSelectOption[]
}

export interface SelectedResourceItem {
  id: string
  title: string
  description?: string
}

/**
 * 从 API 异常提取可读文案。
 *
 * @param error 未知异常。
 * @param fallback 默认文案。
 * @returns 错误文案。
 */
export function requestError(error: unknown, fallback: string) {
  return error instanceof Error && error.message
    ? error.message
    : fallback
}

/**
 * 查询模型展示名。
 *
 * @param models 当前可用模型连接。
 * @param connectionId 模型连接 ID。
 * @returns 模型名或连接 ID。
 */
export function modelLabel(
  models: ModelConnectionDto[],
  connectionId: string,
) {
  return (
    models.find((model) => model.id === connectionId)?.model ??
    connectionId
  )
}

/**
 * 格式化 Agent 更新日期。
 *
 * @param value ISO 时间。
 * @returns 月日标签。
 */
export function formatAgentDate(value: string) {
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return ''
  return date.toLocaleDateString('zh-CN', {
    month: '2-digit',
    day: '2-digit',
  })
}
