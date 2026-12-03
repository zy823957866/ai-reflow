import { createHash, randomBytes } from 'node:crypto'
import {
  AppError,
  type LocalRunnerCapabilities,
  type LocalRunnerJob,
  type LocalRunnerJobPayload,
  type LocalRunnerJobResult,
  type LocalRunnerPairResult,
  type LocalRunnerPairingCode,
  type LocalRunnerSummary,
  type SkillInstallSummary,
  type SkillRuntimeRequirement,
} from '@ai-reflow/core'
import type { DatabaseClient } from '../client'
import { deriveSkillRuntimeRequirement } from '../../skills/runtime-requirements'
import { iso } from './dto'
import { jsonb, notFound, publicId, type Transaction } from './helpers'

// Drizzle 的 postgres-js 驱动会将日期序列化器替换为恒等函数，
// 因此 raw SQL 的时间参数统一使用 toISOString()。
const RUNNER_ONLINE_WINDOW_MS = 90_000
const PAIRING_TTL_MS = 10 * 60 * 1000
const JOB_TTL_MS = 5 * 60 * 1000

interface RunnerRow {
  id: string
  public_id: string
  name: string
  status: 'active' | 'revoked'
  os: string
  arch: string
  version: string
  capabilities: Record<string, unknown>
  last_seen_at: Date | null
  created_at: Date
}

interface JobRow {
  public_id: string
  kind: 'exec_bin' | 'install_runtime'
  payload: Record<string, unknown>
  timeout_ms: number
  expires_at: Date
  status: string
  result: LocalRunnerJobResult | null
  error: { code: string; message: string } | null
}

/**
 * 当前用户的本机 Runner、运行时授权与任务队列仓库。
 */
export class LocalRunnerRepository {
  constructor(
    private readonly sql: DatabaseClient,
    private readonly userId: string,
  ) {}

  /**
   * 创建一次性配对码，返回给已登录用户展示给本机 Runner。
   */
  async createPairingCode(): Promise<LocalRunnerPairingCode> {
    const code = randomBytes(6).toString('hex').toUpperCase()
    const expiresAt = new Date(Date.now() + PAIRING_TTL_MS)
    await this.sql`
      insert into local_runner_pairing_codes (user_id, code_hash, expires_at)
      values (
        ${this.userId}, ${hashToken(normalizePairingCode(code))},
        ${expiresAt.toISOString()}
      )
    `
    return { code: formatPairingCode(code), expiresAt: iso(expiresAt)! }
  }

  /**
   * 使用配对码注册本机 Runner；新 Runner 会撤销旧的单用户 Runner。
   */
  async pair(input: {
    code: string
    name: string
    capabilities: LocalRunnerCapabilities
  }): Promise<LocalRunnerPairResult> {
    return LocalRunnerRepository.registerPairing(
      this.sql,
      input,
      this.userId,
    )
  }

  /**
   * 用一次性配对码注册 Runner；配对入口无需已有登录会话。
   */
  static async pairWithCode(
    sql: DatabaseClient,
    input: {
      code: string
      name: string
      capabilities: LocalRunnerCapabilities
    },
  ): Promise<LocalRunnerPairResult> {
    return LocalRunnerRepository.registerPairing(sql, input)
  }

  private static async registerPairing(
    sql: DatabaseClient,
    input: {
      code: string
      name: string
      capabilities: LocalRunnerCapabilities
    },
    userId?: string,
  ): Promise<LocalRunnerPairResult> {
    const token = `lr_${randomBytes(32).toString('base64url')}`
    const runnerPublicId = publicId('lrn')
    return sql.begin(async (transaction) => {
      const [pairing] = userId
        ? await transaction<Array<{ id: string; user_id: string }>>`
        select id, user_id
        from local_runner_pairing_codes
        where user_id = ${userId}
          and code_hash = ${hashToken(normalizePairingCode(input.code))}
          and consumed_at is null
          and expires_at > now()
        limit 1
        for update
      `
        : await transaction<Array<{ id: string; user_id: string }>>`
        select id, user_id
        from local_runner_pairing_codes
        where code_hash = ${hashToken(normalizePairingCode(input.code))}
          and consumed_at is null
          and expires_at > now()
        limit 1
        for update
      `
      if (!pairing) {
        throw new AppError({
          code: 'LOCAL_RUNNER_PAIRING_INVALID',
          message: '配对码无效或已过期，请重新生成。',
          status: 401,
        })
      }
      await transaction`
        update local_runners
        set status = 'revoked', updated_at = now()
        where user_id = ${pairing.user_id}
          and status = 'active'
      `
      await transaction`
        update local_runner_pairing_codes
        set consumed_at = now()
        where id = ${pairing.id}
      `
      await transaction`
        insert into local_runners (
          public_id, user_id, name, token_hash, os, arch, version,
          capabilities, last_seen_at
        )
        values (
          ${runnerPublicId}, ${pairing.user_id}, ${input.name},
          ${hashToken(token)}, ${input.capabilities.os},
          ${input.capabilities.arch}, ${input.capabilities.version},
          ${jsonb(transaction, input.capabilities)}, now()
        )
      `
      return { runnerId: runnerPublicId, token }
    })
  }

