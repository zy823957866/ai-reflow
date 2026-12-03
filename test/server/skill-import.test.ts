import assert from 'node:assert/strict'
import test from 'node:test'
import {
  AppError,
  parseSkillSource,
} from '@ai-reflow/core'
import { zipSync } from 'fflate'
import {
  buildLocalSkillImportPreview,
  buildSkillImportPreview,
  discoverSkillMdPaths,
  parseSkillMd,
  parseSkillsShPaths,
} from '../../apps/server/src/skill-import'

test('skill source parses www.skills.sh skill pages', () => {
  const location = parseSkillSource(
    'https://www.skills.sh/vercel-labs/skills/find-skills',
  )
  assert.equal(location.owner, 'vercel-labs')
  assert.equal(location.repo, 'skills')
  assert.equal(location.skillSlug, 'find-skills')
  assert.equal(location.source, 'vercel-labs/skills')
  assert.equal(
    location.sourceUrl,
    'https://skills.sh/vercel-labs/skills/find-skills',
  )
})

test('skill source parses GitHub tree links and explicit ref overrides', () => {
  const location = parseSkillSource(
    'https://github.com/acme/tools/tree/main/skills/review',
  )
  assert.equal(location.subdir, 'skills/review')
  assert.equal(location.ref, 'main')
  assert.equal(
    parseSkillSource('acme/tools', 'v1.2.0').ref,
    'v1.2.0',
  )
})

test('discovery returns root and skills container matches together', () => {
  const found = discoverSkillMdPaths([
    'SKILL.md',
    'skills/a/SKILL.md',
    'skills/b/SKILL.md',
    'skills/.curated/c/SKILL.md',
    'docs/other.md',
  ])
  assert.deepEqual(found, [
    'SKILL.md',
    'skills/a/SKILL.md',
    'skills/b/SKILL.md',
    'skills/.curated/c/SKILL.md',
  ])
})

test('discovery honors tree subdir and skills.sh extra containers', () => {
  const found = discoverSkillMdPaths(
    [
      'catalog/review/SKILL.md',
      'catalog/nested/deep/SKILL.md',
      'outside/SKILL.md',
    ],
    'catalog',
    ['nested'],
  )
  assert.deepEqual(found, [
    'catalog/review/SKILL.md',
    'catalog/nested/deep/SKILL.md',
  ])
})

test('skills.sh.json paths reject traversal and keep repo-relative dirs', () => {
  assert.deepEqual(
    parseSkillsShPaths(JSON.stringify({
      paths: [
        './tools/skills/',
        './plugins/skills',
        '../escape',
        './a/../../b',
        'missing-prefix',
      ],
    })),
    ['tools/skills', 'plugins/skills'],
  )
})

test('SKILL.md frontmatter is parsed as YAML only', () => {
  const parsed = parseSkillMd([
    '---',
    'name: Review Helper',
    'description: Reviews pull requests',
    'x-reflow:',
    '  scripts:',
    '    - id: lint',
    '      path: scripts/lint.py',
    '---',
    '# Body',
  ].join('\n'))
  assert.equal(parsed.data.name, 'Review Helper')
  assert.equal(parsed.body, '# Body')
  assert.throws(
    () => parseSkillMd('---\nname: !!js/function >\n  function () {}\n---\n'),
    (error: unknown) =>
      error instanceof AppError &&
      error.code === 'SKILL_MANIFEST_INVALID',
  )
})

test('preview rejects nested archives and executable assets', async () => {
  for (const [path, code] of [
    ['assets/tool.zip', 'SKILL_PACKAGE_ARCHIVE_NESTED'],
    ['assets/tool.exe', 'SKILL_PACKAGE_EXECUTABLE'],
  ] as const) {
    await assert.rejects(
      () => buildPreviewFixture({ [path]: new Uint8Array([1, 2, 3]) }),
      (error: unknown) => error instanceof AppError && error.code === code,
      path,
    )
  }
})

