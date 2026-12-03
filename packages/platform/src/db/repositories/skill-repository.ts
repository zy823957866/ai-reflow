import { createHash } from 'node:crypto'
import {
  AppError,
  type SkillAuditStatus,
  type SkillAuditSummary,
  type SkillCatalogPage,
  type SkillCatalogEntry,
  type SkillDetail,
  type SkillFileEntry,
  type SkillImportPreview,
  type SkillInstallPlan,
  type SkillInstallSummary,
  type SkillMountSummary,
  type SkillPreviewSkill,
  type SkillScriptDeclaration,
  type SkillType,
} from '@ai-reflow/core'
import type { DatabaseClient } from '../client'
import type { ObjectStorage } from '../../storage/object-storage'
import {
  computedSkillHash,
} from '../../skills/content-hash'
import { deriveSkillRuntimeRequirement } from '../../skills/runtime-requirements'
import {
  stripArchiveRoot,
  unzipSkillArchive,
  zipSkillFiles,
} from '../../skills/package'
import { iso } from './dto'
import {
  jsonb,
  notFound,
  publicId,
  type Transaction,
} from './helpers'
import {
  consumeOperationPlan,
  createOperationPlan,
} from './operation-plan-repository'
import { LocalRunnerRepository } from './local-runner-repository'

const PREVIEW_TTL_MS = 30 * 60 * 1000
const PLAN_TTL_MS = 5 * 60 * 1000

interface SkillRow {
  id: string
  name: string
  publisher: string
  summary: string
  type: SkillType
  visibility: SkillCatalogEntry['visibility']
  metadata: Record<string, unknown>
  source: string | null
  slug: string | null
  owner_user_id: string | null
  repo_stars: number
  first_seen_at: Date
  install_count: number
  official: boolean
  source_url: string | null
  source_subdir: string | null
  license: string
  version_id: string | null
  version: string | null
  content_hash: string | null
  manifest: Record<string, unknown> | null
  install_public_id: string | null
  install_enabled: boolean | null
  install_version: string | null
}

interface VersionRow {
  id: string
  version: string
  commit_sha: string
  content_hash: string
  manifest: Record<string, unknown>
  file_list: SkillFileEntry[]
  scripts: SkillScriptDeclaration[]
  license: string
  tarball_key: string
  created_at: Date
}

interface InstallRow {
  id: string
  public_id: string
  skill_id: string
  version: string
  previous_version: string | null
  version_id: string | null
  enabled: boolean
  status: string
  manifest_snapshot: Record<string, unknown>
  created_at: Date
  updated_at: Date
  skill_name: string
  skill_source: string | null
  skill_slug: string | null
  skill_type: SkillType
  content_hash: string | null
  audit_status: SkillAuditStatus | null
  audit_risk: string | null
  audit_summary: string | null
  audit_findings: unknown
  audit_at: Date | null
  mount_count: number
}

interface PreviewRow {
  id: string
  public_id: string
  user_id: string
  source: string
  source_url: string
  ref: string | null
  commit_sha: string
  storage_key: string
  archive_key: string
  skill_count: number
  expires_at: Date
  consumed_at: Date | null
}

interface InstallPlanItem {
  skillId: string
  slug: string
  name: string
  version: string
  contentHash: string
  path: string
  audit: SkillAuditSummary
}

interface InstallPlanPayload {
  previewId: string
  source: string
  commit: string
  items: InstallPlanItem[]
}

interface UpgradePlanPayload extends InstallPlanPayload {
  installId: string
  previousVersion: string
}

interface PreviewArtifact {
  source: string
  sourceUrl: string
  commit: string
  ref?: string
  sourceSubdir?: string
  ownerUserId?: string
  repository?: {
    stars: number
    license: string
    official: boolean
  }
  skills: SkillPreviewSkill[]
}

/**
 * 技能目录、导入预览、安装生命周期与 Agent 挂载仓库。
 */
export class SkillRepository {
  constructor(
    private readonly sql: DatabaseClient,
    private readonly userId: string,
    private readonly storage: ObjectStorage,
  ) {}

  /**
   * 查询当前用户可见的技能目录。
   *
   * @param query 搜索、类型、来源、审计与排序条件。
   * @returns 技能卡片 DTO 列表。
   */
  async listCatalog(query: {
    q?: string
    type?: string
    source?: string
    visibility?: string
    official?: boolean
    audit?: string
    sort?: 'name' | 'installs' | 'updated'
    page?: number
    pageSize?: number
  } = {}) {
    const rows = await this.skillRows()
    const audits = await this.auditMap(rows.map((row) => row.id))
    const allEntries = rows.map((row) => this.toCatalogEntry(row, audits.get(row.id)))
    const sourceCounts = new Map<string, number>()
    for (const entry of allEntries) {
      sourceCounts.set(entry.source, (sourceCounts.get(entry.source) ?? 0) + 1)
    }
    const facets = {
      sources: [...sourceCounts.entries()]
        .map(([value, count]) => ({ value, count }))
        .sort((left, right) =>
          right.count - left.count
          || left.value.localeCompare(right.value, 'zh-CN'),
        ),
    }
    let entries = [...allEntries]
    const keyword = query.q?.trim().toLowerCase()
    if (keyword) {
      entries = entries.filter((entry) =>
        [
          entry.id,
          entry.name,
          entry.summary,
          entry.publisher,
          entry.source,
        ].some((value) => value.toLowerCase().includes(keyword)),
      )
    }
    if (query.type && query.type !== 'all') {
      entries = entries.filter((entry) => entry.type === query.type)
    }
    if (query.source && query.source !== 'all') {
      entries = entries.filter((entry) => entry.source === query.source)
    }
    if (query.visibility && query.visibility !== 'all') {
      entries = entries.filter((entry) => entry.visibility === query.visibility)
    }
    if (query.official) {
      entries = entries.filter((entry) => entry.official)
    }
    if (query.audit && query.audit !== 'all') {
      entries = entries.filter((entry) => entry.audit.status === query.audit)
    }
    const sorted = entries.sort((left, right) => {
      if (query.sort === 'installs') {
        return right.installCount - left.installCount
          || left.name.localeCompare(right.name, 'zh-CN')
      }
      if (query.sort === 'updated') {
        return (right.firstSeenAt ?? '').localeCompare(left.firstSeenAt ?? '')
          || left.name.localeCompare(right.name, 'zh-CN')
      }
      return left.name.localeCompare(right.name, 'zh-CN')
    })
    const pageSize = Math.min(60, Math.max(1, query.pageSize ?? 24))
    const page = Math.max(1, query.page ?? 1)
    return {
      items: sorted.slice((page - 1) * pageSize, page * pageSize),
      total: sorted.length,
      page,
      pageSize,
      facets,
    } satisfies SkillCatalogPage
  }

