import type {
  LocalRunnerCapabilities,
  LocalRunnerJob,
  LocalRunnerJobResult,
  LocalRunnerPairResult,
  LocalRunnerSummary,
} from '@ai-reflow/core'

export interface LocalRunnerHeartbeatResult {
  runner?: LocalRunnerSummary
  allowedBins: string[]
  declaredBins?: string[]
}

/**
 * local-runner 与服务端之间的窄 HTTP 客户端。
 */
export class LocalRunnerApi {
  private readonly baseUrl: string

  constructor(
    apiUrl: string,
    private readonly token?: string,
  ) {
    this.baseUrl = apiUrl.replace(/\/+$/, '')
  }

  /**
   * 用一次性配对码换取长期 Runner token。
   */
  pair(input: {
    code: string
    name: string
    capabilities: LocalRunnerCapabilities
  }) {
    return this.request<LocalRunnerPairResult>(
      'local-runners/pair',
      input,
      false,
    )
  }

  /**
   * 上报心跳和本机能力。
   */
  heartbeat(capabilities: LocalRunnerCapabilities) {
    return this.request<LocalRunnerHeartbeatResult>(
      'local-runner/heartbeat',
      { capabilities },
      true,
    )
  }

  /**
   * 领取属于当前 Runner 的任务。
   */
  async claim() {
    const result = await this.request<{ job: LocalRunnerJob | null }>(
      'local-runner/jobs/claim',
      {},
      true,
    )
    return result.job
  }

  /**
   * 回传任务执行结果。
   */
  complete(jobId: string, result: LocalRunnerJobResult) {
    return this.request<{ completed: true }>(
      `local-runner/jobs/${encodeURIComponent(jobId)}/result`,
      { result },
      true,
    )
  }

  private async request<T>(
    path: string,
    body: unknown,
    authenticated: boolean,
  ): Promise<T> {
    const response = await fetch(`${this.baseUrl}/api/${path}`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(authenticated && this.token
          ? { Authorization: `Bearer ${this.token}` }
          : {}),
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(30_000),
    })
    const text = await response.text()
    const payload = parseJson(text)
    if (!response.ok) {
      const error = asRecord(asRecord(payload).error)
      throw new Error(
        `${String(error.code ?? `LOCAL_RUNNER_API_${response.status}`)}: ${
          String(error.message ?? `服务返回 ${response.status}。`)
        }`,
      )
    }
    return payload as T
  }
}

function parseJson(text: string): unknown {
  if (!text) return {}
  try {
    return JSON.parse(text) as unknown
  } catch {
    throw new Error('LOCAL_RUNNER_API_INVALID: 服务返回了非法 JSON。')
  }
}

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? value as Record<string, unknown>
    : {}
}
