import type { McpToolOption } from '@/shared/types'

export type { McpToolOption }

export interface McpToolParameter {
  name: string
  label: string
  type: string
  required: boolean
  description?: string
  defaultValue?: unknown
}

export interface McpArgumentRowDraft {
  key: string
  value: unknown
  source: 'tool' | 'manual'
  label: string
  type: string
  required: boolean
  description?: string
  defaultValue?: unknown
}

/**
 * 读取工具 schema 的顶层参数定义。
 *
 * @param schema MCP 工具 inputSchema。
 * @returns 按声明顺序排列的参数。
 */
export function readMcpToolParameters(schema: unknown): McpToolParameter[] {
  const root = asRecord(schema)
  const properties = asRecord(root?.properties)
  if (!properties) return []

  const required = new Set(
    Array.isArray(root?.required)
      ? root.required.filter(
          (item): item is string => typeof item === 'string',
        )
      : [],
  )

  return Object.entries(properties).flatMap(([name, raw]) => {
    const definition = asRecord(raw)
    if (!definition) return []
    const title = typeof definition.title === 'string'
      ? definition.title.trim()
      : ''
    return [{
      name,
      label: title || name,
      type: readType(definition.type),
      required: required.has(name),
      ...(typeof definition.description === 'string'
        ? { description: definition.description }
        : {}),
      ...(Object.hasOwn(definition, 'default')
        ? { defaultValue: definition.default }
        : {}),
    }]
  })
}

/**
 * 根据 schema、旧值和旧参数行生成新的参数行。
 *
 * @param input schema、已有参数、当前行和手动参数保留开关。
 * @returns 工具参数行在前，手动参数行在后的新列表。
 */
export function buildMcpArgumentRows(input: {
  schema: unknown
  existingArguments?: Record<string, unknown>
  previousRows?: readonly McpArgumentRowDraft[]
  preserveManual?: boolean
}): McpArgumentRowDraft[] {
  const existing = input.existingArguments ?? {}
  const parameters = readMcpToolParameters(input.schema)
  const parameterNames = new Set(parameters.map((parameter) => parameter.name))
  const rows: McpArgumentRowDraft[] = parameters.map((parameter) => ({
    key: parameter.name,
    value: Object.hasOwn(existing, parameter.name)
      ? existing[parameter.name]
      : parameter.defaultValue,
    source: 'tool',
    label: parameter.label,
    type: parameter.type,
    required: parameter.required,
    ...(parameter.description
      ? { description: parameter.description }
      : {}),
    ...(Object.hasOwn(parameter, 'defaultValue')
      ? { defaultValue: parameter.defaultValue }
      : {}),
  }))

  if (input.preserveManual === false) return rows

  const seen = new Set(parameterNames)
  for (const row of input.previousRows ?? []) {
    const key = row.key.trim()
    if (row.source !== 'manual' || !key || seen.has(key)) continue
    seen.add(key)
    rows.push({ ...row, key })
  }
  return rows
}

/**
 * 把参数行转换为 MCP arguments。
 *
 * @param rows 参数行。
 * @returns 过滤空值后的参数对象。
 */
export function mcpArgumentsFromRows(
  rows: readonly Pick<McpArgumentRowDraft, 'key' | 'value'>[],
) {
  return Object.fromEntries(
    rows.flatMap((row) => {
      const key = row.key.trim()
      if (!key || !hasValue(row.value)) return []
      return [[key, row.value] as const]
    }),
  )
}

/**
 * 将 MCP 工具接口数据转换为设计器选项。
 *
 * @param tools MCP 工具列表。
 * @returns 仅包含启用工具的选项。
 */
export function toMcpToolOptions(
  tools: ReadonlyArray<{
    name: string
    title?: string
    enabled: boolean
    schema?: Record<string, unknown>
  }>,
): McpToolOption[] {
  return tools
    .filter((tool) => tool.enabled)
    .map((tool) => ({
      value: tool.name,
      label: tool.title || tool.name,
      schema: tool.schema ?? {},
    }))
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? value as Record<string, unknown>
    : null
}

function readType(value: unknown) {
  if (typeof value === 'string' && value.trim()) return value
  if (Array.isArray(value)) {
    const types = value.filter(
      (item): item is string => typeof item === 'string' && Boolean(item.trim()),
    )
    if (types.length) return types.join(' | ')
  }
  return 'any'
}

function hasValue(value: unknown) {
  return value !== undefined
    && value !== null
    && !(typeof value === 'string' && !value.trim())
}
