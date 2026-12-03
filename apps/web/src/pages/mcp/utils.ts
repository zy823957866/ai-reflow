import type { McpServerDto } from '@/services/reflowApi'

export const LOCAL_STDIO_MESSAGE = '本地 stdio 连接暂不支持'

const localCommandFields = ['command', 'args', 'env'] as const

/**
 * 解析 Claude/Cursor 风格的 mcpServers JSON。
 *
 * 浏览器只接受一个或多个远程 url；任何本地命令字段都会整体拒绝，
 * 即使同一配置里也带有 url，避免用户误以为命令被安全忽略。
 */
export function parseMcpServerJson(text: string) {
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
      throw new Error(`MCP Server“${name}”只支持 HTTPS。`)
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
 * 将任意名称转换为服务端接受的小写 slug。
 */
export function slugFromName(name: string) {
  return name
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    || 'mcp-server'
}

export function endpointHost(endpoint: string) {
  try {
    return new URL(endpoint).host
  } catch {
    return '地址未公开'
  }
}

/**
 * 只有测试和工具发现成功的连接才允许启用。
 */
export function canEnableMcpConnection(status?: string) {
  return status === 'connected'
}

/**
 * 批量同步只处理已启用且通过测试的连接。
 */
export function canSyncMcpConnection(
  server: Pick<McpServerDto, 'enabled' | 'provisioningStatus'>,
) {
  return server.enabled && server.provisioningStatus === 'connected'
}

/**
 * 切换工具白名单，保留其他工具的启用状态。
 */
export function toggleToolAllowlist(
  tools: Array<{ name: string; enabled: boolean }>,
  toolName: string,
) {
  const target = tools.find((tool) => tool.name === toolName)
  if (!target) return tools.filter((tool) => tool.enabled).map((tool) => tool.name)
  return tools
    .filter((tool) => tool.name === toolName ? !target.enabled : tool.enabled)
    .map((tool) => tool.name)
}

export function provisioningStatusLabel(status?: string) {
  if (status === 'connected') return '已测试'
  if (status === 'failed') return '测试失败'
  if (status === 'testing') return '测试中'
  if (status === 'draft') return '待测试'
  return '未开通'
}

export function mcpTransportLabel(transport: string) {
  if (transport === 'sse') return 'SSE'
  if (transport === 'stdio') return 'stdio'
  return 'Streamable HTTP'
}

export function mcpAuthLabel(authType?: string) {
  if (authType === 'bearer') return 'Bearer'
  if (authType === 'custom-header') return '自定义 Header'
  if (authType === 'api-key') return 'API Key'
  if (authType === 'basic') return 'Basic'
  return '无需认证'
}

export function mcpInstallSourceLabel(source?: string) {
  if (source === 'curated') return '精选目录'
  if (source === 'official_registry') return '官方 Registry'
  return '手动添加'
}

/**
 * 生成连接卡片的状态徽标。
 */
export function mcpConnectionStatus(
  server: Pick<McpServerDto, 'enabled' | 'status' | 'provisioningStatus'>,
) {
  if (server.provisioningStatus === 'failed') {
    return {
      label: '测试失败',
      className: 'bg-danger-soft text-danger',
      dot: 'bg-danger',
    }
  }
  if (server.provisioningStatus === 'draft' || server.provisioningStatus === 'testing') {
    return {
      label: provisioningStatusLabel(server.provisioningStatus),
      className: 'bg-warning-soft text-warning',
      dot: 'bg-warning',
    }
  }
  if (!server.enabled) {
    return {
      label: '已停用',
      className: 'bg-[var(--surface-3)] text-subtle',
      dot: 'bg-subtle',
    }
  }
  if (server.status === 'healthy') {
    return {
      label: '运行中',
      className: 'bg-success-soft text-success',
      dot: 'bg-success',
    }
  }
  if (server.status === 'degraded') {
    return {
      label: '降级',
      className: 'bg-warning-soft text-warning',
      dot: 'bg-warning',
    }
  }
  if (server.status === 'offline') {
    return {
      label: '离线',
      className: 'bg-[var(--surface-3)] text-subtle',
      dot: 'bg-muted',
    }
  }
  return {
    label: '异常',
    className: 'bg-danger-soft text-danger',
    dot: 'bg-danger',
  }
}

export function formatMcpTime(value?: string) {
  if (!value) return '尚未同步'
  return new Date(value).toLocaleString('zh-CN', {
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  })
}

function asRecord(value: unknown): Record<string, unknown> | undefined {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    ? value as Record<string, unknown>
    : undefined
}