  /**
   * 查询单个技能详情与文件快照。
   *
   * @param skillId 技能 ID。
   * @returns 详情 DTO。
   */
  async detail(skillId: string) {
    const [row] = await this.sql<SkillRow[]>`
      select ${this.skillSelect()}
      from skills s
      left join lateral (
        select id, version, content_hash, manifest
        from skill_versions
        where skill_id = s.id
        order by created_at desc
        limit 1
      ) v on true
      left join lateral (
        select public_id, enabled, version
        from skill_installs
        where user_id = ${this.userId}
          and skill_id = s.id
          and uninstalled_at is null
        limit 1
      ) si on true
      where s.id = ${skillId}
        and (
          s.owner_user_id is null
          or (
            s.owner_user_id = ${this.userId}
            and exists (
              select 1 from skill_installs active_install
              where active_install.user_id = ${this.userId}
                and active_install.skill_id = s.id
                and active_install.uninstalled_at is null
            )
          )
        )
      limit 1
    `
    if (!row) throw notFound('技能')

    const versions = await this.sql<VersionRow[]>`
      select id, version, commit_sha, content_hash, manifest, file_list,
        scripts, license, tarball_key, created_at
      from skill_versions
      where skill_id = ${skillId}
      order by created_at desc
    `
    const audits = await this.auditRows(skillId)
    const related = await this.sql<Array<{
      id: string
      name: string
      summary: string
    }>>`
      select id, name, summary
      from skills
      where source = ${row.source}
        and id <> ${skillId}
        and (
          owner_user_id is null
          or (
            owner_user_id = ${this.userId}
            and exists (
              select 1 from skill_installs related_install
              where related_install.user_id = ${this.userId}
                and related_install.skill_id = skills.id
                and related_install.uninstalled_at is null
            )
          )
        )
      order by install_count desc, name
      limit 6
    `
    const latest = versions[0]
    const manifest = latest?.manifest ?? row.manifest ?? {}
    const entry = this.toCatalogEntry(row, audits[0])
    return {
      ...entry,
      sourceUrl: row.source_url ?? undefined,
      sourceSubdir: row.source_subdir ?? undefined,
      readme: typeof manifest.body === 'string' ? manifest.body : '',
      files: latest?.file_list ?? [],
      scripts: latest?.scripts ?? [],
      contentHash: latest?.content_hash,
      versions: versions.map((version) => ({
        version: version.version,
        commit: version.commit_sha,
        contentHash: version.content_hash,
        createdAt: iso(version.created_at)!,
      })),
      audits,
      related,
    } satisfies SkillDetail
  }

  /**
   * 保存导入预览元数据与对象存储快照。
   *
   * @param input 解析后的预览与存储 key。
   * @returns 预览 DTO。
   */
  async createPreview(input: {
    source: string
    sourceUrl: string
    ref?: string
    commit: string
    sourceSubdir?: string
    repository?: {
      stars: number
      license: string
      official: boolean
    }
    archiveKey: string
    archiveBytes: Uint8Array
    artifact: PreviewArtifact
  }): Promise<SkillImportPreview> {
    const previewId = publicId('skp')
    const storageKey = `skill-previews/${previewId}/preview.json`
    const expiresAt = new Date(Date.now() + PREVIEW_TTL_MS)
    await this.storage.put({
      key: input.archiveKey,
      bytes: input.archiveBytes,
      contentType: 'application/zip',
    })
    await this.storage.put({
      key: storageKey,
      bytes: new TextEncoder().encode(JSON.stringify(input.artifact)),
      contentType: 'application/json',
    })
    await this.sql`
      insert into skill_import_previews (
        public_id, user_id, source, source_url, ref, commit_sha,
        storage_key, archive_key, skill_count, expires_at
      )
      values (
        ${previewId}, ${this.userId}, ${input.source}, ${input.sourceUrl},
        ${input.ref ?? null}, ${input.commit}, ${storageKey},
        ${input.archiveKey}, ${input.artifact.skills.length},
        ${expiresAt.toISOString()}
      )
    `
    return {
      previewId,
      source: input.source,
      sourceUrl: input.sourceUrl,
      commit: input.commit,
      ref: input.ref,
      sourceSubdir: input.sourceSubdir,
      expiresAt: iso(expiresAt)!,
      skills: input.artifact.skills,
    }
  }

  /**
   * 基于预览创建安装计划。
   *
   * @param previewId 预览 ID。
   * @param skillIds 选中的技能 ID。
   * @returns 计划 DTO。
   */
  async createInstallPlan(
    previewId: string,
    skillIds: string[],
  ): Promise<SkillInstallPlan> {
    const { preview, artifact } = await this.readPreview(previewId)
    const selected = artifact.skills.filter((skill) =>
      skillIds.includes(skill.skillId),
    )
    if (selected.length !== skillIds.length) {
      throw new AppError({
        code: 'SKILL_PREVIEW_SELECTION_MISMATCH',
        message: '安装计划包含预览中不存在的技能，请重新预览。',
        status: 422,
      })
    }
    const installed = await this.sql<Array<{ skill_id: string }>>`
      select skill_id from skill_installs
      where user_id = ${this.userId}
        and uninstalled_at is null
        and skill_id in ${this.sql(skillIds)}
    `
    const installedIds = new Set(installed.map((row) => row.skill_id))
    const blockers = selected
      .filter((skill) => installedIds.has(skill.skillId))
      .map((skill) => `${skill.name} 已安装，请先卸载或直接升级。`)
    const payload: InstallPlanPayload = {
      previewId,
      source: preview.source,
      commit: preview.commit_sha,
      items: selected.map((skill) => ({
        skillId: skill.skillId,
        slug: skill.slug,
        name: skill.name,
        version: skill.version,
        contentHash: skill.contentHash,
        path: skill.path,
        audit: skill.audit,
      })),
    }
    const plan = await createOperationPlan(
      this.sql,
      this.userId,
      'skill_install',
      payload as unknown as Record<string, unknown>,
      PLAN_TTL_MS,
    )
    return {
      planId: plan.planId,
      expiresAt: plan.expiresAt,
      canInstall: blockers.length === 0,
      blockers,
      skills: selected.map((skill) => ({
        skillId: skill.skillId,
        name: skill.name,
        version: skill.version,
        contentHash: skill.contentHash,
        auditStatus: skill.audit.status,
        auditSummary: skill.audit.summary,
      })),
    }
  }

