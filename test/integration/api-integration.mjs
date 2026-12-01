import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { createServer } from 'node:http'
import { createAgentRuntime } from '@ai-reflow/capabilities'
import {
  AgentConversationRepository,
  AgentInvocationRepository,
  KnowledgeRepository,
  SkillRepository,
  computedSkillHash,
  createDatabase,
  createObjectStorage,
  zipSkillFiles,
} from '@ai-reflow/platform'
import {
  SESSION_COOKIE_NAME,
  signSessionToken,
} from '../../apps/server/src/auth.ts'
import { createPostgresAgentCheckpointer } from '../../apps/worker/src/agent-runtime-factory.ts'

const apiBaseUrl = process.env.API_BASE_URL
  ?? `http://${process.env.API_HOST ?? '127.0.0.1'}:${process.env.API_PORT ?? '8787'}`
const databaseUrl = process.env.DATABASE_URL
const runStamp = Date.now().toString(36)
const integrationPluginId = 'com.ai-reflow.integration.fixture'
const integrationPluginVersions = ['1.0.0', '1.1.0']
const integrationToolName = 'run_support_integration'
const integrationTestFilter = process.env.INTEGRATION_TEST?.trim()
const results = []
let integrationSessionCookie = ''
let integrationModelId = ''
let integrationUserId = ''

/**
 * 使用服务端会话签名建立集成测试管理员会话。
 *
 * @param sql 数据库连接。
 * @returns {Promise<void>}
 */
async function initializeIntegrationSession(sql) {
  const [admin] = await sql`
    select id, role
    from users
    where role = 'admin' and status = 1
    order by created_at
    limit 1
  `
  if (!admin) throw new Error('缺少启用的管理员用户，无法建立集成测试会话。')
  integrationUserId = admin.id
  const secret = process.env.SESSION_SECRET ?? process.env.ENCRYPTION_KEY
  if (!secret) throw new Error('缺少 SESSION_SECRET/ENCRYPTION_KEY。')
  const token = signSessionToken({
    userId: admin.id,
    role: admin.role,
    secret,
  })
  integrationSessionCookie = `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}`
}

/**
 * 等待异步任务完成并返回结果。
 *
 * @template T
 * @param {() => Promise<T>} task 待执行任务。
 * @returns {Promise<T>} 任务结果。
 */
async function execute(task) {
  return task()
}

/**
 * 执行一个带名称的集成测试步骤。
 *
 * @param {string} name 测试步骤名称。
 * @param {() => Promise<void>} task 测试逻辑。
 */
async function test(name, task) {
  if (integrationTestFilter && !name.includes(integrationTestFilter)) return
  const startedAt = Date.now()
  try {
    await task()
    const duration = Date.now() - startedAt
    results.push({ name, duration, ok: true })
    console.log(`✓ ${name} (${duration}ms)`)
  } catch (error) {
    const duration = Date.now() - startedAt
    results.push({ name, duration, ok: false, error })
    console.error(`✗ ${name} (${duration}ms)`)
    throw error
  }
}

/**
 * 解析响应正文，优先使用 JSON，无法解析时保留文本。
 *
 * @param {string} text 原始响应正文。
 * @param {string | null} contentType Content-Type 响应头。
 * @returns {unknown} 解析后的正文。
 */
function parseResponseBody(text, contentType) {
  if (!text) return null
  if (contentType?.includes('text/event-stream')) return parseEventStream(text)
  try {
    return JSON.parse(text)
  } catch {
    return text
  }
}

/**
 * 从 MCP SSE 响应中读取最后一个 JSON-RPC 消息。
 *
 * @param {string} text SSE 原始正文。
 * @returns {unknown} JSON-RPC 消息。
 */
function parseEventStream(text) {
  const payloads = text
    .split(/\r?\n/)
    .filter((line) => line.startsWith('data:'))
    .map((line) => line.slice(5).trim())
    .filter(Boolean)
  if (!payloads.length) throw new Error('MCP SSE 响应中没有 data 消息。')
  const parsed = payloads.map((payload) => JSON.parse(payload))
  const response = parsed.findLast((item) => item?.id !== undefined && !item?.method)
  return response ?? parsed.at(-1)
}

/**
 * 调用真实 REST API，并校验期望状态码。
 *
 * @param {string} path API 路径。
 * @param {{
 *   method?: string,
 *   body?: unknown,
 *   headers?: Record<string, string>,
 *   expectedStatus?: number[]
 * }} options 请求选项。
 * @returns {Promise<{ status: number, data: any }>} 状态码与响应正文。
 */
