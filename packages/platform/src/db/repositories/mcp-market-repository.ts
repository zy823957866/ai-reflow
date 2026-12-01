import { createHash } from 'node:crypto'
import { AppError } from '@ai-reflow/core'
import type { DatabaseClient } from '../client'
import { CURATED_MCP_MARKET } from '../../mcp-market/curated'
import {
  assertMcpEndpointProtocolAllowed,
  sanitizeEndpoint,
  type CuratedMcpTemplate,
  type McpMarketAuthType,
  type McpTransportKind,
  type NormalizedRegistryEntry,
} from '../../mcp-market/normalize'
import { storeMcpSecret } from './credential-store'
import { iso } from './dto'
import { jsonb, notFound } from './helpers'
import { createOperationPlan } from './operation-plan-repository'

interface MarketSourceRow {
  id: string
  kind: 'official_registry' | 'curated'
  name: string
  base_url: string | null
  enabled: boolean
  sync_cursor: string | null
  last_synced_at: Date | null
  last_error: string | null
  config: Record<string, unknown>
}

interface MarketEntryRow {
  id: string
  public_id: string
  source_id: string
  source_name: string | null
  source_kind: 'official_registry' | 'curated'
  source_display_name: string
  slug: string
  name: string
  title: string
  description: string
  publisher: string
  publisher_verified: boolean
  official: boolean
  featured: boolean
  icon_url: string
  website_url: string
  repository_url: string
  categories: unknown
  transport_kinds: unknown
  auth_kinds: unknown
  tool_preview: unknown
  risk_level: 'unknown' | 'low' | 'medium' | 'high'
  latest_version: string
  status: 'active' | 'deprecated' | 'deleted'
  metadata: Record<string, unknown>
  created_at: Date
  updated_at: Date
}

interface MarketVersionRow {
  version: string
  manifest: Record<string, unknown>
  manifest_hash: string
  remotes: unknown
  packages: unknown
  published_at: Date | null
  status: string
  synced_at: Date
}

export interface McpMarketQuery {
  q?: string
  source?: string
  category?: string
  auth?: string
  transport?: string
  featured?: string | boolean
  sort?: 'name' | 'updated' | 'featured'
  page?: number
  pageSize?: number
}

export interface McpConnectPlanInput {
  version?: string
  name?: string
  slug?: string
  transport?: McpTransportKind
  endpoint?: string
  endpointIsSecret?: boolean
  authType?: McpMarketAuthType
  token?: string
  headers?: Record<string, string>
  allowlist?: string[]
  toolAllowlist?: string[]
  timeouts?: {
    connectMs?: number
    requestMs?: number
    sseMs?: number
  }
}

/**
 * MCP 市场目录、官方 Registry 快照与连接计划的数据访问层。
 */
export class McpMarketRepository {
  constructor(
    private readonly sql: DatabaseClient,
    private readonly userId: string,
  ) {}

  /**
   * 查询市场条目并返回筛选 facets。
   */
  async list(query: McpMarketQuery = {}) {
    const source = await this.ensureCuratedCatalog()
    void source
    const rows = await this.sql<MarketEntryRow[]>`
      select
        e.id, e.public_id, e.source_id, e.source_name,
        s.kind as source_kind, s.name as source_display_name,
        e.slug, e.name, e.title, e.description, e.publisher,
        e.publisher_verified, e.official, e.featured, e.icon_url,
        e.website_url, e.repository_url, e.categories, e.transport_kinds,
        e.auth_kinds, e.tool_preview, e.risk_level, e.latest_version,
        e.status, e.metadata, e.created_at, e.updated_at
      from mcp_market_entries e
      join mcp_market_sources s on s.id = e.source_id
      where e.status <> 'deleted'
        ${query.q?.trim()
          ? this.sql`and (
              e.name ilike ${`%${query.q.trim()}%`}
              or e.title ilike ${`%${query.q.trim()}%`}
              or e.publisher ilike ${`%${query.q.trim()}%`}
              or e.description ilike ${`%${query.q.trim()}%`}
            )`
          : this.sql``}
        ${query.source && query.source !== 'all'
          ? this.sql`and s.kind = ${query.source}`
          : this.sql``}
        ${query.category
          ? this.sql`and e.categories @> ${jsonb(this.sql, [query.category])}`
          : this.sql``}
        ${query.auth
          ? this.sql`and e.auth_kinds @> ${jsonb(this.sql, [query.auth])}`
          : this.sql``}
        ${query.transport
          ? this.sql`and e.transport_kinds @> ${jsonb(this.sql, [query.transport])}`
          : this.sql``}
        ${query.featured === true || query.featured === 'true'
          ? this.sql`and e.featured = true`
          : this.sql``}
      order by
        ${query.sort === 'updated'
          ? this.sql`e.updated_at desc, e.name asc`
          : query.sort === 'featured'
            ? this.sql`e.featured desc, e.name asc`
            : this.sql`e.featured desc, e.name asc`}
    `
    const page = Math.max(1, Math.floor(query.page ?? 1))
    const pageSize = Math.min(100, Math.max(1, Math.floor(query.pageSize ?? 24)))
    const offset = (page - 1) * pageSize
    return {
      items: rows.slice(offset, offset + pageSize).map(entryToDto),
      page,
      pageSize,
      total: rows.length,
      facets: buildFacets(rows),
    }
  }

