import { ApiError } from '@/api/client'
import type { ModelConnectionItem } from './api'

export const MODEL_PROVIDERS = [
  'openai',
  'anthropic',
  'azure-openai',
  'custom',
]

export const MODEL_CONNECTION_DEFAULTS = {
  provider: 'openai',
  model: 'gpt-4.1-mini',
  contextWindow: 128000,
} as const

/**
 * 将供应商稳定标识转换为展示名称。
 *
 * @param provider 供应商标识。
 * @returns 用户可读的供应商名称。
 */
export function providerLabel(provider: string) {
  return {
    openai: 'OpenAI',
    anthropic: 'Anthropic',
    'azure-openai': 'Azure OpenAI',
    custom: 'Custom',
  }[provider.toLowerCase()] ?? provider
}

/**
 * 生成模型供应商标记。
 *
 * @param provider 供应商标识。
 * @returns 两字符缩写。
 */
export function providerInitial(provider: string) {
  const normalized = provider.toLowerCase()
  if (normalized === 'openai') return 'OA'
  if (normalized === 'anthropic') return 'AN'
  if (normalized === 'azure-openai') return 'AZ'
  return normalized.slice(0, 2).toUpperCase()
}

/**
 * 将模型供应商映射为原子品牌色类。
 *
 * @param provider 供应商标识。
 * @returns 供应商标记的背景与前景色类名。
 */
export function providerMarkClass(provider: string) {
  const normalized = provider.toLowerCase()
  if (normalized === 'anthropic') return 'bg-[#fff0f1] text-danger'
  if (normalized === 'azure-openai' || normalized === 'custom') return 'bg-info-soft text-info'
  return 'bg-primary-soft text-primary'
}

/**
 * 描述 API Key 的来源。
 *
 * @param connection 模型连接。
 * @returns 来源说明。
 */
export function keySourceLabel(connection: ModelConnectionItem) {
  if (!connection.hasApiKey) return '使用服务端环境变量'
  if (connection.secretRef) return '引用外部凭据'
  return '已加密保存'
}

/**
 * 将 API 异常转换为页面可读错误。
 *
 * @param error 捕获的异常。
 * @returns 适合展示的错误文本。
 */
export function errorText(error: unknown) {
  if (error instanceof ApiError) {
    return [error.code, error.message].filter(Boolean).join('：')
  }
  return error instanceof Error ? error.message : '请求失败。'
}
