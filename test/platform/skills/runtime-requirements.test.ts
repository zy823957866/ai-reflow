import assert from 'node:assert/strict'
import test from 'node:test'
import { deriveSkillRuntimeRequirement } from '@ai-reflow/platform'

const browserUseSkillMd = [
  '---',
  'name: browser-use',
  'description: Browser automation',
  'metadata:',
  '  openclaw:',
  '    requires:',
  '      bins: [browser-use]',
  '    install:',
  '      - id: uv',
  '        kind: uv',
  '        package: browser-use',
  '        bins: [browser-use]',
  '        label: Install Browser Use CLI',
  '---',
  '# Browser Use',
].join('\n')

test('legacy install snapshots derive runtime requirements from SKILL.md', () => {
  const runtime = deriveSkillRuntimeRequirement({
    name: 'browser-use',
    runtime: null,
    files: [{
      path: 'SKILL.md',
      size: browserUseSkillMd.length,
      sha256: 'a'.repeat(64),
      text: browserUseSkillMd,
    }],
  })

  assert.deepEqual(runtime, {
    bins: ['browser-use'],
    installs: [{
      id: 'uv',
      kind: 'uv',
      package: 'browser-use',
      bins: ['browser-use'],
      label: 'Install Browser Use CLI',
    }],
  })
})

test('persisted runtime requirements take precedence over SKILL.md fallback', () => {
  const runtime = deriveSkillRuntimeRequirement({
    runtime: {
      bins: ['persisted-bin'],
      installs: [],
    },
    files: [{
      path: 'SKILL.md',
      size: browserUseSkillMd.length,
      sha256: 'a'.repeat(64),
      text: browserUseSkillMd,
    }],
  })

  assert.deepEqual(runtime, {
    bins: ['persisted-bin'],
    installs: [],
  })
})

test('malformed SKILL.md fallback stays prompt-only instead of throwing', () => {
  const runtime = deriveSkillRuntimeRequirement({
    runtime: null,
    files: [{
      path: 'SKILL.md',
      size: 12,
      sha256: 'a'.repeat(64),
      text: '---\nname: [unclosed\n---\n',
    }],
  })

  assert.equal(runtime, undefined)
})