  /**
   * 按一次性计划安装一个或多个技能。
   *
   * @param input 计划、幂等键与高风险确认。
   * @returns 安装记录列表。
   */
  async install(input: {
    planId: string
    idempotencyKey?: string
    highRiskConfirmed?: boolean
    confirmationReason?: string
  }) {
    const result = await this.sql.begin(async (transaction) => {
      const idempotencyKey = input.idempotencyKey ?? `plan:${input.planId}`
      const previous = await this.readIdempotency(
        transaction,
        'skill-install',
        idempotencyKey,
      )
      if (previous) return previous as { installIds: string[] }
      const payload = await consumeOperationPlan(
        transaction,
        this.userId,
        'skill_install',
        input.planId,
      ) as unknown as InstallPlanPayload
      const installIds = await this.applyInstallItems(
        transaction,
        payload,
        input.highRiskConfirmed === true,
        input.confirmationReason,
        'install',
      )
      await this.writeIdempotency(
        transaction,
        'skill-install',
        idempotencyKey,
        { installIds },
      )
      return { installIds }
    })
    return this.installsByIds(result.installIds)
  }

  /**
   * 查询当前用户的安装记录。
   *
   * @returns 安装 DTO 列表。
   */
  async listInstalls() {
    const rows = await this.installRows()
    return this.withRuntimeStatus(rows.map(toInstallSummary))
  }

  /**
   * 读取安装详情。
   *
   * @param installId 外部安装 ID。
   * @returns 安装 DTO。
   */
  async getInstall(installId: string) {
    const [row] = await this.installRows(installId)
    if (!row) throw notFound('技能安装')
    const [install] = await this.withRuntimeStatus([toInstallSummary(row)])
    return install!
  }

  /**
   * 更新安装启停状态。
   *
   * @param installId 外部安装 ID。
   * @param enabled 是否启用。
   * @returns 更新后的安装 DTO。
   */
  async updateInstall(installId: string, input: { enabled: boolean }) {
    await this.sql.begin(async (transaction) => {
      const install = await this.requireInstall(installId, transaction)
      await transaction`
        update skill_installs
        set
          enabled = ${input.enabled},
          status = ${input.enabled ? 'active' : 'disabled'},
          updated_at = now()
        where user_id = ${this.userId}
          and id = ${install.id}
      `
      await this.appendAudit(transaction, {
        installId: install.id,
        skillId: install.skill_id,
        action: input.enabled ? 'enable' : 'disable',
        metadata: { enabled: input.enabled },
      })
    })
    return this.getInstall(installId)
  }

  /**
   * 软卸载技能；存在 Agent 挂载时拒绝。
   *
   * @param installId 外部安装 ID。
   * @returns 卸载确认。
   */
  async uninstall(installId: string) {
    return this.sql.begin(async (transaction) => {
      const install = await this.requireInstall(installId, transaction)
      const [mount] = await transaction<Array<{ count: number }>>`
        select count(*)::int as count
        from skill_mounts
        where user_id = ${this.userId}
          and skill_install_id = ${install.id}
      `
      if ((mount?.count ?? 0) > 0) {
        throw new AppError({
          code: 'SKILL_IN_USE',
          message: '技能仍挂载在 Agent 上，请先解除挂载。',
          status: 409,
          details: { mounts: mount.count },
        })
      }
      await transaction`
        update skill_installs
        set
          uninstalled_at = now(),
          enabled = false,
          status = 'disabled',
          updated_at = now()
        where user_id = ${this.userId}
          and id = ${install.id}
      `
      await this.appendAudit(transaction, {
        installId: install.id,
        skillId: install.skill_id,
        action: 'uninstall',
        metadata: { historyPreserved: true },
      })
      return { deleted: true as const }
    })
  }

  /**
   * 从当前用户的技能目录删除技能；已安装时先卸载。
   *
   * @param skillId 技能 ID。
   * @returns 删除确认。
   */
  async dismissCatalogSkill(skillId: string) {
    const [skill] = await this.sql<Array<{ id: string }>>`
      select id
      from skills
      where id = ${skillId}
        and (owner_user_id is null or owner_user_id = ${this.userId})
      limit 1
    `
    if (!skill) throw notFound('技能')
    const [install] = await this.sql<Array<{ public_id: string }>>`
      select public_id
      from skill_installs
      where user_id = ${this.userId}
        and skill_id = ${skillId}
        and uninstalled_at is null
      limit 1
    `
    if (install) await this.uninstall(install.public_id)
    await this.sql`
      insert into skill_catalog_dismissals (user_id, skill_id)
      values (${this.userId}, ${skillId})
      on conflict (user_id, skill_id) do update
      set dismissed_at = now()
    `
    return { deleted: true as const }
  }

  /**
   * 查询安装生命周期审计。
   *
   * @param installId 外部安装 ID。
   * @returns 审计事件。
   */
  async installAudits(installId: string) {
    const install = await this.requireInstall(installId, this.sql)
    const rows = await this.sql<Array<{
      action: string
      metadata: Record<string, unknown>
      created_at: Date
    }>>`
      select action, metadata, created_at
      from skill_install_audits
      where user_id = ${this.userId}
        and install_id = ${install.id}
      order by created_at desc
      limit 100
    `
    return rows.map((row) => ({
      action: row.action,
      metadata: row.metadata,
      at: iso(row.created_at)!,
    }))
  }

  /**
   * 读取安装技能中的文本文件。
   *
   * @param installId 外部安装 ID。
   * @param path 技能目录内相对路径。
   * @returns 文件文本。
   */
  async fileText(installId: string, path: string) {
    const [row] = await this.sql<Array<{
      tarball_key: string
      content_hash: string
      manifest: Record<string, unknown>
    }>>`
      select v.tarball_key, v.content_hash, v.manifest
      from skill_installs si
      join skill_versions v on v.id = si.version_id
      where si.user_id = ${this.userId}
        and si.public_id = ${installId}
        and si.uninstalled_at is null
      limit 1
    `
    if (!row) throw notFound('技能安装')
    if (!row.tarball_key) throw notFound('技能文件')
    const files = stripArchiveRoot(
      unzipSkillArchive(await this.storage.get(row.tarball_key)),
    )
    const file = files[path]
    if (!file) throw notFound('技能文件')
    if (file.includes(0)) {
      throw new AppError({
        code: 'SKILL_FILE_BINARY',
        message: '该文件不是文本文件，无法在线预览。',
        status: 415,
      })
    }
    return {
      path,
      content: new TextDecoder().decode(file),
      contentHash: row.content_hash,
    }
  }

