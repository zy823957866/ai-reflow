import {
  AppError,
  NodeExecutionError,
  type PluginMethodDefinition,
} from '@ai-reflow/core'
import {
  allowPrivateNetworkAccess,
  assertPublicNetworkHost,
  type HostLookup,
} from './network-safety'
import { executeDifyFeishuDocument } from './dify-feishu'
import { executeDifyPluginRuntime } from './dify-plugin-runtime'
import { executeDifyJsonTransform } from './plugin-transform'

type FetchImpl = (
  input: string | URL | Request,
  init?: RequestInit,
) => Promise<Response>

/**
 * 执行已授权插件方法声明的 HTTP 适配器。
 *
 * 调用前必须由 PluginRepository 重新校验安装、启停和凭据。本函数只接收
 * 内存中的凭据明文，不读取数据库，也不把凭据写入错误详情或输出。
 *
 * @param input 方法定义、参数、凭据和网络 allowlist。
 * @returns 归一化后的插件方法结果。
 */
export async function executePluginMethod(input: {
  method: PluginMethodDefinition
  arguments: Record<string, unknown>
  credentials: Record<string, string>
  allowedHosts: string[]
  signal?: AbortSignal
  timeoutMs?: number
  fetchImpl?: FetchImpl
  lookupImpl?: HostLookup
}) {
  const execution = input.method.execution
  if (
    !execution
    || (
      execution.protocol !== 'http'
      && execution.protocol !== 'transform'
      && execution.protocol !== 'daemon'
    )
  ) {
    throw new NodeExecutionError({
      code: 'PLUGIN_PROTOCOL_NOT_SUPPORTED',
      message: '插件方法不是受支持的执行协议。',
      nodeType: 'tool',
    })
  }
  validateRequiredArguments(input.method.inputSchema, input.arguments)
  if (
    execution.protocol === 'http'
    && execution.adapter === 'dify-feishu-document'
  ) {
    return executeDifyFeishuDocument({
      operation: String(execution.operation ?? ''),
      arguments: input.arguments,
      credentials: input.credentials,
      allowedHosts: input.allowedHosts,
      signal: input.signal,
      timeoutMs: input.timeoutMs,
      fetchImpl: input.fetchImpl,
      lookupImpl: input.lookupImpl,
    })
  }
  if (execution.protocol === 'transform') {
    if (execution.adapter !== 'dify-json') {
      throw new NodeExecutionError({
        code: 'PLUGIN_TRANSFORM_ADAPTER_UNSUPPORTED',
        message: '插件方法使用了未注册的本地转换适配器。',
        nodeType: 'tool',
      })
    }
    return executeDifyJsonTransform({
      operation: String(execution.operation ?? ''),
      arguments: input.arguments,
    })
  }
  if (execution.protocol === 'daemon') {
    return executeDifyPluginRuntime({
      execution,
      arguments: input.arguments,
      credentials: input.credentials,
      signal: input.signal,
      timeoutMs: input.timeoutMs,
      fetchImpl: input.fetchImpl,
    })
  }
  const rawUrl = typeof execution.url === 'string' ? execution.url : ''
  if (!rawUrl) {
    throw new NodeExecutionError({
      code: 'PLUGIN_EXECUTION_INVALID',
      message: '插件方法缺少请求地址。',
      nodeType: 'tool',
    })
  }
  const url = new URL(String(resolveTemplate(rawUrl, input)))
  if (!['http:', 'https:'].includes(url.protocol)) {
    throw new NodeExecutionError({
      code: 'PLUGIN_PROTOCOL_INVALID',
      message: '插件 HTTP 方法仅允许 http/https 协议。',
      nodeType: 'tool',
    })
  }
  if (!hostAllowed(url.hostname, input.allowedHosts)) {
    throw new NodeExecutionError({
      code: 'PLUGIN_HOST_NOT_ALLOWED',
      message: `插件网络权限不允许访问 ${url.hostname}。`,
      nodeType: 'tool',
    })
  }
  try {
    await assertPublicNetworkHost(url.hostname, {
      lookupImpl: input.lookupImpl,
      allowPrivate: allowPrivateNetworkAccess(),
    })
  } catch (error) {
    throw new NodeExecutionError({
      code:
        error instanceof AppError
        && error.code === 'PRIVATE_NETWORK_HOST_BLOCKED'
          ? 'PLUGIN_PRIVATE_HOST_BLOCKED'
          : 'PLUGIN_HOST_RESOLUTION_FAILED',
      message: error instanceof Error ? error.message : String(error),
      nodeType: 'tool',
      retryable: false,
    })
  }
  const query = asRecord(execution.query)
  for (const [key, value] of Object.entries(query)) {
    const resolved = resolveOptionalQuery(value, input)
    if (resolved === undefined || resolved === null || resolved === '') continue
    url.searchParams.set(key, String(resolved))
  }
  const method = String(execution.method ?? 'GET').toUpperCase()
  const headers = resolveHeaders(execution.headers, input)
  const bodyValue = resolveValue(execution.body, input)
  const body = method === 'GET' || method === 'HEAD' || bodyValue === undefined
    ? undefined
    : JSON.stringify(bodyValue)
  if (body !== undefined && !hasHeader(headers, 'content-type')) {
    headers['Content-Type'] = 'application/json'
  }

  let response: Response
  const timeoutSignal = AbortSignal.timeout(input.timeoutMs ?? 30_000)
  const signal = input.signal
    ? AbortSignal.any([input.signal, timeoutSignal])
    : timeoutSignal
  try {
    response = await (input.fetchImpl ?? fetch)(url, {
      method,
      headers,
      body,
      signal,
      redirect: 'manual',
    })
  } catch (error) {
    if (input.signal?.aborted) throw error
    if (timeoutSignal.aborted) {
      throw new NodeExecutionError({
        code: 'PLUGIN_TIMEOUT',
        message: `插件请求 ${url.hostname} 超时。`,
        nodeType: 'tool',
        retryable: true,
      })
    }
    throw new NodeExecutionError({
      code: 'PLUGIN_NETWORK_FAILED',
      message: `插件请求 ${url.hostname} 失败。`,
      nodeType: 'tool',
      retryable: true,
    })
  }

  const contentType = response.headers.get('content-type') ?? ''
  const payload = contentType.includes('application/json')
    ? await response.json()
    : await response.text()
  if (!response.ok) {
    throw new NodeExecutionError({
      code: `PLUGIN_HTTP_${response.status}`,
      message: `插件上游请求失败（${response.status}）。`,
      nodeType: 'tool',
      retryable: response.status === 429 || response.status >= 500,
      details: { status: response.status },
    })
  }
  if (execution.adapter === 'amap-weather') {
    return normalizeAmapWeather(payload, String(execution.outputMode ?? 'live'))
  }
  return payload
}

