export const LOGIN_PASSWORD_MIN = 6
export const LOGIN_PASSWORD_MAX = 16

/**
 * 校验登录密码长度。
 *
 * @param password 原始密码。
 * @returns 错误提示；合法时返回 null。
 */
export function passwordValidationMessage(password: string) {
  if (password.length < LOGIN_PASSWORD_MIN) {
    return `密码至少 ${LOGIN_PASSWORD_MIN} 位。`
  }
  if (password.length > LOGIN_PASSWORD_MAX) {
    return `密码最多 ${LOGIN_PASSWORD_MAX} 位。`
  }
  return null
}

/**
 * 只允许跳回站内路径，避免登录参数造成开放重定向。
 *
 * @param value 路由查询参数。
 * @returns 安全的站内路径。
 */
export function safeRedirect(value: unknown) {
  const raw = Array.isArray(value) ? value[0] : value
  if (typeof raw !== 'string') return '/'
  if (!raw.startsWith('/') || raw.startsWith('//')) return '/'
  const path = raw.split(/[?#]/)[0] ?? ''
  if (path === '/login' || path.startsWith('/login/')) return '/'
  return raw
}

/**
 * 提取登录失败的可读提示。
 *
 * @param error 登录异常。
 * @returns 用户可读错误。
 */
export function loginErrorMessage(error: unknown) {
  return error instanceof Error && error.message
    ? error.message
    : '登录失败，请稍后重试。'
}
