import { NodeExecutionError } from '@ai-reflow/core'
import { JSONPath } from 'jsonpath-plus'

const MAX_JSON_CONTENT_BYTES = 5 * 1024 * 1024
const MAX_JSON_OUTPUT_BYTES = 10 * 1024 * 1024
const MAX_JSONPATH_LENGTH = 2_000
const MAX_JSONPATH_MATCHES = 10_000
const MAX_ARRAY_INDEX = 10_000
const UNSAFE_KEYS = new Set(['__proto__', 'prototype', 'constructor'])

type JsonTransformOperation = 'parse' | 'delete' | 'replace' | 'insert'

interface JsonPathMatch {
  path: string
  value: unknown
  parent: unknown
  parentProperty: string | number | null
}

/**
 * 执行内置 Dify JSON 转换。
 *
 * 输入只会在 worker 内存中解析；JSONPath 使用 eval=false，禁止脚本求值。
 */
export function executeDifyJsonTransform(input: {
  operation: string
  arguments: Record<string, unknown>
}) {
  const operation = input.operation as JsonTransformOperation
  if (!['parse', 'delete', 'replace', 'insert'].includes(operation)) {
    throw transformError(
      'PLUGIN_TRANSFORM_OPERATION_UNSUPPORTED',
      `不支持的 JSON 转换操作 ${input.operation}。`,
    )
  }
  const content = requiredString(input.arguments.content, 'content')
  if (Buffer.byteLength(content, 'utf8') > MAX_JSON_CONTENT_BYTES) {
    throw transformError(
      'PLUGIN_JSON_TOO_LARGE',
      'JSON 输入超过 5 MB 限制。',
    )
  }
  const ensureAscii = booleanValue(input.arguments.ensure_ascii, true)
  const data = parseJson(content)

  if (operation === 'parse') {
    const query = requiredString(input.arguments.json_filter, 'json_filter')
    const matches = findMatches(data, query)
    if (!matches.length) return ''
    const value = matches.length === 1
      ? matches[0]!.value
      : matches.map((match) => match.value)
    return isComplexJson(value)
      ? outputJson(value, ensureAscii)
      : boundedOutput(scalarText(value))
  }

  if (operation === 'delete') {
    const query = normalizeDeletePath(
      requiredString(input.arguments.query, 'query'),
    )
    deleteMatches(findMatches(data, query))
    return outputJson(data, ensureAscii)
  }

  if (operation === 'replace') {
    const query = requiredString(input.arguments.query, 'query')
    const matches = findMatches(data, query)
    const model = requiredString(
      input.arguments.replace_model,
      'replace_model',
    )
    const replaceValue = requiredString(
      input.arguments.replace_value,
      'replace_value',
    )
    if (!['key', 'value', 'pattern'].includes(model)) {
      throw transformError(
        'PLUGIN_JSON_TRANSFORM_FAILED',
        `不支持的替换模式 ${model}。`,
      )
    }
    if (model === 'key') {
      replaceKeys(matches, replaceValue)
    } else {
      const valueDecode = booleanValue(input.arguments.value_decode, false)
      const result = model === 'pattern'
        ? replaceValues(
            matches,
            data,
            replaceValue,
            requiredString(input.arguments.replace_pattern, 'replace_pattern'),
            valueDecode,
          )
        : replaceValues(
            matches,
            data,
            valueDecode ? decodeJsonValue(replaceValue) : replaceValue,
          )
      return outputJson(result, ensureAscii)
    }
    return outputJson(data, ensureAscii)
  }

  const query = requiredString(input.arguments.query, 'query')
  const rawValue = requiredString(input.arguments.new_value, 'new_value')
  const newValue = booleanValue(input.arguments.value_decode, false)
    ? decodeJsonValue(rawValue)
    : rawValue
  const createPath = booleanValue(input.arguments.create_path, false)
  const index = optionalArrayIndex(input.arguments.index)
  const matches = findMatches(data, query)
  if (!matches.length && createPath) {
    createSimplePath(data, query, newValue)
  } else {
    insertIntoMatches(data, matches, newValue, index)
  }
  return outputJson(data, ensureAscii)
}

