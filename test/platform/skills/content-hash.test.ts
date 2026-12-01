import assert from 'node:assert/strict'
import test from 'node:test'
import { computedSkillHash } from '../../../packages/platform/src/skills/content-hash'

test('computedSkillHash matches the published skills.sh empty vector', () => {
  assert.equal(
    computedSkillHash([]),
    'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855',
  )
})

test('computedSkillHash matches the published single-file vector', () => {
  assert.equal(
    computedSkillHash([
      { path: 'SKILL.md', content: '# hi\n' },
    ]),
    '93c36952d8843b33e68ae970ebabcc03e1687c9bb0dd1ecaf357060318952f55',
  )
})

test('computedSkillHash matches the published multi-file vector and sorts paths', () => {
  assert.equal(
    computedSkillHash([
      { path: 'docs/b.md', content: 'b\n' },
      { path: 'SKILL.md', content: 'a\n' },
    ]),
    'b22c4d22aa319d2924312fa18fcbfedc88fa89c74dbd8f298c683e1caf7b7f24',
  )
})

test('computedSkillHash excludes metadata and cache files and normalizes CRLF', () => {
  const withNoise = computedSkillHash([
    { path: 'SKILL.md', content: 'a\r\n' },
    { path: 'metadata.json', content: '{"ignored":true}' },
    { path: '__pycache__/x.pyc', content: 'ignored' },
  ])
  assert.equal(withNoise, computedSkillHash([
    { path: 'SKILL.md', content: 'a\n' },
  ]))
})
