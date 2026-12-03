import { z } from 'zod'
import { AppError } from './errors'

/** 单个 Agent 最多挂载的技能数量。 */
export const MAX_AGENT_SKILLS = 5

/** P1 隔离 Runner 支持的 Python 版本。 */
export const SKILL_RUNNER_PYTHON = '3.11'

/** P0/P1 允许在预置镜像中使用的依赖。 */
export const SKILL_ALLOWED_DEPENDENCIES = [
  'requests',
  'pydantic',
  'numpy',
] as const

export type SkillType = 'prompt' | 'tool' | 'code' | 'script' | 'hybrid'
export type SkillAuditStatus = 'pass' | 'warn' | 'fail' | 'unknown'
export type SkillRiskLevel = 'none' | 'low' | 'medium' | 'high' | 'critical'

export interface SkillAuditFinding {
  code: string
  level: 'info' | 'warn' | 'fail'
  message: string
}

export interface SkillAuditSummary {
  status: SkillAuditStatus
  riskLevel: SkillRiskLevel
  summary: string
  findings: SkillAuditFinding[]
  auditedAt?: string
}

export const skillScriptDeclarationSchema = z.object({
  id: z.string().trim().min(1).max(120),
  path: z.string().trim().min(1).max(300),
  description: z.string().max(2000).default(''),
  argsSchema: z.record(z.string(), z.unknown()).optional(),
  networkDomains: z.array(z.string().trim().min(1).max(200)).max(20).default([]),
  requires: z.array(z.string().trim().min(1).max(80)).max(20).default([]),
  timeoutMs: z.number().int().min(1000).max(600_000).optional(),
})

export type SkillScriptDeclaration = z.infer<typeof skillScriptDeclarationSchema>

export interface SkillFileEntry {
  path: string
  size: number
  sha256: string
  text?: string
  binary?: boolean
}

export interface SkillRuntimeInstall {
  id: string
  kind: 'uv'
  package: string
  bins: string[]
  label?: string
}

export interface SkillRuntimeRequirement {
  bins: string[]
  installs: SkillRuntimeInstall[]
}

export interface SkillCatalogEntry {
  id: string
  name: string
  source: string
  slug: string
  publisher: string
  summary: string
  type: SkillType
  visibility: 'official' | 'verified' | 'community'
  version: string
  status: 'available' | 'installed' | 'disabled'
  contentHash?: string
  official: boolean
  installCount: number
  repoStars?: number
  firstSeenAt?: string
  license?: string
  runtime?: SkillRuntimeRequirement
  audit: SkillAuditSummary
  installed?: {
    installId: string
    enabled: boolean
    version: string
    updateAvailable?: boolean
  }
}

export interface SkillDetail extends SkillCatalogEntry {
  sourceUrl?: string
  sourceSubdir?: string
  readme?: string
  files: SkillFileEntry[]
  scripts: SkillScriptDeclaration[]
  versions: Array<{
    version: string
    commit: string
    contentHash: string
    createdAt: string
  }>
  audits: SkillAuditSummary[]
  related: Array<{
    id: string
    name: string
    summary: string
  }>
}

export interface SkillPreviewSkill {
  skillId: string
  slug: string
  name: string
  description: string
  version: string
  license: string
  path: string
  contentHash: string
  body: string
  type: SkillType
  files: SkillFileEntry[]
  scripts: SkillScriptDeclaration[]
  runtime?: SkillRuntimeRequirement
  audit: SkillAuditSummary
}

export interface SkillImportPreview {
  previewId: string
  source: string
  sourceUrl: string
  commit: string
  ref?: string
  sourceSubdir?: string
  expiresAt: string
  skills: SkillPreviewSkill[]
}

export interface SkillCatalogPage {
  items: SkillCatalogEntry[]
  total: number
  page: number
  pageSize: number
  facets: {
    sources: Array<{
      value: string
      count: number
    }>
  }
}

export interface SkillInstallPlan {
  planId: string
  expiresAt: string
  canInstall: boolean
  blockers: string[]
  skills: Array<{
    skillId: string
    name: string
    version: string
    contentHash: string
    auditStatus: SkillAuditStatus
    auditSummary: string
  }>
}

export interface SkillInstallSummary {
  installId: string
  skillId: string
  name: string
  description: string
  source: string
  slug: string
  type: SkillType
  version: string
  contentHash: string
  enabled: boolean
  audit: SkillAuditSummary
  runtime?: SkillRuntimeRequirement
  runtimeStatus?: {
    status:
      | 'prompt_only'
      | 'ready'
      | 'runner_offline'
      | 'missing_bin'
      | 'grant_required'
      | 'unsupported'
    missingBins: string[]
    runnerOnline: boolean
    runnerId?: string
    grantId?: string
  }
  mountCount: number
  cleanupRequired?: boolean
  installedAt: string
  updatedAt: string
}

export interface SkillMountSummary {
  id: string
  installId: string
  skillName: string
  agentId: string
  agentName: string
  createdAt: string
}

export interface AgentSkillConfig {
  installId: string
  versionId?: string
  contentHash?: string
  description?: string
}

export const agentSkillSchema = z.object({
  installId: z.string().trim().min(1).max(200),
  versionId: z.string().trim().min(1).max(200).optional(),
  contentHash: z.string().trim().min(1).max(128).optional(),
  description: z.string().max(2000).optional(),
})

