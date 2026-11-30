import { AppError } from '@ai-reflow/core'
import type { DatabaseClient } from '../client'
import { hashPassword } from '../../security/password'

export type UserRole = 'admin' | 'member'
export type UserStatus = 0 | 1

export interface UserRow {
  id: string
  username: string
  user_no: string
  password: string
  role: UserRole
  status: UserStatus
  created_at: Date | string
  updated_at: Date | string
}

export interface UserDto {
  id: string
  username: string
  userNo: string
  role: UserRole
  status: UserStatus
  createdAt: string
  updatedAt: string
}

export interface CreateUserInput {
  username: string
  userNo: string
  password: string
  role?: UserRole
  status?: UserStatus
}

export interface UpdateUserInput {
  username: string
  userNo: string
  status: UserStatus
}

/**
 * 用户账号、密码与启停状态的数据访问层。
 */
export class UserRepository {
  /**
   * 创建用户仓库。
   *
   * @param sql PostgreSQL 连接。
   */
  constructor(private readonly sql: DatabaseClient) {}

  /**
   * 按规范化工号查找登录用户。
   *
   * @param userNo 登录工号。
   * @returns 包含密码摘要的内部用户行。
   */
  async findByUserNo(userNo: string) {
    const [row] = await this.sql<UserRow[]>`
      select *
      from users
      where lower(user_no) = lower(${userNo.trim()})
        and deleted_at is null
      limit 1
    `
    return row ?? null
  }

  /**
   * 按用户 ID 读取安全 DTO。
   *
   * @param id 用户 ID。
   * @returns 不包含密码的用户 DTO。
   */
  async findById(id: string) {
    const [row] = await this.sql<UserRow[]>`
      select *
      from users
      where id = ${id}
        and deleted_at is null
      limit 1
    `
    return row ? toUserDto(row) : null
  }

  /**
   * 查询全部未删除用户。
   *
   * @returns 按创建时间倒序的用户 DTO。
   */
  async list() {
    const rows = await this.sql<UserRow[]>`
      select *
      from users
      where deleted_at is null
      order by created_at desc
    `
    return rows.map(toUserDto)
  }

  /**
   * 创建成员账号。
   *
   * @param input 用户名、工号、密码和状态。
   * @returns 新用户 DTO。
   */
  async create(input: CreateUserInput) {
    if (input.role && input.role !== 'member') {
      throw new AppError({
        code: 'USER_ROLE_IMMUTABLE',
        message: '新增用户角色固定为成员。',
        status: 422,
      })
    }
    const status = normalizeStatus(input.status ?? 1)
    try {
      const [row] = await this.sql<UserRow[]>`
        insert into users (
          username, user_no, password, role, status
        )
        values (
          ${input.username.trim()},
          ${input.userNo.trim()},
          ${hashPassword(input.password)},
          ${'member'},
          ${status}
        )
        returning *
      `
      return toUserDto(row)
    } catch (error) {
      rethrowUserWriteError(error)
    }
  }

  /**
   * 更新用户资料与状态。
   *
   * @param id 用户 ID。
   * @param input 用户名、工号和状态。
   * @returns 更新后的用户 DTO。
   */
  async update(id: string, input: UpdateUserInput) {
    const status = normalizeStatus(input.status)
    try {
      const [row] = await this.sql<UserRow[]>`
        update users
        set
          username = ${input.username.trim()},
          user_no = ${input.userNo.trim()},
          status = ${status},
          updated_at = now()
        where id = ${id}
          and role = ${'member'}
          and deleted_at is null
        returning *
      `
      if (!row) {
        throw userNotFound()
      }
      return toUserDto(row)
    } catch (error) {
      rethrowUserWriteError(error)
    }
  }

  /**
   * 修改成员账号密码。
   *
   * @param id 用户 ID。
   * @param password 新密码。
   * @returns 更新后的用户 DTO。
   */
  async updatePassword(id: string, password: string) {
    const [row] = await this.sql<UserRow[]>`
      update users
      set password = ${hashPassword(password)}, updated_at = now()
      where id = ${id}
        and role = ${'member'}
        and deleted_at is null
      returning *
    `
    if (!row) {
      throw userNotFound()
    }
    return toUserDto(row)
  }

  /**
   * 软删除用户账号。
   *
   * @param id 用户 ID。
   * @returns 删除确认。
   */
  async remove(id: string) {
    const [row] = await this.sql<{ id: string }[]>`
      update users
      set deleted_at = now(), updated_at = now()
      where id = ${id}
        and role = ${'member'}
        and deleted_at is null
      returning id
    `
    if (!row) {
      throw userNotFound()
    }
    return { deleted: true as const }
  }

  /**
   * 更新启用 / 停用状态。
   *
   * @param id 用户 ID。
   * @param status 0 或 1。
   * @returns 更新后的用户 DTO。
   */
  async updateStatus(id: string, status: UserStatus) {
    const normalized = normalizeStatus(status)
    const [row] = await this.sql<UserRow[]>`
      update users
      set status = ${normalized}, updated_at = now()
      where id = ${id}
        and deleted_at is null
      returning *
    `
    if (!row) {
      throw userNotFound()
    }
    return toUserDto(row)
  }
}

/**
 * 校验并归一化用户状态。
 *
 * @param status 待校验值。
 * @returns 合法状态。
 */
function normalizeStatus(status: UserStatus): UserStatus {
  if (status !== 0 && status !== 1) {
    throw new AppError({
      code: 'USER_STATUS_INVALID',
      message: '用户状态只能为 0 或 1。',
      status: 422,
    })
  }
  return status
}

/**
 * 将内部用户行转换为安全 DTO。
 *
 * @param row 用户行。
 * @returns 不含密码的用户 DTO。
 */
function toUserDto(row: UserRow): UserDto {
  return {
    id: row.id,
    username: row.username,
    userNo: row.user_no,
    role: row.role,
    status: row.status,
    createdAt: new Date(row.created_at).toISOString(),
    updatedAt: new Date(row.updated_at).toISOString(),
  }
}

/**
 * 判断 PostgreSQL 唯一约束错误。
 *
 * @param error 数据库异常。
 * @returns 是否为 23505。
 */
function isUniqueViolation(error: unknown) {
  return Boolean(
    error &&
      typeof error === 'object' &&
      'code' in error &&
      (error as { code?: unknown }).code === '23505',
  )
}

/**
 * 将用户写入异常转换为稳定的业务错误。
 *
 * @param error 数据库异常。
 */
function rethrowUserWriteError(error: unknown): never {
  if (isUniqueViolation(error)) {
    throw new AppError({
      code: 'USER_ALREADY_EXISTS',
      message: '用户名或工号已存在。',
      status: 409,
    })
  }
  throw error
}

/**
 * 创建用户不存在错误。
 *
 * @returns 404 业务错误。
 */
function userNotFound() {
  return new AppError({
    code: 'USER_NOT_FOUND',
    message: '用户不存在。',
    status: 404,
  })
}
