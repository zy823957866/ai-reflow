import { AppError } from '@ai-reflow/core'

export type PromptOptimizationTarget = 'system' | 'user'

/**
 * 构造 OpenAI 兼容的提示词优化请求。
 * @param input 模型、当前提示词与提示词类型。
 * @returns 可直接序列化的请求正文。
 */
export function buildPromptOptimizationBody(input: {
  model: string
  prompt: string
  target: PromptOptimizationTarget
}) {
  const label = input.target === 'system' ? '系统提示词' : '用户提示词'
  return {
    model: input.model,
    messages: [
      {
        role: 'system',
        content: [
          '你是一名资深提示词工程师。',
          `请优化用户提供的${label}，让它更清晰、具体、可执行。`,
          '保留原始意图、事实、变量占位符和约束，不要新增无关背景。',
          '补齐必要的角色、目标、边界、步骤和输出要求。',
          '只返回优化后的提示词正文，不要解释，不要使用代码围栏。',
        ].join('\n'),
      },
      {
        role: 'user',
        content: input.prompt,
      },
    ],
    temperature: 0.2,
    stream: false,
  }
}

/**
 * 读取 OpenAI 兼容响应中的提示词文本。
 * @param body 供应商响应正文。
 * @returns 去除首尾空白的提示词。
 */
export function readPromptOptimizationText(body: unknown) {
  const root = asRecord(body)
  const choices = Array.isArray(root.choices) ? root.choices : []
  const message = asRecord(asRecord(choices[0]).message)
  const content = message.content
  const text = typeof content === 'string'
    ? content
    : Array.isArray(content)
      ? content
          .map((part) => {
            const record = asRecord(part)
            return typeof record.text === 'string' ? record.text : ''
          })
          .join('')
      : ''
  const normalized = text.trim()
  if (!normalized) {
    throw new AppError({
      code: 'PROMPT_OPTIMIZATION_EMPTY',
      message: '模型未返回可用内容，请稍后重试。',
      status: 502,
      retryable: true,
    })
  }
  return normalized
}

/**
 * 将未知值收窄为普通对象。
 * @param value 未知值。
 * @returns 普通对象或空对象。
 */
function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? value as Record<string, unknown>
    : {}
}