export const skillSourceInputSchema = z.object({
  sourceUrl: z.string().trim().min(1).max(500),
  ref: z.string().trim().max(200).optional(),
})

export const skillInstallPlanInputSchema = z.object({
  previewId: z.string().trim().min(1).max(120),
  skillIds: z.array(z.string().trim().min(1).max(400)).min(1).max(20),
})

export const skillInstallInputSchema = z.object({
  planId: z.string().trim().min(1).max(120),
  idempotencyKey: z.string().trim().min(1).max(200).optional(),
  highRiskConfirmed: z.boolean().optional().default(false),
  confirmationReason: z.string().trim().max(1000).optional(),
})

export const skillInstallUpdateSchema = z.object({
  enabled: z.boolean(),
})

export const skillMountInputSchema = z.object({
  installId: z.string().trim().min(1).max(120),
  agentId: z.string().trim().min(1).max(200),
})

export const skillUpgradePlanInputSchema = z.object({
  previewId: z.string().trim().min(1).max(120),
})

export interface SkillSourceLocation {
  owner: string
  repo: string
  ref?: string
  subdir?: string
  skillSlug?: string
  source: string
  sourceUrl: string
}

const OWNER_REPO = /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/

/**
 * 解析 GitHub 简写、仓库链接、tree 链接或 skills.sh 技能页链接。
 *
 * @param input 用户粘贴的来源。
 * @param ref 可选 ref，优先于链接中的 ref。
 * @returns 固定后的来源信息。
 */
export function parseSkillSource(
  input: string,
  ref?: string,
): SkillSourceLocation {
  const value = input.trim()
  if (!value) {
    throw invalidSource('请输入 GitHub 仓库或技能页链接。')
  }

  if (OWNER_REPO.test(value)) {
    const [owner, repo] = value.split('/')
    return {
      owner,
      repo,
      ref: emptyToUndefined(ref),
      source: `${owner}/${repo}`,
      sourceUrl: `https://github.com/${owner}/${repo}`,
    }
  }

  let url: URL
  try {
    url = new URL(value)
  } catch {
    throw invalidSource('无法识别的技能来源，请粘贴 GitHub 或 skills.sh 链接。')
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') {
    throw invalidSource('技能来源只支持 HTTP(S) 链接。')
  }
  const segments = url.pathname
    .split('/')
    .map((segment) => decodeURIComponent(segment))
    .filter(Boolean)

  const hostname = url.hostname.replace(/^www\./, '').toLowerCase()

  if (hostname === 'skills.sh') {
    if (segments.length < 3) {
      throw invalidSource('skills.sh 链接应包含 owner/repo/skill 三段。')
    }
    const [owner, repo, skillSlug] = segments
    return {
      owner,
      repo,
      skillSlug,
      ref: emptyToUndefined(ref),
      source: `${owner}/${repo}`,
      sourceUrl: `https://skills.sh/${owner}/${repo}/${skillSlug}`,
    }
  }

  if (hostname !== 'github.com') {
    throw invalidSource('首版只支持 GitHub 仓库和 skills.sh 技能页。')
  }
  if (segments.length < 2) {
    throw invalidSource('GitHub 链接应包含 owner/repo。')
  }
  const [owner, repo] = segments
  let resolvedRef = emptyToUndefined(ref)
  let subdir: string | undefined
  if (segments[2] === 'tree' && segments.length >= 4) {
    resolvedRef = resolvedRef ?? segments[3]
    subdir = segments.slice(4).join('/') || undefined
  }
  return {
    owner,
    repo: repo.replace(/\.git$/, ''),
    ref: resolvedRef,
    subdir,
    source: `${owner}/${repo.replace(/\.git$/, '')}`,
    sourceUrl: `https://github.com/${owner}/${repo.replace(/\.git$/, '')}`,
  }
}

/**
 * 生成稳定的技能标识。
 *
 * @param source owner/repo。
 * @param slug 技能目录或 frontmatter 中的 slug。
 * @returns `owner/repo/slug`。
 */
export function skillIdentity(source: string, slug: string) {
  return `${source}/${slug}`
}

/**
 * 把 frontmatter 中的名称收敛为文件系统友好的 slug。
 *
 * @param value 名称。
 * @returns 小写 slug。
 */
export function slugifySkillName(value: string) {
  return value
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9._-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80)
}

/**
 * 计算对外展示版本；缺失声明版本时回退到短 commit。
 *
 * @param declared frontmatter version。
 * @param commit 完整 commit SHA。
 * @returns 展示版本。
 */
export function skillDisplayVersion(declared: unknown, commit: string) {
  if (typeof declared === 'string' && declared.trim()) {
    return declared.trim().slice(0, 60)
  }
  return commit.slice(0, 7)
}

/**
 * 判断技能是否包含脚本执行能力。
 *
 * @param scripts 脚本声明。
 * @returns 目录展示类型。
 */
export function skillTypeFor(scripts: SkillScriptDeclaration[]) {
  return scripts.length ? 'script' : 'prompt'
}

function emptyToUndefined(value: string | undefined) {
  const trimmed = value?.trim()
  return trimmed ? trimmed : undefined
}

function invalidSource(message: string) {
  return new AppError({
    code: 'SKILL_SOURCE_INVALID',
    message,
    status: 422,
  })
}
