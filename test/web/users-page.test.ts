import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import {
  USER_CREATE_DEFAULTS,
  canDeleteUser,
  canToggleUser,
  filterUsers,
  formatUserDate,
  statusForSwitch,
  userRoleLabel,
} from '../../apps/web/src/pages/user/utils'
import type { AuthUser } from '../../apps/web/src/services/reflowApi'

const usersSource = readFileSync(
  new URL('../../apps/web/src/pages/user/index.vue', import.meta.url),
  'utf8',
)
const formDialogSource = readFileSync(
  new URL('../../apps/web/src/pages/user/components/UserFormDialog.vue', import.meta.url),
  'utf8',
)
const deleteConfirmSource = readFileSync(
  new URL('../../apps/web/src/pages/user/components/UserDeleteConfirm.vue', import.meta.url),
  'utf8',
)
const passwordDialogSource = readFileSync(
  new URL('../../apps/web/src/pages/user/components/UserPasswordDialog.vue', import.meta.url),
  'utf8',
)
const userApiSource = readFileSync(
  new URL('../../apps/web/src/pages/user/api/index.ts', import.meta.url),
  'utf8',
)
const uiIndexSource = readFileSync(
  new URL('../../packages/ui/src/index.ts', import.meta.url),
  'utf8',
)
const alertDialogIndexSource = readFileSync(
  new URL('../../packages/ui/src/components/alert-dialog/index.ts', import.meta.url),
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
  assert.match(formDialogSource, /data-testid="user-form-role"/)
  assert.match(formDialogSource, /<Select[\s\S]{0,120}?disabled/)
  assert.match(formDialogSource, /<Switch/)
  assert.deepEqual(USER_CREATE_DEFAULTS, {
    password: '123456',
    role: 'member',
    status: 1,
  })
})

test('the create password field can be revealed and hidden', () => {
  assert.match(formDialogSource, /data-testid="user-form-password-toggle"/)
  assert.match(formDialogSource, /passwordVisible \? 'text' : 'password'/)
  assert.match(formDialogSource, /<EyeOff[\s\S]*?<Eye /)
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
  assert.equal(canDeleteUser(admin, member), true)
  assert.equal(canDeleteUser(admin, admin), false)
  assert.equal(canDeleteUser(member, admin), false)
  assert.match(usersSource, /isCurrentUser\(user\)/)
})

test('create and edit share one form dialog', () => {
  assert.match(usersSource, /user-edit-/)
  assert.match(usersSource, /<UserFormDialog/)
  assert.doesNotMatch(usersSource, /UserCreateDialog|UserEditDialog/)
  assert.match(formDialogSource, /mode: 'create' \| 'edit'/)
  assert.match(formDialogSource, /v-if="mode === 'create'"/)
  assert.match(formDialogSource, /const title = computed/)
})

test('delete uses the shared alert dialog with a second confirmation', () => {
  assert.match(usersSource, /user-delete-/)
  assert.match(usersSource, /<UserDeleteConfirm/)
  assert.match(deleteConfirmSource, /<AlertDialog/)
  assert.match(deleteConfirmSource, /<AlertDialogContent/)
  assert.match(deleteConfirmSource, /<AlertDialogCancel/)
  assert.match(deleteConfirmSource, /删除用户/)
  assert.match(deleteConfirmSource, /删除后该账号将无法登录/)
  assert.match(deleteConfirmSource, /data-testid="confirm-delete-user"/)
  assert.match(deleteConfirmSource, /variant="destructive"/)
  assert.doesNotMatch(deleteConfirmSource, /<Dialog[\s>]/)
  assert.match(usersSource, /@confirm="submitDelete"/)
  assert.match(usersSource, /deleteUser\(target\.id\)/)
  assert.match(uiIndexSource, /components\/alert-dialog/)
  assert.match(alertDialogIndexSource, /export \{ default as AlertDialog \}/)
})

test('members can change passwords while administrator actions stay hidden', () => {
  assert.match(usersSource, /v-if="user\.role !== 'admin'"/)
  assert.match(usersSource, /user-password-/)
  assert.match(usersSource, /<UserPasswordDialog/)
  assert.match(usersSource, /updateUserPassword\(target\.id, password\)/)
  assert.match(passwordDialogSource, /data-testid="user-password-new"/)
  assert.match(passwordDialogSource, /data-testid="user-password-confirm"/)
  assert.match(passwordDialogSource, /两次输入的密码不一致/)
  assert.match(userApiSource, /\/password/)
})

test('the user module owns its request layer', () => {
  assert.match(userApiSource, /apiDelete/)
  assert.match(userApiSource, /apiPatch/)
  assert.match(userApiSource, /\/api\/users\//)
  assert.match(usersSource, /from '\.\/api'/)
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
