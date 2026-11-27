import { randomBytes, scryptSync, timingSafeEqual } from 'node:crypto'

const KEY_LENGTH = 64

/**
 * 使用 scrypt 生成可持久化的密码摘要。
 *
 * @param password 原始密码。
 * @returns `scrypt$<salt>$<hash>` 格式的密码摘要。
 */
export function hashPassword(password: string) {
  const salt = randomBytes(16).toString('hex')
  const digest = scryptSync(password, salt, KEY_LENGTH).toString('hex')
  return `scrypt$${salt}$${digest}`
}

/**
 * 使用恒定时间比较校验密码。
 *
 * @param password 用户输入的原始密码。
 * @param stored 数据库中的密码摘要。
 * @returns 是否匹配。
 */
export function verifyPassword(password: string, stored: string) {
  const [algorithm, salt, digest] = stored.split('$')
  if (algorithm !== 'scrypt' || !salt || !digest) return false
  if (!/^[a-f0-9]{32}$/i.test(salt) || !/^[a-f0-9]{128}$/i.test(digest)) {
    return false
  }
  try {
    const expected = Buffer.from(digest, 'hex')
    const actual = scryptSync(password, salt, expected.length)
    return timingSafeEqual(actual, expected)
  } catch {
    return false
  }
}
