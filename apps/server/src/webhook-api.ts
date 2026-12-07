import {
  AppError,
  type WorkflowDefinition,
  type WorkflowNode,
} from '@ai-reflow/core'

export interface PublishedWebhookTarget {
  userId: string
  workflowId: string
  versionId: string
  definition: WorkflowDefinition
}

export interface CreateWebhookRunInput {
  target: PublishedWebhookTarget
  trigger: 'webhook'
  input: Record<string, unknown>
  metadata: Record<string, unknown>
  idempotencyKey?: string
}

export interface WebhookWorkflowPort {
  resolvePublishedWebhook(workflowId: string): Promise<PublishedWebhookTarget | undefined>
  createRun(input: CreateWebhookRunInput): Promise<{ runId: string }>
  /**
   * 等待运行进入终态，供阻塞模式直接返回结果。
   * @param input 运行归属与超时。
   * @returns 终态与输出；超时返回 undefined。
   */
  waitForRun?(input: {
    userId: string
    runId: string
    timeoutMs: number
  }): Promise<WebhookRunOutcome | undefined>
}

export interface WebhookRunOutcome {
  status: 'succeeded' | 'failed' | 'cancelled' | 'timeout'
  output?: Record<string, unknown>
  error?: { code: string; message: string }
}

export type WebhookResponseMode = 'blocking' | 'streaming'

export interface WebhookRequestInput {
  workflowId: string
  path: string
  method: string
  query: Record<string, unknown>
  body: unknown
  idempotencyKey?: string
}

const BLOCKING_TIMEOUT_MS = 120_000

/**
 * 把匿名 Webhook 请求转换为固定版本运行，并返回开始节点配置的响应。
 */
export class WebhookApiOperations {
  constructor(private readonly workflows: WebhookWorkflowPort) {}

  /**
   * 校验 Webhook 入口并创建生产运行。
   *
   * @param request 路径、方法、Query、Body 与幂等键。
   * @returns 开始节点配置的状态码、响应体和运行 ID。
   */
  async handle(request: WebhookRequestInput) {
    const target = await this.workflows.resolvePublishedWebhook(request.workflowId)
    if (!target) throw webhookNotFound()

    const start = target.definition.nodes.find((node) => node.type === 'start')
    if (!start || start.config.entryMode !== 'webhook') throw webhookNotFound()

    const path = normalizePath(request.path)
    const configuredPath = normalizePath(String(start.config.webhookPath ?? 'start'))
    if (path !== configuredPath) throw webhookNotFound()

    const method = request.method.toUpperCase()
    const configuredMethod = String(start.config.webhookMethod ?? 'POST').toUpperCase()
    if (method !== configuredMethod) {
      throw new AppError({
        code: 'WEBHOOK_METHOD_NOT_ALLOWED',
        message: `Webhook 仅接受 ${configuredMethod} 请求。`,
        status: 405,
        details: { allowedMethod: configuredMethod },
      })
    }

    const query = normalizeQueryInput(request.query, start)
    const body = normalizeBodyInput(request.body)
    const input = { ...query, ...body }
    const idempotencyKey = request.idempotencyKey?.trim()
      ? `webhook:${target.workflowId}:${request.idempotencyKey.trim()}`
      : undefined
    const run = await this.workflows.createRun({
      target,
      trigger: 'webhook',
      input,
      metadata: {
        actor: 'Webhook',
        webhookPath: path,
        webhookMethod: method,
      },
      idempotencyKey,
    })

    const responseMode = responseModeOf(target.definition)
    if (responseMode === 'streaming') {
      return {
        responseMode,
        statusCode: 200,
        body: undefined,
        runId: run.runId,
        userId: target.userId,
      }
    }

    const outcome = await this.workflows.waitForRun?.({
      userId: target.userId,
      runId: run.runId,
      timeoutMs: BLOCKING_TIMEOUT_MS,
    })
    if (outcome) {
      if (outcome.status === 'succeeded') {
        return {
          responseMode,
          statusCode: 200,
          body: outcome.output ?? {},
          runId: run.runId,
          userId: target.userId,
        }
      }
      if (outcome.status === 'timeout') {
        return {
          responseMode,
          statusCode: 504,
          body: {
            ok: false,
            code: 'WEBHOOK_TIMEOUT',
            message: '工作流执行超时，请稍后使用运行 ID 查询结果。',
            runId: run.runId,
          },
          runId: run.runId,
          userId: target.userId,
        }
      }
      return {
        responseMode,
        statusCode: 502,
        body: {
          ok: false,
          code: outcome.error?.code ?? (
            outcome.status === 'cancelled' ? 'RUN_CANCELLED' : 'RUN_FAILED'
          ),
          message: outcome.error?.message ?? '工作流执行失败。',
          runId: run.runId,
        },
        runId: run.runId,
        userId: target.userId,
      }
    }

    const configuredStatus = Number(start.config.webhookResponseStatus)
    const statusCode =
      Number.isInteger(configuredStatus)
      && configuredStatus >= 100
      && configuredStatus <= 599
        ? configuredStatus
        : 200
    return {
      responseMode,
      statusCode,
      body: start.config.webhookResponseBody ?? { ok: true },
      runId: run.runId,
      userId: target.userId,
    }
  }
}

