import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import {
  USER_CREATE_DEFAULTS,
  canToggleUser,
  filterUsers,
  formatUserDate,
  statusForSwitch,
  userRoleLabel,
} from '../../apps/web/src/pages/usersPage'
import type { AuthUser } from '../../apps/web/src/services/reflowApi'

const usersSource = readFileSync(
  new URL('../../apps/web/src/pages/UsersPage.vue', import.meta.url),
  'utf8',
)
const loginSource = readFileSync(
  new URL('../../apps/web/src/pages/LoginPage.vue', import.meta.url),
  'utf8',
)

const admin: AuthUser = {
  id: '00000000-0000-7000-8000-000000000001',
  username: 'admin',
  userNo: 'ADMIN001',
  role: 'admin',
  status: 1,
  createdAt: '2026-11-27T00:00:00.000Z',
  updatedAt: '2026-11-27T00:00:00.000Z',
}

const member: AuthUser = {
  ...admin,
  id: '018f0000-0000-7000-8000-000000000002',
  username: 'zhangsan',
  userNo: 'E1001',
  role: 'member',
}

test('users table exposes every required column', () => {
  for (const label of ['用户姓名', '工号', '角色', '状态', '创建时间']) {
    assert.match(usersSource, new RegExp(`>${label}<`))
  }
})

test('the create dialog fixes the role to member and uses the default password', () => {
  assert.match(usersSource, /data-testid="create-user-role"/)
  assert.match(usersSource, /<Select[\s\S]{0,120}?disabled/)
  assert.match(usersSource, /<Switch/)
  assert.deepEqual(USER_CREATE_DEFAULTS, {
    password: '123456',
    role: 'member',
    status: 1,
  })
})

test('the create password field can be revealed and hidden', () => {
  assert.match(usersSource, /data-testid="create-password-toggle"/)
  assert.match(usersSource, /createPasswordVisible \? 'text' : 'password'/)
  assert.match(usersSource, /<EyeOff[\s\S]*?<Eye /)
})

test('user status switches map directly to 0 and 1', () => {
  assert.equal(statusForSwitch(true), 1)
  assert.equal(statusForSwitch(false), 0)
  assert.equal(userRoleLabel('admin'), '管理员')
  assert.equal(userRoleLabel('member'), '成员')
  assert.equal(formatUserDate('2026-11-27T08:00:00.000Z').length > 0, true)
})

test('only another user can be disabled from the current admin session', () => {
  assert.equal(canToggleUser(admin, member), true)
  assert.equal(canToggleUser(admin, admin), false)
  assert.equal(canToggleUser(member, admin), false)
  assert.match(usersSource, /isCurrentUser\(user\)/)
})

test('user search matches username or user number case-insensitively', () => {
  const users = [admin, member]

  assert.deepEqual(
    filterUsers(users, ' ZHANG ').map((user) => user.id),
    [member.id],
  )
  assert.deepEqual(
    filterUsers(users, 'e1001').map((user) => user.id),
    [member.id],
  )
  assert.deepEqual(filterUsers(users, ''), users)
})

test('reserved login providers stay disabled and do not navigate externally', () => {
  assert.match(loginSource, /data-testid="login-google"[\s\S]*?disabled/)
  assert.match(loginSource, /data-testid="login-github"[\s\S]*?disabled/)
  assert.doesNotMatch(loginSource, /https:\/\/(accounts\.google|github\.com)/)
})
