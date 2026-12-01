import type {
  McpManualDraft,
  McpManualTemplate,
  McpMarketAuthType,
  McpMarketEntryDto,
  McpMarketRiskLevel,
  McpMarketTransport,
  ParsedMcpServer,
} from './types'

export const LOCAL_STDIO_MESSAGE = '本地 stdio 连接暂不支持'

const localCommandFields = ['command', 'args', 'env'] as const

/**
 * 解析 Claude/Cursor 风格的 mcpServers JSON。
 *
 * 浏览器只接受一个或多个远程 url；任何本地命令字段都会整体拒绝，
 * 即使同一配置里也带有 url，避免用户误以为命令被安全忽略。
 */
export function parseMcpServerJson(text: string): ParsedMcpServer[] {
  let value: unknown
  try {
    value = JSON.parse(text)
  } catch {
    throw new Error('JSON 格式不正确。')
  }

  const root = asRecord(value)
  const servers = asRecord(root?.mcpServers)
  if (!servers) {
    throw new Error('JSON 必须包含 mcpServers 对象。')
  }
  const entries = Object.entries(servers)
  if (!entries.length) {
    throw new Error('至少需要一个远程 MCP Server。')
  }

  return entries.map(([name, raw], index) => {
    const config = asRecord(raw)
    if (!config) {
      throw new Error(`MCP Server“${name}”配置必须是对象。`)
    }
    if (
      localCommandFields.some((field) =>
        Object.prototype.hasOwnProperty.call(config, field),
      )
      || config.type === 'stdio'
      || config.transport === 'stdio'
    ) {
      throw new Error(LOCAL_STDIO_MESSAGE)
    }

    const endpoint = typeof config.url === 'string' ? config.url.trim() : ''
    if (!endpoint) {
      throw new Error(`MCP Server“${name}”缺少远程 url。`)
    }
    let url: URL
    try {
      url = new URL(endpoint)
    } catch {
      throw new Error(`MCP Server“${name}”的 url 必须是合法 URL。`)
    }
    if (url.protocol !== 'https:') {
      throw new Error(`MCP Server“${name}”只支持 HTTPS，本地开发请由服务端显式开启私网访问。`)
    }
    if (url.username || url.password) {
      throw new Error(`MCP Server“${name}”不能把账号密码写在 URL 中。`)
    }

    const headers: Record<string, string> = {}
    if (config.headers !== undefined) {
      const rawHeaders = asRecord(config.headers)
      if (!rawHeaders) {
        throw new Error(`MCP Server“${name}”的 headers 必须是对象。`)
      }
      for (const [headerName, headerValue] of Object.entries(rawHeaders)) {
        if (typeof headerValue !== 'string') {
          throw new Error(`Header“${headerName}”的值必须是字符串。`)
        }
        headers[headerName] = headerValue
      }
    }

    return {
      name: name.trim() || `mcp-server-${index + 1}`,
      endpoint,
      headers,
    }
  })
}

/**
 * 市场条目的工具摘要。未知数量不能伪装成 0。
 */
export function marketToolLabel(entry: Pick<McpMarketEntryDto, 'toolPreview'>) {
  return entry.toolPreview.length
    ? `${entry.toolPreview.length} 个工具`
    : '连接后查看工具'
}

export function marketSourceLabel(kind: string) {
  if (kind === 'curated') return '精选目录'
  if (kind === 'official_registry') return '官方 Registry'
  return kind
}

export function marketAuthLabel(auth: McpMarketAuthType | string) {
  if (auth === 'bearer') return 'Bearer'
  if (auth === 'custom-header') return '自定义 Header'
  return '无需认证'
}

export function marketTransportLabel(transport: McpMarketTransport | string) {
  return transport === 'sse' ? 'SSE' : 'Streamable HTTP'
}

export function marketVersionLabel(version?: string) {
  return !version || version === 'latest' ? '最新版本' : `v${version}`
}

export function marketRemoteCountLabel(count: number, hasTemplate: boolean) {
  if (count > 0) return `${count} 个远程配置`
  return hasTemplate ? '目录模板配置' : '暂无远程配置'
}

