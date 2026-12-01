import {
  NodeExecutionError,
  type PluginMethodExecution,
} from '@ai-reflow/core'

type FetchImpl = (
  input: string | URL | Request,
  init?: RequestInit,
) => Promise<Response>

type EnvLike = Record<string, string | undefined>

export interface DifyPluginRuntimeResult {
  type: string
  text?: string
  message?: unknown
  meta?: unknown
  raw: unknown
}

const DEFAULT_TENANT_ID = '00000000-0000-7000-8000-000000000001'
const COLD_START_MARKERS = [
  'plugin runtime not found',
  'no available node',
]

/**
 * 通过 Dify 插件运行时执行工具。
 *
 * 只向 daemon 发送明文凭据，不写入日志或错误详情；凭据缺失由调用方在
 * 读取数据库后提前拦截。运行时不可用或业务失败都会抛出 NodeExecutionError。
 *
 * @param input 方法执行说明、参数、凭据和可注入的网络与环境。
 * @returns 归一化后的工具结果。
 */
export async function executeDifyPluginRuntime(input: {
  execution: PluginMethodExecution
  arguments: Record<string, unknown>
  credentials: Record<string, string>
  env?: EnvLike
  signal?: AbortSignal
  timeoutMs?: number
  fetchImpl?: FetchImpl
  retryDelayMs?: number
}): Promise<DifyPluginRuntimeResult> {
  const { execution } = input
  const provider = String(execution.provider ?? '').trim()
  const toolName = String(execution.toolName ?? '').trim()
  const pluginId = String(execution.pluginId ?? '').trim()
  if (!provider || !toolName || !pluginId) {
    throw new NodeExecutionError({
      code: 'PLUGIN_EXECUTION_INVALID',
      message: 'Dify 运行时方法缺少 provider、工具名或插件标识。',
      nodeType: 'tool',
    })
  }

  const env = input.env ?? process.env
  const baseUrl = String(env.PLUGIN_DAEMON_URL ?? '').trim().replace(/\/+$/, '')
  const apiKey = String(env.PLUGIN_DAEMON_KEY ?? '').trim()
  if (!baseUrl || !apiKey) {
    throw new NodeExecutionError({
      code: 'PLUGIN_RUNTIME_NOT_CONFIGURED',
      message: '未配置 Dify 插件运行时（PLUGIN_DAEMON_URL / PLUGIN_DAEMON_KEY）。',
      nodeType: 'tool',
      retryable: false,
    })
  }
  const tenantId =
    String(env.PLUGIN_DAEMON_TENANT_ID ?? '').trim() || DEFAULT_TENANT_ID

  const request = {
    tenant_id: tenantId,
    data: {
      provider,
      tool: toolName,
      credential_type: String(execution.credentialType ?? 'api-key'),
      credentials: input.credentials,
      tool_parameters: input.arguments,
    },
  }
  const url = `${baseUrl}/plugin/${encodeURIComponent(tenantId)}/dispatch/tool/invoke`
  const fetchImpl = input.fetchImpl ?? fetch
  const maxAttempts = 2
  const retryDelayMs = input.retryDelayMs ?? 1_500

  let lastError: NodeExecutionError | undefined
  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    let response: Response
    const timeoutSignal = AbortSignal.timeout(input.timeoutMs ?? 60_000)
    const signal = input.signal
      ? AbortSignal.any([input.signal, timeoutSignal])
      : timeoutSignal
    try {
      response = await fetchImpl(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Api-Key': apiKey,
          'X-Plugin-ID': pluginId,
          ...(execution.pluginUniqueIdentifier
            ? { 'X-Plugin-Unique-Identifier': String(execution.pluginUniqueIdentifier) }
            : {}),
        },
        body: JSON.stringify(request),
        signal,
      })
    } catch (error) {
      const aborted = signal.aborted
      lastError = new NodeExecutionError({
        code: aborted ? 'PLUGIN_RUNTIME_TIMEOUT' : 'PLUGIN_RUNTIME_UNREACHABLE',
        message: aborted
          ? 'Dify 插件运行时调用超时。'
          : `无法连接 Dify 插件运行时：${error instanceof Error ? error.message : String(error)}`,
        nodeType: 'tool',
        retryable: !aborted,
      })
      continue
    }

    const text = await response.text()
    const payload = parsePayload(text)
    const code = Number(payload.code ?? 0)
    if (code === 0) {
      return normalizeResult(payload.data)
    }
    const detail = describeFailure(payload.message)
    const coldStart = COLD_START_MARKERS.some((marker) =>
      detail.toLowerCase().includes(marker),
    )
    lastError = new NodeExecutionError({
      code: 'PLUGIN_RUNTIME_INVOKE_FAILED',
      message: detail,
      nodeType: 'tool',
      retryable: coldStart,
      details: { status: response.status },
    })
    if (!coldStart) break
  }

  throw lastError ?? new NodeExecutionError({
    code: 'PLUGIN_RUNTIME_INVOKE_FAILED',
    message: 'Dify 插件运行时调用失败。',
    nodeType: 'tool',
  })
}

