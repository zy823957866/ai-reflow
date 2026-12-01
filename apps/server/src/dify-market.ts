import { AppError } from '@ai-reflow/core'
import {
  allowPrivateNetworkAccess,
  assertPublicNetworkHost,
  fetchDirect,
  type HostLookup,
} from '@ai-reflow/platform'
import { pluginCredentialValueSchema } from '@ai-reflow/core'
import { z } from 'zod'

const MARKETPLACE_ORIGIN = 'https://marketplace.dify.ai'
const MARKETPLACE_API = `${MARKETPLACE_ORIGIN}/api/v1`
const MAX_PACKAGE_BYTES = 20 * 1024 * 1024
const SEARCH_CACHE_TTL_MS = 60_000

type FetchImpl = (
  input: string | URL | Request,
  init?: RequestInit,
) => Promise<Response>

export const difyPluginIdSchema = z
  .string()
  .trim()
  .regex(
    /^[A-Za-z0-9][A-Za-z0-9_.-]*\/[A-Za-z0-9][A-Za-z0-9_.-]*$/,
    'Dify 插件 ID 必须使用 org/name 格式。',
  )

export const difyMarketQuerySchema = z.object({
  q: z.string().trim().max(120).optional(),
  page: z.coerce.number().int().min(1).max(1000).default(1),
  pageSize: z.coerce.number().int().min(1).max(50).default(20),
  sort: z.enum(['install_count', 'updated_at']).default('install_count'),
})

export const difyVersionSchema = z
  .string()
  .trim()
  .regex(
    /^\d+\.\d+\.\d+(?:[-+][0-9A-Za-z.-]+)?$/,
    'Dify 插件版本号不合法。',
  )

export const difyPreviewQuerySchema = z.object({
  pluginId: difyPluginIdSchema,
  version: difyVersionSchema.optional(),
})

export const difyImportRequestSchema = z.object({
  pluginId: difyPluginIdSchema,
  version: difyVersionSchema.optional(),
  methodIds: z
    .array(z.string().trim().min(1).max(80))
    .min(1, '请至少选择一个可自动转换的工具。')
    .max(100),
  activate: z.boolean().default(false),
  credentials: z
    .array(
      z.object({
        key: z.string().trim().min(1).max(120),
        value: pluginCredentialValueSchema,
        authType: z.enum(['api-key', 'oauth', 'bearer']).optional(),
      }).strict(),
    )
    .max(30)
    .optional(),
}).refine(
  (input) => !input.credentials?.length || input.activate,
  {
    message: '随导入提交凭据时必须在同一请求中完成安装启用。',
    path: ['activate'],
  },
)

export type DifyMarketQuery = z.infer<typeof difyMarketQuerySchema>

export interface DifyMarketItem {
  pluginId: string
  name: string
  publisher: string
  brief: string
  iconUrl: string
  version: string
  installCount: number
  tags: string[]
  updatedAt?: string
}

export interface DifyMarketPage {
  items: DifyMarketItem[]
  total: number
  page: number
  pageSize: number
}

export interface DifyPluginDetail {
  pluginId: string
  name: string
  publisher: string
  brief: string
  iconUrl: string
  version: string
  packageIdentifier: string
  installCount: number
  tags: string[]
}

interface MarketOptions {
  fetchImpl?: FetchImpl
  lookupImpl?: HostLookup
  timeoutMs?: number
}

const localizedSchema = z
  .record(z.string(), z.string().nullable())
  .nullable()
  .optional()

const marketTagSchema = z.union([
  z.string(),
  z.object({ name: z.string().min(1) }),
])

const marketPluginSchema = z.object({
  plugin_id: z.string().min(1),
  org: z.string().min(1),
  name: z.string().min(1),
  label: localizedSchema,
  brief: localizedSchema,
  icon: z.string().nullable().optional(),
  category: z.string().nullable().optional(),
  tags: z.array(marketTagSchema).nullable().optional(),
  install_count: z.coerce.number().nullable().optional(),
  latest_version: z.string().nullable().optional(),
  latest_package_identifier: z.string().nullable().optional(),
  version_updated_at: z.string().nullable().optional(),
})

const searchResponseSchema = z.object({
  code: z.number(),
  data: z.object({
    plugins: z.array(marketPluginSchema),
    total: z.number().int().nonnegative(),
  }),
})