  /**
   * 查询市场条目详情与版本历史。
   */
  async detail(publicId: string) {
    await this.ensureCuratedCatalog()
    const [entry] = await this.sql<MarketEntryRow[]>`
      select
        e.id, e.public_id, e.source_id, e.source_name,
        s.kind as source_kind, s.name as source_display_name,
        e.slug, e.name, e.title, e.description, e.publisher,
        e.publisher_verified, e.official, e.featured, e.icon_url,
        e.website_url, e.repository_url, e.categories, e.transport_kinds,
        e.auth_kinds, e.tool_preview, e.risk_level, e.latest_version,
        e.status, e.metadata, e.created_at, e.updated_at
      from mcp_market_entries e
      join mcp_market_sources s on s.id = e.source_id
      where e.public_id = ${publicId}
      limit 1
    `
    if (!entry) throw notFound('MCP 市场条目')
    const versions = await this.sql<MarketVersionRow[]>`
      select
        version, manifest, manifest_hash, remotes, packages,
        published_at, status, synced_at
      from mcp_market_versions
      where entry_id = ${entry.id}
      order by synced_at desc, version desc
      limit 30
    `
    return {
      ...entryToDto(entry),
      versions: versions.map((version) => ({
        version: version.version,
        manifestHash: version.manifest_hash,
        remotes: asValueArray(version.remotes),
        packages: asValueArray(version.packages),
        publishedAt: iso(version.published_at),
        status: version.status,
        syncedAt: iso(version.synced_at)!,
      })),
    }
  }

