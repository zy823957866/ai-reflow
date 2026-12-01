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

export type OutputFieldType =
  | 'string'
  | 'number'
  | 'integer'
  | 'boolean'
  | 'object'
  | 'array'

export interface OutputFieldDraft {
  id: string
  name: string
  type: OutputFieldType
  required: boolean
  description: string
  children?: OutputFieldDraft[]
  item?: {
    type: OutputFieldType
    description?: string
    children?: OutputFieldDraft[]
    jsonSchemaExtras?: Record<string, unknown>
  }
  jsonSchemaExtras?: Record<string, unknown>
}

const outputFieldTypes = new Set<OutputFieldType>([
  'string',
  'number',
  'integer',
  'boolean',
  'object',
  'array',
])

const advancedSchemaKeys = new Set([
  '$ref',
  '$schema',
  '$defs',
  'definitions',
  'oneOf',
  'anyOf',
  'allOf',
  'not',
  'if',
  'then',
  'else',
  'patternProperties',
  'dependentSchemas',
])

const knownFieldKeys = new Set([
  'type',
  'description',
  'properties',
  'required',
  'items',
])

/**
 * 把 JSON Schema 转成可递归编辑的字段草稿。
 *
 * @param schema 已保存的输出 Schema。
 * @returns 字段草稿和字段视图是否支持该结构。
 */
export function parseOutputSchema(
  schema?: Record<string, unknown>,
): { fields: OutputFieldDraft[]; supported: boolean } {
  if (!schema || !Object.keys(schema).length) {
    return { fields: [], supported: true }
  }
  try {
    assertNoAdvancedSchema(schema)
    const rootType = schemaType(schema)
    if (rootType !== 'object') {
      return { fields: [], supported: false }
    }
    return {
      fields: parseObjectFields(schema, 'root'),
      supported: true,
    }
  } catch {
    return { fields: [], supported: false }
  }
}

/**
 * 把字段草稿构造成标准 JSON Schema。
 *
 * @param fields 顶层字段。
 * @returns 对象类型 JSON Schema。
 */
export function buildOutputSchema(
  fields: OutputFieldDraft[],
): Record<string, unknown> {
  return {
    type: 'object',
    properties: buildProperties(fields, 'root'),
    ...(fields.some((field) => field.required)
      ? {
          required: fields
            .filter((field) => field.required)
            .map((field) => field.name),
        }
      : {}),
  }
}

/**
 * 序列化输出 Schema，供 JSON 编辑器展示。
 *
 * @param fields 当前字段草稿。
 * @param modelValue 已保存的 Schema。
 * @returns 格式化后的 JSON；纯文本空输出返回空字符串。
 */
export function serializeOutputSchema(
  fields: OutputFieldDraft[],
  modelValue?: Record<string, unknown>,
) {
  if (fields.length) {
    return JSON.stringify(buildOutputSchema(fields), null, 2)
  }
  if (modelValue && Object.keys(modelValue).length) {
    return JSON.stringify(modelValue, null, 2)
  }
  return ''
}

/**
 * 创建空白输出字段，供编辑器新增行使用。
 *
 * @param type 初始类型。
 * @returns 新字段。
 */
export function createOutputField(
  type: OutputFieldType = 'string',
): OutputFieldDraft {
  return {
    id: globalThis.crypto?.randomUUID?.() ?? `field-${Date.now()}`,
    name: '',
    type,
    required: false,
    description: '',
    ...(type === 'object' ? { children: [] } : {}),
  }
}

/**
 * 解析对象字段列表。
 *
 * @param schema 对象 Schema。
 * @param path 当前字段路径。
 * @returns 字段草稿。
 */
function parseObjectFields(
  schema: Record<string, unknown>,
  path: string,
) {
  const properties = asSchemaRecord(schema.properties)
  const required = new Set(
    Array.isArray(schema.required)
      ? schema.required.filter(
          (item): item is string => typeof item === 'string',
        )
      : [],
  )
  return Object.entries(properties).map(([name, raw], index) =>
    parseField(name, raw, required.has(name), `${path}.${index}`),
  )
}

/**
 * 解析单个输出字段。
 *
 * @param name 字段名。
 * @param raw 字段 Schema。
 * @param required 是否必填。
 * @param path 稳定路径。
 * @returns 字段草稿。
 */
