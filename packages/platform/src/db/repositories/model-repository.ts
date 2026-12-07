import { AppError } from '@ai-reflow/core'
import type { DatabaseClient } from '../client'
import {
  readModelApiKey,
  resolveSecretReference,
  storeModelApiKey,
} from './credential-store'
import { iso } from './dto'
import { jsonb, notFound, publicId, type Transaction } from './helpers'

interface ModelRow {
  id: string
  public_id: string
  name: string
  provider: string
  base_url: string | null
  default_model: string
  credential_id: string | null
  credential_hint: string | null
  credential_name: string | null
  credential_metadata: { type?: string } | null
  fallback_order: string[]
  context_window: number
  status: 'healthy' | 'degraded' | 'failed'
  latency_ms: number | null
  is_default: boolean
  enabled: boolean
  updated_at: Date
}

export interface ModelConnectionInput {
  name: string
  provider: string
  baseUrl?: string | null
  defaultModel: string
  contextWindow?: number
  fallbackOrder?: string[]
  secretRef?: string
  apiKey?: string
  clearApiKey?: boolean
  isDefault?: boolean
  enabled?: boolean
}

export interface ModelDiscoveryInput {
  provider: string
  id?: string
  baseUrl?: string | null
  apiKey?: string
}

export interface ModelConnectionSelector {
  provider: string
  id?: string
}

/**
 * 模型连接、凭据引用和真实供应商测试的数据访问层。
 */
export class ModelRepository {
  /**
   * 创建当前 workspace 的模型连接仓库。
   *
   * @param sql PostgreSQL 连接。
   * @param userId 当前 workspace 内部 ID。
   */
  constructor(
    private readonly sql: DatabaseClient,
    private readonly userId: string,
  ) {}

  /**
   * 查询模型连接及其脱敏凭据提示。
   *
   * @returns 模型连接 DTO 列表。
   */
  async list() {
    const rows = await this.rows()
    return rows.map((row) => this.toDto(row))
  }

  /**
   * 查询单个模型连接。
   *
   * @param connectionId 外部模型连接 ID。
   * @returns 模型连接 DTO。
   */
  async get(connectionId: string) {
    return this.toDto(await this.require(connectionId))
  }

  /**
   * 按 Provider 解析模型连接；同 Provider 多连接时优先默认连接。
   *
   * @param selector Provider 与可选连接 ID。
   * @returns 模型连接 DTO。
   */
  async resolve(selector: ModelConnectionSelector) {
    const row = selector.id
      ? await this.require(selector.id)
      : await this.requireProvider(selector.provider)
    if (row.provider !== selector.provider) throw notFound('模型连接')
    return this.toDto(row)
  }

  /**
   * 显式读取连接保存的 API Key，供编辑表单回显。
   *
   * 只有 metadata.type 为 model-api-key 的内部凭据会被解密；
   * secret:// 引用和环境变量兜底密钥不会通过该接口返回。
   *
   * @param selector Provider 与可选连接 ID。
   * @returns 保存的 API Key 明文，未保存时返回 null。
   */
  async revealApiKey(selector: ModelConnectionSelector) {
    const row = selector.id
      ? await this.require(selector.id)
      : await this.requireProvider(selector.provider)
    if (row.provider !== selector.provider) throw notFound('模型连接')
    return { apiKey: await this.storedApiKey(row) }
  }

  /**
   * 创建模型连接并保存加密的 API Key 或 secret_ref。
   *
   * @param input 连接配置。
   * @returns 新建连接 DTO。
   */
  async create(input: ModelConnectionInput) {
    const created = await this.sql.begin(async (transaction) => {
      const credentialId = input.apiKey
        ? (await storeModelApiKey(
            transaction,
            this.userId,
            input.apiKey,
            input.provider,
          )).credentialId
        : input.secretRef
          ? await this.resolveCredential(transaction, input.secretRef, input.provider)
          : null
      if (input.isDefault) {
        await transaction`
          update model_connections
          set is_default = false, updated_at = now()
          where user_id = ${this.userId} and is_default = true
        `
      }
      const [created] = await transaction<{ public_id: string }[]>`
        insert into model_connections (
          public_id, user_id, name, provider, base_url, default_model,
          credential_id, fallback_order, context_window,
          is_default, enabled
        )
        values (
          ${publicId('mc')}, ${this.userId}, ${input.name}, ${input.provider},
          ${input.baseUrl ?? null}, ${input.defaultModel},
          ${credentialId}, ${jsonb(transaction, input.fallbackOrder ?? [])},
          ${input.contextWindow ?? 0}, ${Boolean(input.isDefault)}, ${input.enabled ?? true}
        )
        returning public_id
      `
      return created.public_id
    })
    return this.get(created)
  }