  /**
   * 查询当前用户唯一 Runner 的在线状态。
   */
  async current(): Promise<LocalRunnerSummary | undefined> {
    const [row] = await this.runnerRows()
    return row ? toRunnerSummary(row) : undefined
  }

  /**
   * 撤销当前用户 Runner。
   */
  async revoke() {
    await this.sql`
      update local_runners
      set status = 'revoked', updated_at = now()
      where user_id = ${this.userId}
        and status = 'active'
    `
    await this.sql`
      update skill_runtime_grants
      set revoked_at = now()
      where user_id = ${this.userId}
        and revoked_at is null
    `
    return { revoked: true as const }
  }

  /**
   * 用 Runner token 解析归属用户。
   */
  static async authenticate(
    sql: DatabaseClient,
    token: string,
  ): Promise<{ userId: string; runnerId: string }> {
    const [row] = await sql<Array<{
      public_id: string
      user_id: string
    }>>`
      select public_id, user_id
      from local_runners
      where token_hash = ${hashToken(token)}
        and status = 'active'
      limit 1
    `
    if (!row) {
      throw new AppError({
        code: 'LOCAL_RUNNER_UNAUTHORIZED',
        message: '本机 Runner 凭证无效。',
        status: 401,
      })
    }
    return { userId: row.user_id, runnerId: row.public_id }
  }

  /**
   * 更新 Runner 心跳与能力清单。
   */
  async heartbeat(
    runnerId: string,
    capabilities: LocalRunnerCapabilities,
  ) {
    const [row] = await this.sql<Array<{ public_id: string }>>`
      update local_runners
      set
        os = ${capabilities.os},
        arch = ${capabilities.arch},
        version = ${capabilities.version},
        capabilities = ${jsonb(this.sql, capabilities)},
        last_seen_at = now(),
        updated_at = now()
      where user_id = ${this.userId}
        and public_id = ${runnerId}
        and status = 'active'
      returning public_id
    `
    if (!row) throw notFound('本机 Runner')
    return this.current()
  }

  /**
   * 查询当前 Runner 已获授权、可在本机执行的二进制白名单。
   */
  async authorizedBins(runnerId: string) {
    const rows = await this.sql<Array<{ bins: string[] }>>`
      select g.bins
      from skill_runtime_grants g
      join local_runners lr on lr.id = g.runner_id
      where g.user_id = ${this.userId}
        and lr.public_id = ${runnerId}
        and lr.status = 'active'
        and g.revoked_at is null
    `
    return [...new Set(rows.flatMap((row) =>
      Array.isArray(row.bins)
        ? row.bins.filter((bin): bin is string => typeof bin === 'string')
        : [],
    ))]
  }

  /**
   * 查询当前用户已安装技能声明的本机二进制。
   *
   * 这些二进制只用于探测依赖是否安装，不构成执行授权；真正的执行白名单
   * 仍来自 `authorizedBins`。
   */
  async declaredRuntimeBins() {
    const rows = await this.sql<Array<{
      manifest_snapshot: Record<string, unknown>
    }>>`
      select manifest_snapshot
      from skill_installs
      where user_id = ${this.userId}
        and uninstalled_at is null
    `
    const bins: string[] = []
    for (const row of rows) {
      const runtime = deriveSkillRuntimeRequirement(row.manifest_snapshot)
      for (const bin of runtime?.bins ?? []) {
        if (!bins.includes(bin)) bins.push(bin)
      }
    }
    return bins
  }

