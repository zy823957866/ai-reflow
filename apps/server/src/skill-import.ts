import { createHash } from 'node:crypto'
import {
  AppError,
  parseSkillSource,
  skillDisplayVersion,
  skillIdentity,
  skillScriptDeclarationSchema,
  slugifySkillName,
  type SkillFileEntry,
  type SkillImportPreview,
  type SkillPreviewSkill,
  type SkillScriptDeclaration,
  type SkillSourceLocation,
} from '@ai-reflow/core'
import {
  auditSkillPackage,
  assertPublicNetworkHost,
  computedSkillHash,
  fetchDirect,
  stripArchiveRoot,
  unzipSkillArchive,
  zipSkillFiles,
  type HostLookup,
  type SkillRepository,
} from '@ai-reflow/platform'
import { parse as parseYaml } from 'yaml'

const MAX_JSON_BYTES = 2 * 1024 * 1024
const MAX_PACKAGE_BYTES = 20 * 1024 * 1024
const MAX_SKILLS_PER_REPO = 50
const MAX_FILES_PER_SKILL = 200
const MAX_SKILL_FILE_BYTES = 2 * 1024 * 1024
const MAX_PREVIEW_TEXT_BYTES = 64 * 1024
const MAX_SKILL_BODY_BYTES = 20_000
const ALLOWED_HOSTS = new Set([
  'api.github.com',
  'github.com',
  'www.github.com',
  'codeload.github.com',
  'objects.githubusercontent.com',
])
const SKIP_DIRS = new Set([
  'node_modules', '.git', 'dist', 'build', '__pycache__',
])
const NESTED_ARCHIVE_EXTENSIONS = new Set([
  '.zip', '.tar', '.gz', '.tgz', '.bz2', '.7z', '.rar', '.jar', '.whl',
])
const EXECUTABLE_EXTENSIONS = new Set([
  '.exe', '.dll', '.so', '.dylib', '.bin', '.com', '.msi', '.app',
])
const PRIORITY_CONTAINERS = [
  '',
  'skills/',
  'skills/.curated/',
  'skills/.experimental/',
  'skills/.system/',
  '.agents/skills/',
  '.claude/skills/',
  '.cline/skills/',
  '.codex/skills/',
  '.factory/skills/',
  '.github/skills/',
  '.kilo/skills/',
  '.kilocode/skills/',
  '.opencode/skills/',
  '.pi/skills/',
]
const OFFICIAL_PUBLISHERS = new Set([
  'anthropics',
  'cloudflare',
  'github',
  'microsoft',
  'openai',
  'supabase',
  'vercel',
  'vercel-labs',
])
const CONTAINER_DEPTH = 3

export interface SkillImportDependencies {
  fetchImpl?: typeof fetch
  lookupImpl?: HostLookup
  token?: string
  timeoutMs?: number
}

export interface ParsedSkillMd {
  data: Record<string, unknown>
  body: string
}

/**
 * 解析 SKILL.md frontmatter。只接受 YAML，不执行任何脚本风格块。
 *
 * @param raw 文件文本。
 * @returns frontmatter 与正文。
 */
