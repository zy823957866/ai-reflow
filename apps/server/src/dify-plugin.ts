import { AppError } from '@ai-reflow/core'
import { unzipSync } from 'fflate'
import { parse as parseYaml } from 'yaml'

const MAX_EXTRACTED_BYTES = 50 * 1024 * 1024
const MAX_FILES = 200
const HTTP_METHODS = ['get', 'post', 'put', 'patch', 'delete'] as const

export interface DifyPackageDetail {
  name: string
  publisher: string
  brief: string
  iconUrl: string
  tags: string[]
}

export interface DifyToolPreview {
  id: string
  title: string
  description: string
  status: 'ready' | 'needs_manual'
  reason?: string
  inputSchema: Record<string, unknown>
}

export interface DifyCredentialPreview {
  key: string
  envName: string
  required: boolean
  label: string
}

export interface DifyPluginPreview {
  pluginId: string
  name: string
  publisher: string
  description: string
  version: string
  category: string
  iconUrl: string
  tools: DifyToolPreview[]
  credentials: DifyCredentialPreview[]
  network: string[]
  warnings: string[]
  snapshot?: Record<string, unknown>
}

interface UpstreamRequest {
  method: string
  url: string
  headers?: Record<string, string>
  query?: Record<string, unknown>
  body?: Record<string, unknown>
  warnings: string[]
}

interface ToolBuild {
  id: string
  title: string
  description: string
  inputSchema: Record<string, unknown>
  parameterNames: Set<string>
  upstream?: UpstreamRequest
  reason?: string
}

/**
 * 解压 Dify 插件包，并在解压前按文件数与原始大小拦截 zip bomb。
 */
export function unzipDifyPackage(bytes: Uint8Array, limits: {
  maxFiles?: number
  maxBytes?: number
} = {}): Record<string, Uint8Array> {
  const maxFiles = limits.maxFiles ?? MAX_FILES
  const maxBytes = limits.maxBytes ?? MAX_EXTRACTED_BYTES
  let fileCount = 0
  let totalBytes = 0
  try {
    return unzipSync(bytes, {
      filter(file) {
        fileCount += 1
        totalBytes += file.originalSize
        if (fileCount > maxFiles) {
          throw new AppError({
            code: 'DIFY_PACKAGE_TOO_MANY_FILES',
            message: `Dify 插件包文件数超过 ${maxFiles} 个限制。`,
            status: 413,
          })
        }
        if (totalBytes > maxBytes) {
          throw new AppError({
            code: 'DIFY_PACKAGE_EXTRACTED_TOO_LARGE',
            message: 'Dify 插件包解压后超过 50 MB 限制。',
            status: 413,
          })
        }
        return file.name.endsWith('.yaml')
          || file.name.endsWith('.yml')
          || file.name.endsWith('.py')
          || file.name.endsWith('.json')
      },
    })
  } catch (error) {
    if (error instanceof AppError) throw error
    throw new AppError({
      code: 'DIFY_PACKAGE_INVALID',
      message: 'Dify 插件包无法解压。',
      status: 422,
    })
  }
}

/**
 * 把 Dify 插件文件解析为 ai-reflow 插件预览与可导入快照。
 *
 * 只自动识别单次 requests 直调的 HTTP 工具；SDK 封装、多请求和依赖
 * 模型调用的工具会标记 needs_manual，不生成执行方法。
 */
