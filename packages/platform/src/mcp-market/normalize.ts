import { createHash } from 'node:crypto'
import { AppError } from '@ai-reflow/core'

export type McpTransportKind = 'streamable-http' | 'sse'
export type McpMarketAuthType = 'none' | 'bearer' | 'custom-header'
export type McpMarketRiskLevel = 'unknown' | 'low' | 'medium' | 'high'
export type McpMarketStatus = 'active' | 'deprecated' | 'deleted'

export interface RegistryRemoteHeader {
  name?: string
  description?: string
  isRequired?: boolean
  isSecret?: boolean
  value?: string
}

export interface RegistryRemote {
  type?: string
  url?: string
  headers?: RegistryRemoteHeader[] | Record<string, unknown>
}

export interface RegistryPackage {
  registryType?: string
  registry_type?: string
  identifier?: string
  version?: string
  transport?: { type?: string } | string
  runtimeHint?: string
  runtime_hint?: string
  [key: string]: unknown
}

export interface RegistryServerItem {
  server?: RegistryServerPayload
  _meta?: Record<string, unknown>
  [key: string]: unknown
}

export interface RegistryServerPayload {
  name: string
  title?: string
  description?: string
  version?: string
  websiteUrl?: string
  repository?: { url?: string; source?: string; subfolder?: string }
  remotes?: RegistryRemote[]
  packages?: RegistryPackage[]
  icons?: Array<{ src?: string; mimeType?: string; sizes?: string[] }>
  tools?: Array<{ name?: string; title?: string; description?: string }>
  [key: string]: unknown
}

export interface NormalizedRegistryRemote {
  type: McpTransportKind
  url: string
  headers: Array<{
    name: string
    description?: string
    isRequired: boolean
    isSecret: boolean
  }>
}

export interface NormalizedRegistryPackage {
  registryType: string
  identifier: string
  version: string
  transport?: string
  runtimeHint?: string
}

export interface NormalizedToolPreview {
  name: string
  title: string
  description: string
}

export interface NormalizedRegistryEntry {
  publicId: string
  sourceName: string
  name: string
  slug: string
  title: string
  description: string
  publisher: string
  publisherVerified: boolean
  official: boolean
  featured: boolean
  iconUrl: string
  websiteUrl: string
  repositoryUrl: string
  categories: string[]
  transportKinds: McpTransportKind[]
  authKinds: McpMarketAuthType[]
  toolPreview: NormalizedToolPreview[]
  riskLevel: McpMarketRiskLevel
  latestVersion: string
  status: McpMarketStatus
  publishedAt?: string
  metadata: Record<string, unknown>
  remotes: NormalizedRegistryRemote[]
  packages: NormalizedRegistryPackage[]
  manifest: Record<string, unknown>
  manifestHash: string
}

export interface SanitizedEndpoint {
  endpoint: string
  endpointLabel: string
  host: string
}

export interface CuratedMcpTemplate {
  endpoint: string
  endpointLabel?: string
  endpointPlaceholder?: string
  transport: McpTransportKind
  authType: McpMarketAuthType
  endpointIsSecret?: boolean
  requiresEndpoint?: boolean
}

export interface CuratedMcpEntry {
  publicId: string
  sourceName?: string
  name: string
  slug: string
  title: string
  description: string
  publisher: string
  publisherVerified: boolean
  official: boolean
  featured: boolean
  iconUrl: string
  websiteUrl: string
  repositoryUrl: string
  categories: string[]
  transportKinds: McpTransportKind[]
  authKinds: McpMarketAuthType[]
  toolPreview: NormalizedToolPreview[]
  riskLevel: McpMarketRiskLevel
  latestVersion: string
  status: McpMarketStatus
  template: CuratedMcpTemplate
}

/**
 * 将官方 MCP Registry 条目转换为市场内部记录。
 *
 * 包信息只保留可展示元数据，不保留 command、args、env 等可执行字段。
 */
