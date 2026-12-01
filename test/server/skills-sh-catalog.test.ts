import assert from 'node:assert/strict'
import test from 'node:test'
import {
  clearSkillsShCatalogCache,
  listWebSkills,
} from '../../apps/server/src/skills-sh-catalog'

test('skills.sh catalog merges topic descriptions, leaderboard installs and facets', async () => {
  clearSkillsShCatalogCache()
  const fetchImpl = createFetchFixture()
  const page = await listWebSkills({
    pageSize: 10,
  }, {
    fetchImpl,
    lookupImpl: publicLookup,
  })

  assert.equal(page.total, 2)
  assert.equal(page.items[0]?.id, 'vercel-labs/skills/find-skills')
  assert.equal(page.items[0]?.installs, 1000)
  assert.equal(page.items[0]?.official, true)
  assert.equal(
    page.items.find((item) => item.id === 'anthropics/skills/frontend-design')
      ?.summary,
    'Comprehensive frontend design patterns.',
  )
  assert.ok(page.facets.categories.some((item) =>
    item.value === 'design' && item.count === 1
  ))
  assert.deepEqual(
    page.facets.sources.map((item) => item.value).sort(),
    ['anthropics/skills', 'vercel-labs/skills'],
  )
})

test('skills.sh catalog filters by category and source', async () => {
  clearSkillsShCatalogCache()
  const fetchImpl = createFetchFixture()
  const page = await listWebSkills({
    category: 'design',
    source: 'anthropics/skills',
  }, {
    fetchImpl,
    lookupImpl: publicLookup,
  })

  assert.equal(page.total, 1)
  assert.equal(page.items[0]?.name, 'frontend-design')
})

test('skills.sh search launches remote fuzzy search and enriches known entries', async () => {
  clearSkillsShCatalogCache()
  const fetchImpl = createFetchFixture()
  const page = await listWebSkills({
    q: 'frontend',
  }, {
    fetchImpl,
    lookupImpl: publicLookup,
  })

  assert.equal(page.total, 1)
  assert.equal(page.items[0]?.id, 'anthropics/skills/frontend-design')
  assert.equal(page.items[0]?.summary, 'Comprehensive frontend design patterns.')
  assert.equal(page.items[0]?.installs, 2400)
})

function createFetchFixture() {
  return (async (input: string | URL | Request) => {
    const url = new URL(String(input))
    if (url.pathname === '/') {
      return htmlResponse([
        '{"source":"vercel-labs/skills","skillId":"find-skills",',
        '"name":"find-skills","installs":1000,',
        '"weeklyInstalls":[1,2,3],"isOfficial":true}',
      ].join(''))
    }
    if (url.pathname === '/topic/design') {
      return htmlResponse(
        jsonLd({
          '@context': 'https://schema.org',
          '@type': 'CollectionPage',
          hasPart: [{
            '@type': 'SoftwareApplication',
            name: 'frontend-design',
            description: 'Comprehensive frontend design patterns.',
            url: 'https://www.skills.sh/anthropics/skills/frontend-design',
          }],
        }),
      )
    }
    if (url.pathname === '/topic/agent-workflows') {
      return htmlResponse(
        jsonLd({
          '@context': 'https://schema.org',
          '@type': 'CollectionPage',
          hasPart: [{
            '@type': 'SoftwareApplication',
            name: 'find-skills',
            description: 'Find and install agent skills.',
            url: 'https://www.skills.sh/vercel-labs/skills/find-skills',
          }],
        }),
      )
    }
    if (url.pathname.startsWith('/topic/')) {
      return htmlResponse(
        jsonLd({
          '@context': 'https://schema.org',
          '@type': 'CollectionPage',
          hasPart: [],
        }),
      )
    }
    if (url.pathname === '/api/search') {
      assert.equal(url.searchParams.get('q'), 'frontend')
      assert.equal(url.searchParams.get('limit'), '100')
      return new Response(JSON.stringify({
        skills: [{
          id: 'anthropics/skills/frontend-design',
          source: 'anthropics/skills',
          skillId: 'frontend-design',
          name: 'frontend-design',
          installs: 2400,
        }],
      }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      })
    }
    throw new Error(`unexpected skills.sh URL: ${url}`)
  }) as typeof fetch
}

function htmlResponse(body: string) {
  return new Response(`<html><body>${body}</body></html>`, {
    status: 200,
    headers: { 'content-type': 'text/html' },
  })
}

function jsonLd(value: unknown) {
  return `<script type="application/ld+json">${JSON.stringify(value)}</script>`
}

async function publicLookup() {
  return [{ address: '93.184.216.34', family: 4 }]
}