export function parseSkillMd(raw: string): ParsedSkillMd {
  const match = raw.match(/^\uFEFF?---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/)
  if (!match) return { data: {}, body: raw.trim() }
  if (/(?:^|[\s[])!{2}[A-Za-z]/.test(match[1]!)) {
    throw new AppError({
      code: 'SKILL_MANIFEST_INVALID',
      message: 'SKILL.md frontmatter 不能使用自定义 YAML 标签。',
      status: 422,
    })
  }
  let parsed: unknown
  try {
    parsed = parseYaml(match[1]!)
  } catch {
    throw new AppError({
      code: 'SKILL_MANIFEST_INVALID',
      message: 'SKILL.md frontmatter 不是合法的 YAML。',
      status: 422,
    })
  }
  return {
    data:
      parsed && typeof parsed === 'object' && !Array.isArray(parsed)
        ? (parsed as Record<string, unknown>)
        : {},
    body: (match[2] ?? '').trim(),
  }
}

/**
 * 解析仓库根 `skills.sh.json` 的自定义目录。
 *
 * @param content 文件文本。
 * @returns 安全归一化后的目录。
 */
export function parseSkillsShPaths(content: string): string[] {
  let config: unknown
  try {
    config = JSON.parse(content)
  } catch {
    return []
  }
  if (!config || typeof config !== 'object' || Array.isArray(config)) return []
  const paths = (config as { paths?: unknown }).paths
  if (!Array.isArray(paths)) return []
  const result: string[] = []
  for (const entry of paths) {
    if (typeof entry !== 'string' || !entry.startsWith('./')) continue
    if (entry.includes('\\') || entry.includes('\0')) continue
    const normalized = entry
      .replace(/^\.\//, '')
      .replace(/\/+$/, '')
    if (
      !normalized ||
      normalized === '..' ||
      normalized.startsWith('../') ||
      normalized.split('/').some((segment) => segment === '..' || !segment)
    ) {
      continue
    }
    if (!result.includes(normalized)) result.push(normalized)
  }
  return result
}

/**
 * 从仓库文件树中发现 SKILL.md 所在目录。
 *
 * @param paths 仓库相对文件路径。
 * @param subdir 可选子目录限制。
 * @param extraContainers `skills.sh.json` 声明的额外目录。
 * @returns SKILL.md 路径列表。
 */
export function discoverSkillMdPaths(
  paths: string[],
  subdir?: string,
  extraContainers: string[] = [],
) {
  const prefix = subdir ? `${subdir.replace(/\/+$/, '')}/` : ''
  const allSkillMds = paths
    .map((path) => path.replaceAll('\\', '/'))
    .filter((path) => path.split('/').at(-1)?.toLowerCase() === 'skill.md')
  const filtered = prefix
    ? allSkillMds.filter(
        (path) => path.startsWith(prefix) || path === `${prefix}SKILL.md`,
      )
    : allSkillMds
  if (!filtered.length) return []

  const extraPrefixes = new Set(
    extraContainers.map((item) => `${item.replace(/\/+$/, '')}/`),
  )
  const priorityPrefixes = [
    ...PRIORITY_CONTAINERS,
    ...[...extraPrefixes].filter((item) => !PRIORITY_CONTAINERS.includes(item)),
  ]
  const lowerSkillMdSet = new Set(filtered.map((path) => path.toLowerCase()))
  const found: string[] = []
  const seen = new Set<string>()

  for (const container of priorityPrefixes) {
    const base = `${prefix}${container}`
    const isContainer = container !== ''
    const isExtraContainer = extraPrefixes.has(container)
    for (const skillMd of filtered) {
      if (!skillMd.startsWith(base)) continue
      const rest = skillMd.slice(base.length)
      if (rest.toLowerCase() === 'skill.md') {
        if (!isExtraContainer && !seen.has(skillMd)) {
          found.push(skillMd)
          seen.add(skillMd)
        }
        continue
      }
      const parts = rest.split('/')
      if (parts.length === 2 && parts[1]!.toLowerCase() === 'skill.md') {
        if (!seen.has(skillMd)) {
          found.push(skillMd)
          seen.add(skillMd)
        }
        continue
      }
      const directories = parts.slice(0, -1)
      const hasAncestorSkill = directories.slice(0, -1).some((_, index) =>
        lowerSkillMdSet.has(
          `${base}${directories.slice(0, index + 1).join('/')}/skill.md`,
        ),
      )
      if (
        isContainer
        && parts.length >= 3
        && parts.length <= CONTAINER_DEPTH + 1
        && directories.every((part) => !SKIP_DIRS.has(part))
        && !hasAncestorSkill
        && !seen.has(skillMd)
      ) {
        found.push(skillMd)
        seen.add(skillMd)
      }
    }
  }
  if (found.length) return found

  return filtered
    .filter((path) => {
      const depth = path.split('/').length
      return depth <= 6 && !path.split('/').some((part) => SKIP_DIRS.has(part))
    })
    .slice(0, MAX_SKILLS_PER_REPO)
}

/**
 * 拉取 GitHub 仓库，生成可缓存的技能预览。
 *
 * @param input 用户来源、可选 ref 与依赖注入。
 * @returns 技能预览。
 */
export async function buildSkillImportPreview(
  input: {
    repository: SkillRepository
    sourceUrl: string
    ref?: string
    subdir?: string
  } & SkillImportDependencies,
): Promise<SkillImportPreview> {
  const location = parseSkillSource(input.sourceUrl, input.ref)
  if (input.subdir) location.subdir = input.subdir
  const repositoryInfo = await resolveRepository(location, input)
  const commit = repositoryInfo.commit
  const zipBytes = location.skillSlug
    ? await downloadSparseSkillArchive(location, repositoryInfo, input)
    : await downloadZipball(location, commit, input)
  const archive = stripArchiveRoot(unzipSkillArchive(zipBytes))
  const extraContainers = readExtraContainers(archive)
  const treePaths = repositoryInfo.paths.length
    ? repositoryInfo.paths
    : Object.keys(archive)
  let skillMds = discoverSkillMdPaths(
    treePaths,
    location.subdir,
    extraContainers,
  )
  if (!skillMds.length) {
    skillMds = discoverSkillMdPaths(
      Object.keys(archive),
      location.subdir,
      extraContainers,
    )
  }
  if (!skillMds.length) {
    throw new AppError({
      code: 'SKILL_SOURCE_EMPTY',
      message: '仓库中没有找到 SKILL.md。',
      status: 422,
    })
  }

  const rootLicense =
    readTextFile(archive, 'LICENSE')
    ?? readTextFile(archive, 'LICENSE.md')
    ?? repositoryInfo.license
  const skills = parseArchiveSkillPreviews({
    archive,
    skillMds,
    source: location.source,
    commit,
    rootLicense,
    skillSlug: location.skillSlug,
  })
  if (!skills.length) {
    throw new AppError({
      code: 'SKILL_SOURCE_EMPTY',
      message: location.skillSlug
        ? `仓库中没有找到技能 ${location.skillSlug}。`
        : '仓库中没有找到可导入的技能。',
      status: 422,
    })
  }

  const preview = await input.repository.createPreview({
    source: location.source,
    sourceUrl: location.sourceUrl,
    ref: location.ref,
    commit,
    sourceSubdir: location.subdir,
    repository: {
      stars: repositoryInfo.stars,
      license: repositoryInfo.license,
      official: OFFICIAL_PUBLISHERS.has(
        location.owner.toLowerCase(),
      ),
    },
    archiveKey: `skill-previews/${Date.now()}-${createHash('sha256')
      .update(zipBytes)
      .digest('hex')
      .slice(0, 16)}.zip`,
    archiveBytes: zipBytes,
    artifact: {
      source: location.source,
      sourceUrl: location.sourceUrl,
      commit,
      ref: location.ref,
      sourceSubdir: location.subdir,
      skills,
    },
  })
  return preview
}

/**
 * 解析用户上传的本地技能 ZIP，复用与在线导入相同的内容哈希和安全审计。
 *
 * @param input ZIP 内容、文件名、当前用户与仓库。
 * @returns 可缓存的技能预览。
 */
export async function buildLocalSkillImportPreview(input: {
  repository: SkillRepository
  archiveBytes: Uint8Array
  filename: string
  userId: string
}): Promise<SkillImportPreview> {
  if (!input.archiveBytes.byteLength) {
    throw new AppError({
      code: 'SKILL_PACKAGE_EMPTY',
      message: '本地技能压缩包为空。',
      status: 422,
    })
  }
  const archive = stripArchiveRoot(unzipSkillArchive(input.archiveBytes))
  const extraContainers = readExtraContainers(archive)
  const skillMds = discoverSkillMdPaths(
    Object.keys(archive),
    undefined,
    extraContainers,
  )
  if (!skillMds.length) {
    throw new AppError({
      code: 'SKILL_SOURCE_EMPTY',
      message: '本地技能包中没有找到 SKILL.md。',
      status: 422,
    })
  }

  const commit = createHash('sha256')
    .update(input.archiveBytes)
    .digest('hex')
  const source = `local/${input.userId}`
  const filename = safeLocalFilename(input.filename)
  const sourceUrl = `local://${encodeURIComponent(filename)}`
  const rootLicense =
    readTextFile(archive, 'LICENSE')
    ?? readTextFile(archive, 'LICENSE.md')
    ?? ''
  const skills = parseArchiveSkillPreviews({
    archive,
    skillMds,
    source,
    commit,
    rootLicense,
  })
  if (!skills.length) {
    throw new AppError({
      code: 'SKILL_SOURCE_EMPTY',
      message: '本地技能包中没有可导入的技能。',
      status: 422,
    })
  }
  return input.repository.createPreview({
    source,
    sourceUrl,
    commit,
    archiveKey: `skill-previews/local-${Date.now()}-${commit.slice(0, 16)}.zip`,
    archiveBytes: input.archiveBytes,
    artifact: {
      source,
      sourceUrl,
      commit,
      ownerUserId: input.userId,
      skills,
    },
  })
}

/**
 * 重新拉取仓库并匹配已安装技能，用于检查更新。
 *
 * @param input 安装来源与目标技能。
 * @returns 预览与原技能内容哈希。
 */
export async function buildSkillUpdatePreview(
  input: {
    repository: SkillRepository
    installId: string
  } & SkillImportDependencies,
) {
  const install = await input.repository.installSource(input.installId)
  if (!install.source_url || install.source_url.startsWith('local://')) {
    throw new AppError({
      code: 'SKILL_UPDATE_UNSUPPORTED',
      message: '该技能没有可追溯的远端来源，无法检查更新。',
      status: 422,
    })
  }
  const { installId: _installId, ...dependencies } = input
  const preview = await buildSkillImportPreview({
    ...dependencies,
    sourceUrl: install.source_url,
    ref: undefined,
    subdir: install.source_subdir ?? undefined,
  })
  const matched = preview.skills.find(
    (skill) => skill.skillId === install.skill_id,
  )
  if (!matched) {
    throw new AppError({
      code: 'SKILL_UPDATE_TARGET_MISSING',
      message: '上游仓库中已找不到该技能。',
      status: 409,
    })
  }
  const currentFiles = new Set(
    (install.file_list ?? []).map((file) => file.path),
  )
  const latestFiles = new Set(matched.files.map((file) => file.path))
  const previousFindings = Array.isArray(install.audit_findings)
    ? install.audit_findings
        .filter((finding): finding is Record<string, unknown> =>
          Boolean(finding) && typeof finding === 'object',
        )
        .map((finding) => String(finding.code ?? ''))
    : []
  const previousCodes = new Set(previousFindings)
  const addedFindings = matched.audit.findings.filter(
    (finding) => !previousCodes.has(finding.code),
  )
  return {
    previewId: preview.previewId,
    expiresAt: preview.expiresAt,
    commit: preview.commit,
    currentVersion: install.version,
    currentContentHash: install.content_hash ?? '',
    latestVersion: matched.version,
    latestContentHash: matched.contentHash,
    changed: matched.contentHash !== (install.content_hash ?? ''),
    audit: matched.audit,
    files: matched.files,
    changes: {
      addedFiles: [...latestFiles].filter((path) => !currentFiles.has(path)),
      removedFiles: [...currentFiles].filter((path) => !latestFiles.has(path)),
      addedFindings,
      previousAuditStatus: install.audit_status ?? 'unknown',
      nextAuditStatus: matched.audit.status,
    },
  }
}

/**
 * 从已解压文件树中生成技能预览，在线与本地导入共用同一套规则。
 *
 * @param input 文件树、SKILL.md 路径与来源信息。
 * @returns 已审计的技能预览列表。
 */
function parseArchiveSkillPreviews(input: {
  archive: Record<string, Uint8Array>
  skillMds: string[]
  source: string
  commit: string
  rootLicense: string
  skillSlug?: string
}) {
  const skills: SkillPreviewSkill[] = []
  for (const skillMdPath of input.skillMds.slice(0, MAX_SKILLS_PER_REPO)) {
    const dir = skillMdPath.slice(0, -'SKILL.md'.length).replace(/\/$/, '')
    const raw = readTextFile(input.archive, skillMdPath)
    if (raw === undefined) continue
    const parsed = parseSkillMd(raw)
    const slug = slugifySkillName(
      typeof parsed.data.name === 'string'
        ? parsed.data.name
        : dir.split('/').at(-1) ?? 'skill',
    )
    if (!slug) continue
    if (
      input.skillSlug
      && !matchesSkillSlug(input.skillSlug, slug, dir)
    ) {
      continue
    }
    const folder = collectSkillFiles(input.archive, dir)
    if (!folder.length) continue
    const contentHash = computedSkillHash(folder.map((file) => ({
      path: file.path,
      content: input.archive[joinSkillPath(dir, file.path)]!,
    })))
    const scripts = readScriptDeclarations(parsed.data, folder)
    const license =
      typeof parsed.data.license === 'string' && parsed.data.license.trim()
        ? parsed.data.license.trim()
        : input.rootLicense
    const version = skillDisplayVersion(parsed.data.version, input.commit)
    const audit = auditSkillPackage({
      files: folder,
      body: parsed.body,
      scripts,
      license,
    })
    skills.push({
      skillId: skillIdentity(input.source, slug),
      slug,
      name:
        typeof parsed.data.name === 'string' && parsed.data.name.trim()
          ? parsed.data.name.trim()
          : slug,
      description:
        typeof parsed.data.description === 'string'
          ? parsed.data.description.trim()
          : firstParagraph(parsed.body),
      version,
      license,
      path: dir,
      contentHash,
      body: parsed.body.slice(0, MAX_SKILL_BODY_BYTES),
      type: scripts.length ? 'script' : 'prompt',
      files: folder,
      scripts,
      audit,
    })
  }
  return skills
}

/**
 * 只保留文件名，避免把用户本机路径展示到来源信息。
 *
 * @param value 上传文件名。
 * @returns 安全的展示文件名。
 */
function safeLocalFilename(value: string) {
  const name = value
    .split(/[\\/]/)
    .at(-1)
    ?.replace(/[\u0000-\u001f\u007f]/g, '')
    .trim()
  return (name || '本地技能.zip').slice(0, 120)
}

interface RepositoryInfo {
  commit: string
  paths: string[]
  files: Array<{
    path: string
    sha: string
    size: number
    mode: string
  }>
  stars: number
  license: string
}

/**
 * 读取仓库信息、固定 commit，并通过 Git Trees API 递归列出文件。
 *
 * 固定 commit 后再读取该 commit 的 tree，避免分支在下载 zipball 前移动。
 *
 * @param location 来源信息。
 * @param deps GitHub 依赖。
 * @returns commit、文件路径与仓库元数据。
 */
async function resolveRepository(
  location: SkillSourceLocation,
  deps: SkillImportDependencies,
): Promise<RepositoryInfo> {
  const repoApi = `https://api.github.com/repos/${location.owner}/${location.repo}`
  const metadata = await githubJson(repoApi, deps) as Record<string, unknown>
  const ref = location.ref
    ?? (typeof metadata.default_branch === 'string'
      ? metadata.default_branch
      : 'HEAD')
  const payload = await githubJson(
    `${repoApi}/commits/${encodeURIComponent(ref)}`,
    deps,
  ) as Record<string, unknown>
  const sha = typeof payload.sha === 'string' ? payload.sha : ''
  if (!/^[0-9a-f]{40}$/.test(sha)) {
    throw new AppError({
      code: 'SKILL_COMMIT_UNRESOLVED',
      message: 'GitHub 没有返回可用的 commit SHA。',
      status: 502,
    })
  }
  const tree = await githubJson(
    `${repoApi}/git/trees/${sha}?recursive=1`,
    deps,
  ) as Record<string, unknown>
  if (tree.truncated === true) {
    throw new AppError({
      code: 'SKILL_REPOSITORY_TREE_TOO_LARGE',
      message: '仓库文件树过大，GitHub 无法一次返回完整目录。',
      status: 413,
    })
  }
  const entries = Array.isArray(tree.tree)
    ? tree.tree.filter((entry): entry is Record<string, unknown> =>
        Boolean(entry) && typeof entry === 'object',
      )
    : []
  const paths = entries
    .filter((entry) => entry.type === 'blob' || entry.type === 'tree')
    .map((entry) => String(entry.path ?? ''))
    .filter(Boolean)
  const files = entries
    .filter((entry) => entry.type === 'blob')
    .map((entry) => ({
      path: String(entry.path ?? ''),
      sha: String(entry.sha ?? ''),
      size:
        typeof entry.size === 'number' && entry.size >= 0
          ? entry.size
          : 0,
      mode: String(entry.mode ?? ''),
    }))
    .filter((entry) => entry.path && entry.sha)
  const license =
    metadata.license && typeof metadata.license === 'object'
      ? String(
          (metadata.license as Record<string, unknown>).spdx_id
          ?? (metadata.license as Record<string, unknown>).name
          ?? '',
        )
      : ''
  return {
    commit: sha,
    paths,
    files,
    stars:
      typeof metadata.stargazers_count === 'number'
        ? metadata.stargazers_count
        : 0,
    license,
  }
}

/**
 * 只拉取 skills.sh 技能页对应的技能目录。
 *
 * GitHub zipball 会下载整仓，大型仓库容易超过请求超时。技能页已经提供
 * slug，因此可以按固定 commit 从 Git Trees 结果中筛选目标目录，再读取
 * 技能允许的原始文件并组装成可缓存的 zip。
 *
 * @param location 已解析的 skills.sh 来源。
 * @param repositoryInfo 固定 commit 后的仓库树。
 * @param deps 网络依赖。
 * @returns 只包含目标技能与根许可证的 zip。
 */
async function downloadSparseSkillArchive(
  location: SkillSourceLocation,
  repositoryInfo: RepositoryInfo,
  deps: SkillImportDependencies,
) {
  const expectedSlug = location.skillSlug?.toLowerCase()
  if (!expectedSlug) {
    throw new AppError({
      code: 'SKILL_SOURCE_INVALID',
      message: '缺少 skills.sh 技能 slug。',
      status: 422,
    })
  }
  const skillMds = repositoryInfo.files
    .map((file) => file.path)
    .filter((path) => path.split('/').at(-1)?.toLowerCase() === 'skill.md')
  const exact = skillMds.filter(
    (path) => path.split('/').at(-2)?.toLowerCase() === expectedSlug,
  )
  const rawCache = new Map<string, Uint8Array>()
  const read = async (path: string) => {
    const cached = rawCache.get(path)
    if (cached) return cached
    const file = repositoryInfo.files.find((item) => item.path === path)
    if (!file) {
      throw new AppError({
        code: 'SKILL_GITHUB_RESPONSE_INVALID',
        message: `GitHub 文件树缺少 ${path}。`,
        status: 502,
      })
    }
    const content = await downloadGitHubBlob(
      location,
      file.sha,
      path,
      deps,
    )
    rawCache.set(path, content)
    return content
  }
  let matchedDirs = await matchSkillDirectories(
    exact.length ? exact : skillMds,
    expectedSlug,
    read,
  )
  if (!matchedDirs.length && exact.length && exact.length < skillMds.length) {
    matchedDirs = await matchSkillDirectories(
      skillMds,
      expectedSlug,
      read,
    )
  }
  if (!matchedDirs.length) {
    throw new AppError({
      code: 'SKILL_SOURCE_EMPTY',
      message: `仓库中没有找到技能 ${location.skillSlug}。`,
      status: 422,
    })
  }

  const selected = new Map<string, Uint8Array>()
  const prefix = '__skill_import__/'
  const rootLicense = repositoryInfo.files.find((file) =>
    file.path === 'LICENSE' || file.path === 'LICENSE.md'
  )
  if (rootLicense) {
    selected.set(`${prefix}${rootLicense.path}`, await read(rootLicense.path))
  }
  const targetFiles: Array<{
    repositoryPath: string
    archivePath: string
  }> = []
  for (const dir of matchedDirs) {
    const dirPrefix = dir ? `${dir}/` : ''
    for (const file of repositoryInfo.files) {
      if (!file.path.startsWith(dirPrefix) || file.path === dirPrefix) continue
      const relative = file.path.slice(dirPrefix.length)
      if (!isAllowedSkillFile(relative)) continue
      if (file.mode === '120000') {
        throw new AppError({
          code: 'SKILL_PACKAGE_SYMLINK',
          message: `技能包内不允许符号链接：${relative}`,
          status: 422,
        })
      }
      const extension = extensionOf(relative)
      if (NESTED_ARCHIVE_EXTENSIONS.has(extension)) {
        throw new AppError({
          code: 'SKILL_PACKAGE_ARCHIVE_NESTED',
          message: `技能包内不允许嵌套压缩包：${relative}`,
          status: 422,
        })
      }
      if (EXECUTABLE_EXTENSIONS.has(extension)) {
        throw new AppError({
          code: 'SKILL_PACKAGE_EXECUTABLE',
          message: `技能包内不允许可执行文件：${relative}`,
          status: 422,
        })
      }
      if (file.size > MAX_SKILL_FILE_BYTES) {
        throw new AppError({
          code: 'SKILL_PACKAGE_FILE_TOO_LARGE',
          message: `技能文件 ${relative} 超过 2 MB 限制。`,
          status: 413,
        })
      }
      targetFiles.push({
        repositoryPath: file.path,
        archivePath: `${prefix}${file.path}`,
      })
    }
  }
  if (targetFiles.length > 2000) {
    throw new AppError({
      code: 'SKILL_PACKAGE_TOO_MANY_FILES',
      message: '技能包文件数超过 2000 个限制。',
      status: 413,
    })
  }
  const downloaded = await mapWithConcurrency(
    targetFiles,
    6,
    async (file) => ({
      path: file.archivePath,
      content: await read(file.repositoryPath),
    }),
  )
  for (const file of downloaded) {
    selected.set(file.path, file.content)
  }
  const zipBytes = zipSkillFiles(
    Object.fromEntries(selected.entries()),
  )
  if (zipBytes.byteLength > MAX_PACKAGE_BYTES) {
    throw new AppError({
      code: 'SKILL_PACKAGE_TOO_LARGE',
      message: '技能包超过 20 MB 限制。',
      status: 413,
    })
  }
  return zipBytes
}

async function matchSkillDirectories(
  skillMds: string[],
  expectedSlug: string,
  read: (path: string) => Promise<Uint8Array>,
) {
  const parsed = await mapWithConcurrency(
    skillMds.slice(0, MAX_SKILLS_PER_REPO),
    6,
    async (path) => {
      const dir = path.slice(0, -'SKILL.md'.length).replace(/\/$/, '')
      const manifest = parseSkillMd(
        new TextDecoder().decode(await read(path)),
      )
      const slug = slugifySkillName(
        typeof manifest.data.name === 'string'
          ? manifest.data.name
          : dir.split('/').at(-1) ?? 'skill',
      )
      return { dir, slug }
    },
  )
  return [...new Set(
    parsed
      .filter((item) =>
        item.slug
        && matchesSkillSlug(expectedSlug, item.slug, item.dir)
      )
      .map((item) => item.dir),
  )]
}

async function downloadGitHubBlob(
  location: SkillSourceLocation,
  sha: string,
  path: string,
  deps: SkillImportDependencies,
) {
  const response = await githubRequest(
    `https://api.github.com/repos/${location.owner}/${location.repo}/git/blobs/${sha}`,
    deps,
    'application/vnd.github.raw+json',
  )
  const declared = Number(response.headers.get('content-length') ?? 0)
  if (declared > MAX_SKILL_FILE_BYTES) {
    throw new AppError({
      code: 'SKILL_PACKAGE_FILE_TOO_LARGE',
      message: `技能文件 ${path} 超过 2 MB 限制。`,
      status: 413,
    })
  }
  const bytes = new Uint8Array(await response.arrayBuffer())
  if (bytes.byteLength > MAX_SKILL_FILE_BYTES) {
    throw new AppError({
      code: 'SKILL_PACKAGE_FILE_TOO_LARGE',
      message: `技能文件 ${path} 超过 2 MB 限制。`,
      status: 413,
    })
  }
  return bytes
}

async function mapWithConcurrency<T, R>(
  items: T[],
  limit: number,
  run: (item: T) => Promise<R>,
) {
  const results = new Array<R>(items.length)
  let next = 0
  const workers = Array.from(
    { length: Math.min(limit, items.length) },
    async () => {
      while (next < items.length) {
        const index = next
        next += 1
        const item = items[index]
        if (item !== undefined) results[index] = await run(item)
      }
    },
  )
  await Promise.all(workers)
  return results
}

async function downloadZipball(
  location: SkillSourceLocation,
  commit: string,
  deps: SkillImportDependencies,
) {
  const response = await githubRequest(
    `https://api.github.com/repos/${location.owner}/${location.repo}/zipball/${commit}`,
    deps,
  )
  const declared = Number(response.headers.get('content-length') ?? 0)
  if (declared > MAX_PACKAGE_BYTES) {
    throw new AppError({
      code: 'SKILL_PACKAGE_TOO_LARGE',
      message: '技能仓库压缩包超过 20 MB 限制。',
      status: 413,
    })
  }
  const bytes = new Uint8Array(await response.arrayBuffer())
  if (bytes.byteLength > MAX_PACKAGE_BYTES) {
    throw new AppError({
      code: 'SKILL_PACKAGE_TOO_LARGE',
      message: '技能仓库压缩包超过 20 MB 限制。',
      status: 413,
    })
  }
  return bytes
}

async function githubJson(url: string, deps: SkillImportDependencies) {
  const response = await githubRequest(url, deps)
  const declared = Number(response.headers.get('content-length') ?? 0)
  if (declared > MAX_JSON_BYTES) {
    throw new AppError({
      code: 'SKILL_GITHUB_RESPONSE_TOO_LARGE',
      message: 'GitHub API 响应过大。',
      status: 502,
    })
  }
  const text = await response.text()
  if (Buffer.byteLength(text, 'utf8') > MAX_JSON_BYTES) {
    throw new AppError({
      code: 'SKILL_GITHUB_RESPONSE_TOO_LARGE',
      message: 'GitHub API 响应过大。',
      status: 502,
    })
  }
  try {
    return JSON.parse(text)
  } catch {
    throw new AppError({
      code: 'SKILL_GITHUB_RESPONSE_INVALID',
      message: 'GitHub API 返回了无法解析的响应。',
      status: 502,
    })
  }
}

async function githubRequest(
  url: string,
  deps: SkillImportDependencies,
  accept = 'application/vnd.github+json',
): Promise<Response> {
  let current = new URL(url)
  const token = deps.token ?? process.env.GITHUB_TOKEN ?? process.env.GH_TOKEN
  for (let redirect = 0; redirect < 6; redirect += 1) {
    if (!ALLOWED_HOSTS.has(current.hostname)) {
      throw new AppError({
        code: 'SKILL_GITHUB_HOST_NOT_ALLOWED',
        message: `GitHub 请求跳转到了不允许的主机：${current.hostname}`,
        status: 502,
      })
    }
    await assertPublicNetworkHost(current.hostname, {
      lookupImpl: deps.lookupImpl,
    })
    let response: Response
    try {
      response = await (deps.fetchImpl ?? fetchDirect)(current, {
        method: 'GET',
        headers: {
          Accept: accept,
          'User-Agent': 'ai-reflow-skill-import',
          'X-GitHub-Api-Version': '2022-11-28',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        redirect: 'manual',
        signal: AbortSignal.timeout(deps.timeoutMs ?? 30_000),
      })
    } catch (error) {
      if (error instanceof AppError) throw error
      if (error instanceof Error && error.name === 'TimeoutError') {
        throw new AppError({
          code: 'SKILL_GITHUB_TIMEOUT',
          message: 'GitHub 请求超时。',
          status: 504,
        })
      }
      throw new AppError({
        code: 'SKILL_GITHUB_NETWORK_FAILED',
        message: '无法连接 GitHub。',
        status: 502,
      })
    }
    if (response.status >= 300 && response.status < 400) {
      const location = response.headers.get('location')
      if (!location) {
        throw new AppError({
          code: 'SKILL_GITHUB_REDIRECT_INVALID',
          message: 'GitHub 返回了缺少 Location 的跳转。',
          status: 502,
        })
      }
      current = new URL(location, current)
      continue
    }
    if (response.status === 404) {
      throw new AppError({
        code: 'SKILL_SOURCE_NOT_FOUND',
        message: 'GitHub 仓库或 ref 不存在，或不是公开仓库。',
        status: 404,
      })
    }
    if (response.status === 403 || response.status === 429) {
      const remaining = response.headers.get('x-ratelimit-remaining')
      throw new AppError({
        code: 'SKILL_GITHUB_RATE_LIMITED',
        message: remaining === '0'
          ? 'GitHub API 速率限制已用尽，请配置 GITHUB_TOKEN 后重试。'
          : 'GitHub 暂时拒绝了请求，请稍后重试。',
        status: 429,
      })
    }
    if (!response.ok) {
      throw new AppError({
        code: 'SKILL_GITHUB_UPSTREAM_ERROR',
        message: `GitHub 返回 ${response.status}。`,
        status: 502,
      })
    }
    return response
  }
  throw new AppError({
    code: 'SKILL_GITHUB_REDIRECT_LOOP',
    message: 'GitHub 跳转次数过多。',
    status: 502,
  })
}

function readExtraContainers(archive: Record<string, Uint8Array>) {
  const raw = readTextFile(archive, 'skills.sh.json')
  return raw ? parseSkillsShPaths(raw) : []
}

function readTextFile(
  archive: Record<string, Uint8Array>,
  path: string,
) {
  const file = archive[path]
  if (!file || file.includes(0)) return undefined
  return new TextDecoder().decode(file)
}

function collectSkillFiles(
  archive: Record<string, Uint8Array>,
  dir: string,
): SkillFileEntry[] {
  const prefix = dir ? `${dir}/` : ''
  const entries: SkillFileEntry[] = []
  for (const [path, content] of Object.entries(archive)) {
    if (!path.startsWith(prefix)) continue
    const relative = path.slice(prefix.length)
    if (!relative || relative.split('/').some((part) => SKIP_DIRS.has(part))) {
      continue
    }
    if (!isAllowedSkillFile(relative)) continue
    const extension = extensionOf(relative)
    if (NESTED_ARCHIVE_EXTENSIONS.has(extension)) {
      throw new AppError({
        code: 'SKILL_PACKAGE_ARCHIVE_NESTED',
        message: `技能包内不允许嵌套压缩包：${relative}`,
        status: 422,
      })
    }
    if (EXECUTABLE_EXTENSIONS.has(extension)) {
      throw new AppError({
        code: 'SKILL_PACKAGE_EXECUTABLE',
        message: `技能包内不允许可执行文件：${relative}`,
        status: 422,
      })
    }
    if (content.byteLength > MAX_SKILL_FILE_BYTES) {
      throw new AppError({
        code: 'SKILL_PACKAGE_FILE_TOO_LARGE',
        message: `技能文件 ${relative} 超过 2 MB 限制。`,
        status: 413,
      })
    }
    if (entries.length >= MAX_FILES_PER_SKILL) {
      throw new AppError({
        code: 'SKILL_PACKAGE_TOO_MANY_FILES',
        message: `单个技能文件数超过 ${MAX_FILES_PER_SKILL} 个限制。`,
        status: 413,
      })
    }
    const text = !content.includes(0)
    entries.push({
      path: relative,
      size: content.byteLength,
      sha256: createHash('sha256').update(content).digest('hex'),
      ...(text
        ? {
            text: new TextDecoder()
              .decode(content)
              .slice(0, MAX_PREVIEW_TEXT_BYTES),
          }
        : { binary: true }),
    })
  }
  return entries.sort((left, right) => left.path.localeCompare(right.path))
}

/**
 * 技能包允许的普通文件范围。
 *
 * 仓库根技能只收集约定目录，避免把整个仓库打进技能包。
 *
 * @param path 技能目录内相对路径。
 * @returns 是否允许进入技能包。
 */
function isAllowedSkillFile(path: string) {
  if (path.includes('\0') || path.split('/').some((part) =>
    !part || part === '.' || part === '..'
  )) {
    return false
  }
  if (/^skill\.md$/i.test(path)) return true
  if (/^license(\.md|\.txt)?$/i.test(path)) return true
  if (/^scripts\/.+\.py$/i.test(path)) return true
  if (/^references\/.+/.test(path)) return true
  if (/^assets\/.+/.test(path)) return true
  return false
}

function readScriptDeclarations(
  data: Record<string, unknown>,
  files: SkillFileEntry[],
): SkillScriptDeclaration[] {
  const extension = data['x-reflow']
  const rawScripts =
    extension
    && typeof extension === 'object'
    && !Array.isArray(extension)
    && Array.isArray((extension as Record<string, unknown>).scripts)
      ? (extension as { scripts: unknown[] }).scripts
      : []
  const scripts: SkillScriptDeclaration[] = []
  for (const raw of rawScripts) {
    const parsed = skillScriptDeclarationSchema.safeParse(raw)
    if (!parsed.success) continue
    if (
      !parsed.data.path.startsWith('scripts/')
      || !parsed.data.path.endsWith('.py')
      || parsed.data.path.includes('..')
      || !files.some((file) => file.path === parsed.data.path)
    ) {
      continue
    }
    scripts.push(parsed.data)
  }
  return scripts
}

function matchesSkillSlug(
  expected: string,
  slug: string,
  dir: string,
) {
  const normalized = expected.toLowerCase()
  return slug === slugifySkillName(normalized)
    || dir.split('/').at(-1)?.toLowerCase() === normalized
}

function firstParagraph(body: string) {
  return body
    .split(/\n\s*\n/)
    .map((part) => part.trim())
    .find((part) => part && !part.startsWith('#'))
    ?.slice(0, 500) ?? ''
}

function extensionOf(path: string) {
  const name = path.split('/').at(-1) ?? ''
  const index = name.lastIndexOf('.')
  return index >= 0 ? name.slice(index).toLowerCase() : ''
}

function joinSkillPath(dir: string, path: string) {
  return dir ? `${dir}/${path}` : path
}