function parseJson(content: string) {
  try {
    return JSON.parse(content) as unknown
  } catch {
    throw transformError('PLUGIN_JSON_INVALID', 'JSON 内容无法解析。')
  }
}

function findMatches(data: unknown, query: string): JsonPathMatch[] {
  const path = normalizeJsonPath(query)
  if (path.length > MAX_JSONPATH_LENGTH) {
    throw transformError(
      'PLUGIN_JSONPATH_INVALID',
      'JSONPath 超过长度限制。',
    )
  }
  let matches: unknown
  try {
    matches = JSONPath({
      path,
      json: data as object,
      resultType: 'all',
      wrap: true,
      eval: false,
    })
  } catch {
    throw transformError(
      'PLUGIN_JSONPATH_INVALID',
      'JSONPath 无法解析或包含被禁用的动态表达式。',
    )
  }
  if (!Array.isArray(matches)) {
    throw transformError('PLUGIN_JSONPATH_INVALID', 'JSONPath 结果无效。')
  }
  if (matches.length > MAX_JSONPATH_MATCHES) {
    throw transformError(
      'PLUGIN_JSONPATH_MATCH_LIMIT',
      `JSONPath 匹配超过 ${MAX_JSONPATH_MATCHES} 项限制。`,
    )
  }
  return matches.map((item) => {
    const match = asRecord(item)
    return {
      path: String(match.path ?? ''),
      value: match.value,
      parent: match.parent,
      parentProperty:
        typeof match.parentProperty === 'string'
        || typeof match.parentProperty === 'number'
          ? match.parentProperty
          : null,
    }
  })
}

function normalizeJsonPath(query: string) {
  const trimmed = query.trim()
  return trimmed.startsWith('$') ? trimmed : `$.${trimmed}`
}

function normalizeDeletePath(query: string) {
  const trimmed = query.trim().replace(/^[$.]+/, '')
  return trimmed ? `$.${trimmed}` : '$'
}

function deleteMatches(matches: JsonPathMatch[]) {
  const arrayRemovals = new Map<unknown[], Set<number>>()
  for (const match of matches) {
    if (Array.isArray(match.parent) && typeof match.parentProperty === 'number') {
      const indices = arrayRemovals.get(match.parent) ?? new Set<number>()
      indices.add(match.parentProperty)
      arrayRemovals.set(match.parent, indices)
      continue
    }
    if (isRecord(match.parent) && typeof match.parentProperty === 'string') {
      assertSafeKey(match.parentProperty)
      delete match.parent[match.parentProperty]
      continue
    }
    throw transformError(
      'PLUGIN_JSON_TRANSFORM_FAILED',
      'JSONPath 未定位到可删除的字段。',
    )
  }
  for (const [target, indices] of arrayRemovals) {
    for (const index of [...indices].sort((left, right) => right - left)) {
      if (index >= 0 && index < target.length) target.splice(index, 1)
    }
  }
}

function replaceKeys(matches: JsonPathMatch[], replacement: string) {
  assertSafeKey(replacement)
  for (const match of matches) {
    if (!isRecord(match.parent) || typeof match.parentProperty !== 'string') {
      throw transformError(
        'PLUGIN_JSON_TRANSFORM_FAILED',
        '键替换只能作用于对象字段。',
      )
    }
    assertSafeKey(match.parentProperty)
    const value = match.parent[match.parentProperty]
    delete match.parent[match.parentProperty]
    match.parent[replacement] = value
  }
}

