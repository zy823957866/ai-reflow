import {
  createCapabilityRegistry,
  createKnowledgeRetriever,
} from '@ai-reflow/capabilities'
import {
  AppError,
  NodeExecutionError,
  type AgentRuntimePort,
  type NodeRuntimeServices,
} from '@ai-reflow/core'
import {
  AgentRepository,
  createObjectStorage,
  executePluginMethod,
  KnowledgeRepository,
  LocalRunnerRepository,
  PluginRepository,
  readModelApiKey,
  readMcpSecret,
  RunRepository,
  resolvePluginCredentialValue,
  resolveSecretRef,
  SkillRepository,
  WorkflowRepository,
  type DatabaseClient,
} from '@ai-reflow/platform'
import { resolveMcpRequestHeaders } from './mcp-headers'
import { toMcpRequestFailure } from './mcp-request-error'
import {
  createSubworkflowService,
  selectSubworkflowVersion,
} from './subworkflow-service'
import { createImageGenerationService } from './image-generation-service'

/**
 * 创建 worker 真实运行时服务。
 * @param sql PostgreSQL 连接。
 * @param userId 当前 workspace 内部 ID。
 * @returns 模型、MCP 和知识库端口。
 */
export function createRuntimeServices(
  sql: DatabaseClient,
  userId: string,
  agent?: AgentRuntimePort,
): NodeRuntimeServices {
  const agentRepository = new AgentRepository(sql, userId)
  const knowledgeRepository = new KnowledgeRepository(sql, userId)
  const knowledgeRetriever = createKnowledgeRetriever(knowledgeRepository)
  const skillRepository = new SkillRepository(
    sql,
    userId,
    createObjectStorage(),
  )
  const workflowRepository = new WorkflowRepository(sql, userId)
  const runRepository = new RunRepository(sql, userId)
  const executors = createCapabilityRegistry()
  const services: NodeRuntimeServices = {
    secrets: {
      /**
       * 解析节点配置中的 secret:// 引用。
       * @param ref 凭据引用。
       * @returns 密钥明文。
       */
      async resolve(ref: string) {
        try {
          return await resolveSecretRef(ref)
        } catch (error) {
          const code = error instanceof AppError ? error.code : 'SECRET_RESOLVE_FAILED'
          throw new NodeExecutionError({
            code,
            message: error instanceof Error ? error.message : String(error),
            nodeType: 'tool',
            retryable: false,
          })
        }
      },
    },

    llm: {
    /**
     * 调用 OpenAI 兼容 Chat Completions 接口。
     * @param input 模型连接、Prompt 与超时上下文。
     * @returns 文本、结构化结果和 usage。
     */
    async generate(input) {
      const [connection] = await sql<Array<{
        base_url: string | null
        default_model: string
        provider: string
        enabled: boolean
        credential_id: string | null
        credential_metadata: { type?: string } | null
      }>>`
        select
          m.base_url, m.default_model, m.provider, m.enabled,
          m.credential_id, c.metadata as credential_metadata
        from model_connections m
        left join credentials c on c.id = m.credential_id
        where m.user_id = ${userId}
          and m.public_id = ${input.connectionId}
        limit 1
      `
      if (!connection?.enabled) {
        throw new NodeExecutionError({
          code: 'MODEL_NOT_READY',
          message: `模型连接 ${input.connectionId} 不可用。`,
          nodeType: 'llm',
        })
      }
      if (connection.provider !== 'openai' && connection.provider !== 'custom') {
        throw new NodeExecutionError({
          code: 'MODEL_PROVIDER_NOT_IMPLEMENTED',
          message: `模型供应商 ${connection.provider} 的 worker 适配器尚未配置。`,
          nodeType: 'llm',
        })
      }
      const apiKey =
        (connection.credential_id &&
        connection.credential_metadata?.type === 'model-api-key'
          ? await readModelApiKey(sql, userId, connection.credential_id)
          : null) ??
        process.env.AI_REFLOW_MODEL_API_KEY ??
        process.env.OPENAI_API_KEY
      if (!apiKey) {
        throw new NodeExecutionError({
          code: 'MODEL_CREDENTIAL_MISSING',
          message: '模型连接缺少可用的服务端凭据。',
          nodeType: 'llm',
        })
      }
      const baseUrl = (connection.base_url ?? 'https://api.openai.com/v1').replace(/\/$/, '')
      const response = await fetch(`${baseUrl}/chat/completions`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${apiKey}`,
        },
        body: JSON.stringify({
          model: input.model ?? connection.default_model,
          messages: [
            ...(input.systemPrompt
              ? [{ role: 'system', content: input.systemPrompt }]
              : []),
            { role: 'user', content: input.prompt },
          ],
          temperature: input.temperature,
          max_tokens: input.maxTokens,
          response_format:
            input.responseFormat === 'json_object' ? { type: 'json_object' } : undefined,
        }),
        signal: input.signal,
      })
      const body = await response.json() as Record<string, unknown>
      if (!response.ok) {
        throw new NodeExecutionError({
          code: `MODEL_HTTP_${response.status}`,
          message: `模型请求失败（${response.status}）。`,
          nodeType: 'llm',
          retryable: response.status === 429 || response.status >= 500,
          details: { status: response.status },
        })
      }
      const firstChoice =
        Array.isArray(body.choices) && body.choices[0] && typeof body.choices[0] === 'object'
          ? body.choices[0] as Record<string, unknown>
          : {}
      const message =
        firstChoice.message && typeof firstChoice.message === 'object'
          ? firstChoice.message as Record<string, unknown>
          : {}
      return {
        text: typeof message.content === 'string' ? message.content : '',
        structured: undefined,
        usage:
          body.usage && typeof body.usage === 'object'
            ? body.usage as Record<string, unknown>
            : {},
        model: String(body.model ?? input.model ?? connection.default_model),
      }
    },
    },

    mcp: {
    /**
     * 通过 Streamable HTTP MCP JSON-RPC 端口调用工具。
     * @param input MCP server、工具名、参数和超时。
     * @returns MCP 工具结果。
     */
    async call(input) {
      const [server] = await sql<Array<{
        name: string
        endpoint: string | null
        transport: string
        enabled: boolean
        slug: string
        headers: Record<string, string>
        auth_type: string
        credential_id: string | null
        credential_name: string | null
        allowed_hosts: string[]
        tool_allowlist: string[]
        timeouts: { requestMs?: number }
      }>>`
        select
          m.name, m.endpoint, m.transport, m.enabled, m.slug, m.headers, m.auth_type,
          m.credential_id,
          c.name as credential_name, m.allowed_hosts, m.tool_allowlist, m.timeouts
        from mcp_connections m
        left join credentials c on c.id = m.credential_id
        where m.user_id = ${userId}
          and m.public_id = ${input.serverId}
        limit 1
      `
      if (!server?.enabled) {
        throw new NodeExecutionError({
          code: 'MCP_NOT_READY',
          message: `MCP Server ${input.serverId} 不可用。`,
          nodeType: 'tool',
        })
      }
      if (server.transport !== 'streamable-http' && server.transport !== 'sse') {
        throw new NodeExecutionError({
          code: 'MCP_TRANSPORT_NOT_CONFIGURED',
          message: `MCP ${server.transport} transport 需要独立进程适配器。`,
          nodeType: 'tool',
        })
      }
      if (!server.endpoint) {
        throw new NodeExecutionError({
          code: 'MCP_ENDPOINT_MISSING',
          message: 'MCP HTTP endpoint 未配置。',
          nodeType: 'tool',
        })
      }
      const url = new URL(server.endpoint)
      if (!server.allowed_hosts.includes(url.hostname)) {
        throw new NodeExecutionError({
          code: 'MCP_HOST_NOT_ALLOWED',
          message: `MCP host ${url.hostname} 不在 allowlist 中。`,
          nodeType: 'tool',
        })
      }
      if (server.tool_allowlist.length && !server.tool_allowlist.includes(input.toolName)) {
        throw new NodeExecutionError({
          code: 'MCP_TOOL_NOT_ALLOWED',
          message: `MCP 工具 ${input.toolName} 不在 allowlist 中。`,
          nodeType: 'tool',
        })
      }
      const timeoutMs = input.timeoutMs ?? server.timeouts.requestMs ?? 30_000
      const signal = input.signal
        ? AbortSignal.any([input.signal, AbortSignal.timeout(timeoutMs)])
        : AbortSignal.timeout(timeoutMs)
      const boundCredentialId = server.credential_id
      const headers = await resolveMcpRequestHeaders(server, process.env, {
        readBoundCredential: boundCredentialId
          ? () => readMcpSecret(sql, userId, boundCredentialId, 'mcp-auth')
          : undefined,
      })
      let response: Response
      let text: string
      try {
        response = await fetch(url, {
          method: 'POST',
          headers,
          body: JSON.stringify({
            jsonrpc: '2.0',
            id: crypto.randomUUID(),
            method: 'tools/call',
            params: { name: input.toolName, arguments: input.arguments },
          }),
          signal,
        })
        text = await response.text()
      } catch (error) {
        const failure = toMcpRequestFailure({
          error,
          endpoint: url,
          serverName: server.name,
          timeoutMs,
          signal: input.signal,
        })
        throw new NodeExecutionError({
          ...failure,
          nodeType: 'tool',
        })
      }
      if (!response.ok) {
        throw new NodeExecutionError({
          code: `MCP_HTTP_${response.status}`,
          message: `MCP 调用失败（${response.status}）。`,
          nodeType: 'tool',
          retryable: response.status === 429 || response.status >= 500,
        })
      }
      const payload = parseMcpPayload(text, response.headers.get('content-type') ?? '')
      if (payload.error && typeof payload.error === 'object') {
        const error = payload.error as Record<string, unknown>
        throw new NodeExecutionError({
          code: 'MCP_TOOL_ERROR',
          message: String(error.message ?? 'MCP 工具返回错误。'),
          nodeType: 'tool',
          details: { code: error.code },
        })
      }
      return payload.result && typeof payload.result === 'object'
        ? payload.result as Record<string, unknown>
        : { result: payload.result }
    },

    },

    knowledge: {
    /**
     * 使用 vector、keyword 或 hybrid 检索知识库。
     * @param input 知识库 ID、query、TopK、阈值与模式。
     * @returns 有序切片、引用、上下文与降级 warning。
     */
    async retrieve(input) {
      return knowledgeRetriever.retrieve({
        knowledgeBaseIds: input.knowledgeBaseIds,
        query: input.query,
        topK: input.topK,
        scoreThreshold: input.scoreThreshold,
        retrievalMode: input.retrievalMode ?? 'vector',
        signal: input.signal,
      })
    },
    },
    images: createImageGenerationService({ sql, userId }),
    skills: {
      /**
       * 读取已安装或固定版本的技能内容。
       *
       * @param input 安装 ID 或技能 ID + contentHash。
       * @returns 运行时技能正文与脚本声明。
       */
      async load(input) {
        return skillRepository.runtimeSkill(input)
      },
    },
    localRunner: {
      /**
       * 校验技能声明的本机依赖是否已安装并获得当前 Runner 授权。
       */
      async status(input) {
        return new LocalRunnerRepository(sql, userId).runtimeStatus(
          input.installId,
          input.runtime,
        )
      },
      /**
       * 通过当前用户唯一的 Runner 执行技能声明的二进制。
       */
      async call(input) {
        const repository = new LocalRunnerRepository(sql, userId)
        const timeoutMs = Math.min(
          600_000,
          Math.max(1_000, input.timeoutMs ?? 120_000),
        )
        const job = await repository.enqueueExec(
          input.installId,
          input.grantId,
          {
            bin: input.bin,
            args: input.args,
            ...(input.stdin !== undefined ? { stdin: input.stdin } : {}),
            timeoutMs,
            ...(input.conversationId
              ? { conversationId: input.conversationId }
              : {}),
            ...(input.invocationId
              ? { invocationId: input.invocationId }
              : {}),
          },
        )
        return repository.waitForJob(
          job.id,
          timeoutMs + 5_000,
          input.signal,
        )
      },
    },
    agentProfiles: {
      /**
       * 读取工作流智能体节点引用的当前 Agent 定义。
       *
       * @param agentId 外部 Agent ID。
       * @returns Agent 状态与定义。
       */
      async get(agentId) {
        return agentRepository.get(agentId)
      },
    },
    plugins: {
      /**
       * 重新校验插件安装状态后执行方法适配器。
       *
       * @param input 插件、方法、参数与取消信号。
       * @returns 方法原始结果与执行来源。
       */
      async call(input) {
        const repository = new PluginRepository(sql, userId)
        const resolved = await repository.getExecutableMethod(
          input.entryId,
          input.methodId,
        )
        const execution = resolved.method.execution
        if (!execution) {
          throw new NodeExecutionError({
            code: 'PLUGIN_METHOD_EXECUTION_MISSING',
            message: `插件方法 ${input.methodId} 缺少执行适配器。`,
            nodeType: 'tool',
          })
        }
        if (execution.protocol === 'mcp') {
          if (!services.mcp) {
            throw new NodeExecutionError({
              code: 'MCP_SERVICE_NOT_CONFIGURED',
              message: '插件方法需要 MCP 执行服务。',
              nodeType: 'tool',
            })
          }
          const result = await services.mcp.call({
            serverId: String(execution.serverId ?? input.entryId),
            toolName: String(execution.toolName ?? input.methodId),
            arguments: input.arguments,
            timeoutMs: input.timeoutMs,
            signal: input.signal,
          })
          return {
            result,
            source: input.entryId,
            protocol: 'mcp',
          }
        }
        const credentials: Record<string, string> = {}
        for (const credential of resolved.credentials) {
          const stored = await resolvePluginCredentialValue(
            sql,
            userId,
            {
              entryId: input.entryId,
              credentialKey: credential.key,
              credentialId: credential.credentialId,
            },
          )
          if (!stored) {
            throw new NodeExecutionError({
              code: 'PLUGIN_CREDENTIAL_MISSING',
              message: `插件凭据 ${credential.key} 没有可用的数据库密文或 secret:// 引用。`,
              nodeType: 'tool',
            })
          }
          credentials[credential.key] = stored.value
        }
        const result = await executePluginMethod({
          method: resolved.method,
          arguments: input.arguments,
          credentials,
          allowedHosts: resolved.permissions.network,
          signal: input.signal,
          timeoutMs: input.timeoutMs,
        })
        return {
          result,
          source: input.entryId,
          protocol: execution.protocol,
        }
      },
    },
    agent,
  }
  services.subworkflow = createSubworkflowService({
    async resolveVersion(input) {
      const versions = await workflowRepository.versions(input.workflowId)
      const selected = selectSubworkflowVersion(versions, input)
      return {
        versionId: selected.id,
        version: selected.version,
        definition: selected.definition,
      }
    },
    beginRun(input) {
      return runRepository.beginChildRun(input)
    },
    startRun(run) {
      return runRepository.startClaimedRun(run)
    },
    completeRun(runId, result) {
      return runRepository.completeRun(runId, result)
    },
    failRun(runId, error) {
      return runRepository.failClaimedRun(runId, error)
    },
    async appendEvent(runId, event) {
      await runRepository.appendEvent(runId, event)
    },
    executors,
    services,
  })
  return services
}

/**
 * 解析 MCP JSON 或 SSE data 帧。
 * @param text HTTP 响应文本。
 * @param contentType 响应 Content-Type。
 * @returns JSON-RPC 响应对象。
 */
function parseMcpPayload(text: string, contentType: string) {
  const candidate = contentType.includes('text/event-stream')
    ? text
        .split(/\r?\n/)
        .filter((line) => line.startsWith('data:'))
        .map((line) => line.slice(5).trim())
        .filter(Boolean)
        .at(-1)
    : text
  if (!candidate) {
    throw new NodeExecutionError({
      code: 'MCP_RESPONSE_EMPTY',
      message: 'MCP 返回空响应。',
      nodeType: 'tool',
    })
  }
  try {
    return JSON.parse(candidate) as Record<string, unknown>
  } catch {
    throw new NodeExecutionError({
      code: 'MCP_RESPONSE_INVALID',
      message: 'MCP 返回内容不是合法 JSON-RPC。',
      nodeType: 'tool',
    })
  }
}

