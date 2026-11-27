import assert from 'node:assert/strict'
import test from 'node:test'
import {
  clearSessionCookie,
  sessionCookie,
  signSessionToken,
  verifySessionToken,
} from '../../apps/server/src/auth'

const secret = 'test-session-secret-0123456789'

test('session tokens round-trip the user identity and role', () => {
  const token = signSessionToken({
    userId: '018f0000-0000-7000-8000-000000000001',
    role: 'admin',
    secret,
    now: 1_700_000_000_000,
  })

  assert.deepEqual(
    verifySessionToken(token, secret, 1_700_000_001_000),
    {
      userId: '018f0000-0000-7000-8000-000000000001',
      role: 'admin',
    },
  )
})

test('session verification rejects tampering and expiry', () => {
  const token = signSessionToken({
    userId: '018f0000-0000-7000-8000-000000000001',
    role: 'member',
    secret,
    now: 1_700_000_000_000,
  })

  assert.equal(
    verifySessionToken(`${token.slice(0, -1)}x`, secret, 1_700_000_001_000),
    null,
  )
  assert.equal(
    verifySessionToken(
      token,
      secret,
      1_700_000_000_000 + 7 * 24 * 60 * 60 * 1000 + 1,
    ),
    null,
  )
})

test('session cookies are HttpOnly and same-site', () => {
  const cookie = sessionCookie('signed-token', false)
  assert.match(cookie, /^reflow_session=signed-token;/)
  assert.match(cookie, /HttpOnly/)
  assert.match(cookie, /SameSite=Lax/)
  assert.match(cookie, /Path=\//)
  assert.doesNotMatch(cookie, /Secure/)
  assert.match(clearSessionCookie(true), /Max-Age=0/)
  assert.match(clearSessionCookie(true), /Secure/)
})
