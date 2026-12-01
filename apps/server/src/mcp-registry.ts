import { AppError } from '@ai-reflow/core'
import {
  normalizeRegistryServer,
  type NormalizedRegistryEntry,
  type RegistryServerItem,
} from '@ai-reflow/platform'

const REGISTRY_URL = 'https://registry.modelcontextprotocol.io/v0/servers'
const DEFAULT_LIMIT = 100
const MAX_BYTES = 10 * 1024 * 1024
const DEFAULT_TIMEOUT_MS = 15_000
const MAX_PAGES = 1_000

export interface RegistryPageQuery {
  limit?: number
  cursor?: string
}

export interface RegistryPage {
  items: NormalizedRegistryEntry[]
  nextCursor?: string
}

export interface RegistryDependencies {
  fetch?: typeof fetch
  fetchPage?: (
    query: RegistryPageQuery,
    dependencies?: RegistryDependencies,
  ) => Promise<RegistryPage>
  baseUrl?: string
  timeoutMs?: number
  maxBytes?: number
}

interface RegistryRepository {
  syncOfficialServers(items: NormalizedRegistryEntry[]): Promise<unknown>
}

/**
 * 读取一页官方 MCP Registry，并转换为内部市场条目。
 *
 * 地址固定为官方公开 API；请求不携带用户 endpoint 或凭据。
 */
export async function fetchRegistryPage(
  query: RegistryPageQuery,
  dependencies: RegistryDependencies = {},
): Promise<RegistryPage> {
  const url = new URL(dependencies.baseUrl ?? REGISTRY_URL)
  url.searchParams.set('version', 'latest')
  const limit = Math.min(
    100,
    Math.max(1, Math.floor(query.limit ?? DEFAULT_LIMIT)),
  )
  url.searchParams.set('limit', String(limit))
  if (query.cursor) url.searchParams.set('cursor', query.cursor)

  const controller = new AbortController()
  const timeout = setTimeout(
    () => controller.abort(),
    dependencies.timeoutMs ?? DEFAULT_TIMEOUT_MS,
  )
  let response: Response
  try {
    response = await (dependencies.fetch ?? fetch)(url, {
      method: 'GET',
      redirect: 'manual',
      signal: controller.signal,
      headers: { accept: 'application/json' },
    })
  } catch (error) {
    if (error instanceof Error && error.name === 'AbortError') {
      throw new AppError({
        code: 'MCP_REGISTRY_TIMEOUT',
        message: 'MCP Registry 请求超时。',
        status: 504,
      })
    }
    throw error
  } finally {
    clearTimeout(timeout)
  }

  if (!response.ok) {
    throw new AppError({
      code: 'MCP_REGISTRY_HTTP_ERROR',
      message: `MCP Registry 返回 ${response.status}。`,
      status: 502,
    })
  }
  const maxBytes = dependencies.maxBytes ?? MAX_BYTES
  const contentLength = Number(response.headers.get('content-length') ?? 0)
  if (Number.isFinite(contentLength) && contentLength > maxBytes) {
    throw new AppError({
      code: 'MCP_REGISTRY_RESPONSE_TOO_LARGE',
      message: 'MCP Registry 响应超过 10 MB 上限。',
      status: 502,
    })
  }
  const text = await response.text()
  if (Buffer.byteLength(text, 'utf8') > maxBytes) {
    throw new AppError({
      code: 'MCP_REGISTRY_RESPONSE_TOO_LARGE',
      message: 'MCP Registry 响应超过 10 MB 上限。',
      status: 502,
    })
  }

  let payload: {
    servers?: unknown
    metadata?: { nextCursor?: unknown }
  }
  try {
    payload = JSON.parse(text) as typeof payload
  } catch {
    throw new AppError({
      code: 'MCP_REGISTRY_INVALID_RESPONSE',
      message: 'MCP Registry 返回了无法解析的 JSON。',
      status: 502,
    })
  }
  if (!Array.isArray(payload.servers)) {
    throw new AppError({
      code: 'MCP_REGISTRY_INVALID_RESPONSE',
      message: 'MCP Registry 响应缺少 servers 数组。',
      status: 502,
    })
  }
  return {
    items: payload.servers.map((item) =>
      normalizeRegistryServer(item as RegistryServerItem)
    ),
    nextCursor: typeof payload.metadata?.nextCursor === 'string'
      && payload.metadata.nextCursor.trim()
      ? payload.metadata.nextCursor
      : undefined,
  }
}

/**
 * 拉取全部分页后才写入仓库，确保失败时保留上一份成功快照。
 */
export async function syncOfficialRegistry(
  repository: RegistryRepository,
  dependencies: RegistryDependencies = {},
) {
  const fetchPage = dependencies.fetchPage ?? fetchRegistryPage
  const items: NormalizedRegistryEntry[] = []
  let cursor: string | undefined
  let pages = 0
  do {
    pages += 1
    if (pages > MAX_PAGES) {
      throw new AppError({
        code: 'MCP_REGISTRY_PAGINATION_LIMIT',
        message: 'MCP Registry 分页超过安全上限。',
        status: 502,
      })
    }
    const page = await fetchPage(
      { limit: DEFAULT_LIMIT, cursor },
      dependencies,
    )
    items.push(...page.items)
    cursor = page.nextCursor
  } while (cursor)

  await repository.syncOfficialServers(items)
  return { synced: items.length }
}