  /**
   * 更新模型连接。未提供 secretRef 时保留现有加密凭据。
   *
   * @param connectionId 外部模型连接 ID。
   * @param input 部分更新字段。
   * @returns 更新后的连接 DTO。
   */
  async update(connectionId: string, input: Partial<ModelConnectionInput>) {
    await this.sql.begin(async (transaction) => {
      const existing = await this.require(connectionId)
      const credentialId = input.apiKey
        ? (await storeModelApiKey(
            transaction,
            this.userId,
            input.apiKey,
            input.provider ?? existing.provider,
          )).credentialId
        : input.clearApiKey
          ? null
          : input.secretRef
            ? await this.resolveCredential(
                transaction,
                input.secretRef,
                input.provider ?? existing.provider,
              )
            : existing.credential_id
      if (input.isDefault === true) {
        await transaction`
          update model_connections
          set is_default = false, updated_at = now()
          where user_id = ${this.userId}
            and id <> ${existing.id}
            and is_default = true
        `
      }
      await transaction`
        update model_connections
        set
          name = ${input.name ?? existing.name},
          provider = ${input.provider ?? existing.provider},
          base_url = ${input.baseUrl === undefined ? existing.base_url : input.baseUrl},
          default_model = ${input.defaultModel ?? existing.default_model},
          credential_id = ${credentialId},
          fallback_order = ${jsonb(transaction, input.fallbackOrder ?? existing.fallback_order)},
          context_window = ${input.contextWindow ?? existing.context_window},
          is_default = ${input.isDefault ?? existing.is_default},
          enabled = ${input.enabled ?? existing.enabled},
          updated_at = now()
        where user_id = ${this.userId}
          and public_id = ${connectionId}
      `
      if (
        existing.credential_id &&
        existing.credential_id !== credentialId &&
        existing.credential_metadata?.type === 'model-api-key'
      ) {
        await transaction`
          delete from credentials
          where user_id = ${this.userId}
            and id = ${existing.credential_id}
        `
      }
    })
    return this.get(connectionId)
  }

  /**
   * 删除未被工作流、Agent 或进行中的会话引用的模型连接。
   *
   * @param connectionId 外部模型连接 ID。
   * @returns 删除确认。
   */
  async remove(connectionId: string) {
    const model = await this.require(connectionId)
    const [usage] = await this.sql<Array<{
      versions: number
      drafts: number
      agents: number
      conversations: number
    }>>`
      select
        (
          select count(*)
          from workflow_versions v
          where v.user_id = ${this.userId}
            and exists (
              select 1
              from jsonb_array_elements(v.definition->'nodes') node
              where node->'config'->>'modelConnectionId' = ${model.public_id}
            )
        )::int as versions,
        (
          select count(*)
          from workflows w
          where w.user_id = ${this.userId}
            and exists (
              select 1
              from jsonb_array_elements(w.draft_definition->'nodes') node
              where node->'config'->>'modelConnectionId' = ${model.public_id}
            )
        )::int as drafts,
        (
          select count(*)
          from agents a
          where a.user_id = ${this.userId}
            and a.status <> 'archived'
            and a.config->>'modelConnectionId' = ${model.public_id}
        )::int as agents,
        (
          select count(*)
          from agent_conversations c
          where c.user_id = ${this.userId}
            and c.status <> 'archived'
            and c.agent_snapshot->>'modelConnectionId' = ${model.public_id}
        )::int as conversations
    `
    const references =
      (usage?.versions ?? 0) +
      (usage?.drafts ?? 0) +
      (usage?.agents ?? 0) +
      (usage?.conversations ?? 0)
    if (references > 0) {
      throw new AppError({
        code: 'MODEL_IN_USE',
        message:
          '模型连接仍被工作流、Agent 配置或进行中的会话引用，不能删除。',
        status: 409,
        details: usage,
      })
    }
    await this.sql.begin(async (transaction) => {
      await transaction`
        delete from model_connections
        where user_id = ${this.userId}
          and public_id = ${connectionId}
      `
      if (
        model.credential_id &&
        model.credential_metadata?.type === 'model-api-key'
      ) {
        await transaction`
          delete from credentials
          where user_id = ${this.userId}
            and id = ${model.credential_id}
        `
      }
    })
    return { deleted: true as const }
  }

