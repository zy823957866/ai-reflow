import {
  BaseNodeExecutor,
  NodeExecutionError,
  resolveVariables,
  type ImageGenerationQuality,
  type ImageGenerationResolution,
  type ImageGenerationRuntimeInput,
  type NodeExecutionContext,
} from '@ai-reflow/core'

type NodeConfig = Record<string, unknown>

const ASPECT_RATIOS = ['1:1', '4:3', '3:4', '16:9', '9:16'] as const
const RESOLUTIONS = ['1K', '2K', '4K'] as const
const QUALITIES = ['auto', 'low', 'medium', 'high'] as const

/**
 * 图像生成节点执行器。
 */
export class ImageGenerationExecutor extends BaseNodeExecutor<NodeConfig> {
  readonly type = 'image-generation'

  protected async doExecute(
    context: NodeExecutionContext,
    config: NodeConfig,
  ) {
    if (context.signal.aborted) throw cancelledError()
    const resolved = resolveVariables(config, scopeOf(context), {
      missingStrategy: 'keep',
    }) as NodeConfig
    const connectionId = requiredText(
      resolved.modelConnectionId,
      'IMAGE_MODEL_REQUIRED',
      '请选择用于图像生成的模型连接。',
    )
    const prompt = requiredText(
      resolved.prompt,
      'IMAGE_PROMPT_REQUIRED',
      '请填写图像生成提示词。',
    )
    const count = normalizeCount(resolved.count)
    const referenceImages = normalizeReferenceImages(resolved.referenceImages)
    if (referenceImages.length + count > 15) {
      throw imageError(
        'IMAGE_REFERENCE_LIMIT',
        '参考图数量与生成数量合计不能超过 15。',
      )
    }
    const size = normalizeSize(resolved)
    const resolution = enumValue(
      resolved.resolution,
      RESOLUTIONS,
      '2K',
      'IMAGE_SIZE_INVALID',
      '分辨率必须为 1K、2K 或 4K。',
    )
    const quality = enumValue(
      resolved.quality,
      QUALITIES,
      'auto',
      'IMAGE_REQUEST_FAILED',
      '图像质量必须为 auto、low、medium 或 high。',
    )
    const seed = normalizeSeed(resolved.seed)
    const model =
      typeof resolved.model === 'string' && resolved.model.trim()
        ? resolved.model.trim()
        : undefined
    const negativePrompt =
      typeof resolved.negativePrompt === 'string'
      && resolved.negativePrompt.trim()
        ? resolved.negativePrompt
        : undefined
    const timeoutMs = normalizeTimeout(resolved.timeoutMs)
    const retryCount = resolved.retryCount === 1 ? 1 : 0
    const runtime = context.services?.images
    if (!runtime) {
      throw imageError(
        'IMAGE_REQUEST_FAILED',
        '图像生成运行时未启用。',
      )
    }
    const input: ImageGenerationRuntimeInput = {
      connectionId,
      ...(model ? { model } : {}),
      prompt,
      ...(negativePrompt ? { negativePrompt } : {}),
      referenceImages,
      size,
      resolution,
      quality,
      count,
      watermark: resolved.watermark === true,
      ...(seed !== undefined ? { seed } : {}),
      timeoutMs,
      signal: context.signal,
    }
    const result = await generateWithRetry(
      runtime,
      input,
      retryCount,
      context.signal,
      context.currentNodeId,
    )
    if (result.images.length !== count) {
      throw new NodeExecutionError({
        code: 'IMAGE_PARTIAL_RESULT',
        message: `图像生成结果不完整：请求 ${count} 张，实际返回 ${result.images.length} 张。`,
        nodeId: context.currentNodeId,
        nodeType: this.type,
        retryable: false,
      })
    }
    return {
      output: {
        data: result.images,
        msg: 'success',
        isSuccess: true,
        errorBody: undefined,
        model: result.model,
        ...(result.usage ? { usage: result.usage } : {}),
      },
    }
  }
}

async function generateWithRetry(
  runtime: NonNullable<NodeExecutionContext['services']>['images'],
  input: ImageGenerationRuntimeInput,
  retryCount: number,
  signal: AbortSignal,
  nodeId?: string,
) {
  if (!runtime) {
    throw imageError('IMAGE_REQUEST_FAILED', '图像生成运行时未启用。')
  }
  let retries = 0
  while (true) {
    try {
      return await runtime.generate(input)
    } catch (error) {
      const normalized = normalizeRuntimeError(error, signal, nodeId)
      if (!normalized.retryable || retries >= retryCount) throw normalized
      retries += 1
      await waitForRetry(signal)
    }
  }
}

