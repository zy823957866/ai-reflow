import { apiDelete, apiGet, apiPatch, apiPost } from '@/api/client'
import type { AuthRole, AuthUser } from '@/services/reflowApi'

export type { AuthRole, AuthUser }

export interface CreateUserInput {
  username: string
  userNo: string
  password: string
  role: AuthRole
  status: 0 | 1
}

export interface UpdateUserInput {
  username: string
  userNo: string
  status: 0 | 1
}

export interface DeleteUserResult {
  deleted: true
}

/**
 * 查询全部用户。
 *
 * @returns 用户列表。
 */
export function listUsers() {
  return apiGet<AuthUser[]>('/api/users')
}

/**
 * 创建成员账号。
 *
 * @param input 用户名、工号、密码和状态。
 * @returns 新用户。
 */
export function createUser(input: CreateUserInput) {
  return apiPost<AuthUser>('/api/users', input)
}

/**
 * 更新用户资料与状态。
 *
 * @param id 用户 ID。
 * @param input 用户名、工号和状态。
 * @returns 更新后的用户。
 */
export function updateUser(id: string, input: UpdateUserInput) {
  return apiPatch<AuthUser>(
    `/api/users/${encodeURIComponent(id)}`,
    input,
  )
}

/**
 * 修改成员账号密码。
 *
 * @param id 用户 ID。
 * @param password 新密码。
 * @returns 更新后的用户。
 */
export function updateUserPassword(id: string, password: string) {
  return apiPatch<AuthUser>(
    `/api/users/${encodeURIComponent(id)}/password`,
    { password },
  )
}

/**
 * 启用或停用用户。
 *
 * @param id 用户 ID。
 * @param status 0 或 1。
 * @returns 更新后的用户。
 */
export function updateUserStatus(id: string, status: 0 | 1) {
  return apiPatch<AuthUser>(
    `/api/users/${encodeURIComponent(id)}/status`,
    { status },
  )
}

/**
 * 删除用户账号。
 *
 * @param id 用户 ID。
 * @returns 删除确认。
 */
export function deleteUser(id: string) {
  return apiDelete<DeleteUserResult>(
    `/api/users/${encodeURIComponent(id)}`,
  )
}
