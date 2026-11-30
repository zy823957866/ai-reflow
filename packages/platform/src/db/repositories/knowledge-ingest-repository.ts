import { AppError } from '@ai-reflow/core'
import type { DatabaseClient } from '../client'
import { iso } from './dto'
import { asRecord, jsonb, notFound, publicId } from './helpers'
import { normalizeKnowledgeChunkSettings } from './knowledge-chunk-settings'
import { normalizeFilenameEncoding } from '../../storage/filename'

export interface KnowledgeIngestJobRow {
  id: string
  public_id: string
  user_id: string
  document_id: string
  kind: 'ingest' | 'retry' | 'reindex'
  status: 'queued' | 'running' | 'succeeded' | 'failed' | 'cancelled'
  stage: 'parse' | 'normalize' | 'chunk' | 'embedding' | 'index'
  attempt: number
  max_attempts: number
  next_retry_at: Date | null
  error_code: string | null
  error_message: string | null
  worker_id: string | null
  lease_expires_at: Date | null
  created_at: Date
  updated_at: Date
  document_public_id?: string
  document_name?: string
  document_status?: string
}

export interface ClaimedIngestJob {
  id: string
  publicId: string
  userId: string
  kind: KnowledgeIngestJobRow['kind']
  stage: KnowledgeIngestJobRow['stage']
  attempt: number
  maxAttempts: number
  documentId: string
  documentPublicId: string
  documentName: string
  documentMime: string
  documentExtension: string
  documentSizeBytes: number
  documentSha256: string
  storageKey: string
  knowledgeBaseId: string
  knowledgeBasePublicId: string
  knowledgeBaseName: string
  embeddingProvider: string
  embeddingModel: string
  embeddingDimension: number
  chunkSize: number
  overlapSize: number
  separator: string
}

/**
 * 计算 ingest 重试退避，5 秒起指数增长，封顶 5 分钟。
 * @param attempt 已失败的尝试次数，从 1 开始。
 * @returns 下一次重试延迟毫秒数。
 */
export function nextIngestRetryDelayMs(attempt: number) {
  return Math.min(300_000, 5_000 * 2 ** Math.max(0, attempt - 1))
}

/**
 * 校验 embedding 向量维度，防止不同模型向量混存。
 * @param expected 知识库声明的维度。
 * @param actual Provider 返回的维度。
 */
export function assertVectorDimension(expected: number, actual: number) {
  if (expected !== actual) {
    throw new AppError({
      code: 'EMBEDDING_DIMENSION_MISMATCH',
      message: `embedding 维度不一致：知识库为 ${expected}，Provider 返回 ${actual}。`,
      status: 422,
      details: { expected, actual },
    })
  }
}

/**
 * 把 ingest job 行投影为 API DTO。
 * @param row 作业行。
 * @returns 作业 DTO。
 */
export function toKnowledgeIngestJobDto(row: KnowledgeIngestJobRow) {
  return {
    id: row.public_id,
    documentId: row.document_public_id,
    documentName: row.document_name
      ? normalizeFilenameEncoding(row.document_name)
      : undefined,
    documentStatus: row.document_status,
    kind: row.kind,
    status: row.status,
    stage: row.stage,
    attempt: row.attempt,
    maxAttempts: row.max_attempts,
    nextRetryAt: iso(row.next_retry_at),
    errorCode: row.error_code ?? undefined,
    errorMessage: row.error_message ?? undefined,
    workerId: row.worker_id ?? undefined,
    leaseExpiresAt: iso(row.lease_expires_at),
    createdAt: iso(row.created_at)!,
    updatedAt: iso(row.updated_at)!,
  }
}

/**
 * 文档 ingest 作业队列与阶段状态的数据访问层。
 */
export class KnowledgeIngestRepository {
  /**
   * 创建入库仓库；传入 null 时仅用于跨用户领取队列。
   *
   * @param sql PostgreSQL 连接。
   * @param userId 当前用户内部 ID。
   */
  constructor(
    private readonly sql: DatabaseClient,
    private readonly userId: string | null = null,
  ) {}

  private lastRecoveryAt = 0

  /**
   * 读取已绑定的用户 ID，防止全局队列实例执行用户数据方法。
   *
   * @returns 当前用户 ID。
   */
  private get scopeUserId() {
    if (!this.userId) {
      throw new Error('USER_SCOPE_REQUIRED: 该操作需要明确的用户作用域。')
    }
    return this.userId
  }