  /**
   * 创建一次性连接计划，并把敏感 endpoint / auth 材料加密为凭据引用。
   */
  async createConnectPlan(publicId: string, input: McpConnectPlanInput = {}) {
    const entry = await this.detail(publicId)
    const template = entry.template as CuratedMcpTemplate | undefined
    const endpoint = (input.endpoint || template?.endpoint || '').trim()
    if (!endpoint) {
      throw new AppError({
        code: 'MCP_ENDPOINT_REQUIRED',
        message: '该市场条目需要填写远程 MCP endpoint。',
        status: 422,
      })
    }
    assertMcpEndpointProtocolAllowed(endpoint)
    const endpointInfo = sanitizeEndpoint(endpoint)
    const transport = input.transport ?? template?.transport ?? 'streamable-http'
    if (transport !== 'streamable-http' && transport !== 'sse') {
      throw new AppError({
        code: 'MCP_TRANSPORT_UNSUPPORTED',
        message: 'P0 只支持远程 streamable-http 或 sse。',
        status: 422,
      })
    }
    const authType = input.authType ?? template?.authType ?? 'none'
    if (!['none', 'bearer', 'custom-header'].includes(authType)) {
      throw new AppError({
        code: 'MCP_AUTH_UNSUPPORTED',
        message: 'P0 只支持无认证、Bearer 或自定义 Header。',
        status: 422,
      })
    }
    const endpointIsSecret = input.endpointIsSecret
      ?? template?.endpointIsSecret
      ?? false
    const name = input.name?.trim() || entry.name
    const slug = input.slug?.trim() || entry.slug
    const [duplicate] = await this.sql<Array<{ id: string }>>`
      select id from mcp_connections
      where user_id = ${this.userId} and slug = ${slug}
      limit 1
    `
    if (duplicate) {
      throw new AppError({
        code: 'MCP_SLUG_EXISTS',
        message: '连接 slug 已存在，请换一个唯一标识。',
        status: 409,
      })
    }
    const plan = await this.sql.begin(async (transaction) => {
      const endpointCredential = endpointIsSecret
        ? await storeMcpSecret(transaction, this.userId, {
            type: 'mcp-endpoint',
            value: endpoint,
            label: name,
            entryId: entry.id,
          })
        : null
      let authCredentialId: string | null = null
      if (authType !== 'none') {
        if (authType === 'custom-header' && !Object.keys(input.headers ?? {}).length) {
          throw new AppError({
            code: 'MCP_HEADERS_REQUIRED',
            message: '自定义 Header 认证至少需要一个 header。',
            status: 422,
          })
        }
        if (authType === 'bearer' && !input.token) {
          throw new AppError({
            code: 'MCP_TOKEN_REQUIRED',
            message: 'Bearer 认证需要填写 token。',
            status: 422,
          })
        }
        const value = authType === 'custom-header'
          ? JSON.stringify(input.headers ?? {})
          : input.token
        if (!value) {
          throw new AppError({
            code: 'MCP_CREDENTIAL_REQUIRED',
            message: '选择的认证方式需要填写凭据。',
            status: 422,
          })
        }
        const stored = await storeMcpSecret(transaction, this.userId, {
          type: 'mcp-auth',
          value,
          label: name,
          authType,
          entryId: entry.id,
        })
        authCredentialId = stored.credentialId
      }
      const headerNames = Object.fromEntries(
        Object.keys(input.headers ?? {}).map((header) => [header, '']),
      )
      return createOperationPlan(
        transaction,
        this.userId,
        'mcp_connect',
        {
          marketEntryId: entry.internalId,
          marketPublicId: entry.id,
          marketVersion: input.version || entry.latestVersion,
          manifestHash: entry.versions[0]?.manifestHash ?? entry.manifestHash,
          installSource: entry.source.kind,
          name,
          slug,
          description: entry.description,
          transport,
          endpoint: endpointIsSecret ? endpointInfo.endpoint : endpoint,
          endpointIsSecret,
          endpointCredentialId: endpointCredential?.credentialId,
          endpointLabel: endpointInfo.endpointLabel,
          authType,
          authCredentialId,
          headerNames,
          allowlist: input.allowlist ?? [endpointInfo.host],
          toolAllowlist: input.toolAllowlist ?? [],
          timeouts: input.timeouts ?? {},
          requiresConfirmation: true,
          riskLevel: entry.riskLevel,
        },
      )
    })
    return {
      ...plan,
      preview: {
        name,
        slug,
        transport,
        endpointLabel: endpointInfo.endpointLabel,
        host: endpointInfo.host,
        authType,
        riskLevel: entry.riskLevel,
        toolPreview: entry.toolPreview,
        requiresConfirmation: true,
      },
    }
  }