function normalizeRuntimeError(
  error: unknown,
  signal: AbortSignal,
  nodeId?: string,
) {
  if (signal.aborted) return cancelledError(nodeId)
  if (error instanceof NodeExecutionError) return error
  return new NodeExecutionError({
    code: 'IMAGE_REQUEST_FAILED',
    message:
      error instanceof Error
        ? error.message
        : '图像生成请求失败。',
    nodeId,
    nodeType: 'image-generation',
    retryable: false,
  })
}

function waitForRetry(signal: AbortSignal) {
  return new Promise<void>((resolve, reject) => {
    if (signal.aborted) {
      reject(cancelledError())
      return
    }
    const timer = setTimeout(resolve, 1000)
    signal.addEventListener('abort', () => {
      clearTimeout(timer)
      reject(cancelledError())
    }, { once: true })
  })
}

function normalizeCount(value: unknown) {
  const count = value === undefined || value === null ? 1 : value
  if (
    typeof count !== 'number'
    || !Number.isInteger(count)
    || count < 1
    || count > 15
  ) {
    throw imageError(
      'IMAGE_OUTPUT_LIMIT',
      '生成数量必须是 1 到 15 的整数。',
    )
  }
  return count
}

function normalizeSize(config: NodeConfig): ImageGenerationRuntimeInput['size'] {
  const mode = config.sizeMode === 'custom' ? 'custom' : 'ratio'
  if (mode === 'custom') {
    const width = dimension(config.width)
    const height = dimension(config.height)
    return { mode, width, height }
  }
  return {
    mode,
    aspectRatio: enumValue(
      config.aspectRatio,
      ASPECT_RATIOS,
      '1:1',
      'IMAGE_SIZE_INVALID',
      '图片比例必须为 1:1、4:3、3:4、16:9 或 9:16。',
    ),
  }
}

function dimension(value: unknown) {
  if (
    typeof value !== 'number'
    || !Number.isInteger(value)
    || value < 64
    || value > 8192
    || value % 16 !== 0
  ) {
    throw imageError(
      'IMAGE_SIZE_INVALID',
      '自定义宽高必须是 64 到 8192 之间的 16 的倍数。',
    )
  }
  return value
}

function normalizeSeed(value: unknown) {
  if (value === undefined || value === null || value === '') return undefined
  if (
    typeof value !== 'number'
    || !Number.isInteger(value)
    || value < 0
    || value > 2_147_483_647
  ) {
    throw imageError(
      'IMAGE_SEED_INVALID',
      '随机种子必须是 0 到 2147483647 的整数。',
    )
  }
  return value
}

function normalizeTimeout(value: unknown) {
  if (
    typeof value === 'number'
    && Number.isInteger(value)
    && value >= 1000
    && value <= 900_000
  ) {
    return value
  }
  return 600_000
}

function normalizeReferenceImages(value: unknown): unknown[] {
  const result: unknown[] = []
  const visit = (item: unknown) => {
    if (Array.isArray(item)) {
      item.forEach(visit)
      return
    }
    if (item === undefined || item === null || item === '') return
    if (typeof item === 'string') {
      if (item.trim()) {
        result.push({
          id: '',
          source: 'url',
          value: item.trim(),
        })
      }
      return
    }
    if (typeof item !== 'object') return
    const record = item as Record<string, unknown>
    if (Array.isArray(record.value)) {
      record.value.forEach(visit)
      return
    }
    if (
      record.id
      || record.url
      || record.value
      || record.name
    ) {
      result.push(record)
    }
  }
  visit(value)
  return result
}

function requiredText(
  value: unknown,
  code: string,
  message: string,
) {
  if (typeof value !== 'string' || !value.trim()) {
    throw imageError(code, message)
  }
  return value
}

function enumValue<T extends readonly string[]>(
  value: unknown,
  allowed: T,
  fallback: T[number],
  code: string,
  message: string,
): T[number] {
  if (value === undefined || value === null || value === '') return fallback
  if (typeof value === 'string' && allowed.includes(value)) {
    return value as T[number]
  }
  throw imageError(code, message)
}

function scopeOf(context: NodeExecutionContext): Record<string, unknown> {
  return {
    input: context.input,
    node: context.outputs,
    vars: context.variables,
    run: {
      id: context.runId,
      kind: context.runKind,
      trigger: context.trigger,
    },
    workflow: {
      id: context.workflowId,
      version: context.workflowVersionId,
    },
  }
}

function imageError(code: string, message: string) {
  return new NodeExecutionError({
    code,
    message,
    nodeType: 'image-generation',
    retryable: false,
  })
}

function cancelledError(nodeId?: string) {
  return new NodeExecutionError({
    code: 'IMAGE_GENERATION_CANCELLED',
    message: '图像生成已取消。',
    nodeId,
    nodeType: 'image-generation',
    retryable: false,
  })
}
