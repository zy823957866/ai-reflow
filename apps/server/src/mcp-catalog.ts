import { AppError } from '@ai-reflow/core'
import {
  allowPrivateNetworkAccess,
  assertPublicNetworkHost,
  isPrivateNetworkHostname,
  type HostLookup,
} from '@ai-reflow/platform'
import { z } from 'zod'

const catalogPluginSchema = z.object({
  mcpId: z.string().trim().min(1).max(80),
  name: z.string().trim().min(1).max(120),
  description: z.string().max(2000).optional().default(''),
  version: z.string().max(64).optional().default(''),
  tools: z
    .array(z.object({ name: z.string().trim().min(1).max(120) }))
    .min(1)
    .max(5),
  mcpUrl: z.string().url().max(2000),
})

export const importMcpFromCatalogSchema = z.object({
  catalogUrl: z.string().trim().url().max(2000),
  mcpIds: z.array(z.string().trim().min(1).max(80)).min(1).max(5),
  secretRef: z
    .string()
    .regex(/^secret:\/\/[A-Za-z0-9._/-]+$/, '凭据必须使用 secret:// 引用。')
    .optional()
    .default('secret://env/PLUGIN_API_KEY'),
  requestTimeoutMs: z.number().int().min(1000).max(30_000).optional().default(10_000),
})

export type ImportMcpFromCatalogInput = z.infer<typeof importMcpFromCatalogSchema>
export type CatalogPlugin = z.infer<typeof catalogPluginSchema>

interface CatalogFetchOptions {
  lookupImpl?: HostLookup
}

const catalogPageSchema = z.object({
  items: z.array(z.object({
    mcpId: z.string(),
    name: z.string(),
    description: z.string().optional().default(''),
    version: z.string().optional().default(''),
    tags: z.array(z.string()).optional().default([]),
    toolCount: z.number().int().nonnegative().optional(),
    tools: z.array(z.object({ name: z.string() })).optional().default([]),
  })),
  nextCursor: z.string().optional(),
  total: z.number().int().nonnegative().default(0),
})

/**
 * 代理查询插件目录，避免浏览器直连产生 CORS 与混合内容问题。
 *
 * @param catalogUrl 目录基础地址。
 * @param query 关键词、游标与条数。
 * @returns 目录分页结果。
 */
export async function fetchCatalogPage(
  catalogUrl: string,
  query: { q?: string; cursor?: string; limit?: number },
  options: CatalogFetchOptions = {},
) {
  const base = assertCatalogUrl(catalogUrl)
  const url = new URL('./v1/catalog', base.href.endsWith('/') ? base.href : `${base.href}/`)
  if (query.q?.trim()) url.searchParams.set('q', query.q.trim())
  if (query.cursor) url.searchParams.set('cursor', query.cursor)
  url.searchParams.set('limit', String(Math.min(50, Math.max(1, query.limit ?? 20))))
  const response = await fetchCatalogResponse(url, 10_000, options)
  if (!response.ok) {
    throw new AppError({
      code: `CATALOG_HTTP_${response.status}`,
      message: `插件目录返回 ${response.status}。`,
      status: 502,
    })
  }
  const parsed = catalogPageSchema.safeParse(await response.json())
  if (!parsed.success) {
    throw new AppError({
      code: 'CATALOG_PAYLOAD_INVALID',
      message: '插件目录返回的分页结构不符合约定。',
      status: 502,
    })
  }
  return {
    items: parsed.data.items.map((item) => ({
      mcpId: item.mcpId,
      name: item.name,
      description: item.description ?? '',
      version: item.version ?? '',
      tags: item.tags ?? [],
      toolCount: item.toolCount ?? item.tools.length,
    })),
    nextCursor: parsed.data.nextCursor,
    total: parsed.data.total,
  }
}

/**
 * 校验目录地址。
 *
 * 默认只允许 HTTPS 公网地址；设置 AI_REFLOW_ALLOW_PRIVATE=true 后允许本地联调。
 *
 * @param value 目录基础地址。
 * @returns 解析后的 URL。
 */
export function assertCatalogUrl(value: string) {
  let url: URL
  try {
    url = new URL(value)
  } catch {
    throw new AppError({
      code: 'CATALOG_URL_INVALID',
      message: '插件目录地址不是合法 URL。',
      status: 422,
    })
  }
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password) {
    throw new AppError({
      code: 'CATALOG_URL_INVALID',
      message: '插件目录地址必须是纯 http/https 地址。',
      status: 422,
    })
  }
  const allowPrivate = allowPrivateNetworkAccess()
  if (url.protocol === 'http:' && !allowPrivate) {
    throw new AppError({
      code: 'CATALOG_URL_INSECURE',
      message: '插件目录必须使用 HTTPS；本地联调请设置 AI_REFLOW_ALLOW_PRIVATE=true。',
      status: 422,
    })
  }
  if (isPrivateNetworkHostname(url.hostname) && !allowPrivate) {
    throw new AppError({
      code: 'CATALOG_HOST_BLOCKED',
      message: `插件目录地址 ${url.hostname} 属于内网或回环地址。`,
      status: 422,
    })
  }
  return url
}