test('local zip preview discovers skills and keeps them private to the user', async () => {
  const userId = '018f0000-0000-7000-8000-000000000001'
  let captured: Record<string, unknown> | undefined
  const preview = await buildLocalSkillImportPreview({
    repository: {
      async createPreview(input: Record<string, unknown>) {
        captured = input
        const artifact = input.artifact as { skills: unknown[] }
        return {
          previewId: 'skp_local',
          source: input.source,
          sourceUrl: input.sourceUrl,
          commit: input.commit,
          expiresAt: new Date(Date.now() + 60_000).toISOString(),
          skills: artifact.skills,
        } as never
      },
    } as never,
    archiveBytes: zipSync({
      'pack/skills/alpha/SKILL.md': new TextEncoder().encode([
        '---',
        'name: Alpha Review',
        'description: Review code',
        '---',
        '# Alpha',
      ].join('\n')),
      'pack/skills/alpha/references/notes.md': new TextEncoder().encode(
        'Review notes.',
      ),
      'pack/skills/beta/SKILL.md': new TextEncoder().encode([
        '---',
        'name: Beta Design',
        'description: Design interfaces',
        '---',
        '# Beta',
      ].join('\n')),
    }),
    filename: 'my-skills.zip',
    userId,
  })

  assert.equal(preview.source, `local/${userId}`)
  assert.equal(preview.sourceUrl, 'local://my-skills.zip')
  assert.match(preview.commit, /^[0-9a-f]{64}$/)
  assert.deepEqual(
    preview.skills.map((item) => item.skillId).sort(),
    [
      `local/${userId}/alpha-review`,
      `local/${userId}/beta-design`,
    ],
  )
  assert.deepEqual(
    preview.skills[0]?.files.map((file) => file.path).sort(),
    ['SKILL.md', 'references/notes.md'],
  )
  const artifact = captured?.artifact as {
    ownerUserId?: string
    repository?: unknown
  }
  assert.equal(artifact.ownerUserId, userId)
  assert.equal(artifact.repository, undefined)
})

test('local zip preview preserves declared local binary requirements', async () => {
  const userId = '018f0000-0000-7000-8000-000000000001'
  let captured: Record<string, unknown> | undefined
  const preview = await buildLocalSkillImportPreview({
    repository: {
      async createPreview(input: Record<string, unknown>) {
        captured = input
        const artifact = input.artifact as { skills: unknown[] }
        return {
          previewId: 'skp_local_runner',
          source: input.source,
          sourceUrl: input.sourceUrl,
          commit: input.commit,
          expiresAt: new Date(Date.now() + 60_000).toISOString(),
          skills: artifact.skills,
        } as never
      },
    } as never,
    archiveBytes: zipSync({
      'browser-use/SKILL.md': new TextEncoder().encode([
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
      ].join('\n')),
    }),
    filename: 'browser-use.zip',
    userId,
  })

  assert.deepEqual(preview.skills[0]?.runtime, {
    bins: ['browser-use'],
    installs: [{
      id: 'uv',
      kind: 'uv',
      package: 'browser-use',
      bins: ['browser-use'],
      label: 'Install Browser Use CLI',
    }],
  })
  assert.ok(captured)
})

test('local zip preview rejects archive traversal', async () => {
  await assert.rejects(
    () => buildLocalSkillImportPreview({
      repository: { async createPreview() {} } as never,
      archiveBytes: zipSync({
        '../escape/SKILL.md': new TextEncoder().encode('# Escape'),
      }),
      filename: 'unsafe.zip',
      userId: '018f0000-0000-7000-8000-000000000001',
    }),
    (error: unknown) =>
      error instanceof AppError &&
      error.code === 'SKILL_PACKAGE_UNSAFE_PATH',
  )
})

test('skills.sh preview fetches only the selected skill files from the pinned tree', async () => {
  let zipballRequested = false
  let rootRecursiveRequested = false
  const preview = await buildSparsePreviewFixture(() => {
    zipballRequested = true
  }, () => {
    rootRecursiveRequested = true
  })

  assert.equal(zipballRequested, false)
  assert.equal(rootRecursiveRequested, false)
  assert.equal(preview.previewId, 'skp_sparse')
  assert.equal(preview.commit, 'a'.repeat(40))
  assert.equal(preview.skills.length, 1)
  assert.equal(
    preview.skills[0]?.skillId,
    'anthropics/skills/frontend-design',
  )
  assert.deepEqual(
    preview.skills[0]?.files.map((file) => file.path).sort(),
    ['SKILL.md', 'references/notes.md'],
  )
  assert.match(preview.skills[0]?.body ?? '', /Design reviewed/)
})

