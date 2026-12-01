import { parse as parseYaml } from 'yaml'

type JsonRecord = Record<string, unknown>

export interface OpenApiImportOptions {
  name?: string
  publisher?: string
  category: string
  id?: string
  version?: string
  baseUrl?: string
  credentialKey?: string
  credentialHeader?: string
  credentialPrefix?: string
  credentialLocation?: 'auto' | 'header' | 'query'
}

const methods = ['get', 'post', 'put', 'patch', 'delete', 'head'] as const

/**
 * 解析 OpenAPI / Swagger 文档，兼容 JSON 与 YAML。
 *
 * @param text 用户粘贴或上传的文档内容。
 * @returns 解析后的对象。
 */
export function parseOpenApiText(text: string): JsonRecord {
  const value = text.trim()
  if (!value) throw new Error('请粘贴 OpenAPI 或 Swagger 文档。')
  try {
    return asRecord(JSON.parse(value))
  } catch {
    try {
      return asRecord(parseYaml(value))
    } catch {
      throw new Error('OpenAPI 文档不是合法 JSON 或 YAML。')
    }
  }
}

/**
 * 把 OpenAPI 3 / Swagger 2 文档转换为可导入的插件快照。
 *
 * 每个 operation 成为一个独立方法，参数 Schema、请求体和凭据请求头会自动
 * 映射到插件执行模板。相对 server URL 必须通过 baseUrl 显式补全。
 *
 * @param document OpenAPI 文档。
 * @param options 插件名称、分类、凭据等导入选项。
 * @returns 可提交给 /api/plugins/import 的快照。
 */
export function buildPluginSnapshotFromOpenApi(
  document: JsonRecord,
  options: OpenApiImportOptions,
): JsonRecord {
  const isSwagger = String(document.swagger ?? '').startsWith('2')
  if (!isSwagger && !String(document.openapi ?? '').trim()) {
    throw new Error('文档缺少 openapi 或 swagger 版本字段。')
  }
  const info = asRecord(document.info)
  const name = cleanText(options.name)
    || cleanText(info.title)
    || 'OpenAPI 插件'
  const baseUrl = resolveBaseUrl(document, options.baseUrl)
  const credentialKey = cleanText(options.credentialKey)
  const credentialHeader = cleanText(options.credentialHeader)
  const security = inferSecurity(
    document,
    options.credentialLocation,
    credentialHeader,
    options.credentialPrefix,
  )
  const paths = asRecord(document.paths)
  const operations: JsonRecord[] = []
  const seen = new Set<string>()

  for (const [path, rawPathItem] of Object.entries(paths)) {
    if (!path.startsWith('/')) continue
    const pathItem = asRecord(rawPathItem)
    for (const method of methods) {
      const operation = asRecord(pathItem[method])
      if (!Object.keys(operation).length) continue
      const methodId = uniqueMethodId(
        cleanText(operation.operationId)
          || `${method}_${path}`,
        seen,
      )
      const parameters = [
        ...arrayRecords(pathItem.parameters),
        ...arrayRecords(operation.parameters),
      ]
      const input = buildInputSchema(
        parameters,
        operation.requestBody,
        document,
      )
      const query = buildQueryTemplate(parameters)
      const headers = buildHeaderTemplate(parameters)
      if (credentialKey && security.location === 'query') {
        query[security.name] = `{{ credentials.${credentialKey} }}`
      }
      if (credentialKey && security.location === 'header') {
        headers[security.name] = security.prefix
          ? `${security.prefix} {{ credentials.${credentialKey} }}`
          : `{{ credentials.${credentialKey} }}`
      }
      const requestBody = buildBodyTemplate(
        operation.requestBody,
        parameters,
        document,
      )
      const operationUrl = joinUrl(
        baseUrl,
        path.replace(/\{([^}]+)\}/g, '{{ arguments.$1 }}'),
      )
      operations.push({
        id: methodId,
        title:
          cleanText(operation.summary)
          || cleanText(operation.operationId)
          || `${method.toUpperCase()} ${path}`,
        description:
          cleanText(operation.description)
          || cleanText(operation.summary)
          || '',
        inputSchema: input.schema,
        outputSchema: outputSchema(operation.responses, document),
        annotations: {
          readOnly: method === 'get' || method === 'head',
          destructive: method === 'delete',
          idempotent: ['get', 'head', 'put', 'delete'].includes(method),
          openWorld: true,
        },
        execution: {
          protocol: 'http',
          method: method.toUpperCase(),
          url: operationUrl,
          ...(Object.keys(query).length ? { query } : {}),
          ...(Object.keys(headers).length ? { headers } : {}),
          ...(requestBody ? { body: requestBody } : {}),
        },
      })
    }
  }
  if (!operations.length) {
    throw new Error('文档中没有可导入的 HTTP operation。')
  }

  const hosts = [...new Set(operations.map((operation) => {
    const execution = asRecord(operation.execution)
    return new URL(String(execution.url)).hostname
  }))]
  const description = cleanText(info.description)
    || `${name} 的 OpenAPI 导入插件。`
  return {
    id: cleanText(options.id) || pluginIdFromName(name),
    name,
    publisher:
      cleanText(options.publisher)
      || cleanText(asRecord(info.contact).name)
      || 'OpenAPI 导入',
    summary: description.slice(0, 500),
    description: description.slice(0, 4000),
    version: normalizeVersion(
      cleanText(options.version) || cleanText(info.version) || '1.0.0',
    ),
    category: options.category || '实用工具',
    icon: 'plug',
    accent: 'sky',
    license: 'NOASSERTION',
    capabilities: operations
      .map((operation) => cleanText(operation.title))
      .filter(Boolean)
      .slice(0, 6),
    permissions: {
      network: hosts,
      ...(credentialKey ? { secrets: [credentialKey] } : {}),
    },
    methods: operations,
  }
}

