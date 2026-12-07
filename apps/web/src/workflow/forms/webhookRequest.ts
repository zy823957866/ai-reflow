export type WebhookQueryValueType = 'string' | 'number' | 'boolean'

export interface WebhookQueryParam {
  id: string
  name: string
  type: WebhookQueryValueType
  required: boolean
}

const queryTypes = new Set<WebhookQueryValueType>([
  'string',
  'number',
  'boolean',
])

/**
 * 将旧版键值对象或新版字段数组归一化为 Query 参数行。
 *
 * @param value 已保存的 Query 参数配置。
 * @returns 可直接编辑的 Query 参数行。
 */
export function normalizeWebhookQueryParams(
  value: unknown,
): WebhookQueryParam[] {
  if (Array.isArray(value)) {
    return value
      .filter(isRecord)
      .map((item) => ({
        id: typeof item.id === 'string' && item.id
          ? item.id
          : createId(),
        name: typeof item.name === 'string' ? item.name : '',
        type: queryTypes.has(item.type as WebhookQueryValueType)
          ? item.type as WebhookQueryValueType
          : 'string',
        required: item.required === true,
      }))
  }

  if (!isRecord(value)) return []
  return Object.entries(value).map(([name]) => ({
    id: createId(),
    name,
    type: 'string',
    required: false,
  }))
}

/**
 * 创建一条空 Query 参数。
 *
 * @returns Query 参数行。
 */
export function createWebhookQueryParam(): WebhookQueryParam {
  return {
    id: createId(),
    name: '',
    type: 'string',
    required: false,
  }
}

/**
 * 根据请求 Body Schema 的默认值构造可直接发送的 JSON 示例。
 *
 * @param schema 请求 Body 的 JSON Schema。
 * @returns 具体 JSON 对象。
 */
export function buildJsonBodySample(
  schema?: Record<string, unknown>,
): Record<string, unknown> {
  if (!schema || !isRecord(schema.properties)) return {}
  return Object.fromEntries(
    Object.entries(schema.properties).map(([name, raw]) => [
      name,
      sampleValue(raw),
    ]),
  )
}

/**
 * 根据 Webhook 请求 Body 配置生成预览输入。
 *
 * 优先读取新版 Schema，其次兼容旧版已保存的示例对象。
 *
 * @param bodySchema 新版请求 Body Schema。
 * @param legacyBody 旧版请求 Body 示例。
 * @returns 可直接编辑的预览输入对象。
 */
export function buildWebhookPreviewInput(
  bodySchema?: unknown,
  legacyBody?: unknown,
): Record<string, unknown> {
  if (isRecord(bodySchema) && isRecord(bodySchema.properties)) {
    return buildJsonBodySample(bodySchema)
  }
  if (isRecord(legacyBody) && isRecord(legacyBody.properties)) {
    return buildJsonBodySample(legacyBody)
  }
  return isRecord(legacyBody) ? { ...legacyBody } : {}
}

function sampleValue(value: unknown): unknown {
  if (!isRecord(value)) return null
  if (value.default !== undefined) return value.default
  if (value.type === 'object') return buildJsonBodySample(value)
  if (value.type === 'array') return []
  if (value.type === 'number' || value.type === 'integer') return 0
  if (value.type === 'boolean') return false
  return ''
}

function createId() {
  return globalThis.crypto?.randomUUID?.()
    ?? `query-${Date.now()}-${Math.random()}`
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value && typeof value === 'object' && !Array.isArray(value))
}
