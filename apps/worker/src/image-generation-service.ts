import {
  AppError,
  NodeExecutionError,
  type ImageGenerationRuntimeInput,
  type ImageGenerationRuntimeResult,
} from '@ai-reflow/core'
import {
  assertImageBytes,
  assertPublicNetworkHost,
  FileRepository,
  readModelApiKey,
  type DatabaseClient,
  type FileRecord,
  type FileReference,
  type ImageMime,
} from '@ai-reflow/platform'

const MAX_REFERENCE_BYTES = 20 * 1024 * 1024
const MAX_GENERATED_BYTES = 50 * 1024 * 1024
const MAX_REFERENCE_IMAGES = 15
const MAX_REDIRECTS = 3
const RESOLUTION_PIXELS: Record<string, number> = {
  '1K': 1024,
  '2K': 2048,
  '4K': 4096,
}

export interface ImageModelConnection {
  base_url: string | null
  default_model: string
  provider: string
  enabled: boolean
  credential_id: string | null
  credential_metadata: { type?: string } | null
}

export interface ImageFileStore {
  createFromBytes(input: {
    name: string
    mime: string
    bytes: Uint8Array
    source: 'upload' | 'generated'
    maxBytes?: number
  }): Promise<FileReference>
  getOwned(
    id: string,
  ): Promise<FileReference & { bytes: Uint8Array; source?: string }>
  getByIds(ids: string[]): Promise<FileRecord[]>
  removeOwned(id: string): Promise<void>
}

export interface ImageGenerationServiceOptions {
  sql: DatabaseClient
  userId: string
  fetchImpl?: typeof fetch
  fileStore?: ImageFileStore
  connectionLoader?: (
    connectionId: string,
  ) => Promise<ImageModelConnection | null | undefined>
  apiKeyResolver?: (
    connection: ImageModelConnection,
  ) => Promise<string | null | undefined>
  assertHost?: (hostname: string) => Promise<void>
}

interface LoadedReference {
  bytes: Uint8Array
  mime: ImageMime
  name: string
}

interface ResolvedSize {
  label: string
  width: number
  height: number
}

interface RawImage {
  bytes: Uint8Array
  mime?: ImageMime
  revisedPrompt?: string
}

type ChatDialect = 'dashscope' | 'openai'

interface RequestContext {
  baseUrl: string
  apiKey: string
  model: string
  responseModel?: string
  provider: 'openai' | 'custom'
  chatDialect: ChatDialect
  input: ImageGenerationRuntimeInput
  references: LoadedReference[]
  size: ResolvedSize
  fileStore: ImageFileStore
  fetchImpl: typeof fetch
  assertHost: (hostname: string) => Promise<void>
  signal: AbortSignal
  userSignal?: AbortSignal
  usage?: Record<string, unknown>
}

/**
 * 创建图像生成运行时服务，负责供应商请求、图片读取与文件持久化。
 *
 * @param options 数据库、当前用户与可注入的网络/存储依赖。
 * @returns `NodeRuntimeServices['images']` 端口实现。
 */
