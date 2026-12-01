import type {
  SkillEntry,
  SkillMarketFilters,
  SkillSortMode,
  SkillType,
  SkillTypeMeta,
  SkillTypeOption,
  SkillVisibility,
} from './types'

const skillTypes: SkillType[] = ['prompt', 'tool', 'code']
const skillVisibilities: SkillVisibility[] = [
  'official',
  'verified',
  'community',
]

const typeMeta: Record<SkillType, SkillTypeMeta> = {
  prompt: {
    label: '提示词技能',
    shortLabel: '提示词',
    description: '为模型补充任务方法、输出约束与领域知识。',
    icon: 'prompt',
    accent: 'violet',
  },
  tool: {
    label: '工具技能',
    shortLabel: '工具',
    description: '组合已接入工具，按固定步骤完成受控操作。',
    icon: 'tool',
    accent: 'mint',
  },
  code: {
    label: '代码技能',
    shortLabel: '代码',
    description: '通过隔离执行环境完成确定性的计算与文件处理。',
    icon: 'code',
    accent: 'amber',
  },
}

const visibilityLabels: Record<SkillVisibility, string> = {
  official: '官方',
  verified: '已验证',
  community: '社区',
}

export const skillTypeOptions: SkillTypeOption[] = [
  { value: 'all', label: '全部' },
  ...skillTypes.map((type) => ({
    value: type,
    label: typeMeta[type].shortLabel,
  })),
]

export const skillVisibilityOptions = [
  { value: 'all', label: '全部来源' },
  ...skillVisibilities.map((visibility) => ({
    value: visibility,
    label: visibilityLabels[visibility],
  })),
]

export const skillSortOptions: Array<{
  value: SkillSortMode
  label: string
}> = [
  { value: 'name', label: '名称排序' },
  { value: 'publisher', label: '发布者排序' },
  { value: 'version', label: '版本排序' },
]

/**
 * 将目录中的类型字符串收敛为页面支持的三类技能。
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
 * 将目录中的来源字符串收敛为页面支持的来源枚举。
 *
 * @param value 服务端返回的可见性。
 * @returns 已知来源或 undefined。
 */
export function normalizeSkillVisibility(
  value: string,
): SkillVisibility | undefined {
  return skillVisibilities.includes(value as SkillVisibility)
    ? value as SkillVisibility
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
  return visibilityLabels[normalizeSkillVisibility(value) ?? 'community']
}

/**
 * 按关键词、类型与来源筛选技能目录。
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
    if (
      filters.visibility !== 'all'
      && entry.visibility !== filters.visibility
    ) {
      return false
    }
    if (!keyword) return true
    return [
      entry.id,
      entry.name,
      entry.publisher,
      entry.summary,
      skillTypeMeta(entry.type).label,
      skillVisibilityLabel(entry.visibility),
    ].some((value) => value.toLowerCase().includes(keyword))
  })
}

/**
 * 按名称、发布者或版本对技能目录排序。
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
    if (sort === 'publisher') {
      return left.publisher.localeCompare(right.publisher, 'zh-CN')
        || left.name.localeCompare(right.name, 'zh-CN')
    }
    if (sort === 'version') {
      return right.version.localeCompare(left.version, undefined, {
        numeric: true,
      }) || left.name.localeCompare(right.name, 'zh-CN')
    }
    return left.name.localeCompare(right.name, 'zh-CN')
  })
}

/**
 * 统计技能类型数量，用于分类切换时给出稳定的范围提示。
 *
 * @param entries 技能目录。
 * @returns 全部与各技能类型数量。
 */
export function skillTypeCounts(entries: SkillEntry[]) {
  return {
    all: entries.length,
    prompt: entries.filter((entry) => entry.type === 'prompt').length,
    tool: entries.filter((entry) => entry.type === 'tool').length,
    code: entries.filter((entry) => entry.type === 'code').length,
  }
}
