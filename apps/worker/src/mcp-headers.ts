import {
  AppError,
  NodeExecutionError,
} from '@ai-reflow/core'
import {
  BOUND_CREDENTIAL_REF,
  isSecretRef,
  normalizeAuthHeader,
  resolveMcpEnvToken,
  resolveSecretRef,
} from '@ai-reflow/platform'

/**
 * 合并 MCP 连接的自定义请求头并解析 secret:// 引用。
 *
 * 显式 headers 优先；没有认证头时回退到既有环境变量命名约定。
 *
 * @param server 连接行。
 * @param env 环境变量来源。
 * @param options 读取连接绑定密钥的回调。
 * @returns 可直接发送的请求头。
 */
export async function resolveMcpRequestHeaders(server: {
  slug: string
  headers: Record<string, string> | null
  auth_type: string
  credential_name: string | null
}, env: NodeJS.ProcessEnv = process.env, options: {
  /** 读取连接绑定密钥的明文；未绑定或不可读时返回 null。 */
  readBoundCredential?: () => Promise<string | null>
} = {}): Promise<Record<string, string>> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    Accept: 'application/json, text/event-stream',
  }
  try {
    for (const [key, value] of Object.entries(server.headers ?? {})) {
      const text = String(value)
      if (!isSecretRef(text)) {
        throw new AppError({
          code: 'MCP_HEADER_SECRET_REQUIRED',
          message: `MCP 请求头 ${key} 必须使用 secret:// 引用。`,
          status: 422,
        })
      }
      if (text === BOUND_CREDENTIAL_REF) {
        const bound = options.readBoundCredential
          ? await options.readBoundCredential()
          : null
        if (!bound) {
          throw new AppError({
            code: 'MCP_CREDENTIAL_UNRESOLVED',
            message: '请求头引用了连接绑定的密钥，但该连接尚未绑定可用密钥。',
            status: 503,
          })
        }
        headers[key] = normalizeAuthHeader(key, bound)
        continue
      }
      const resolved = await resolveSecretRef(text, env)
      headers[key] = normalizeAuthHeader(key, resolved)
    }
  } catch (error) {
    throw new NodeExecutionError({
      code: error instanceof AppError
        ? error.code
        : 'MCP_HEADER_RESOLVE_FAILED',
      message: error instanceof Error ? error.message : String(error),
      nodeType: 'tool',
      retryable: false,
    })
  }
  const hasAuth = Object.keys(headers).some((key) =>
    key.toLowerCase() === 'authorization' || key.toLowerCase() === 'x-api-key',
  )
  if (server.auth_type !== 'none' && !hasAuth) {
    const bound = options.readBoundCredential
      ? await options.readBoundCredential()
      : null
    const token = bound
      ?? resolveMcpEnvToken(server.slug, server.credential_name, env)
    if (!token) {
      throw new NodeExecutionError({
        code: 'MCP_CREDENTIAL_MISSING',
        message: `MCP ${server.slug} 需要鉴权，但未找到可用令牌。`,
        nodeType: 'tool',
        retryable: false,
      })
    }
    if (server.auth_type === 'api-key') {
      headers['X-API-Key'] = token
    } else if (server.auth_type === 'custom-header') {
      throw new NodeExecutionError({
        code: 'MCP_CUSTOM_HEADER_UNRESOLVED',
        message: 'custom-header 鉴权需要显式声明 secret:// 请求头。',
        nodeType: 'tool',
        retryable: false,
      })
    } else {
      headers.Authorization = `Bearer ${token}`
    }
  }
  return headers
}