export function createImageGenerationService(
  options: ImageGenerationServiceOptions,
) {
  const fetchImpl = options.fetchImpl ?? fetch
  const fileStore = options.fileStore ?? new FileRepository(
    options.sql,
    options.userId,
  )
  const loadConnection = options.connectionLoader
    ?? ((connectionId: string) =>
      loadModelConnection(options.sql, options.userId, connectionId))
  const resolveApiKey = options.apiKeyResolver
    ?? ((connection: ImageModelConnection) =>
      loadModelApiKey(options.sql, options.userId, connection))
  const assertHost = options.assertHost
    ?? ((hostname: string) => assertPublicNetworkHost(hostname))

  return {
    /**
     * 生成并持久化一批图片。
     *
     * @param input 已归一化的节点运行参数。
     * @returns 持久化文件引用、模型与实际 usage。
     */
    async generate(
      input: ImageGenerationRuntimeInput,
    ): Promise<ImageGenerationRuntimeResult> {
      if (input.signal?.aborted) throw cancelledError()
      const connection = await loadConnection(input.connectionId)
      if (!connection?.enabled) {
        throw imageError(
          'IMAGE_CONNECTION_NOT_FOUND',
          `模型连接 ${input.connectionId} 不存在或未启用。`,
        )
      }
      const provider = normalizeProvider(connection.provider)
      if (!provider) {
        throw imageError(
          'IMAGE_PROVIDER_NOT_SUPPORTED',
          `模型供应商 ${connection.provider} 暂不支持图像生成，请改用 openai 或 custom 兼容连接。`,
        )
      }
      const apiKey = await resolveApiKey(connection)
      if (!apiKey) {
        throw imageError(
          'IMAGE_CREDENTIAL_MISSING',
          '模型连接缺少可用的服务端凭据。',
        )
      }
      const model = input.model?.trim() || connection.default_model?.trim()
      if (!model) {
        throw imageError('IMAGE_MODEL_REQUIRED', '请选择或填写图像模型 ID。')
      }
      if (!input.model?.trim() && !looksLikeImageModel(model)) {
        throw imageError(
          'IMAGE_MODEL_REQUIRED',
          `当前连接的默认模型 ${model} 不是图像模型，请在节点中填写图像模型 ID。`,
        )
      }
      if (!input.prompt?.trim()) {
        throw imageError('IMAGE_PROMPT_REQUIRED', '请填写图像生成提示词。')
      }
      const references = await loadReferences(
        input.referenceImages,
        {
          fileStore,
          fetchImpl,
          assertHost,
          userSignal: input.signal,
        },
      )
      if (references.length > MAX_REFERENCE_IMAGES) {
        throw imageError(
          'IMAGE_REFERENCE_LIMIT',
          `参考图最多 ${MAX_REFERENCE_IMAGES} 张。`,
        )
      }
      const baseUrl = (connection.base_url || 'https://api.openai.com/v1')
        .replace(/\/+$/, '')
      const chatDialect = resolveChatDialect(model, baseUrl)
      if (chatDialect === 'dashscope') {
        const referenceLimit = dashScopeReferenceLimit(model)
        if (references.length > referenceLimit) {
          throw imageError(
            'IMAGE_REFERENCE_LIMIT',
            `当前模型最多支持 ${referenceLimit} 张参考图。`,
          )
        }
      }
      const size = resolveSize(
        input.size,
        input.resolution,
        chatDialect === 'dashscope' ? 2048 * 2048 : Number.POSITIVE_INFINITY,
      )
      const timeoutMs = Math.max(1_000, Math.min(900_000, input.timeoutMs))
      const signal = input.signal
        ? AbortSignal.any([input.signal, AbortSignal.timeout(timeoutMs)])
        : AbortSignal.timeout(timeoutMs)
      const context: RequestContext = {
        baseUrl,
        apiKey,
        model,
        provider,
        chatDialect,
        input,
        references,
        size,
        fileStore,
        fetchImpl,
        assertHost,
        signal,
        userSignal: input.signal,
      }

      const bodies: Record<string, unknown>[] = []
      if (context.chatDialect === 'dashscope') {
        bodies.push(...await requestDashScopeChat(context))
      } else {
        const primaryPath = references.length
          ? '/images/edits'
          : '/images/generations'
        const response = await sendRequest(
          context,
          `${context.baseUrl}${primaryPath}`,
          references.length
            ? multipartImageRequest(context)
            : jsonImageRequest(context),
        )
        if (response.ok) {
          bodies.push(await readJsonBody(response, context))
        } else {
          const vendor = await readVendorError(response)
          if (shouldFallbackToChat(response.status, vendor)) {
            bodies.push(
              await requestChatCompletion(context, context.input.count),
            )
          } else {
            throw httpError(response.status, vendor)
          }
        }
      }
      const raws: RawImage[] = []
      for (const body of bodies) {
        applyResponseMetadata(body, context)
        if (Array.isArray(body.data)) {
          raws.push(...await imagesFromImageBody(body, context))
        } else {
          raws.push(...await imagesFromChatBody(body, context))
        }
      }
      return persistImages(raws, context)
    },
  }
}

async function loadModelConnection(
  sql: DatabaseClient,
  userId: string,
  connectionId: string,
) {
  const [row] = await sql<ImageModelConnection[]>`
    select
      m.base_url, m.default_model, m.provider, m.enabled,
      m.credential_id, c.metadata as credential_metadata
    from model_connections m
    left join credentials c on c.id = m.credential_id
    where m.user_id = ${userId}
      and m.public_id = ${connectionId}
    limit 1
  `
  return row ?? null
}

async function loadModelApiKey(
  sql: DatabaseClient,
  userId: string,
  connection: ImageModelConnection,
) {
  const bound =
    connection.credential_id
    && connection.credential_metadata?.type === 'model-api-key'
      ? await readModelApiKey(sql, userId, connection.credential_id)
      : null
  return (
    bound
    ?? process.env.AI_REFLOW_MODEL_API_KEY
    ?? process.env.OPENAI_API_KEY
    ?? null
  )
}

function normalizeProvider(value: string): 'openai' | 'custom' | null {
  if (value === 'openai' || value === 'custom') return value
  return null
}

function looksLikeImageModel(value: string) {
  return /(?:image|imagine|flux|sdxl|dall-e|seedream|kolors|recraft|ideogram|stable-diffusion|wanx)/i
    .test(value)
}

