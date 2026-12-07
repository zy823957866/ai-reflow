import { AppError } from '@ai-reflow/core'
import type {
  CreateUserInput,
  UserDto,
  UserStatus,
} from '@ai-reflow/platform'
import { z } from 'zod'

export const DEFAULT_USER_PASSWORD = '123456'

const createUserSchema = z.object({
  username: z.string().trim().min(1, '请输入用户名。').max(64, '用户名不能超过 64 个字符。'),
  userNo: z.string().trim().min(1, '请输入工号。').max(64, '工号不能超过 64 个字符。'),
  password: z
    .string()
    .min(6, '密码至少 6 位。')
    .max(16, '密码最多 16 位。')
    .default(DEFAULT_USER_PASSWORD),
  role: z.enum(['admin', 'member']).optional(),
  status: z.union([z.literal(0), z.literal(1)]).default(1),
})

const loginSchema = z.object({
  userNo: z.string().trim().min(1, '请输入工号。').max(64, '工号不能超过 64 个字符。'),
  password: z
    .string()
    .min(6, '密码至少 6 位。')
    .max(16, '密码最多 16 位。'),
})

const userStatusSchema = z.object({
  status: z.union([z.literal(0), z.literal(1)]),
})

const updateUserSchema = z.object({
  username: z.string().trim().min(1, '请输入用户名。').max(64, '用户名不能超过 64 个字符。'),
  userNo: z.string().trim().min(1, '请输入工号。').max(64, '工号不能超过 64 个字符。'),
  status: z.union([z.literal(0), z.literal(1)]),
})

const userPasswordSchema = z.object({
  password: z
    .string()
    .min(6, '密码至少 6 位。')
    .max(16, '密码最多 16 位。'),
})

/**
 * 判断请求是否绕过登录校验。
 *
 * `/api` 之外的路径属于 MCP 等独立认证入口；健康检查和登录本身也必须公开。
 *
 * @param path 请求路径。
 * @returns 是否允许匿名访问。
 */
export function isPublicApiPath(path: string) {
  const normalized = (path.split('?')[0] ?? '/').replace(/\/+$/, '') || '/'
  if (!normalized.startsWith('/api')) return true
  return normalized === '/api/health'
    || normalized === '/api/auth/login'
    || normalized === '/api/hooks'
    || normalized.startsWith('/api/hooks/')
    || normalized === '/api/local-runners/pair'
    || normalized === '/api/local-runner'
    || normalized.startsWith('/api/local-runner/')
}

/**
 * 要求当前用户具有管理员角色。
 *
 * @param user 登录用户。
 */
export function assertAdmin(user: UserDto | undefined): asserts user is UserDto {
  if (!user) {
    throw new AppError({
      code: 'UNAUTHENTICATED',
      message: '请先登录。',
      status: 401,
    })
  }
  if (user.role !== 'admin') {
    throw new AppError({
      code: 'FORBIDDEN',
      message: '仅管理员可以执行该操作。',
      status: 403,
    })
  }
}

/**
 * 校验登录请求。
 *
 * @param value 请求体。
 * @returns 规范化后的工号和原始密码。
 */
export function parseLoginBody(value: unknown) {
  const parsed = loginSchema.safeParse(value)
  if (!parsed.success) {
    throw invalidInput('工号或密码未通过校验。', parsed.error)
  }
  return parsed.data
}

/**
 * 校验新增用户请求，并固定角色为成员。
 *
 * @param value 请求体。
 * @returns 可直接交给用户仓库的创建参数。
 */
export function parseCreateUserBody(value: unknown): CreateUserInput & { role: 'member' } {
  const parsed = createUserSchema.safeParse(value)
  if (!parsed.success) {
    throw invalidInput('用户信息未通过校验。', parsed.error)
  }
  if (parsed.data.role === 'admin') {
    throw new AppError({
      code: 'USER_ROLE_IMMUTABLE',
      message: '新增用户角色固定为成员。',
      status: 422,
    })
  }
  return {
    username: parsed.data.username,
    userNo: parsed.data.userNo,
    password: parsed.data.password,
    role: 'member',
    status: parsed.data.status,
  }
}

/**
 * 校验用户状态切换请求。
 *
 * @param value 请求体。
 * @returns 0 或 1。
 */
export function parseUserStatusBody(value: unknown): UserStatus {
  const parsed = userStatusSchema.safeParse(value)
  if (!parsed.success) {
    throw new AppError({
      code: 'USER_STATUS_INVALID',
      message: '用户状态只能为 0 或 1。',
      status: 422,
      issues: parsed.error.issues.map((issue) => ({
        code: 'USER_STATUS_INVALID',
        message: issue.message,
        field: issue.path.join('.'),
      })),
    })
  }
  return parsed.data.status
}

/**
 * 校验用户资料更新请求。
 *
 * @param value 请求体。
 * @returns 规范化后的用户名、工号和状态。
 */
export function parseUpdateUserBody(value: unknown) {
  const parsed = updateUserSchema.safeParse(value)
  if (!parsed.success) {
    throw invalidInput('用户信息未通过校验。', parsed.error)
  }
  return parsed.data
}

/**
 * 校验修改用户密码请求。
 *
 * @param value 请求体。
 * @returns 新密码。
 */
export function parseUserPasswordBody(value: unknown) {
  const parsed = userPasswordSchema.safeParse(value)
  if (!parsed.success) {
    throw invalidInput('密码未通过校验。', parsed.error)
  }
  return parsed.data.password
}

/**
 * 阻止管理员停用自己的当前账号。
 *
 * @param actor 当前登录管理员。
 * @param targetId 目标用户 ID。
 * @param status 目标状态。
 */
export function assertCanChangeUserStatus(
  actor: UserDto,
  targetId: string,
  status: UserStatus,
) {
  if (status === 0 && actor.id === targetId) {
    throw new AppError({
      code: 'USER_SELF_DISABLE',
      message: '不能停用当前登录账号。',
      status: 422,
    })
  }
}

/**
 * 阻止管理员删除自己的当前账号。
 *
 * @param actor 当前登录管理员。
 * @param targetId 目标用户 ID。
 */
export function assertCanDeleteUser(actor: UserDto, targetId: string) {
  if (actor.id === targetId) {
    throw new AppError({
      code: 'USER_SELF_DELETE',
      message: '不能删除当前登录账号。',
      status: 422,
    })
  }
}

/**
 * 仅允许编辑、删除或重置成员账号。
 *
 * @param target 目标用户。
 */
export function assertMemberAccount(target: UserDto | null): asserts target is UserDto {
  if (!target) {
    throw new AppError({
      code: 'USER_NOT_FOUND',
      message: '用户不存在。',
      status: 404,
    })
  }
  if (target.role === 'admin') {
    throw new AppError({
      code: 'USER_ADMIN_IMMUTABLE',
      message: '管理员账号不支持编辑、删除或修改密码。',
      status: 422,
    })
  }
}

/**
 * 把 Zod 校验错误转换为稳定的业务错误。
 *
 * @param message 面向用户的错误说明。
 * @param error Zod 错误。
 * @returns 请求参数错误。
 */
function invalidInput(message: string, error: z.ZodError) {
  return new AppError({
    code: 'USER_INPUT_INVALID',
    message,
    status: 422,
    issues: error.issues.map((issue) => ({
      code: 'USER_INPUT_INVALID',
      message: issue.message,
      field: issue.path.join('.'),
    })),
  })
}