export function buildDifyPluginPreview(input: {
  files: Record<string, Uint8Array>
  pluginId: string
  version: string
  detail: DifyPackageDetail
}): DifyPluginPreview {
  const readText = (path: string) => {
    const file = input.files[path]
    if (!file) return undefined
    return new TextDecoder('utf-8').decode(file)
  }
  const readYaml = (path: string) => {
    const text = readText(path)
    if (!text) return undefined
    try {
      return asRecord(parseYaml(text))
    } catch {
      return undefined
    }
  }

  const manifest = readYaml('manifest.yaml')
  if (!manifest) {
    throw new AppError({
      code: 'DIFY_PACKAGE_MANIFEST_MISSING',
      message: 'Dify 插件包缺少可解析的 manifest.yaml。',
      status: 422,
    })
  }
  const providerPaths = stringArray(asRecord(manifest.plugins).tools)
  if (!providerPaths.length) {
    throw new AppError({
      code: 'DIFY_PLUGIN_NOT_TOOL',
      message: '该 Dify 插件不是工具类插件，暂不支持导入。',
      status: 422,
    })
  }

  const warnings: string[] = []
  const credentials: DifyCredentialPreview[] = []
  const credentialKeys = new Set<string>()
  const toolBuilds: ToolBuild[] = []
  const seenIds = new Set<string>()

  const providers: Array<Record<string, unknown>> = []
  for (const providerPath of providerPaths) {
    const provider = readYaml(providerPath)
    if (!provider) {
      warnings.push(`无法解析 ${providerPath}。`)
      continue
    }
    providers.push(provider)
  }

  for (const provider of providers) {
    for (const [key, rawCredential] of Object.entries(
      asRecord(provider.credentials_for_provider),
    )) {
      if (credentialKeys.has(key)) continue
      credentialKeys.add(key)
      const credential = asRecord(rawCredential)
      credentials.push({
        key,
        envName: difyEnvName(input.pluginId, key),
        required: credential.required === true,
        label: localized(credential.label) || key,
      })
    }
  }

  for (const provider of providers) {
    for (const toolPath of stringArray(provider.tools)) {
      const tool = readYaml(toolPath)
      if (!tool) {
        warnings.push(`无法解析 ${toolPath}。`)
        continue
      }
      const identity = asRecord(tool.identity)
      const rawId = stringValue(identity.name)
        || toolPath.split('/').pop()?.replace(/\.ya?ml$/i, '')
        || 'tool'
      const id = uniqueId(sanitizeMethodId(rawId), seenIds)
      const parameters = arrayRecords(tool.parameters)
      const parameterNames = new Set(
        parameters
          .map((parameter) => stringValue(parameter.name))
          .filter(Boolean),
      )
      const sourcePath = stringValue(
        asRecord(asRecord(tool.extra).python).source,
      )
      const source = sourcePath ? readText(sourcePath) : undefined
      const inputSchema = buildInputSchema(parameters)
      const upstream = source
        ? analyzePython(source, parameterNames, credentialKeys)
        : undefined
      toolBuilds.push({
        id,
        title: localized(identity.label) || rawId,
        description:
          localized(asRecord(asRecord(tool.description).human))
          || stringValue(tool.description),
        inputSchema,
        parameterNames,
        upstream: upstream?.request,
        reason: source
          ? upstream?.reason
          : '插件包缺少工具执行源码。',
      })
    }
  }

  const network = new Set<string>()
  const methods: Record<string, unknown>[] = []
  const tools: DifyToolPreview[] = []
  for (const build of toolBuilds) {
    if (build.upstream?.url) {
      const host = endpointHost(build.upstream.url)
      if (host) network.add(host)
      methods.push({
        id: build.id,
        title: build.title,
        description: build.description,
        inputSchema: build.inputSchema,
        outputSchema: {},
        annotations: {
          readOnly: build.upstream.method === 'GET',
          destructive: false,
          idempotent: build.upstream.method === 'GET',
          openWorld: true,
        },
        execution: {
          protocol: 'http',
          method: build.upstream.method,
          url: build.upstream.url,
          ...(build.upstream.query ? { query: build.upstream.query } : {}),
          ...(build.upstream.headers ? { headers: build.upstream.headers } : {}),
          ...(build.upstream.body ? { body: build.upstream.body } : {}),
        },
      })
      warnings.push(...build.upstream.warnings.map((item) => `${build.title}: ${item}`))
      tools.push({
        id: build.id,
        title: build.title,
        description: build.description,
        status: 'ready',
        inputSchema: build.inputSchema,
      })
    } else {
      tools.push({
        id: build.id,
        title: build.title,
        description: build.description,
        status: 'needs_manual',
        reason: build.reason || '无法静态识别 HTTP 请求，需要手动适配。',
        inputSchema: build.inputSchema,
      })
    }
  }

  const referencedSecrets = new Set<string>()
  for (const method of methods) collectCredentialTemplates(method, referencedSecrets)
  for (const credential of credentials) {
    if (!credential.required && referencedSecrets.has(credential.key)) {
      warnings.push(
        `凭据 ${credential.key} 在 Dify 中为可选，但转换后的请求会引用它；未配置时调用会失败。`,
      )
    }
  }

  const snapshot = methods.length
    ? {
        id: snapshotId(input.pluginId),
        name: input.detail.name,
        publisher: input.detail.publisher,
        summary: input.detail.brief || input.detail.name,
        description: input.detail.brief || input.detail.name,
        version: input.version,
        category: '实用工具',
        icon: 'plug',
        accent: 'sky',
        license: 'NOASSERTION',
        capabilities: input.detail.tags.slice(0, 30),
        permissions: {
          network: [...network],
          secrets: [...credentialKeys],
        },
        methods,
      }
    : undefined

  return {
    pluginId: input.pluginId,
    name: input.detail.name,
    publisher: input.detail.publisher,
    description: input.detail.brief,
    version: input.version,
    category: '工具',
    iconUrl: input.detail.iconUrl,
    tools,
    credentials,
    network: [...network],
    warnings: [...new Set(warnings)],
    snapshot,
  }
}

