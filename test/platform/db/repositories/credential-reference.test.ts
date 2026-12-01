import assert from 'node:assert/strict'
import { createCipheriv, createHash, randomBytes } from 'node:crypto'
import test from 'node:test'
import { decryptExternalSecretReference } from '../../../../packages/platform/src/db/repositories/credential-store'

test('external plugin credentials decrypt only their secret reference', () => {
  const encryptionKey = 'test-encryption-key'
  const reference = 'secret://env/AMAP_WEB_KEY'
  const key = createHash('sha256').update(encryptionKey).digest()
  const iv = randomBytes(12)
  const cipher = createCipheriv('aes-256-gcm', key, iv)
  const ciphertext = Buffer.concat([
    cipher.update(reference, 'utf8'),
    cipher.final(),
  ]).toString('base64')

  assert.equal(
    decryptExternalSecretReference({
      ciphertext,
      iv: iv.toString('base64'),
      auth_tag: cipher.getAuthTag().toString('base64'),
      metadata: {
        external: true,
        secretRefName: 'AMAP_WEB_KEY',
      },
    }, encryptionKey),
    reference,
  )
})

test('model API keys are never returned through the external reference reader', () => {
  assert.equal(
    decryptExternalSecretReference({
      ciphertext: '',
      iv: '',
      auth_tag: '',
      metadata: { external: false, type: 'model-api-key' },
    }, 'test-encryption-key'),
    null,
  )
})
