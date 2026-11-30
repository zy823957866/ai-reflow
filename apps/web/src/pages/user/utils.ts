import type { AuthRole, AuthUser } from '@/services/reflowApi'

export const USER_CREATE_DEFAULTS = {
  password: '123456',
  role: 'member',
  status: 1,
} as const

/**
 * 返回角色中文名称。
 *
 * @param role 用户角色。
 * @returns 展示文本。
 */
export function userRoleLabel(role: AuthRole) {
  return role === 'admin' ? '管理员' : '成员'
}

/**
 * 格式化用户创建时间。
 *
 * @param value ISO 时间。
 * @returns 本地化日期。
 */
export function formatUserDate(value: string) {
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return '—'
  return new Intl.DateTimeFormat('zh-CN', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(date)
}

/**
 * 将开关值转换为数据库状态。
 *
 * @param enabled 是否启用。
 * @returns 1 或 0。
 */
export function statusForSwitch(enabled: boolean): 0 | 1 {
  return enabled ? 1 : 0
}

/**
 * 判断当前管理员是否可以切换目标用户状态。
 *
 * @param actor 当前登录用户。
 * @param target 目标用户。
 * @returns 是否允许切换。
 */
export function canToggleUser(actor: AuthUser, target: AuthUser) {
  return actor.role === 'admin' && actor.id !== target.id
}

/**
 * 判断当前管理员是否可以删除目标用户。
 *
 * @param actor 当前登录用户。
 * @param target 目标用户。
 * @returns 是否允许删除。
 */
export function canDeleteUser(actor: AuthUser, target: AuthUser) {
  return actor.role === 'admin' && actor.id !== target.id
}

/**
 * 按用户名或用户编号筛选账号。
 *
 * @param users 完整用户列表。
 * @param query 搜索关键词。
 * @returns 匹配关键词的用户。
 */
export function filterUsers(users: AuthUser[], query: string) {
  const keyword = query.trim().toLowerCase()
  if (!keyword) return users
  return users.filter(
    (user) =>
      user.username.toLowerCase().includes(keyword) ||
      user.userNo.toLowerCase().includes(keyword),
  )
}
