import { AppError } from '@ai-reflow/core'
import { unzipSync } from 'fflate'
import { parse as parseYaml } from 'yaml'

const MAX_EXTRACTED_BYTES = 50 * 1024 * 1024
const MAX_FILES = 200
const HTTP_METHODS = ['get', 'post', 'put', 'patch', 'delete', 'head'] as const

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
  protocol: 'http' | 'transform' | 'daemon' | 'unavailable'
  reason?: string
  inputSchema: Record<string, unknown>
  credentialKeys: string[]
}

export interface DifyCredentialPreview {
  key: string
  required: boolean
  label: string
  type: 'secret-input' | 'select' | 'text-input' | string
  options: Array<{ label: string; value: string }>
  default?: string
  placeholder?: string
  help?: string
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

interface TransformRequest {
  adapter: 'dify-json'
  operation: 'parse' | 'delete' | 'replace' | 'insert'
}

interface FeishuAdapterRequest {
  adapter: 'dify-feishu-document'
  operation: string
}

interface ToolBuild {
  id: string
  title: string
  description: string
  inputSchema: Record<string, unknown>
  parameterNames: Set<string>
  upstream?: UpstreamRequest
  transform?: TransformRequest
  feishu?: FeishuAdapterRequest
  provider?: string
  toolName?: string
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
 * 自动识别单次 requests 直调的 HTTP 工具，以及已注册的本地 JSON 转换；
 * SDK 封装、多请求和依赖模型调用的工具会标记 needs_manual，不生成执行方法。
 */
export function buildDifyPluginPreview(input: {
  files: Record<string, Uint8Array>
  pluginId: string
  version: string
  detail: DifyPackageDetail
  packageIdentifier?: string
  runtimeEnabled?: boolean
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
  const feishuHelper = readText('tools/feishu_api_utils.py')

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
      const defaultValue = credentialDefault(credential.default)
      credentials.push({
        key,
        required: credential.required === true,
        label: localized(credential.label) || key,
        type: stringValue(credential.type) || 'text-input',
        options: credentialOptions(credential.options),
        ...(defaultValue === undefined ? {} : { default: defaultValue }),
        ...(localized(credential.placeholder)
          ? { placeholder: localized(credential.placeholder) }
          : {}),
        ...(localized(credential.help)
          ? { help: localized(credential.help) }
          : {}),
      })
    }
  }