/**
 * 拉取单个插件的目录详情。
 *
 * @param catalogUrl 目录基础地址。
 * @param mcpId 插件 id。
 * @param timeoutMs 请求超时。
 * @returns 已校验的插件详情。
 */
export async function fetchCatalogPlugin(
  catalogUrl: string,
  mcpId: string,
  timeoutMs: number,
  options: CatalogFetchOptions = {},
): Promise<CatalogPlugin> {
  const base = assertCatalogUrl(catalogUrl)
  const url = new URL(
    `./v1/plugins/${encodeURIComponent(mcpId)}`,
    base.href.endsWith('/') ? base.href : `${base.href}/`,
  )
  const response = await fetchCatalogResponse(url, timeoutMs, options)
  if (!response.ok) {
    throw new AppError({
      code: `CATALOG_HTTP_${response.status}`,
      message: `插件目录返回 ${response.status}。`,
      status: response.status === 404 ? 404 : 502,
    })
  }
  const body = await response.json() as unknown
  const parsed = catalogPluginSchema.safeParse(body)
  if (!parsed.success) {
    throw new AppError({
      code: 'CATALOG_PAYLOAD_INVALID',
      message: '插件目录返回的数据结构不符合约定。',
      status: 502,
      issues: parsed.error.issues.map((issue) => ({
        code: 'CATALOG_PAYLOAD_INVALID',
        message: issue.message,
        field: issue.path.join('.'),
      })),
    })
  }
  const mcpUrl = new URL(parsed.data.mcpUrl)
  if (mcpUrl.origin !== base.origin) {
    throw new AppError({
      code: 'CATALOG_ORIGIN_MISMATCH',
      message: '插件 MCP 地址必须与目录同源。',
      status: 422,
    })
  }
  return parsed.data
}

/**
 * 将目录详情转换为创建 MCP 连接的入参。
 *
 * @param plugin 目录返回的插件详情。
 * @param secretRef 令牌引用。
 * @returns createMcpServerSchema 可接受的入参。
 */
export function toMcpServerInput(plugin: CatalogPlugin, secretRef: string) {
  const endpoint = new URL(plugin.mcpUrl)
  const slug = plugin.mcpId.toLowerCase()
  if (!/^[a-z0-9][a-z0-9_-]*$/.test(slug)) {
    throw new AppError({
      code: 'CATALOG_SLUG_INVALID',
      message: `插件 id ${plugin.mcpId} 不能作为 MCP slug。`,
      status: 422,
    })
  }
  return {
    name: plugin.name.slice(0, 120),
    slug,
    description: plugin.description.slice(0, 2000),
    transport: 'streamable-http' as const,
    endpoint: endpoint.href,
    authType: 'bearer' as const,
    secretRef,
    headers: { Authorization: secretRef },
    allowlist: [endpoint.hostname],
    toolAllowlist: plugin.tools.map((tool) => tool.name),
    timeouts: { requestMs: 60_000 },
    enabled: true,
  }
}

async function fetchCatalogResponse(
  url: URL,
  timeoutMs: number,
  options: CatalogFetchOptions,
) {
  try {
    await assertPublicNetworkHost(url.hostname, {
      lookupImpl: options.lookupImpl,
      allowPrivate: allowPrivateNetworkAccess(),
    })
  } catch (error) {
    throw new AppError({
      code: 'CATALOG_HOST_BLOCKED',
      message: `插件目录地址 ${url.hostname} 无法通过公网校验。`,
      status: 422,
      details: {
        reason: error instanceof Error ? error.message : String(error),
      },
    })
  }
  let response: Response
  try {
    response = await fetch(url, {
      headers: { Accept: 'application/json' },
      signal: AbortSignal.timeout(timeoutMs),
      redirect: 'manual',
    })
  } catch (error) {
    throw new AppError({
      code: 'CATALOG_UNREACHABLE',
      message: `无法访问插件目录 ${url.host}。`,
      status: 502,
      details: { reason: error instanceof Error ? error.message : String(error) },
    })
  }
  if (response.status >= 300 && response.status < 400) {
    throw new AppError({
      code: 'CATALOG_REDIRECT_BLOCKED',
      message: '插件目录不允许重定向到其它地址。',
      status: 422,
    })
  }
  return response
}
