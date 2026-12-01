import type {
  SkillDto,
  SkillDetailDto,
  SkillFileDto,
  SkillInstallDto,
  SkillPreviewSkillDto,
  SkillUpdateCheckDto,
} from '@/services/reflowApi'

export type SkillEntry = SkillDto
export type SkillDetail = SkillDetailDto
export type { SkillFileDto }
export type SkillInstall = SkillInstallDto
export type SkillPreviewSkill = SkillPreviewSkillDto
export type { SkillUpdateCheckDto }

export type SkillView = 'discover' | 'installed'
export type SkillType = 'prompt' | 'tool' | 'code' | 'script' | 'hybrid'
export type SkillTypeFilter = 'all' | SkillType
export type SkillSortMode = 'name' | 'installs' | 'updated'
export type SkillAuditFilter = 'all' | 'pass' | 'warn' | 'fail' | 'unknown'

export interface SkillMarketFilters {
  search: string
  type: SkillTypeFilter
  source: string
}

export interface SkillTypeOption {
  value: SkillTypeFilter
  label: string
}

export interface SkillTypeMeta {
  label: string
  description: string
  icon: 'prompt' | 'tool' | 'code' | 'script'
  accent: 'violet' | 'mint' | 'amber'
}

export interface SkillDraftSelection {
  skillIds: string[]
  highRiskConfirmed: boolean
  confirmationReason: string
}
