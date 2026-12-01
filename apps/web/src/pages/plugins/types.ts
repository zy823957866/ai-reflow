import type {
  DifyCredentialPreviewDto,
  DifyMarketItemDto,
  DifyMarketPageDto,
  DifyPluginPreviewDto,
  DifyToolPreviewDto,
  PluginAuditDto,
  PluginInstallDto,
  PluginInstallPlanDto,
  PluginMethodDescriptorDto,
  RegistryEntryDto,
} from '@/services/reflowApi'
import type { WorkflowCard } from '@/shared/types'

export type PluginEntry = RegistryEntryDto
export type PluginInstall = PluginInstallDto
export type PluginInstallPlan = PluginInstallPlanDto
export type PluginMethod = PluginMethodDescriptorDto
export type PluginAudit = PluginAuditDto
export type PluginWorkflow = WorkflowCard
export type DifyMarketItem = DifyMarketItemDto
export type DifyMarketPage = DifyMarketPageDto
export type DifyPluginPreview = DifyPluginPreviewDto
export type DifyToolPreview = DifyToolPreviewDto
export type DifyCredentialPreview = DifyCredentialPreviewDto
export type PluginMethodAddability =
  | 'install'
  | 'configure_credentials'
  | 'blocked'
  | 'add'
export type PluginStatusFilter =
  | 'all'
  | 'enabled'
  | 'disabled'
  | 'config_required'
  | 'failed'
export type PluginSortMode = 'popular' | 'updated' | 'name'

export interface PluginMarketFilters {
  search: string
  category: string
  status: PluginStatusFilter
  sort: PluginSortMode
}

export interface PluginCategoryOption {
  value: string
  label: string
  count: number
}

export interface PluginMethodReference {
  entry: PluginEntry
  method: PluginMethod
}

export type PluginImportInput = {
  kind: 'snapshot'
  snapshot: unknown
}

export interface PluginPlanRequest {
  entry: PluginEntry
  action: PluginInstallPlanDto['action']
}

export interface PluginCredentialRequest {
  entry: PluginEntry
  install: PluginInstall
}

export interface PluginParameterView {
  name: string
  label: string
  type: string
  required: boolean
  example?: string
  description?: string
}
