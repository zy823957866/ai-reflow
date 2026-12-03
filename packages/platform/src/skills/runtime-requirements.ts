import {
  AppError,
  type SkillRuntimeInstall,
  type SkillRuntimeRequirement,
} from '@ai-reflow/core'
import { parse as parseYaml } from 'yaml'

export interface ParsedSkillMarkdown {
  data: Record<string, unknown>
  body: string
}

/**
 * 解析 SKILL.md frontmatter。只接受 YAML，不执行任何脚本风格块。
 *
 * @param raw 文件文本。
 * @returns frontmatter 与正文。
 */
export function parseSkillMarkdown(raw: string): ParsedSkillMarkdown {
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
 * 读取 OpenClaw 技能声明的本机运行时依赖。
 *
 * 只保留受支持的 uv 安装方式和安全 binary 名，未知字段不会进入运行时。
 *
 * @param data SKILL.md frontmatter。
 * @returns 本机依赖声明；没有 binary 时返回 undefined。
 */
export function readSkillRuntimeRequirements(
  data: Record<string, unknown>,
): SkillRuntimeRequirement | undefined {
  const metadata = asRecord(data.metadata)
  const openclaw = asRecord(metadata.openclaw)
  const requires = asRecord(openclaw.requires)
  return buildRuntimeRequirement(requires.bins, openclaw.install)
}

/**
 * 归一化持久化的运行时声明。
 *
 * @param value 已保存的 runtime 字段。
 * @returns 合法声明；没有可执行 binary 时返回 undefined。
 */
export function normalizeSkillRuntimeRequirement(
  value: unknown,
): SkillRuntimeRequirement | undefined {
  const record = asRecord(value)
  return buildRuntimeRequirement(record.bins, record.installs)
}

function buildRuntimeRequirement(
  binsValue: unknown,
  installsValue: unknown,
): SkillRuntimeRequirement | undefined {
  const bins = normalizeBins(binsValue)
  if (!bins.length) return undefined
  const installs: SkillRuntimeInstall[] = []
  const rawInstalls = Array.isArray(installsValue) ? installsValue : []
  for (const raw of rawInstalls.slice(0, 10)) {
    const item = asRecord(raw)
    if (item.kind !== 'uv') continue
    const id = safeRuntimeName(item.id)
    const packageName = typeof item.package === 'string'
      ? item.package.trim().slice(0, 200)
      : ''
    const installBins = normalizeBins(item.bins)
    if (!id || !packageName || !installBins.length) continue
    installs.push({
      id,
      kind: 'uv',
      package: packageName,
      bins: installBins,
      ...(typeof item.label === 'string' && item.label.trim()
        ? { label: item.label.trim().slice(0, 200) }
        : {}),
    })
  }
  return { bins, installs }
}

/**
 * 从安装快照或版本清单中读取运行时依赖。
 *
 * 早期安装没有持久化 runtime，但文件快照仍包含 SKILL.md，因此回退解析
 * frontmatter。解析失败时按 prompt-only 处理，避免旧数据阻断安装列表。
 *
 * @param manifest 安装快照或版本清单。
 * @returns 运行时声明。
 */
export function deriveSkillRuntimeRequirement(
  manifest: Record<string, unknown>,
): SkillRuntimeRequirement | undefined {
  const persisted = normalizeSkillRuntimeRequirement(manifest.runtime)
  if (persisted) return persisted

  const files = Array.isArray(manifest.files) ? manifest.files : []
  const skillMarkdown = files.find((file) => {
    const record = asRecord(file)
    return typeof record.text === 'string'
      && typeof record.path === 'string'
      && record.path.split('/').at(-1)?.toLowerCase() === 'skill.md'
  })
  if (!skillMarkdown) return undefined
  try {
    const parsed = parseSkillMarkdown(
      (skillMarkdown as Record<string, unknown>).text as string,
    )
    return readSkillRuntimeRequirements(parsed.data)
  } catch {
    return undefined
  }
}

function normalizeBins(value: unknown): string[] {
  if (!Array.isArray(value)) return []
  const result: string[] = []
  for (const item of value.slice(0, 20)) {
    if (typeof item !== 'string') continue
    const bin = item.trim()
    if (!/^[A-Za-z0-9._-]+$/.test(bin) || result.includes(bin)) continue
    result.push(bin)
  }
  return result
}

function safeRuntimeName(value: unknown) {
  if (typeof value !== 'string') return ''
  const normalized = value.trim()
  return /^[A-Za-z0-9._-]+$/.test(normalized)
    ? normalized.slice(0, 120)
    : ''
}

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? value as Record<string, unknown>
    : {}
}