  /**
   * 解析 Agent 挂载技能，返回适合注入系统指令的内容。
   *
   * @param installIds 外部安装 ID。
   * @returns 技能指令块；任一技能不可用时 fail closed。
   */
  async agentSkillInstructions(installIds: string[]) {
    if (!installIds.length) return []
    const rows = await this.sql<Array<{
      public_id: string
      enabled: boolean
      version: string
      content_hash: string
      manifest: Record<string, unknown>
    }>>`
      select si.public_id, si.enabled, v.version, v.content_hash, v.manifest
      from skill_installs si
      join skill_versions v on v.id = si.version_id
      where si.user_id = ${this.userId}
        and si.uninstalled_at is null
        and si.public_id in ${this.sql(installIds)}
    `
    const byId = new Map(rows.map((row) => [row.public_id, row]))
    return installIds.map((installId) => {
      const row = byId.get(installId)
      if (!row || !row.enabled) {
        throw new AppError({
          code: 'SKILL_NOT_AVAILABLE',
          message: `技能 ${installId} 不可用或已停用。`,
          status: 409,
        })
      }
      const body = typeof row.manifest.body === 'string'
        ? row.manifest.body
        : ''
      return {
        installId,
        name: String(row.manifest.name ?? installId),
        version: row.version,
        contentHash: row.content_hash,
        body: body.slice(0, 20_000),
      }
    })
  }

  /**
   * 解析工作流节点使用的技能版本。
   *
   * 指定 contentHash 时按不可变版本解析，卸载安装后仍可运行已发布工作流。
   *
   * @param input 安装 ID、技能 ID 与可选内容哈希。
   * @returns 运行时技能内容。
   */
  async runtimeSkill(input: {
    installId?: string
    skillId?: string
    contentHash?: string
  }) {
    if (input.skillId && input.contentHash) {
      const [row] = await this.sql<Array<{
        skill_id: string
        version: string
        content_hash: string
        manifest: Record<string, unknown>
        scripts: SkillScriptDeclaration[]
      }>>`
        select v.skill_id, v.version, v.content_hash, v.manifest, v.scripts
        from skill_versions v
        join skills s on s.id = v.skill_id
        where v.skill_id = ${input.skillId}
          and v.content_hash = ${input.contentHash}
          and (s.owner_user_id is null or s.owner_user_id = ${this.userId})
        limit 1
      `
      if (!row) throw notFound('技能版本')
      return toRuntimeSkill(row)
    }
    if (!input.installId) {
      throw new AppError({
        code: 'SKILL_CONFIG_INVALID',
        message: '技能节点缺少 installId 或固定版本哈希。',
        status: 422,
      })
    }
    const [row] = await this.sql<Array<{
      skill_id: string
      version: string
      content_hash: string
      manifest: Record<string, unknown>
      scripts: SkillScriptDeclaration[]
    }>>`
      select v.skill_id, v.version, v.content_hash, v.manifest, v.scripts
      from skill_installs si
      join skill_versions v on v.id = si.version_id
      where si.user_id = ${this.userId}
        and si.uninstalled_at is null
        and si.enabled = true
        and si.public_id = ${input.installId}
        ${input.contentHash
          ? this.sql`and v.content_hash = ${input.contentHash}`
          : this.sql``}
      limit 1
    `
    if (!row) {
      throw new AppError({
        code: 'SKILL_NOT_AVAILABLE',
        message: `技能 ${input.installId} 不可用或已停用。`,
        status: 409,
      })
    }
    return toRuntimeSkill(row)
  }

  /**
   * 把技能挂载到 Agent。
   *
   * @param installId 外部安装 ID。
   * @param agentId 外部 Agent ID。
   * @returns 挂载 DTO。
   */
  async mountToAgent(installId: string, agentId: string) {
    return this.sql.begin(async (transaction) => {
      const install = await this.requireInstall(installId, transaction)
      if (!install.enabled) {
        throw new AppError({
          code: 'SKILL_DISABLED',
          message: '技能未启用，不能挂载。',
          status: 409,
        })
      }
      const [agent] = await transaction<Array<{ id: string; name: string }>>`
        select id, name from agents
        where user_id = ${this.userId}
          and public_id = ${agentId}
          and status = 'active'
        limit 1
      `
      if (!agent) throw notFound('Agent')
      const [count] = await transaction<Array<{ count: number }>>`
        select count(*)::int as count
        from skill_mounts
        where user_id = ${this.userId}
          and agent_id = ${agent.id}
      `
      if ((count?.count ?? 0) >= 5) {
        throw new AppError({
          code: 'SKILL_MOUNT_LIMIT',
          message: '单个 Agent 最多挂载 5 个技能。',
          status: 422,
        })
      }
      const [created] = await transaction<Array<{ id: string }>>`
        insert into skill_mounts (
          user_id, skill_install_id, target_kind, agent_id
        )
        values (${this.userId}, ${install.id}, 'agent', ${agent.id})
        on conflict (skill_install_id, agent_id)
          where agent_id is not null
        do update set target_kind = 'agent'
        returning id
      `
      await this.appendAudit(transaction, {
        installId: install.id,
        skillId: install.skill_id,
        action: 'mount_agent',
        metadata: { agentId, agentName: agent.name },
      })
      return {
        id: created.id,
        installId,
        agentId,
        agentName: agent.name,
      }
    })
  }

  /**
   * 解除挂载。
   *
   * @param mountId 挂载 ID。
   * @returns 删除确认。
   */
  async unmount(mountId: string) {
    return this.sql.begin(async (transaction) => {
      const [mount] = await transaction<Array<{
        id: string
        skill_install_id: string
        agent_id: string | null
      }>>`
        select id, skill_install_id, agent_id
        from skill_mounts
        where user_id = ${this.userId}
          and id = ${mountId}
        limit 1
      `
      if (!mount) throw notFound('技能挂载')
      await transaction`
        delete from skill_mounts
        where user_id = ${this.userId}
          and id = ${mount.id}
      `
      await this.appendAudit(transaction, {
        installId: mount.skill_install_id,
        skillId: '',
        action: 'unmount',
        metadata: { mountId, agentId: mount.agent_id },
      })
      return { deleted: true as const }
    })
  }