test('preview maps GitHub response body timeouts to a 504', async () => {
  const timeout = new Error('The operation was aborted due to timeout')
  timeout.name = 'TimeoutError'
  const fetchImpl = (async (input: string | URL | Request) => {
    const url = String(input)
    if (url === 'https://api.github.com/repos/acme/timeout') {
      return {
        status: 200,
        ok: true,
        headers: new Headers(),
        text: async () => {
          throw timeout
        },
      } as unknown as Response
    }
    throw new Error(`unexpected GitHub URL: ${url}`)
  }) as typeof fetch

  await assert.rejects(
    () => buildSkillImportPreview({
      repository: {} as never,
      sourceUrl: 'acme/timeout',
      fetchImpl,
      lookupImpl: async () => [{ address: '93.184.216.34', family: 4 }],
    }),
    (error: unknown) =>
      error instanceof AppError
      && error.code === 'SKILL_GITHUB_TIMEOUT'
      && error.status === 504,
  )
})

test('skills.sh preview matches repository-prefixed skill names', async () => {
  const preview = await buildSparsePreviewFixture(
    () => {
      throw new Error('unexpected zipball request')
    },
    undefined,
    {
      owner: 'stablyai',
      repo: 'orca',
      sourceUrl: 'https://www.skills.sh/stablyai/orca/computer-use',
      skills: [{
        dir: 'orca-computer-use',
        manifest: [
          '---',
          'name: orca-computer-use',
          'description: Control desktop windows',
          '---',
          '# Orca Computer Use',
        ].join('\n'),
      }],
    },
  )

  assert.equal(preview.skills.length, 1)
  assert.equal(preview.skills[0]?.skillId, 'stablyai/orca/computer-use')
  assert.equal(preview.skills[0]?.slug, 'computer-use')
  assert.equal(preview.skills[0]?.name, 'orca-computer-use')
  assert.equal(preview.skills[0]?.path, 'skills/orca-computer-use')
})

async function buildPreviewFixture(extraFiles: Record<string, Uint8Array>) {
  const root = 'acme-tools-abc123/'
  const files: Record<string, Uint8Array> = {
    [`${root}SKILL.md`]: new TextEncoder().encode([
      '---',
      'name: Review',
      'description: Review code',
      '---',
      '# Review',
    ].join('\n')),
    ...Object.fromEntries(
      Object.entries(extraFiles).map(([path, content]) => [
        `${root}${path}`,
        content,
      ]),
    ),
  }
  const archive = zipSync(files)
  const tree = Object.keys(files).map((path) => ({
    path: path.slice(root.length),
    type: 'blob',
  }))
  const fetchImpl = (async (input: string | URL | Request) => {
    const url = String(input)
    if (url === 'https://api.github.com/repos/acme/tools') {
      return jsonResponse({
        default_branch: 'main',
        stargazers_count: 3,
        license: { spdx_id: 'MIT' },
      })
    }
    if (url.includes('/commits/main')) {
      return jsonResponse({ sha: 'a'.repeat(40) })
    }
    if (url.includes('/git/trees/')) {
      return jsonResponse({ truncated: false, tree })
    }
    if (url.includes('/zipball/')) {
      return new Response(archive, {
        status: 200,
        headers: { 'content-type': 'application/zip' },
      })
    }
    throw new Error(`unexpected GitHub URL: ${url}`)
  }) as typeof fetch
  const repository = {
    async createPreview(input: {
      source: string
      sourceUrl: string
      commit: string
      sourceSubdir?: string
      artifact: { skills: unknown[] }
    }) {
      return {
        previewId: 'skp_test',
        source: input.source,
        sourceUrl: input.sourceUrl,
        commit: input.commit,
        sourceSubdir: input.sourceSubdir,
        expiresAt: new Date(Date.now() + 60_000).toISOString(),
        skills: input.artifact.skills,
      }
    },
  }
  return buildSkillImportPreview({
    repository: repository as never,
    sourceUrl: 'acme/tools',
    fetchImpl,
    lookupImpl: async () => [{ address: '93.184.216.34', family: 4 }],
  })
}

interface SparsePreviewSkillFixture {
  dir: string
  manifest: string
  files?: Record<string, string>
}

interface SparsePreviewFixtureOptions {
  owner?: string
  repo?: string
  sourceUrl?: string
  skills?: SparsePreviewSkillFixture[]
}

