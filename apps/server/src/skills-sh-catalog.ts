import { AppError } from '@ai-reflow/core'
import {
  assertPublicNetworkHost,
  fetchDirect,
  type HostLookup,
} from '@ai-reflow/platform'

const SKILLS_SH_ORIGIN = 'https://www.skills.sh'
const ALLOWED_HOSTS = new Set(['skills.sh', 'www.skills.sh'])
const MAX_HTML_BYTES = 5 * 1024 * 1024
const CATALOG_TTL_MS = 30 * 60 * 1000
const SEARCH_TTL_MS = 5 * 60 * 1000

const TOPICS = [
  { value: 'design', label: '设计与 UI' },
  { value: 'react', label: 'React' },
  { value: 'nextjs', label: 'Next.js' },
  { value: 'mobile', label: '移动端' },
  { value: 'agent-workflows', label: 'Agent 工作流' },
  { value: 'databases', label: '数据库' },
  { value: 'testing', label: '测试' },
  { value: 'marketing', label: '营销' },
] as const

const OFFICIAL_OWNERS = new Set([
  'anthropics',
  'cloudflare',
  'expo',
  'firebase',
  'github',
  'googlechrome',
  'googleworkspace',
  'microsoft',
  'openai',
  'stripe',
  'supabase',
  'vercel',
  'vercel-labs',
])

export interface WebSkillEntry {
  id: string
  name: string
  source: string
  slug: string
  summary: string
  category: string
  categoryLabel: string
  categories: string[]
  installs: number
  official: boolean
  sourceUrl: string
}

export interface WebSkillCatalogQuery {
  q?: string
  category?: string
  source?: string
  page?: number
  pageSize?: number
}

export interface WebSkillCatalogPage {
  items: WebSkillEntry[]
  total: number
  page: number
  pageSize: number
  facets: {
    categories: Array<{
      value: string
      label: string
      count: number
    }>
    sources: Array<{
      value: string
      count: number
    }>
  }
}

export interface SkillsShCatalogDependencies {
  fetchImpl?: typeof fetch
  lookupImpl?: HostLookup
  timeoutMs?: number
}

interface LeaderboardSkill {
  id: string
  installs: number
  official: boolean
}

interface CatalogCache {
  expiresAt: number
  entries: WebSkillEntry[]
}

let catalogCache: CatalogCache | undefined
const searchCache = new Map<string, CatalogCache>()

/**
 * 清理进程内目录缓存。
 */
export function clearSkillsShCatalogCache() {
  catalogCache = undefined
  searchCache.clear()
}

/**
 * 查询 skills.sh 网页技能目录。
 *
 * @param query 搜索、分类、来源与分页。
 * @param deps 可注入的网络依赖。
 * @returns 当前页技能与筛选分面。
 */
export async function listWebSkills(
  query: WebSkillCatalogQuery = {},
  deps: SkillsShCatalogDependencies = {},
): Promise<WebSkillCatalogPage> {
  const keyword = query.q?.trim() ?? ''
  const base = keyword.length >= 2
    ? await loadSearchEntries(keyword, deps)
    : await loadCatalog(deps)
  const sourceCounts = new Map<string, number>()
  for (const entry of base) {
    sourceCounts.set(entry.source, (sourceCounts.get(entry.source) ?? 0) + 1)
  }
  const categoryCounts = new Map<string, number>()
  for (const entry of base) {
    for (const category of entry.categories.length
      ? entry.categories
      : ['other']) {
      categoryCounts.set(category, (categoryCounts.get(category) ?? 0) + 1)
    }
  }

  let entries = base
  if (query.category && query.category !== 'all') {
    entries = entries.filter((entry) =>
      entry.categories.includes(query.category!),
    )
  }
  if (query.source && query.source !== 'all') {
    entries = entries.filter((entry) => entry.source === query.source)
  }
  entries = [...entries].sort((left, right) =>
    right.installs - left.installs
    || left.name.localeCompare(right.name, 'en'),
  )

  const pageSize = Math.min(60, Math.max(1, query.pageSize ?? 24))
  const page = Math.max(1, query.page ?? 1)
  return {
    items: entries.slice((page - 1) * pageSize, page * pageSize),
    total: entries.length,
    page,
    pageSize,
    facets: {
      categories: [
        ...TOPICS.map((topic) => ({
          value: topic.value,
          label: topic.label,
          count: categoryCounts.get(topic.value) ?? 0,
        })),
        ...(categoryCounts.has('other')
          ? [{ value: 'other', label: '其他', count: categoryCounts.get('other') ?? 0 }]
          : []),
      ],
      sources: [...sourceCounts.entries()]
        .map(([value, count]) => ({ value, count }))
        .sort((left, right) =>
          right.count - left.count
          || left.value.localeCompare(right.value, 'en'),
        )
        .slice(0, 80),
    },
  }
}