  /**
   * 为已安装技能创建或更新本机执行授权。
   */
  async grantRuntime(
    installId: string,
    bins: string[],
  ): Promise<{ grantId: string; bins: string[] }> {
    return this.sql.begin(async (transaction) => {
      const [install] = await transaction<Array<{
        id: string
        enabled: boolean
        manifest_snapshot: Record<string, unknown>
      }>>`
        select id, enabled, manifest_snapshot
        from skill_installs
        where user_id = ${this.userId}
          and public_id = ${installId}
          and uninstalled_at is null
        limit 1
      `
      if (!install) throw notFound('技能安装')
      if (!install.enabled) {
        throw new AppError({
          code: 'SKILL_DISABLED',
          message: '技能未启用，不能授权本机执行。',
          status: 409,
        })
      }
      const [runner] = await transaction<Array<{ id: string }>>`
        select id
        from local_runners
        where user_id = ${this.userId}
          and status = 'active'
          and last_seen_at > now() - interval '90 seconds'
        limit 1
      `
      if (!runner) {
        throw new AppError({
          code: 'LOCAL_RUNNER_OFFLINE',
          message: '本机 Runner 未连接，请先启动并完成配对。',
          status: 409,
        })
      }
      const runtime = deriveSkillRuntimeRequirement(install.manifest_snapshot)
      const declared = new Set(runtime?.bins ?? [])
      const requested = [...new Set(bins)].filter((bin) => declared.has(bin))
      if (!requested.length || requested.length !== new Set(bins).size) {
        throw new AppError({
          code: 'SKILL_RUNTIME_GRANT_INVALID',
          message: '授权范围必须来自技能声明的本机执行能力。',
          status: 422,
        })
      }
      const [existing] = await transaction<Array<{ public_id: string }>>`
        select public_id
        from skill_runtime_grants
        where user_id = ${this.userId}
          and skill_install_id = ${install.id}
          and revoked_at is null
        limit 1
      `
      const grantId = existing?.public_id ?? publicId('srg')
      if (existing) {
        await transaction`
          update skill_runtime_grants
          set runner_id = ${runner.id}, bins = ${jsonb(transaction, requested)}
          where user_id = ${this.userId}
            and public_id = ${grantId}
        `
      } else {
        await transaction`
          insert into skill_runtime_grants (
            public_id, user_id, skill_install_id, runner_id, bins
          )
          values (
            ${grantId}, ${this.userId}, ${install.id},
            ${runner.id}, ${jsonb(transaction, requested)}
          )
        `
      }
      return { grantId, bins: requested }
    })
  }

  /**
   * 计算某个技能在当前 Runner 上的可执行状态。
   */
  async runtimeStatus(
    installId: string,
    runtime: SkillRuntimeRequirement | undefined,
  ): Promise<NonNullable<SkillInstallSummary['runtimeStatus']>> {
    if (!runtime?.bins.length) {
      return {
        status: 'prompt_only',
        missingBins: [],
        runnerOnline: false,
      }
    }
    const [runner] = await this.runnerRows()
    if (!runner || !isRunnerOnline(runner)) {
      return {
        status: 'runner_offline',
        missingBins: runtime.bins,
        runnerOnline: false,
      }
    }
    const capabilities = normalizeCapabilities(runner.capabilities)
    const missingBins = runtime.bins.filter(
      (bin) => !capabilities.bins.includes(bin),
    )
    if (missingBins.length) {
      return {
        status: 'missing_bin',
        missingBins,
        runnerOnline: true,
        runnerId: runner.public_id,
      }
    }
    const [grant] = await this.sql<Array<{
      public_id: string
      bins: string[]
    }>>`
      select g.public_id, g.bins
      from skill_runtime_grants g
      join skill_installs si on si.id = g.skill_install_id
      where g.user_id = ${this.userId}
        and si.public_id = ${installId}
        and g.runner_id = ${runner.id}
        and g.revoked_at is null
      limit 1
    `
    const granted = new Set(Array.isArray(grant?.bins) ? grant.bins : [])
    if (!runtime.bins.every((bin) => granted.has(bin))) {
      return {
        status: 'grant_required',
        missingBins: [],
        runnerOnline: true,
        runnerId: runner.public_id,
      }
    }
    return {
      status: 'ready',
      missingBins: [],
      runnerOnline: true,
      runnerId: runner.public_id,
      grantId: grant.public_id,
    }
  }

