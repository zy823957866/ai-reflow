export type ImageGenerationReferenceSource = 'upload' | 'url' | 'variable'
export type ImageGenerationSizeMode = 'ratio' | 'custom'
export type ImageGenerationAspectRatio = '1:1' | '4:3' | '3:4' | '16:9' | '9:16'
export type ImageGenerationResolution = '1K' | '2K' | '4K'
export type ImageGenerationQuality = 'auto' | 'low' | 'medium' | 'high'

export interface ImageGenerationReference extends Record<string, unknown> {
  id: string
  source: ImageGenerationReferenceSource
  value: string
  name?: string
  mime?: string
  size?: number
  url?: string
}

export interface ImageGenerationNodeConfig extends Record<string, unknown> {
  modelConnectionId: string
  model: string
  prompt: string
  negativePrompt: string
  referenceImages: ImageGenerationReference[]
  sizeMode: ImageGenerationSizeMode
  aspectRatio: ImageGenerationAspectRatio
  width: number
  height: number
  resolution: ImageGenerationResolution
  quality: ImageGenerationQuality
  count: number
  watermark: boolean
  seed: number | null
  timeoutMs: number
  retryCount: 0 | 1
}

export const IMAGE_GENERATION_DEFAULTS: ImageGenerationNodeConfig = {
  modelConnectionId: '',
  model: '',
  prompt: '',
  negativePrompt: '',
  referenceImages: [],
  sizeMode: 'ratio',
  aspectRatio: '1:1',
  width: 1024,
  height: 1024,
  resolution: '2K',
  quality: 'auto',
  count: 1,
  watermark: false,
  seed: null,
  timeoutMs: 600000,
  retryCount: 0,
}

const ASPECT_RATIOS: ImageGenerationAspectRatio[] = ['1:1', '4:3', '3:4', '16:9', '9:16']
const RESOLUTIONS: ImageGenerationResolution[] = ['1K', '2K', '4K']
const QUALITIES: ImageGenerationQuality[] = ['auto', 'low', 'medium', 'high']
const MAX_IMAGES = 15
const MAX_SEED = 2_147_483_647

/**
 * 将旧版或缺失的图像生成配置补齐为面板契约。
 *
 * @param value 原始节点配置。
 * @returns 已归一化的配置。
 */
export function normalizeImageGenerationNodeConfig(
  value: Record<string, unknown>,
): ImageGenerationNodeConfig {
  return {
    modelConnectionId: text(value.modelConnectionId).trim(),
    model: text(value.model).trim(),
    prompt: text(value.prompt),
    negativePrompt: text(value.negativePrompt),
    referenceImages: normalizeReferences(value.referenceImages),
    sizeMode: value.sizeMode === 'custom' ? 'custom' : 'ratio',
    aspectRatio: enumValue(value.aspectRatio, ASPECT_RATIOS, '1:1'),
    width: dimensionOrDefault(value.width),
    height: dimensionOrDefault(value.height),
    resolution: enumValue(value.resolution, RESOLUTIONS, '2K'),
    quality: enumValue(value.quality, QUALITIES, 'auto'),
    count: validCount(value.count) ? value.count : 1,
    watermark: value.watermark === true,
    seed: validSeed(value.seed) ? value.seed : null,
    timeoutMs: validTimeout(value.timeoutMs) ? value.timeoutMs : 600000,
    retryCount: value.retryCount === 1 ? 1 : 0,
  }
}

/**
 * 校验用户输入的图像生成配置。
 *
 * @param value 原始节点配置。
 * @returns 以字段名为键的中文错误信息。
 */