async function api(path, options = {}) {
  const {
    method = 'GET',
    body,
    headers = {},
    expectedStatus = [200],
  } = options
  const response = await fetch(`${apiBaseUrl}${path}`, {
    method,
    headers: {
      Accept: 'application/json',
      ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
      ...(integrationSessionCookie ? { Cookie: integrationSessionCookie } : {}),
      ...headers,
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
  const text = await response.text()
  const data = parseResponseBody(text, response.headers.get('content-type'))
  if (!expectedStatus.includes(response.status)) {
    throw new Error(
      `${method} ${path} 返回 ${response.status}，预期 ${expectedStatus.join('/')}：`
      + `${typeof data === 'string' ? data : JSON.stringify(data)}`,
    )
  }
  return { status: response.status, data }
}

/**
 * 发送 MCP Streamable HTTP JSON-RPC 请求。
 *
 * @param {string} token 入站 MCP 访问令牌。
 * @param {Record<string, unknown>} payload JSON-RPC 消息。
 * @param {number[]} expectedStatus 期望 HTTP 状态码。
 * @returns {Promise<{ status: number, data: any }>} 状态码与 JSON-RPC 响应。
 */
async function mcpRequest(token, payload, expectedStatus = [200]) {
  const response = await fetch(`${apiBaseUrl}/mcp`, {
    method: 'POST',
    headers: {
      Accept: 'application/json, text/event-stream',
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
      'X-AI-Reflow-Client': `api-integration-${runStamp}`,
    },
    body: JSON.stringify(payload),
  })
  const text = await response.text()
  const data = parseResponseBody(text, response.headers.get('content-type'))
  if (!expectedStatus.includes(response.status)) {
    throw new Error(
      `MCP ${String(payload.method ?? 'response')} 返回 ${response.status}，`
      + `预期 ${expectedStatus.join('/')}：${JSON.stringify(data)}`,
    )
  }
  return { status: response.status, data }
}

/**
 * 读取 MCP tools/call 的 structuredContent，文本响应则解析 JSON。
 *
 * @param {any} response MCP tools/call 响应。
 * @returns {any} 工具业务结果。
 */
function toolContent(response) {
  const result = response?.result
  if (!result) throw new Error(`MCP 响应缺少 result：${JSON.stringify(response)}`)
  assert.equal(result.isError, false, JSON.stringify(result))
  if (result.structuredContent) return result.structuredContent
  const text = result.content?.find((item) => item.type === 'text')?.text
  if (!text) throw new Error('MCP tools/call 响应没有可读取内容。')
  return JSON.parse(text)
}

/**
 * 将对象显式序列化为 PostgreSQL jsonb 参数。
 *
 * @param {import('@ai-reflow/platform').DatabaseClient} sql PostgreSQL 客户端。
 * @param {unknown} value 待写入的 JSON 值。
 * @returns {unknown} postgres.js 参数片段。
 */
function jsonb(sql, value) {
  return sql`${JSON.stringify(value)}::jsonb`
}

/**
 * 创建或更新插件升级测试所需的 registry 夹具。
 *
 * 该夹具只包含声明式 manifest，不执行第三方代码，不写入真实密钥。
 *
 * @param {import('@ai-reflow/platform').DatabaseClient} sql PostgreSQL 客户端。
 */
async function preparePluginFixture(sql) {
  const metadata = {
    pluginKind: 'tool',
    category: '集成测试',
    version: integrationPluginVersions.at(-1),
    nodes: 1,
    installs: 0,
    icon: 'plug',
    accent: 'sky',
    capabilities: ['连通性检查'],
    description: '用于验证安装、升级、回滚和软卸载的真实 registry 夹具。',
    tags: ['integration'],
  }
  await sql`
    insert into registry_entries (
      id, kind, name, publisher, summary, visibility, verified, metadata
    )
    values (
      ${integrationPluginId}, ${'plugin'}, ${'集成测试插件'},
      ${'AI Reflow Tests'}, ${'不执行代码的插件生命周期测试夹具。'},
      ${'verified'}, ${true}, ${jsonb(sql, metadata)}
    )
    on conflict (id) do update
    set
      name = excluded.name,
      publisher = excluded.publisher,
      summary = excluded.summary,
      visibility = excluded.visibility,
      verified = excluded.verified,
      metadata = excluded.metadata,
      updated_at = now()
  `
  for (const version of integrationPluginVersions) {
    const manifest = {
      id: integrationPluginId,
      name: '集成测试插件',
      version,
      schemaVersion: '1.0',
      engine: 'reflow-engine >=0.9',
      changelog: `集成测试版本 ${version}`,
      size: '1.0 KB',
      dependencies: [],
      permissions: {
        network: ['integration.example.com'],
        secrets: ['INTEGRATION_TOKEN'],
      },
      tools: [
        {
          name: 'ping',
          description: '返回固定测试结果。',
          nodeType: `plugin:${integrationPluginId}:ping`,
        },
      ],
    }
    await sql`
      insert into registry_versions (
        entry_id, version, manifest, tarball_key, checksum, signature,
        license, compatibility, deprecated
      )
      values (
        ${integrationPluginId}, ${version}, ${jsonb(sql, manifest)},
        ${`integration/${integrationPluginId}-${version}.tgz`},
        ${`sha256:${'0'.repeat(64)}`}, ${`integration:verified:${version}`},
        ${'MIT'},
        ${jsonb(sql, {
          app: '>=0.1.0 <1.0.0',
          engine: '>=0.9.0',
          schemaVersion: '1.0',
        })},
        ${false}
      )
      on conflict (entry_id, version) do update
      set
        manifest = excluded.manifest,
        tarball_key = excluded.tarball_key,
        checksum = excluded.checksum,
        signature = excluded.signature,
        license = excluded.license,
        compatibility = excluded.compatibility,
        deprecated = excluded.deprecated
    `
  }
}

/**
 * 启动本地 OpenAI-compatible mock，验证模型连接测试的真实请求。
 *
 * @returns {Promise<{
 *   origin: string,
 *   requests: {
 *     models: Array<{ path: string, authorization: string | null }>,
 *     chat: Array<{
 *       path: string,
 *       authorization: string | null,
 *       body: Record<string, unknown>
 *     }>
 *   },
 *   close: () => Promise<void>
 * }>} mock 服务信息。
 */
async function startMockOpenAIServer() {
  const requests = { models: [], chat: [] }
  const server = createServer((request, response) => {
    const chunks = []
    request.on('data', (chunk) => chunks.push(chunk))
    request.on('end', () => {
      const send = (status, body) => {
        response.writeHead(status, { 'content-type': 'application/json' })
        response.end(JSON.stringify(body))
      }
      const path = new URL(request.url ?? '/', 'http://127.0.0.1').pathname
      const authorization = request.headers.authorization ?? null
      if (path.endsWith('/models')) {
        requests.models.push({ path, authorization })
        if (path === '/v1/models') {
          if (!authorization) {
            send(401, { error: { message: 'missing authorization' } })
            return
          }
          send(200, {
            object: 'list',
            data: [{ id: 'mock-chat-model', object: 'model' }],
          })
          return
        }
        if (path === '/v1/models-405/models') {
          send(405, { error: { message: 'method not allowed' } })
          return
        }
        send(404, { error: { message: 'models endpoint unsupported' } })
        return
      }
      if (path.endsWith('/chat/completions')) {
        const body = chunks.length
          ? JSON.parse(Buffer.concat(chunks).toString('utf8'))
          : {}
        requests.chat.push({ path, authorization, body })
        if (!authorization) {
          send(401, { error: { message: 'missing authorization' } })
          return
        }
        if (path === '/v1/chat-auth-fail/chat/completions') {
          send(401, { error: { message: 'invalid api key' } })
          return
        }
        if (path === '/v1/chat-rate-limited/chat/completions') {
          send(429, { error: { message: 'rate limited' } })
          return
        }
        if (path === '/v1/chat-unavailable/chat/completions') {
          send(503, { error: { message: 'provider unavailable' } })
          return
        }
        if (path === '/v1/chat-request-failed/chat/completions') {
          send(400, { error: { message: 'invalid request' } })
          return
        }
        send(200, {
          id: 'chatcmpl-integration',
          object: 'chat.completion',
          model: body.model,
          choices: [{
            index: 0,
            message: { role: 'assistant', content: '' },
            finish_reason: 'length',
          }],
          usage: { prompt_tokens: 1, completion_tokens: 1, total_tokens: 2 },
        })
        return
      }
      send(404, { error: { message: 'not found' } })
    })
  })
  await new Promise((resolve, reject) => {
    server.once('error', reject)
    server.listen(0, '127.0.0.1', resolve)
  })
  const address = server.address()
  if (!address || typeof address === 'string') {
    server.close()
    throw new Error('无法启动本地模型 mock 服务。')
  }
  return {
    origin: `http://127.0.0.1:${address.port}`,
    requests,
    close: () => new Promise((resolve, reject) => {
      server.close((error) => error ? reject(error) : resolve())
    }),
  }
}

/**
 * 构造固定模型设置资源路径。
 *
 * @param {string} provider 供应商标识。
 * @param {string} [id] 可选连接 ID，用于同 Provider 多连接消歧。
 * @returns {string} 带选择器查询参数的模型设置路径。
 */
function modelSettingPath(provider, id) {
  const query = new URLSearchParams({ provider })
  if (id) query.set('id', id)
  return `/api/model-connections/model_setting?${query}`
}

/**
 * 确保集成测试至少有一个启用的模型连接。
 *
 * 已有连接时复用；没有连接时临时创建一个，并在测试结束时清理。
 *
 * @returns {Promise<object>} 可用于后续测试的模型连接。
 */
async function ensureIntegrationModel() {
  const settingPath = '/api/model-connections/model_setting'
  const listed = await api(settingPath)
  assert.ok(Array.isArray(listed.data), '模型连接列表必须是数组。')
  const existing = listed.data.find((item) => item.enabled && item.isDefault)
  if (existing) return existing
  const created = await api(settingPath, {
    method: 'POST',
    expectedStatus: [201],
    body: {
      name: `集成基线模型 ${runStamp}`,
      provider: 'openai',
      defaultModel: 'baseline-model',
      contextWindow: 8192,
      isDefault: true,
      enabled: true,
    },
  })
  integrationModelId = created.data.id
  return created.data
}

/**
 * 验证模型连接 CRUD 与模型元数据读取。
 *
 * @param sql 数据库连接，用于验证凭据真实落库。
 */
async function testModels(sql, baselineModel) {
  const settingPath = '/api/model-connections/model_setting'
  const listed = await api(settingPath)
  assert.ok(Array.isArray(listed.data), '模型连接列表必须是数组。')
  assert.ok(listed.data.length > 0, '集成测试需要至少一个模型连接。')
  const providerDefault = await api(modelSettingPath(baselineModel.provider))
  assert.equal(providerDefault.data.provider, baselineModel.provider)
  assert.equal(providerDefault.data.isDefault, true, '仅传 provider 时应选择该 Provider 的默认连接。')
  const exactConnection = await api(
    modelSettingPath(baselineModel.provider, baselineModel.id),
  )
  assert.equal(exactConnection.data.id, baselineModel.id)

  const mock = await startMockOpenAIServer()
  const apiKey = `sk-integration-${runStamp}`
  const replacementKey = `sk-replacement-${runStamp}`
  let modelId
  try {
  const created = await api(settingPath, {
    method: 'POST',
    expectedStatus: [201],
    body: {
      name: `集成模型 ${runStamp}`,
      provider: 'openai',
      baseUrl: `${mock.origin}/v1`,
      defaultModel: 'mock-chat-model',
      contextWindow: 8192,
      fallbackOrder: ['mock-chat-model'],
      apiKey,
      enabled: false,
    },
  })
  modelId = created.data.id
  assert.ok(modelId)
  assert.equal(created.data.hasApiKey, true, '新建连接应保存 API Key。')
  assert.match(created.data.credentialMask, /••••/, 'API Key 只能返回掩码。')
  assert.equal(created.data.secretRef, undefined, 'API Key 不应伪装成 secret:// 引用。')

  const [storedCredential] = await sql`
    select m.credential_id, c.metadata
    from model_connections m
    left join credentials c on c.id = m.credential_id
    where m.public_id = ${modelId}
  `
  assert.ok(storedCredential?.credential_id, 'API Key 必须真实引用 credentials 记录。')
  assert.equal(storedCredential.metadata?.type, 'model-api-key')
  const initialCredentialId = storedCredential.credential_id

  const tested = await api(`${settingPath}/test`, {
    method: 'POST',
    expectedStatus: [201],
    body: { provider: 'openai', id: modelId },
  })
  assert.equal(tested.data.ok, true)
  assert.ok(tested.data.latencyMs >= 0)
  assert.deepEqual(tested.data.models, ['mock-chat-model'])
  const firstChat = mock.requests.chat.at(-1)
  assert.equal(firstChat?.authorization, `Bearer ${apiKey}`)
  assert.equal(firstChat?.body.model, 'mock-chat-model')
  assert.deepEqual(firstChat?.body.messages, [{ role: 'user', content: 'ping' }])
  assert.equal(firstChat?.body.max_tokens, 1)
  assert.equal(firstChat?.body.temperature, 0)
  assert.equal(firstChat?.body.stream, false)

  const discoveredFromForm = await api(`${settingPath}/discover-models`, {
    method: 'POST',
    expectedStatus: [201],
    body: {
      provider: 'openai',
      baseUrl: `${mock.origin}/v1`,
      apiKey,
    },
  })
  assert.deepEqual(
    discoveredFromForm.data.models,
    ['mock-chat-model'],
    '新建表单应能直接拉取供应商模型列表。',
  )
  const discoveredFromStored = await api(`${settingPath}/discover-models`, {
    method: 'POST',
    expectedStatus: [201],
    body: { provider: 'openai', id: modelId },
  })
  assert.deepEqual(
    discoveredFromStored.data.models,
    ['mock-chat-model'],
    '已保存连接应复用加密凭据拉取模型列表。',
  )

  const fetched = await api(modelSettingPath('openai', modelId))
  assert.equal(fetched.data.id, modelId)
  const revealed = await api(
    `${settingPath}/api-key?${new URLSearchParams({
      provider: 'openai',
      id: modelId,
    })}`,
  )
  assert.equal(revealed.data.apiKey, apiKey, '编辑时应能读取当前已保存的 API Key。')
  const wrongProvider = await api(modelSettingPath('anthropic', modelId), {
    expectedStatus: [404],
  })
  assert.equal(wrongProvider.data.error?.code, 'NOT_FOUND')
  const wrongProviderReveal = await api(
    `${settingPath}/api-key?${new URLSearchParams({
      provider: 'anthropic',
      id: modelId,
    })}`,
    { expectedStatus: [404] },
  )
  assert.equal(wrongProviderReveal.data.error?.code, 'NOT_FOUND')
  const updated = await api(modelSettingPath('openai', modelId), {
    method: 'PATCH',
    body: { contextWindow: 16384, enabled: true, apiKey: replacementKey },
  })
  assert.equal(updated.data.contextWindow, 16384)
  assert.equal(updated.data.enabled, true)
  assert.equal(updated.data.hasApiKey, true)
  const retested = await api(`${settingPath}/test`, {
    method: 'POST',
    expectedStatus: [201],
    body: { provider: 'openai', id: modelId },
  })
  assert.equal(retested.data.ok, true)
  assert.equal(
    mock.requests.chat.at(-1)?.authorization,
    `Bearer ${replacementKey}`,
    '替换后的 API Key 必须用于真实测试。',
  )
  const [replacementCredential] = await sql`
    select m.credential_id
    from model_connections m
    where m.public_id = ${modelId}
  `
  assert.ok(replacementCredential?.credential_id)
  assert.notEqual(replacementCredential.credential_id, initialCredentialId)
  const [staleCredential] = await sql`
    select id
    from credentials
    where id = ${initialCredentialId}
  `
  assert.equal(staleCredential, undefined, '替换 API Key 后应删除旧凭据。')

  const fallbackUpdated = await api(modelSettingPath('openai', modelId), {
    method: 'PATCH',
    body: {
      baseUrl: `${mock.origin}/v1/no-models`,
      defaultModel: 'mock-fallback-model',
    },
  })
  assert.equal(fallbackUpdated.data.model, 'mock-fallback-model')
  const fallbackTested = await api(`${settingPath}/test`, {
    method: 'POST',
    expectedStatus: [201],
    body: { provider: 'openai', id: modelId },
  })
  assert.equal(fallbackTested.data.ok, true)
  assert.deepEqual(fallbackTested.data.models, ['mock-fallback-model'])

  await api(modelSettingPath('openai', modelId), {
    method: 'PATCH',
    body: {
      baseUrl: `${mock.origin}/v1/models-405`,
      defaultModel: 'mock-method-fallback',
    },
  })
  const methodFallbackTested = await api(`${settingPath}/test`, {
    method: 'POST',
    expectedStatus: [201],
    body: { provider: 'openai', id: modelId },
  })
  assert.equal(methodFallbackTested.data.ok, true)
  assert.deepEqual(methodFallbackTested.data.models, ['mock-method-fallback'])

  await api(modelSettingPath('openai', modelId), {
    method: 'PATCH',
    body: { baseUrl: `${mock.origin}/v1/chat-auth-fail` },
  })
  const unauthorized = await api(`${settingPath}/test`, {
    method: 'POST',
    expectedStatus: [422],
    body: { provider: 'openai', id: modelId },
  })
  assert.equal(unauthorized.data.error?.code, 'MODEL_AUTH_FAILED')
  const authFailed = await api(modelSettingPath('openai', modelId))
  assert.equal(authFailed.data.status, 'failed')

  await api(modelSettingPath('openai', modelId), {
    method: 'PATCH',
    body: { baseUrl: `${mock.origin}/v1/chat-rate-limited` },
  })
  const rateLimited = await api(`${settingPath}/test`, {
    method: 'POST',
    expectedStatus: [429],
    body: { provider: 'openai', id: modelId },
  })
  assert.equal(rateLimited.data.error?.code, 'MODEL_RATE_LIMITED')
  const degraded = await api(modelSettingPath('openai', modelId))
  assert.equal(degraded.data.status, 'degraded')

  await api(modelSettingPath('openai', modelId), {
    method: 'PATCH',
    body: { baseUrl: `${mock.origin}/v1/chat-unavailable` },
  })
  const unavailable = await api(`${settingPath}/test`, {
    method: 'POST',
    expectedStatus: [502],
    body: { provider: 'openai', id: modelId },
  })
  assert.equal(unavailable.data.error?.code, 'MODEL_UNAVAILABLE')

  await api(modelSettingPath('openai', modelId), {
    method: 'PATCH',
    body: { baseUrl: `${mock.origin}/v1/chat-request-failed` },
  })
  const requestFailed = await api(`${settingPath}/test`, {
    method: 'POST',
    expectedStatus: [422],
    body: { provider: 'openai', id: modelId },
  })
  assert.equal(requestFailed.data.error?.code, 'MODEL_REQUEST_FAILED')

  const cleared = await api(modelSettingPath('openai', modelId), {
    method: 'PATCH',
    body: { clearApiKey: true },
  })
  assert.equal(cleared.data.hasApiKey, false, 'clearApiKey 应删除已保存的 API Key。')
  const clearedReveal = await api(
    `${settingPath}/api-key?${new URLSearchParams({
      provider: 'openai',
      id: modelId,
    })}`,
  )
  assert.equal(clearedReveal.data.apiKey, null, '清除 API Key 后编辑表单不应回显旧值。')
  const [clearedRow] = await sql`
    select m.credential_id
    from model_connections m
    where m.public_id = ${modelId}
  `
  assert.equal(clearedRow?.credential_id, null)
  const [removedCredential] = await sql`
    select id
    from credentials
    where id = ${replacementCredential.credential_id}
  `
  assert.equal(removedCredential, undefined, '清除 API Key 后应删除凭据。')

  const removed = await api(modelSettingPath('openai', modelId), {
    method: 'DELETE',
  })
  assert.equal(removed.data.deleted, true)
  modelId = undefined
  } finally {
    if (modelId) {
      await api(modelSettingPath('openai', modelId), {
        method: 'DELETE',
      }).catch((error) => {
        console.warn(`模型测试清理失败：${error instanceof Error ? error.message : error}`)
      })
    }
    await mock.close()
  }
}

/**
 * 验证知识库 CRUD、统计与空检索路径。
 */
async function testKnowledge() {
  const created = await api('/api/knowledge-bases', {
    method: 'POST',
    expectedStatus: [201],
    body: {
      name: `集成知识库 ${runStamp}`,
      description: 'API 集成测试知识库。',
      embeddingProvider: 'openai',
      embeddingModel: 'text-embedding-3-small',
      embeddingDimension: 1536,
    },
  })
  const knowledgeBaseId = created.data.id
  assert.ok(knowledgeBaseId)
  assert.equal(created.data.embeddingModel, 'nomic-embed-text')
  assert.equal(created.data.dimensions, 768)

  const fetched = await api(`/api/knowledge-bases/${knowledgeBaseId}`)
  assert.equal(fetched.data.id, knowledgeBaseId)
  assert.equal(fetched.data.embeddingModel, 'nomic-embed-text')
  assert.equal(fetched.data.dimensions, 768)
  const updated = await api(`/api/knowledge-bases/${knowledgeBaseId}`, {
    method: 'PATCH',
    body: { description: '已完成更新验证。' },
  })
  assert.equal(updated.data.description, '已完成更新验证。')
  const stats = await api(`/api/knowledge-bases/${knowledgeBaseId}/stats`)
  assert.equal(typeof stats.data.documents, 'number')
  assert.equal(typeof stats.data.chunks, 'number')
  const search = await api(`/api/knowledge-bases/${knowledgeBaseId}/search`, {
    method: 'POST',
    body: { query: '集成测试', retrievalMode: 'keyword', topK: 3 },
  })
  assert.ok(Array.isArray(search.data.chunks), '知识库检索必须返回 chunks 数组。')

  const removed = await api(`/api/knowledge-bases/${knowledgeBaseId}`, {
    method: 'DELETE',
  })
  assert.equal(removed.data.deleted, true)
}

/**
 * 验证 Agent 会话发送的幂等重放，包括同一 key 的并发请求。
 */
async function testAgentIdempotency() {
  const models = await api('/api/model-connections/model_setting')
  const model = models.data.find((item) => item.enabled)
  assert.ok(model?.id, '幂等测试需要至少一个启用的模型连接。')
  const agent = await api('/api/agents', {
    method: 'POST',
    expectedStatus: [201],
    body: {
      name: `集成幂等 Agent ${runStamp}`,
      description: '验证会话发送的幂等语义。',
      config: {
        instructions: '你只回答集成测试问题。',
        modelConnectionId: model.id,
        mcpTools: [],
        maxSteps: 2,
        timeoutMs: 5000,
        memory: { mode: 'conversation' },
      },
    },
  })
  const agentId = agent.data.id
  const conversations = []
  const invocationIds = new Set()
  try {
    const conversation = await api(
      `/api/agents/${agentId}/conversations`,
      {
        method: 'POST',
        expectedStatus: [201],
        body: { title: '幂等重放验证' },
      },
    )
    conversations.push(conversation.data.id)
    const key = `integration-message-${runStamp}`
    const path = `/api/agent-conversations/${conversation.data.id}/messages`
    const options = {
      method: 'POST',
      expectedStatus: [202],
      headers: { 'Idempotency-Key': key },
      body: { content: '请返回幂等测试结果。' },
    }
    const first = await api(path, options)
    const replay = await api(path, options)
    invocationIds.add(first.data.invocationId)
    assert.equal(replay.data.invocationId, first.data.invocationId)
    assert.equal(replay.data.userMessageId, first.data.userMessageId)
    assert.equal(
      replay.data.assistantMessageId,
      first.data.assistantMessageId,
    )

    const concurrentConversation = await api(
      `/api/agents/${agentId}/conversations`,
      {
        method: 'POST',
        expectedStatus: [201],
        body: { title: '并发幂等重放验证' },
      },
    )
    conversations.push(concurrentConversation.data.id)
    const concurrentKey = `integration-concurrent-${runStamp}`
    const concurrentPath =
      `/api/agent-conversations/${concurrentConversation.data.id}/messages`
    const concurrentOptions = {
      method: 'POST',
      expectedStatus: [202],
      headers: { 'Idempotency-Key': concurrentKey },
      body: { content: '请并发返回同一个调用。' },
    }
    const [left, right] = await Promise.all([
      api(concurrentPath, concurrentOptions),
      api(concurrentPath, concurrentOptions),
    ])
    invocationIds.add(left.data.invocationId)
    assert.equal(right.data.invocationId, left.data.invocationId)
    assert.equal(right.data.userMessageId, left.data.userMessageId)
    assert.equal(
      right.data.assistantMessageId,
      left.data.assistantMessageId,
    )
  } finally {
    for (const invocationId of invocationIds) {
      await api(`/api/agent-invocations/${invocationId}/cancel`, {
        method: 'POST',
      }).catch(() => undefined)
    }
    for (const conversationId of conversations) {
      await api(`/api/agent-conversations/${conversationId}`, {
        method: 'PATCH',
        body: { status: 'archived' },
      }).catch(() => undefined)
    }
    await api(`/api/agents/${agentId}`, {
      method: 'DELETE',
    }).catch(() => undefined)
  }
}

/**
 * 使用真实 PostgresSaver 验证中断后从 checkpoint 恢复。
 */
async function testPostgresCheckpointResume() {
  const checkpointer = await createPostgresAgentCheckpointer(databaseUrl)
  let calls = 0
  const chat = {
    async *stream() {
      calls += 1
      yield checkpointChunk('')
      if (calls === 1) throw new Error('worker interrupted')
      yield checkpointChunk('checkpoint 恢复成功')
    },
  }
  const runtime = createAgentRuntime({ chat, checkpointer })
  const definition = {
    instructions: '你只回答 checkpoint 测试。',
    modelConnectionId: 'mc_checkpoint',
    mcpTools: [],
    maxSteps: 2,
    timeoutMs: 5000,
    memory: { mode: 'conversation' },
  }
  const invocation = {
    invocationId: `agi_checkpoint_${runStamp}`,
    userId: process.env.DEFAULT_USER_ID,
    kind: 'chat',
    threadId: `conversation:checkpoint_${runStamp}`,
    definition,
    input: { text: '请验证 checkpoint 恢复。' },
    signal: new AbortController().signal,
  }
  try {
    await assert.rejects(
      runtime.invoke({ ...invocation, attempt: 1 }),
      /worker interrupted/,
    )
    const resumed = await runtime.invoke({
      ...invocation,
      attempt: 2,
    })
    assert.equal(resumed.text, 'checkpoint 恢复成功')
    const userMessages = resumed.messages.filter(
      (message) =>
        message.role === 'user' &&
        message.content === '请验证 checkpoint 恢复。',
    )
    assert.equal(userMessages.length, 1)
  } finally {
    await checkpointer.end()
  }
}

/**
 * 构造运行时所需的最小流式消息分片。
 *
 * @param {string} content 文本内容。
 * @returns {Record<string, unknown>} 可拼接的消息分片。
 */
function checkpointChunk(content) {
  return {
    content,
    tool_calls: [],
    invalid_tool_calls: [],
    additional_kwargs: {},
    response_metadata: {},
    usage_metadata: undefined,
    concat(next) {
      return checkpointChunk(String(this.content ?? '') + String(next.content ?? ''))
    },
  }
}

/**
 * 验证 Agent 租约 fencing 和 reindex 活动任务保护。
 *
 * @param {import('@ai-reflow/platform').DatabaseClient} sql PostgreSQL 客户端。
 */
async function testRuntimeFencing(sql) {
  const userId = process.env.DEFAULT_USER_ID
  assert.ok(userId, '缺少 DEFAULT_USER_ID。')
  const [agent] = await sql`
    select id
    from agents
    where user_id = ${userId} and status = 'active'
    order by created_at
    limit 1
  `
  assert.ok(agent?.id, '租约 fencing 测试需要至少一个活动 Agent。')

  const invocationPublicId = `agi_fence_${runStamp}`
  const [invocation] = await sql`
    insert into agent_invocations (
      public_id, user_id, agent_id, kind, status,
      definition_snapshot, request, thread_id, attempts,
      worker_id, lease_expires_at
    )
    values (
      ${invocationPublicId}, ${userId}, ${agent.id}, ${'external'},
      ${'running'},
      ${jsonb(sql, {
        instructions: 'fencing test',
        modelConnectionId: 'mc_fence',
        mcpTools: [],
        maxSteps: 1,
        timeoutMs: 1000,
        memory: { mode: 'none' },
      })},
      ${jsonb(sql, {})}, ${`test:fence:${runStamp}`}, ${1},
      ${'worker_old'}, now() + interval '1 hour'
    )
    returning id
  `
  const cancelledInvocationPublicId = `agi_cancel_fence_${runStamp}`
  const [cancelledInvocation] = await sql`
    insert into agent_invocations (
      public_id, user_id, agent_id, kind, status,
      definition_snapshot, request, thread_id, attempts,
      worker_id, lease_expires_at, cancel_requested_at, created_at
    )
    values (
      ${cancelledInvocationPublicId}, ${userId}, ${agent.id},
      ${'external'}, ${'running'},
      ${jsonb(sql, {
        instructions: 'cancel fence test',
        modelConnectionId: 'mc_fence',
        mcpTools: [],
        maxSteps: 1,
        timeoutMs: 1000,
        memory: { mode: 'none' },
      })},
      ${jsonb(sql, {})}, ${`test:cancel-fence:${runStamp}`}, ${1},
      ${'worker_cancel_old'}, now() - interval '1 minute', now(),
      ${'2000-01-01T00:00:00.000Z'}
    )
    returning id
  `

  const knowledgeBasePublicId = `kb_fence_${runStamp}`
  const documentPublicId = `doc_fence_${runStamp}`
  const [knowledgeBase] = await sql`
    insert into knowledge_bases (
      public_id, user_id, name, description,
      embedding_provider, embedding_model, embedding_dimension,
      status, metadata
    )
    values (
      ${knowledgeBasePublicId}, ${userId}, ${'租约测试知识库'},
      ${'仅用于运行中任务保护验证。'}, ${'ollama'},
      ${'nomic-embed-text'}, ${768}, ${'ready'}, ${jsonb(sql, {})}
    )
    returning id
  `
  const [document] = await sql`
    insert into documents (
      public_id, user_id, kb_id, name, mime, extension,
      size_bytes, sha256, storage_key, status
    )
    values (
      ${documentPublicId}, ${userId}, ${knowledgeBase.id},
      ${'fencing.txt'}, ${'text/plain'}, ${'txt'}, ${8},
      ${`fence-${runStamp}`}, ${`fence/${runStamp}.txt`}, ${'ready'}
    )
    returning id
  `
  await sql`
    insert into knowledge_ingest_jobs (
      public_id, user_id, document_id, kind, status, stage,
      attempt, max_attempts, worker_id, lease_expires_at
    )
    values (
      ${`kij_fence_${runStamp}`}, ${userId}, ${document.id},
      ${'reindex'}, ${'running'}, ${'parse'}, ${1}, ${3},
      ${'worker_fence'}, now() + interval '1 hour'
    )
  `
  const conversationPublicId = `conv_fence_${runStamp}`
  const [conversation] = await sql`
    insert into agent_conversations (
      public_id, user_id, agent_id, agent_revision,
      agent_snapshot, thread_id, title, status
    )
    values (
      ${conversationPublicId}, ${userId}, ${agent.id}, ${1},
      ${jsonb(sql, {
        instructions: 'fencing test',
        modelConnectionId: 'mc_fence',
        mcpTools: [],
        maxSteps: 1,
        timeoutMs: 1000,
        memory: { mode: 'conversation' },
      })},
      ${`conversation:${conversationPublicId}`}, ${'租约测试会话'},
      ${'active'}
    )
    returning id
  `
  const assistantMessagePublicId = `msg_fence_${runStamp}`
  await sql`
    insert into agent_messages (
      public_id, user_id, conversation_id, invocation_id, seq,
      role, content, status, citations, usage
    )
    values (
      ${assistantMessagePublicId}, ${userId}, ${conversation.id},
      ${invocation.id}, ${2}, ${'assistant'},
      ${jsonb(sql, { text: '' })}, ${'pending'},
      ${jsonb(sql, [])}, ${jsonb(sql, {})}
    )
  `
  const cancelledAssistantMessagePublicId =
    `msg_cancel_fence_${runStamp}`
  await sql`
    insert into agent_messages (
      public_id, user_id, conversation_id, invocation_id, seq,
      role, content, status, citations, usage
    )
    values (
      ${cancelledAssistantMessagePublicId}, ${userId},
      ${conversation.id}, ${cancelledInvocation.id}, ${3}, ${'assistant'},
      ${jsonb(sql, { text: '等待取消' })}, ${'streaming'},
      ${jsonb(sql, [])}, ${jsonb(sql, {})}
    )
  `

  try {
    await sql`
      update agent_invocations
      set worker_id = ${'worker_new'}, attempts = ${2}
      where id = ${invocation.id}
    `
    const repository = new AgentInvocationRepository(sql, userId)
    assert.equal(
      await repository.heartbeat(invocation.id, 'worker_old', 1),
      true,
    )
    const conversations = new AgentConversationRepository(sql, userId)
    assert.equal(
      await conversations.updateAssistantDraft(
        assistantMessagePublicId,
        '旧 worker 草稿',
        { workerId: 'worker_old', attempt: 1 },
      ),
      false,
    )
    assert.equal(
      await conversations.completeAssistantMessage(
        assistantMessagePublicId,
        { text: '旧 worker 结果', status: 'completed' },
        { workerId: 'worker_old', attempt: 1 },
      ),
      false,
    )
    const [staleMessage] = await sql`
      select content, status
      from agent_messages
      where id = ${(
        await sql`
          select id from agent_messages
          where public_id = ${assistantMessagePublicId}
        `
      )[0].id}
    `
    assert.deepEqual(staleMessage, {
      content: { text: '' },
      status: 'pending',
    })
    await assert.rejects(
      repository.complete(
        invocationPublicId,
        {
          text: '',
          messages: [],
          steps: [],
          toolCalls: [],
          citations: [],
          usage: {},
          finishReason: 'complete',
        },
        { workerId: 'worker_old', attempt: 1 },
      ),
      (error) =>
        error?.code === 'INVOCATION_CLAIM_LOST',
    )

    const knowledge = new KnowledgeRepository(sql, userId)
    await assert.rejects(
      knowledge.reindexDocument(documentPublicId),
      (error) => error?.code === 'KNOWLEDGE_INGEST_BUSY',
    )

    const claimed = await repository.claimNext('worker_cancel_sweep')
    if (claimed && claimed.publicId !== cancelledInvocationPublicId) {
      await sql`
        update agent_invocations
        set status = 'queued', worker_id = null, lease_expires_at = null
        where id = ${claimed.id}
      `
    }
    const [cancelledRow] = await sql`
      select status, worker_id, lease_expires_at, finished_at
      from agent_invocations
      where id = ${cancelledInvocation.id}
    `
    assert.equal(cancelledRow.status, 'cancelled')
    assert.equal(cancelledRow.worker_id, null)
    assert.equal(cancelledRow.lease_expires_at, null)
    assert.ok(cancelledRow.finished_at)
    const [cancelledMessage] = await sql`
      select status, error
      from agent_messages
      where public_id = ${cancelledAssistantMessagePublicId}
    `
    assert.equal(cancelledMessage.status, 'cancelled')
    assert.equal(cancelledMessage.error.code, 'INVOCATION_CANCELLED')
    const cancelledEvents = await sql`
      select type
      from agent_invocation_events
      where invocation_id = ${cancelledInvocation.id}
      order by seq
    `
    assert.ok(
      cancelledEvents.some((event) => event.type === 'invocation.cancelled'),
      '租约过期的取消调用必须写入 cancelled 事件。',
    )
  } finally {
    await sql`delete from agent_conversations where id = ${conversation.id}`
    await sql`
      delete from knowledge_ingest_jobs
      where document_id = ${document.id}
    `
    await sql`delete from documents where id = ${document.id}`
    await sql`delete from knowledge_bases where id = ${knowledgeBase.id}`
    await sql`
      delete from agent_invocation_events
      where invocation_id = ${invocation.id}
    `
    await sql`delete from agent_invocations where id = ${invocation.id}`
    await sql`
      delete from agent_invocation_events
      where invocation_id = ${cancelledInvocation.id}
    `
    await sql`
      delete from agent_invocations
      where id = ${cancelledInvocation.id}
    `
  }
}

/**
 * 验证出站 MCP CRUD、缓存工具读取与调用审计接口。
 */
async function testOutboundMcp() {
  const created = await api('/api/mcp/servers', {
    method: 'POST',
    expectedStatus: [201],
    body: {
      name: `集成 MCP ${runStamp}`,
      slug: `integration-${runStamp}`,
      description: 'API 集成测试出站连接。',
      transport: 'streamable-http',
      endpoint: 'https://integration.example.com/mcp',
      authType: 'bearer',
      secretRef: `secret://workspace/integration-mcp-${runStamp}`,
      allowlist: ['integration.example.com'],
      toolAllowlist: ['ping'],
      enabled: true,
    },
  })
  const serverId = created.data.id
  assert.ok(serverId)

  const fetched = await api(`/api/mcp/servers/${serverId}`)
  assert.equal(fetched.data.transport, 'streamable-http')
  assert.equal(fetched.data.description, 'API 集成测试出站连接。')
  const updated = await api(`/api/mcp/servers/${serverId}`, {
    method: 'PATCH',
    body: { description: '已完成更新验证。', enabled: false },
  })
  assert.equal(updated.data.enabled, false)
  const tools = await api(`/api/mcp/servers/${serverId}/tools`)
  assert.ok(Array.isArray(tools.data), 'MCP 工具缓存必须返回数组。')
  const calls = await api('/api/mcp/calls?limit=20')
  assert.ok(Array.isArray(calls.data), 'MCP 审计必须返回数组。')

  const removed = await api(`/api/mcp/servers/${serverId}`, {
    method: 'DELETE',
  })
  assert.equal(removed.data.deleted, true)
}

/**
 * 验证模板列表、详情、一次性克隆计划和真实草稿创建。
 */
async function testTemplates() {
  const templates = await api('/api/templates')
  assert.ok(Array.isArray(templates.data), '模板列表必须是数组。')
  assert.ok(templates.data.length > 0, 'seed 后模板列表不能为空。')
  const templateId = 'tpl_support'
  const detail = await api(`/api/templates/${templateId}`)
  assert.equal(detail.data.id, templateId)
  assert.ok(Array.isArray(detail.data.versions), '模板详情必须包含 versions。')
  const version = detail.data.latestVersion ?? detail.data.versions[0].version
  assert.ok(version)
  const versionDetail = await api(`/api/templates/${templateId}/versions/${version}`)
  assert.equal(versionDetail.data.version, version)
  assert.ok(versionDetail.data.definition?.nodes?.length, '模板版本必须返回可预览定义。')

  const targetName = `集成模板副本 ${runStamp}`
  const plan = await api(`/api/templates/${templateId}/clone-plan`, {
    method: 'POST',
    body: { targetName, version },
  })
  assert.ok(plan.data.planId)
  assert.equal(plan.data.templateId, templateId)
  assert.equal(plan.data.willWriteSecrets, false)
  assert.equal(plan.data.canClone, true, JSON.stringify(plan.data.blockingReasons))

  const cloned = await api(`/api/templates/${templateId}/clone`, {
    method: 'POST',
    expectedStatus: [201],
    body: { planId: plan.data.planId, targetName, version },
  })
  assert.ok(cloned.data.importId)
  assert.ok(cloned.data.workflow?.workflowId)
  assert.equal(cloned.data.workflow.forkOf.templateId, templateId)

  const imported = await api(`/api/template-imports/${cloned.data.importId}`)
  assert.equal(imported.data.templateId, templateId)
  const workflow = await api(`/api/workflows/${cloned.data.workflow.workflowId}`)
  assert.equal(workflow.data.name, targetName)
  assert.equal(workflow.data.definition.nodes.length, cloned.data.workflow.definition.nodes.length)
}

/**
 * 验证插件安装计划、凭据、启停、升级、回滚、审计与软卸载闭环。
 *
 * @param {import('@ai-reflow/platform').DatabaseClient} sql PostgreSQL 客户端。
 */
async function testPlugins(sql) {
  await preparePluginFixture(sql)
  const entry = await api(`/api/registry/entries/${integrationPluginId}`)
  assert.equal(entry.data.id, integrationPluginId)
  assert.ok(entry.data.versions.length >= 2)

  const installs = await api('/api/plugin-installs')
  const previous = installs.data.find((item) => item.entryId === integrationPluginId)
  if (previous?.installId) {
    await api(`/api/plugin-installs/${previous.installId}`, { method: 'DELETE' })
  }

  const sync = await api('/api/registry/sync-status')
  assert.equal(sync.data.source, 'local-seed')
  await api('/api/registry/sync', {
    method: 'POST',
    expectedStatus: [501],
    body: {},
  })

  const installPlan = await api('/api/registry/install-plan', {
    method: 'POST',
    body: {
      entryId: integrationPluginId,
      action: 'install',
      version: '1.0.0',
    },
  })
  assert.ok(installPlan.data.planId)
  assert.equal(installPlan.data.canInstall, true, JSON.stringify(installPlan.data.blockers))
  assert.equal(installPlan.data.credentials[0].state, 'missing')

  const installKey = `integration-install-${runStamp}`
  const installed = await api('/api/plugin-installs', {
    method: 'POST',
    expectedStatus: [201],
    headers: { 'Idempotency-Key': installKey },
    body: {
      planId: installPlan.data.planId,
      idempotencyKey: installKey,
      highRiskConfirmed: installPlan.data.highRisk === true,
    },
  })
  const installId = installed.data.installId
  assert.ok(installId)
  assert.equal(installed.data.version, '1.0.0')
  assert.equal(installed.data.status, 'config_required')

  const configured = await api(`/api/plugin-installs/${installId}`, {
    method: 'PATCH',
    body: {
      credentials: [
        {
          key: 'INTEGRATION_TOKEN',
          secretRef: `secret://workspace/integration-plugin-${runStamp}`,
          authType: 'api-key',
        },
      ],
    },
  })
  assert.equal(configured.data.credentials[0].state, 'configured')
  const enabled = await api(`/api/plugin-installs/${installId}`, {
    method: 'PATCH',
    body: { enabled: true },
  })
  assert.equal(enabled.data.enabled, true)
  assert.equal(enabled.data.status, 'enabled')
  const disabled = await api(`/api/plugin-installs/${installId}`, {
    method: 'PATCH',
    body: { enabled: false },
  })
  assert.equal(disabled.data.enabled, false)
  assert.equal(disabled.data.status, 'disabled')

  const upgradePlan = await api('/api/registry/install-plan', {
    method: 'POST',
    body: {
      entryId: integrationPluginId,
      action: 'upgrade',
      version: '1.1.0',
    },
  })
  assert.ok(upgradePlan.data.planId)
  assert.equal(upgradePlan.data.installId, installId)
  assert.equal(upgradePlan.data.canInstall, true, JSON.stringify(upgradePlan.data.blockers))
  const upgraded = await api(`/api/plugin-installs/${installId}/upgrade`, {
    method: 'POST',
    headers: { 'Idempotency-Key': `integration-upgrade-${runStamp}` },
    body: {
      planId: upgradePlan.data.planId,
      idempotencyKey: `integration-upgrade-${runStamp}`,
      highRiskConfirmed: upgradePlan.data.highRisk === true,
    },
  })
  assert.equal(upgraded.data.version, '1.1.0')
  assert.equal(upgraded.data.previousVersion, '1.0.0')

  const rollbackPlan = await api('/api/registry/install-plan', {
    method: 'POST',
    body: {
      entryId: integrationPluginId,
      action: 'rollback',
      version: '1.0.0',
    },
  })
  assert.ok(rollbackPlan.data.planId)
  assert.equal(rollbackPlan.data.canInstall, true, JSON.stringify(rollbackPlan.data.blockers))
  const rolledBack = await api(`/api/plugin-installs/${installId}/rollback`, {
    method: 'POST',
    headers: { 'Idempotency-Key': `integration-rollback-${runStamp}` },
    body: {
      planId: rollbackPlan.data.planId,
      idempotencyKey: `integration-rollback-${runStamp}`,
      highRiskConfirmed: rollbackPlan.data.highRisk === true,
    },
  })
  assert.equal(rolledBack.data.version, '1.0.0')
  assert.equal(rolledBack.data.previousVersion, '1.1.0')

  const audit = await api(`/api/plugin-installs/${installId}/audit`)
  const actions = new Set(audit.data.map((event) => event.action))
  for (const action of ['install', 'configure', 'enable', 'disable', 'upgrade', 'rollback']) {
    assert.ok(actions.has(action), `插件审计缺少 ${action}。`)
  }

  const uninstalled = await api(`/api/plugin-installs/${installId}`, {
    method: 'DELETE',
  })
  assert.equal(uninstalled.data.deleted, true)
  const remaining = await api('/api/plugin-installs')
  assert.ok(!remaining.data.some((item) => item.installId === installId), '软卸载后不应出现在活跃安装列表。')
}

/**
 * 验证技能预览、多选安装、Agent 挂载、升级和卸载的完整生命周期。
 *
 * @param sql 数据库连接。
 * @param modelId 可用于创建 Agent 的模型连接。
 */
async function testSkillLifecycle(sql, modelId) {
  const source = `integration-${runStamp}/skills`
  const installIds = []
  let agentId = ''
  let mountId = ''
  const repository = new SkillRepository(
    sql,
    integrationUserId,
    createObjectStorage(),
  )
  const review = fixtureSkill(source, 'review', 'Review changes carefully.', '1.0.0')
  const summarize = fixtureSkill(source, 'summarize', 'Summarize the result.', '1.0.0')
  const firstPreview = await createFixturePreview(
    repository,
    source,
    [review, summarize],
  )

  try {
    const plan = await api('/api/skill-install-plans', {
      method: 'POST',
      expectedStatus: [201],
      body: {
        previewId: firstPreview.previewId,
        skillIds: [review.skillId, summarize.skillId],
      },
    })
    assert.equal(plan.data.canInstall, true, JSON.stringify(plan.data.blockers))
    assert.equal(plan.data.skills.length, 2)

    const installed = await api('/api/skill-installs', {
      method: 'POST',
      expectedStatus: [201],
      headers: { 'Idempotency-Key': `integration-skill-install-${runStamp}` },
      body: {
        planId: plan.data.planId,
        idempotencyKey: `integration-skill-install-${runStamp}`,
      },
    })
    assert.equal(installed.data.length, 2)
    installIds.push(...installed.data.map((item) => item.installId))

    const catalog = await api(
      `/api/skills?source=${encodeURIComponent(source)}`,
    )
    assert.equal(catalog.status, 200)
    assert.equal(catalog.data.total, 2)
    assert.ok(
      catalog.data.items.every((item) => item.source === source),
      '来源筛选应只返回目标仓库技能。',
    )
    assert.ok(
      catalog.data.facets.sources.some((item) => item.value === source),
      '目录应返回来源分面。',
    )

    const replay = await api('/api/skill-installs', {
      method: 'POST',
      expectedStatus: [201],
      headers: { 'Idempotency-Key': `integration-skill-install-${runStamp}` },
      body: {
        planId: plan.data.planId,
        idempotencyKey: `integration-skill-install-${runStamp}`,
      },
    })
    assert.deepEqual(
      replay.data.map((item) => item.installId).sort(),
      [...installIds].sort(),
    )

    const agent = await api('/api/agents', {
      method: 'POST',
      expectedStatus: [201],
      body: {
        name: `集成技能 Agent ${runStamp}`,
        description: '验证技能挂载和卸载保护。',
        config: {
          instructions: '按挂载技能完成集成测试。',
          modelConnectionId: modelId,
          mcpTools: [],
          maxSteps: 1,
          timeoutMs: 5000,
          memory: { mode: 'run' },
        },
      },
    })
    agentId = agent.data.id
    const mounted = await api('/api/skill-mounts', {
      method: 'POST',
      expectedStatus: [201],
      body: {
        installId: installIds[0],
        agentId,
      },
    })
    mountId = mounted.data.id

    await api(`/api/skill-installs/${installIds[0]}`, {
      method: 'DELETE',
      expectedStatus: [409],
    })
    await api(`/api/skill-mounts/${mountId}`, { method: 'DELETE' })
    mountId = ''

    const upgraded = fixtureSkill(
      source,
      'review',
      'Review changes carefully. Report blocking findings first.',
      '1.0.1',
    )
    const updatePreview = await createFixturePreview(
      repository,
      source,
      [upgraded],
    )
    const currentInstall = await api(`/api/skill-installs/${installIds[0]}`)
    assert.equal(
      currentInstall.data.skillId,
      review.skillId,
      '升级目标应仍是首个已安装技能。',
    )
    const upgradePlan = await api(
      `/api/skill-installs/${installIds[0]}/upgrade-plan`,
      {
        method: 'POST',
        expectedStatus: [201],
        body: { previewId: updatePreview.previewId },
      },
    )
    assert.equal(
      upgradePlan.data.canInstall,
      true,
      JSON.stringify(upgradePlan.data.blockers),
    )
    const upgradedInstall = await api(
      `/api/skill-installs/${installIds[0]}/upgrade`,
      {
        method: 'POST',
        expectedStatus: [201],
        headers: { 'Idempotency-Key': `integration-skill-upgrade-${runStamp}` },
        body: {
          planId: upgradePlan.data.planId,
          idempotencyKey: `integration-skill-upgrade-${runStamp}`,
        },
      },
    )
    assert.equal(upgradedInstall.data.version, '1.0.1')
    assert.equal(
      upgradedInstall.data.contentHash,
      upgraded.entry.contentHash,
    )

    for (const installId of installIds) {
      await api(`/api/skill-installs/${installId}`, { method: 'DELETE' })
    }
    const remaining = await api('/api/skill-installs')
    assert.equal(
      remaining.data.some((item) => installIds.includes(item.installId)),
      false,
    )
  } finally {
    if (mountId) {
      await api(`/api/skill-mounts/${mountId}`, { method: 'DELETE' })
        .catch(() => undefined)
    }
    for (const installId of installIds) {
      await api(`/api/skill-installs/${installId}`, { method: 'DELETE' })
        .catch(() => undefined)
    }
    if (agentId) {
      await api(`/api/agents/${agentId}`, { method: 'DELETE' })
        .catch(() => undefined)
    }
    await sql`
      delete from skill_installs
      where user_id = ${integrationUserId}
        and skill_id in ${sql([review.skillId, summarize.skillId])}
    `.catch(() => undefined)
    await sql`
      delete from skill_import_previews
      where user_id = ${integrationUserId}
        and source = ${source}
    `.catch(() => undefined)
    await sql`
      delete from skills
      where id in ${sql([review.skillId, summarize.skillId])}
    `.catch(() => undefined)
  }
}

function fixtureSkill(source, slug, body, version) {
  const raw = [
    '---',
    `name: ${slug}`,
    `description: Integration fixture ${slug}`,
    `version: ${version}`,
    'license: MIT',
    '---',
    body,
  ].join('\n')
  const content = new TextEncoder().encode(raw)
  return {
    skillId: `${source}/${slug}`,
    rawBody: body,
    path: `skills/${slug}`,
    entry: {
      skillId: `${source}/${slug}`,
      slug,
      name: slug,
      description: `Integration fixture ${slug}`,
      version,
      license: 'MIT',
      path: `skills/${slug}`,
      contentHash: computedSkillHash([{ path: 'SKILL.md', content: raw }]),
      body,
      type: 'prompt',
      files: [{
        path: 'SKILL.md',
        size: content.byteLength,
        sha256: createHash('sha256').update(content).digest('hex'),
        text: raw,
      }],
      scripts: [],
      audit: {
        status: 'pass',
        riskLevel: 'none',
        summary: '集成测试静态审计通过。',
        findings: [],
      },
    },
  }
}

async function createFixturePreview(repository, source, skills) {
  const root = `integration-${runStamp}`
  const archive = zipSkillFiles(Object.fromEntries(
    skills.map((skill) => [
      `${root}/${skill.path}/SKILL.md`,
      new TextEncoder().encode(skill.entry.files[0].text),
    ]),
  ))
  return repository.createPreview({
    source,
    sourceUrl: `https://github.com/${source}`,
    commit: createHash('sha1')
      .update(`${source}:${skills.map((skill) => skill.entry.version).join(',')}`)
      .digest('hex'),
    repository: {
      stars: 0,
      license: 'MIT',
      official: false,
    },
    archiveKey: `skill-previews/integration/${runStamp}-${Date.now()}.zip`,
    archiveBytes: archive,
    artifact: {
      source,
      sourceUrl: `https://github.com/${source}`,
      commit: createHash('sha1')
        .update(`${source}:${skills.map((skill) => skill.entry.version).join(',')}`)
        .digest('hex'),
      skills: skills.map((skill) => skill.entry),
    },
  })
}

/**
 * 验证 MCP initialize、工具发现、运行创建、查询、取消和令牌轮换失效。
 */
async function testInboundMcp() {
  const firstToken = `integration-mcp-token-${runStamp}-first-0001`
  const secondToken = `integration-mcp-token-${runStamp}-second-0002`
  const exposure = await api('/api/workflows/wf_support/mcp-exposure', {
    method: 'POST',
    body: {
      workflowVersionId: 'ver_support_12',
      enabled: true,
      toolName: integrationToolName,
      title: '集成测试客服工具',
      description: '通过真实 MCP 协议创建固定发布版本运行。',
      instructions: '传入 question 后创建生产运行。',
      outputMode: 'structured',
      visibility: 'private',
      authMode: 'api-key',
      accessToken: firstToken,
      timeoutMs: 60000,
      maxConcurrency: 2,
    },
  })
  assert.ok(exposure.data.id)
  assert.equal(exposure.data.workflowVersionId, 'ver_support_12')
  assert.equal(exposure.data.tokenStatus, 'active')

  const initialized = await mcpRequest(firstToken, {
    jsonrpc: '2.0',
    id: 1,
    method: 'initialize',
    params: {
      protocolVersion: '2025-06-18',
      capabilities: {},
      clientInfo: { name: 'ai-reflow-api-integration', version: '1.0.0' },
    },
  })
  assert.equal(initialized.data.jsonrpc, '2.0')
  assert.ok(initialized.data.result?.serverInfo?.name)
  assert.ok(initialized.data.result?.capabilities?.tools)

  const listedTools = await mcpRequest(firstToken, {
    jsonrpc: '2.0',
    id: 2,
    method: 'tools/list',
    params: {},
  })
  const names = new Set(listedTools.data.result.tools.map((tool) => tool.name))
  for (const name of [integrationToolName, 'get_run', 'cancel_run']) {
    assert.ok(names.has(name), `tools/list 缺少 ${name}。`)
  }

  const called = await mcpRequest(firstToken, {
    jsonrpc: '2.0',
    id: 3,
    method: 'tools/call',
    params: {
      name: integrationToolName,
      arguments: {
        question: '登录后收不到验证码，怎么办？',
        locale: 'zh-CN',
      },
    },
  })
  const run = toolContent(called.data)
  assert.ok(run.runId)
  assert.equal(run.runKind, 'production')
  assert.equal(run.trigger, 'mcp')
  assert.equal(run.workflowVersionId, 'ver_support_12')

  const queried = await mcpRequest(firstToken, {
    jsonrpc: '2.0',
    id: 4,
    method: 'tools/call',
    params: { name: 'get_run', arguments: { runId: run.runId } },
  })
  const queriedRun = toolContent(queried.data)
  assert.equal(queriedRun.runId, run.runId)

  const cancelled = await mcpRequest(firstToken, {
    jsonrpc: '2.0',
    id: 5,
    method: 'tools/call',
    params: { name: 'cancel_run', arguments: { runId: run.runId } },
  })
  const cancelledRun = toolContent(cancelled.data)
  assert.equal(cancelledRun.runId, run.runId)
  assert.ok(
    ['cancelled', 'running', 'queued', 'succeeded', 'failed'].includes(cancelledRun.status),
    `取消后的运行状态非法：${JSON.stringify(cancelledRun)}`,
  )

  const rotated = await api('/api/workflows/wf_support/mcp-exposure/rotate-token', {
    method: 'POST',
    body: {
      token: secondToken,
      scopes: ['workflow:run', 'run:read', 'run:cancel'],
    },
  })
  assert.equal(rotated.data.tokenStatus, 'active')
  assert.notEqual(rotated.data.tokenMasked, exposure.data.tokenMasked)

  await mcpRequest(firstToken, {
    jsonrpc: '2.0',
    id: 6,
    method: 'tools/list',
    params: {},
  }, [401])
  const secondList = await mcpRequest(secondToken, {
    jsonrpc: '2.0',
    id: 7,
    method: 'tools/list',
    params: {},
  })
  assert.ok(secondList.data.result.tools.some((tool) => tool.name === integrationToolName))

  const tokens = await api('/api/mcp/access-tokens')
  assert.ok(tokens.data.some((token) => token.exposureId === exposure.data.id && token.state === 'active'))
  assert.ok(tokens.data.some((token) => token.exposureId === exposure.data.id && token.state === 'revoked'))
  const calls = await api('/api/mcp/calls?direction=inbound&limit=100')
  assert.ok(calls.data.some((call) => call.toolName === integrationToolName))
  assert.ok(calls.data.some((call) => call.toolName === 'get_run'))
  assert.ok(calls.data.some((call) => call.toolName === 'cancel_run'))
}

/**
 * 顺序执行全部 API 集成测试并输出摘要。
 *
 * @returns {Promise<void>} 全部步骤成功时完成。
 */
async function runIntegrationSuite() {
  if (!databaseUrl) throw new Error('缺少 DATABASE_URL，无法准备插件 registry 夹具。')
  const { sql } = createDatabase(databaseUrl)
  try {
    await initializeIntegrationSession(sql)
    const baselineModel = await ensureIntegrationModel()
    await test('API health', async () => {
      const health = await api('/api/health')
      assert.equal(health.data.ok, true)
      assert.equal(health.data.database, 'up')
    })
    await test('模型连接闭环', () => testModels(sql, baselineModel))
    await test('知识库闭环', testKnowledge)
    await test('Agent 消息幂等闭环', testAgentIdempotency)
    await test('Postgres checkpoint 恢复', testPostgresCheckpointResume)
    await test('出站 MCP 闭环', testOutboundMcp)
    await test('模板克隆闭环', testTemplates)
    await test('插件生命周期闭环', () => testPlugins(sql))
    await test('技能市场生命周期闭环', () => testSkillLifecycle(sql, baselineModel.id))
    await test('入站 MCP 协议闭环', testInboundMcp)
    await test('运行时租约与 reindex 保护', () => testRuntimeFencing(sql))
  } finally {
    if (integrationModelId) {
      await api(modelSettingPath('openai', integrationModelId), {
        method: 'DELETE',
      }).catch((error) => {
        console.warn(`清理集成基线模型失败：${error instanceof Error ? error.message : error}`)
      })
    }
    await sql.end()
  }
  const total = results.reduce((sum, result) => sum + result.duration, 0)
  console.log(`API 集成测试通过：${results.length} 个步骤，${total}ms。`)
}

try {
  await execute(runIntegrationSuite)
} catch (error) {
  console.error(error instanceof Error ? error.stack ?? error.message : error)
  process.exitCode = 1
}