  /**
   * 查询技能挂载。
   *
   * @param query 按安装或 Agent 过滤。
   * @returns 挂载 DTO。
   */
  async listMounts(query: { installId?: string; agentId?: string } = {}) {
    const rows = await this.sql<Array<{
      id: string
      install_public_id: string
      skill_name: string
      agent_public_id: string
      agent_name: string
      created_at: Date
    }>>`
      select
        m.id, si.public_id as install_public_id,
        s.name as skill_name,
        a.public_id as agent_public_id,
        a.name as agent_name,
        m.created_at
      from skill_mounts m
      join skill_installs si on si.id = m.skill_install_id
      join skills s on s.id = si.skill_id
      join agents a on a.id = m.agent_id
      where m.user_id = ${this.userId}
        and m.agent_id is not null
        ${query.installId ? this.sql`and si.public_id = ${query.installId}` : this.sql``}
        ${query.agentId ? this.sql`and a.public_id = ${query.agentId}` : this.sql``}
      order by m.created_at desc
    `
    return rows.map((row) => ({
      id: row.id,
      installId: row.install_public_id,
      skillName: row.skill_name,
      agentId: row.agent_public_id,
      agentName: row.agent_name,
      createdAt: iso(row.created_at)!,
    })) satisfies SkillMountSummary[]
  }

  /**
   * 读取安装记录用于更新检查。
   *
   * @param installId 外部安装 ID。
   * @returns 来源与当前版本。
   */
  async installSource(installId: string) {
    const [row] = await this.sql<Array<{
      install_id: string
      skill_id: string
      name: string
      source: string | null
      slug: string | null
      source_url: string | null
      source_subdir: string | null
      version: string
      content_hash: string | null
      commit_sha: string | null
      file_list: SkillFileEntry[] | null
      audit_findings: unknown
      audit_status: SkillAuditStatus | null
    }>>`
      select
        si.public_id as install_id, si.skill_id, s.name, s.source, s.slug,
        s.source_url, s.source_subdir, si.version, v.content_hash, v.commit_sha,
        v.file_list,
        (
          select a.status
          from skill_audits a
          where a.version_id = v.id
            and a.provider = 'internal'
          order by a.audited_at desc
          limit 1
        ) as audit_status,
        (
          select a.findings
          from skill_audits a
          where a.version_id = v.id
            and a.provider = 'internal'
          order by a.audited_at desc
          limit 1
        ) as audit_findings
      from skill_installs si
      join skills s on s.id = si.skill_id
      left join skill_versions v on v.id = si.version_id
      where si.user_id = ${this.userId}
        and si.public_id = ${installId}
        and si.uninstalled_at is null
      limit 1
    `
    if (!row) throw notFound('技能安装')
    return row
  }

  /**
   * 基于升级预览创建一次性升级计划。
   *
   * @param installId 外部安装 ID。
   * @param previewId 新版本预览。
   * @returns 计划 DTO。
   */
  async createUpgradePlan(
    installId: string,
    previewId: string,
  ): Promise<SkillInstallPlan> {
    const install = await this.installSource(installId)
    const { preview, artifact } = await this.readPreview(previewId)
    if (
      install.source
      && (artifact.source !== install.source
        || (artifact.sourceSubdir ?? null) !== (install.source_subdir ?? null))
    ) {
      throw new AppError({
        code: 'SKILL_UPDATE_SOURCE_MISMATCH',
        message: '升级预览与已安装技能的来源不一致。',
        status: 409,
      })
    }
    const skill = artifact.skills.find(
      (item) => item.skillId === install.skill_id,
    )
    if (!skill) {
      throw new AppError({
        code: 'SKILL_UPDATE_TARGET_MISSING',
        message: '上游仓库中已找不到该技能，无法升级。',
        status: 409,
      })
    }
    const payload: UpgradePlanPayload = {
      previewId,
      source: preview.source,
      commit: preview.commit_sha,
      installId,
      previousVersion: install.version,
      items: [{
        skillId: skill.skillId,
        slug: skill.slug,
        name: skill.name,
        version: skill.version,
        contentHash: skill.contentHash,
        path: skill.path,
        audit: skill.audit,
      }],
    }
    const plan = await createOperationPlan(
      this.sql,
      this.userId,
      'skill_upgrade',
      payload as unknown as Record<string, unknown>,
      PLAN_TTL_MS,
    )
    return {
      planId: plan.planId,
      expiresAt: plan.expiresAt,
      canInstall: skill.contentHash !== install.content_hash,
      blockers: skill.contentHash === install.content_hash
        ? ['当前已是最新内容。']
        : [],
      skills: [{
        skillId: skill.skillId,
        name: skill.name,
        version: skill.version,
        contentHash: skill.contentHash,
        auditStatus: skill.audit.status,
        auditSummary: skill.audit.summary,
      }],
    }
  }

  /**
   * 执行升级。
   *
   * @param installId 外部安装 ID。
   * @param input 计划与幂等键。
   * @returns 更新后的安装 DTO。
   */
  async upgrade(installId: string, input: {
    planId: string
    idempotencyKey?: string
    highRiskConfirmed?: boolean
    confirmationReason?: string
  }) {
    await this.sql.begin(async (transaction) => {
      const idempotencyKey = input.idempotencyKey ?? `plan:${input.planId}`
      const previous = await this.readIdempotency(
        transaction,
        'skill-upgrade',
        idempotencyKey,
      )
      if (previous) return
      const payload = await consumeOperationPlan(
        transaction,
        this.userId,
        'skill_upgrade',
        input.planId,
      ) as unknown as UpgradePlanPayload
      if (payload.installId !== installId) {
        throw new AppError({
          code: 'SKILL_PLAN_TARGET_MISMATCH',
          message: '升级计划与安装记录不匹配。',
          status: 409,
        })
      }
      await this.applyInstallItems(
        transaction,
        payload,
        input.highRiskConfirmed === true,
        input.confirmationReason,
        'upgrade',
      )
      await this.writeIdempotency(
        transaction,
        'skill-upgrade',
        idempotencyKey,
        { installId },
      )
    })
    return this.getInstall(installId)
  }