export function validateImageGenerationNodeConfig(
  value: Record<string, unknown>,
): Record<string, string> {
  const errors: Record<string, string> = {}
  if (!text(value.modelConnectionId).trim()) {
    errors.modelConnectionId = '请选择模型连接。'
  }
  if (!text(value.model).trim()) {
    errors.model = '请选择或填写图像模型 ID。'
  }
  if (!text(value.prompt).trim()) {
    errors.prompt = '请填写图像生成提示词。'
  }
  const references = Array.isArray(value.referenceImages)
    ? value.referenceImages
    : []
  if (references.length > MAX_IMAGES) {
    errors.referenceImages = '参考图最多 15 张。'
  } else if (references.some(isBlankReference)) {
    errors.referenceImages = '请填写参考图地址，或移除空白参考图。'
  }
  const count = value.count === undefined || value.count === null
    ? 1
    : value.count
  if (!validCount(count)) {
    errors.count = '生成数量必须是 1 到 15 的整数。'
  } else if (references.length + count > MAX_IMAGES && !errors.referenceImages) {
    errors.referenceImages = '参考图数量与生成数量合计不能超过 15。'
  }
  if (value.sizeMode === 'custom') {
    if (value.width !== undefined && !validDimension(value.width)) {
      errors.width = '自定义宽度必须是 64 到 8192 之间的 16 的倍数。'
    }
    if (value.height !== undefined && !validDimension(value.height)) {
      errors.height = '自定义高度必须是 64 到 8192 之间的 16 的倍数。'
    }
  } else if (
    value.aspectRatio !== undefined
    && value.aspectRatio !== ''
    && !ASPECT_RATIOS.includes(value.aspectRatio as ImageGenerationAspectRatio)
  ) {
    errors.aspectRatio = '图片比例必须为 1:1、4:3、3:4、16:9 或 9:16。'
  }
  if (
    value.seed !== undefined
    && value.seed !== null
    && value.seed !== ''
    && !validSeed(value.seed)
  ) {
    errors.seed = '随机种子必须是 0 到 2147483647 的整数。'
  }
  if (value.timeoutMs !== undefined && !validTimeout(value.timeoutMs)) {
    errors.timeoutMs = '超时必须是 1 到 900 秒的整数。'
  }
  if (
    value.retryCount !== undefined
    && value.retryCount !== 0
    && value.retryCount !== 1
  ) {
    errors.retryCount = '失败重试只能是 0 或 1 次。'
  }
  return errors
}

/**
 * 从供应商模型列表中挑选适合图像生成的模型。
 *
 * @param models 连接返回的模型标识。
 * @param defaultModel 连接当前配置的默认模型。
 * @returns 优先使用默认图像模型，其次返回首个图像模型。
 */
export function chooseImageModel(
  models: string[],
  defaultModel = '',
) {
  if (
    defaultModel
    && models.includes(defaultModel)
    && isImageModelId(defaultModel)
  ) {
    return defaultModel
  }
  return models.find(isImageModelId) ?? ''
}

/**
 * 判断模型标识是否属于常见的图像生成模型。
 *
 * @param value 供应商标识或连接默认模型。
 * @returns 是否可作为图像生成模型。
 */
export function isImageModelId(value: string) {
  return /(?:image|imagine|flux|sdxl|dall-e|seedream|kolors|recraft|ideogram|stable-diffusion|wanx)/i
    .test(value)
}

function normalizeReferences(value: unknown): ImageGenerationReference[] {
  if (!Array.isArray(value)) return []
  const references: ImageGenerationReference[] = []
  for (const [index, item] of value.entries()) {
    if (!isRecord(item)) continue
    const source =
      item.source === 'upload'
      || item.source === 'variable'
      || item.source === 'url'
        ? item.source
        : null
    if (!source) continue
    const itemValue = text(item.value) || text(item.url)
    if (source === 'upload' && !itemValue.trim()) continue
    const reference: ImageGenerationReference = {
      id: text(item.id) || `ref_${index + 1}`,
      source,
      value: itemValue,
    }
    if (text(item.name)) reference.name = text(item.name)
    if (text(item.mime)) reference.mime = text(item.mime)
    if (typeof item.size === 'number' && item.size >= 0) {
      reference.size = item.size
    }
    if (text(item.url)) reference.url = text(item.url)
    references.push(reference)
  }
  return references
}

function validCount(value: unknown): value is number {
  return (
    typeof value === 'number'
    && Number.isInteger(value)
    && value >= 1
    && value <= MAX_IMAGES
  )
}

function isBlankReference(value: unknown) {
  if (!isRecord(value)) return false
  if (value.source === 'upload') return false
  return !text(value.value).trim() && !text(value.url).trim()
}

function validDimension(value: unknown): value is number {
  return (
    typeof value === 'number'
    && Number.isInteger(value)
    && value >= 64
    && value <= 8192
    && value % 16 === 0
  )
}

function dimensionOrDefault(value: unknown) {
  return validDimension(value) ? value : 1024
}

function validSeed(value: unknown): value is number {
  return (
    typeof value === 'number'
    && Number.isInteger(value)
    && value >= 0
    && value <= MAX_SEED
  )
}

function validTimeout(value: unknown): value is number {
  return (
    typeof value === 'number'
    && Number.isInteger(value)
    && value >= 1000
    && value <= 900000
  )
}

function enumValue<T extends string>(
  value: unknown,
  allowed: T[],
  fallback: T,
): T {
  return typeof value === 'string' && allowed.includes(value as T)
    ? value as T
    : fallback
}

function text(value: unknown) {
  return typeof value === 'string' ? value : ''
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value)
}
