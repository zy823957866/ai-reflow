import type { ModelConnectionDto } from './api'
import type {
  BrowserControlState,
  ToolTimelineDetail,
  ToolTimelineItem,
} from './types'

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
  defaultValue?: unknown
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
  'default',
  'properties',
  'required',
  'items',
])

const rootKnownKeys = new Set([
  'type',
  'properties',
  'required',
])

const zodFieldNamePattern = /^[A-Za-z_$][A-Za-z0-9_$]*$/

const browserControlToolPattern = /^local__browser[-_]use$/

const browserControlActionPatterns: Array<{
  label: string
  pattern: RegExp
}> = [
  { label: '打开网页', pattern: /\b(?:new_tab|goto_url|goto)\s*\(/g },
  {
    label: '点击页面',
    pattern: /(?:click_at_xy|\bclick)\s*\(|\.click\s*\(/g,
  },
  {
    label: '输入文本',
    pattern: /(?:type_text|insert_text|Input\.insertText)/g,
  },
  {
    label: '截取页面',
    pattern: /(?:capture_screenshot|\bscreenshot)\s*\(/g,
  },
  { label: '上传文件', pattern: /upload_file\s*\(/g },
  { label: '切换页面', pattern: /activate_tab\s*\(/g },
  { label: '等待页面加载', pattern: /wait_for_load\s*\(/g },
  {
    label: '读取页面',
    pattern: /(?:page_info\s*\(|Accessibility\.getFullAXTree|\bjs\s*\()/g,
  },
]

/**
 * 把 JSON Schema 转成可递归编辑的字段草稿。
 *
 * @param schema 已保存的输出 Schema。
 * @returns 字段草稿和字段视图是否支持该结构。
 */
export function parseOutputSchema(
  schema?: Record<string, unknown>,
): {
  fields: OutputFieldDraft[]
  supported: boolean
  rootExtras?: Record<string, unknown>
} {
  if (!schema || !Object.keys(schema).length) {
    return { fields: [], supported: true }
  }
  try {
    assertNoAdvancedSchema(schema)
    const rootType = schemaType(schema)
    if (rootType !== 'object') {
      return { fields: [], supported: false }
    }
    assertObjectShape(schema)
    const rootExtras = schemaExtras(schema, rootKnownKeys)
    return {
      fields: parseObjectFields(schema, 'root'),
      supported: true,
      ...(Object.keys(rootExtras).length ? { rootExtras } : {}),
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
  rootExtras: Record<string, unknown> = {},
): Record<string, unknown> {
  return {
    ...rootExtras,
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
 * 构造可保存的输出 Schema；没有任何内容时返回 undefined。
 *
 * @param fields 当前字段草稿。
 * @param rootExtras 根级 Schema 关键字。
 * @returns Schema 或 undefined。
 */
export function buildOutputSchemaValue(
  fields: OutputFieldDraft[],
  rootExtras: Record<string, unknown> = {},
) {
  if (!fields.length && !Object.keys(rootExtras).length) return undefined
  return buildOutputSchema(fields, rootExtras)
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
  rootExtras: Record<string, unknown> = {},
) {
  const schema = buildOutputSchemaValue(fields, rootExtras)
  if (schema) {
    return JSON.stringify(schema, null, 2)
  }
  if (modelValue && Object.keys(modelValue).length) {
    return JSON.stringify(modelValue, null, 2)
  }
  return ''
}

/**
 * 判断字段名是否符合 Zod 对象键定义。
 *
 * @param name 字段名。
 * @returns 是否为合法标识符。
 */
export function isZodFieldName(name: string) {
  return zodFieldNamePattern.test(name.trim())
}

/**
 * 把字段草稿渲染为只读 Zod Schema 预览。
 *
 * @param fields 顶层输出字段。
 * @returns 便于阅读的 Zod 定义文本。
 */
export function renderZodSchema(fields: OutputFieldDraft[]) {
  return renderZodObject(fields, 0)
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
  if (
    schema.properties !== undefined
    && !isSchemaRecord(schema.properties)
  ) {
    throw new Error('properties 必须为对象。')
  }
  if (
    schema.required !== undefined
    && (
      !Array.isArray(schema.required)
      || !schema.required.every((item) => typeof item === 'string')
    )
  ) {
    throw new Error('required 必须为字符串数组。')
  }
  const properties = asSchemaRecord(schema.properties)
  const required = new Set(
    Array.isArray(schema.required) ? schema.required : [],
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
  if (!isSchemaRecord(raw)) {
    throw new Error('输出字段必须为对象 Schema。')
  }
  const schema = asSchemaRecord(raw)
  assertNoAdvancedSchema(schema)
  const type = schemaType(schema)
  if (!outputFieldTypes.has(type)) {
    throw new Error(`不支持的字段类型：${type}`)
  }
  assertFieldShape(schema, type)
  const field: OutputFieldDraft = {
    id: `field-${path}`,
    name,
    type,
    required,
    description:
      typeof schema.description === 'string'
        ? schema.description
        : '',
    ...(schema.default !== undefined
      ? { defaultValue: schema.default }
      : {}),
    ...(type === 'object'
      ? { children: parseObjectFields(schema, path) }
      : {}),
  }
  const extras = schemaExtras(schema)
  if (Object.keys(extras).length) field.jsonSchemaExtras = extras
  if (type === 'array' && schema.items !== undefined) {
    if (!isSchemaRecord(schema.items)) {
      throw new Error('数组项必须为对象 Schema。')
    }
    const itemSchema = asSchemaRecord(schema.items)
    assertNoAdvancedSchema(itemSchema)
    const itemType = schemaType(itemSchema)
    if (!outputFieldTypes.has(itemType)) {
      throw new Error(`不支持的数组项类型：${itemType}`)
    }
    assertFieldShape(itemSchema, itemType)
    if (itemType === 'array' && itemSchema.items !== undefined) {
      throw new Error('字段视图不支持嵌套数组。')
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
    if (!isZodFieldName(name)) {
      throw new Error(
        `字段名不合法：${path}.${name}，需以字母、下划线或 $ 开头。`,
      )
    }
    if (names.has(name)) {
      throw new Error(`字段名重复：${path}.${name}`)
    }
    names.add(name)
    assertDefaultValue(field, `${path}.${name}`)
    const schema: Record<string, unknown> = {
      ...(field.jsonSchemaExtras ?? {}),
      type: field.type,
      ...(field.description.trim()
        ? { description: field.description.trim() }
        : {}),
      ...(field.defaultValue !== undefined
        ? { default: field.defaultValue }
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
 * 校验字段默认值与声明类型一致。
 *
 * @param field 字段草稿。
 * @param path 字段路径。
 */
function assertDefaultValue(
  field: OutputFieldDraft,
  path: string,
) {
  const value = field.defaultValue
  if (value === undefined) return
  const matches =
    field.type === 'string'
      ? typeof value === 'string'
      : field.type === 'number'
        ? typeof value === 'number' && Number.isFinite(value)
        : field.type === 'integer'
          ? typeof value === 'number' && Number.isInteger(value)
          : field.type === 'boolean'
            ? typeof value === 'boolean'
            : field.type === 'array'
              ? Array.isArray(value)
              : isSchemaRecord(value)
  if (!matches) {
    throw new Error(
      `字段「${path}」的默认值与类型 ${field.type} 不匹配。`,
    )
  }
}

/**
 * 渲染 Zod 对象表达式。
 *
 * @param fields 当前层级字段。
 * @param depth 当前缩进层级。
 * @returns Zod 对象文本。
 */
function renderZodObject(
  fields: OutputFieldDraft[],
  depth: number,
): string {
  if (!fields.length) return 'z.object({})'
  const indent = '  '.repeat(depth)
  const childIndent = '  '.repeat(depth + 1)
  const entries: string[] = fields.map((field) => {
    const key = zodKey(field.name)
    return `${childIndent}${key}: ${renderZodField(field, depth + 1)},`
  })
  return `z.object({\n${entries.join('\n')}\n${indent}})`
}

/**
 * 渲染单个输出字段。
 *
 * @param field 字段草稿。
 * @param depth 字段所在缩进层级。
 * @returns Zod 字段表达式。
 */
function renderZodField(
  field: OutputFieldDraft,
  depth: number,
): string {
  const expression = renderZodType(field, depth)
  const description = field.description.trim()
  const described = description
    ? `${expression}.describe(${zodQuote(description)})`
    : expression
  return field.required ? described : `${described}.optional()`
}

/**
 * 渲染字段类型表达式。
 *
 * @param field 字段草稿。
 * @param depth 字段所在缩进层级。
 * @returns 类型表达式。
 */
function renderZodType(
  field: OutputFieldDraft,
  depth: number,
): string {
  if (field.type === 'object') {
    return renderZodObject(field.children ?? [], depth)
  }
  if (field.type === 'array') {
    const item = field.item
    if (!item) return 'z.array(z.unknown())'
    if (item.type === 'object') {
      return `z.array(${renderZodObject(item.children ?? [], depth)})`
    }
    return `z.array(${zodPrimitive(item.type)})`
  }
  return zodPrimitive(field.type)
}

/**
 * 返回基础类型对应的 Zod 表达式。
 *
 * @param type 输出字段类型。
 * @returns Zod 表达式。
 */
function zodPrimitive(type: OutputFieldType) {
  if (type === 'number') return 'z.number()'
  if (type === 'integer') return 'z.number().int()'
  if (type === 'boolean') return 'z.boolean()'
  return 'z.string()'
}

/**
 * 渲染 Zod 对象键。
 *
 * @param name 字段名。
 * @returns 合法标识符或带引号的键。
 */
function zodKey(name: string) {
  const trimmed = name.trim()
  return isZodFieldName(trimmed) ? trimmed : zodQuote(trimmed)
}

/**
 * 生成 Zod 文本中的单引号字符串。
 *
 * @param value 原始文本。
 * @returns 转义后的字面量。
 */
function zodQuote(value: string) {
  return `'${value.replace(/\\/g, '\\\\').replace(/'/g, "\\'")}'`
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
  if (schema.type !== undefined) {
    throw new Error('Schema type 必须为字符串。')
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
function schemaExtras(
  schema: Record<string, unknown>,
  knownKeys = knownFieldKeys,
) {
  return Object.fromEntries(
    Object.entries(schema).filter(([key]) => !knownKeys.has(key)),
  )
}

/**
 * 将未知值收窄为 Schema 对象。
 *
 * @param value 未知值。
 * @returns 对象或空对象。
 */
function asSchemaRecord(value: unknown): Record<string, unknown> {
  return isSchemaRecord(value)
    ? value
    : {}
}

/**
 * 判断值是否为普通对象。
 *
 * @param value 未知值。
 * @returns 是否为对象。
 */
function isSchemaRecord(
  value: unknown,
): value is Record<string, unknown> {
  return Boolean(
    value
    && typeof value === 'object'
    && !Array.isArray(value),
  )
}

/**
 * 校验对象字段和根 Schema 的基础容器形状。
 *
 * @param schema Schema 对象。
 */
function assertObjectShape(schema: Record<string, unknown>) {
  assertFieldShape(schema, 'object')
}

/**
 * 校验当前字段类型允许的结构关键字。
 *
 * @param schema 字段 Schema。
 * @param type 字段类型。
 */
function assertFieldShape(
  schema: Record<string, unknown>,
  type: OutputFieldType,
) {
  if (type !== 'object' && schema.properties !== undefined) {
    throw new Error(`${type} 字段不能声明 properties。`)
  }
  if (type !== 'array' && schema.items !== undefined) {
    throw new Error(`${type} 字段不能声明 items。`)
  }
  if (type !== 'object' && schema.required !== undefined) {
    throw new Error(`${type} 字段不能声明 required。`)
  }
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
 * 判断工具是否为本机浏览器控制工具。
 *
 * @param name 模型工具名。
 * @returns 是否为浏览器工具。
 */
export function isBrowserControlTool(name: string) {
  return browserControlToolPattern.test(name.trim())
}

/**
 * 从浏览器工具参数中提取可读动作。
 *
 * 同一段脚本可能包含多个动作，按最后一次出现的动作命名，更接近当前状态。
 *
 * @param input 命令行参数与标准输入。
 * @returns 中文动作文案。
 */
export function browserControlAction(input: {
  args?: string[]
  stdin?: string
}) {
  const source = [
    input.args?.join(' ') ?? '',
    input.stdin ?? '',
  ].filter(Boolean).join('\n')
  if (!source.trim()) return '操作浏览器'
  let latest: { label: string; index: number } | undefined
  for (const action of browserControlActionPatterns) {
    let index = -1
    for (const match of source.matchAll(action.pattern)) {
      index = match.index ?? -1
    }
    if (index < 0) continue
    if (!latest || index >= latest.index) {
      latest = { label: action.label, index }
    }
  }
  return latest?.label ?? '操作浏览器'
}

/**
 * 从工具时间线中选出当前运行的浏览器控制。
 *
 * @param items 当前 invocation 的工具步骤。
 * @returns 状态条所需的控制状态。
 */
export function findRunningBrowserControl(
  items: ToolTimelineItem[],
): BrowserControlState | undefined {
  for (let index = items.length - 1; index >= 0; index -= 1) {
    const item = items[index]
    if (
      item?.status !== 'running'
      || !isBrowserControlTool(item.name)
    ) {
      continue
    }
    return {
      toolCallId: item.id,
      name: item.name,
      action: browserControlAction({
        args: item.detail?.args,
        stdin: item.detail?.stdin,
      }),
      ...(item.detail?.startedAt
        ? { startedAt: item.detail.startedAt }
        : {}),
    }
  }
  return undefined
}

/**
 * 判断会话异步结果是否仍属于最新且可见的请求。
 *
 * @param requestId 当前请求序号。
 * @param latestRequestId 最新请求序号。
 * @param requestedConversationId 发起请求的会话。
 * @param activeConversationId 当前打开的会话。
 * @returns 是否可以应用结果。
 */
export function isConversationRequestCurrent(
  requestId: number,
  latestRequestId: number,
  requestedConversationId: string,
  activeConversationId: string,
) {
  return requestId === latestRequestId
    && requestedConversationId === activeConversationId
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

/**
 * 把工具调用参数和结果整理成可展开的步骤详情。
 *
 * 只有本机 Runner 工具带命令行语义；其他工具仍可通过 startedAt/finishedAt
 * 查看耗时。
 *
 * @param input 工具调用名称、参数、结果、错误与时间。
 * @returns 可直接渲染的详情字段。
 */
export function buildToolTimelineDetail(input: {
  name: string
  arguments?: unknown
  result?: unknown
  error?: unknown
  startedAt?: string
  finishedAt?: string
}): ToolTimelineDetail {
  const detail: ToolTimelineDetail = {}
  if (typeof input.startedAt === 'string') {
    detail.startedAt = input.startedAt
  }
  if (typeof input.finishedAt === 'string') {
    detail.finishedAt = input.finishedAt
  }
  const started = parseToolTime(input.startedAt)
  const finished = parseToolTime(input.finishedAt)
  if (started !== undefined && finished !== undefined && finished >= started) {
    detail.durationMs = finished - started
  }

  const hasArguments =
    input.arguments !== undefined
    && input.arguments !== null
    && typeof input.arguments === 'object'
  const argsRecord = asToolRecord(input.arguments)
  if (input.name.startsWith('local__') && hasArguments) {
    const args = Array.isArray(argsRecord.args)
      ? argsRecord.args.filter(
          (item): item is string => typeof item === 'string',
        )
      : []
    if (args.length) detail.args = args
    if (typeof argsRecord.stdin === 'string' && argsRecord.stdin) {
      detail.stdin = argsRecord.stdin
    }
    const bin = input.name
      .slice('local__'.length)
      .replace(/_/g, '-')
    detail.command = [bin, ...args.map(quoteToolArgument)]
      .filter(Boolean)
      .join(' ')
  }

  const result = asToolRecord(input.result)
  if (typeof result.output === 'string' && result.output) {
    detail.output = result.output
  }
  if (typeof result.exitCode === 'number') {
    detail.exitCode = result.exitCode
  }

  const error = asToolRecord(input.error)
  if (typeof error.code === 'string' && error.code) {
    detail.errorCode = error.code
  }
  if (typeof error.message === 'string' && error.message) {
    detail.errorMessage = error.message
  }
  return detail
}

function asToolRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {}
}

function quoteToolArgument(value: string) {
  if (!/[\s"]/.test(value)) return value
  return `"${value.replace(/"/g, '\\"')}"`
}

function parseToolTime(value?: string) {
  if (!value) return undefined
  const time = new Date(value).getTime()
  return Number.isNaN(time) ? undefined : time
}