function validateRequiredArguments(
  schema: Record<string, unknown>,
  argumentsValue: Record<string, unknown>,
) {
  const required = Array.isArray(schema.required)
    ? schema.required.filter((key): key is string => typeof key === 'string')
    : []
  for (const key of required) {
    const value = argumentsValue[key]
    if (value === undefined || value === null || value === '') {
      throw new NodeExecutionError({
        code: 'PLUGIN_ARGUMENT_REQUIRED',
        message: `插件方法缺少必填参数 ${key}。`,
        nodeType: 'tool',
      })
    }
  }
}

function resolveHeaders(
  value: unknown,
  input: Parameters<typeof executePluginMethod>[0],
) {
  const headers: Record<string, string> = {}
  for (const [key, item] of Object.entries(asRecord(value))) {
    const resolved = resolveTemplate(item, input)
    if (resolved !== undefined && resolved !== null) headers[key] = String(resolved)
  }
  return headers
}

function resolveOptionalQuery(
  value: unknown,
  input: Parameters<typeof executePluginMethod>[0],
) {
  try {
    return resolveTemplate(value, input)
  } catch (error) {
    if (
      error instanceof NodeExecutionError
      && error.code === 'PLUGIN_ARGUMENT_REQUIRED'
    ) {
      return undefined
    }
    throw error
  }
}

function resolveValue(
  value: unknown,
  input: Parameters<typeof executePluginMethod>[0],
): unknown {
  if (Array.isArray(value)) {
    return value.map((item) => resolveValue(item, input))
  }
  if (value && typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value as Record<string, unknown>)
        .map(([key, item]) => [key, resolveValue(item, input)]),
    )
  }
  return resolveTemplate(value, input)
}

function resolveTemplate(
  value: unknown,
  input: Parameters<typeof executePluginMethod>[0],
): unknown {
  if (typeof value !== 'string') return value
  const full = /^\{\{\s*(arguments|credentials)\.([A-Za-z0-9_.-]+)\s*\}\}$/.exec(value)
  if (full) return resolveTemplateReference(full, input)
  if (!value.includes('{{')) return value
  const pattern = /\{\{\s*(arguments|credentials)\.([A-Za-z0-9_.-]+)\s*\}\}/g
  let resolved = ''
  let cursor = 0
  for (const match of value.matchAll(pattern)) {
    const index = match.index ?? cursor
    resolved += value.slice(cursor, index)
    resolved += String(resolveTemplateReference(match, input))
    cursor = index + match[0].length
  }
  return `${resolved}${value.slice(cursor)}`
}