function replaceValues(
  matches: JsonPathMatch[],
  data: unknown,
  replacement: unknown,
  pattern?: string,
  decodePatternResult = false,
) {
  let root = data
  for (const match of matches) {
    let next = replacement
    if (pattern !== undefined) {
      if (typeof match.value !== 'string') {
        throw transformError(
          'PLUGIN_JSON_TRANSFORM_FAILED',
          '字符串替换只能作用于字符串字段。',
        )
      }
      const text = match.value.split(pattern).join(String(replacement))
      next = decodePatternResult ? decodeJsonValue(text) : text
    }
    root = setMatchValue(root, match, next)
  }
  return root
}

function insertIntoMatches(
  data: unknown,
  matches: JsonPathMatch[],
  newValue: unknown,
  index: number | undefined,
) {
  let root = data
  for (const match of matches) {
    if (isRecord(match.value) && isRecord(newValue)) {
      mergeSafeObject(match.value, newValue)
      continue
    }
    if (Array.isArray(match.value)) {
      if (index === undefined) match.value.push(newValue)
      else match.value.splice(index, 0, newValue)
      continue
    }
    root = setMatchValue(root, match, newValue)
  }
  return root
}

function setMatchValue(
  root: unknown,
  match: JsonPathMatch,
  value: unknown,
) {
  if (match.parent === null || match.parentProperty === null) return value
  if (Array.isArray(match.parent) && typeof match.parentProperty === 'number') {
    if (match.parentProperty < 0 || match.parentProperty >= match.parent.length) {
      throw transformError(
        'PLUGIN_JSON_TRANSFORM_FAILED',
        'JSONPath 指向了无效的数组位置。',
      )
    }
    match.parent[match.parentProperty] = value
    return root
  }
  if (isRecord(match.parent) && typeof match.parentProperty === 'string') {
    assertSafeKey(match.parentProperty)
    match.parent[match.parentProperty] = value
    return root
  }
  throw transformError(
    'PLUGIN_JSON_TRANSFORM_FAILED',
    'JSONPath 未定位到可更新的字段。',
  )
}

function createSimplePath(root: unknown, query: string, value: unknown) {
  if (!isRecord(root)) {
    throw transformError(
      'PLUGIN_JSON_TRANSFORM_FAILED',
      '创建路径只支持以 JSON 对象为根。',
    )
  }
  const normalized = query.trim().replace(/^\$\.?/, '')
  if (!normalized) return
  const parts = normalized.split('.').filter(Boolean)
  let current: Record<string, unknown> | unknown[] = root
  for (let index = 0; index < parts.length; index += 1) {
    const part = parts[index]!
    const arrayMatch = /^([A-Za-z0-9_-]+)?\[(\d+)\]$/.exec(part)
    if (arrayMatch) {
      const arrayParent = current
      let array: unknown[]
      if (arrayMatch[1]) {
        const key = arrayMatch[1]
        assertSafeKey(key)
        if (!isRecord(arrayParent)) {
          throw createPathError()
        }
        const existing = arrayParent[key]
        if (!Array.isArray(existing)) arrayParent[key] = []
        array = arrayParent[key] as unknown[]
      } else {
        if (!Array.isArray(arrayParent)) throw createPathError()
        array = arrayParent
      }
      const targetIndex = Number(arrayMatch[2])
      if (
        !Number.isSafeInteger(targetIndex)
        || targetIndex < 0
        || targetIndex > MAX_ARRAY_INDEX
      ) {
        throw createPathError()
      }
      while (array.length <= targetIndex) array.push({})
      if (index === parts.length - 1) {
        array[targetIndex] = value
      } else {
        const next = array[targetIndex]
        if (!isRecord(next) && !Array.isArray(next)) {
          array[targetIndex] = {}
        }
        current = array[targetIndex] as Record<string, unknown> | unknown[]
      }
      continue
    }
    assertSafeKey(part)
    if (!isRecord(current)) throw createPathError()
    if (index === parts.length - 1) {
      current[part] = value
    } else {
      const next = current[part]
      if (!isRecord(next) && !Array.isArray(next)) current[part] = {}
      current = current[part] as Record<string, unknown> | unknown[]
    }
  }
}