  /**
   * 在一个事务中同步官方 Registry 快照。
   *
   * 任何一页失败都会回滚整个事务，保留上一次成功快照。
   */
  async syncOfficialServers(items: NormalizedRegistryEntry[]) {
    return this.sql.begin(async (transaction) => {
      const [source] = await transaction<Array<{ id: string }>>`
        insert into mcp_market_sources (
          kind, name, base_url, enabled, config
        )
        values (
          ${'official_registry'}, ${'MCP Registry'},
          ${'https://registry.modelcontextprotocol.io'},
          ${true}, ${jsonb(transaction, {})}
        )
        on conflict (kind, name) do update
        set enabled = true, updated_at = now()
        returning id
      `
      for (const item of items) {
        const [entry] = await transaction<Array<{ id: string }>>`
          insert into mcp_market_entries (
            public_id, source_id, source_name, slug, name, title,
            description, publisher, publisher_verified, official, featured,
            icon_url, website_url, repository_url, categories, transport_kinds,
            auth_kinds, tool_preview, risk_level, latest_version, status, metadata
          )
          values (
            ${item.publicId}, ${source.id}, ${item.sourceName}, ${item.slug},
            ${item.name}, ${item.title}, ${item.description}, ${item.publisher},
            ${item.publisherVerified}, ${item.official}, ${item.featured},
            ${item.iconUrl}, ${item.websiteUrl}, ${item.repositoryUrl},
            ${jsonb(transaction, item.categories)},
            ${jsonb(transaction, item.transportKinds)},
            ${jsonb(transaction, item.authKinds)},
            ${jsonb(transaction, item.toolPreview)},
            ${item.riskLevel}, ${item.latestVersion}, ${item.status},
            ${jsonb(transaction, item.metadata)}
          )
          on conflict (source_id, source_name) do update
          set
            public_id = excluded.public_id,
            slug = excluded.slug,
            name = excluded.name,
            title = excluded.title,
            description = excluded.description,
            publisher = excluded.publisher,
            publisher_verified = excluded.publisher_verified,
            official = excluded.official,
            featured = excluded.featured,
            icon_url = excluded.icon_url,
            website_url = excluded.website_url,
            repository_url = excluded.repository_url,
            categories = excluded.categories,
            transport_kinds = excluded.transport_kinds,
            auth_kinds = excluded.auth_kinds,
            tool_preview = excluded.tool_preview,
            risk_level = excluded.risk_level,
            latest_version = excluded.latest_version,
            status = excluded.status,
            metadata = excluded.metadata,
            updated_at = now()
          returning id
        `
        await transaction`
          insert into mcp_market_versions (
            entry_id, version, manifest, manifest_hash, remotes, packages,
            published_at, status, synced_at
          )
          values (
            ${entry.id}, ${item.latestVersion},
            ${jsonb(transaction, item.manifest)}, ${item.manifestHash},
            ${jsonb(transaction, item.remotes)},
            ${jsonb(transaction, item.packages)},
            ${item.publishedAt ?? null}, ${item.status}, now()
          )
          on conflict (entry_id, version) do update
          set
            manifest = excluded.manifest,
            manifest_hash = excluded.manifest_hash,
            remotes = excluded.remotes,
            packages = excluded.packages,
            published_at = excluded.published_at,
            status = excluded.status,
            synced_at = now()
        `
      }
      await transaction`
        update mcp_market_sources
        set last_synced_at = now(), last_error = null, updated_at = now()
        where id = ${source.id}
      `
      return { synced: items.length, sourceId: source.id }
    })
  }

  /**
   * 读取官方 Registry 最近一次同步状态。
   */
  async syncStatus() {
    const [source] = await this.sql<MarketSourceRow[]>`
      select
        id, kind, name, base_url, enabled, sync_cursor,
        last_synced_at, last_error, config
      from mcp_market_sources
      where kind = 'official_registry'
      order by created_at
      limit 1
    `
    return {
      source: source?.name ?? 'MCP Registry',
      enabled: source?.enabled ?? false,
      lastSyncedAt: iso(source?.last_synced_at ?? null),
      lastError: source?.last_error ?? null,
    }
  }