/**
 * 根据插件名称生成稳定的 registry ID。
 *
 * @param name 插件名称。
 * @returns 小写字母、数字和下划线组成的 ID。
 */
export function pluginIdFromName(name: string) {
  const slug = name
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
  return `plugin_${slug || 'openapi'}`
}

function resolveBaseUrl(document: JsonRecord, override?: string) {
  const candidate = cleanText(override)
    || cleanText(arrayRecords(document.servers)[0]?.url)
    || swaggerBaseUrl(document)
  if (!candidate) {
    throw new Error('OpenAPI 文档缺少 servers 地址，请填写接口基础地址。')
  }
  let url: URL
  try {
    url = new URL(candidate)
  } catch {
    throw new Error('接口基础地址必须是完整 URL。')
  }
  if (!['http:', 'https:'].includes(url.protocol)) {
    throw new Error('接口基础地址只支持 HTTP 或 HTTPS。')
  }
  return url.href.replace(/\/+$/, '')
}

function swaggerBaseUrl(document: JsonRecord) {
  const host = cleanText(document.host)
  if (!host) return ''
  const scheme =
    cleanText(arrayValues(document.schemes)[0])
    || 'https'
  const basePath = cleanText(document.basePath)
  return `${scheme}://${host}${basePath}`
}

function buildInputSchema(
  parameters: JsonRecord[],
  requestBody: unknown,
  document: JsonRecord,
) {
  const properties: JsonRecord = {}
  const required = new Set<string>()
  for (const parameter of parameters) {
    const name = cleanText(parameter.name)
    if (!name) continue
    if (parameter.in === 'body') continue
    properties[name] = parameterSchema(parameter, document)
    if (parameter.required === true || parameter.in === 'path') {
      required.add(name)
    }
  }
  const bodySchema = requestBody
    ? requestJsonSchema(requestBody, document)
    : swaggerBodySchema(parameters, document)
  const bodyProperties = asRecord(bodySchema.properties)
  for (const [name, schema] of Object.entries(bodyProperties)) {
    properties[name] = schema
  }
  for (const name of arrayValues(bodySchema.required)) {
    if (typeof name === 'string') required.add(name)
  }
  return {
    schema: {
      type: 'object',
      additionalProperties: false,
      ...(required.size ? { required: [...required] } : {}),
      properties,
    },
  }
}

function parameterSchema(parameter: JsonRecord, document: JsonRecord) {
  const schema = resolveSchema(
    asRecord(parameter.schema),
    document,
  )
  const property: JsonRecord = {
    ...schema,
    title: cleanText(parameter.title) || cleanText(parameter.name),
  }
  if (parameter.description) property.description = cleanText(parameter.description)
  if (parameter.example !== undefined) property.example = parameter.example
  if (!property.type && parameter.type) property.type = parameter.type
  return property
}

function requestJsonSchema(requestBody: unknown, document: JsonRecord) {
  const body = asRecord(requestBody)
  const content = asRecord(body.content)
  const media = asRecord(
    content['application/json']
    ?? content['application/*+json']
    ?? Object.values(content)[0],
  )
  return resolveSchema(asRecord(media.schema), document)
}

function swaggerBodySchema(parameters: JsonRecord[], document: JsonRecord) {
  const body = parameters.find((parameter) => parameter.in === 'body')
  return resolveSchema(asRecord(body?.schema), document)
}

function buildQueryTemplate(parameters: JsonRecord[]) {
  return Object.fromEntries(
    parameters
      .filter((parameter) => parameter.in === 'query')
      .map((parameter) => {
        const name = cleanText(parameter.name)
        return [name, `{{ arguments.${name} }}`]
      })
      .filter(([name]) => name),
  )
}

function buildHeaderTemplate(parameters: JsonRecord[]) {
  return Object.fromEntries(
    parameters
      .filter((parameter) => parameter.in === 'header')
      .map((parameter) => {
        const name = cleanText(parameter.name)
        return [name, `{{ arguments.${name} }}`]
      })
      .filter(([name]) => name),
  )
}

function buildBodyTemplate(
  requestBody: unknown,
  parameters: JsonRecord[],
  document: JsonRecord,
) {
  const schema = requestBody
    ? requestJsonSchema(requestBody, document)
    : swaggerBodySchema(parameters, document)
  const properties = asRecord(schema.properties)
  if (!Object.keys(properties).length) return undefined
  return Object.fromEntries(
    Object.keys(properties).map((name) => [
      name,
      `{{ arguments.${name} }}`,
    ]),
  )
}