  /**
   * 为文档创建 ingest、重试或重建作业。
   * @param documentId 外部文档 ID。
   * @param kind 作业类型。
   * @returns 新作业 DTO。
   */
  async createJob(
    documentId: string,
    kind: KnowledgeIngestJobRow['kind'] = 'ingest',
    stage: KnowledgeIngestJobRow['stage'] = 'parse',
  ) {
    const document = await this.requireDocument(documentId)
    const jobPublicId = publicId('kij')
    await this.sql.begin(async (transaction) => {
      await transaction`
        select id
        from documents
        where user_id = ${this.scopeUserId} and id = ${document.id}
        for update
      `
      const [active] = await transaction<Array<{ public_id: string }>>`
        select public_id
        from knowledge_ingest_jobs
        where user_id = ${this.scopeUserId}
          and document_id = ${document.id}
          and status in ('queued', 'running')
        limit 1
      `
      if (active) {
        throw new AppError({
          code: 'KNOWLEDGE_INGEST_BUSY',
          message: '该文档已有排队或运行中的入库任务。',
          status: 409,
          details: { jobId: active.public_id },
        })
      }
      await transaction`
        insert into knowledge_ingest_jobs (
          public_id, user_id, document_id, kind, status, stage,
          attempt, max_attempts
        )
        values (
          ${jobPublicId}, ${this.scopeUserId}, ${document.id}, ${kind},
          'queued', ${stage}, 0, 3
        )
      `
      const documentStatus =
        stage === 'parse'
          ? 'queued'
          : stage === 'normalize' || stage === 'chunk'
            ? 'chunking'
            : 'embedding'
      await transaction`
        update documents
        set
          status = ${documentStatus},
          preview_status = 'none',
          stage_error = null,
          updated_at = now()
        where user_id = ${this.scopeUserId} and id = ${document.id}
      `
    })
    return this.getJob(jobPublicId)
  }

  /**
   * 读取作业详情。
   * @param jobId 外部作业 ID。
   * @returns 作业 DTO。
   */
  async getJob(jobId: string) {
    const [row] = await this.sql<KnowledgeIngestJobRow[]>`
      select
        j.*, d.public_id as document_public_id, d.name as document_name,
        d.status as document_status
      from knowledge_ingest_jobs j
      join documents d on d.id = j.document_id
      where j.user_id = ${this.scopeUserId}
        and j.public_id = ${jobId}
      limit 1
    `
    if (!row) throw notFound('知识库入库作业')
    return toKnowledgeIngestJobDto(row)
  }

  /**
   * 查询文档最近的入库作业。
   * @param documentId 外部文档 ID。
   * @returns 作业 DTO 列表。
   */
  async jobsForDocument(documentId: string) {
    const document = await this.requireDocument(documentId)
    const rows = await this.sql<KnowledgeIngestJobRow[]>`
      select
        j.*, d.public_id as document_public_id, d.name as document_name,
        d.status as document_status
      from knowledge_ingest_jobs j
      join documents d on d.id = j.document_id
      where j.user_id = ${this.scopeUserId}
        and j.document_id = ${document.id}
      order by j.created_at desc
      limit 20
    `
    return rows.map(toKnowledgeIngestJobDto)
  }

