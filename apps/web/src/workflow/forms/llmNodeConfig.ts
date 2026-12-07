export type LlmOutputFormat = 'text' | 'markdown' | 'json'
export type LlmRetrievalMode = 'vector' | 'keyword' | 'hybrid'

export interface LlmNodeConfig extends Record<string, unknown> {
  modelConnectionId: string
  context: string
  inputAttachments: unknown
  systemPrompt: string
  prompt: string
  visionEnabled: boolean
  visionInput: unknown
  knowledgeBaseIds: string[]
  knowledgeTopK: number
  knowledgeScoreThreshold: number
  knowledgeRetrievalMode: LlmRetrievalMode
  mcpTools: Array<Record<string, unknown>>
  pluginMethods: Array<Record<string, unknown>>
  skills: Array<Record<string, unknown>>
  outputFormat: LlmOutputFormat
  outputSchema?: Record<string, unknown>
  thinkingEnabled: boolean
  stream: true
}

/**
 * 将旧版大模型节点配置补齐为新面板契约。
 * @param value 原始节点配置。
 * @returns 已归一化的配置。
 */
export function normalizeLlmNodeConfig(
  value: Record<string, unknown>,
): LlmNodeConfig {
  const outputFormat = normalizeOutputFormat(value.outputFormat)
  const prompt = text(value.prompt)
  return {
    ...value,
    modelConnectionId: text(value.modelConnectionId),
    context: text(value.context) || prompt,
    inputAttachments: value.inputAttachments ?? '',
    systemPrompt: text(value.systemPrompt),
    prompt,
    visionEnabled: value.visionEnabled === true,
    visionInput: value.visionInput ?? '',
    knowledgeBaseIds: stringArray(value.knowledgeBaseIds),
    knowledgeTopK: boundedNumber(value.knowledgeTopK, 5, 1, 20),
    knowledgeScoreThreshold: boundedNumber(
      value.knowledgeScoreThreshold,
      0.3,
      0,
      1,
    ),
    knowledgeRetrievalMode: normalizeRetrievalMode(
      value.knowledgeRetrievalMode,
    ),
    mcpTools: objectArray(value.mcpTools),
    pluginMethods: objectArray(value.pluginMethods),
    skills: objectArray(value.skills),
    outputFormat,
    outputSchema:
      outputFormat === 'json' && isRecord(value.outputSchema)
        ? value.outputSchema
        : undefined,
    thinkingEnabled: value.thinkingEnabled !== false,
    stream: true,
  }
}

/**
 * 归一化输出格式。
 * @param value 原始配置值。
 * @returns 支持的输出格式。
 */
function normalizeOutputFormat(value: unknown): LlmOutputFormat {
  return value === 'markdown' || value === 'json' ? value : 'text'
}

/**
 * 归一化知识检索模式。
 * @param value 原始配置值。
 * @returns 支持的检索模式。
 */
function normalizeRetrievalMode(value: unknown): LlmRetrievalMode {
  return value === 'vector' || value === 'keyword' ? value : 'hybrid'
}

/**
 * 将未知值转换为去空白字符串。
 * @param value 原始配置值。
 * @returns 字符串。
 */
function text(value: unknown) {
  return typeof value === 'string' ? value : ''
}

/**
 * 过滤字符串数组。
 * @param value 原始配置值。
 * @returns 非空字符串数组。
 */
function stringArray(value: unknown) {
  return Array.isArray(value)
    ? value.filter(
        (item): item is string =>
          typeof item === 'string' && Boolean(item.trim()),
      )
    : []
}

/**
 * 过滤对象数组。
 * @param value 原始配置值。
 * @returns 对象数组。
 */
function objectArray(value: unknown) {
  return Array.isArray(value)
    ? value.filter(
        (item): item is Record<string, unknown> => isRecord(item),
      )
    : []
}

/**
 * 将数值限制在指定范围。
 * @param value 原始配置值。
 * @param fallback 默认值。
 * @param min 最小值。
 * @param max 最大值。
 * @returns 有效数值。
 */
function boundedNumber(
  value: unknown,
  fallback: number,
  min: number,
  max: number,
) {
  const number = Number(value)
  return Number.isFinite(number)
    ? Math.min(max, Math.max(min, number))
    : fallback
}

/**
 * 判断值是否为普通对象。
 * @param value 未知值。
 * @returns 是否为对象。
 */
function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value)
}
