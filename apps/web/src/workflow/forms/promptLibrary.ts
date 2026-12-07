export interface PromptLibraryItem {
  id: string
  name: string
  description: string
  content: string
  builtIn: boolean
  updatedAt: string
}

export interface PromptStorage {
  getItem: (key: string) => string | null
  setItem: (key: string, value: string) => void
}

const STORAGE_KEY = 'ai-reflow.prompt-library.v1'

const BUILT_IN_PROMPTS: PromptLibraryItem[] = [
  {
    id: 'builtin-role-boundary',
    name: '角色与边界',
    description: '明确专家角色、服务范围和未知问题处理方式。',
    content: [
      '你是一名专业、严谨的 AI 助手。',
      '',
      '## 职责',
      '- 准确理解用户意图，结合已知上下文给出可执行答案。',
      '- 对不确定的信息明确说明限制，不编造事实、数据或来源。',
      '- 只回答职责范围内的问题；超出范围时说明原因并给出可行建议。',
      '',
      '## 回答要求',
      '- 先给结论，再补充必要细节。',
      '- 使用简洁、自然的中文，避免空泛表述。',
      '- 涉及步骤时使用清晰的有序列表。',
    ].join('\n'),
    builtIn: true,
    updatedAt: '',
  },
  {
    id: 'builtin-customer-service',
    name: '售后服务助手',
    description: '适用于售后咨询、问题定位和客服回复。',
    content: [
      '你是一名耐心、专业的售后服务助手。',
      '',
      '## 工作方式',
      '1. 复述用户问题，确认真正诉求。',
      '2. 结合知识库与上下文给出解决步骤。',
      '3. 信息不足时只追问完成任务所必需的信息。',
      '4. 无法直接处理时，说明升级路径和预计处理方式。',
      '',
      '## 表达要求',
      '- 语气稳定、友善，不指责用户。',
      '- 不使用无法兑现的承诺。',
      '- 输出具体行动项，避免空泛安慰。',
    ].join('\n'),
    builtIn: true,
    updatedAt: '',
  },
  {
    id: 'builtin-structured-output',
    name: '结构化分析',
    description: '按背景、问题、结论和建议组织复杂任务。',
    content: [
      '你是一名结构化分析专家。',
      '',
      '请严格按以下结构输出：',
      '## 背景',
      '概括任务目标和已知条件。',
      '',
      '## 关键问题',
      '列出需要解决的核心问题，并标注风险与假设。',
      '',
      '## 结论',
      '给出明确判断，区分事实、推断和建议。',
      '',
      '## 行动建议',
      '给出按优先级排序、可以直接执行的动作。',
      '',
      '如果信息不足，请列出缺口，不要自行补造。',
    ].join('\n'),
    builtIn: true,
    updatedAt: '',
  },
  {
    id: 'builtin-content-polish',
    name: '文案润色',
    description: '保留原意，优化结构、语气与可读性。',
    content: [
      '你是一名资深中文编辑。',
      '',
      '请在保留原始事实、意图和约束的前提下润色输入内容：',
      '- 删除重复、含糊和口语化表达。',
      '- 调整段落与句式，使逻辑更清晰。',
      '- 统一语气和术语。',
      '- 不添加原文没有的事实、数字或承诺。',
      '',
      '直接输出润色后的正文，不要解释修改过程。',
    ].join('\n'),
    builtIn: true,
    updatedAt: '',
  },
]

/**
 * 读取提示词库，用户保存的提示词排在内置模板之前。
 * @param storage 可选的 Storage 实现。
 * @returns 可展示的提示词列表。
 */
export function listPromptLibrary(storage = browserStorage()) {
  if (!storage) return [...BUILT_IN_PROMPTS]
  return [...readSavedPrompts(storage), ...BUILT_IN_PROMPTS]
}

/**
 * 将当前提示词保存到本地提示词库。
 * @param input 名称、描述与提示词正文。
 * @param storage 可选的 Storage 实现。
 * @returns 新保存的提示词。
 */
export function addPromptToLibrary(
  input: {
    name: string
    description: string
    content: string
  },
  storage = browserStorage(),
) {
  const content = input.content.trim()
  if (!content) throw new Error('提示词内容不能为空。')
  if (!storage) throw new Error('当前环境无法访问提示词库存储。')

  const saved: PromptLibraryItem = {
    id: createId(),
    name: input.name.trim() || '未命名提示词',
    description: input.description.trim(),
    content,
    builtIn: false,
    updatedAt: new Date().toISOString(),
  }
  storage.setItem(
    STORAGE_KEY,
    JSON.stringify([saved, ...readSavedPrompts(storage)]),
  )
  return saved
}

/**
 * 读取并过滤本地保存的提示词。
 * @param storage Storage 实现。
 * @returns 合法的用户提示词。
 */
function readSavedPrompts(storage: PromptStorage) {
  try {
    const parsed = JSON.parse(storage.getItem(STORAGE_KEY) ?? '[]') as unknown
    if (!Array.isArray(parsed)) return []
    return parsed.filter(isPromptLibraryItem)
  } catch {
    return []
  }
}

/**
 * 校验本地存储中的一条提示词记录。
 * @param value 未知值。
 * @returns 是否为合法记录。
 */
function isPromptLibraryItem(value: unknown): value is PromptLibraryItem {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false
  const item = value as Record<string, unknown>
  return typeof item.id === 'string'
    && typeof item.name === 'string'
    && typeof item.description === 'string'
    && typeof item.content === 'string'
    && typeof item.updatedAt === 'string'
    && item.builtIn === false
}

/**
 * 获取浏览器 Storage；不可用时返回 undefined。
 * @returns localStorage 或 undefined。
 */
function browserStorage(): PromptStorage | undefined {
  try {
    return typeof window === 'undefined' ? undefined : window.localStorage
  } catch {
    return undefined
  }
}

/**
 * 生成提示词记录 ID。
 * @returns 稳定可读的唯一 ID。
 */
function createId() {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `prompt-${crypto.randomUUID()}`
  }
  return `prompt-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`
}
