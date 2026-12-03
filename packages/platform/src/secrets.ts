import { AppError } from '@ai-reflow/core'

export const SECRET_REF_PATTERN = /^secret:\/\/[A-Za-z0-9._/-]+$/

/**
 * 指向「连接自身绑定的托管密钥」的引用。
 *
 * 与 `secret://env/NAME` 不同，该引用由调用方在拥有连接上下文时解析，
 * 用于把界面里绑定的密钥按请求下发给下游服务。
 */
export const BOUND_CREDENTIAL_REF = 'secret://credential/self'

/**
 * 判断字符串是否是完整的 secret:// 引用。
 *
 * 只有整串匹配才解析，避免把普通文本里的片段误判成凭据。
 *
 * @param value 待判断字符串。
 * @returns 是否为凭据引用。
 */
export function isSecretRef(value: string) {
  return SECRET_REF_PATTERN.test(value)
}

/**
 * 解析 `secret://env/NAME`。
 *
 * 其它来源在当前版本明确报错，不做静默降级。
 *
 * @param ref 凭据引用。
 * @param env 环境变量来源。
 * @returns 密钥明文。
 */
export async function resolveSecretRef(
  ref: string,
  env: NodeJS.ProcessEnv = process.env,
): Promise<string> {
  const match = /^secret:\/\/env\/([A-Za-z_][A-Za-z0-9_]*)$/.exec(ref)
  if (match) {
    const value = env[match[1]]
    if (!value) {
      throw new AppError({
        code: 'SECRET_NOT_FOUND',
        message: `环境变量 ${match[1]} 未设置，无法解析 ${ref}。`,
        status: 503,
      })
    }
    return value
  }
  if (ref.startsWith('secret://workspace/')) {
    throw new AppError({
      code: 'SECRET_SOURCE_UNSUPPORTED',
      message: 'secret://workspace 尚未接入运行时，请改用 secret://env/NAME。',
      status: 501,
    })
  }
  throw new AppError({
    code: 'SECRET_SOURCE_UNSUPPORTED',
    message: `不支持的凭据来源：${ref}。`,
    status: 501,
  })
}

/**
 * 兼容既有 MCP 命名约定读取令牌。
 *
 * @param slug MCP Server slug。
 * @param credentialName 凭据名。
 * @param env 环境变量来源。
 * @returns 令牌或 undefined。
 */
export function resolveMcpEnvToken(
  slug: string,
  credentialName: string | null,
  env: NodeJS.ProcessEnv = process.env,
) {
  const upper = slug.toUpperCase().replaceAll('-', '_')
  const candidates = [
    `AI_REFLOW_MCP_${upper}_TOKEN`,
    `MCP_${upper}_TOKEN`,
    credentialName?.toUpperCase().replaceAll('-', '_'),
  ]
  for (const key of candidates) {
    if (key && env[key]) return env[key]
  }
  return undefined
}

/**
 * 为裸 token 补上 Bearer 前缀。
 *
 * `headers.Authorization` 可以直接引用 `secret://env/NAME`；解析后的裸值需要
 * 补标准方案名，避免把 token 原样发给远端。
 *
 * @param name 请求头名称。
 * @param value 已解析的请求头值。
 * @returns 可直接发送的请求头值。
 */
export function normalizeAuthHeader(name: string, value: string) {
  if (name.toLowerCase() !== 'authorization') return value
  return /^[A-Za-z][A-Za-z0-9-]*\s/.test(value) ? value : `Bearer ${value}`
}
