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
    if (query.includes('insert into users')) return [row]
    return []
  }
  return tag as never
}
