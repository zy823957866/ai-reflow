import { createHash } from 'node:crypto'
import type {
  ValidationIssue,
  ValidationResult,
  WorkflowDefinition,
  WorkflowNode,
} from './types'

/**
 * 当前工作流 schema 支持的内置节点类型。
 *
 * server 的模板依赖检查和设计器校验共用此清单，避免出现第二份节点目录。
 */
export const WORKFLOW_NODE_TYPES = new Set([
  'start',
  'output',
  'llm',
  'image-generation',
  'http',
  'question-classifier',
  'tool',
  'plugin',
  'knowledge',
  'skill',
  'condition',
  'template',
  'variable',
  'data-transform',
  'document',
  'parallel',
  'agent',
  'loop',
  'subworkflow',
  'human',
  'wait',
  'code',
  'database',
  'file',
])

const OUTPUT_HANDLES: Record<string, Set<string>> = {
  start: new Set(['out']),
  output: new Set(['out']),
  llm: new Set(['out']),
  'image-generation': new Set(['out']),
  http: new Set(['out']),
  tool: new Set(['out']),
  plugin: new Set(['out']),
  knowledge: new Set(['out']),
  skill: new Set(['out']),
  condition: new Set(['true', 'false', 'default']),
  template: new Set(['out']),
  variable: new Set(['out']),
  'data-transform': new Set(['out']),
  document: new Set(['out']),
  parallel: new Set(['join', 'error']),
  agent: new Set(['out']),
  loop: new Set(['body', 'done']),
  subworkflow: new Set(['out', 'error']),
  human: new Set(['submitted', 'approved', 'rejected', 'timeout']),
  'question-classifier': new Set(['fallback']),
  wait: new Set(['out']),
  code: new Set(['out']),
  database: new Set(['out']),
  file: new Set(['out']),
}

/**
 * 校验工作流定义的结构、端口、可达性和有向无环约束。
 *
 * 本函数不依赖浏览器注册表，server、worker 与设计器可以复用同一套
 * 结构化错误码。
 *
 * @param definition 待校验工作流定义。
 * @returns 结构化错误与警告。
 */
