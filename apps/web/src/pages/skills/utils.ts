import type {
  SkillAuditFilter,
  SkillEntry,
  SkillMarketFilters,
  SkillSortMode,
  SkillType,
  SkillTypeMeta,
  SkillTypeOption,
} from './types'

const skillTypes: SkillType[] = [
  'prompt',
  'tool',
  'code',
  'script',
  'hybrid',
]

const typeMeta: Record<SkillType, SkillTypeMeta> = {
  prompt: {
    label: '提示型技能',
    description: '为模型补充任务方法、输出约束与领域知识。',
    icon: 'prompt',
    accent: 'violet',
  },
  tool: {
    label: '工具技能',
    description: '组合已接入工具，按固定步骤完成受控操作。',
    icon: 'tool',
    accent: 'mint',
  },
  code: {
    label: '代码技能',
    description: '通过隔离执行环境完成确定性的计算与文件处理。',
    icon: 'code',
    accent: 'amber',
  },
  script: {
    label: '脚本技能',
    description: '包含 Python 脚本，需要 P1 隔离 Runner 才能运行。',
    icon: 'script',
    accent: 'amber',
  },
  hybrid: {
    label: '混合技能',
    description: '同时包含提示与脚本能力。',
    icon: 'script',
    accent: 'amber',
  },
}

const visibilityLabels: Record<string, string> = {
  official: '官方',
  verified: '已验证',
  community: '社区',
}

export const skillTypeOptions: SkillTypeOption[] = [
  { value: 'all', label: '全部分类' },
  ...skillTypes.map((type) => ({
    value: type,
    label: typeMeta[type].label,
  })),
]

export const skillAuditOptions: Array<{
  value: SkillAuditFilter
  label: string
}> = [
  { value: 'all', label: '全部审计' },
  { value: 'pass', label: '通过' },
  { value: 'warn', label: '需复核' },
  { value: 'fail', label: '高风险' },
  { value: 'unknown', label: '未审计' },
]

export const skillSortOptions: Array<{
  value: SkillSortMode
  label: string
}> = [
  { value: 'name', label: '名称排序' },
  { value: 'installs', label: '安装量排序' },
  { value: 'updated', label: '最近更新' },
]

/**
 * 将目录中的类型字符串收敛为页面支持的类型。
 *
 * @param value 服务端返回的技能类型。
 * @returns 已知类型或 undefined。
 */
export function normalizeSkillType(value: string): SkillType | undefined {
  return skillTypes.includes(value as SkillType)
    ? value as SkillType
    : undefined
}

/**
 * 返回技能类型对应的展示信息。
 *
 * @param value 技能类型。
 * @returns 类型标签、说明与视觉标记。
 */
export function skillTypeMeta(value: string): SkillTypeMeta {
  return typeMeta[normalizeSkillType(value) ?? 'prompt']
}

/**
 * 返回技能来源的中文标签。
 *
 * @param value 服务端返回的可见性。
 * @returns 来源标签。
 */
export function skillVisibilityLabel(value: string) {
  return visibilityLabels[value] ?? '社区'
}

/**
 * 判断技能是否来自当前用户的本地上传。
 *
 * @param value 技能来源。
 * @returns 是否为本地技能。
 */
export function isLocalSkillSource(value: string) {
  return value.startsWith('local/')
}

/**
 * 将内部租户来源转换为可读标签。
 *
 * @param value 技能来源。
 * @returns 展示文本。
 */
export function skillSourceLabel(value: string) {
  return isLocalSkillSource(value) ? '本地导入' : value
}

/**
 * 返回审计状态的中文标签。
 *
 * @param value 审计状态。
 * @returns 展示标签。
 */
export function skillAuditLabel(value: string) {
  if (value === 'pass') return '审计通过'
  if (value === 'warn') return '需复核'
  if (value === 'fail') return '高风险'
  return '未审计'
}

/**
 * 返回审计状态对应的颜色类。
 *
 * @param value 审计状态。
 * @returns Tailwind 颜色类。
 */
export function skillAuditTone(value: string) {
  if (value === 'pass') return 'text-success bg-success-soft'
  if (value === 'warn') return 'text-warning bg-warning-soft'
  if (value === 'fail') return 'text-danger bg-danger-soft'
  return 'text-subtle bg-[var(--surface-3)]'
}

/**
 * 按关键词、分类与来源筛选技能目录。
 *
 * @param entries 技能目录。
 * @param filters 当前筛选条件。
 * @returns 匹配的技能。
 */
export function filterSkillEntries(
  entries: SkillEntry[],
  filters: SkillMarketFilters,
) {
  const keyword = filters.search.trim().toLowerCase()
  return entries.filter((entry) => {
    if (filters.type !== 'all' && entry.type !== filters.type) return false
    if (filters.source !== 'all' && entry.source !== filters.source) {
      return false
    }
    if (!keyword) return true
    return [
      entry.id,
      entry.name,
      entry.publisher,
      entry.summary,
      entry.source,
      skillTypeMeta(entry.type).label,
    ].some((value) => value.toLowerCase().includes(keyword))
  })
}

/**
 * 按名称、安装量或更新时间排序。
 *
 * @param entries 技能目录。
 * @param sort 排序方式。
 * @returns 排序后的副本。
 */
export function sortSkillEntries(
  entries: SkillEntry[],
  sort: SkillSortMode,
) {
  return [...entries].sort((left, right) => {
    if (sort === 'installs') {
      return right.installCount - left.installCount
        || left.name.localeCompare(right.name, 'zh-CN')
    }
    if (sort === 'updated') {
      return (right.firstSeenAt ?? '').localeCompare(left.firstSeenAt ?? '')
        || left.name.localeCompare(right.name, 'zh-CN')
    }
    return left.name.localeCompare(right.name, 'zh-CN')
  })
}

/**
 * 统计技能类型数量。
 *
 * @param entries 技能目录。
 * @returns 全部与各类型数量。
 */
export function skillTypeCounts(entries: SkillEntry[]) {
  return {
    all: entries.length,
    prompt: entries.filter((entry) => entry.type === 'prompt').length,
    tool: entries.filter((entry) => entry.type === 'tool').length,
    code: entries.filter((entry) => entry.type === 'code').length,
    script: entries.filter((entry) => entry.type === 'script').length,
    hybrid: entries.filter((entry) => entry.type === 'hybrid').length,
  }
}

/**
 * 格式化数字，保持榜单在窄屏下可读。
 *
 * @param value 数字。
 * @returns 紧凑文本。
 */
export function compactNumber(value: number) {
  return new Intl.NumberFormat('zh-CN', {
    notation: value >= 1000 ? 'compact' : 'standard',
    maximumFractionDigits: 1,
  }).format(value)
}