  /**
   * 使用真实供应商 endpoint 测试连接并持久化健康状态。
   *
   * @param connectionId 外部模型连接 ID。
   * @returns 延迟、模型列表与归一化错误。
   */
  async test(connectionId: string) {
    const model = await this.require(connectionId)
    if (model.provider !== 'openai' && model.provider !== 'custom') {
      throw new AppError({
        code: 'MODEL_PROVIDER_NOT_IMPLEMENTED',
        message: `供应商 ${model.provider} 的测试适配器尚未接入。`,
        status: 501,
      })
    }
    const apiKey =
      (await this.storedApiKey(model)) ??
      process.env.AI_REFLOW_MODEL_API_KEY ??
      process.env.OPENAI_API_KEY
    if (!apiKey) {
      await this.markStatus(model.id, 'failed')
      throw new AppError({
        code: 'MODEL_CREDENTIAL_UNRESOLVED',
        message: '服务端缺少可解析的模型密钥，无法执行真实连接测试。',
        status: 503,
        retryable: true,
      })
    }
    const baseUrl = (model.base_url ?? 'https://api.openai.com/v1').replace(/\/$/, '')
    let latencyMs: number | undefined
    try {
      const models = await this.probeModels(baseUrl, apiKey, model.default_model)
      const startedAt = performance.now()
      const response = await fetch(`${baseUrl}/chat/completions`, {
        method: 'POST',
        headers: {
          Accept: 'application/json',
          Authorization: `Bearer ${apiKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          model: model.default_model,
          messages: [{ role: 'user', content: 'ping' }],
          max_tokens: 1,
          temperature: 0,
          stream: false,
        }),
        signal: AbortSignal.timeout(15_000),
      })
      latencyMs = Math.round(performance.now() - startedAt)
      if (!response.ok) {
        throw this.providerHttpError(response.status)
      }
      await this.markStatus(model.id, 'healthy', latencyMs)
      return {
        ok: true,
        latencyMs,
        models,
      }
    } catch (error) {
      if (error instanceof AppError) {
        await this.markStatus(
          model.id,
          error.code === 'MODEL_RATE_LIMITED' ? 'degraded' : 'failed',
          latencyMs,
        )
        throw error
      }
      await this.markStatus(model.id, 'failed', latencyMs)
      const timedOut =
        error instanceof Error &&
        (error.name === 'AbortError' || error.name === 'TimeoutError')
      throw new AppError({
        code: 'MODEL_CONNECT_ERROR',
        message: timedOut
          ? '模型连接测试超时。'
          : '无法连接模型供应商。',
        status: 502,
        retryable: true,
      })
    }
  }

  /**
   * 从供应商 endpoint 拉取所有可用模型。
   *
   * 新建表单还没有连接 ID 时，可以直接使用表单里的 Base URL 与 API Key。
   *
   * @param input Provider、可选连接 ID、Base URL 与 API Key。
   * @returns 去重并按字母排序的模型标识列表。
   */
  async discover(input: ModelDiscoveryInput) {
    const stored = input.id ? await this.require(input.id) : null
    if (stored && stored.provider !== input.provider) throw notFound('模型连接')
    if (input.provider === 'azure-openai') {
      throw new AppError({
        code: 'MODEL_DISCOVERY_NOT_SUPPORTED',
        message: 'Azure OpenAI 不支持自动拉取模型列表，请手动输入模型名称。',
        status: 501,
      })
    }
    const apiKey =
      input.apiKey ??
      (stored ? await this.storedApiKey(stored) : null) ??
      this.environmentApiKey(input.provider)
    if (!apiKey) {
      throw new AppError({
        code: 'MODEL_CREDENTIAL_UNRESOLVED',
        message: '缺少可解析的模型密钥，无法拉取模型列表。',
        status: 503,
        retryable: true,
      })
    }
    const baseUrl = this.modelBaseUrl(
      input.provider,
      input.baseUrl ?? stored?.base_url ?? null,
    )
    return {
      models: await this.fetchProviderModels(input.provider, baseUrl, apiKey),
    }
  }

  /**
   * 使用已保存的连接调用 OpenAI 兼容 Chat Completions。
   *
   * @param connectionId 外部模型连接 ID。
   * @param body 完整请求正文。
   * @returns 供应商原始 JSON 响应。
   */
  async chatCompletion(
    connectionId: string,
    body: Record<string, unknown>,
  ) {
    const model = await this.require(connectionId)
    if (model.provider !== 'openai' && model.provider !== 'custom') {
      throw new AppError({
        code: 'MODEL_PROVIDER_NOT_IMPLEMENTED',
        message: `供应商 ${model.provider} 暂不支持该模型能力。`,
        status: 501,
      })
    }
    const apiKey =
      (await this.storedApiKey(model))
      ?? this.environmentApiKey(model.provider)
    if (!apiKey) {
      throw new AppError({
        code: 'MODEL_CREDENTIAL_UNRESOLVED',
        message: '服务端缺少可解析的模型密钥，无法调用模型。',
        status: 503,
        retryable: true,
      })
    }
    const baseUrl = (model.base_url ?? 'https://api.openai.com/v1')
      .replace(/\/+$/, '')
    let response: Response
    try {
      response = await fetch(`${baseUrl}/chat/completions`, {
        method: 'POST',
        headers: {
          Accept: 'application/json',
          Authorization: `Bearer ${apiKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(60_000),
      })
    } catch (error) {
      const timedOut =
        error instanceof Error
        && (error.name === 'AbortError' || error.name === 'TimeoutError')
      throw new AppError({
        code: 'MODEL_CONNECT_ERROR',
        message: timedOut ? '模型请求超时，请稍后重试。' : '无法连接模型供应商。',
        status: 502,
        retryable: true,
      })
    }
    if (!response.ok) throw this.providerHttpError(response.status)
    try {
      return await response.json() as unknown
    } catch {
      throw new AppError({
        code: 'MODEL_RESPONSE_INVALID',
        message: '模型供应商返回了无法解析的响应。',
        status: 502,
        retryable: true,
      })
    }
  }

  /**
   * 查询模型行并连接凭据掩码。
   *
   * @param connectionId 可选外部连接 ID。
   * @returns 模型数据库行。
   */
  private async rows(connectionId?: string) {
    return this.sql<ModelRow[]>`
      select
        m.*, c.masked_hint as credential_hint, c.name as credential_name,
        c.metadata as credential_metadata
      from model_connections m
      left join credentials c on c.id = m.credential_id
      where m.user_id = ${this.userId}
        ${connectionId ? this.sql`and m.public_id = ${connectionId}` : this.sql``}
      order by m.is_default desc, m.created_at
    `
  }

  /**
   * 读取模型连接，跨 workspace 统一返回 404。
   *
   * @param connectionId 外部连接 ID。
   * @returns 模型数据库行。
   */
  private async require(connectionId: string) {
    const [row] = await this.rows(connectionId)
    if (!row) throw notFound('模型连接')
    return row
  }

  /**
   * 按 Provider 查找默认连接；没有默认项时回退最早创建的连接。
   *
   * @param provider 供应商标识。
   * @returns 模型数据库行。
   */
  private async requireProvider(provider: string) {
    const rows = await this.rows()
    const row = rows.find((item) => item.provider === provider)
    if (!row) throw notFound('模型连接')
    return row
  }

  /**
   * 将模型数据库行投影为前端 DTO。
   *
   * @param row 模型数据库行。
   * @returns 不含明文密钥的模型连接。
   */
  private toDto(row: ModelRow) {
    return {
      id: row.public_id,
      provider: row.provider,
      name: row.name,
      model: row.default_model,
      baseUrl: row.base_url ?? 'provider default',
      status: row.enabled ? row.status : 'failed',
      isDefault: row.is_default,
      enabled: row.enabled,
      usage: 0,
      latencyMs: row.latency_ms ?? 0,
      contextWindow: row.context_window,
      fallbackOrder: row.fallback_order,
      credentialMask: row.credential_hint ?? '未配置',
      credentialStatus: row.credential_hint ? 'valid' : 'missing',
      hasApiKey: Boolean(row.credential_id),
      secretRef: row.credential_name && row.credential_metadata?.type !== 'model-api-key'
        ? `secret://workspace/${row.credential_name}`
        : undefined,
      updatedAt: iso(row.updated_at)!,
    }
  }

  /**
   * 查找或创建加密 secret_ref，不保存明文密钥。
   *
   * @param transaction 当前数据库事务。
   * @param secretRef 凭据引用。
   * @param provider 供应商名称，用于掩码提示。
   * @returns 凭据内部 ID。
   */
  private async resolveCredential(
    transaction: Transaction,
    secretRef: string,
    provider: string,
  ) {
    return resolveSecretReference(
      transaction,
      this.userId,
      secretRef,
      { kind: 'api_key', source: provider },
    )
  }

  /**
   * 读取连接已加密保存的 API Key。
   *
   * @param model 模型数据库行。
   * @returns 解密后的 API Key，或 null。
   */
  private async storedApiKey(model: ModelRow) {
    if (!model.credential_id || model.credential_metadata?.type !== 'model-api-key') {
      return null
    }
    return readModelApiKey(this.sql, this.userId, model.credential_id)
  }

  /**
   * 读取服务端环境变量中的兜底 API Key。
   *
   * @param provider 供应商标识。
   * @returns 可用的环境变量密钥，或 null。
   */
  private environmentApiKey(provider: string) {
    if (process.env.AI_REFLOW_MODEL_API_KEY) {
      return process.env.AI_REFLOW_MODEL_API_KEY
    }
    return provider === 'openai' || provider === 'custom'
      ? process.env.OPENAI_API_KEY ?? null
      : null
  }

  /**
   * 归一化供应商 Base URL，并补齐 Anthropic 的版本前缀。
   *
   * @param provider 供应商标识。
   * @param value 用户配置或已保存的 Base URL。
   * @returns 去除尾斜杠的 Base URL。
   */
  private modelBaseUrl(provider: string, value: string | null) {
    const fallback = provider === 'anthropic'
      ? 'https://api.anthropic.com/v1'
      : 'https://api.openai.com/v1'
    const normalized = (value?.trim() || fallback).replace(/\/+$/, '')
    if (provider === 'anthropic' && !/\/v\d+$/.test(normalized)) {
      return `${normalized}/v1`
    }
    return normalized
  }

  /**
   * 调用供应商模型列表接口。
   *
   * @param provider 供应商标识。
   * @param baseUrl 归一化后的 Base URL。
   * @param apiKey API Key。
   * @returns 去重后的模型标识列表。
   */
  private async fetchProviderModels(
    provider: string,
    baseUrl: string,
    apiKey: string,
  ) {
    const headers: Record<string, string> = { Accept: 'application/json' }
    if (provider === 'anthropic') {
      headers['x-api-key'] = apiKey
      headers['anthropic-version'] = '2023-06-01'
    } else {
      headers.Authorization = `Bearer ${apiKey}`
    }
    let response: Response
    try {
      response = await fetch(`${baseUrl}/models`, {
        headers,
        signal: AbortSignal.timeout(15_000),
      })
    } catch (error) {
      const timedOut =
        error instanceof Error &&
        (error.name === 'AbortError' || error.name === 'TimeoutError')
      throw new AppError({
        code: 'MODEL_CONNECT_ERROR',
        message: timedOut ? '拉取模型列表超时。' : '无法连接模型供应商。',
        status: 502,
        retryable: true,
      })
    }
    if (!response.ok) throw this.providerHttpError(response.status)
    try {
      const models = this.readModelIds(await response.json())
      if (!models.length) {
        throw new AppError({
          code: 'MODEL_LIST_EMPTY',
          message: '供应商未返回可用模型。',
          status: 422,
        })
      }
      return models
    } catch (error) {
      if (error instanceof AppError) throw error
      throw new AppError({
        code: 'MODEL_LIST_INVALID',
        message: '供应商返回的模型列表格式无法识别。',
        status: 422,
      })
    }
  }

  /**
   * 兼容 OpenAI、Anthropic 与 Ollama 常见的模型列表响应结构。
   *
   * @param body 供应商返回的 JSON。
   * @returns 去重并按字母排序的模型标识列表。
   */
  private readModelIds(body: unknown) {
    const source = Array.isArray(body)
      ? body
      : body && typeof body === 'object'
        ? Array.isArray((body as { data?: unknown }).data)
          ? (body as { data: unknown[] }).data
          : Array.isArray((body as { models?: unknown }).models)
            ? (body as { models: unknown[] }).models
            : []
        : []
    const ids = source
      .map((item) => {
        if (typeof item === 'string') return item
        if (!item || typeof item !== 'object') return ''
        const record = item as Record<string, unknown>
        return String(record.id ?? record.name ?? record.model ?? '')
      })
      .map((id) => id.trim())
      .filter(Boolean)
    return [...new Set(ids)].sort((left, right) => left.localeCompare(right))
  }

  /**
   * 尽力读取供应商模型列表；不支持列表接口时回退默认模型。
   *
   * @param baseUrl 已去除尾斜杠的 Base URL。
   * @param apiKey 已解析的模型 API Key。
   * @param defaultModel 连接配置的默认模型。
   * @returns 供应商模型列表或默认模型。
   */
  private async probeModels(
    baseUrl: string,
    apiKey: string,
    defaultModel: string,
  ) {
    const response = await fetch(`${baseUrl}/models`, {
      headers: {
        Accept: 'application/json',
        Authorization: `Bearer ${apiKey}`,
      },
      signal: AbortSignal.timeout(15_000),
    })
    if (response.status === 404 || response.status === 405) {
      return [defaultModel]
    }
    if (!response.ok) throw this.providerHttpError(response.status)
    try {
      const models = this.readModelIds(await response.json())
      return models.length ? models : [defaultModel]
    } catch {
      return [defaultModel]
    }
  }

  /**
   * 把供应商 HTTP 状态归一化为稳定业务错误。
   *
   * @param status 供应商 HTTP 状态码。
   * @returns 模型连接测试错误。
   */
  private providerHttpError(status: number) {
    if (status === 401 || status === 403) {
      return new AppError({
        code: 'MODEL_AUTH_FAILED',
        message: '模型供应商鉴权失败，请检查 API Key。',
        status: 422,
      })
    }
    if (status === 429) {
      return new AppError({
        code: 'MODEL_RATE_LIMITED',
        message: '模型供应商请求过于频繁，请稍后重试。',
        status: 429,
        retryable: true,
      })
    }
    if (status >= 500) {
      return new AppError({
        code: 'MODEL_UNAVAILABLE',
        message: `模型供应商暂时不可用（HTTP ${status}）。`,
        status: 502,
        retryable: true,
      })
    }
    return new AppError({
      code: 'MODEL_REQUEST_FAILED',
      message: `模型供应商拒绝了请求（HTTP ${status}）。`,
      status: 422,
    })
  }

  /**
   * 更新连接健康状态和延迟。
   *
   * @param internalId 模型内部 UUID。
   * @param status 健康状态。
   * @param latencyMs 可选测试延迟。
   */
  private async markStatus(
    internalId: string,
    status: 'healthy' | 'degraded' | 'failed',
    latencyMs?: number,
  ) {
    await this.sql`
      update model_connections
      set status = ${status}, latency_ms = ${latencyMs ?? null}, updated_at = now()
      where user_id = ${this.userId} and id = ${internalId}
    `
  }
}