  private async ensureCuratedCatalog() {
    const [source] = await this.sql<Array<{ id: string }>>`
      insert into mcp_market_sources (
        kind, name, enabled, config
      )
      values (
        ${'curated'}, ${'本地精选'}, ${true}, ${jsonb(this.sql, {})}
      )
      on conflict (kind, name) do update
      set enabled = true, updated_at = now()
      returning id
    `
    for (const item of CURATED_MCP_MARKET) {
      const manifest = {
        name: item.sourceName ?? item.slug,
        title: item.title,
        description: item.description,
        version: item.latestVersion,
        template: item.template,
        websiteUrl: item.websiteUrl,
        repositoryUrl: item.repositoryUrl,
      }
      const manifestHash = `sha256:${createHash('sha256')
        .update(JSON.stringify(manifest))
        .digest('hex')}`
      const [entry] = await this.sql<Array<{ id: string }>>`
        insert into mcp_market_entries (
          public_id, source_id, source_name, slug, name, title, description,
          publisher, publisher_verified, official, featured, icon_url,
          website_url, repository_url, categories, transport_kinds,
          auth_kinds, tool_preview, risk_level, latest_version, status, metadata
        )
        values (
          ${item.publicId}, ${source.id}, ${item.sourceName ?? null},
          ${item.slug}, ${item.name}, ${item.title}, ${item.description},
          ${item.publisher}, ${item.publisherVerified}, ${item.official},
          ${item.featured}, ${item.iconUrl}, ${item.websiteUrl},
          ${item.repositoryUrl}, ${jsonb(this.sql, item.categories)},
          ${jsonb(this.sql, item.transportKinds)},
          ${jsonb(this.sql, item.authKinds)},
          ${jsonb(this.sql, item.toolPreview)},
          ${item.riskLevel}, ${item.latestVersion}, ${item.status},
          ${jsonb(this.sql, {
            template: item.template,
            curated: true,
            manifestHash,
          })}
        )
        on conflict (public_id) do update
        set
          source_id = excluded.source_id,
          source_name = excluded.source_name,
          slug = excluded.slug,
          name = excluded.name,
          title = excluded.title,
          description = excluded.description,
          publisher = excluded.publisher,
          publisher_verified = excluded.publisher_verified,
          official = excluded.official,
          featured = excluded.featured,
          icon_url = excluded.icon_url,
          website_url = excluded.website_url,
          repository_url = excluded.repository_url,
          categories = excluded.categories,
          transport_kinds = excluded.transport_kinds,
          auth_kinds = excluded.auth_kinds,
          tool_preview = excluded.tool_preview,
          risk_level = excluded.risk_level,
          latest_version = excluded.latest_version,
          status = excluded.status,
          metadata = excluded.metadata,
          updated_at = now()
        returning id
      `
      await this.sql`
        insert into mcp_market_versions (
          entry_id, version, manifest, manifest_hash, remotes, packages,
          status, synced_at
        )
        values (
          ${entry.id}, ${item.latestVersion}, ${jsonb(this.sql, manifest)},
          ${manifestHash}, ${jsonb(this.sql, [])}, ${jsonb(this.sql, [])},
          ${item.status}, now()
        )
        on conflict (entry_id, version) do update
        set
          manifest = excluded.manifest,
          manifest_hash = excluded.manifest_hash,
          remotes = excluded.remotes,
          packages = excluded.packages,
          status = excluded.status,
          synced_at = now()
      `
    }
    return source.id
  }
}

function entryToDto(row: MarketEntryRow) {
  const metadata = row.metadata ?? {}
  return {
    id: row.public_id,
    internalId: row.id,
    publicId: row.public_id,
    sourceName: row.source_name ?? undefined,
    source: {
      kind: row.source_kind,
      name: row.source_display_name,
    },
    slug: row.slug,
    name: row.name,
    title: row.title,
    description: row.description,
    publisher: row.publisher,
    publisherVerified: row.publisher_verified,
    official: row.official,
    featured: row.featured,
    iconUrl: row.icon_url,
    websiteUrl: row.website_url,
    repositoryUrl: row.repository_url,
    categories: asArray(row.categories),
    transportKinds: asArray(row.transport_kinds),
    authKinds: asArray(row.auth_kinds),
    toolPreview: asValueArray(row.tool_preview),
    riskLevel: row.risk_level,
    latestVersion: row.latest_version,
    status: row.status,
    manifestHash: String(metadata.manifestHash ?? ''),
    template: metadata.template,
    createdAt: iso(row.created_at)!,
    updatedAt: iso(row.updated_at)!,
  }
}

function buildFacets(rows: MarketEntryRow[]) {
  return {
    sources: facetValues(rows, (row) => [row.source_kind]),
    categories: facetValues(rows, (row) => asArray(row.categories)),
    auth: facetValues(rows, (row) => asArray(row.auth_kinds)),
    transports: facetValues(rows, (row) => asArray(row.transport_kinds)),
  }
}

function facetValues(
  rows: MarketEntryRow[],
  values: (row: MarketEntryRow) => string[],
) {
  const counts = new Map<string, number>()
  for (const row of rows) {
    for (const value of values(row)) {
      counts.set(value, (counts.get(value) ?? 0) + 1)
    }
  }
  return [...counts.entries()]
    .sort(([left], [right]) => left.localeCompare(right))
    .map(([value, count]) => ({ value, count }))
}

function asArray(value: unknown): string[] {
  return Array.isArray(value)
    ? value.filter((item): item is string => typeof item === 'string')
    : []
}

function asValueArray(value: unknown): unknown[] {
  return Array.isArray(value) ? value : []
}