function createPathError() {
  return transformError(
    'PLUGIN_JSON_TRANSFORM_FAILED',
    '无法创建 JSONPath 指定的路径。',
  )
}

function mergeSafeObject(
  target: Record<string, unknown>,
  source: Record<string, unknown>,
) {
  for (const [key, value] of Object.entries(source)) {
    assertSafeKey(key)
    target[key] = value
  }
}

function decodeJsonValue(value: string) {
  try {
    return JSON.parse(value) as unknown
  } catch {
    throw transformError(
      'PLUGIN_JSON_VALUE_INVALID',
      '需要解码的值不是合法 JSON。',
    )
  }
}

function optionalArrayIndex(value: unknown) {
  if (value === undefined || value === null || value === '') return undefined
  const index = Number(value)
  if (
    !Number.isSafeInteger(index)
    || index < 0
    || index > MAX_ARRAY_INDEX
  ) {
    throw transformError(
      'PLUGIN_JSON_TRANSFORM_FAILED',
      '插入位置超出允许范围。',
    )
  }
  return index
}

function requiredString(value: unknown, name: string) {
  if (typeof value !== 'string' || !value.length) {
    throw transformError(
      'PLUGIN_ARGUMENT_REQUIRED',
      `JSON 转换缺少参数 ${name}。`,
    )
  }
  return value
}

function booleanValue(value: unknown, fallback: boolean) {
  if (value === undefined || value === null || value === '') return fallback
  if (typeof value === 'boolean') return value
  if (typeof value === 'string') {
    if (value.toLowerCase() === 'true') return true
    if (value.toLowerCase() === 'false') return false
  }
  return Boolean(value)
}

function outputJson(value: unknown, ensureAscii: boolean) {
  return boundedOutput(serializeJson(value, ensureAscii))
}

function boundedOutput(text: string) {
  if (Buffer.byteLength(text, 'utf8') > MAX_JSON_OUTPUT_BYTES) {
    throw transformError(
      'PLUGIN_JSON_OUTPUT_TOO_LARGE',
      'JSON 输出超过 10 MB 限制。',
    )
  }
  return text
}

function serializeJson(value: unknown, ensureAscii: boolean): string {
  if (value === null) return 'null'
  if (typeof value === 'string') return jsonString(value, ensureAscii)
  if (typeof value === 'number') {
    return Number.isFinite(value) ? String(value) : 'null'
  }
  if (typeof value === 'boolean') return value ? 'true' : 'false'
  if (Array.isArray(value)) {
    return `[${value.map((item) => serializeJson(item, ensureAscii)).join(', ')}]`
  }
  if (isRecord(value)) {
    return `{${Object.entries(value)
      .map(([key, item]) =>
        `${jsonString(key, ensureAscii)}: ${serializeJson(item, ensureAscii)}`)
      .join(', ')}}`
  }
  return 'null'
}

function jsonString(value: string, ensureAscii: boolean) {
  const text = JSON.stringify(value)
  if (!ensureAscii) return text
  return text.replace(
    /[\u007f-\uffff]/g,
    (char) => `\\u${char.charCodeAt(0).toString(16).padStart(4, '0')}`,
  )
}

function scalarText(value: unknown) {
  if (value === null) return 'None'
  if (value === true) return 'True'
  if (value === false) return 'False'
  return String(value)
}

function isComplexJson(value: unknown) {
  return Array.isArray(value) || isRecord(value)
}

function assertSafeKey(key: string) {
  if (UNSAFE_KEYS.has(key)) {
    throw transformError(
      'PLUGIN_JSON_TRANSFORM_FAILED',
      `JSON 字段名 ${key} 不允许修改。`,
    )
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value)
    && typeof value === 'object'
    && !Array.isArray(value)
}

function asRecord(value: unknown): Record<string, unknown> {
  return isRecord(value) ? value : {}
}

function transformError(code: string, message: string) {
  return new NodeExecutionError({
    code,
    message,
    nodeType: 'tool',
    retryable: false,
  })
}