  /**
   * 将二进制执行任务加入队列。
   */
  async enqueueExec(
    installId: string,
    grantId: string,
    payload: Omit<LocalRunnerJobPayload, 'installId' | 'grantId'>,
  ): Promise<LocalRunnerJob> {
    const [runner] = await this.runnerRows()
    if (!runner || !isRunnerOnline(runner)) {
      throw new AppError({
        code: 'LOCAL_RUNNER_OFFLINE',
        message: '本机 Runner 未连接。',
        status: 409,
      })
    }
    const [grant] = await this.sql<Array<{ bins: string[] }>>`
      select g.bins
      from skill_runtime_grants g
      join skill_installs si on si.id = g.skill_install_id
      where g.user_id = ${this.userId}
        and g.public_id = ${grantId}
        and si.public_id = ${installId}
        and g.revoked_at is null
      limit 1
    `
    if (!grant || !grant.bins.includes(payload.bin)) {
      throw new AppError({
        code: 'SKILL_RUNTIME_GRANT_REQUIRED',
        message: '本机执行授权缺失或已撤销。',
        status: 403,
      })
    }
    const jobId = publicId('lrj')
    const expiresAt = new Date(Date.now() + JOB_TTL_MS)
    const fullPayload: LocalRunnerJobPayload = {
      installId,
      grantId,
      ...payload,
    }
    const [row] = await this.sql<JobRow[]>`
      insert into local_runner_jobs (
        public_id, user_id, runner_id, kind, payload, timeout_ms, expires_at
      )
      values (
        ${jobId}, ${this.userId}, ${runner.id}, 'exec_bin',
        ${jsonb(this.sql, fullPayload)}, ${payload.timeoutMs},
        ${expiresAt.toISOString()}
      )
      returning public_id, kind, payload, timeout_ms, expires_at, status,
        result, error
    `
    return toJob(row!)
  }

  /**
   * 将依赖安装任务加入队列。
   */
  async enqueueRuntimeInstall(installId: string): Promise<LocalRunnerJob> {
    const [runner] = await this.runnerRows()
    if (!runner || !isRunnerOnline(runner)) {
      throw new AppError({
        code: 'LOCAL_RUNNER_OFFLINE',
        message: '本机 Runner 未连接。',
        status: 409,
      })
    }
    const [install] = await this.sql<Array<{
      manifest_snapshot: Record<string, unknown>
    }>>`
      select manifest_snapshot
      from skill_installs
      where user_id = ${this.userId}
        and public_id = ${installId}
        and uninstalled_at is null
      limit 1
    `
    if (!install) throw notFound('技能安装')
    const runtime = deriveSkillRuntimeRequirement(install.manifest_snapshot)
    const candidate = runtime?.installs[0]
    if (!candidate) {
      throw new AppError({
        code: 'SKILL_RUNTIME_INSTALL_UNSUPPORTED',
        message: '技能没有可自动安装的本机依赖。',
        status: 422,
      })
    }
    const jobId = publicId('lrj')
    const expiresAt = new Date(Date.now() + JOB_TTL_MS)
    const [row] = await this.sql<JobRow[]>`
      insert into local_runner_jobs (
        public_id, user_id, runner_id, kind, payload, timeout_ms, expires_at
      )
      values (
        ${jobId}, ${this.userId}, ${runner.id}, 'install_runtime',
        ${jsonb(this.sql, { installId, install: candidate })}, 600000,
        ${expiresAt.toISOString()}
      )
      returning public_id, kind, payload, timeout_ms, expires_at, status,
        result, error
    `
    return toJob(row!)
  }

  /**
   * Runner 领取最早的可执行任务。
   */
  async claim(runnerId: string): Promise<LocalRunnerJob | undefined> {
    return this.sql.begin(async (transaction) => {
      const [row] = await transaction<JobRow[]>`
        select
          j.public_id, j.kind, j.payload, j.timeout_ms, j.expires_at,
          j.status, j.result, j.error
        from local_runner_jobs j
        join local_runners lr
          on lr.id = j.runner_id
          and lr.user_id = j.user_id
        where j.user_id = ${this.userId}
          and lr.public_id = ${runnerId}
          and lr.status = 'active'
          and j.status = 'pending'
          and j.expires_at > now()
        order by j.created_at
        limit 1
        for update of j skip locked
      `
      if (!row) return undefined
      await transaction`
        update local_runner_jobs
        set status = 'running', claimed_at = now(), updated_at = now()
        where public_id = ${row.public_id}
          and user_id = ${this.userId}
          and runner_id = (
            select id from local_runners
            where user_id = ${this.userId}
              and public_id = ${runnerId}
            limit 1
          )
      `
      return toJob(row)
    })
  }