function outputSchema(responses: unknown, document: JsonRecord) {
  const candidates = asRecord(responses)
  const response = asRecord(
    candidates['200']
    ?? candidates['201']
    ?? candidates.default
    ?? Object.values(candidates)[0],
  )
  const content = asRecord(response.content)
  const media = asRecord(
    content['application/json']
    ?? Object.values(content)[0],
  )
  return resolveSchema(asRecord(media.schema), document) || {
    type: 'object',
    properties: {},
  }
}

function resolveSchema(
  schema: JsonRecord,
  document: JsonRecord,
  seen = new Set<string>(),
): JsonRecord {
  const ref = cleanText(schema.$ref)
  if (ref) {
    if (seen.has(ref)) return { type: 'object' }
    const name = ref.startsWith('#/definitions/')
      ? ref.slice('#/definitions/'.length)
      : ref.startsWith('#/components/schemas/')
        ? ref.slice('#/components/schemas/'.length)
        : ''
    const definitions = ref.startsWith('#/components/schemas/')
      ? asRecord(asRecord(document.components).schemas)
      : asRecord(document.definitions)
    const target = asRecord(definitions[name])
    if (name && Object.keys(target).length) {
      return resolveSchema(target, document, new Set([...seen, ref]))
    }
  }
  const resolved = structuredClone(schema)
  const properties = asRecord(resolved.properties)
  if (Object.keys(properties).length) {
    resolved.properties = Object.fromEntries(
      Object.entries(properties).map(([key, value]) => [
        key,
        resolveSchema(asRecord(value), document, seen),
      ]),
    )
  }
  if (resolved.items) {
    resolved.items = resolveSchema(asRecord(resolved.items), document, seen)
  }
  for (const key of ['allOf', 'oneOf', 'anyOf']) {
    if (Array.isArray(resolved[key])) {
      resolved[key] = (resolved[key] as unknown[]).map((value) =>
        resolveSchema(asRecord(value), document, seen),
      )
    }
  }
  return resolved
}

function inferSecurity(
  document: JsonRecord,
  overrideLocation: 'auto' | 'header' | 'query' | undefined,
  overrideHeader: string,
  overridePrefix: string | undefined,
) {
  if (overrideLocation === 'query') {
    return {
      location: 'query' as const,
      name: overrideHeader || 'key',
      prefix: '',
    }
  }
  if (overrideLocation === 'header' || overrideHeader) {
    return {
      location: 'header' as const,
      name: overrideHeader || 'Authorization',
      prefix: cleanText(overridePrefix),
    }
  }
  const schemes = asRecord(asRecord(document.components).securitySchemes)
  const swaggerSchemes = asRecord(document.securityDefinitions)
  for (const raw of [...Object.values(schemes), ...Object.values(swaggerSchemes)]) {
    const scheme = asRecord(raw)
    if (scheme.type === 'apiKey' && scheme.in === 'header') {
      return {
        location: 'header' as const,
        name: cleanText(scheme.name),
        prefix: cleanText(overridePrefix),
      }
    }
    if (scheme.type === 'apiKey' && scheme.in === 'query') {
      return {
        location: 'query' as const,
        name: cleanText(scheme.name),
        prefix: '',
      }
    }
    if (scheme.type === 'http' && scheme.scheme === 'bearer') {
      return {
        location: 'header' as const,
        name: 'Authorization',
        prefix: cleanText(overridePrefix) || 'Bearer',
      }
    }
  }
  return {
    location: 'header' as const,
    name: 'Authorization',
    prefix: '',
  }
}

function joinUrl(base: string, path: string) {
  return `${base.replace(/\/+$/, '')}/${path.replace(/^\/+/, '')}`
}

function uniqueMethodId(value: string, seen: Set<string>) {
  let base = value
    .trim()
    .replace(/[^A-Za-z0-9_-]+/g, '_')
    .replace(/^_+|_+$/g, '')
  if (!/^[A-Za-z]/.test(base)) base = `method_${base}`
  let next = base || 'method'
  let index = 2
  while (seen.has(next)) {
    next = `${base}_${index}`
    index += 1
  }
  seen.add(next)
  return next
}

function normalizeVersion(value: string) {
  const match = /(\d+)\.(\d+)\.(\d+)/.exec(value)
  if (match) return match[0]
  const short = /^v?(\d+)(?:\.(\d+))?$/i.exec(value)
  if (short) return `${short[1]}.${short[2] ?? '0'}.0`
  return '1.0.0'
}

function arrayRecords(value: unknown) {
  return Array.isArray(value)
    ? value.map(asRecord).filter((item) => Object.keys(item).length)
    : []
}

function arrayValues(value: unknown) {
  return Array.isArray(value) ? value : []
}

function cleanText(value: unknown) {
  return typeof value === 'string' ? value.trim() : ''
}

function asRecord(value: unknown): JsonRecord {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? value as JsonRecord
    : {}
}
