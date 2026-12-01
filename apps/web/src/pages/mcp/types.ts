import type {
  McpMarketAuthType,
  McpMarketEntryDto,
  McpMarketTransport,
  McpProvisionResultDto,
} from '@/services/reflowApi'

export type {
  McpConnectPlanDto,
  McpMarketAuthType,
  McpMarketDetailDto,
  McpMarketEntryDto,
  McpMarketFacetValue,
  McpMarketFacetsDto,
  McpMarketPageDto,
  McpMarketRiskLevel,
  McpMarketToolPreviewDto,
  McpMarketTransport,
  McpProvisionResultDto,
  McpServerDto,
} from '@/services/reflowApi'

export type McpView = 'market' | 'connections' | 'manual'

export interface McpMarketFilters {
  /** 搜索名称、发布方或说明 */
  search: string
  /** 来源筛选 */
  source: string
  /** 分类筛选 */
  category: string
  /** 认证方式筛选 */
  auth: string
  /** transport 筛选 */
  transport: string
  /** 排序方式 */
  sort: 'name' | 'updated' | 'featured'
}

export interface ParsedMcpServer {
  /** mcpServers 映射中的服务名称 */
  name: string
  /** 远程 MCP endpoint */
  endpoint: string
  /** 可一次性提交给服务端的 headers */
  headers: Record<string, string>
}

export interface McpManualDraft {
  /** 连接展示名称 */
  name: string
  /** URL 友好标识 */
  slug: string
  /** 传输协议 */
  transport: McpMarketTransport
  /** 远程 endpoint */
  endpoint: string
  /** endpoint 是否整体属于敏感信息 */
  endpointIsSecret: boolean
  /** 认证方式 */
  authType: McpMarketAuthType
  /** Bearer Token */
  token: string
  /** 自定义 Header 名 */
  headerName: string
  /** 自定义 Header 值 */
  headerValue: string
}

export interface McpManualResult {
  /** 本次提交的显示名称 */
  name: string
  /** 服务端开通结果 */
  result?: McpProvisionResultDto
  /** 浏览器端或请求级错误 */
  error?: string
}

export type McpManualTemplate = 'dify' | 'coze' | 'http'

export interface McpMarketDisplayEntry extends McpMarketEntryDto {
  /** 当前工作区是否已有同源连接 */
  connection?: McpProvisionResultDto['connection']
}