export function validateWorkflowDefinition(
  definition: WorkflowDefinition,
): ValidationResult {
  const errors: ValidationIssue[] = []
  const warnings: ValidationIssue[] = []
  const nodeIds = new Set<string>()
  const nodeMap = new Map(definition.nodes.map((node) => [node.id, node]))
  const edgeIds = new Set<string>()

  for (const node of definition.nodes) {
    if (nodeIds.has(node.id)) {
      errors.push({
        code: 'NODE_ID_DUPLICATE',
        message: `节点 ID ${node.id} 重复。`,
        nodeId: node.id,
        field: 'id',
      })
    }
    nodeIds.add(node.id)
    if (!WORKFLOW_NODE_TYPES.has(node.type)) {
      errors.push({
        code: 'NODE_TYPE_UNKNOWN',
        message: `找不到节点类型 ${node.type} 的 Manifest。`,
        nodeId: node.id,
        field: 'type',
      })
    }
    if (!node.title.trim()) {
      errors.push({
        code: 'NODE_TITLE_MISSING',
        message: '节点标题不能为空。',
        nodeId: node.id,
        field: 'title',
      })
    }
    if (node.type === 'tool' && isMcpToolConfig(node.config)) {
      const toolName =
        firstNonEmptyString(node.config.toolName)
        ?? firstNonEmptyString(node.config.toolNames)
      if (!toolName) {
        errors.push({
          code: 'NODE_CONFIG_INVALID',
          message: 'MCP 工具必须选择一个可用工具。',
          nodeId: node.id,
          field: 'toolName',
        })
      }
    }
    if (node.type === 'http') {
      validateHttpNodeConfig(node, errors)
    }
    if (node.type === 'question-classifier') {
      validateQuestionClassifierConfig(node, errors)
    }
    if (node.type === 'subworkflow') {
      validateSubworkflowNodeConfig(node, errors)
    }
    if (node.type === 'plugin') {
      const entryId = firstNonEmptyString(node.config.entryId)
      const methodId = firstNonEmptyString(node.config.methodId)
      if (!entryId || !methodId) {
        warnings.push({
          code: 'PLUGIN_METHOD_MISSING',
          message: '插件节点尚未选择插件方法。',
          nodeId: node.id,
          field: 'pluginMethod',
          severity: 'warning',
        })
      }
    }
  }

  const startNodes = definition.nodes.filter((node) => node.type === 'start')
  const terminalNodes = definition.nodes.filter((node) => node.type === 'output')
  if (startNodes.length !== 1) {
    errors.push({
      code: startNodes.length ? 'START_MULTIPLE' : 'START_MISSING',
      message: startNodes.length
        ? `工作流检测到 ${startNodes.length} 个开始节点，只允许一个。`
        : '工作流必须有且只有一个开始节点。',
      nodeId: startNodes[1]?.id,
    })
  }
  if (!terminalNodes.length) {
    errors.push({
      code: 'TERMINAL_MISSING',
      message: '工作流至少需要一个输出节点。',
    })
  }
  for (const node of terminalNodes) {
    const outputs = node.config.outputs
    const configured =
      outputs
      && typeof outputs === 'object'
      && !Array.isArray(outputs)
      && Object.keys(outputs as Record<string, unknown>).length > 0
    const legacy =
      node.config.outputMapping !== undefined
      || (typeof node.config.content === 'string' && node.config.content.trim() !== '')
    if (!configured && !legacy) {
      warnings.push({
        code: 'OUTPUT_PARAMS_EMPTY',
        message: '输出节点尚未配置输出参数，运行结果将是空对象。',
        nodeId: node.id,
        field: 'outputs',
        severity: 'warning',
      })
    }
  }

  const outgoing = new Map<string, string[]>()
  const incoming = new Map<string, string[]>()
  for (const edge of definition.edges) {
    if (edgeIds.has(edge.id)) {
      errors.push({
        code: 'EDGE_ID_DUPLICATE',
        message: `连线 ID ${edge.id} 重复。`,
        edgeId: edge.id,
        field: 'id',
      })
    }
    edgeIds.add(edge.id)
    const source = nodeMap.get(edge.source)
    const target = nodeMap.get(edge.target)
    if (!source || !target) {
      errors.push({
        code: 'EDGE_NODE_MISSING',
        message: '连线引用了不存在的节点。',
        edgeId: edge.id,
        field: !source ? 'source' : 'target',
      })
      continue
    }
    if (source.id === target.id) {
      errors.push({
        code: 'EDGE_SELF_LOOP',
        message: '节点不能直接连接到自身。',
        edgeId: edge.id,
        nodeId: source.id,
      })
    }
    if (
      edge.sourceHandle
      && !outputHandlesForNode(source).has(edge.sourceHandle)
    ) {
      errors.push({
        code: 'EDGE_HANDLE_MISMATCH',
        message: `${source.title} 不存在输出端口 ${edge.sourceHandle}。`,
        edgeId: edge.id,
        nodeId: source.id,
        field: 'sourceHandle',
      })
    }
    if (source.type === 'start') {
      const hasIncoming = definition.edges.some((candidate) => candidate.target === source.id)
      if (hasIncoming) {
        errors.push({
          code: 'START_HAS_INPUT_EDGE',
          message: '开始节点不能有输入连线。',
          nodeId: source.id,
        })
      }
    }
    outgoing.set(edge.source, [...(outgoing.get(edge.source) ?? []), edge.target])
    incoming.set(edge.target, [...(incoming.get(edge.target) ?? []), edge.source])
  }

  const cycle = findCycle(definition.nodes.map((node) => node.id), outgoing)
  if (cycle.length) {
    errors.push({
      code: 'WORKFLOW_CYCLE',
      message: `工作流包含环路：${cycle.join(' -> ')}。`,
      nodeId: cycle[0],
    })
  }

  if (startNodes.length === 1) {
    const reachable = walkFrom(startNodes[0].id, outgoing)
    for (const node of definition.nodes) {
      if (!reachable.has(node.id)) {
        warnings.push({
          code: 'NODE_UNREACHABLE',
          message: `${node.title} 从开始节点不可达。`,
          nodeId: node.id,
          severity: 'warning',
        })
      }
      if (
        node.type !== 'output' &&
        node.type !== 'start' &&
        !outgoing.has(node.id)
      ) {
        warnings.push({
          code: 'NODE_NO_OUTGOING_EDGE',
          message: `${node.title} 没有后续节点。`,
          nodeId: node.id,
          severity: 'warning',
        })
      }
      if (node.type !== 'start' && !incoming.has(node.id)) {
        warnings.push({
          code: 'NODE_NO_INCOMING_EDGE',
          message: `${node.title} 没有上游节点。`,
          nodeId: node.id,
          severity: 'warning',
        })
      }
    }
  }

  return {
    valid: errors.length === 0,
    errors,
    warnings,
  }
}

/**
 * 校验子工作流节点是否选择了目标和固定版本。
 *
 * @param node 子工作流节点。
 * @param errors 结构化错误收集器。
 */