/**
 * 只允许导入预览中 ready 的方法，由服务端重新生成快照。
 */
export function selectReadyMethods(
  preview: DifyPluginPreview,
  methodIds: string[],
) {
  const ready = new Set(
    preview.tools.filter((tool) => tool.status === 'ready').map((tool) => tool.id),
  )
  const invalid = methodIds.filter((id) => !ready.has(id))
  if (invalid.length) {
    throw new AppError({
      code: 'DIFY_METHOD_NOT_IMPORTABLE',
      message: `以下工具需要手动适配，不能直接导入：${invalid.join(', ')}。`,
      status: 422,
    })
  }
  if (!preview.snapshot || !methodIds.length) {
    throw new AppError({
      code: 'DIFY_METHOD_REQUIRED',
      message: '请至少选择一个可自动转换的工具。',
      status: 422,
    })
  }
  const selected = new Set(methodIds)
  const methods = (preview.snapshot.methods as Record<string, unknown>[])
    .filter((method) => selected.has(String(method.id)))
  const network = new Set<string>()
  const secrets = new Set<string>()
  for (const method of methods) {
    const execution = asRecord(method.execution)
    if (execution.protocol === 'http' && typeof execution.url === 'string') {
      try {
        network.add(new URL(execution.url).hostname.toLowerCase())
      } catch {
        // URL 模板含动态 host 时会在 preparePluginSnapshot 阶段被拒绝。
      }
    }
    collectCredentialTemplates(execution, secrets)
  }
  const permissions = asRecord(preview.snapshot.permissions)
  return {
    ...preview.snapshot,
    permissions: {
      ...permissions,
      network: [...network],
      secrets: [...secrets],
    },
    methods,
  }
}

function collectCredentialTemplates(value: unknown, keys: Set<string>) {
  if (typeof value === 'string') {
    for (const match of value.matchAll(
      /\{\{\s*credentials\.([A-Za-z_][A-Za-z0-9_]*)\s*\}\}/g,
    )) {
      keys.add(match[1]!)
    }
    return
  }
  if (Array.isArray(value)) {
    for (const item of value) collectCredentialTemplates(item, keys)
    return
  }
  if (value && typeof value === 'object') {
    for (const item of Object.values(value as Record<string, unknown>)) {
      collectCredentialTemplates(item, keys)
    }
  }
}

