import { getNodeRegistration } from '@/shared/registry'
import { normalizeHttpOutputParams } from '@/shared/httpOutputs'
import type { WorkflowDefinition, WorkflowNode } from '@/shared/types'
import type {
  VariableGroup,
  VariableOption,
} from './types'

/**
 * 构建当前节点可引用的上游变量分组。
 * @param definition 工作流定义。
 * @param nodeId 当前节点 ID。
 * @returns 用户输入、可达上游节点与系统变量。
 */
export function buildWorkflowVariableGroups(
  definition: WorkflowDefinition,
  nodeId: string,
): VariableGroup[] {
  const nodeMap = new Map(definition.nodes.map((node) => [node.id, node]))
  const groups: VariableGroup[] = []
  const start = definition.nodes.find((node) => node.type === 'start')
  const inputOptions = start ? startInputOptions(start) : []
  if (inputOptions.length) {
    groups.push({
      id: 'user-input',
      label: '用户输入',
      kind: 'input',
      options: inputOptions,
    })
  }

  for (const id of collectUpstreamNodeIds(definition, nodeId)) {
    const node = nodeMap.get(id)
    if (!node || node.type === 'start') continue
    const options = nodeOutputOptions(node)
    if (!options.length) continue
    groups.push({
      id: `node:${node.id}`,
      label: node.title,
      kind: 'node',
      options,
    })
  }

  groups.push({
    id: 'system',
    label: '系统',
    kind: 'system',
    options: [
      {
        path: '$run.id',
        label: 'run.id',
        type: 'string',
        description: '运行记录 ID',
      },
      {
        path: '$run.kind',
        label: 'run.kind',
        type: 'string',
        description: '运行类型',
      },
      {
        path: '$run.trigger',
        label: 'run.trigger',
        type: 'string',
        description: '触发来源',
      },
      {
        path: '$workflow.id',
        label: 'workflow.id',
        type: 'string',
        description: '工作流 ID',
      },
      {
        path: '$workflow.version',
        label: 'workflow.version',
        type: 'string',
        description: '工作流版本',
      },
    ],
  })
  return groups
}

/**
 * 从开始节点输入 Schema 读取用户输入变量。
 *
 * Webhook 模式优先读取请求 Body 的定义，避免与手动输入 Schema 不一致时
 * 遗漏 Webhook 实际传入的字段。
 *
 * @param start 开始节点。
 * @returns 输入字段变量。
 */
function startInputOptions(start: WorkflowNode): VariableOption[] {
  const schema = inputSchemaFor(start.config)
  const properties = schemaProperties(schema)
  if (!properties) {
    return [{
      path: '$input',
      label: 'input',
      type: 'object',
      description: '运行输入对象',
    }]
  }
  return Object.entries(properties as Record<string, unknown>).map(
    ([name, raw]) => {
      const field =
        raw && typeof raw === 'object' && !Array.isArray(raw)
          ? (raw as Record<string, unknown>)
          : {}
      return {
        path: `$input.${name}`,
        label: name,
        type: schemaType(field.type),
        description:
          typeof field.description === 'string'
            ? field.description
            : typeof field.title === 'string'
              ? field.title
              : undefined,
      }
    },
  )
}

/**
 * 选择当前入口实际使用的输入 Schema。
 * @param config 开始节点配置。
 * @returns Webhook Body、手动输入或旧版 Webhook Schema。
 */
function inputSchemaFor(config: Record<string, unknown>) {
  if (String(config.entryMode ?? 'manual') !== 'webhook') {
    return config.inputSchema
  }
  if (schemaProperties(config.webhookBodySchema)) {
    return config.webhookBodySchema
  }
  if (schemaProperties(config.webhookBody)) {
    return config.webhookBody
  }
  return config.inputSchema
}

/**
 * 读取 Schema 的 properties 对象。
 * @param schema 待读取 Schema。
 * @returns 字段定义对象或 undefined。
 */
function schemaProperties(schema: unknown) {
  if (!schema || typeof schema !== 'object' || Array.isArray(schema)) {
    return undefined
  }
  const properties = (schema as Record<string, unknown>).properties
  return properties && typeof properties === 'object' && !Array.isArray(properties)
    ? properties as Record<string, unknown>
    : undefined
}

/**
 * 从节点 Manifest 读取可引用输出字段。
 * @param node 上游节点。
 * @returns 输出字段变量。
 */
function nodeOutputOptions(node: WorkflowNode): VariableOption[] {
  if (node.type === 'http') {
    const httpOutputs = normalizeHttpOutputParams(node.config.outputs)
    if (httpOutputs.length) {
      return httpOutputs.map((field) => ({
        path: `$node.${node.id}.output.${field.name}`,
        label: field.name,
        type: field.type,
        description: field.description,
      }))
    }
  }
  const manifest = getNodeRegistration(node.type)?.manifest
  return (manifest?.outputFields ?? []).map((field) => ({
    path: `$node.${node.id}.output.${field.name}`,
    label: field.name,
    type: field.type,
    description: field.description,
  }))
}

/**
 * 反向遍历连线，返回当前节点的全部可达上游节点。
 * @param definition 工作流定义。
 * @param nodeId 当前节点 ID。
 * @returns 由近到远的上游节点 ID。
 */
function collectUpstreamNodeIds(
  definition: WorkflowDefinition,
  nodeId: string,
) {
  const incoming = new Map<string, string[]>()
  for (const edge of definition.edges) {
    incoming.set(edge.target, [
      ...(incoming.get(edge.target) ?? []),
      edge.source,
    ])
  }
  const result: string[] = []
  const visited = new Set([nodeId])
  const queue = [...(incoming.get(nodeId) ?? [])]
  while (queue.length) {
    const current = queue.shift()!
    if (visited.has(current)) continue
    visited.add(current)
    result.push(current)
    queue.push(...(incoming.get(current) ?? []))
  }
  return result
}

/**
 * 将 Schema 类型归一化为展示文本。
 * @param value Schema type。
 * @returns 类型名称。
 */
function schemaType(value: unknown) {
  if (Array.isArray(value)) {
    return value.map(String).join(' | ')
  }
  return typeof value === 'string' && value ? value : 'string'
}