  /**
   * 在事务内写入技能、版本、安装与审计。
   *
   * @param transaction 当前事务。
   * @param payload 计划内容。
   * @param highRiskConfirmed 是否确认高风险审计。
   * @param action 安装或升级。
   * @returns 外部安装 ID。
   */
  private async applyInstallItems(
    transaction: Transaction,
    payload: InstallPlanPayload,
    highRiskConfirmed: boolean,
    confirmationReason: string | undefined,
    action: 'install' | 'upgrade',
  ) {
    const preview = await this.requirePreviewRow(payload.previewId, transaction)
    const artifact = await this.readPreviewArtifact(preview)
    const archive = stripArchiveRoot(
      unzipSkillArchive(await this.storage.get(preview.archive_key)),
    )
    const installIds: string[] = []

    for (const item of payload.items) {
      let installPublicId = ''
      if (item.audit.status === 'fail' && !highRiskConfirmed) {
        throw new AppError({
          code: 'SKILL_AUDIT_CONFIRMATION_REQUIRED',
          message: `技能 ${item.name} 存在高风险审计项，请确认后再安装。`,
          status: 409,
          details: { findings: item.audit.findings },
        })
      }
      if (
        item.audit.status === 'fail'
        && !confirmationReason?.trim()
      ) {
        throw new AppError({
          code: 'SKILL_AUDIT_REASON_REQUIRED',
          message: `技能 ${item.name} 存在高风险审计项，请填写确认原因。`,
          status: 422,
        })
      }
      const previewSkill = artifact.skills.find(
        (skill) => skill.skillId === item.skillId,
      )
      if (!previewSkill) {
        throw new AppError({
          code: 'SKILL_PREVIEW_CHANGED',
          message: '预览内容已变化，请重新导入。',
          status: 409,
        })
      }
      const folderFiles = skillFolderFiles(archive, item.path)
      const actualHash = computedSkillHash(
        Object.entries(folderFiles).map(([path, content]) => ({
          path: relativeSkillPath(path, item.path),
          content,
        })),
      )
      if (actualHash !== item.contentHash) {
        throw new AppError({
          code: 'SKILL_CONTENT_HASH_MISMATCH',
          message: '技能内容与预览快照不一致，请重新导入。',
          status: 409,
        })
      }

      const packageKey = `skills/${item.skillId}/${item.contentHash}.zip`
      const packageFiles = relativeFolderFiles(folderFiles, item.path)
      const packageBytes = zipSkillFiles(packageFiles)
      await this.storage.put({
        key: packageKey,
        bytes: packageBytes,
        contentType: 'application/zip',
      })
      const archiveSha = createHash('sha256')
        .update(packageBytes)
        .digest('hex')

      await transaction`
        insert into skills (
          id, name, publisher, summary, type, visibility, license,
          metadata, source, slug, owner_user_id, source_url,
          source_subdir, repo_stars, official
        )
        values (
          ${item.skillId}, ${previewSkill.name},
          ${artifact.ownerUserId ? '本地技能' : preview.source.split('/')[0]},
          ${previewSkill.description}, ${previewSkill.type},
          ${
            artifact.ownerUserId
              ? 'verified'
              : artifact.repository?.official
              ? 'official'
              : previewSkill.audit.status === 'fail'
                ? 'community'
                : 'verified'
          },
          ${previewSkill.license},
          ${jsonb(transaction, {
            version: previewSkill.version,
            commit: payload.commit,
          })},
          ${preview.source}, ${item.slug}, ${artifact.ownerUserId ?? null},
          ${preview.source_url}, ${artifact.sourceSubdir ?? null},
          ${artifact.repository?.stars ?? 0},
          ${artifact.repository?.official === true}
        )
        on conflict (id) do update set
          name = excluded.name,
          publisher = excluded.publisher,
          summary = excluded.summary,
          type = excluded.type,
          visibility = excluded.visibility,
          license = excluded.license,
          source = excluded.source,
          slug = excluded.slug,
          owner_user_id = excluded.owner_user_id,
          source_url = excluded.source_url,
          source_subdir = excluded.source_subdir,
          repo_stars = excluded.repo_stars,
          official = excluded.official,
          first_seen_at = least(skills.first_seen_at, now()),
          updated_at = now()
      `

      const [version] = await transaction<Array<{ id: string }>>`
        insert into skill_versions (
          skill_id, version, commit_sha, tarball_key, archive_sha256,
          content_hash, manifest, file_list, scripts, license
        )
        values (
          ${item.skillId}, ${previewSkill.version}, ${payload.commit},
          ${packageKey}, ${archiveSha}, ${item.contentHash},
          ${jsonb(transaction, {
            ...previewSkill,
            body: previewSkill.body,
            scripts: previewSkill.scripts,
          })},
          ${jsonb(transaction, previewSkill.files)},
          ${jsonb(transaction, previewSkill.scripts)},
          ${previewSkill.license}
        )
        on conflict (skill_id, content_hash) do update set
          version = excluded.version
        returning id
      `
      await transaction`
        insert into skill_audits (
          skill_id, version_id, provider, status, risk_level,
          summary, findings, audited_at
        )
        values (
          ${item.skillId}, ${version.id}, 'internal',
          ${previewSkill.audit.status}, ${previewSkill.audit.riskLevel},
          ${previewSkill.audit.summary},
          ${jsonb(transaction, previewSkill.audit.findings)},
          now()
        )
      `

      if (action === 'install') {
        await transaction`
          delete from skill_catalog_dismissals
          where user_id = ${this.userId}
            and skill_id = ${item.skillId}
        `
        const [installed] = await transaction<Array<{ public_id: string }>>`
          insert into skill_installs (
            public_id, user_id, skill_id, version, previous_version,
            version_id, manifest_snapshot, permissions, enabled, status
          )
          values (
            ${publicId('ski')}, ${this.userId}, ${item.skillId},
            ${previewSkill.version}, ${null}, ${version.id},
            ${jsonb(transaction, previewSkill)}, '{}'::jsonb,
            true, 'active'
          )
          returning public_id
        `
        installIds.push(installed.public_id)
        installPublicId = installed.public_id
      } else {
        const [installed] = await transaction<Array<{ public_id: string }>>`
          update skill_installs
          set
            previous_version = version,
            version = ${previewSkill.version},
            version_id = ${version.id},
            manifest_snapshot = ${jsonb(transaction, previewSkill)},
            enabled = true,
            status = 'active',
            updated_at = now()
          where user_id = ${this.userId}
          and skill_id = ${item.skillId}
          and uninstalled_at is null
          returning public_id
        `
        installIds.push(installed.public_id)
        installPublicId = installed.public_id
      }

      await transaction`
        insert into skill_install_events (
          skill_id, user_id, install_id, action
        )
        select
          ${item.skillId}, ${this.userId}, id, ${action}
        from skill_installs
        where user_id = ${this.userId}
          and skill_id = ${item.skillId}
          and uninstalled_at is null
        limit 1
        on conflict (skill_id, user_id)
          where action = 'install'
        do nothing
      `
      await transaction`
        update skills s
        set install_count = (
          select count(distinct e.user_id)::int
          from skill_install_events e
          where e.skill_id = s.id
            and e.action = 'install'
        )
        where s.id = ${item.skillId}
      `
      await this.appendAudit(transaction, {
        installId: installPublicId,
        skillId: item.skillId,
        action: action === 'install' ? 'install' : 'upgrade',
        metadata: {
          version: previewSkill.version,
          contentHash: item.contentHash,
          source: preview.source,
          commit: payload.commit,
          auditStatus: previewSkill.audit.status,
          ...(item.audit.status === 'fail'
            ? {
                highRiskConfirmed: true,
                confirmationReason: confirmationReason!.trim(),
              }
            : {}),
        },
      })
    }

    await transaction`
      update skill_import_previews
      set consumed_at = now()
      where user_id = ${this.userId}
        and public_id = ${payload.previewId}
    `
    return installIds
  }

