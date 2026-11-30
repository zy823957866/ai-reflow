import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import {
  LOGIN_PASSWORD_MAX,
  LOGIN_PASSWORD_MIN,
  passwordValidationMessage,
  safeRedirect,
} from '../../apps/web/src/pages/loginPage'

const source = readFileSync(
  new URL('../../apps/web/src/pages/LoginPage.vue', import.meta.url),
  'utf8',
)

test('login page uses the user number and a bounded password input', () => {
  assert.match(source, /data-testid="login-user-no"/)
  assert.match(source, />工号</)
  assert.match(source, /placeholder="请输入工号/)
  assert.doesNotMatch(source, /data-testid="login-username"/)
  assert.match(source, /autocomplete="username"/)
  assert.match(source, /data-testid="login-password"/)
  assert.match(source, /autocomplete="current-password"/)
  assert.match(source, new RegExp(`minlength="${LOGIN_PASSWORD_MIN}"`))
  assert.match(source, new RegExp(`maxlength="${LOGIN_PASSWORD_MAX}"`))
})

test('login errors are shown as toasts instead of inline page content', () => {
  assert.doesNotMatch(source, /inlineError/)
  assert.doesNotMatch(source, /role="alert"/)
  assert.match(source, /notifyError\(\{/)
  assert.match(source, /import \{ notifyError \} from '@\/shared\/toast'/)
})

test('login page keeps external providers and registration disabled', () => {
  assert.match(source, /data-testid="login-google"[\s\S]*?disabled/)
  assert.match(source, /data-testid="login-github"[\s\S]*?disabled/)
  assert.match(source, /data-testid="login-register"[\s\S]*?disabled/)
})

test('password validation only accepts 6 to 16 characters', () => {
  assert.equal(passwordValidationMessage('12345'), '密码至少 6 位。')
  assert.equal(passwordValidationMessage('12345678901234567'), '密码最多 16 位。')
  assert.equal(passwordValidationMessage('123456'), null)
  assert.equal(passwordValidationMessage('1234567890123456'), null)
})

test('login redirects only to local application paths', () => {
  assert.equal(safeRedirect('/runs?status=failed'), '/runs?status=failed')
  assert.equal(safeRedirect('https://evil.example'), '/')
  assert.equal(safeRedirect('//evil.example'), '/')
  assert.equal(safeRedirect('/login'), '/')
  assert.equal(safeRedirect(['/knowledge']), '/knowledge')
  assert.equal(safeRedirect(undefined), '/')
})
