import { z } from 'zod'

export const WORKER_ROLES = ['workflow', 'agent', 'ingest'] as const
export type WorkerRole = (typeof WORKER_ROLES)[number]

/**
 * 解析逗号分隔的 worker 角色，并拒绝未知角色。
 * @param raw WORKER_ROLES 原始值。
 * @returns 去重后的角色列表。
 */
export function parseWorkerRoles(raw: string): WorkerRole[] {
  const roles = raw
    .split(',')
    .map((role) => role.trim())
    .filter(Boolean)
  if (!roles.length) {
    throw new Error('WORKER_ROLES_INVALID: 至少需要启用一个 worker 角色。')
  }
  const allowed = new Set<string>(WORKER_ROLES)
  const invalid = roles.filter((role) => !allowed.has(role))
  if (invalid.length) {
    throw new Error(
      `WORKER_ROLES_INVALID: 未知角色 ${invalid.join(', ')}。`,
    )
  }
  return [...new Set(roles)] as WorkerRole[]
}

const workerRolesSchema = z
  .string()
  .default('workflow,agent,ingest')
  .transform((value, context) => {
    try {
      return parseWorkerRoles(value)
    } catch (error) {
      context.addIssue({
        code: 'custom',
        message: error instanceof Error ? error.message : String(error),
      })
      return z.NEVER
    }
  })

const DEFAULT_WEB_ORIGINS =
  'http://127.0.0.1:5173,http://127.0.0.1:5174,http://localhost:5173,http://localhost:5174'

/**
 * 解析逗号分隔的前端来源白名单。
 * @param raw WEB_ORIGIN 原始值。
 * @returns 去重并规范化后的来源列表。
 */
export function parseWebOrigins(raw: string): string[] {
  const entries = raw
    .split(',')
    .map((entry) => entry.trim())
    .filter(Boolean)
  if (!entries.length) {
    throw new Error('WEB_ORIGIN_INVALID: 至少需要配置一个前端来源。')
  }
  const origins: string[] = []
  for (const entry of entries) {
    let url: URL
    try {
      url = new URL(entry)
    } catch {
      throw new Error(`WEB_ORIGIN_INVALID: "${entry}" 不是合法的 URL。`)
    }
    if (url.protocol !== 'http:' && url.protocol !== 'https:') {
      throw new Error(`WEB_ORIGIN_INVALID: "${entry}" 只支持 http 或 https。`)
    }
    if (url.pathname !== '/' || url.search || url.hash || url.username || url.password) {
      throw new Error(`WEB_ORIGIN_INVALID: "${entry}" 只能包含协议、主机和端口。`)
    }
    origins.push(url.origin)
  }
  return [...new Set(origins)]
}

const webOriginsSchema = z
  .string()
  .default(DEFAULT_WEB_ORIGINS)
  .transform((value, context) => {
    try {
      return parseWebOrigins(value)
    } catch (error) {
      context.addIssue({
        code: 'custom',
        message: error instanceof Error ? error.message : String(error),
      })
      return z.NEVER
    }
  })

const booleanFlagSchema = z.preprocess(
  (value) => {
    if (typeof value === 'string') {
      const normalized = value.trim().toLowerCase()
      if (!normalized) return undefined
      if (['true', '1', 'yes', 'on'].includes(normalized)) return true
      if (['false', '0', 'no', 'off'].includes(normalized)) return false
    }
    return value
  },
  z.boolean().default(false),
)

const environmentSchema = z.object({
  DATABASE_URL: z.string().min(1),
  API_HOST: z.string().min(1).default('127.0.0.1'),
  API_PORT: z.coerce.number().int().positive().default(8787),
  DEFAULT_USER_ID: z.string().uuid(),
  ENCRYPTION_KEY: z.string().min(16),
  SESSION_SECRET: z.preprocess(
    (value) => (value === '' ? undefined : value),
    z.string().min(16).optional(),
  ),
  WEB_ORIGIN: webOriginsSchema,
  MCP_ALLOW_UNAUTHENTICATED: booleanFlagSchema,
  QUEUE_MODE: z.enum(['database', 'redis']).default('database'),
  WORKER_POLL_INTERVAL_MS: z.coerce.number().int().min(50).default(350),
  WORKER_MAX_POLL_INTERVAL_MS: z.coerce
    .number()
    .int()
    .min(50)
    .default(5_000),
  WORKER_POLL_JITTER_RATIO: z.coerce
    .number()
    .min(0)
    .max(1)
    .default(0.2),
  WORKER_HEARTBEAT_INTERVAL_MS: z.coerce
    .number()
    .int()
    .min(100)
    .default(5_000),
  WORKER_DRAFT_FLUSH_INTERVAL_MS: z.coerce
    .number()
    .int()
    .min(0)
    .default(300),
  WORKER_DATABASE_POOL_MAX: z.coerce
    .number()
    .int()
    .min(1)
    .default(24),
  WORKER_EXECUTION_CACHE_MAX: z.coerce
    .number()
    .int()
    .min(1)
    .default(256),
  WORKER_ROLES: workerRolesSchema,
  WORKER_WORKFLOW_CONCURRENCY: z.coerce.number().int().min(1).default(2),
  WORKER_AGENT_CONCURRENCY: z.coerce.number().int().min(1).default(8),
  WORKER_INGEST_CONCURRENCY: z.coerce.number().int().min(1).default(2),
})

export type ServerEnvironment = z.infer<typeof environmentSchema>

/**
 * 读取并校验服务启动所需环境变量。
 * @param source 环境变量来源，默认读取当前进程。
 * @returns 通过 Zod 校验的配置。
 */
export function loadEnvironment(source: NodeJS.ProcessEnv = process.env): ServerEnvironment {
  return environmentSchema.parse(source)
}