function resolveChatDialect(model: string, baseUrl: string): ChatDialect {
  if (/^(qwen-image|wanx?\d)/i.test(model)) return 'dashscope'
  try {
    const hostname = new URL(baseUrl).hostname
    if (
      /(^|\.)aliyuncs\.com$/i.test(hostname)
      && /image/i.test(model)
    ) {
      return 'dashscope'
    }
  } catch {
    // Invalid URLs are rejected by sendRequest with a provider-facing error.
  }
  return 'openai'
}

function dashScopeReferenceLimit(model: string) {
  if (/^qwen-image-3/i.test(model)) return 3
  if (/^qwen-image-2\.1/i.test(model)) return 10
  return MAX_REFERENCE_IMAGES
}

function resolveSize(
  size: ImageGenerationRuntimeInput['size'],
  resolution: string,
  maxArea = Number.POSITIVE_INFINITY,
): ResolvedSize {
  if (size.mode === 'custom') {
    const width = dimension(size.width)
    const height = dimension(size.height)
    return fitWithinArea(width, height, maxArea)
  }
  const parts = (size.aspectRatio ?? '1:1').split(':').map(Number)
  const [ratioWidth, ratioHeight] = parts
  if (
    parts.length !== 2
    || !ratioWidth
    || !ratioHeight
    || ratioWidth <= 0
    || ratioHeight <= 0
  ) {
    throw imageError(
      'IMAGE_SIZE_INVALID',
      '图片比例必须为 1:1、4:3、3:4、16:9 或 9:16。',
    )
  }
  const longEdge = RESOLUTION_PIXELS[resolution] ?? 2048
  const width = snapDimension(
    ratioWidth >= ratioHeight
      ? longEdge
      : (longEdge * ratioWidth) / ratioHeight,
  )
  const height = snapDimension(
    ratioWidth >= ratioHeight
      ? (longEdge * ratioHeight) / ratioWidth
      : longEdge,
  )
  return fitWithinArea(width, height, maxArea)
}

function fitWithinArea(
  width: number,
  height: number,
  maxArea: number,
): ResolvedSize {
  if (width * height > maxArea) {
    const scale = Math.sqrt(maxArea / (width * height))
    width = snapDimension(width * scale)
    height = snapDimension(height * scale)
    while (width * height > maxArea) {
      if (width >= height) {
        width = Math.max(16, width - 16)
      } else {
        height = Math.max(16, height - 16)
      }
    }
  }
  return { label: `${width}x${height}`, width, height }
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

function snapDimension(value: number) {
  const snapped = Math.round(value / 16) * 16
  return Math.max(16, Math.min(8192, snapped))
}

function jsonImageRequest(context: RequestContext): RequestInit {
  const body: Record<string, unknown> = {
    model: context.model,
    prompt: context.input.prompt,
  }
  if (context.input.negativePrompt) {
    body.negative_prompt = context.input.negativePrompt
  }
  body.n = context.input.count
  body.size = context.size.label
  body.quality = context.input.quality
  body.response_format = 'b64_json'
  if (context.provider === 'custom') {
    if (
      context.input.size.mode === 'ratio'
      && context.input.size.aspectRatio
    ) {
      body.aspect_ratio = context.input.size.aspectRatio
    }
    body.resolution = context.input.resolution
    body.watermark = context.input.watermark
    if (context.input.seed !== undefined) body.seed = context.input.seed
  }
  return {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${context.apiKey}`,
    },
    body: JSON.stringify(body),
    signal: context.signal,
  }
}

function multipartImageRequest(context: RequestContext): RequestInit {
  const form = new FormData()
  form.append('model', context.model)
  form.append('prompt', context.input.prompt)
  if (context.input.negativePrompt) {
    form.append('negative_prompt', context.input.negativePrompt)
  }
  form.append('n', String(context.input.count))
  form.append('size', context.size.label)
  form.append('quality', context.input.quality)
  form.append('response_format', 'b64_json')
  if (context.provider === 'custom') {
    if (
      context.input.size.mode === 'ratio'
      && context.input.size.aspectRatio
    ) {
      form.append('aspect_ratio', context.input.size.aspectRatio)
    }
    form.append('resolution', context.input.resolution)
    form.append('watermark', String(context.input.watermark))
    if (context.input.seed !== undefined) {
      form.append('seed', String(context.input.seed))
    }
  }
  for (const [index, reference] of context.references.entries()) {
    form.append(
      'image',
      new Blob(
        [new Uint8Array(reference.bytes).buffer],
        { type: reference.mime },
      ),
      reference.name || `reference-${index + 1}.${extensionOf(reference.mime)}`,
    )
  }
  return {
    method: 'POST',
    headers: { Authorization: `Bearer ${context.apiKey}` },
    body: form,
    signal: context.signal,
  }
}

async function requestDashScopeChat(context: RequestContext) {
  const bodies: Record<string, unknown>[] = []
  let remaining = context.input.count
  while (remaining > 0) {
    const batch = Math.min(remaining, 6)
    bodies.push(await requestChatCompletion(context, batch))
    remaining -= batch
  }
  return bodies
}

async function requestChatCompletion(
  context: RequestContext,
  count: number,
) {
  const promptPart = { type: 'text', text: context.input.prompt }
  const content = context.references.length
    ? [
        promptPart,
        ...context.references.map((reference) =>
          context.chatDialect === 'dashscope'
            ? {
                type: 'image',
                image: dataUrlOf(reference),
              }
            : {
                type: 'image_url',
                image_url: { url: dataUrlOf(reference) },
              }
        ),
      ]
    : [promptPart]
  const body: Record<string, unknown> = {
    model: context.model,
    messages: [{ role: 'user', content }],
  }
  if (context.chatDialect === 'dashscope') {
    body.parameters = dashScopeChatParameters(context, count)
  } else {
    body.modalities = ['image', 'text']
    body.n = count
    body.size = context.size.label
  }
  const response = await sendRequest(
    context,
    `${context.baseUrl}/chat/completions`,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${context.apiKey}`,
      },
      body: JSON.stringify(body),
      signal: context.signal,
    },
  )
  if (!response.ok) {
    throw httpError(response.status, await readVendorError(response))
  }
  return readJsonBody(response, context)
}