const detailResponseSchema = z.object({
  code: z.number(),
  data: z.object({
    plugin: marketPluginSchema,
  }),
})

interface CacheEntry {
  expiresAt: number
  value: DifyMarketPage
}

const searchCache = new Map<string, CacheEntry>()

/**
 * 代理搜索 Dify Marketplace 中的工具插件。
 *
 * Dify 的列表接口只接受 POST，返回结构没有页码字段，因此按 local page
 * 与 total 计算分页信息。结果在内存缓存 60 秒，避免频繁触发上游限流。
 */
export async function searchDifyToolPlugins(
  input: DifyMarketQuery,
  options: MarketOptions = {},
): Promise<DifyMarketPage> {
  const cacheKey = JSON.stringify(input)
  const cached = searchCache.get(cacheKey)
  if (cached && cached.expiresAt > Date.now()) return cached.value

  const body = await requestMarketJson(
    `${MARKETPLACE_API}/plugins/search/advanced`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        page: input.page,
        page_size: input.pageSize,
        query: input.q ?? '',
        sort_by: input.sort,
        sort_order: 'DESC',
        category: 'tool',
      }),
    },
    options,
  )
  const parsed = searchResponseSchema.safeParse(body)
  if (!parsed.success) {
    throw new AppError({
      code: 'DIFY_MARKET_PAYLOAD_INVALID',
      message: 'Dify 市场返回结构不符合预期。',
      status: 502,
    })
  }
  const page: DifyMarketPage = {
    items: parsed.data.data.plugins.map(toMarketItem),
    total: parsed.data.data.total,
    page: input.page,
    pageSize: input.pageSize,
  }
  searchCache.set(cacheKey, {
    expiresAt: Date.now() + SEARCH_CACHE_TTL_MS,
    value: page,
  })
  return page
}

/**
 * 查询单个 Dify 插件详情，默认版本取 latest_version。
 */
export async function fetchDifyPluginDetail(
  pluginId: string,
  options: MarketOptions = {},
): Promise<DifyPluginDetail> {
  const { org, name } = splitPluginId(pluginId)
  const body = await requestMarketJson(
    `${MARKETPLACE_API}/plugins/${encodeURIComponent(org)}/${encodeURIComponent(name)}`,
    { method: 'GET' },
    options,
  )
  const parsed = detailResponseSchema.safeParse(body)
  if (!parsed.success) {
    throw new AppError({
      code: 'DIFY_MARKET_PAYLOAD_INVALID',
      message: 'Dify 插件详情结构不符合预期。',
      status: 502,
    })
  }
  const plugin = parsed.data.data.plugin
  const item = toMarketItem(plugin)
  if (!item.version) {
    throw new AppError({
      code: 'DIFY_MARKET_VERSION_MISSING',
      message: 'Dify 插件详情缺少版本号。',
      status: 502,
    })
  }
  return {
    pluginId: item.pluginId,
    name: item.name,
    publisher: item.publisher,
    brief: item.brief,
    iconUrl: item.iconUrl,
    version: item.version,
    packageIdentifier: plugin.latest_package_identifier ?? '',
    installCount: item.installCount,
    tags: item.tags,
  }
}

/**
 * 下载 Dify 插件包。只允许 marketplace.dify.ai，并限制 20 MB。
 */
export async function downloadDifyPlugin(
  pluginId: string,
  version: string,
  options: MarketOptions = {},
): Promise<Uint8Array> {
  const { org, name } = splitPluginId(pluginId)
  if (!/^\d+\.\d+\.\d+(?:[-+][0-9A-Za-z.-]+)?$/.test(version)) {
    throw new AppError({
      code: 'DIFY_MARKET_VERSION_INVALID',
      message: 'Dify 插件版本号不合法。',
      status: 422,
    })
  }
  const url = `${MARKETPLACE_API}/plugins/${encodeURIComponent(org)}/${encodeURIComponent(name)}/${encodeURIComponent(version)}/download`
  const response = await requestMarketResponse(url, { method: 'GET' }, options)
  const declaredLength = Number(response.headers.get('content-length') ?? 0)
  if (declaredLength > MAX_PACKAGE_BYTES) {
    throw new AppError({
      code: 'DIFY_PACKAGE_TOO_LARGE',
      message: 'Dify 插件包超过 20 MB 限制。',
      status: 413,
    })
  }
  const buffer = new Uint8Array(await response.arrayBuffer())
  if (buffer.byteLength > MAX_PACKAGE_BYTES) {
    throw new AppError({
      code: 'DIFY_PACKAGE_TOO_LARGE',
      message: 'Dify 插件包超过 20 MB 限制。',
      status: 413,
    })
  }
  return buffer
}