async function loadCatalog(
  deps: SkillsShCatalogDependencies,
): Promise<WebSkillEntry[]> {
  if (catalogCache && catalogCache.expiresAt > Date.now()) {
    return catalogCache.entries
  }
  const [topicResults, leaderboard] = await Promise.all([
    Promise.all(TOPICS.map((topic) =>
      loadTopicEntries(topic.value, topic.label, deps).catch(() => []),
    )),
    loadLeaderboard(deps).catch(() => new Map<string, LeaderboardSkill>()),
  ])
  const merged = new Map<string, WebSkillEntry & { categorySet: Set<string> }>()
  for (const entry of topicResults.flat()) {
    const existing = merged.get(entry.id)
    if (existing) {
      existing.categorySet.add(entry.category)
      continue
    }
    merged.set(entry.id, {
      ...entry,
      categories: [entry.category],
      categorySet: new Set([entry.category]),
    })
  }
  for (const [id, leader] of leaderboard) {
    const existing = merged.get(id)
    if (existing) {
      existing.installs = leader.installs
      existing.official = existing.official || leader.official
      continue
    }
    const parsed = parseSkillId(id)
    if (!parsed) continue
    merged.set(id, {
      ...parsed,
      summary: '',
      category: 'other',
      categoryLabel: '其他',
      categories: [],
      categorySet: new Set(),
      installs: leader.installs,
      official: leader.official || OFFICIAL_OWNERS.has(parsed.source.split('/')[0]!),
    })
  }
  const entries = [...merged.values()]
    .map(({ categorySet, ...entry }) => ({
      ...entry,
      categories: [...categorySet],
      category: entry.categories[0] ?? entry.category,
      categoryLabel:
        entry.categories[0]
          ? categoryLabel(entry.categories[0])
          : entry.categoryLabel,
    }))
    .sort((left, right) =>
      right.installs - left.installs
      || left.name.localeCompare(right.name, 'en'),
    )
  catalogCache = {
    expiresAt: Date.now() + CATALOG_TTL_MS,
    entries,
  }
  return entries
}

async function loadSearchEntries(
  keyword: string,
  deps: SkillsShCatalogDependencies,
) {
  const cacheKey = keyword.toLowerCase()
  const cached = searchCache.get(cacheKey)
  if (cached && cached.expiresAt > Date.now()) return cached.entries
  const catalog = await loadCatalog(deps)
  const catalogById = new Map(catalog.map((entry) => [entry.id, entry]))
  const url = `${SKILLS_SH_ORIGIN}/api/search?q=${encodeURIComponent(keyword)}&limit=100`
  const payload = await fetchSkillsShJson(url, deps)
  const rawItems =
    payload
    && typeof payload === 'object'
    && Array.isArray((payload as { skills?: unknown }).skills)
      ? (payload as { skills: unknown[] }).skills
      : []
  const entries: WebSkillEntry[] = []
  for (const raw of rawItems) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) continue
    const item = raw as Record<string, unknown>
    const id = typeof item.id === 'string' ? item.id : ''
    const known = catalogById.get(id)
    if (known) {
      entries.push({
        ...known,
        installs: numberValue(item.installs, known.installs),
      })
      continue
    }
    const parsed = parseSkillId(id)
    if (!parsed) continue
    entries.push({
      ...parsed,
      summary: '',
      category: 'other',
      categoryLabel: '其他',
      categories: [],
      installs: numberValue(item.installs, 0),
      official: OFFICIAL_OWNERS.has(parsed.source.split('/')[0]!),
    })
  }
  const result = {
    expiresAt: Date.now() + SEARCH_TTL_MS,
    entries,
  }
  searchCache.set(cacheKey, result)
  return entries
}

async function loadTopicEntries(
  category: string,
  label: string,
  deps: SkillsShCatalogDependencies,
) {
  const html = await fetchSkillsShText(`/topic/${category}`, deps)
  const blocks = [...html.matchAll(
    /<script type="application\/ld\+json">([\s\S]*?)<\/script>/g,
  )]
  const entries: WebSkillEntry[] = []
  for (const block of blocks) {
    let data: unknown
    try {
      data = JSON.parse(block[1]!)
    } catch {
      continue
    }
    if (!data || typeof data !== 'object' || Array.isArray(data)) continue
    const record = data as Record<string, unknown>
    if (record['@type'] !== 'CollectionPage') continue
    const parts = Array.isArray(record.hasPart) ? record.hasPart : []
    for (const raw of parts) {
      if (!raw || typeof raw !== 'object' || Array.isArray(raw)) continue
      const part = raw as Record<string, unknown>
      const urlValue = typeof part.url === 'string' ? part.url : ''
      const parsed = parseSkillUrl(urlValue)
      if (!parsed) continue
      entries.push({
        ...parsed,
        summary:
          typeof part.description === 'string'
            ? part.description.trim()
            : '',
        category,
        categoryLabel: label,
        categories: [category],
        installs: 0,
        official: OFFICIAL_OWNERS.has(parsed.source.split('/')[0]!),
      })
    }
  }
  return entries
}