  /**
   * 使用 SKIP LOCKED 领取到期作业。
   * @param workerId worker ID。
   * @param leaseMs 租约毫秒数。
   * @param recoveryIntervalMs 过期租约恢复的最小间隔。
   * @returns 已领取作业或 null。
   */
  async claimNext(
    workerId: string,
    leaseMs = 120_000,
    recoveryIntervalMs = 5_000,
  ): Promise<ClaimedIngestJob | null> {
    const shouldRecover =
      Date.now() - this.lastRecoveryAt >= recoveryIntervalMs
    if (shouldRecover) this.lastRecoveryAt = Date.now()
    return this.sql.begin(async (transaction) => {
      if (shouldRecover) {
        await transaction`
          update knowledge_ingest_jobs
          set
            status = 'queued',
            worker_id = null,
            lease_expires_at = null,
            updated_at = now()
          where ${this.userId
            ? transaction`user_id = ${this.userId}`
            : transaction`true`}
            and status = 'running'
            and lease_expires_at is not null
            and lease_expires_at < now()
        `
      }
      const [candidate] = await transaction<Array<{
        id: string
        user_id: string
      }>>`
        select id, user_id
        from knowledge_ingest_jobs
        where ${this.userId
          ? transaction`user_id = ${this.userId}`
          : transaction`true`}
          and status = 'queued'
          and (next_retry_at is null or next_retry_at <= now())
        order by created_at
        for update skip locked
        limit 1
      `
      if (!candidate) return null
      await transaction`
        update knowledge_ingest_jobs
        set
          status = 'running',
          worker_id = ${workerId},
          lease_expires_at = now() + (${leaseMs} * interval '1 millisecond'),
          attempt = attempt + 1,
          updated_at = now()
        where id = ${candidate.id}
      `
      const [row] = await transaction<Array<KnowledgeIngestJobRow & {
        document_public_id: string
        document_name: string
        document_mime: string
        document_extension: string
        document_size_bytes: number
        document_sha256: string
        storage_key: string
        kb_internal_id: string
        kb_public_id: string
        kb_name: string
        embedding_provider: string
        embedding_model: string
        embedding_dimension: number
        kb_metadata: Record<string, unknown>
      }>>`
        select
          j.*, d.public_id as document_public_id, d.name as document_name,
          d.mime as document_mime, d.extension as document_extension,
          d.size_bytes as document_size_bytes, d.sha256 as document_sha256,
          d.storage_key,
          kb.id as kb_internal_id, kb.public_id as kb_public_id,
          kb.name as kb_name, kb.embedding_provider, kb.embedding_model,
          kb.embedding_dimension, kb.metadata as kb_metadata
        from knowledge_ingest_jobs j
        join documents d on d.id = j.document_id
        join knowledge_bases kb on kb.id = d.kb_id
        where j.id = ${candidate.id}
      `
      const chunkSettings = normalizeKnowledgeChunkSettings(
        asRecord(row.kb_metadata).chunkSettings,
      )
      return {
        id: row.id,
        publicId: row.public_id,
        userId: row.user_id,
        kind: row.kind,
        stage: row.stage,
        attempt: row.attempt,
        maxAttempts: row.max_attempts,
        documentId: row.document_id,
        documentPublicId: row.document_public_id,
        documentName: normalizeFilenameEncoding(row.document_name),
        documentMime: row.document_mime,
        documentExtension: row.document_extension,
        documentSizeBytes: Number(row.document_size_bytes),
        documentSha256: row.document_sha256,
        storageKey: row.storage_key,
        knowledgeBaseId: row.kb_internal_id,
        knowledgeBasePublicId: row.kb_public_id,
        knowledgeBaseName: row.kb_name,
        embeddingProvider: row.embedding_provider,
        embeddingModel: row.embedding_model,
        embeddingDimension: row.embedding_dimension,
        chunkSize: chunkSettings.chunkSize,
        overlapSize: chunkSettings.overlapSize,
        separator: chunkSettings.separator,
      }
    })
  }

  /**
   * 续约 ingest 作业。
   * @param jobInternalId 作业内部 ID。
   * @param workerId worker ID。
   * @param leaseMs 租约毫秒数。
   */
  async heartbeat(
    jobInternalId: string,
    workerId: string,
    attempt?: number,
    leaseMs = 120_000,
  ) {
    const [row] = await this.sql<Array<{ id: string }>>`
      update knowledge_ingest_jobs
      set lease_expires_at = now() + (${leaseMs} * interval '1 millisecond')
      where id = ${jobInternalId}
        and user_id = ${this.scopeUserId}
        and worker_id = ${workerId}
        ${attempt === undefined
          ? this.sql``
          : this.sql`and attempt = ${attempt}`}
        and status = 'running'
      returning id
    `
    // 取消或租约丢失后行不再匹配，旧 worker 必须立即停止。
    return !row
  }

  /**
   * 更新当前阶段和文档展示状态。
   * @param jobInternalId 作业内部 ID。
   * @param stage 新阶段。
   */
  async updateStage(
    jobInternalId: string,
    stage: KnowledgeIngestJobRow['stage'],
    claim?: { workerId: string; attempt: number },
  ) {
    const documentStatus =
      stage === 'parse'
        ? 'parsing'
        : stage === 'normalize' || stage === 'chunk'
          ? 'chunking'
          : 'embedding'
    await this.sql.begin(async (transaction) => {
      const [job] = await transaction<Array<{ document_id: string }>>`
        update knowledge_ingest_jobs
        set stage = ${stage}, updated_at = now()
        where id = ${jobInternalId}
          and user_id = ${this.scopeUserId}
          and status = 'running'
          ${claim
            ? transaction`and worker_id = ${claim.workerId} and attempt = ${claim.attempt}`
            : transaction``}
        returning document_id
      `
      if (!job) return
      await transaction`
        update documents
        set status = ${documentStatus}, stage_error = null, updated_at = now()
        where id = ${job.document_id}
          and user_id = ${this.scopeUserId}
      `
    })
  }