async function requestMarketJson(
  url: string,
  init: RequestInit,
  options: MarketOptions,
): Promise<unknown> {
  const response = await requestMarketResponse(url, init, options)
  try {
    return await response.json()
  } catch {
    throw new AppError({
      code: 'DIFY_MARKET_PAYLOAD_INVALID',
      message: 'Dify 市场返回了无法解析的响应。',
      status: 502,
    })
  }
}

async function requestMarketResponse(
  url: string,
  init: RequestInit,
  options: MarketOptions,
): Promise<Response> {
  const target = new URL(url)
  try {
    await assertPublicNetworkHost(target.hostname, {
      lookupImpl: options.lookupImpl,
      allowPrivate: allowPrivateNetworkAccess(),
    })
  } catch (error) {
    if (error instanceof AppError) throw error
    throw new AppError({
      code: 'DIFY_MARKET_HOST_INVALID',
      message: 'Dify 市场地址无法解析。',
      status: 502,
    })
  }
  let response: Response
  try {
    response = await (options.fetchImpl ?? fetchDirect)(target, {
      ...init,
      signal: AbortSignal.timeout(options.timeoutMs ?? 30_000),
      redirect: 'manual',
    })
  } catch (error) {
    if (error instanceof Error && error.name === 'TimeoutError') {
      throw new AppError({
        code: 'DIFY_MARKET_TIMEOUT',
        message: 'Dify 市场请求超时。',
        status: 504,
      })
    }
    throw new AppError({
      code: 'DIFY_MARKET_NETWORK_FAILED',
      message: '无法连接 Dify 市场。',
      status: 502,
    })
  }
  if (!response.ok) {
    throw new AppError({
      code: response.status === 404
        ? 'DIFY_MARKET_NOT_FOUND'
        : response.status === 429
          ? 'DIFY_MARKET_RATE_LIMITED'
          : 'DIFY_MARKET_UPSTREAM_ERROR',
      message: response.status === 404
        ? 'Dify 市场没有找到该插件。'
        : response.status === 429
          ? 'Dify 市场请求过于频繁，请稍后重试。'
          : `Dify 市场返回 ${response.status}。`,
      status: response.status === 404 ? 404 : 502,
    })
  }
  return response
}

function toMarketItem(plugin: z.infer<typeof marketPluginSchema>): DifyMarketItem {
  const { org, name } = splitPluginId(plugin.plugin_id)
  return {
    pluginId: plugin.plugin_id,
    name: localized(plugin.label) || plugin.name,
    publisher: plugin.org || org,
    brief: localized(plugin.brief),
    iconUrl: `${MARKETPLACE_API}/plugins/${encodeURIComponent(org)}/${encodeURIComponent(name)}/icon`,
    version: plugin.latest_version ?? '',
    installCount: plugin.install_count ?? 0,
    tags: (plugin.tags ?? [])
      .map((tag) => typeof tag === 'string' ? tag : tag.name)
      .filter(Boolean),
    updatedAt: plugin.version_updated_at ?? undefined,
  }
}

function localized(
  value: Record<string, string | null> | null | undefined,
) {
  if (!value) return ''
  return (
    value.zh_Hans?.trim()
    || value.en_US?.trim()
    || Object.values(value).find((item) => item?.trim())
    || ''
  )
}

export function splitPluginId(pluginId: string) {
  const [org, name] = pluginId.split('/')
  if (!org || !name) {
    throw new AppError({
      code: 'DIFY_PLUGIN_ID_INVALID',
      message: 'Dify 插件 ID 必须使用 org/name 格式。',
      status: 422,
    })
  }
  return { org, name }
}

export function clearDifySearchCache() {
  searchCache.clear()
}
