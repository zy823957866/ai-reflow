import assert from 'node:assert/strict'
import test from 'node:test'
import { zipSync } from 'fflate'
import { AppError } from '@ai-reflow/core'
import {
  SKILL_PACKAGE_LIMITS,
  unzipSkillArchive,
} from '../../../packages/platform/src/skills/package'

const encoder = new TextEncoder()

test('skill package rejects zip traversal and absolute paths', () => {
  for (const path of ['../escape.txt', '/tmp/escape.txt', 'C:/escape.txt']) {
    assert.throws(
      () => unzipSkillArchive(zipSync({ [path]: encoder.encode('x') })),
      (error: unknown) =>
        error instanceof AppError &&
        error.code === 'SKILL_PACKAGE_UNSAFE_PATH',
      path,
    )
  }
})

test('skill package rejects files over the configured limits', () => {
  assert.throws(
    () => unzipSkillArchive(
      zipSync({
        'SKILL.md': encoder.encode('ok'),
        'assets/large.txt': encoder.encode('x'.repeat(64)),
      }),
      { maxExtractedBytes: 32 },
    ),
    (error: unknown) =>
      error instanceof AppError &&
      error.code === 'SKILL_PACKAGE_EXTRACTED_TOO_LARGE',
  )
  assert.throws(
    () => unzipSkillArchive(
      zipSync({ 'SKILL.md': encoder.encode('x'.repeat(64)) }),
      { maxFileBytes: 32 },
    ),
    (error: unknown) =>
      error instanceof AppError &&
      error.code === 'SKILL_PACKAGE_FILE_TOO_LARGE',
  )
  assert.equal(SKILL_PACKAGE_LIMITS.maxFiles, 2000)
})
