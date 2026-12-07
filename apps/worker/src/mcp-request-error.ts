export interface McpRequestFailure {
  code: string
  message: string
  retryable: boolean
  details: Record<string, unknown>
}

/**
 * 把 MCP fetch 的底层异常转换为可定位、可展示的节点错误。
 *
 * @param input 原始异常、目标端点、服务名、超时和用户取消信号。
 * @returns 稳定错误码、可读消息与诊断信息。
 */
export function toMcpRequestFailure(input: {
  error: unknown
  endpoint: URL
  serverName: string
  timeoutMs: number
  signal?: AbortSignal
}): McpRequestFailure {
  if (input.signal?.aborted) {
    return {
      code: 'RUN_CANCELLED',
      message: '运行已取消。',
      retryable: false,
      details: { endpoint: input.endpoint.origin },
    }
  }

  const name = input.error instanceof Error ? input.error.name : ''
  if (name === 'TimeoutError' || name === 'AbortError') {
    return {
      code: 'MCP_REQUEST_TIMEOUT',
      message: `MCP ${input.serverName} 请求超时（${input.timeoutMs}ms）。`,
      retryable: true,
      details: {
        endpoint: input.endpoint.origin,
        timeoutMs: input.timeoutMs,
      },
    }
  }

  const reason = describeCause(input.error)
  return {
    code: 'MCP_REQUEST_FAILED',
    message: `无法连接 MCP ${input.serverName}（${input.endpoint.origin}）：${reason}。请确认 MCP 服务已启动且 endpoint 可访问。`,
    retryable: true,
    details: {
      endpoint: input.endpoint.origin,
      reason,
    },
  }
}

function describeCause(error: unknown) {
  if (!(error instanceof Error)) return String(error)
  const cause = error.cause
  if (cause instanceof Error) {
    const code = (cause as NodeJS.ErrnoException).code
    return code && !cause.message.includes(code)
      ? `${cause.message} (${code})`
      : cause.message || code || error.message
  }
  if (typeof cause === 'string' && cause.trim()) return cause.trim()
  return error.message || error.name
}