function parseField(
  name: string,
  raw: unknown,
  required: boolean,
  path: string,
): OutputFieldDraft {
  const schema = asSchemaRecord(raw)
  assertNoAdvancedSchema(schema)
  const type = schemaType(schema)
  if (!outputFieldTypes.has(type)) {
    throw new Error(`不支持的字段类型：${type}`)
  }
  const field: OutputFieldDraft = {
    id: `field-${path}`,
    name,
    type,
    required,
    description:
      typeof schema.description === 'string'
        ? schema.description
        : '',
    ...(type === 'object'
      ? { children: parseObjectFields(schema, path) }
      : {}),
  }
  const extras = schemaExtras(schema)
  if (Object.keys(extras).length) field.jsonSchemaExtras = extras
  if (type === 'array' && schema.items !== undefined) {
    const itemSchema = asSchemaRecord(schema.items)
    assertNoAdvancedSchema(itemSchema)
    const itemType = schemaType(itemSchema)
    if (!outputFieldTypes.has(itemType)) {
      throw new Error(`不支持的数组项类型：${itemType}`)
    }
    field.item = {
      type: itemType,
      ...(typeof itemSchema.description === 'string'
        ? { description: itemSchema.description }
        : {}),
      ...(itemType === 'object'
        ? { children: parseObjectFields(itemSchema, `${path}.item`) }
        : {}),
      ...(Object.keys(schemaExtras(itemSchema)).length
        ? { jsonSchemaExtras: schemaExtras(itemSchema) }
        : {}),
    }
  }
  return field
}

/**
 * 构造字段属性表并校验同层字段名唯一。
 *
 * @param fields 同层字段。
 * @param path 字段路径。
 * @returns JSON Schema properties。
 */
function buildProperties(
  fields: OutputFieldDraft[],
  path: string,
) {
  const names = new Set<string>()
  const properties: Record<string, unknown> = {}
  for (const field of fields) {
    const name = field.name.trim()
    if (!name) throw new Error('字段名不能为空。')
    if (names.has(name)) {
      throw new Error(`字段名重复：${path}.${name}`)
    }
    names.add(name)
    const schema: Record<string, unknown> = {
      ...(field.jsonSchemaExtras ?? {}),
      type: field.type,
      ...(field.description.trim()
        ? { description: field.description.trim() }
        : {}),
    }
    if (field.type === 'object') {
      schema.properties = buildProperties(
        field.children ?? [],
        `${path}.${name}`,
      )
      const required = (field.children ?? [])
        .filter((item) => item.required)
        .map((item) => item.name.trim())
      if (required.length) schema.required = required
    }
    if (field.type === 'array' && field.item) {
      const itemSchema: Record<string, unknown> = {
        ...(field.item.jsonSchemaExtras ?? {}),
        type: field.item.type,
        ...(field.item.description
          ? { description: field.item.description }
          : {}),
      }
      if (field.item.type === 'object') {
        itemSchema.properties = buildProperties(
          field.item.children ?? [],
          `${path}.${name}[]`,
        )
        const required = (field.item.children ?? [])
          .filter((item) => item.required)
          .map((item) => item.name.trim())
        if (required.length) itemSchema.required = required
      }
      schema.items = itemSchema
    }
    properties[name] = schema
  }
  return properties
}

/**
 * 判断 Schema 是否包含无法无损映射的高级组合。
 *
 * @param value 待检查 Schema。
 */
function assertNoAdvancedSchema(value: unknown) {
  if (Array.isArray(value)) {
    value.forEach(assertNoAdvancedSchema)
    return
  }
  if (!value || typeof value !== 'object') return
  const record = value as Record<string, unknown>
  for (const [key, child] of Object.entries(record)) {
    if (advancedSchemaKeys.has(key)) {
      throw new Error(`高级 Schema 关键字：${key}`)
    }
    assertNoAdvancedSchema(child)
  }
}

/**
 * 推断字段类型。
 *
 * @param schema 字段 Schema。
 * @returns 输出字段类型。
 */
function schemaType(schema: Record<string, unknown>): OutputFieldType {
  if (typeof schema.type === 'string') {
    return schema.type as OutputFieldType
  }
  if (schema.properties) return 'object'
  if (schema.items) return 'array'
  return 'string'
}

/**
 * 收集字段上不属于字段视图的合法关键字。
 *
 * @param schema 字段 Schema。
 * @returns 可原样写回的扩展关键字。
 */
function schemaExtras(schema: Record<string, unknown>) {
  return Object.fromEntries(
    Object.entries(schema).filter(([key]) => !knownFieldKeys.has(key)),
  )
}

/**
 * 将未知值收窄为 Schema 对象。
 *
 * @param value 未知值。
 * @returns 对象或空对象。
 */
function asSchemaRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? value as Record<string, unknown>
    : {}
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