async function loadLeaderboard(
  deps: SkillsShCatalogDependencies,
) {
  const html = await fetchSkillsShText('/', deps)
  const normalized = html
    .replace(/\\"/g, '"')
    .replace(/\\n/g, '\n')
  const pattern =
    /"source":"([^"]+)","skillId":"([^"]+)","name":"([^"]+)","installs":(\d+)(?:,"weeklyInstalls":\[[^\]]*\])?(?:,"isOfficial":(true))?/g
  const result = new Map<string, LeaderboardSkill>()
  for (const match of normalized.matchAll(pattern)) {
    const source = match[1]!
    const slug = match[2]!
    const id = `${source}/${slug}`
    result.set(id, {
      id,
      installs: Number(match[4] ?? 0),
      official:
        match[5] === 'true'
        || OFFICIAL_OWNERS.has(source.split('/')[0]!),
    })
  }
  return result
}

async function fetchSkillsShJson(
  urlValue: string,
  deps: SkillsShCatalogDependencies,
): Promise<unknown> {
  const text = await fetchSkillsShText(urlValue, deps, true)
  try {
    return JSON.parse(text)
  } catch {
    throw new AppError({
      code: 'SKILLS_SH_RESPONSE_INVALID',
      message: 'skills.sh 返回了无法解析的响应。',
      status: 502,
    })
  }
}

async function fetchSkillsShText(
  pathOrUrl: string,
  deps: SkillsShCatalogDependencies,
  json = false,
) {
  let current = pathOrUrl.startsWith('http')
    ? new URL(pathOrUrl)
    : new URL(pathOrUrl, SKILLS_SH_ORIGIN)
  for (let redirect = 0; redirect < 6; redirect += 1) {
    if (!ALLOWED_HOSTS.has(current.hostname)) {
      throw new AppError({
        code: 'SKILLS_SH_HOST_NOT_ALLOWED',
        message: `skills.sh 请求跳转到了不允许的主机：${current.hostname}`,
        status: 502,
      })
    }
    await assertPublicNetworkHost(current.hostname, {
      lookupImpl: deps.lookupImpl,
    })
    let response: Response
    try {
      response = await (deps.fetchImpl ?? fetchDirect)(current, {
        method: 'GET',
        headers: {
          Accept: json
            ? 'application/json'
            : 'text/html,application/xhtml+xml',
          'User-Agent': 'ai-reflow-skills-sh-catalog',
        },
        redirect: 'manual',
        signal: AbortSignal.timeout(deps.timeoutMs ?? 20_000),
      })
    } catch (error) {
      if (error instanceof AppError) throw error
      if (error instanceof Error && error.name === 'TimeoutError') {
        throw new AppError({
          code: 'SKILLS_SH_TIMEOUT',
          message: '连接 skills.sh 超时。',
          status: 504,
        })
      }
      throw new AppError({
        code: 'SKILLS_SH_NETWORK_FAILED',
        message: '无法连接 skills.sh。',
        status: 502,
      })
    }
    if (response.status >= 300 && response.status < 400) {
      const location = response.headers.get('location')
      if (!location) {
        throw new AppError({
          code: 'SKILLS_SH_REDIRECT_INVALID',
          message: 'skills.sh 返回了缺少 Location 的跳转。',
          status: 502,
        })
      }
      current = new URL(location, current)
      continue
    }
    if (response.status === 429) {
      throw new AppError({
        code: 'SKILLS_SH_RATE_LIMITED',
        message: 'skills.sh 请求过于频繁，请稍后重试。',
        status: 429,
      })
    }
    if (!response.ok) {
      throw new AppError({
        code: 'SKILLS_SH_REQUEST_FAILED',
        message: `skills.sh 返回 ${response.status}。`,
        status: 502,
      })
    }
    const text = await response.text()
    if (Buffer.byteLength(text, 'utf8') > MAX_HTML_BYTES) {
      throw new AppError({
        code: 'SKILLS_SH_RESPONSE_TOO_LARGE',
        message: 'skills.sh 响应过大。',
        status: 502,
      })
    }
    return text
  }
  throw new AppError({
    code: 'SKILLS_SH_TOO_MANY_REDIRECTS',
    message: 'skills.sh 跳转次数过多。',
    status: 502,
  })
}

function parseSkillUrl(value: string) {
  let url: URL
  try {
    url = new URL(value)
  } catch {
    return undefined
  }
  if (!ALLOWED_HOSTS.has(url.hostname)) return undefined
  const parts = url.pathname.split('/').filter(Boolean)
  if (parts.length < 3) return undefined
  return parseSkillId(parts.slice(0, 3).join('/'))
}

function parseSkillId(value: string) {
  const parts = value.split('/').filter(Boolean)
  if (parts.length !== 3) return undefined
  const [owner, repo, slug] = parts as [string, string, string]
  return {
    id: `${owner}/${repo}/${slug}`,
    name: slug,
    source: `${owner}/${repo}`,
    slug,
    sourceUrl: `${SKILLS_SH_ORIGIN}/${owner}/${repo}/${slug}`,
  }
}

function categoryLabel(value: string) {
  return TOPICS.find((topic) => topic.value === value)?.label ?? '其他'
}

function numberValue(value: unknown, fallback: number) {
  return typeof value === 'number' && Number.isFinite(value)
    ? value
    : fallback
}