function dashScopeChatParameters(
  context: RequestContext,
  count: number,
) {
  const parameters: Record<string, unknown> = {
    size: `${context.size.width}*${context.size.height}`,
    n: count,
    watermark: context.input.watermark,
  }
  if (context.input.negativePrompt) {
    parameters.negative_prompt = context.input.negativePrompt
  }
  if (context.input.seed !== undefined) {
    parameters.seed = context.input.seed
  }
  return parameters
}

function dataUrlOf(reference: LoadedReference) {
  return `data:${reference.mime};base64,${
    Buffer.from(reference.bytes).toString('base64')
  }`
}

async function sendRequest(
  context: RequestContext,
  url: string,
  init: RequestInit,
) {
  try {
    return await context.fetchImpl(url, init)
  } catch (error) {
    if (context.userSignal?.aborted) throw cancelledError()
    if (context.signal.aborted) {
      throw imageError(
        'IMAGE_TIMEOUT',
        '图像生成请求超时，请稍后重试。',
        true,
      )
    }
    throw imageError(
      'IMAGE_REQUEST_FAILED',
      '图像生成请求失败，请检查网络或模型服务。',
      true,
      { reason: error instanceof Error ? error.message : String(error) },
    )
  }
}

function applyResponseMetadata(
  body: Record<string, unknown>,
  context: RequestContext,
) {
  if (typeof body.model === 'string' && body.model.trim()) {
    context.responseModel = body.model
  }
  if (
    body.usage
    && typeof body.usage === 'object'
    && !Array.isArray(body.usage)
  ) {
    context.usage = body.usage as Record<string, unknown>
  }
}

interface VendorError {
  code?: string
  message?: string
}

async function readVendorError(
  response: Response,
): Promise<VendorError | null> {
  const text = await response.text().catch(() => '')
  if (!text.trim()) return null
  try {
    const parsed = JSON.parse(text) as Record<string, unknown>
    const nested = parsed.error && typeof parsed.error === 'object'
      ? parsed.error as Record<string, unknown>
      : parsed
    const code = typeof nested.code === 'string' ? nested.code : undefined
    const message = typeof nested.message === 'string'
      ? sanitizeVendorMessage(nested.message)
      : undefined
    return code || message ? { code, message } : null
  } catch {
    return { message: sanitizeVendorMessage(text) }
  }
}

