import { createHmac, timingSafeEqual } from 'node:crypto'

export const SESSION_COOKIE_NAME = 'reflow_session'
export const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000

export type AuthRole = 'admin' | 'member'

interface SessionPayload {
  sub: string
  role: AuthRole
  exp: number
}

/**
 * 将 Buffer 编码为 URL 安全的 base64。
 *
 * @param value 待编码内容。
 * @returns 不含填充符的 base64url。
 */
function encodeBase64Url(value: Buffer | string) {
  return Buffer.from(value)
    .toString('base64')
    .replaceAll('+', '-')
    .replaceAll('/', '_')
    .replace(/=+$/g, '')
}

/**
 * 解析 base64url 文本。
 *
 * @param value 编码内容。
 * @returns 解码后的文本。
 */
function decodeBase64Url(value: string) {
  const padded = value.replaceAll('-', '+').replaceAll('_', '/')
    + '='.repeat((4 - (value.length % 4)) % 4)
  return Buffer.from(padded, 'base64').toString('utf8')
}

/**
 * 计算会话签名。
 *
 * @param payload 编码后的会话载荷。
 * @param secret 服务端签名密钥。
 * @returns HMAC-SHA256 签名。
 */
function signPayload(payload: string, secret: string) {
  return encodeBase64Url(createHmac('sha256', secret).update(payload).digest())
}

/**
 * 生成带用户身份的签名会话令牌。
 *
 * @param input 用户、角色、密钥与可选时间戳。
 * @returns 可直接写入 Cookie 的令牌。
 */
export function signSessionToken(input: {
  userId: string
  role: AuthRole
  secret: string
  now?: number
}) {
  const now = input.now ?? Date.now()
  const payload: SessionPayload = {
    sub: input.userId,
    role: input.role,
    exp: now + SESSION_TTL_MS,
  }
  const encoded = encodeBase64Url(JSON.stringify(payload))
  return `${encoded}.${signPayload(encoded, input.secret)}`
}

/**
 * 校验签名与有效期并读取用户身份。
 *
 * @param token Cookie 中的会话令牌。
 * @param secret 服务端签名密钥。
 * @param now 当前时间戳。
 * @returns 有效身份；无效时返回 null。
 */
export function verifySessionToken(
  token: string,
  secret: string,
  now = Date.now(),
) {
  const [encoded, signature] = token.split('.')
  if (!encoded || !signature) return null
  const expected = signPayload(encoded, secret)
  const actualBuffer = Buffer.from(signature)
  const expectedBuffer = Buffer.from(expected)
  if (
    actualBuffer.length !== expectedBuffer.length ||
    !timingSafeEqual(actualBuffer, expectedBuffer)
  ) {
    return null
  }
  try {
    const payload = JSON.parse(decodeBase64Url(encoded)) as Partial<SessionPayload>
    if (
      typeof payload.sub !== 'string' ||
      (payload.role !== 'admin' && payload.role !== 'member') ||
      typeof payload.exp !== 'number' ||
      payload.exp <= now
    ) {
      return null
    }
    return { userId: payload.sub, role: payload.role }
  } catch {
    return null
  }
}

/**
 * 构造登录会话 Cookie。
 *
 * @param token 会话令牌。
 * @param secure 是否仅通过 HTTPS 发送。
 * @returns Set-Cookie 头值。
 */
export function sessionCookie(token: string, secure: boolean) {
  return [
    `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    `Max-Age=${Math.floor(SESSION_TTL_MS / 1000)}`,
    ...(secure ? ['Secure'] : []),
  ].join('; ')
}

/**
 * 构造清除登录 Cookie。
 *
 * @param secure 是否仅通过 HTTPS 发送。
 * @returns Set-Cookie 头值。
 */
export function clearSessionCookie(secure: boolean) {
  return [
    `${SESSION_COOKIE_NAME}=`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    'Max-Age=0',
    ...(secure ? ['Secure'] : []),
  ].join('; ')
}

/**
 * 从 Cookie 请求头读取会话令牌。
 *
 * @param cookieHeader 原始 Cookie 请求头。
 * @returns 会话令牌或 null。
 */
export function readSessionCookie(cookieHeader: string | undefined) {
  if (!cookieHeader) return null
  for (const part of cookieHeader.split(';')) {
    const [name, ...rest] = part.trim().split('=')
    if (name === SESSION_COOKIE_NAME) return decodeURIComponent(rest.join('='))
  }
  return null
}