async function buildSparsePreviewFixture(
  onZipball: () => void,
  onRootRecursive?: () => void,
  options: SparsePreviewFixtureOptions = {},
) {
  const owner = options.owner ?? 'anthropics'
  const repo = options.repo ?? 'skills'
  const commit = 'a'.repeat(40)
  const skillsTreeSha = 'c'.repeat(40)
  const skills = options.skills ?? [
    {
      dir: 'frontend-design',
      manifest: [
        '---',
        'name: frontend-design',
        'description: Build distinctive interfaces',
        'version: 1.0.0',
        '---',
        '# Frontend design',
        '',
        'Design reviewed',
      ].join('\n'),
      files: {
        'references/notes.md': 'Readable reference notes.',
      },
    },
    {
      dir: 'other',
      manifest: [
        '---',
        'name: other',
        'description: Another skill',
        '---',
        '# Other',
      ].join('\n'),
    },
  ]
  const files = new Map<string, string>()
  for (const skill of skills) {
    files.set(`skills/${skill.dir}/SKILL.md`, skill.manifest)
    for (const [path, content] of Object.entries(skill.files ?? {})) {
      files.set(`skills/${skill.dir}/${path}`, content)
    }
  }
  const repoApi = `https://api.github.com/repos/${owner}/${repo}`
  const shaFor = (path: string) =>
    Buffer.from(path).toString('hex').padEnd(40, '0').slice(0, 40)
  const fetchImpl = (async (input: string | URL | Request) => {
    const url = String(input)
    if (url === repoApi) {
      return jsonResponse({
        default_branch: 'main',
        stargazers_count: 202800,
        license: { spdx_id: 'Apache-2.0' },
      })
    }
    if (url.includes('/commits/main')) {
      return jsonResponse({ sha: commit })
    }
    if (url === `${repoApi}/git/trees/${commit}`) {
      return jsonResponse({
        truncated: false,
        tree: [
          {
            path: 'skills',
            type: 'tree',
            sha: skillsTreeSha,
            mode: '040000',
          },
        ],
      })
    }
    if (url === `${repoApi}/git/trees/${skillsTreeSha}?recursive=1`) {
      return jsonResponse({
        truncated: false,
        tree: [
          ...Array.from(files.keys()).map((path) => ({
            path: path.replace(/^skills\//, ''),
            sha: shaFor(path),
            type: 'blob',
            size: Buffer.byteLength(files.get(path) ?? '', 'utf8'),
            mode: '100644',
          })),
          ...[...new Set(skills.map((skill) => skill.dir))].map((dir) => ({
            path: dir,
            type: 'tree',
            sha: shaFor(`${dir}/tree`),
            mode: '040000',
          })),
        ],
      })
    }
    if (url.includes('/git/trees/') && url.includes('recursive=1')) {
      onRootRecursive?.()
      throw new Error(
        'root recursive tree must not be requested for a skills.sh preview',
      )
    }
    if (url.includes('/zipball/')) {
      onZipball()
      throw new Error('zipball must not be requested for a skills.sh preview')
    }
    const blobPrefix = `${repoApi}/git/blobs/`
    if (url.startsWith(blobPrefix)) {
      const sha = url.slice(blobPrefix.length)
      const path = [...files.keys()].find(
        (item) => shaFor(item) === sha,
      )
      if (!path) return new Response('not found', { status: 404 })
      const content = files.get(path)
      if (content === undefined) return new Response('not found', { status: 404 })
      return new Response(content, {
        status: 200,
        headers: { 'content-type': 'text/plain; charset=utf-8' },
      })
    }
    throw new Error(`unexpected GitHub URL: ${url}`)
  }) as typeof fetch
  const repository = {
    async createPreview(input: {
      source: string
      sourceUrl: string
      commit: string
      sourceSubdir?: string
      artifact: { skills: unknown[] }
    }) {
      return {
        previewId: 'skp_sparse',
        source: input.source,
        sourceUrl: input.sourceUrl,
        commit: input.commit,
        sourceSubdir: input.sourceSubdir,
        expiresAt: new Date(Date.now() + 60_000).toISOString(),
        skills: input.artifact.skills,
      }
    },
  }
  return buildSkillImportPreview({
    repository: repository as never,
    sourceUrl: options.sourceUrl
      ?? `https://www.skills.sh/${owner}/${repo}/frontend-design`,
    fetchImpl,
    lookupImpl: async () => [{ address: '93.184.216.34', family: 4 }],
  })
}

function jsonResponse(value: unknown) {
  return new Response(JSON.stringify(value), {
    status: 200,
    headers: { 'content-type': 'application/json' },
  })
}
