import assert from 'node:assert/strict'
import test from 'node:test'
import {
  ApiError,
  apiRequest,
  onUnauthorized,
} from '../../apps/web/src/api/client'
import {
  isAdminRoute,
  isPublicRoute,
  resolveAuthNavigation,
} from '../../apps/web/src/router/auth-guard'
import type { AuthUser } from '../../apps/web/src/services/reflowApi'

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

test('login is public while user management is admin-only', () => {
  assert.equal(isPublicRoute('/login'), true)
  assert.equal(isPublicRoute('/'), false)
  assert.equal(isAdminRoute('/users'), true)
  assert.equal(isAdminRoute('/users/'), true)
  assert.equal(isAdminRoute('/plugins/dify'), true)
  assert.equal(isAdminRoute('/plugins/dify/'), true)
  assert.equal(isAdminRoute('/plugins'), false)
  assert.equal(isAdminRoute('/runs'), false)
})

test('anonymous users are redirected to login with the original path', async () => {
  const target = await resolveAuthNavigation({
    path: '/runs',
    fullPath: '/runs?status=failed',
    user: null,
    settled: true,
    async loadMe() {
      return null
    },
  })

  assert.deepEqual(target, {
    path: '/login',
    query: { redirect: '/runs?status=failed' },
  })
})

test('protected routes redirect when loading the current user fails', async () => {
  const target = await resolveAuthNavigation({
    path: '/knowledge',
    fullPath: '/knowledge',
    user: null,
    settled: false,
    async loadMe() {
      throw new Error('network down')
    },
  })

  assert.deepEqual(target, {
    path: '/login',
    query: { redirect: '/knowledge' },
  })
})

test('members cannot enter admin routes', async () => {
  const target = await resolveAuthNavigation({
    path: '/users',
    fullPath: '/users',
    user: member,
    settled: true,
    async loadMe() {
      return member
    },
  })

  assert.deepEqual(target, { path: '/' })

  const difyTarget = await resolveAuthNavigation({
    path: '/plugins/dify',
    fullPath: '/plugins/dify',
    user: member,
    settled: true,
    async loadMe() {
      return member
    },
  })
  assert.deepEqual(difyTarget, { path: '/' })
})

test('administrators enter admin routes and login redirects home', async () => {
  assert.equal(
    await resolveAuthNavigation({
      path: '/users',
      fullPath: '/users',
      user: admin,
      settled: true,
      async loadMe() {
        return admin
      },
    }),
    true,
  )
  assert.deepEqual(
    await resolveAuthNavigation({
      path: '/login',
      fullPath: '/login',
      user: admin,
      settled: true,
      async loadMe() {
        return admin
      },
    }),
    { path: '/' },
  )
})

test('login restores an existing session before showing the form', async () => {
  let loads = 0
  const target = await resolveAuthNavigation({
    path: '/login',
    fullPath: '/login',
    user: null,
    settled: false,
    async loadMe() {
      loads += 1
      return admin
    },
  })

  assert.equal(loads, 1)
  assert.deepEqual(target, { path: '/' })
})

test('api requests include the session cookie', async () => {
  const originalFetch = globalThis.fetch
  let captured: RequestInit | undefined
  globalThis.fetch = async (_input, init) => {
    captured = init
    return new Response(JSON.stringify({ ok: true }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    })
  }
  try {
    const result = await apiRequest<{ ok: boolean }>('/api/health')
    assert.deepEqual(result, { ok: true })
    assert.equal(captured?.credentials, 'include')
  } finally {
    globalThis.fetch = originalFetch
  }
})

test('a 401 response notifies the auth store to clear its user', async () => {
  const originalFetch = globalThis.fetch
  let cleared = 0
  const unsubscribe = onUnauthorized(() => {
    cleared += 1
  })
  globalThis.fetch = async () => new Response(JSON.stringify({
    error: { code: 'UNAUTHENTICATED', message: '请先登录。' },
  }), {
    status: 401,
    headers: { 'Content-Type': 'application/json' },
  })
  try {
    await assert.rejects(
      () => apiRequest('/api/auth/me'),
      (error: unknown) =>
        error instanceof ApiError && error.status === 401,
    )
    assert.equal(cleared, 1)
  } finally {
    unsubscribe()
    globalThis.fetch = originalFetch
  }
})