  /**
   * 标记作业成功并更新文档状态。
   * @param jobInternalId 作业内部 ID。
   * @param metadata 切片数量、embedding 模型等摘要。
   */
  async complete(
    jobInternalId: string,
    metadata: Record<string, unknown> = {},
    claim: { workerId: string; attempt: number },
  ) {
    return this.sql.begin(async (transaction) => {
      const [job] = await transaction<Array<{ document_id: string }>>`
        update knowledge_ingest_jobs
        set
          status = 'succeeded',
          stage = 'index',
          error_code = null,
          error_message = null,
          lease_expires_at = null,
          updated_at = now()
        where id = ${jobInternalId}
          and user_id = ${this.scopeUserId}
          and worker_id = ${claim.workerId}
          and attempt = ${claim.attempt}
          and status = 'running'
        returning document_id
      `
      if (!job) return false
      await transaction`
        update documents
        set
          status = 'ready',
          preview_status = 'none',
          stage_error = null,
          metadata = metadata || ${jsonb(transaction, metadata)},
          updated_at = now()
        where id = ${job.document_id}
          and user_id = ${this.scopeUserId}
      `
      return true
    })
  }

  /**
   * 记录失败阶段；可重试错误按退避重新入队。
   * @param jobInternalId 作业内部 ID。
   * @param input 阶段、错误和是否可重试。
   * @returns 作业状态摘要。
   */
  async fail(
    jobInternalId: string,
    input: {
      stage: KnowledgeIngestJobRow['stage']
      code: string
      message: string
      retryable: boolean
    },
    claim: { workerId: string; attempt: number },
  ) {
    return this.sql.begin(async (transaction) => {
      const [job] = await transaction<KnowledgeIngestJobRow[]>`
        select *
        from knowledge_ingest_jobs
        where id = ${jobInternalId}
          and user_id = ${this.scopeUserId}
        for update
      `
      if (!job) throw notFound('知识库入库作业')
      if (
        job.status !== 'running' ||
        job.worker_id !== claim.workerId ||
        job.attempt !== claim.attempt
      ) {
        return null
      }
      const retry =
        input.retryable &&
        job.attempt < job.max_attempts
      const status = retry ? 'queued' : 'failed'
      const delayMs = retry ? nextIngestRetryDelayMs(job.attempt) : 0
      const [updated] = await transaction<Array<{
        next_retry_at: Date | null
      }>>`
        update knowledge_ingest_jobs
        set
          status = ${status},
          stage = ${input.stage},
          error_code = ${input.code},
          error_message = ${input.message},
          next_retry_at = ${retry
            ? transaction`now() + (${delayMs} * interval '1 millisecond')`
            : null},
          worker_id = null,
          lease_expires_at = null,
          updated_at = now()
        where id = ${job.id}
          and worker_id = ${claim.workerId}
          and attempt = ${claim.attempt}
          and status = 'running'
        returning next_retry_at
      `
      await transaction`
        update documents
        set
          status = ${retry ? 'queued' : 'failed'},
          stage_error = ${jsonb(transaction, {
            stage: input.stage,
            code: input.code,
            message: input.message,
            retryable: input.retryable,
          })},
          updated_at = now()
        where id = ${job.document_id}
          and user_id = ${this.scopeUserId}
      `
      return {
        jobId: job.public_id,
        status,
        stage: input.stage,
        retryAt: retry ? iso(updated?.next_retry_at) : undefined,
      }
    })
  }

  /**
   * 取消排队或运行中的作业。
   * @param jobId 外部作业 ID。
   * @returns 最新状态。
   */
  async cancel(jobId: string) {
    const [row] = await this.sql<KnowledgeIngestJobRow[]>`
      update knowledge_ingest_jobs
      set
        status = 'cancelled',
        worker_id = null,
        lease_expires_at = null,
        updated_at = now()
      where user_id = ${this.scopeUserId}
        and public_id = ${jobId}
        and status in ('queued', 'running')
      returning *
    `
    if (row) return this.getJob(row.public_id)
    const existing = await this.getJob(jobId)
    return existing
  }

  private async requireDocument(documentId: string) {
    const [document] = await this.sql<Array<{
      id: string
      name: string
      extension: string
    }>>`
      select id, name, extension
      from documents
      where user_id = ${this.scopeUserId}
        and public_id = ${documentId}
      limit 1
    `
    if (!document) throw notFound('文档')
    return document
  }
}