  /**
   * Runner 回传任务结果。
   */
  async complete(
    runnerId: string,
    jobId: string,
    result: LocalRunnerJobResult,
  ) {
    const status = result.ok ? 'succeeded' : 'failed'
    const [row] = await this.sql<Array<{ public_id: string }>>`
      update local_runner_jobs
      set
        status = ${status},
        result = ${jsonb(this.sql, result)},
        error = ${jsonb(this.sql, result.error ?? null)},
        finished_at = now(),
        updated_at = now()
      where user_id = ${this.userId}
        and public_id = ${jobId}
        and status = 'running'
        and runner_id = (
          select id
          from local_runners
          where user_id = ${this.userId}
            and public_id = ${runnerId}
          limit 1
        )
      returning public_id
    `
    if (!row) throw notFound('本机 Runner 任务')
    return { completed: true as const }
  }

  /**
   * 等待任务完成，供 Agent 工具调用同步消费。
   */
  async waitForJob(
    jobId: string,
    timeoutMs: number,
    signal?: AbortSignal,
  ): Promise<LocalRunnerJobResult> {
    const deadline = Date.now() + timeoutMs
    while (Date.now() < deadline) {
      if (signal?.aborted) {
        throw new AppError({
          code: 'LOCAL_RUNNER_CANCELLED',
          message: '本机任务已取消。',
          status: 409,
        })
      }
      const [row] = await this.sql<JobRow[]>`
        select public_id, kind, payload, timeout_ms, expires_at, status,
          result, error
        from local_runner_jobs
        where user_id = ${this.userId}
          and public_id = ${jobId}
        limit 1
      `
      if (!row) throw notFound('本机 Runner 任务')
      if (row.status === 'succeeded' || row.status === 'failed') {
        return row.result ?? {
          ok: row.status === 'succeeded',
          error: row.error ?? undefined,
        }
      }
      if (row.status === 'expired' || new Date(row.expires_at) <= new Date()) {
        return {
          ok: false,
          error: {
            code: 'LOCAL_RUNNER_TIMEOUT',
            message: '本机 Runner 任务超时。',
          },
        }
      }
      await delay(Math.min(250, Math.max(50, deadline - Date.now())), signal)
    }
    return {
      ok: false,
      error: {
        code: 'LOCAL_RUNNER_TIMEOUT',
        message: '等待本机 Runner 返回结果超时。',
      },
    }
  }

  private async runnerRows() {
    return this.sql<RunnerRow[]>`
      select id, public_id, name, status, os, arch, version, capabilities,
        last_seen_at, created_at
      from local_runners
      where user_id = ${this.userId}
      order by created_at desc
      limit 1
    `
  }
}

function toRunnerSummary(row: RunnerRow): LocalRunnerSummary {
  const capabilities = normalizeCapabilities(row.capabilities)
  return {
    runnerId: row.public_id,
    name: row.name,
    status: row.status,
    online: isRunnerOnline(row),
    capabilities,
    lastSeenAt: iso(row.last_seen_at),
    createdAt: iso(row.created_at)!,
  }
}

function toJob(row: JobRow): LocalRunnerJob {
  return {
    id: row.public_id,
    kind: row.kind,
    payload: row.payload,
    timeoutMs: row.timeout_ms,
    expiresAt: iso(row.expires_at)!,
  }
}

function normalizeCapabilities(
  value: Record<string, unknown>,
): LocalRunnerCapabilities {
  return {
    version: typeof value.version === 'string' ? value.version : '',
    os: typeof value.os === 'string' ? value.os : '',
    arch: typeof value.arch === 'string' ? value.arch : '',
    bins: Array.isArray(value.bins)
      ? value.bins.filter((item): item is string => typeof item === 'string')
      : [],
  }
}

function isRunnerOnline(row: RunnerRow) {
  return row.status === 'active'
    && row.last_seen_at !== null
    && Date.now() - new Date(row.last_seen_at).getTime()
      <= RUNNER_ONLINE_WINDOW_MS
}

function normalizePairingCode(value: string) {
  return value.replace(/[^A-Za-z0-9]/g, '').toUpperCase()
}

function formatPairingCode(value: string) {
  return `${value.slice(0, 6)}-${value.slice(6)}`
}

function hashToken(value: string) {
  return createHash('sha256').update(value).digest('hex')
}

function delay(ms: number, signal?: AbortSignal) {
  return new Promise<void>((resolve, reject) => {
    const timer = setTimeout(resolve, Math.max(1, ms))
    signal?.addEventListener('abort', () => {
      clearTimeout(timer)
      reject(new AppError({
        code: 'LOCAL_RUNNER_CANCELLED',
        message: '本机任务已取消。',
        status: 409,
      }))
    }, { once: true })
  })
}
