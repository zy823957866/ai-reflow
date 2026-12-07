import type {
  WorkflowCallParameter,
  WorkflowDefinition,
} from '@/shared/types'

/**
 * 从被调用工作流的开始节点提取外部输入参数。
 * @param definition 被调用工作流定义。
 * @returns 按 Schema 属性顺序排列的调用参数。
 */
export function workflowCallParametersFromDefinition(
  definition: WorkflowDefinition,
): WorkflowCallParameter[] {
  const start = definition.nodes.find((node) => node.type === 'start')
  const schema = start?.config.inputSchema
  if (!schema || typeof schema !== 'object' || Array.isArray(schema)) return []

  const record = schema as Record<string, unknown>
  const properties = record.properties
  if (!properties || typeof properties !== 'object' || Array.isArray(properties)) {
    return []
  }

  const required = new Set(
    Array.isArray(record.required)
      ? record.required.filter((item): item is string => typeof item === 'string')
      : [],
  )

  return Object.entries(properties as Record<string, unknown>).map(([name, value]) => {
    const field = value && typeof value === 'object' && !Array.isArray(value)
      ? value as Record<string, unknown>
      : {}
    const type = Array.isArray(field.type)
      ? field.type.map(String).join(' | ')
      : String(field.type ?? 'string')
    const enumValues = Array.isArray(field.enum)
      ? field.enum.map(String)
      : undefined

    return {
      name,
      type,
      required: required.has(name),
      description: typeof field.description === 'string' ? field.description : undefined,
      defaultValue: field.default,
      enum: enumValues,
    }
  })
}
