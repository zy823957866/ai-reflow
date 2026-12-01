import type { SkillDto } from '@/services/reflowApi'

export type SkillEntry = SkillDto
export type SkillType = 'prompt' | 'tool' | 'code'
export type SkillVisibility = 'official' | 'verified' | 'community'
export type SkillTypeFilter = 'all' | SkillType
export type SkillVisibilityFilter = 'all' | SkillVisibility
export type SkillSortMode = 'name' | 'publisher' | 'version'

export interface SkillMarketFilters {
  search: string
  type: SkillTypeFilter
  visibility: SkillVisibilityFilter
  sort: SkillSortMode
}

export interface SkillTypeOption {
  value: SkillTypeFilter
  label: string
}

export interface SkillTypeMeta {
  label: string
  shortLabel: string
  description: string
  icon: 'prompt' | 'tool' | 'code'
  accent: 'violet' | 'mint' | 'amber'
}