  private async skillRows() {
    return this.sql<SkillRow[]>`
      select ${this.skillSelect()}
      from skills s
      left join lateral (
        select id, version, content_hash, manifest
        from skill_versions
        where skill_id = s.id
        order by created_at desc
        limit 1
      ) v on true
      left join lateral (
        select public_id, enabled, version
        from skill_installs
        where user_id = ${this.userId}
          and skill_id = s.id
          and uninstalled_at is null
        limit 1
      ) si on true
      where (
        s.owner_user_id is null
        or (
          s.owner_user_id = ${this.userId}
          and exists (
            select 1 from skill_installs active_install
            where active_install.user_id = ${this.userId}
              and active_install.skill_id = s.id
              and active_install.uninstalled_at is null
          )
        )
      )
      and not exists (
        select 1 from skill_catalog_dismissals dismissed
        where dismissed.user_id = ${this.userId}
          and dismissed.skill_id = s.id
      )
      order by s.name
    `
  }

  private skillSelect() {
    return this.sql`
      s.id, s.name, s.publisher, s.summary, s.type, s.visibility, s.metadata,
      s.source, s.slug, s.owner_user_id, s.repo_stars, s.first_seen_at,
      s.install_count, s.official, s.source_url, s.source_subdir, s.license,
      v.id as version_id, v.version, v.content_hash, v.manifest,
      si.public_id as install_public_id, si.enabled as install_enabled,
      si.version as install_version
    `
  }

  private toCatalogEntry(
    row: SkillRow,
    audit?: SkillAuditSummary,
  ): SkillCatalogEntry {
    const manifest = row.manifest ?? {}
    const slug = row.slug ?? String(manifest.slug ?? row.id.split('/').at(-1) ?? row.id)
    const source = row.source ?? row.publisher
    const runtime = deriveSkillRuntimeRequirement(manifest)
    return {
      id: row.id,
      name: row.name,
      source,
      slug,
      publisher: row.publisher,
      summary: row.summary,
      type: row.type,
      visibility: row.visibility,
      version: row.version ?? String(manifest.version ?? '0.0.0'),
      status: row.install_public_id
        ? row.install_enabled
          ? 'installed'
          : 'disabled'
        : 'available',
      contentHash: row.content_hash ?? undefined,
      official: row.official,
      installCount: row.install_count,
      repoStars: row.repo_stars || undefined,
      firstSeenAt: iso(row.first_seen_at),
      license: row.license || undefined,
      ...(runtime ? { runtime } : {}),
      audit: audit ?? unknownAudit(),
      installed: row.install_public_id
        ? {
            installId: row.install_public_id,
            enabled: row.install_enabled === true,
            version: row.install_version ?? row.version ?? '',
          }
        : undefined,
    }
  }

  private async auditMap(skillIds: string[]) {
    if (!skillIds.length) return new Map<string, SkillAuditSummary>()
    const rows = await this.sql<Array<{
      skill_id: string
      status: SkillAuditStatus
      risk_level: SkillAuditSummary['riskLevel']
      summary: string
      findings: SkillAuditSummary['findings']
      audited_at: Date
    }>>`
      select distinct on (skill_id)
        skill_id, status, risk_level, summary, findings, audited_at
      from skill_audits
      where skill_id in ${this.sql(skillIds)}
      order by skill_id, audited_at desc
    `
    return new Map(rows.map((row) => [row.skill_id, {
      status: row.status,
      riskLevel: row.risk_level,
      summary: row.summary,
      findings: row.findings ?? [],
      auditedAt: iso(row.audited_at),
    }]))
  }

  private async auditRows(skillId: string) {
    const rows = await this.sql<Array<{
      status: SkillAuditStatus
      risk_level: SkillAuditSummary['riskLevel']
      summary: string
      findings: SkillAuditSummary['findings']
      audited_at: Date
    }>>`
      select status, risk_level, summary, findings, audited_at
      from skill_audits
      where skill_id = ${skillId}
      order by audited_at desc
      limit 20
    `
    return rows.map((row) => ({
      status: row.status,
      riskLevel: row.risk_level,
      summary: row.summary,
      findings: row.findings ?? [],
      auditedAt: iso(row.audited_at),
    }))
  }

  private async installRows(installId?: string) {
    return this.sql<InstallRow[]>`
      select
        si.id, si.public_id, si.skill_id, si.version, si.previous_version,
        si.version_id, si.enabled, si.status, si.manifest_snapshot,
        si.created_at, si.updated_at,
        s.name as skill_name, s.source as skill_source, s.slug as skill_slug,
        s.type as skill_type, v.content_hash,
        a.status as audit_status, a.risk_level as audit_risk,
        a.summary as audit_summary, a.findings as audit_findings,
        a.audited_at as audit_at,
        (
          select count(*)::int from skill_mounts m
          where m.skill_install_id = si.id
        ) as mount_count
      from skill_installs si
      join skills s on s.id = si.skill_id
      left join skill_versions v on v.id = si.version_id
      left join lateral (
        select status, risk_level, summary, findings, audited_at
        from skill_audits
        where skill_id = si.skill_id
        order by audited_at desc
        limit 1
      ) a on true
      where si.user_id = ${this.userId}
        and si.uninstalled_at is null
        ${installId ? this.sql`and si.public_id = ${installId}` : this.sql``}
      order by si.updated_at desc
    `
  }

  private async installsByIds(installIds: string[]) {
    if (!installIds.length) return []
    const rows = await this.sql<InstallRow[]>`
      select
        si.id, si.public_id, si.skill_id, si.version, si.previous_version,
        si.version_id, si.enabled, si.status, si.manifest_snapshot,
        si.created_at, si.updated_at,
        s.name as skill_name, s.source as skill_source, s.slug as skill_slug,
        s.type as skill_type, v.content_hash,
        a.status as audit_status, a.risk_level as audit_risk,
        a.summary as audit_summary, a.findings as audit_findings,
        a.audited_at as audit_at,
        (
          select count(*)::int from skill_mounts m
          where m.skill_install_id = si.id
        ) as mount_count
      from skill_installs si
      join skills s on s.id = si.skill_id
      left join skill_versions v on v.id = si.version_id
      left join lateral (
        select status, risk_level, summary, findings, audited_at
        from skill_audits
        where skill_id = si.skill_id
        order by audited_at desc
        limit 1
      ) a on true
      where si.user_id = ${this.userId}
        and si.public_id in ${this.sql(installIds)}
    `
    const byId = new Map(
      rows.map((row) => [row.public_id, toInstallSummary(row)]),
    )
    return installIds.flatMap((installId) => {
      const install = byId.get(installId)
      return install ? [install] : []
    })
  }

