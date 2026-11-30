import assert from 'node:assert/strict'
import test from 'node:test'
import { AppError } from '@ai-reflow/core'
import {
  assertAdmin,
  assertCanChangeUserStatus,
  assertCanDeleteUser,
  assertMemberAccount,
  isPublicApiPath,
  parseCreateUserBody,
  parseLoginBody,
  parseUpdateUserBody,
  parseUserPasswordBody,
  parseUserStatusBody,
} from '../../apps/server/src/user-api'

const admin = {
  id: '00000000-0000-7000-8000-000000000001',
  username: 'admin',
  userNo: 'ADMIN001',
  role: 'admin' as const,
  status: 1 as const,
  createdAt: '2026-11-27T00:00:00.000Z',
  updatedAt: '2026-11-27T00:00:00.000Z',
}

const member = {
  ...admin,
  id: '018f0000-0000-7000-8000-000000000002',
  username: 'zhangsan',
  userNo: 'E1001',
  role: 'member' as const,
}

/**
 * 判断错误是否为指定业务错误。
 *
 * @param code 业务错误码。
 * @param status HTTP 状态码。
 */
function isAppError(code: string, status: number) {
  return (error: unknown) =>
    error instanceof AppError &&
    error.code === code &&
    error.status === status
}

test('only health and login are public api paths', () => {
  assert.equal(isPublicApiPath('/api/health'), true)
  assert.equal(isPublicApiPath('/api/health/'), true)
  assert.equal(isPublicApiPath('/api/auth/login'), true)
  assert.equal(isPublicApiPath('/api/auth/me'), false)
  assert.equal(isPublicApiPath('/api/users'), false)
  assert.equal(isPublicApiPath('/mcp'), true)
})

test('user administration requires an admin role', () => {
  assert.doesNotThrow(() => assertAdmin(admin))
  assert.throws(
    () => assertAdmin(member),
    isAppError('FORBIDDEN', 403),
  )
  assert.throws(
    () => assertAdmin(undefined),
    isAppError('UNAUTHENTICATED', 401),
  )
})

test('user status only accepts the integers 0 and 1', () => {
  assert.equal(parseUserStatusBody({ status: 0 }), 0)
  assert.equal(parseUserStatusBody({ status: 1 }), 1)
  assert.throws(
    () => parseUserStatusBody({ status: 2 }),
    isAppError('USER_STATUS_INVALID', 422),
  )
  assert.throws(
    () => parseUserStatusBody({ status: '1' }),
    isAppError('USER_STATUS_INVALID', 422),
  )
})

test('new users default to the member role, enabled status and 123456', () => {
  assert.deepEqual(
    parseCreateUserBody({
      username: ' lisi ',
      userNo: ' E1002 ',
    }),
    {
      username: 'lisi',
      userNo: 'E1002',
      password: '123456',
      role: 'member',
      status: 1,
    },
  )
})

test('new user passwords must contain 6 to 16 characters', () => {
  for (const password of ['12345', '12345678901234567']) {
    assert.throws(
      () =>
        parseCreateUserBody({
          username: 'lisi',
          userNo: 'E1002',
          password,
        }),
      isAppError('USER_INPUT_INVALID', 422),
    )
  }
  assert.equal(
    parseCreateUserBody({
      username: 'lisi',
      userNo: 'E1002',
      password: '1234567890123456',
    }).password,
    '1234567890123456',
  )
})

test('login passwords must contain 6 to 16 characters', () => {
  assert.deepEqual(
    parseLoginBody({ userNo: ' ADMIN001 ', password: '123456' }),
    { userNo: 'ADMIN001', password: '123456' },
  )
  for (const password of ['12345', '12345678901234567']) {
    assert.throws(
      () => parseLoginBody({ userNo: 'ADMIN001', password }),
      isAppError('USER_INPUT_INVALID', 422),
    )
  }
  assert.throws(
    () => parseLoginBody({ username: 'admin', password: '123456' }),
    isAppError('USER_INPUT_INVALID', 422),
  )
})

test('new users cannot be created with the admin role', () => {
  assert.throws(
    () =>
      parseCreateUserBody({
        username: 'lisi',
        userNo: 'E1002',
        role: 'admin',
      }),
    isAppError('USER_ROLE_IMMUTABLE', 422),
  )
})

test('an administrator cannot disable the current account', () => {
  assert.doesNotThrow(() => assertCanChangeUserStatus(admin, admin.id, 1))
  assert.doesNotThrow(() => assertCanChangeUserStatus(admin, member.id, 0))
  assert.throws(
    () => assertCanChangeUserStatus(admin, admin.id, 0),
    isAppError('USER_SELF_DISABLE', 422),
  )
})

test('user profile updates trim account fields and validate status', () => {
  assert.deepEqual(
    parseUpdateUserBody({
      username: ' lisi ',
      userNo: ' E1002 ',
      status: 0,
    }),
    {
      username: 'lisi',
      userNo: 'E1002',
      status: 0,
    },
  )
  assert.throws(
    () =>
      parseUpdateUserBody({
        username: '',
        userNo: 'E1002',
        status: 1,
      }),
    isAppError('USER_INPUT_INVALID', 422),
  )
  assert.throws(
    () =>
      parseUpdateUserBody({
        username: 'lisi',
        userNo: 'E1002',
        status: 2,
      }),
    isAppError('USER_INPUT_INVALID', 422),
  )
})

test('an administrator cannot delete the current account', () => {
  assert.doesNotThrow(() => assertCanDeleteUser(admin, member.id))
  assert.throws(
    () => assertCanDeleteUser(admin, admin.id),
    isAppError('USER_SELF_DELETE', 422),
  )
})

test('member passwords must contain 6 to 16 characters', () => {
  assert.equal(
    parseUserPasswordBody({ password: 'newpass123' }),
    'newpass123',
  )
  for (const password of ['12345', '12345678901234567']) {
    assert.throws(
      () => parseUserPasswordBody({ password }),
      isAppError('USER_INPUT_INVALID', 422),
    )
  }
})

test('administrator accounts are protected from management mutations', () => {
  assert.throws(
    () => assertMemberAccount(admin),
    isAppError('USER_ADMIN_IMMUTABLE', 422),
  )
  assert.doesNotThrow(() => assertMemberAccount(member))
  assert.throws(
    () => assertMemberAccount(null),
    isAppError('USER_NOT_FOUND', 404),
  )
})