export function normalizeRegistryServer(
  input: RegistryServerItem,
): NormalizedRegistryEntry {
  const server = input.server ?? (input as unknown as RegistryServerPayload)
  const sourceName = stringValue(server.name)
  if (!sourceName) throw new Error('Registry 条目缺少 server.name。')

  const remotes = normalizeRemotes(server.remotes ?? [])
  const packages = normalizePackages(server.packages ?? [])
  const iconUrl = stringValue(server.icons?.[0]?.src)
  const officialMeta = registryOfficialMeta(input._meta)
  const latestVersion = stringValue(server.version) || 'latest'
  const status = marketStatus(officialMeta.status)
  const title = stringValue(server.title) || titleFromName(sourceName)
  const slug = slugFromName(sourceName)
  const manifest = {
    name: sourceName,
    title,
    description: stringValue(server.description),
    version: latestVersion,
    websiteUrl: stringValue(server.websiteUrl),
    repository: server.repository?.url
      ? {
          url: stringValue(server.repository.url),
          source: stringValue(server.repository.source),
          subfolder: stringValue(server.repository.subfolder),
        }
      : undefined,
    remotes,
    packages,
  }

  return {
    publicId: `official_${shortHash(sourceName)}`,
    sourceName,
    name: title,
    slug,
    title,
    description: stringValue(server.description),
    publisher: publisherFromName(sourceName),
    publisherVerified: false,
    official: false,
    featured: false,
    iconUrl,
    websiteUrl: stringValue(server.websiteUrl),
    repositoryUrl: stringValue(server.repository?.url),
    categories: [],
    transportKinds: unique(remotes.map((remote) => remote.type)),
    authKinds: authKindsForRemotes(remotes),
    toolPreview: normalizeToolPreview(server.tools),
    riskLevel: 'unknown',
    latestVersion,
    status,
    ...(stringValue(officialMeta.publishedAt)
      ? { publishedAt: stringValue(officialMeta.publishedAt) }
      : {}),
    metadata: {
      registry: {
        isLatest: Boolean(officialMeta.isLatest),
        publishedAt: stringValue(officialMeta.publishedAt),
      },
    },
    remotes,
    packages,
    manifest,
    manifestHash: `sha256:${createHash('sha256')
      .update(stableJsonStringify(manifest))
      .digest('hex')}`,
  }
}

/**
 * 将 endpoint 收敛为可公开的 origin，避免 userinfo、path token 和 query 泄漏。
 */
export function sanitizeEndpoint(endpoint: string): SanitizedEndpoint {
  let url: URL
  try {
    url = new URL(endpoint)
  } catch {
    throw new Error('endpoint 必须是合法 URL。')
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') {
    throw new Error('endpoint 只支持 HTTP 或 HTTPS URL。')
  }
  const host = url.hostname
  return {
    endpoint: url.origin,
    endpointLabel: url.host,
    host,
  }
}

/**
 * 判断是否通过 AI_REFLOW_ALLOW_PRIVATE 放开了私网 MCP 访问。
 *
 * @param env 可注入的环境变量，便于测试。
 * @returns 是否允许 HTTP 与私网地址。
 */
export function allowPrivateMcpEndpoints(
  env: NodeJS.ProcessEnv = process.env,
) {
  const raw = String(env.AI_REFLOW_ALLOW_PRIVATE ?? '').trim().toLowerCase()
  return raw === '1' || raw === 'true' || raw === 'yes' || raw === 'on'
}

/**
 * 默认只允许 HTTPS；只有显式开启私网联调时才接受 HTTP。
 *
 * @param protocol URL 协议。
 * @param allowPrivate 是否允许本地私网联调。
 * @returns 协议是否可用。
 */
export function isMcpEndpointProtocolAllowed(
  protocol: string,
  allowPrivate: boolean,
) {
  return protocol === 'https:' || (allowPrivate && protocol === 'http:')
}

/**
 * 在创建连接计划和实际探活前统一校验 endpoint 协议。
 *
 * @param endpoint 远程 MCP URL。
 * @param allowPrivate 是否允许本地私网联调，默认读取环境变量。
 * @returns 解析后的 URL。
 */
export function assertMcpEndpointProtocolAllowed(
  endpoint: string,
  allowPrivate = allowPrivateMcpEndpoints(),
) {
  let url: URL
  try {
    url = new URL(endpoint)
  } catch {
    throw new AppError({
      code: 'MCP_ENDPOINT_INVALID',
      message: 'MCP endpoint 不是合法 URL。',
      status: 422,
    })
  }
  if (!isMcpEndpointProtocolAllowed(url.protocol, allowPrivate)) {
    throw new AppError({
      code: 'MCP_ENDPOINT_PROTOCOL_UNSUPPORTED',
      message: 'MCP endpoint 默认只允许 HTTPS；本地联调需显式开启私网访问。',
      status: 422,
    })
  }
  return url
}

function normalizeRemotes(remotes: RegistryRemote[]): NormalizedRegistryRemote[] {
  return remotes.flatMap((remote) => {
    const type = transportKind(remote.type)
    const url = stringValue(remote.url)
    if (!type || !url) return []
    return [{
      type,
      url,
      headers: normalizeHeaders(remote.headers),
    }]
  })
}