  private async withRuntimeStatus(installs: SkillInstallSummary[]) {
    const localRunner = new LocalRunnerRepository(this.sql, this.userId)
    return Promise.all(installs.map(async (install) => ({
      ...install,
      runtimeStatus: await localRunner.runtimeStatus(
        install.installId,
        install.runtime,
      ),
    })))
  }

  private async requireInstall(
    installId: string,
    sql: DatabaseClient | Transaction,
  ) {
    const [install] = await sql<Array<{
      id: string
      public_id: string
      skill_id: string
      version: string
      enabled: boolean
    }>>`
      select id, public_id, skill_id, version, enabled
      from skill_installs
      where user_id = ${this.userId}
        and public_id = ${installId}
        and uninstalled_at is null
      limit 1
    `
    if (!install) throw notFound('技能安装')
    return install
  }

  private async readPreview(previewId: string) {
    const preview = await this.requirePreviewRow(previewId, this.sql)
    const artifact = await this.readPreviewArtifact(preview)
    return { preview, artifact }
  }

  private async requirePreviewRow(
    previewId: string,
    sql: DatabaseClient | Transaction,
  ) {
    const [preview] = await sql<PreviewRow[]>`
      select
        id, public_id, user_id, source, source_url, ref, commit_sha,
        storage_key, archive_key, skill_count, expires_at, consumed_at
      from skill_import_previews
      where user_id = ${this.userId}
        and public_id = ${previewId}
      limit 1
      for update
    `
    if (!preview) throw notFound('技能预览')
    if (new Date(preview.expires_at).getTime() <= Date.now()) {
      throw new AppError({
        code: 'SKILL_PREVIEW_EXPIRED',
        message: '技能预览已过期，请重新导入。',
        status: 409,
      })
    }
    return preview
  }

  private async readPreviewArtifact(preview: PreviewRow) {
    const bytes = await this.storage.get(preview.storage_key)
    return JSON.parse(new TextDecoder().decode(bytes)) as PreviewArtifact
  }

  private async appendAudit(
    transaction: Transaction,
    input: {
      installId: string
      skillId: string
      action: string
      metadata: Record<string, unknown>
    },
  ) {
    await transaction`
      insert into skill_install_audits (
        user_id, install_id, skill_id, action, metadata
      )
      values (
        ${this.userId},
        (
          select id from skill_installs
          where user_id = ${this.userId}
            and public_id = ${input.installId}
          limit 1
        ),
        ${input.skillId || 'unknown'},
        ${input.action},
        ${jsonb(transaction, input.metadata)}
      )
    `
  }

  private async readIdempotency(
    transaction: Transaction,
    operation: string,
    key: string,
  ) {
    const [row] = await transaction<Array<{ result: unknown }>>`
      select result from operation_idempotency
      where user_id = ${this.userId}
        and operation = ${operation}
        and idempotency_key = ${key}
      limit 1
    `
    return row?.result
  }

  private async writeIdempotency(
    transaction: Transaction,
    operation: string,
    key: string,
    result: Record<string, unknown>,
  ) {
    await transaction`
      insert into operation_idempotency (
        user_id, operation, idempotency_key, result
      )
      values (
        ${this.userId}, ${operation}, ${key}, ${jsonb(transaction, result)}
      )
      on conflict (user_id, operation, idempotency_key) do nothing
    `
  }
}

function toInstallSummary(row: InstallRow): SkillInstallSummary {
  const runtime = deriveSkillRuntimeRequirement(row.manifest_snapshot)
  return {
    installId: row.public_id,
    skillId: row.skill_id,
    name: row.skill_name,
    description:
      typeof row.manifest_snapshot.description === 'string'
        ? row.manifest_snapshot.description
        : '',
    source: row.skill_source ?? '',
    slug: row.skill_slug ?? row.skill_id.split('/').at(-1) ?? row.skill_id,
    type: row.skill_type,
    version: row.version,
    contentHash: row.content_hash ?? '',
    enabled: row.enabled,
    mountCount: row.mount_count,
    installedAt: iso(row.created_at)!,
    updatedAt: iso(row.updated_at)!,
    audit: {
      status: row.audit_status ?? 'unknown',
      riskLevel: (row.audit_risk ?? 'none') as SkillAuditSummary['riskLevel'],
      summary: row.audit_summary ?? '尚未审计',
      findings: Array.isArray(row.audit_findings)
        ? row.audit_findings as SkillAuditSummary['findings']
        : [],
      auditedAt: iso(row.audit_at),
    },
    ...(runtime ? { runtime } : {}),
  }
}

function toRuntimeSkill(row: {
  skill_id: string
  version: string
  content_hash: string
  manifest: Record<string, unknown>
  scripts: SkillScriptDeclaration[]
}) {
  const runtime = deriveSkillRuntimeRequirement(row.manifest)
  return {
    skillId: row.skill_id,
    name: String(row.manifest.name ?? row.skill_id),
    version: row.version,
    contentHash: row.content_hash,
    body: typeof row.manifest.body === 'string' ? row.manifest.body : '',
    scripts: row.scripts ?? [],
    type: typeof row.manifest.type === 'string' ? row.manifest.type : 'prompt',
    ...(runtime ? { runtime } : {}),
  }
}

function unknownAudit(): SkillAuditSummary {
  return {
    status: 'unknown',
    riskLevel: 'none',
    summary: '尚未审计',
    findings: [],
  }
}

function skillFolderFiles(
  files: Record<string, Uint8Array>,
  path: string,
) {
  const prefix = skillFolderPrefix(path)
  return Object.fromEntries(
    Object.entries(files).filter(([file]) => file.startsWith(prefix)),
  )
}

function relativeFolderFiles(
  files: Record<string, Uint8Array>,
  path: string,
) {
  return Object.fromEntries(
    Object.entries(files).map(([file, content]) => [
      relativeSkillPath(file, path),
      content,
    ]),
  )
}

function skillFolderPrefix(path: string) {
  const trimmed = path.replace(/\/+$/, '').replace(/^\/+/, '')
  return trimmed ? `${trimmed}/` : ''
}

function relativeSkillPath(file: string, folder: string) {
  const prefix = skillFolderPrefix(folder)
  return prefix ? file.slice(prefix.length) : file
}