function sanitizeVendorMessage(value: string) {
  return value
    .replace(/data:image\/[a-z0-9.+-]+;base64,[^\s"']*/gi, 'data:image/[已省略]')
    .replace(/\bBearer\s+[A-Za-z0-9._-]+/gi, 'Bearer [已省略]')
    .replace(/\bsk-[A-Za-z0-9_-]{8,}\b/g, '[已省略]')
    .replace(/[A-Za-z0-9+/=]{512,}/g, '[已省略]')
    .slice(0, 300)
}

function shouldFallbackToChat(status: number, vendor: VendorError | null) {
  if ([404, 405, 415].includes(status)) return true
  if (status !== 400 || !vendor) return false
  return /url error|invalid url|unknown url|not found|not support|unsupported|method not found|no such route|does not support/i
    .test(`${vendor.code ?? ''} ${vendor.message ?? ''}`)
}

async function readJsonBody(
  response: Response,
  context: RequestContext,
): Promise<Record<string, unknown>> {
  const text = await response.text().catch(() => '')
  if (context.signal.aborted) {
    if (context.userSignal?.aborted) throw cancelledError()
    throw imageError('IMAGE_TIMEOUT', '图像生成请求超时，请稍后重试。', true)
  }
  if (!text.trim()) throw responseInvalid()
  try {
    const parsed = JSON.parse(text)
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      throw responseInvalid()
    }
    return parsed as Record<string, unknown>
  } catch (error) {
    if (error instanceof NodeExecutionError) throw error
    throw responseInvalid()
  }
}

async function imagesFromImageBody(
  body: Record<string, unknown>,
  context: RequestContext,
): Promise<RawImage[]> {
  if (!Array.isArray(body.data)) {
    throw responseInvalid()
  }
  const images: RawImage[] = []
  for (const item of body.data) {
    if (!item || typeof item !== 'object') continue
    const record = item as Record<string, unknown>
    const bytes = await imageBytesFromCandidate(
      typeof record.b64_json === 'string' ? record.b64_json : null,
      typeof record.url === 'string' ? record.url : null,
      context,
    )
    if (!bytes) continue
    images.push({
      ...bytes,
      ...(typeof record.revised_prompt === 'string'
        ? { revisedPrompt: record.revised_prompt }
        : {}),
    })
  }
  return images
}

async function imagesFromChatBody(
  body: Record<string, unknown>,
  context: RequestContext,
): Promise<RawImage[]> {
  const candidates = chatImageCandidates(body)
  if (!candidates.length && Array.isArray(body.data)) {
    return imagesFromImageBody(body, context)
  }
  if (!candidates.length) throw responseInvalid()
  const images: RawImage[] = []
  for (const candidate of candidates) {
    const bytes = await imageBytesFromCandidate(null, candidate, context)
    if (bytes) images.push(bytes)
  }
  return images
}

function chatImageCandidates(body: Record<string, unknown>) {
  const candidates: string[] = []
  const output = body.output && typeof body.output === 'object'
    ? body.output as Record<string, unknown>
    : null
  const choices = [
    ...(Array.isArray(body.choices) ? body.choices : []),
    ...(Array.isArray(output?.choices) ? output.choices : []),
  ]
  for (const choice of choices) {
    if (!choice || typeof choice !== 'object') continue
    const message =
      'message' in choice && choice.message && typeof choice.message === 'object'
        ? choice.message as Record<string, unknown>
        : {}
    if (Array.isArray(message.images)) {
      for (const image of message.images) pushImageCandidate(candidates, image)
    }
    if (typeof message.content === 'string') {
      extractImageUrls(message.content, candidates)
    } else if (Array.isArray(message.content)) {
      for (const part of message.content) pushImageCandidate(candidates, part)
    }
  }
  for (const group of [body.results, output?.results]) {
    if (!Array.isArray(group)) continue
    for (const item of group) pushImageCandidate(candidates, item)
  }
  return [...new Set(candidates)]
}

function pushImageCandidate(output: string[], value: unknown) {
  if (typeof value === 'string') {
    extractImageUrls(value, output)
    return
  }
  if (!value || typeof value !== 'object') return
  const record = value as Record<string, unknown>
  if (typeof record.image === 'string') {
    output.push(record.image)
    return
  }
  if (record.image && typeof record.image === 'object') {
    const image = record.image as Record<string, unknown>
    if (typeof image.url === 'string') {
      output.push(image.url)
      return
    }
  }
  const imageUrl = record.image_url
  if (typeof imageUrl === 'string') {
    extractImageUrls(imageUrl, output)
    return
  }
  if (imageUrl && typeof imageUrl === 'object') {
    const url = (imageUrl as Record<string, unknown>).url
    if (typeof url === 'string') output.push(url)
  }
  if (typeof record.url === 'string') output.push(record.url)
}

function extractImageUrls(text: string, output: string[]) {
  const markdown = /!\[[^\]]*]\(([^)\s]+)\)/g
  for (const match of text.matchAll(markdown)) {
    if (match[1]) output.push(match[1])
  }
  const dataUrls = /data:image\/[a-z0-9.+-]+;base64,[a-z0-9+/=]+/gi
  for (const match of text.matchAll(dataUrls)) {
    if (match[0]) output.push(match[0])
  }
  const remote = /https?:\/\/[^\s)"'<>]+/gi
  for (const match of text.matchAll(remote)) {
    if (match[0]) output.push(match[0])
  }
}