function parsePayload(text: string): Record<string, unknown> {
  const trimmed = text.trim()
  if (!trimmed) return { code: -1, message: 'Dify 插件运行时返回空响应。' }
  const body = trimmed.startsWith('data:')
    ? trimmed.slice(5).trim()
    : trimmed
  try {
    const parsed: unknown = JSON.parse(body)
    return asRecord(parsed)
  } catch {
    return { code: -1, message: trimmed.slice(0, 500) }
  }
}

/**
 * 从 daemon 的多层错误包裹中提取可读信息。
 *
 * daemon 可能把 Python 的 traceback 塞进 JSON 字符串，直接展示会淹没用户，
 * 这里只保留最后一段异常说明。
 */
function describeFailure(message: unknown): string {
  let candidate = typeof message === 'string' ? message : String(message ?? '')
  for (let depth = 0; depth < 3; depth += 1) {
    const trimmed = candidate.trim()
    if (!trimmed.startsWith('{')) break
    try {
      const parsed = asRecord(JSON.parse(trimmed))
      const args = asRecord(parsed.args)
      const next =
        parsed.message
        ?? args.message
        ?? parsed.error_type
      if (typeof next !== 'string' || !next.trim()) break
      candidate = next
    } catch {
      break
    }
  }
  const lines = candidate
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)
  const lastLine = lines.at(-1) ?? candidate
  return lastLine.length > 600 ? `${lastLine.slice(0, 600)}…` : lastLine
}

function normalizeResult(data: unknown): DifyPluginRuntimeResult {
  const record = asRecord(data)
  const type = String(record.type ?? 'text')
  const message = record.message
  const messageRecord = asRecord(message)
  const text =
    typeof messageRecord.text === 'string'
      ? messageRecord.text
      : typeof message === 'string'
        ? message
        : undefined
  return {
    type,
    ...(text === undefined ? {} : { text }),
    ...(message === undefined ? {} : { message }),
    ...(record.meta === undefined ? {} : { meta: record.meta }),
    raw: data,
  }
}

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {}
}

export interface EnsureDifyPluginInstalledResult {
  installed: boolean
  alreadyPresent: boolean
  pluginUniqueIdentifier?: string
}

/**
 * 确保插件包已经安装到 Dify 运行时。
 *
 * 先查租户已安装列表，避免重复上传；否则上传包并提交安装任务，轮询到完成。
 * 运行时不记录 ai-reflow 的版本策略，因此已安装的不同版本不会被自动升级。
 *
 * @param input 插件包、标识符与可注入的网络配置。
 * @returns 安装结果。
 */