function resolveTemplateReference(
  match: RegExpExecArray,
  input: Parameters<typeof executePluginMethod>[0],
) {
  const root = match[1] === 'arguments' ? input.arguments : input.credentials
  const key = match[2]!
  const resolved = root[key]
  if (resolved === undefined || resolved === null || resolved === '') {
    throw new NodeExecutionError({
      code: match[1] === 'credentials'
        ? 'PLUGIN_CREDENTIAL_MISSING'
        : 'PLUGIN_ARGUMENT_REQUIRED',
      message: match[1] === 'credentials'
        ? `插件凭据 ${key} 尚未配置。`
        : `插件方法缺少参数 ${key}。`,
      nodeType: 'tool',
    })
  }
  return resolved
}

function hostAllowed(hostname: string, allowedHosts: string[]) {
  return allowedHosts.some((allowed) => {
    const value = allowed.trim().toLowerCase()
    if (!value) return false
    if (value.startsWith('*.')) {
      const suffix = value.slice(1)
      return hostname.toLowerCase().endsWith(suffix)
    }
    return hostname.toLowerCase() === value
  })
}

function normalizeAmapWeather(payload: unknown, mode: string) {
  const body = asRecord(payload)
  if (String(body.status ?? '') !== '1') {
    const infocode = String(body.infocode ?? '')
    if (infocode === '10009') {
      throw new NodeExecutionError({
        code: 'AMAP_KEY_PLATFORM_MISMATCH',
        message: '高德 Key 的平台类型不匹配。当前 Key 绑定为“Web端(JS API)”，请在控制台改用“Web服务”Key。',
        nodeType: 'tool',
        details: { infocode, info: body.info },
      })
    }
    throw new NodeExecutionError({
      code: 'AMAP_WEATHER_ERROR',
      message: `高德天气接口返回错误：${String(body.info ?? '未知错误')}`,
      nodeType: 'tool',
      details: {
        infocode,
        info: body.info,
      },
    })
  }
  if (mode === 'forecast') {
    const forecast = firstRecord(body.forecasts)
    if (!forecast) throw invalidAmapResponse()
    const casts = Array.isArray(forecast.casts)
      ? forecast.casts.map(asRecord)
      : []
    return {
      city: String(forecast.city ?? ''),
      province: String(forecast.province ?? ''),
      adcode: String(forecast.adcode ?? ''),
      reportTime: String(forecast.reporttime ?? ''),
      days: casts.map((day) => ({
        date: String(day.date ?? ''),
        dayWeather: String(day.dayweather ?? ''),
        nightWeather: String(day.nightweather ?? ''),
        dayTemp: String(day.daytemp ?? ''),
        nightTemp: String(day.nighttemp ?? ''),
        dayWind: String(day.daywind ?? ''),
        nightWind: String(day.nightwind ?? ''),
        dayPower: String(day.daypower ?? ''),
        nightPower: String(day.nightpower ?? ''),
      })),
      source: 'amap',
    }
  }
  const live = firstRecord(body.lives)
  if (!live) throw invalidAmapResponse()
  return {
    city: String(live.city ?? ''),
    province: String(live.province ?? ''),
    adcode: String(live.adcode ?? ''),
    weather: String(live.weather ?? ''),
    temperature: String(live.temperature ?? ''),
    windDirection: String(live.winddirection ?? ''),
    windPower: String(live.windpower ?? ''),
    humidity: String(live.humidity ?? ''),
    reportTime: String(live.reporttime ?? ''),
    source: 'amap',
  }
}

function invalidAmapResponse() {
  return new NodeExecutionError({
    code: 'AMAP_WEATHER_RESPONSE_INVALID',
    message: '高德天气接口未返回可识别的天气数据。',
    nodeType: 'tool',
  })
}

function firstRecord(value: unknown) {
  if (!Array.isArray(value) || !value.length) return undefined
  return asRecord(value[0])
}

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? value as Record<string, unknown>
    : {}
}

function hasHeader(headers: Record<string, string>, name: string) {
  return Object.keys(headers).some((key) => key.toLowerCase() === name)
}