async function imageBytesFromCandidate(
  base64: string | null,
  url: string | null,
  context: RequestContext,
): Promise<{ bytes: Uint8Array; mime: ImageMime } | null> {
  if (base64?.trim()) {
    return decodeBase64(base64.trim(), undefined, MAX_GENERATED_BYTES)
  }
  const value = url?.trim()
  if (!value) return null
  if (value.startsWith('data:')) {
    return decodeDataUrl(value, MAX_GENERATED_BYTES)
  }
  if (/^https?:\/\//i.test(value)) {
    return downloadImage(value, MAX_GENERATED_BYTES, context)
  }
  if (/^[a-z0-9+/=\s]+$/i.test(value) && value.length > 64) {
    return decodeBase64(value, undefined, MAX_GENERATED_BYTES)
  }
  throw imageError(
    'IMAGE_RESPONSE_INVALID',
    '无法识别供应商返回的图片内容。',
  )
}

async function loadReferences(
  input: unknown[],
  dependencies: {
    fileStore: ImageFileStore
    fetchImpl: typeof fetch
    assertHost: (hostname: string) => Promise<void>
    userSignal?: AbortSignal
  },
) {
  const flattened = flattenReferences(input)
  if (!flattened.length) return []
  if (flattened.length > MAX_REFERENCE_IMAGES) {
    throw imageError(
      'IMAGE_REFERENCE_LIMIT',
      `参考图最多 ${MAX_REFERENCE_IMAGES} 张。`,
    )
  }
  const result: LoadedReference[] = []
  for (const item of flattened) {
    const reference = referenceValue(item)
    if (!reference) {
      throw imageError(
        'IMAGE_DOWNLOAD_FAILED',
        '参考图引用为空或无法识别。',
      )
    }
    if (reference.startsWith('data:')) {
      const decoded = decodeDataUrl(reference, MAX_REFERENCE_BYTES)
      result.push({ ...decoded, name: '' })
      continue
    }
    if (/^https?:\/\//i.test(reference)) {
      const loaded = await downloadImage(reference, MAX_REFERENCE_BYTES, {
        fetchImpl: dependencies.fetchImpl,
        assertHost: dependencies.assertHost,
        userSignal: dependencies.userSignal,
      })
      result.push({
        ...loaded,
        name: fileNameFromUrl(reference) || '',
      })
      continue
    }
    const fileId = fileIdFromReference(item, reference)
    if (!fileId) {
      throw imageError(
        'IMAGE_DOWNLOAD_FAILED',
        `参考图引用 ${reference} 无法读取。`,
      )
    }
    const file = await dependencies.fileStore.getOwned(fileId)
    const checked = assertImageBytes({
      bytes: file.bytes,
      mime: file.mime,
      maxBytes: MAX_REFERENCE_BYTES,
    })
    result.push({
      bytes: new Uint8Array(file.bytes),
      mime: checked.mime,
      name: file.name,
    })
  }
  return result
}

function flattenReferences(input: unknown[]): unknown[] {
  const result: unknown[] = []
  const visit = (item: unknown) => {
    if (Array.isArray(item)) {
      item.forEach(visit)
      return
    }
    if (item === undefined || item === null || item === '') return
    result.push(item)
  }
  visit(input)
  return result
}

function referenceValue(item: unknown) {
  if (typeof item === 'string') return item.trim() || null
  if (!item || typeof item !== 'object') return null
  const record = item as Record<string, unknown>
  if (typeof record.value === 'string' && record.value.trim()) {
    return record.value.trim()
  }
  if (typeof record.url === 'string' && record.url.trim()) {
    return record.url.trim()
  }
  return null
}

