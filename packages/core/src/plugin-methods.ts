export type PluginMethodRuntimeProtocol =
  | 'http'
  | 'mcp'
  | 'transform'
  | 'daemon'
  | 'unavailable'

export type PluginMethodCredentialState =
  | 'not_installed'
  | 'missing'
  | 'ready'

export interface PluginMethodAnnotations {
  readOnly: boolean
  destructive: boolean
  idempotent: boolean
  openWorld: boolean
}

export interface PluginMethodExecution extends Record<string, unknown> {
  protocol: 'http' | 'mcp' | 'transform' | 'daemon'
  adapter?: string
  operation?: string
  method?: string
  url?: string
  serverId?: string
  toolName?: string
  pluginId?: string
  pluginUniqueIdentifier?: string
  provider?: string
  credentialType?: string
}

export interface PluginMethodDefinition {
  id: string
  title: string
  description: string
  nodeType: string
  inputSchema: Record<string, unknown>
  outputSchema: Record<string, unknown>
  annotations: PluginMethodAnnotations
  execution?: PluginMethodExecution
}

export interface PluginMethodDescriptor {
  pluginEntryId: string
  pluginName: string
  installId?: string
  methodId: string
  name: string
  description: string
  nodeType: string
  inputSchema: Record<string, unknown>
  outputSchema: Record<string, unknown>
  annotations: PluginMethodAnnotations
  credentialState: PluginMethodCredentialState
  protocol: PluginMethodRuntimeProtocol
  available: boolean
}

export type PluginMethodAddability =
  | 'install'
  | 'configure_credentials'
  | 'blocked'
  | 'add'

export interface PluginSnapshotImport {
  entry: {
    id: string
    name: string
    publisher: string
    summary: string
    description: string
    category: string
    icon: string
    accent: string
    capabilities: string[]
  }
  version: string
  license: string
  manifest: Record<string, unknown>
  checksum: string
}

const EMPTY_INPUT_SCHEMA = {
  type: 'object',
  properties: {},
  additionalProperties: false,
}

const EMPTY_OUTPUT_SCHEMA = {
  type: 'object',
  properties: {},
}

/**
 * 将 manifest 的 methods 或兼容 tools 字段归一化为方法清单。
 *
 * @param manifest 插件版本 manifest。
 * @returns 稳定、去重且带默认 Schema 的方法定义。
 */
export function normalizePluginMethods(
  manifest: Record<string, unknown>,
): PluginMethodDefinition[] {
  const source = Array.isArray(manifest.methods)
    ? manifest.methods
    : Array.isArray(manifest.tools)
      ? manifest.tools
      : []
  const seen = new Set<string>()
  const methods: PluginMethodDefinition[] = []
  for (const item of source) {
    const record = asRecord(item)
    const id = stringValue(record.id ?? record.name)
    if (!id || seen.has(id)) continue
    seen.add(id)
    const annotations = asRecord(record.annotations)
    const execution = normalizeExecution(record.execution)
    methods.push({
      id,
      title: stringValue(record.title ?? record.name) || id,
      description: stringValue(record.description),
      nodeType: stringValue(record.nodeType) || `plugin:${id}`,
      inputSchema: cloneSchema(record.inputSchema, EMPTY_INPUT_SCHEMA),
      outputSchema: cloneSchema(record.outputSchema, EMPTY_OUTPUT_SCHEMA),
      annotations: {
        readOnly: booleanValue(annotations.readOnly),
        destructive: booleanValue(annotations.destructive),
        idempotent: booleanValue(annotations.idempotent),
        openWorld: booleanValue(annotations.openWorld),
      },
      ...(execution ? { execution } : {}),
    })
  }
  return methods
}

/**
 * 生成工作流节点类型。
 *
 * @param entryId 插件 registry 条目 ID。
 * @param methodId 方法 ID。
 * @returns 稳定节点类型。
 */
export function pluginMethodNodeType(entryId: string, methodId: string) {
  return `plugin:${entryId}:${methodId}`
}