function validateSubworkflowNodeConfig(
  node: WorkflowDefinition['nodes'][number],
  errors: ValidationIssue[],
) {
  const workflowId = firstNonEmptyString(node.config.workflowId)
  if (!workflowId) {
    errors.push({
      code: 'NODE_CONFIG_INVALID',
      message: '子工作流节点必须选择要调用的工作流。',
      nodeId: node.id,
      field: 'workflowId',
    })
  }
  const versionPolicy =
    node.config.versionPolicy === 'latest' ? 'latest' : 'pinned'
  const version = Number(node.config.version)
  const versionId = firstNonEmptyString(node.config.versionId)
  if (
    versionPolicy === 'pinned'
    && !versionId
    && (!Number.isInteger(version) || version <= 0)
  ) {
    errors.push({
      code: 'SUBWORKFLOW_VERSION_REQUIRED',
      message: '固定版本策略必须指定子工作流版本。',
      nodeId: node.id,
      field: 'version',
    })
  }
}

/**
 * 计算规范化工作流定义的 SHA-256。
 * @param definition 工作流定义。
 * @returns `sha256:` 前缀摘要。
 */
export function hashWorkflowDefinition(definition: WorkflowDefinition) {
  return `sha256:${createHash('sha256')
    .update(stableStringify(definition))
    .digest('hex')}`
}

/**
 * 递归生成键顺序稳定的 JSON 字符串。
 * @param value 任意 JSON 兼容值。
 * @returns 稳定序列化文本。
 */