/**
 * 读取输出节点的流式设置；全部终端节点都开启时才使用 SSE。
 * @param definition 已发布工作流定义。
 * @returns 响应模式。
 */
function responseModeOf(definition: WorkflowDefinition): WebhookResponseMode {
  const terminals = definition.nodes.filter((node) => node.type === 'output')
  if (!terminals.length) return 'blocking'
  return terminals.every((node) => node.config.streaming !== false)
    ? 'streaming'
    : 'blocking'
}

function normalizePath(value: string) {
  return value.trim().replace(/^\/+|\/+$/g, '')
}

function normalizeQueryInput(
  raw: Record<string, unknown>,
  start: WorkflowNode,
) {
  const definitions = webhookQueryDefinitions(start.config.webhookParams)
  const query = { ...raw }
  for (const definition of definitions) {
    const current = query[definition.name]
    if (current === undefined || current === null || current === '') {
      if (definition.required) {
        throw invalidInput(`缺少必填 Query 参数 ${definition.name}。`, definition.name)
      }
      continue
    }
    query[definition.name] = coerceQueryValue(
      current,
      definition.type,
      definition.name,
    )
  }
  return query
}

function normalizeBodyInput(value: unknown) {
  if (value === undefined || value === null) return {}
  if (typeof value !== 'object' || Array.isArray(value)) {
    throw invalidInput('Webhook 请求 Body 必须是 JSON 对象。')
  }
  return value as Record<string, unknown>
}

function webhookQueryDefinitions(value: unknown) {
  if (Array.isArray(value)) {
    return value
      .filter((item): item is Record<string, unknown> => isRecord(item))
      .map((item) => ({
        name: String(item.name ?? '').trim(),
        type: queryType(item.type),
        required: item.required === true,
      }))
      .filter((item) => item.name)
  }
  if (!isRecord(value)) return []
  return Object.keys(value).map((name) => ({
    name,
    type: 'string' as const,
    required: false,
  }))
}

function coerceQueryValue(
  value: unknown,
  type: 'string' | 'number' | 'boolean',
  name: string,
) {
  const scalar = Array.isArray(value) ? value.at(-1) : value
  if (type === 'number') {
    const number = Number(scalar)
    if (!Number.isFinite(number)) throw invalidInput(`Query 参数 ${name} 必须是数字。`, name)
    return number
  }
  if (type === 'boolean') {
    if (scalar === true || scalar === 'true' || scalar === '1') return true
    if (scalar === false || scalar === 'false' || scalar === '0') return false
    throw invalidInput(`Query 参数 ${name} 必须是布尔值。`, name)
  }
  return String(scalar)
}

function queryType(value: unknown): 'string' | 'number' | 'boolean' {
  return value === 'number' || value === 'boolean' ? value : 'string'
}

function invalidInput(message: string, field?: string) {
  return new AppError({
    code: 'WEBHOOK_INPUT_INVALID',
    message,
    status: 422,
    issues: field
      ? [{ code: 'WEBHOOK_INPUT_INVALID', message, field }]
      : undefined,
  })
}

function webhookNotFound() {
  return new AppError({
    code: 'WEBHOOK_NOT_FOUND',
    message: 'Webhook 入口不存在或尚未发布。',
    status: 404,
  })
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value && typeof value === 'object' && !Array.isArray(value))
}