/**
 * 生成模型可见的稳定工具名，避免不同插件的方法重名。
 *
 * @param entryId 插件 registry 条目 ID。
 * @param methodId 方法 ID。
 * @returns 适合函数调用的小写工具名。
 */
export function pluginMethodToolName(entryId: string, methodId: string) {
  const plugin = sanitizeToolPart(entryId.replace(/^plugin_/, ''))
  const method = sanitizeToolPart(methodId)
  return `${plugin}__${method}`
}

/**
 * 将方法定义与安装状态投影为前端和 Agent 可消费的描述符。
 *
 * 描述符不包含 HTTP/MCP 执行模板，防止执行细节和凭据占位进入浏览器。
 *
 * @param input 插件、安装、凭据与方法定义。
 * @returns 可独立添加的方法描述符。
 */
export function projectPluginMethod(input: {
  pluginEntryId: string
  pluginName: string
  installId?: string
  installEnabled?: boolean
  requiredCredentialKeys: string[]
  configuredCredentialKeys: string[]
  method: PluginMethodDefinition
}): PluginMethodDescriptor {
  const configured = new Set(input.configuredCredentialKeys)
  const missing = input.requiredCredentialKeys.filter((key) => !configured.has(key))
  const credentialState: PluginMethodCredentialState = !input.installId
    ? 'not_installed'
    : missing.length
      ? 'missing'
      : 'ready'
  return {
    pluginEntryId: input.pluginEntryId,
    pluginName: input.pluginName,
    installId: input.installId,
    methodId: input.method.id,
    name: input.method.title,
    description: input.method.description,
    nodeType: pluginMethodNodeType(input.pluginEntryId, input.method.id),
    inputSchema: cloneSchema(input.method.inputSchema, EMPTY_INPUT_SCHEMA),
    outputSchema: cloneSchema(input.method.outputSchema, EMPTY_OUTPUT_SCHEMA),
    annotations: { ...input.method.annotations },
    credentialState,
    protocol: input.method.execution?.protocol ?? 'unavailable',
    available:
      Boolean(input.installId) &&
      input.installEnabled === true &&
      credentialState === 'ready' &&
      Boolean(input.method.execution),
  }
}

/**
 * 判断市场或 Agent 添加方法前的下一步动作。
 *
 * 未安装和缺凭据仍允许进入对应配置流程；安装完整但插件停用或方法缺少
 * 执行说明时，必须阻止写入工作流或 Agent。
 *
 * @param method 方法描述符。
 * @param installed 当前 workspace 是否已安装该插件。
 * @returns 下一步动作。
 */
export function pluginMethodAddability(
  method: PluginMethodDescriptor,
  installed: boolean,
): PluginMethodAddability {
  if (!installed || method.credentialState === 'not_installed') return 'install'
  if (method.credentialState === 'missing') return 'configure_credentials'
  return method.available ? 'add' : 'blocked'
}

function normalizeExecution(value: unknown): PluginMethodExecution | undefined {
  const record = asRecord(value)
  if (
    record.protocol !== 'http'
    && record.protocol !== 'mcp'
    && record.protocol !== 'transform'
    && record.protocol !== 'daemon'
  ) {
    return undefined
  }
  return {
    ...record,
    protocol: record.protocol,
  } as PluginMethodExecution
}

function cloneSchema(
  value: unknown,
  fallback: Record<string, unknown>,
): Record<string, unknown> {
  const record = asRecord(value)
  if (!Object.keys(record).length) return structuredClone(fallback)
  return structuredClone(record)
}

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? value as Record<string, unknown>
    : {}
}

function stringValue(value: unknown) {
  return typeof value === 'string' ? value.trim() : ''
}

function booleanValue(value: unknown) {
  return value === true
}

function sanitizeToolPart(value: string) {
  return value
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_]+/g, '_')
    .replace(/^_+|_+$/g, '')
    || 'method'
}