function stableStringify(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(',')}]`
  if (value && typeof value === 'object') {
    const entries = Object.entries(value as Record<string, unknown>)
      .sort(([left], [right]) => left.localeCompare(right))
      .map(([key, item]) => `${JSON.stringify(key)}:${stableStringify(item)}`)
    return `{${entries.join(',')}}`
  }
  return JSON.stringify(value)
}

/**
 * 从指定节点搜索有向图环。
 * @param nodeIds 全部节点 ID。
 * @param outgoing 邻接表。
 * @returns 首个环路；无环时返回空数组。
 */
function findCycle(nodeIds: string[], outgoing: Map<string, string[]>) {
  const visited = new Set<string>()
  const active = new Set<string>()
  const stack: string[] = []

  /**
   * 深度优先遍历单个节点。
   * @param nodeId 当前节点。
   * @returns 是否发现环。
   */
  function visit(nodeId: string): boolean {
    if (active.has(nodeId)) {
      const start = stack.indexOf(nodeId)
      stack.slice(start).concat(nodeId).forEach((item, index, all) => {
        if (index === all.length - 1) stack.splice(start, stack.length - start)
      })
      return true
    }
    if (visited.has(nodeId)) return false
    visited.add(nodeId)
    active.add(nodeId)
    stack.push(nodeId)
    for (const target of outgoing.get(nodeId) ?? []) {
      if (visit(target)) return true
    }
    active.delete(nodeId)
    stack.pop()
    return false
  }

  for (const nodeId of nodeIds) {
    if (visit(nodeId)) return stack
  }
  return []
}

/**
 * 计算从起点可达的节点集合。
 * @param start 起点节点 ID。
 * @param outgoing 邻接表。
 * @returns 可达节点集合。
 */
function walkFrom(start: string, outgoing: Map<string, string[]>) {
  const reachable = new Set<string>()
  const queue = [start]
  while (queue.length) {
    const current = queue.shift()!
    if (reachable.has(current)) continue
    reachable.add(current)
    queue.push(...(outgoing.get(current) ?? []))
  }
  return reachable
}

/**
 * 判断工具节点是否使用 MCP 配置。
 *
 * @param config 工具节点配置。
 * @returns 是否为 MCP 工具。
 */
function isMcpToolConfig(config: Record<string, unknown>) {
  return config.kind === 'mcp' || typeof config.serverId === 'string'
}

/**
 * 读取问题分类节点中有效且非重复的类别 ID。
 *
 * @param config 节点配置。
 * @returns 类别 ID 列表。
 */
function questionClassifierClassIds(config: Record<string, unknown>) {
  const classes = Array.isArray(config.classes) ? config.classes : []
  return classes
    .filter((item): item is Record<string, unknown> => Boolean(item) && typeof item === 'object')
    .map((item) => String(item.id ?? '').trim())
}

/**
 * 返回节点允许的输出端口，问题分类按类别配置动态展开。
 *
 * @param node 工作流节点。
 * @returns 允许连接的输出端口集合。
 */
function outputHandlesForNode(node: WorkflowNode) {
  if (node.type !== 'question-classifier') {
    return OUTPUT_HANDLES[node.type] ?? new Set<string>()
  }
  return new Set([
    ...questionClassifierClassIds(node.config)
      .filter(Boolean)
      .map((id) => `class.${id}`),
    'fallback',
  ])
}

/**
 * 校验问题分类节点的类别数量、ID 唯一性和保留字。
 *
 * @param node 问题分类节点。
 * @param errors 结构化错误收集器。
 */
function validateQuestionClassifierConfig(
  node: WorkflowNode,
  errors: ValidationIssue[],
) {
  const config = node.config
  if (typeof config.modelConnectionId !== 'string' || !config.modelConnectionId.trim()) {
    errors.push({
      code: 'QUESTION_CLASSIFIER_MODEL_REQUIRED',
      message: '问题分类节点必须选择模型。',
      nodeId: node.id,
      field: 'modelConnectionId',
    })
  }
  if (typeof config.input !== 'string' || !config.input.trim()) {
    errors.push({
      code: 'QUESTION_CLASSIFIER_INPUT_REQUIRED',
      message: '问题分类节点必须填写输入问题。',
      nodeId: node.id,
      field: 'input',
    })
  }
  const ids = questionClassifierClassIds(config)
  if (!ids.length || ids.length > 32) {
    errors.push({
      code: 'QUESTION_CLASSIFIER_CLASSES_INVALID',
      message: '问题分类节点必须配置 1 至 32 个类别。',
      nodeId: node.id,
      field: 'classes',
    })
  }
  const seen = new Set<string>()
  for (const id of ids) {
    if (!id) {
      errors.push({
        code: 'QUESTION_CLASSIFIER_CLASS_ID_REQUIRED',
        message: '问题分类的类别 ID 不能为空。',
        nodeId: node.id,
        field: 'classes',
      })
      continue
    }
    if (id === 'fallback') {
      errors.push({
        code: 'QUESTION_CLASSIFIER_CLASS_RESERVED',
        message: '类别 ID fallback 为系统保留值。',
        nodeId: node.id,
        field: 'classes',
      })
    }
    if (seen.has(id)) {
      errors.push({
        code: 'QUESTION_CLASSIFIER_CLASSES_DUPLICATE',
        message: `问题类别 ID ${id} 重复。`,
        nodeId: node.id,
        field: 'classes',
      })
    }
    seen.add(id)
  }
}

/**
 * 校验 HTTP 请求节点的 URL 与输出变量名。
 *
 * @param node HTTP 节点。
 * @param errors 结构化错误收集器。
 */
function validateHttpNodeConfig(
  node: WorkflowDefinition['nodes'][number],
  errors: ValidationIssue[],
) {
  const url =
    typeof node.config.url === 'string' ? node.config.url.trim() : ''
  if (!url) {
    errors.push({
      code: 'HTTP_URL_MISSING',
      message: 'HTTP 请求节点必须填写请求 URL。',
      nodeId: node.id,
      field: 'url',
    })
  } else if (!url.includes('{{') && !url.includes('secret://')) {
    try {
      const parsed = new URL(url)
      if (!['http:', 'https:'].includes(parsed.protocol)) {
        throw new Error('unsupported protocol')
      }
    } catch {
      errors.push({
        code: 'HTTP_URL_INVALID',
        message: 'HTTP 请求 URL 必须是完整的 http:// 或 https:// 地址。',
        nodeId: node.id,
        field: 'url',
      })
    }
  }

  const seen = new Set<string>()
  for (const item of normalizeHttpOutputConfig(node.config.outputs)) {
    if (!/^[^\s.$]+$/.test(item.name)) {
      errors.push({
        code: 'HTTP_OUTPUT_NAME_INVALID',
        message: `HTTP 输出变量名 ${item.name} 不能包含空白、点号或 $。`,
        nodeId: node.id,
        field: 'outputs',
      })
    } else if (seen.has(item.name)) {
      errors.push({
        code: 'HTTP_OUTPUT_NAME_DUPLICATE',
        message: `HTTP 输出变量名 ${item.name} 重复。`,
        nodeId: node.id,
        field: 'outputs',
      })
    }
    seen.add(item.name)
  }
}

/**
 * 读取 HTTP 输出参数名称，兼容数组和旧版对象映射。
 *
 * @param value 节点 outputs 配置。
 * @returns 输出参数列表。
 */
function normalizeHttpOutputConfig(value: unknown) {
  if (Array.isArray(value)) {
    return value.flatMap((item) => {
      if (!item || typeof item !== 'object' || Array.isArray(item)) return []
      const name =
        typeof (item as Record<string, unknown>).name === 'string'
          ? String((item as Record<string, unknown>).name).trim()
          : ''
      return name ? [{ name }] : []
    })
  }
  if (value && typeof value === 'object') {
    return Object.keys(value as Record<string, unknown>)
      .map((name) => name.trim())
      .filter(Boolean)
      .map((name) => ({ name }))
  }
  return []
}

/**
 * 读取配置中的首个非空字符串。
 *
 * @param value 字符串或字符串数组。
 * @returns 去除首尾空白后的首个非空值。
 */
function firstNonEmptyString(value: unknown) {
  const values = Array.isArray(value) ? value : [value]
  for (const item of values) {
    if (typeof item === 'string' && item.trim()) return item.trim()
  }
  return undefined
}
