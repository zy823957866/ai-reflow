import assert from 'node:assert/strict'
import test from 'node:test'
import { AppError } from '@ai-reflow/core'
import { UserRepository } from '@ai-reflow/platform'

const userId = '018f0000-0000-7000-8000-000000000001'

test('user creation hashes the password and never exposes it in the DTO', async () => {
  const captured: unknown[][] = []
  const repository = new UserRepository(createUserSql(captured))

  const user = await repository.create({
    username: 'zhangsan',
    userNo: 'E1002',
    password: '123456',
    status: 1,
  })

  const storedPassword = captured.flat().find(
    (value) => typeof value === 'string' && value.startsWith('scrypt$'),
  )
  assert.equal(typeof storedPassword, 'string')
  assert.equal('password' in user, false)
  assert.equal(user.username, 'zhangsan')
  assert.equal(user.role, 'member')
  assert.equal(user.status, 1)
})

test('user creation rejects a caller-supplied admin role', async () => {
  const repository = new UserRepository(createUserSql([]))

  await assert.rejects(
    () =>
      repository.create({
        username: 'second-admin',
        userNo: 'A0002',
        password: '123456',
        role: 'admin',
        status: 1,
      }),
    (error: unknown) =>
      error instanceof AppError &&
      error.code === 'USER_ROLE_IMMUTABLE' &&
      error.status === 422,
  )
})

test('user status only accepts 0 or 1', async () => {
  const repository = new UserRepository(createUserSql([]))

  await assert.rejects(
    () => repository.updateStatus(userId, 2 as never),
    (error: unknown) =>
      error instanceof AppError &&
      error.code === 'USER_STATUS_INVALID' &&
      error.status === 422,
  )
})

test('user profile updates return a safe DTO without the password', async () => {
  const captured: unknown[][] = []
  const repository = new UserRepository(createUserSql(captured))

  const user = await repository.update(userId, {
    username: ' lisi ',
    userNo: ' E1003 ',
    status: 0,
  })

  assert.equal(user.username, 'lisi')
  assert.equal(user.userNo, 'E1003')
  assert.equal(user.status, 0)
  assert.equal('password' in user, false)
  assert.ok(captured.flat().includes('lisi'))
  assert.ok(captured.flat().includes('E1003'))
})

test('user deletion is a soft delete that returns a confirmation', async () => {
  const repository = new UserRepository(createUserSql([]))

  await assert.doesNotReject(() => repository.remove(userId))
  assert.deepEqual(await repository.remove(userId), { deleted: true })
})

test('login lookup uses the user number and trims its value', async () => {
  const captured: unknown[][] = []
  const repository = new UserRepository(createUserSql(captured))

  const row = await repository.findByUserNo(' e1002 ')

  assert.equal(row?.user_no, 'E1002')
  assert.ok(captured.flat().includes('e1002'))
})

test('password changes hash the new password and return a safe DTO', async () => {
  const captured: unknown[][] = []
  const repository = new UserRepository(createUserSql(captured))

  const user = await repository.updatePassword(userId, 'newpass123')

  assert.equal(user.username, 'zhangsan')
  assert.equal('password' in user, false)
  const storedPassword = captured.flat().find(
    (value) => typeof value === 'string' && value.startsWith('scrypt$'),
  )
  assert.equal(typeof storedPassword, 'string')
})

function createUserSql(captured: unknown[][]) {
  const row = {
    id: userId,
    username: 'zhangsan',
    user_no: 'E1002',
    password: 'scrypt$37f88264d5873026129b5a699b3b9878$27b4ebde9d43d66dc9446bf28df9a7b6101df0539051903e6cc5997e2b99d0e04c5cd24114d994f629ecdfc33e0e242b7d88ca77f5ee29cbc0c0a0f1bd19215e',
    role: 'member',
    status: 1,
    created_at: new Date('2026-11-27T00:00:00.000Z'),
    updated_at: new Date('2026-11-27T00:00:00.000Z'),
  }
  const tag = (strings: TemplateStringsArray, ...values: unknown[]) => {
    const query = strings.join('?')
    captured.push(values)
    if (query.includes('from users') && query.includes('lower(user_no)')) return [row]
    if (query.includes('insert into users')) return [row]
    if (query.includes('set') && query.includes('username =')) {
      return [{
        ...row,
        username: values[0],
        user_no: values[1],
        status: values[2],
      }]
    }
    if (query.includes('set password =')) return [row]
    if (query.includes('deleted_at = now()')) return [{ id: userId }]
    return []
  }
  return tag as never
}
