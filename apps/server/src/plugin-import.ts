import { createHash } from 'node:crypto'
import {
  AppError,
  normalizePluginMethods,
  pluginMethodNodeType,
  type PluginMethodDefinition,
  type PluginSnapshotImport,
} from '@ai-reflow/core'
import { z } from 'zod'

export const pluginImportRequestSchema = z.object({
  snapshot: z.unknown(),
})

const methodExecutionSchema = z.discriminatedUnion('protocol', [
  z
    .object({
      protocol: z.literal('http'),
      method: z
        .enum(['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'HEAD'])
        .optional()
        .default('GET'),
      url: z.string().trim().min(1),
      adapter: z.string().trim().min(1).max(80).optional(),
      query: z.record(z.string(), z.unknown()).optional(),
      headers: z.record(z.string(), z.unknown()).optional(),
      body: z.unknown().optional(),
      outputMode: z.string().trim().min(1).max(80).optional(),
    })
    .catchall(z.unknown()),
  z
    .object({
      protocol: z.literal('mcp'),
      serverId: z.string().trim().min(1).max(120),
      toolName: z.string().trim().min(1).max(160),
    })
    .catchall(z.unknown()),
  z
    .object({
      protocol: z.literal('transform'),
      adapter: z.literal('dify-json'),
      operation: z.enum(['parse', 'delete', 'replace', 'insert']),
    })
    .catchall(z.unknown()),
  z
    .object({
      protocol: z.literal('daemon'),
      pluginId: z.string().trim().min(1).max(160),
      provider: z.string().trim().min(1).max(160),
      toolName: z.string().trim().min(1).max(160),
      credentialType: z.enum(['api-key', 'unauthorized']).optional(),
      pluginUniqueIdentifier: z.string().trim().min(1).max(240).optional(),
    })
    .catchall(z.unknown()),
])

const methodSchema = z
  .object({
    id: z
      .string()
      .trim()
      .min(1)
      .max(80)
      .regex(
        /^[A-Za-z][A-Za-z0-9_-]*$/,
        '方法 ID 只能包含字母、数字、下划线和短横线。',
      ),
    title: z.string().trim().min(1).max(120).optional(),
    description: z.string().trim().max(2000).optional(),
    nodeType: z.string().trim().min(1).max(240).optional(),
    inputSchema: z.record(z.string(), z.unknown()).optional(),
    outputSchema: z.record(z.string(), z.unknown()).optional(),
    annotations: z
      .object({
        readOnly: z.boolean().optional(),
        destructive: z.boolean().optional(),
        idempotent: z.boolean().optional(),
        openWorld: z.boolean().optional(),
      })
      .optional(),
    execution: methodExecutionSchema,
  })
  .catchall(z.unknown())

const permissionsSchema = z
  .object({
    network: z.array(z.string().trim().min(1).max(255)).max(100).optional(),
    secrets: z.array(z.string().trim().min(1).max(120)).max(50).optional(),
    mcp: z.array(z.string().trim().min(1).max(120)).max(50).optional(),
    files: z.array(z.string().trim().min(1).max(255)).max(50).optional(),
    resources: z.record(z.string(), z.unknown()).optional(),
  })
  .catchall(z.unknown())

const snapshotSchema = z
  .object({
    id: z
      .string()
      .trim()
      .min(3)
      .max(80)
      .regex(
        /^[a-z][a-z0-9_]*$/,
        '插件 ID 只能包含小写字母、数字和下划线。',
      ),
    name: z.string().trim().min(1).max(120),
    publisher: z.string().trim().min(1).max(120),
    summary: z.string().trim().min(1).max(500),
    description: z.string().trim().max(4000).optional().default(''),
    version: z
      .string()
      .trim()
      .regex(
        /^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/,
        '插件版本必须使用语义化版本，例如 1.0.0。',
      ),
    category: z.string().trim().min(1).max(80),
    icon: z.string().trim().min(1).max(40).optional().default('plug'),
    accent: z
      .enum(['violet', 'rose', 'mint', 'amber', 'sky'])
      .optional()
      .default('sky'),
    license: z.string().trim().min(1).max(80).optional().default('NOASSERTION'),
    capabilities: z.array(z.string().trim().min(1).max(80)).max(30).optional(),
    permissions: permissionsSchema.optional().default({}),
    methods: z.array(methodSchema).min(1).max(100),
  })
  .catchall(z.unknown())

const RESERVED_SECRET_NAMES = new Set([
  'ENCRYPTION_KEY',
  'DATABASE_URL',
  'SESSION_SECRET',
  'AUTH_SECRET',
  'AMAP_WEB_KEY',
  'PLUGIN_API_KEY',
])
const RESERVED_SECRET_PREFIXES = ['AI_REFLOW_', 'MCP_', 'AMAP_']

/**
 * 校验并归一化导入的插件快照。
 *
 * 快照只允许声明 secret:// 键名模板，不允许携带真实凭据。HTTP 地址的
 * host 必须列在 permissions.network 中，凭据模板必须列在
 * permissions.secrets 中。
 *
 * @param value 用户粘贴或上传的 JSON 快照。
 * @returns 可写入 registry 的不可变版本快照。
 */
export function preparePluginSnapshot(value: unknown): PluginSnapshotImport {
  const parsed = snapshotSchema.safeParse(value)
  if (!parsed.success) {
    throw new AppError({
      code: 'PLUGIN_IMPORT_INVALID',
      message: '插件快照未通过校验。',
      status: 422,
      issues: parsed.error.issues.map((issue) => ({
        code: 'PLUGIN_IMPORT_INVALID',
        message: issue.message,
        field: issue.path.join('.'),
      })),
    })
  }
  const snapshot = parsed.data
  const network = snapshot.permissions.network ?? []
  const secrets = new Set(snapshot.permissions.secrets ?? [])
  for (const key of secrets) {
    if (isReservedSecretName(key)) {
      throw new AppError({
        code: 'PLUGIN_IMPORT_SECRET_RESERVED',
        message: `插件不能申请访问服务端保留密钥 ${key}，请使用专用凭据变量。`,
        status: 422,
      })
    }
  }
  const methods = normalizePluginMethods({
    methods: snapshot.methods,
  }).map((method) => ({
    ...method,
    nodeType: pluginMethodNodeType(snapshot.id, method.id),
  }))
  validateExecutions(methods, network, secrets)
  const manifest = normalizeManifest(snapshot, methods)
  return {
    entry: {
      id: snapshot.id,
      name: snapshot.name,
      publisher: snapshot.publisher,
      summary: snapshot.summary,
      description: snapshot.description || snapshot.summary,
      category: snapshot.category,
      icon: snapshot.icon,
      accent: snapshot.accent,
      capabilities: snapshot.capabilities ?? [],
    },
    version: snapshot.version,
    license: snapshot.license,
    manifest,
    checksum: `sha256:${createHash('sha256').update(stableJson(manifest)).digest('hex')}`,
  }
}

function validateExecutions(
  methods: PluginMethodDefinition[],
  network: string[],
  secrets: Set<string>,
) {
  for (const method of methods) {
    const execution = method.execution
    if (!execution) {
      throw new AppError({
        code: 'PLUGIN_IMPORT_EXECUTION_REQUIRED',
        message: `方法 ${method.id} 缺少 execution。`,
        status: 422,
      })
    }
    if (execution.protocol === 'http') {
      let url: URL
      try {
        url = new URL(String(execution.url ?? ''))
      } catch {
        throw new AppError({
          code: 'PLUGIN_IMPORT_URL_INVALID',
          message: `方法 ${method.id} 的 URL 不合法。`,
          status: 422,
        })
      }
      if (
        !['http:', 'https:'].includes(url.protocol) ||
        url.username ||
        url.password
      ) {
        throw new AppError({
          code: 'PLUGIN_IMPORT_URL_INVALID',
          message: `方法 ${method.id} 只允许无内嵌凭据的 HTTP/HTTPS URL。`,
          status: 422,
        })
      }
      if (!hostAllowed(url.hostname, network)) {
        throw new AppError({
          code: 'PLUGIN_IMPORT_HOST_NOT_ALLOWED',
          message: `方法 ${method.id} 的 host ${url.hostname} 未列入 permissions.network。`,
          status: 422,
        })
      }
    }
    for (const key of credentialTemplates(execution)) {
      if (!secrets.has(key)) {
        throw new AppError({
          code: 'PLUGIN_IMPORT_SECRET_NOT_DECLARED',
          message: `方法 ${method.id} 使用了未声明的凭据 ${key}。`,
          status: 422,
        })
      }
    }
    if (containsSecretReference(execution)) {
      throw new AppError({
        code: 'PLUGIN_IMPORT_SECRET_REFERENCE_FORBIDDEN',
        message: `方法 ${method.id} 不能在 manifest 中保存 secret:// 引用。`,
        status: 422,
      })
    }
  }
}

function normalizeManifest(
  snapshot: z.infer<typeof snapshotSchema>,
  methods: PluginMethodDefinition[],
): Record<string, unknown> {
  return {
    ...snapshot,
    kind: 'tool',
    methods: methods.map((method) => ({
      ...method,
      execution: method.execution,
    })),
    permissions: snapshot.permissions,
  }
}

function credentialTemplates(value: unknown, keys = new Set<string>()) {
  if (typeof value === 'string') {
    const pattern = /\{\{\s*credentials\.([A-Za-z_][A-Za-z0-9_]*)\s*\}\}/g
    for (const match of value.matchAll(pattern)) keys.add(match[1]!)
    return keys
  }
  if (Array.isArray(value)) {
    for (const item of value) credentialTemplates(item, keys)
    return keys
  }
  if (value && typeof value === 'object') {
    for (const item of Object.values(value as Record<string, unknown>)) {
      credentialTemplates(item, keys)
    }
  }
  return keys
}

function containsSecretReference(value: unknown): boolean {
  if (typeof value === 'string') return value.includes('secret://')
  if (Array.isArray(value)) return value.some(containsSecretReference)
  if (value && typeof value === 'object') {
    return Object.values(value as Record<string, unknown>)
      .some(containsSecretReference)
  }
  return false
}

function hostAllowed(hostname: string, allowedHosts: string[]) {
  const host = hostname.toLowerCase()
  return allowedHosts.some((allowed) => {
    const value = allowed.trim().toLowerCase()
    if (!value) return false
    if (value.startsWith('*.')) return host.endsWith(value.slice(1))
    return host === value
  })
}

function stableJson(value: unknown): string {
  if (value === null || typeof value !== 'object') {
    return JSON.stringify(value) ?? String(value)
  }
  if (Array.isArray(value)) {
    return `[${value.map(stableJson).join(',')}]`
  }
  const entries = Object.entries(value as Record<string, unknown>)
    .filter(([, item]) => item !== undefined)
    .sort(([left], [right]) => left.localeCompare(right))
  return `{${entries
    .map(([key, item]) => `${JSON.stringify(key)}:${stableJson(item)}`)
    .join(',')}}`
}

function isReservedSecretName(value: string) {
  return (
    RESERVED_SECRET_NAMES.has(value) ||
    RESERVED_SECRET_PREFIXES.some((prefix) => value.startsWith(prefix))
  )
}