function normalizeHeaders(
  headers: RegistryRemote['headers'],
): NormalizedRegistryRemote['headers'] {
  const entries: Array<[string, unknown]> = Array.isArray(headers)
    ? headers.map((header) => [stringValue(header.name), header])
    : Object.entries(headers ?? {})
  return entries.flatMap(([name, raw]) => {
    if (!name) return []
    const header = typeof raw === 'object' && raw !== null
      ? raw as RegistryRemoteHeader
      : {}
    return [{
      name,
      ...(stringValue(header.description)
        ? { description: stringValue(header.description) }
        : {}),
      isRequired: Boolean(header.isRequired),
      isSecret: Boolean(header.isSecret),
    }]
  })
}

function normalizePackages(packages: RegistryPackage[]): NormalizedRegistryPackage[] {
  return packages.flatMap((entry) => {
    const identifier = stringValue(entry.identifier)
    if (!identifier) return []
    return [{
      registryType: stringValue(entry.registryType) || stringValue(entry.registry_type),
      identifier,
      version: stringValue(entry.version),
      ...(transportText(entry.transport)
        ? { transport: transportText(entry.transport) }
        : {}),
      ...(stringValue(entry.runtimeHint) || stringValue(entry.runtime_hint)
        ? { runtimeHint: stringValue(entry.runtimeHint) || stringValue(entry.runtime_hint) }
        : {}),
    }]
  })
}

function normalizeToolPreview(
  tools: RegistryServerPayload['tools'],
): NormalizedToolPreview[] {
  return (tools ?? []).flatMap((tool) => {
    const name = stringValue(tool.name)
    if (!name) return []
    return [{
      name,
      title: stringValue(tool.title) || name,
      description: stringValue(tool.description),
    }]
  })
}

function authKindsForRemotes(
  remotes: NormalizedRegistryRemote[],
): McpMarketAuthType[] {
  const kinds = new Set<McpMarketAuthType>()
  for (const remote of remotes) {
    if (!remote.headers.length) {
      kinds.add('none')
      continue
    }
    for (const header of remote.headers) {
      if (header.name.toLowerCase() === 'authorization') kinds.add('bearer')
      else kinds.add('custom-header')
    }
  }
  if (!kinds.size) kinds.add('none')
  return [...kinds]
}

function registryOfficialMeta(meta: Record<string, unknown> | undefined) {
  const value = meta?.['io.modelcontextprotocol.registry/official']
  return typeof value === 'object' && value !== null
    ? value as Record<string, unknown>
    : {}
}

function transportKind(value: unknown): McpTransportKind | undefined {
  return value === 'streamable-http' || value === 'sse' ? value : undefined
}

function transportText(value: RegistryPackage['transport']): string {
  if (typeof value === 'string') return value
  return stringValue(value?.type)
}

function marketStatus(value: unknown): McpMarketStatus {
  return value === 'deprecated' || value === 'deleted' ? value : 'active'
}

function titleFromName(name: string): string {
  const leaf = name.split('/').pop() ?? name
  return leaf
    .split(/[-_.\s]+/)
    .filter(Boolean)
    .map((part) => part.slice(0, 1).toUpperCase() + part.slice(1))
    .join(' ')
}

function slugFromName(name: string): string {
  const leaf = name.split('/').pop() ?? name
  return leaf
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '') || 'mcp-server'
}

function publisherFromName(name: string): string {
  const namespace = name.split('/')[0] ?? ''
  const parts = namespace.split('.').filter(Boolean)
  return parts.length >= 2 ? parts[parts.length - 2]! : parts[0] ?? ''
}

function shortHash(value: string): string {
  return createHash('sha256').update(value).digest('hex').slice(0, 16)
}

function stringValue(value: unknown): string {
  return typeof value === 'string' ? value.trim() : ''
}

function unique<T>(values: T[]): T[] {
  return [...new Set(values)]
}

function stableJsonStringify(value: unknown): string {
  if (Array.isArray(value)) {
    return `[${value.map(stableJsonStringify).join(',')}]`
  }
  if (value && typeof value === 'object') {
    return `{${Object.entries(value)
      .filter(([, item]) => item !== undefined)
      .sort(([left], [right]) => left.localeCompare(right))
      .map(([key, item]) => `${JSON.stringify(key)}:${stableJsonStringify(item)}`)
      .join(',')}}`
  }
  return JSON.stringify(value)
}