function analyzePython(
  source: string,
  parameterNames: Set<string>,
  credentialKeys: Set<string>,
): { request?: UpstreamRequest; reason?: string } {
  const calls = [...source.matchAll(/requests\.(get|post|put|patch|delete)\s*\(/g)]
  if (!calls.length) {
    return { reason: '未找到直接 requests 调用，可能使用 SDK 或多步编排。' }
  }
  if (calls.length > 1) {
    return { reason: '工具包含多个 HTTP 请求，无法自动合并为单次调用。' }
  }
  const call = calls[0]!
  const method = call[1]!.toUpperCase()
  if (!HTTP_METHODS.includes(call[1] as typeof HTTP_METHODS[number])) {
    return { reason: `不支持的 HTTP 方法 ${method}。` }
  }
  const argsStart = (call.index ?? 0) + call[0].length
  const rawArgs = extractCallArguments(source, argsStart)
  if (!rawArgs) {
    return { reason: '无法解析 HTTP 调用参数。' }
  }
  const constants = extractStringConstants(source)
  const args = splitTopLevel(rawArgs)
  const urlExpression = args[0]
  const url = urlExpression
    ? resolveUrlExpression(urlExpression, constants, parameterNames)
    : undefined
  if (!url) {
    return { reason: '无法从代码中确定请求地址。' }
  }
  if (!/^https?:\/\//.test(url)) {
    return { reason: '请求地址不是合法的 HTTP/HTTPS 地址。' }
  }
  if (!endpointHost(url)) {
    return { reason: '请求地址缺少可识别的域名。' }
  }
  const warnings: string[] = []
  const headers = extractHeaders(source, credentialKeys, warnings)
  const query = extractNamedMapping(args, 'params', parameterNames, warnings)
  const body = extractNamedMapping(args, 'json', parameterNames, warnings)
  return {
    request: {
      method,
      url,
      ...(Object.keys(headers).length ? { headers } : {}),
      ...(query ? { query } : {}),
      ...(body ? { body } : {}),
      warnings,
    },
  }
}

function extractCallArguments(source: string, start: number) {
  let depth = 1
  let quote: string | null = null
  for (let index = start; index < source.length; index += 1) {
    const char = source[index]!
    if (quote) {
      if (char === '\\') {
        index += 1
      } else if (char === quote) {
        quote = null
      }
      continue
    }
    if (char === '"' || char === "'") {
      quote = char
      continue
    }
    if (char === '(') depth += 1
    if (char === ')') {
      depth -= 1
      if (depth === 0) return source.slice(start, index)
    }
  }
  return null
}

function splitTopLevel(value: string) {
  const parts: string[] = []
  let current = ''
  let depth = 0
  let quote: string | null = null
  for (let index = 0; index < value.length; index += 1) {
    const char = value[index]!
    if (quote) {
      current += char
      if (char === '\\') {
        index += 1
        current += value[index] ?? ''
      } else if (char === quote) {
        quote = null
      }
      continue
    }
    if (char === '"' || char === "'") {
      quote = char
      current += char
      continue
    }
    if (char === '(' || char === '[' || char === '{') depth += 1
    if (char === ')' || char === ']' || char === '}') depth -= 1
    if (char === ',' && depth === 0) {
      parts.push(current.trim())
      current = ''
      continue
    }
    current += char
  }
  if (current.trim()) parts.push(current.trim())
  return parts
}

function extractStringConstants(source: string) {
  const constants = new Map<string, string>()
  for (const match of source.matchAll(
    /(?:^|\n)\s*(?:self\.)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*["'](https?:\/\/[^"']+)["']/g,
  )) {
    constants.set(match[1]!, match[2]!)
  }
  return constants
}

function resolveUrlExpression(
  expression: string,
  constants: Map<string, string>,
  parameterNames: Set<string>,
) {
  let value = expression.trim()
  const literal = /^["']([^"']+)["']$/.exec(value)
  if (literal) return literal[1]
  if (value.startsWith('str(') && value.endsWith(')')) {
    value = value.slice(4, -1).trim()
  }
  if (value.startsWith('URL(') && value.endsWith(')')) {
    value = value.slice(4, -1).trim()
  }
  const fstring = /^f["']([\s\S]*)["']$/.exec(value)
  if (fstring) {
    return fstring[1]!.replace(
      /\{\{([^{}]+)\}\}|\{([A-Za-z_][A-Za-z0-9_]*)\}/g,
      (_match, escaped: string, name: string) =>
        escaped ? `{${escaped}}` : templateFor(name, parameterNames),
    )
  }
  const parts = splitTopLevelByOperator(value, '+')
  if (parts.length >= 2) {
    const base = resolveBasePart(parts[0]!, constants)
    const suffix = parts.slice(1).join('+')
    const parameter = /^(?:str\()?([A-Za-z_][A-Za-z0-9_]*)\)?$/.exec(suffix.trim())
    if (base && parameter) {
      return `${base}${templateFor(parameter[1]!, parameterNames)}`
    }
  }
  return undefined
}

function splitTopLevelByOperator(value: string, operator: string) {
  const parts: string[] = []
  let current = ''
  let depth = 0
  let quote: string | null = null
  for (let index = 0; index < value.length; index += 1) {
    const char = value[index]!
    if (quote) {
      current += char
      if (char === quote) quote = null
      continue
    }
    if (char === '"' || char === "'") {
      quote = char
      current += char
      continue
    }
    if (char === '(' || char === '[' || char === '{') depth += 1
    if (char === ')' || char === ']' || char === '}') depth -= 1
    if (char === operator && depth === 0) {
      parts.push(current.trim())
      current = ''
      continue
    }
    current += char
  }
  if (current.trim()) parts.push(current.trim())
  return parts
}

function resolveBasePart(value: string, constants: Map<string, string>) {
  const literal = /^["']([^"']+)["']$/.exec(value)
  if (literal) return literal[1]
  const reference = /^(?:self\.)?([A-Za-z_][A-Za-z0-9_]*)$/.exec(value)
  if (reference) return constants.get(reference[1]!)
  return undefined
}

function templateFor(name: string, parameterNames: Set<string>) {
  if (!parameterNames.has(name)) return `{${name}}`
  return `{{ arguments.${name} }}`
}

function extractHeaders(
  source: string,
  credentialKeys: Set<string>,
  warnings: string[],
) {
  const headers: Record<string, string> = {}
  const literal = extractAssignedObject(source, 'headers')
  if (literal) {
    for (const match of literal.matchAll(
      /["']([A-Za-z0-9_-]+)["']\s*:\s*(?:"([^"]*)"|'([^']*)')/g,
    )) {
      headers[match[1]!] = match[2] ?? match[3] ?? ''
    }
  }
  const skipped = new Set<string>()
  for (const match of source.matchAll(
    /(?:^|\n)[ \t]*headers\[\s*["']([A-Za-z0-9_-]+)["']\s*\]\s*=\s*([^\n]+)/g,
  )) {
    const name = match[1]!
    const expression = match[2]!.trim()
    const credential = /credentials(?:\.get\(\s*["']([A-Za-z0-9_]+)["']\s*\)|\[\s*["']([A-Za-z0-9_]+)["']\s*\])/.exec(expression)
    if (credential) {
      const key = credential[1] ?? credential[2]!
      if (!credentialKeys.has(key)) continue
      const prefix = /^["']([^"']*)["']\s*\+/.exec(expression)
      headers[name] = `${prefix?.[1] ?? ''}{{ credentials.${key} }}`
      continue
    }
    // 直接赋值或动态表达式都可能位于 if 分支内，静态转换无法保证条件成立。
    skipped.add(name)
  }
  if (skipped.size) {
    warnings.push(`条件请求头未自动映射：${[...skipped].join('、')}。`)
  }
  return headers
}

/**
 * 提取 `name = { ... }` 的顶层字典内容，兼容单行和多行写法。
 */
function extractAssignedObject(source: string, name: string) {
  const assignment = new RegExp(`(?:^|\\n)[ \\t]*${name}\\s*=\\s*\\{`).exec(source)
  if (!assignment) return undefined
  const start = assignment.index + assignment[0].length
  let depth = 1
  let quote: string | null = null
  for (let index = start; index < source.length; index += 1) {
    const char = source[index]!
    if (quote) {
      if (char === '\\') index += 1
      else if (char === quote) quote = null
      continue
    }
    if (char === '"' || char === "'") {
      quote = char
      continue
    }
    if (char === '{') depth += 1
    if (char === '}') {
      depth -= 1
      if (depth === 0) return source.slice(start, index)
    }
  }
  return undefined
}

function extractNamedMapping(
  args: string[],
  name: 'params' | 'json',
  parameterNames: Set<string>,
  warnings: string[],
) {
  const prefix = `${name}=`
  const expression = args.find((item) => item.startsWith(prefix))?.slice(prefix.length).trim()
  if (!expression) return undefined
  const literal = /^\{([\s\S]*)\}$/.exec(expression)
  if (!literal) {
    warnings.push(`${name} 使用了动态表达式，未自动映射。`)
    return undefined
  }
  const result: Record<string, unknown> = {}
  for (const match of literal[1]!.matchAll(
    /["']([A-Za-z0-9_-]+)["']\s*:\s*(?:"([^"]*)"|'([^']*)'|(true|false|-?\d+(?:\.\d+)?)|([A-Za-z_][A-Za-z0-9_.]*))/gi,
  )) {
    const key = match[1]!
    if (match[2] !== undefined) result[key] = match[2]
    else if (match[3] !== undefined) result[key] = match[3]
    else if (match[4] !== undefined) {
      result[key] = match[4].toLowerCase() === 'true'
        ? true
        : match[4].toLowerCase() === 'false'
          ? false
          : Number(match[4])
    } else if (match[5]) {
      result[key] = parameterNames.has(match[5])
        ? `{{ arguments.${match[5]} }}`
        : match[5]
    }
  }
  return Object.keys(result).length ? result : undefined
}

function buildInputSchema(parameters: Record<string, unknown>[]) {
  const properties: Record<string, unknown> = {}
  const required: string[] = []
  for (const parameter of parameters) {
    const name = stringValue(parameter.name)
    if (!name) continue
    const property: Record<string, unknown> = {
      type: mapDifyType(stringValue(parameter.type)),
    }
    const description =
      localized(parameter.human_description)
      || stringValue(parameter.llm_description)
    if (description) property.description = description
    if (parameter.default !== undefined && parameter.default !== null) {
      property.default = parameter.default
    }
    const options = arrayRecords(parameter.options)
    if (options.length) {
      property.enum = options
        .map((option) => stringValue(option.value) || stringValue(option))
        .filter(Boolean)
    }
    properties[name] = property
    if (parameter.required === true) required.push(name)
  }
  return {
    type: 'object',
    properties,
    required,
    additionalProperties: false,
  }
}

function mapDifyType(type: string) {
  if (type === 'number') return 'number'
  if (type === 'boolean') return 'boolean'
  if (type === 'object') return 'object'
  if (type === 'array') return 'array'
  return 'string'
}

function localized(value: unknown): string {
  const record = asRecord(value)
  return (
    stringValue(record.zh_Hans)
    || stringValue(record.en_US)
    || stringValue(record.zh_CN)
  )
}

function endpointHost(url: string) {
  try {
    return new URL(url).hostname.toLowerCase()
  } catch {
    return undefined
  }
}

function difyEnvName(pluginId: string, key: string) {
  const base = pluginId
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
  const suffix = key
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
  return `DIFY_${base}_${suffix}`
}

function snapshotId(pluginId: string) {
  const value = `dify_${pluginId}`
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
  return value.length >= 3 ? value : `dify_${value}`
}

function sanitizeMethodId(value: string) {
  let id = value
    .replace(/[^A-Za-z0-9_-]+/g, '_')
    .replace(/^_+|_+$/g, '')
  if (!/^[A-Za-z]/.test(id)) id = `tool_${id}`
  return id || 'tool'
}

function uniqueId(value: string, seen: Set<string>) {
  let id = value
  let index = 2
  while (seen.has(id)) {
    id = `${value}_${index}`
    index += 1
  }
  seen.add(id)
  return id
}

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? value as Record<string, unknown>
    : {}
}

function arrayRecords(value: unknown): Record<string, unknown>[] {
  return Array.isArray(value)
    ? value.filter((item): item is Record<string, unknown> =>
        Boolean(item) && typeof item === 'object' && !Array.isArray(item))
    : []
}

function stringArray(value: unknown) {
  return Array.isArray(value)
    ? value.filter((item): item is string => typeof item === 'string')
    : []
}

function stringValue(value: unknown) {
  return typeof value === 'string' ? value.trim() : ''
}