  for (const provider of providers) {
    const providerName = stringValue(asRecord(provider.identity).name)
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
      const transform = source
        ? detectBuiltinTransform(rawId, source)
        : undefined
      const feishu = source
        ? detectFeishuDocumentAdapter(input.pluginId, rawId, source, feishuHelper)
        : undefined
      const upstream = source && !transform && !feishu?.adapter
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
        transform,
        feishu: feishu?.adapter,
        provider: providerName,
        toolName: rawId,
        reason: feishu?.reason ?? (source
          ? upstream?.reason
          : '插件包缺少工具执行源码。'),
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
      const method = {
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
      }
      methods.push(method)
      const methodCredentialKeys = new Set<string>()
      collectCredentialTemplates(method.execution, methodCredentialKeys)
      warnings.push(...build.upstream.warnings.map((item) => `${build.title}: ${item}`))
      tools.push({
        id: build.id,
        title: build.title,
        description: build.description,
        status: 'ready',
        protocol: 'http',
        inputSchema: build.inputSchema,
        credentialKeys: [...methodCredentialKeys],
      })
    } else if (build.transform) {
      methods.push({
        id: build.id,
        title: build.title,
        description: build.description,
        inputSchema: build.inputSchema,
        outputSchema: {},
        annotations: {
          readOnly: false,
          destructive: false,
          idempotent: true,
          openWorld: false,
        },
        execution: {
          protocol: 'transform',
          adapter: build.transform.adapter,
          operation: build.transform.operation,
        },
      })
      tools.push({
        id: build.id,
        title: build.title,
        description: build.description,
        status: 'ready',
        protocol: 'transform',
        inputSchema: build.inputSchema,
        credentialKeys: [],
      })
    } else if (build.feishu) {
      network.add('open.feishu.cn')
      const isCreateDocument = build.feishu.operation === 'create_document'
      const inputSchema = isCreateDocument
        ? {
            ...build.inputSchema,
            properties: {
              ...asRecord(build.inputSchema.properties),
              share_with: {
                type: 'string',
                description:
                  '可选。创建后立即把文档分享给该飞书账号（邮箱、open_id 或群 ID），获得可管理权限。',
              },
            },
          }
        : build.inputSchema
      const description = isCreateDocument
        ? `${build.description}${build.description ? ' ' : ''}文档由应用身份创建，默认只有应用可见；要出现在个人云文档中，请填写 share_with 分享给自己，或填写已授权给应用的 folder_token。`
        : build.description
      const execution = {
        protocol: 'http',
        method: 'POST',
        url: 'https://open.feishu.cn/open-apis/auth/v3/tenant_access_token/internal',
        adapter: build.feishu.adapter,
        operation: build.feishu.operation,
        credentialRefs: [
          '{{ credentials.app_id }}',
          '{{ credentials.app_secret }}',
        ],
      }
      methods.push({
        id: build.id,
        title: build.title,
        description,
        inputSchema,
        outputSchema: {},
        annotations: {
          readOnly: FEISHU_READ_ONLY_OPERATIONS.has(build.feishu.operation),
          destructive: FEISHU_DESTRUCTIVE_OPERATIONS.has(build.feishu.operation),
          idempotent: FEISHU_READ_ONLY_OPERATIONS.has(build.feishu.operation),
          openWorld: true,
        },
        execution,
      })
      const methodCredentialKeys = new Set<string>()
      collectCredentialTemplates(execution, methodCredentialKeys)
      tools.push({
        id: build.id,
        title: build.title,
        description,
        status: 'ready',
        protocol: 'http',
        inputSchema,
        credentialKeys: [...methodCredentialKeys],
      })
    } else if (input.runtimeEnabled) {
      const provider = build.provider
        || input.pluginId.split('/').pop()
        || ''
      const toolName = build.toolName || build.id
      methods.push({
        id: build.id,
        title: build.title,
        description: build.description,
        inputSchema: build.inputSchema,
        outputSchema: {},
        annotations: {
          readOnly: false,
          destructive: false,
          idempotent: false,
          openWorld: true,
        },
        execution: {
          protocol: 'daemon',
          pluginId: input.pluginId,
          provider,
          toolName,
          credentialType: credentialKeys.size > 0 ? 'api-key' : 'unauthorized',
          ...(input.packageIdentifier
            ? { pluginUniqueIdentifier: input.packageIdentifier }
            : {}),
        },
      })
      tools.push({
        id: build.id,
        title: build.title,
        description: build.description,
        status: 'ready',
        protocol: 'daemon',
        inputSchema: build.inputSchema,
        credentialKeys: [...credentialKeys],
      })
    } else {
      tools.push({
        id: build.id,
        title: build.title,
        description: build.description,
        status: 'needs_manual',
        protocol: 'unavailable',
        reason: build.reason || '无法静态识别 HTTP 请求，需要手动适配。',
        inputSchema: build.inputSchema,
        credentialKeys: [],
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
          credentialFields: credentials,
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

const BUILTIN_TRANSFORM_SIGNATURES: Record<
  string,
  {
    operation: TransformRequest['operation']
    marker: RegExp
  }
> = {
  parse: {
    operation: 'parse',
    marker: /def\s+_extract\s*\(/,
  },
  json_delete: {
    operation: 'delete',
    marker: /def\s+_delete\s*\(/,
  },
  json_replace: {
    operation: 'replace',
    marker: /def\s+_replace_(?:pattern|key|value)\s*\(/,
  },
  json_insert: {
    operation: 'insert',
    marker: /def\s+_insert\s*\(/,
  },
}

/**
 * 只识别已审计的 jsonpath_ng 本地转换模板，避免把任意 Python 当成可执行代码。
 */
function detectBuiltinTransform(
  methodId: string,
  source: string,
): TransformRequest | undefined {
  const signature = BUILTIN_TRANSFORM_SIGNATURES[methodId]
  if (
    !signature
    || !/from\s+jsonpath_ng\s+import\s+parse/.test(source)
    || !/import\s+json\b/.test(source)
    || !signature.marker.test(source)
  ) {
    return undefined
  }
  return {
    adapter: 'dify-json',
    operation: signature.operation,
  }
}

const FEISHU_DOCUMENT_OPERATIONS = new Set([
  'create_document',
  'get_document_content',
  'write_document',
  'list_document_blocks',
  'search_documents',
  'list_folder',
  'get_document_info',
  'replace_text',
  'insert_content',
  'delete_content',
  'list_comments',
  'add_comment',
  'share_document',
  'export_document',
])

const FEISHU_READ_ONLY_OPERATIONS = new Set([
  'get_document_content',
  'list_document_blocks',
  'search_documents',
  'list_folder',
  'get_document_info',
  'list_comments',
])

const FEISHU_DESTRUCTIVE_OPERATIONS = new Set([
  'delete_content',
])

/**
 * 飞书官方插件的网络请求集中在 tools/feishu_api_utils.py。这里只对经过审计的
 * 插件、helper 指纹和方法名启用应用身份适配，不执行包内 Python。
 */
function detectFeishuDocumentAdapter(
  pluginId: string,
  methodId: string,
  source: string,
  helperSource: string | undefined,
):
  | { adapter?: FeishuAdapterRequest; reason?: string }
  | undefined {
  if (
    pluginId !== 'langgenius/feishu_document'
    || !helperSource?.includes('class FeishuRequest:')
    || !helperSource.includes('API_HOST = "https://open.feishu.cn"')
  ) {
    return undefined
  }
  if (methodId === 'sign_out') {
    return {
      reason: '退出登录依赖 Dify 的用户登录存储，当前项目不支持 per-user 飞书登录。',
    }
  }
  if (methodId === 'import_document') {
    return {
      reason: '文件导入依赖 Dify 上传文件对象和多步任务轮询，需手动适配。',
    }
  }
  if (
    FEISHU_DOCUMENT_OPERATIONS.has(methodId)
    && (
      source.includes(`client.${methodId}(`)
      || source.includes(`FeishuRequest.for_tool(self)`)
    )
  ) {
    return {
      adapter: {
        adapter: 'dify-feishu-document',
        operation: methodId,
      },
    }
  }
  return {
    reason: '飞书工具签名未列入已审计的方法集合，需手动适配。',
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
    if (execution.protocol === 'daemon') {
      const tool = preview.tools.find((item) => item.id === method.id)
      for (const key of tool?.credentialKeys ?? []) secrets.add(key)
    }
  }
  const permissions = asRecord(preview.snapshot.permissions)
  return {
    ...preview.snapshot,
    permissions: {
      ...permissions,
      network: [...network],
      secrets: [...secrets],
      credentialFields: preview.credentials.filter((credential) =>
        secrets.has(credential.key),
      ),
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
  const calls = findHttpCalls(source)
  if (!calls.length) {
    return { reason: '未找到直接 requests/httpx 调用，可能使用 SDK 或多步编排。' }
  }
  if (calls.length > 1) {
    return { reason: '工具包含多个 HTTP 请求，无法自动合并为单次调用。' }
  }
  const call = calls[0]!
  const rawArgs = extractCallArguments(source, call.end)
  if (!rawArgs) {
    return { reason: '无法解析 HTTP 调用参数。' }
  }
  const context = createResolveContext(source, parameterNames)
  const args = parseCallArguments(rawArgs)
  const method = resolveHttpMethod(call.verb, args, context)
  if (!method) {
    return { reason: '无法静态确定 HTTP 方法。' }
  }
  const urlExpression = args.named.url
    ?? (call.verb === 'request' ? args.positional[1] : args.positional[0])
  const url = urlExpression
    ? resolveStringExpression(urlExpression, context)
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
  const headers = extractHeaders(
    source,
    credentialKeys,
    args.named.headers,
    context,
    warnings,
  )
  const query = resolveNamedMapping('params', args.named.params, context, warnings)
  const bodyExpression = args.named.json ?? args.named.data
  const body = resolveNamedMapping('json', bodyExpression, context, warnings)
  if (
    bodyExpression
    && !body
    && ['POST', 'PUT', 'PATCH'].includes(method)
  ) {
    return { reason: '请求体使用了动态或分支表达式，无法静态转换。' }
  }
  if (args.named.data && body) {
    warnings.push('data 参数已按 JSON 请求体转换。')
  }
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

interface HttpCall {
  verb: string
  index: number
  end: number
}

interface StringBinding {
  value: string
  fstring: boolean
}

interface ResolveContext {
  source: string
  bindings: Map<string, StringBinding>
  parameterNames: Set<string>
  locals: Map<string, string>
  credentials: Map<string, string>
  seenBindings: Set<string>
  seenObjects: Set<string>
}

interface ParsedCallArguments {
  positional: string[]
  named: Record<string, string>
}

function findHttpCalls(source: string): HttpCall[] {
  const calls: HttpCall[] = []
  for (const match of source.matchAll(
    /\b(?:requests|httpx)\s*\.\s*(get|post|put|patch|delete|head|request)\s*\(/g,
  )) {
    calls.push({
      verb: match[1]!,
      index: match.index ?? 0,
      end: (match.index ?? 0) + match[0].length,
    })
  }
  for (const session of extractSessionVariables(source)) {
    const pattern = new RegExp(
      `\\b${escapeRegExp(session)}\\s*\\.\\s*(get|post|put|patch|delete|head|request)\\s*\\(`,
      'g',
    )
    for (const match of source.matchAll(pattern)) {
      calls.push({
        verb: match[1]!,
        index: match.index ?? 0,
        end: (match.index ?? 0) + match[0].length,
      })
    }
  }
  return calls
    .sort((left, right) => left.index - right.index)
    .filter((call, index, list) =>
      index === 0 || call.index !== list[index - 1]!.index)
}

function extractSessionVariables(source: string) {
  const sessions = new Set<string>()
  for (const match of source.matchAll(
    /(?:^|\n)[ \t]*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(?:requests|httpx)\s*\.\s*(?:session|Session|Client)\s*\(/g,
  )) {
    sessions.add(match[1]!)
  }
  for (const match of source.matchAll(
    /(?:^|\n)[ \t]*with\s+(?:requests|httpx)\s*\.\s*(?:session|Session|Client)\s*\([^)]*\)\s+as\s+([A-Za-z_][A-Za-z0-9_]*)/g,
  )) {
    sessions.add(match[1]!)
  }
  return sessions
}

function escapeRegExp(value: string) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

function parseCallArguments(raw: string): ParsedCallArguments {
  const positional: string[] = []
  const named: Record<string, string> = {}
  for (const part of splitTopLevel(raw)) {
    const equals = findTopLevelChar(part, '=')
    const key = equals > 0 ? part.slice(0, equals).trim() : ''
    if (
      equals > 0
      && part[equals + 1] !== '='
      && /^[A-Za-z_][A-Za-z0-9_]*$/.test(key)
    ) {
      named[key] = part.slice(equals + 1).trim()
    } else {
      positional.push(part)
    }
  }
  return { positional, named }
}

function resolveHttpMethod(
  verb: string,
  args: ParsedCallArguments,
  context: ResolveContext,
) {
  if (verb !== 'request') {
    return HTTP_METHODS.includes(verb as typeof HTTP_METHODS[number])
      ? verb.toUpperCase()
      : undefined
  }
  const expression = args.named.method ?? args.positional[0]
  const resolved = expression
    ? resolveStringExpression(expression, context)
    : undefined
  const method = resolved?.trim().toLowerCase()
  return method && HTTP_METHODS.includes(method as typeof HTTP_METHODS[number])
    ? method.toUpperCase()
    : undefined
}

function createResolveContext(
  source: string,
  parameterNames: Set<string>,
): ResolveContext {
  const locals = new Map<string, string>()
  for (const match of source.matchAll(
    /(?:^|\n)[ \t]*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*tool_parameters(?:\.get\(\s*["']([^"']+)["']|\[\s*["']([^"']+)["']\s*\])/g,
  )) {
    locals.set(match[1]!, match[2] ?? match[3]!)
  }
  const credentials = new Map<string, string>()
  for (const match of source.matchAll(
    /(?:^|\n)[ \t]*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(?:self\.)?(?:runtime\.)?credentials(?:\.get\(\s*["']([^"']+)["']|\[\s*["']([^"']+)["']\s*\])/g,
  )) {
    credentials.set(match[1]!, match[2] ?? match[3]!)
  }
  return {
    source,
    bindings: extractStringBindings(source),
    parameterNames,
    locals,
    credentials,
    seenBindings: new Set(),
    seenObjects: new Set(),
  }
}

function extractStringBindings(source: string) {
  const bindings = new Map<string, StringBinding>()
  for (const match of source.matchAll(
    /(?:^|\n)[ \t]*(?:self\.)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(f?)(["'])([^\n]*?)\3/g,
  )) {
    bindings.set(match[1]!, {
      value: match[4]!,
      fstring: match[2] === 'f',
    })
  }
  return bindings
}

function resolveStringExpression(
  expression: string,
  context: ResolveContext,
): string | undefined {
  const value = expression.trim()
  const literal = /^([\"'])([\s\S]*)\1$/.exec(value)
  if (literal) return literal[2]
  const fstring = /^f([\"'])([\s\S]*)\1$/.exec(value)
  if (fstring) return interpolateFString(fstring[2]!, context)
  if (value.startsWith('str(') && value.endsWith(')')) {
    return resolveStringExpression(value.slice(4, -1), context)
  }
  if (value.startsWith('URL(') && value.endsWith(')')) {
    return resolveStringExpression(value.slice(4, -1), context)
  }
  const access = resolveParameterAccess(value, context)
    ?? resolveCredentialAccess(value, context)
  if (access) return access
  const reference = /^(?:self\.)?([A-Za-z_][A-Za-z0-9_]*)$/.exec(value)
  if (reference) return resolveIdentifier(reference[1]!, context)
  const parts = splitTopLevel(value, '+')
  if (parts.length > 1) {
    const resolved = parts.map((part) => resolveStringExpression(part, context))
    if (resolved.every((part): part is string => part !== undefined)) {
      return resolved.join('')
    }
  }
  return undefined
}

function resolveIdentifier(name: string, context: ResolveContext): string | undefined {
  if (context.parameterNames.has(name)) return `{{ arguments.${name} }}`
  const local = context.locals.get(name)
  if (local) return `{{ arguments.${local} }}`
  const credential = context.credentials.get(name)
  if (credential) return `{{ credentials.${credential} }}`
  const binding = context.bindings.get(name)
  if (!binding || context.seenBindings.has(name)) return undefined
  context.seenBindings.add(name)
  const resolved = binding.fstring
    ? interpolateFString(binding.value, context)
    : binding.value
  context.seenBindings.delete(name)
  return resolved
}

function interpolateFString(value: string, context: ResolveContext) {
  let failed = false
  const result = value.replace(
    /\{\{([^{}]+)\}\}|\{([^{}]+)\}/g,
    (_match, escaped: string | undefined, expression: string | undefined) => {
      if (escaped !== undefined) return `{${escaped}}`
      const resolved = expression
        ? resolveStringExpression(expression, context)
        : undefined
      if (resolved === undefined) {
        failed = true
        return ''
      }
      return resolved
    },
  )
  return failed ? undefined : result
}

function resolveParameterAccess(
  expression: string,
  _context: ResolveContext,
) {
  const match = /^tool_parameters(?:\.get\(\s*["']([^"']+)["'](?:\s*,[^)]*)?\)|\[\s*["']([^"']+)["']\s*\])$/.exec(
    expression.trim(),
  )
  const name = match?.[1] ?? match?.[2]
  return name ? `{{ arguments.${name} }}` : undefined
}

function resolveCredentialAccess(
  expression: string,
  _context: ResolveContext,
) {
  const match = /^(?:self\.)?(?:runtime\.)?credentials(?:\.get\(\s*["']([^"']+)["'](?:\s*,[^)]*)?\)|\[\s*["']([^"']+)["']\s*\])$/.exec(
    expression.trim(),
  )
  const name = match?.[1] ?? match?.[2]
  return name ? `{{ credentials.${name} }}` : undefined
}

function splitTopLevel(value: string, separator = ',') {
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
    if (char === separator && depth === 0) {
      parts.push(current.trim())
      current = ''
      continue
    }
    current += char
  }
  if (current.trim()) parts.push(current.trim())
  return parts
}

function extractHeaders(
  source: string,
  credentialKeys: Set<string>,
  expression: string | undefined,
  context: ResolveContext,
  warnings: string[],
) {
  const headers: Record<string, string> = {}
  const resolved = expression
    ? resolveObjectExpression(expression, context, warnings, 'headers')
    : undefined
  const fallback = !expression ? extractAssignedObject(source, 'headers') : undefined
  const object = resolved
    ?? (fallback
      ? parseObjectLiteral(fallback, context, warnings, 'headers')
      : undefined)
  if (object) {
    for (const [name, value] of Object.entries(object)) {
      if (typeof value === 'string') headers[name] = value
      else if (typeof value === 'number' || typeof value === 'boolean') {
        headers[name] = String(value)
      } else {
        warnings.push(`请求头 ${name} 不是字符串，未自动映射。`)
      }
    }
  } else if (expression) {
    warnings.push('headers 使用了动态表达式，未自动映射。')
  }
  const skipped = new Set<string>()
  for (const match of source.matchAll(
    /(?:^|\n)[ \t]*headers\[\s*["']([A-Za-z0-9_-]+)["']\s*\]\s*=\s*([^\n]+)/g,
  )) {
    const name = match[1]!
    const expression = match[2]!.trim()
    const resolvedValue = resolveStringExpression(expression, context)
    if (
      resolvedValue
      && resolvedValue.includes('{{ credentials.')
      && [...credentialKeys].some((key) =>
        resolvedValue.includes(`{{ credentials.${key} }}`))
    ) {
      headers[name] = resolvedValue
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

function resolveNamedMapping(
  name: 'params' | 'json',
  expression: string | undefined,
  context: ResolveContext,
  warnings: string[],
) {
  if (!expression) return undefined
  const resolved = resolveObjectExpression(expression, context, warnings, name)
  if (resolved && typeof resolved === 'object' && !Array.isArray(resolved)) {
    return resolved as Record<string, unknown>
  }
  warnings.push(`${name} 使用了动态表达式，未自动映射。`)
  return undefined
}

function resolveObjectExpression(
  expression: string,
  context: ResolveContext,
  warnings: string[],
  label: string,
): Record<string, unknown> | undefined {
  const value = expression.trim()
  const literal = /^\{([\s\S]*)\}$/.exec(value)
  if (literal) {
    return parseObjectLiteral(literal[1]!, context, warnings, label)
  }
  const reference = /^(?:self\.)?([A-Za-z_][A-Za-z0-9_]*)$/.exec(value)
  if (!reference) return undefined
  const name = reference[1]!
  if (context.seenObjects.has(name)) return undefined
  if (countObjectAssignments(context.source, name) !== 1) return undefined
  const assigned = extractAssignedObject(context.source, name)
  if (!assigned) return undefined
  context.seenObjects.add(name)
  const resolved = parseObjectLiteral(assigned, context, warnings, label)
  context.seenObjects.delete(name)
  return resolved
}

function countObjectAssignments(source: string, name: string) {
  return [...source.matchAll(
    new RegExp(`(?:^|\\n)[ \\t]*${escapeRegExp(name)}\\s*=\\s*\\{`, 'g'),
  )].length
}

function parseObjectLiteral(
  value: string,
  context: ResolveContext,
  warnings: string[],
  label: string,
): Record<string, unknown> | undefined {
  const result: Record<string, unknown> = {}
  for (const entry of splitTopLevel(value)) {
    if (!entry) continue
    const colon = findTopLevelChar(entry, ':')
    if (colon < 0) {
      warnings.push(`${label} 中有无法解析的字段。`)
      continue
    }
    const key = objectKey(entry.slice(0, colon).trim())
    if (!key) {
      warnings.push(`${label} 中有无法解析的字段名。`)
      continue
    }
    const item = resolveObjectValue(
      entry.slice(colon + 1).trim(),
      context,
      warnings,
      `${label}.${key}`,
    )
    if (item === undefined) {
      warnings.push(`${label}.${key} 使用了动态表达式，未自动映射。`)
      continue
    }
    result[key] = item
  }
  return Object.keys(result).length ? result : undefined
}

function resolveObjectValue(
  expression: string,
  context: ResolveContext,
  warnings: string[],
  label: string,
): unknown {
  const value = expression.trim()
  const literal = /^([\"'])([\s\S]*)\1$/.exec(value)
  if (literal) return literal[2]
  const fstring = /^f([\"'])([\s\S]*)\1$/.exec(value)
  if (fstring) return interpolateFString(fstring[2]!, context)
  if (/^(?:true|false)$/i.test(value)) return value.toLowerCase() === 'true'
  if (/^-?\d+(?:\.\d+)?$/.test(value)) return Number(value)
  if (/^(?:None|null)$/.test(value)) return null
  if (value.startsWith('{') && value.endsWith('}')) {
    return parseObjectLiteral(value.slice(1, -1), context, warnings, label)
  }
  if (value.startsWith('[') && value.endsWith(']')) {
    return parseArrayLiteral(value.slice(1, -1), context, warnings, label)
  }
  const access = resolveParameterAccess(value, context)
    ?? resolveCredentialAccess(value, context)
  if (access) return access
  const reference = /^(?:self\.)?([A-Za-z_][A-Za-z0-9_]*)$/.exec(value)
  if (reference) {
    const resolved = resolveIdentifier(reference[1]!, context)
    if (resolved !== undefined) return resolved
  }
  return resolveStringExpression(value, context)
}

function parseArrayLiteral(
  value: string,
  context: ResolveContext,
  warnings: string[],
  label: string,
) {
  const result: unknown[] = []
  for (const item of splitTopLevel(value)) {
    if (!item) continue
    const resolved = resolveObjectValue(item, context, warnings, label)
    if (resolved === undefined) return undefined
    result.push(resolved)
  }
  return result
}

function objectKey(value: string) {
  const literal = /^([\"'])([\s\S]*)\1$/.exec(value)
  if (literal) return literal[2]!
  return /^[A-Za-z_][A-Za-z0-9_]*$/.test(value) ? value : undefined
}

function findTopLevelChar(value: string, target: string) {
  let depth = 0
  let quote: string | null = null
  for (let index = 0; index < value.length; index += 1) {
    const char = value[index]!
    if (quote) {
      if (char === '\\') index += 1
      else if (char === quote) quote = null
      continue
    }
    if (char === '"' || char === "'") {
      quote = char
      continue
    }
    if (char === '(' || char === '[' || char === '{') depth += 1
    if (char === ')' || char === ']' || char === '}') depth -= 1
    if (char === target && depth === 0) return index
  }
  return -1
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

function credentialDefault(value: unknown) {
  if (typeof value === 'string') return value
  if (typeof value === 'number' || typeof value === 'boolean') {
    return String(value)
  }
  return undefined
}

function credentialOptions(value: unknown) {
  if (!Array.isArray(value)) return []
  return value.flatMap((item) => {
    if (typeof item === 'string') {
      const optionValue = item.trim()
      return optionValue ? [{ label: optionValue, value: optionValue }] : []
    }
    const option = asRecord(item)
    const optionValue = stringValue(option.value)
    if (!optionValue) return []
    return [{
      label: localized(option.label) || optionValue,
      value: optionValue,
    }]
  })
}
