export type HttpOutputValueType =
  | 'string'
  | 'number'
  | 'integer'
  | 'boolean'
  | 'object'
  | 'array'

export interface HttpOutputParam {
  id: string
  name: string
  type: HttpOutputValueType
  path: string
  description: string
}

export const httpOutputTypeOptions: Array<{
  value: HttpOutputValueType
  label: string
}> = [
  { value: 'string', label: '文本' },
  { value: 'number', label: '数字' },
  { value: 'integer', label: '整数' },
  { value: 'boolean', label: '布尔' },
  { value: 'object', label: '对象' },
  { value: 'array', label: '数组' },
]

const outputTypes = new Set<HttpOutputValueType>(
  httpOutputTypeOptions.map((option) => option.value),
)

/**
 * 归一化 HTTP 输出参数，兼容数组定义、旧版对象映射与空值。
 *
 * @param value 已保存的输出参数配置。
 * @returns 可直接渲染的参数行。
 */
export function normalizeHttpOutputParams(value: unknown): HttpOutputParam[] {
  if (Array.isArray(value)) {
    return value
      .filter(isRecord)
      .map((item, index) => normalizeRow(item, index))
      .filter((item) => item.name)
  }
  if (isRecord(value)) {
    return Object.entries(value)
      .map(([name, path], index) =>
        normalizeRow({
          name,
          path: typeof path === 'string' ? path : name,
        }, index),
      )
      .filter((item) => item.name)
  }
  return []
}

/**
 * 创建一条新的 HTTP 输出参数。
 *
 * @param name 可选变量名。
 * @returns 参数行。
 */
export function createHttpOutputParam(name = ''): HttpOutputParam {
  return {
    id: createId(),
    name,
    type: 'string',
    path: name,
    description: '',
  }
}

/**
 * 将参数行转换为可持久化的数组，过滤空变量名。
 *
 * @param rows 参数行。
 * @returns 持久化数组。
 */
export function serializeHttpOutputParams(rows: readonly HttpOutputParam[]) {
  return rows
    .filter((row) => row.name.trim())
    .map((row) => ({
      id: row.id,
      name: row.name.trim(),
      type: row.type,
      path: row.path.trim() || row.name.trim(),
      description: row.description.trim(),
    }))
}

function normalizeRow(
  item: Record<string, unknown>,
  index: number,
): HttpOutputParam {
  const name = typeof item.name === 'string' ? item.name.trim() : ''
  const path = typeof item.path === 'string' ? item.path.trim() : ''
  const type = outputTypes.has(item.type as HttpOutputValueType)
    ? item.type as HttpOutputValueType
    : 'string'
  return {
    id: typeof item.id === 'string' && item.id
      ? item.id
      : `http-output-${index}-${createId()}`,
    name,
    type,
    path: path || name,
    description: typeof item.description === 'string' ? item.description : '',
  }
}

function createId() {
  return globalThis.crypto?.randomUUID?.()
    ?? `http-output-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value && typeof value === 'object' && !Array.isArray(value))
}
