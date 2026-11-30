const DEV_API_ORIGIN = 'http://127.0.0.1:8787'

interface ViteImportMetaEnv {
  VITE_API_ORIGIN?: string
  DEV?: boolean
}

/**
 * 解析页面展示和复制用的 API 来源。
 *
 * 优先使用显式配置；生产环境默认与页面同源，开发环境回落到本地 API 端口。
 *
 * @param input 配置来源、页面来源和是否为开发模式。
 * @returns 去掉末尾斜杠的 API 来源。
 */
export function resolveApiOrigin(input: {
  configuredOrigin?: string
  pageOrigin: string
  isDev: boolean
}): string {
  const configured = input.configuredOrigin?.trim()
  if (configured) return stripTrailingSlashes(configured)
  if (input.isDev) return DEV_API_ORIGIN
  return stripTrailingSlashes(input.pageOrigin)
}

/**
 * 读取当前页面运行环境下的 API 来源。
 *
 * @returns 用于拼接入站 MCP 和工作流运行地址的来源。
 */
export function resolveRuntimeApiOrigin(): string {
  const env = (import.meta as { env?: ViteImportMetaEnv }).env
  return resolveApiOrigin({
    configuredOrigin: typeof env?.VITE_API_ORIGIN === 'string'
      ? env.VITE_API_ORIGIN
      : undefined,
    pageOrigin: window.location.origin,
    isDev: env?.DEV === true,
  })
}

/**
 * 生成入站 MCP 地址。
 *
 * @param origin API 来源。
 * @returns 入站 MCP 的完整地址。
 */
export function buildMcpEndpoint(origin: string): string {
  return `${stripTrailingSlashes(origin)}/mcp`
}

/**
 * 生成固定版本工作流的 HTTP 运行地址。
 *
 * @param origin API 来源。
 * @param workflowId 工作流 ID。
 * @returns 工作流运行接口的完整地址。
 */
export function buildWorkflowRunsEndpoint(origin: string, workflowId: string): string {
  return `${stripTrailingSlashes(origin)}/api/workflows/${encodeURIComponent(workflowId)}/runs`
}

/**
 * 提取地址中的主机和端口，用于紧凑展示。
 *
 * @param endpoint 完整地址。
 * @returns 主机和端口；解析失败时返回原值。
 */
export function endpointHost(endpoint: string): string {
  try {
    return new URL(endpoint).host
  } catch {
    return endpoint
  }
}

function stripTrailingSlashes(value: string): string {
  return value.replace(/\/+$/, '')
}
