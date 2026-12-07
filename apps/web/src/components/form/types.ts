import type { SelectOption } from '@/shared/types'

export interface MultiSelectGroup {
  id: string
  label: string
  options: SelectOption[]
}