export function marketRiskLabel(risk: McpMarketRiskLevel | string) {
  if (risk === 'high') return '高风险'
  if (risk === 'medium') return '中风险'
  if (risk === 'low') return '低风险'
  return '风险未知'
}

export function marketRiskClass(risk: McpMarketRiskLevel | string) {
  if (risk === 'high') return 'bg-danger-soft text-danger'
  if (risk === 'medium') return 'bg-warning-soft text-warning'
  if (risk === 'low') return 'bg-success-soft text-success'
  return 'bg-[var(--surface-3)] text-subtle'
}

export function provisioningStatusLabel(status?: string) {
  if (status === 'connected') return '已测试'
  if (status === 'failed') return '测试失败'
  if (status === 'testing') return '测试中'
  if (status === 'draft') return '待测试'
  return '未开通'
}

/**
 * 只有测试和工具发现成功的连接才允许启用。
 */
export function canEnableMcpConnection(status?: string) {
  return status === 'connected'
}

/**
 * 批量同步只处理已启用且开通成功的连接。
 */
export function canSyncMcpConnection(connection: {
  enabled: boolean
  provisioningStatus?: string
}) {
  return connection.enabled && canEnableMcpConnection(connection.provisioningStatus)
}

/**
 * 在现有工具白名单基础上切换一个工具，返回服务端需要的名称数组。
 */
export function toggleToolAllowlist(
  tools: Array<{ name: string; enabled: boolean }>,
  toolName: string,
) {
  const allowed = new Set(
    tools
      .filter((tool) => tool.enabled)
      .map((tool) => tool.name),
  )
  if (allowed.has(toolName)) {
    allowed.delete(toolName)
  } else {
    allowed.add(toolName)
  }
  return tools
    .filter((tool) => allowed.has(tool.name))
    .map((tool) => tool.name)
}

/**
 * 连接 DTO 可能保存市场条目的内部 ID；兼容早期只保存公开 ID 的数据。
 */
export function connectionMatchesMarketEntry(
  entry: Pick<McpMarketEntryDto, 'id' | 'internalId'>,
  marketEntryId?: string,
) {
  return Boolean(
    marketEntryId
    && (marketEntryId === entry.id || marketEntryId === entry.internalId),
  )
}

export function endpointHost(endpoint: string) {
  try {
    return new URL(endpoint).host
  } catch {
    return '待填写'
  }
}

/**
 * 将任意名称转换为服务端接受的 slug。
 */
export function slugFromName(name: string) {
  return name
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    || `mcp-${Date.now().toString(36)}`
}

export interface ManualTemplatePreset {
  value: McpManualTemplate
  label: string
  description: string
  draft: McpManualDraft
}

export const manualTemplatePresets: ManualTemplatePreset[] = [
  {
    value: 'dify',
    label: 'Dify 应用',
    description: '完整应用地址可能包含凭证，只由服务端加密保存。',
    draft: {
      name: 'Dify 应用',
      slug: 'dify-app',
      transport: 'streamable-http',
      endpoint: '',
      endpointIsSecret: true,
      authType: 'none',
      token: '',
      headerName: '',
      headerValue: '',
    },
  },
  {
    value: 'coze',
    label: '扣子 MCP',
    description: '使用扣子提供的远程 MCP 地址和 Bearer Token。',
    draft: {
      name: '扣子 MCP',
      slug: 'coze-mcp',
      transport: 'streamable-http',
      endpoint: '',
      endpointIsSecret: false,
      authType: 'bearer',
      token: '',
      headerName: '',
      headerValue: '',
    },
  },
  {
    value: 'http',
    label: '自定义 HTTP',
    description: '添加标准 Streamable HTTP 或 SSE 远程 MCP Server。',
    draft: {
      name: '自定义 MCP',
      slug: 'custom-mcp',
      transport: 'streamable-http',
      endpoint: '',
      endpointIsSecret: false,
      authType: 'none',
      token: '',
      headerName: '',
      headerValue: '',
    },
  },
]

function asRecord(value: unknown): Record<string, unknown> | undefined {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    ? value as Record<string, unknown>
    : undefined
}