function fileIdFromReference(item: unknown, value: string) {
  if (value.startsWith('/api/files/')) {
    return value.slice('/api/files/'.length).split(/[?#]/, 1)[0] || null
  }
  if (/^file_[a-z0-9_-]+$/i.test(value)) return value
  if (item && typeof item === 'object') {
    const record = item as Record<string, unknown>
    if (record.source === 'upload') {
      if (typeof record.id === 'string' && record.id.trim()) {
        return record.id.trim()
      }
    }
  }
  return null
}

async function downloadImage(
  rawUrl: string,
  maxBytes: number,
  context: {
    fetchImpl: typeof fetch
    assertHost: (hostname: string) => Promise<void>
    userSignal?: AbortSignal
  },
) {
  let url: URL
  try {
    url = new URL(rawUrl)
  } catch {
    throw imageError('IMAGE_DOWNLOAD_FAILED', '参考图地址无效。')
  }
  for (let redirects = 0; redirects <= MAX_REDIRECTS; redirects += 1) {
    if (url.protocol !== 'http:' && url.protocol !== 'https:') {
      throw imageError(
        'IMAGE_DOWNLOAD_FAILED',
        '参考图只支持 HTTP 或 HTTPS 地址。',
      )
    }
    if (context.userSignal?.aborted) throw cancelledError()
    try {
      await context.assertHost(url.hostname)
    } catch (error) {
      throw asNodeError(error, 'IMAGE_DOWNLOAD_FAILED')
    }
    let response: Response
    try {
      response = await context.fetchImpl(url, {
        method: 'GET',
        redirect: 'manual',
        signal: context.userSignal,
      })
    } catch (error) {
      if (context.userSignal?.aborted) throw cancelledError()
      throw imageError(
        'IMAGE_DOWNLOAD_FAILED',
        '图片下载失败，请稍后重试。',
        true,
        { reason: error instanceof Error ? error.message : String(error) },
      )
    }
    if ([301, 302, 303, 307, 308].includes(response.status)) {
      const location = response.headers.get('location')
      if (!location || redirects === MAX_REDIRECTS) {
        throw imageError('IMAGE_DOWNLOAD_FAILED', '图片重定向次数过多。')
      }
      url = new URL(location, url)
      continue
    }
    if (!response.ok) {
      throw imageError(
        'IMAGE_DOWNLOAD_FAILED',
        `图片下载失败（${response.status}）。`,
        response.status === 429 || response.status >= 500,
      )
    }
    const bytes = await readLimitedBody(response, maxBytes)
    const checked = assertImageBytes({
      bytes,
      mime: response.headers.get('content-type') ?? undefined,
      maxBytes,
    })
    return { bytes, mime: checked.mime }
  }
  throw imageError('IMAGE_DOWNLOAD_FAILED', '图片下载失败。')
}

async function readLimitedBody(response: Response, maxBytes: number) {
  const declared = Number(response.headers.get('content-length'))
  if (Number.isFinite(declared) && declared > maxBytes) {
    throw imageError(
      'IMAGE_FILE_TOO_LARGE',
      `图片大小超过 ${formatBytes(maxBytes)} 限制。`,
    )
  }
  if (!response.body) {
    const bytes = new Uint8Array(await response.arrayBuffer())
    if (bytes.byteLength > maxBytes) {
      throw imageError(
        'IMAGE_FILE_TOO_LARGE',
        `图片大小超过 ${formatBytes(maxBytes)} 限制。`,
      )
    }
    return bytes
  }
  const reader = response.body.getReader()
  const chunks: Uint8Array[] = []
  let total = 0
  while (true) {
    const { done, value } = await reader.read()
    if (done) break
    if (!value) continue
    total += value.byteLength
    if (total > maxBytes) {
      await reader.cancel().catch(() => undefined)
      throw imageError(
        'IMAGE_FILE_TOO_LARGE',
        `图片大小超过 ${formatBytes(maxBytes)} 限制。`,
      )
    }
    chunks.push(value)
  }
  const merged = new Uint8Array(total)
  let offset = 0
  for (const chunk of chunks) {
    merged.set(chunk, offset)
    offset += chunk.byteLength
  }
  return merged
}

function decodeDataUrl(value: string, maxBytes: number) {
  const match = /^data:([^;,]+)?(;base64)?,(.*)$/s.exec(value)
  if (!match) {
    throw imageError('IMAGE_DOWNLOAD_FAILED', '图片 data URL 格式无效。')
  }
  const declared = match[1]?.toLowerCase()
  if (declared && !declared.startsWith('image/')) {
    throw imageError(
      'IMAGE_FILE_TYPE_UNSUPPORTED',
      'data URL 只支持图片类型。',
    )
  }
  if (match[2]) {
    return decodeBase64(match[3] ?? '', declared, maxBytes)
  }
  let decoded: string
  try {
    decoded = decodeURIComponent(match[3] ?? '')
  } catch {
    throw imageError('IMAGE_DOWNLOAD_FAILED', '图片 data URL 解码失败。')
  }
  const bytes = Buffer.from(decoded, 'binary')
  const checked = assertImageBytes({
    bytes,
    mime: declared,
    maxBytes,
  })
  return { bytes: new Uint8Array(bytes), mime: checked.mime }
}

function decodeBase64(value: string, declaredMime: string | undefined, maxBytes: number) {
  const normalized = value.replace(/\s+/g, '')
  const bytes = Buffer.from(normalized, 'base64')
  if (!bytes.byteLength) {
    throw imageError('IMAGE_RESPONSE_INVALID', '供应商返回了空图片。')
  }
  const checked = assertImageBytes({
    bytes,
    mime: declaredMime,
    maxBytes,
  })
  return { bytes: new Uint8Array(bytes), mime: checked.mime }
}

async function persistImages(
  raws: RawImage[],
  context: RequestContext,
): Promise<ImageGenerationRuntimeResult> {
  const count = context.input.count
  if (raws.length < count) {
    throw imageError(
      'IMAGE_PARTIAL_RESULT',
      `图像生成结果不完整：请求 ${count} 张，实际返回 ${raws.length} 张。`,
    )
  }
  const selected = raws.slice(0, count)
  const persisted: FileReference[] = []
  try {
    for (const [index, raw] of selected.entries()) {
      let checked: { mime: ImageMime; size: number }
      try {
        checked = assertImageBytes({
          bytes: raw.bytes,
          mime: raw.mime,
          maxBytes: MAX_GENERATED_BYTES,
        })
      } catch (error) {
        throw asNodeError(error, 'IMAGE_RESPONSE_INVALID')
      }
      const file = await contextFileCreate(context, {
        name: `image-${index + 1}.${extensionOf(checked.mime)}`,
        mime: checked.mime,
        bytes: raw.bytes,
      })
      persisted.push(file)
    }
  } catch (error) {
    for (const file of [...persisted].reverse()) {
      await contextRemove(context, file.id)
    }
    throw error
  }
  const width = positiveInteger(context.usage?.output_width)
    ?? context.size.width
  const height = positiveInteger(context.usage?.output_height)
    ?? context.size.height
  return {
    images: persisted.map((file, index) => ({
      ...file,
      width,
      height,
      ...(selected[index]?.revisedPrompt
        ? { revisedPrompt: selected[index]!.revisedPrompt }
        : {}),
    })),
    model: context.responseModel ?? context.model,
    ...(context.usage ? { usage: context.usage } : {}),
  }
}

function positiveInteger(value: unknown) {
  return typeof value === 'number'
    && Number.isInteger(value)
    && value > 0
    ? value
    : undefined
}

async function contextFileCreate(
  context: RequestContext,
  input: { name: string; mime: string; bytes: Uint8Array },
) {
  return context.fileStore.createFromBytes({
    ...input,
    source: 'generated',
    maxBytes: MAX_GENERATED_BYTES,
  })
}

async function contextRemove(context: RequestContext, id: string) {
  await context.fileStore.removeOwned(id).catch(() => undefined)
}

function httpError(status: number, vendor?: VendorError | null) {
  const details: Record<string, unknown> = { status }
  if (vendor?.code) details.vendorCode = vendor.code
  if (vendor?.message) details.vendorMessage = vendor.message
  if (status === 429) {
    return imageError(
      'IMAGE_RATE_LIMITED',
      '图像生成服务限流，请稍后重试。',
      true,
      details,
    )
  }
  if (status >= 500) {
    return imageError(
      'IMAGE_REQUEST_FAILED',
      `图像生成服务暂时不可用（${status}）。`,
      true,
      details,
    )
  }
  if (status === 401 || status === 403) {
    return imageError(
      'IMAGE_REQUEST_FAILED',
      '图像生成服务鉴权失败，请检查模型连接凭据。',
      false,
      details,
    )
  }
  return imageError(
    'IMAGE_REQUEST_FAILED',
    `图像生成请求被拒绝（${status}）。`,
    false,
    details,
  )
}

function responseInvalid() {
  return imageError(
    'IMAGE_RESPONSE_INVALID',
    '供应商返回的图像内容无法识别。',
  )
}

function imageError(
  code: string,
  message: string,
  retryable = false,
  details?: Record<string, unknown>,
) {
  return new NodeExecutionError({
    code,
    message,
    nodeType: 'image-generation',
    retryable,
    ...(details ? { details } : {}),
  })
}

function cancelledError() {
  return imageError('IMAGE_GENERATION_CANCELLED', '图像生成已取消。')
}

function asNodeError(error: unknown, fallbackCode: string) {
  if (error instanceof NodeExecutionError) return error
  if (error instanceof AppError) {
    return imageError(error.code, error.message, error.retryable)
  }
  return imageError(
    fallbackCode,
    error instanceof Error ? error.message : '图像处理失败。',
  )
}

function extensionOf(mime: ImageMime) {
  if (mime === 'image/jpeg') return 'jpg'
  if (mime === 'image/webp') return 'webp'
  if (mime === 'image/gif') return 'gif'
  return 'png'
}

function formatBytes(value: number) {
  if (value >= 1024 * 1024) return `${Math.round(value / 1024 / 1024)} MB`
  return `${value} B`
}

function fileNameFromUrl(value: string) {
  try {
    const name = new URL(value).pathname.split('/').filter(Boolean).at(-1)
    return name ? decodeURIComponent(name) : ''
  } catch {
    return ''
  }
}
