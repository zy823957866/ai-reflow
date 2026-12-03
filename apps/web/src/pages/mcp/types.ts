export type {
  McpProvisionResultDto,
  McpServerDto,
} from '@/services/reflowApi'

export interface ParsedMcpServer {
  /** mcpServers 映射中的服务名称 */
  name: string
  /** 远程 MCP endpoint */
  endpoint: string
  /** 一次性提交给服务端的 headers */
  headers: Record<string, string>
}

export interface McpManualResult {
  /** 本次提交的显示名称 */
  name: string
  /** 服务端开通结果 */
  result?: import('@/services/reflowApi').McpProvisionResultDto
  /** 浏览器端或请求级错误 */
  error?: string
}
