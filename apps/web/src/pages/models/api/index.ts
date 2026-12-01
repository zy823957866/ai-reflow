import {
  createModelConnection,
  deleteModelConnection,
  discoverModelConnection,
  listModelConnections,
  revealModelConnectionApiKey,
  testModelConnection,
  updateModelConnection,
  type ModelConnectionDto,
} from '@/services/reflowApi'

export type { ModelConnectionDto }
export {
  createModelConnection,
  deleteModelConnection,
  discoverModelConnection,
  listModelConnections,
  revealModelConnectionApiKey,
  testModelConnection,
  updateModelConnection,
}

export interface ModelConnectionItem extends ModelConnectionDto {
  testing?: boolean
}

export interface CreateModelConnectionInput {
  name: string
  provider: string
  baseUrl: string | null
  defaultModel: string
  contextWindow: number
  apiKey?: string
}

export interface UpdateModelConnectionInput
  extends Partial<CreateModelConnectionInput> {
  isDefault?: boolean
  clearApiKey?: boolean
}

export interface ModelConnectionFormValue
  extends CreateModelConnectionInput {
  clearApiKey?: boolean
}