export async function ensureDifyPluginInstalled(input: {
  packageBytes: Uint8Array
  pluginId: string
  packageIdentifier?: string
  env?: EnvLike
  fetchImpl?: FetchImpl
  timeoutMs?: number
  pollIntervalMs?: number
}): Promise<EnsureDifyPluginInstalledResult> {
  const env = input.env ?? process.env
  const baseUrl = String(env.PLUGIN_DAEMON_URL ?? '').trim().replace(/\/+$/, '')
  const apiKey = String(env.PLUGIN_DAEMON_KEY ?? '').trim()
  if (!baseUrl || !apiKey) {
    throw new NodeExecutionError({
      code: 'PLUGIN_RUNTIME_NOT_CONFIGURED',
      message: '未配置 Dify 插件运行时（PLUGIN_DAEMON_URL / PLUGIN_DAEMON_KEY）。',
      nodeType: 'tool',
      retryable: false,
    })
  }
  const tenantId =
    String(env.PLUGIN_DAEMON_TENANT_ID ?? '').trim() || DEFAULT_TENANT_ID
  const fetchImpl = input.fetchImpl ?? fetch
  const headers = {
    'X-Api-Key': apiKey,
    'X-Plugin-ID': input.pluginId,
  }
  const listUrl =
    `${baseUrl}/plugin/${encodeURIComponent(tenantId)}/management/list?page=1&page_size=100`
  const listResponse = await fetchImpl(listUrl, { headers })
  const listed = parsePayload(await listResponse.text())
  const existing = Array.isArray(asRecord(listed.data).list)
    ? (asRecord(listed.data).list as unknown[]).map(asRecord)
    : []
  const matched = existing.find(
    (item) => String(item.plugin_id ?? '') === input.pluginId,
  )
  if (matched) {
    return {
      installed: true,
      alreadyPresent: true,
      pluginUniqueIdentifier: String(matched.plugin_unique_identifier ?? ''),
    }
  }

  const form = new FormData()
  const fileName = `${input.pluginId.replace(/[/@:]/g, '-')}.difypkg`
  form.append(
    'dify_pkg',
    new Blob([input.packageBytes as unknown as ArrayBuffer], {
      type: 'application/octet-stream',
    }),
    fileName,
  )
  const uploadResponse = await fetchImpl(
    `${baseUrl}/plugin/${encodeURIComponent(tenantId)}/management/install/upload/package`,
    { method: 'POST', headers, body: form },
  )
  const uploaded = parsePayload(await uploadResponse.text())
  if (Number(uploaded.code ?? 0) !== 0) {
    throw new NodeExecutionError({
      code: 'PLUGIN_RUNTIME_UPLOAD_FAILED',
      message: describeFailure(uploaded.message),
      nodeType: 'tool',
    })
  }
  const uniqueIdentifier = String(
    uploaded.unique_identifier
    ?? asRecord(uploaded.data).unique_identifier
    ?? input.packageIdentifier
    ?? '',
  )
  if (!uniqueIdentifier) {
    throw new NodeExecutionError({
      code: 'PLUGIN_RUNTIME_UPLOAD_FAILED',
      message: '插件运行时没有返回插件唯一标识符。',
      nodeType: 'tool',
    })
  }

  const installResponse = await fetchImpl(
    `${baseUrl}/plugin/${encodeURIComponent(tenantId)}/management/install/identifiers`,
    {
      method: 'POST',
      headers: { ...headers, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        plugin_unique_identifiers: [uniqueIdentifier],
        source: 'marketplace',
        metas: [{}],
      }),
    },
  )
  const installed = parsePayload(await installResponse.text())
  if (Number(installed.code ?? 0) !== 0) {
    throw new NodeExecutionError({
      code: 'PLUGIN_RUNTIME_INSTALL_FAILED',
      message: describeFailure(installed.message),
      nodeType: 'tool',
    })
  }
  const taskId = String(asRecord(installed.data).task_id ?? '')
  if (!taskId) {
    return { installed: true, alreadyPresent: false, pluginUniqueIdentifier: uniqueIdentifier }
  }

  const deadline = Date.now() + (input.timeoutMs ?? 300_000)
  const pollIntervalMs = input.pollIntervalMs ?? 1_500
  while (Date.now() < deadline) {
    await delay(pollIntervalMs)
    const taskResponse = await fetchImpl(
      `${baseUrl}/plugin/${encodeURIComponent(tenantId)}/management/install/tasks/${encodeURIComponent(taskId)}`,
      { headers },
    )
    const task = parsePayload(await taskResponse.text())
    const status = String(asRecord(task.data).status ?? '')
    if (status === 'success') {
      return {
        installed: true,
        alreadyPresent: false,
        pluginUniqueIdentifier: uniqueIdentifier,
      }
    }
    if (status === 'failed') {
      throw new NodeExecutionError({
        code: 'PLUGIN_RUNTIME_INSTALL_FAILED',
        message: 'Dify 插件运行时安装任务失败。',
        nodeType: 'tool',
        details: { taskId },
      })
    }
  }
  throw new NodeExecutionError({
    code: 'PLUGIN_RUNTIME_INSTALL_TIMEOUT',
    message: '等待 Dify 插件运行时安装完成超时。',
    nodeType: 'tool',
    retryable: true,
    details: { taskId },
  })
}

function delay(ms: number) {
  return new Promise<void>((resolve) => {
    setTimeout(resolve, Math.max(0, ms))
  })
}
