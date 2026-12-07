import { z } from 'zod'
import { agentDefinitionSchema } from './agent'

const workflowNodeSchema = z.object({
  id: z.string().min(1),
  type: z.string().min(1),
  title: z.string().min(1),
  x: z.number().finite(),
  y: z.number().finite(),
  config: z.record(z.string(), z.unknown()),
  manifestVersion: z.string().optional(),
})

const workflowEdgeSchema = z.object({
  id: z.string().min(1),
  source: z.string().min(1),
  target: z.string().min(1),
  sourceHandle: z.string().optional(),
  targetHandle: z.string().optional(),
  label: z.string().optional(),
  type: z.string().optional(),
})

export const workflowDefinitionSchema = z.object({
  schemaVersion: z.string().min(1),
  name: z.string().min(1),
  nodes: z.array(workflowNodeSchema),
  edges: z.array(workflowEdgeSchema),
})

export const createWorkflowSchema = z.object({
  name: z.string().trim().min(1).max(120),
  description: z.string().max(2000).optional().default(''),
  tags: z.array(z.string().trim().min(1).max(40)).max(10).optional().default([]),
  templateId: z.string().optional(),
})

export const updateWorkflowSchema = z.object({
  name: z.string().trim().min(1).max(120).optional(),
  description: z.string().max(2000).optional(),
  tags: z.array(z.string().trim().min(1).max(40)).max(10).optional(),
  definition: workflowDefinitionSchema.optional(),
  revision: z.number().int().positive().optional(),
})

export const publishWorkflowSchema = z.object({
  revision: z.number().int().positive(),
  changelog: z.string().max(500).optional().default(''),
})

export const runOptionsSchema = z.object({
  timeoutMs: z.number().int().min(1000).max(86_400_000).optional(),
})

export const previewRunSchema = z.object({
  definition: workflowDefinitionSchema,
  input: z.record(z.string(), z.unknown()).default({}),
  options: runOptionsSchema.optional(),
})

export const submitHumanTaskSchema = z.object({
  action: z.enum(['approved', 'rejected']),
  values: z.record(z.string(), z.unknown()).default({}),
  comment: z.string().max(2000).default(''),
})

export const productionRunSchema = z.object({
  workflowVersionId: z.string().min(1),
  trigger: z.enum(['manual_trial', 'api', 'mcp', 'webhook', 'schedule', 'event']).default('manual_trial'),
  input: z.record(z.string(), z.unknown()).default({}),
  options: runOptionsSchema.optional(),
})

const secretRefSchema = z
  .string()
  .min(1)
  .regex(/^secret:\/\/[a-zA-Z0-9._/-]+$/, '凭据必须使用 secret:// 引用。')
export const pluginCredentialValueSchema = z
  .string()
  .max(8192, '凭据值不能超过 8192 个字符。')
  .refine(
    (value) => value.trim().length > 0,
    '凭据值不能为空。',
  )
export const pluginCredentialInputSchema = z
  .object({
    key: z.string().trim().min(1).max(120),
    value: pluginCredentialValueSchema.optional(),
    secretRef: secretRefSchema.optional(),
    authType: z.enum(['api-key', 'oauth', 'bearer']).optional(),
  })
  .refine(
    (value) =>
      Number(value.value !== undefined)
      + Number(value.secretRef !== undefined)
      === 1,
    '凭据 value 和 secretRef 必须二选一。',
  )
const mcpHeaderValueSchema = secretRefSchema.max(2000)

export const createModelConnectionSchema = z.object({
  name: z.string().trim().min(1).max(120),
  provider: z.string().trim().min(1).max(80),
  baseUrl: z.string().url().nullable().optional(),
  defaultModel: z.string().trim().min(1).max(200),
  contextWindow: z.number().int().min(0).max(10_000_000).optional().default(0),
  fallbackOrder: z.array(z.string().trim().min(1)).max(20).optional().default([]),
  secretRef: secretRefSchema.optional(),
  apiKey: z.string().trim().min(1).max(4096).optional(),
  clearApiKey: z.boolean().optional(),
  isDefault: z.boolean().optional().default(false),
  enabled: z.boolean().optional().default(true),
})

export const updateModelConnectionSchema = z.object({
  name: z.string().trim().min(1).max(120).optional(),
  provider: z.string().trim().min(1).max(80).optional(),
  baseUrl: z.string().url().nullable().optional(),
  defaultModel: z.string().trim().min(1).max(200).optional(),
  contextWindow: z.number().int().min(0).max(10_000_000).optional(),
  fallbackOrder: z.array(z.string().trim().min(1)).max(20).optional(),
  secretRef: secretRefSchema.optional(),
  apiKey: z.string().trim().min(1).max(4096).optional(),
  clearApiKey: z.boolean().optional(),
  isDefault: z.boolean().optional(),
  enabled: z.boolean().optional(),
})

export const modelSettingSelectorSchema = z.object({
  provider: z.string().trim().min(1).max(80),
  id: z.string().trim().min(1).max(200).optional(),
})

export const discoverModelConnectionSchema = z.object({
  provider: z.string().trim().min(1).max(80),
  id: z.string().trim().min(1).max(200).optional(),
  baseUrl: z.string().url().nullable().optional(),
  apiKey: z.string().trim().min(1).max(4096).optional(),
})

export const optimizePromptSchema = z.object({
  connectionId: z.string().trim().min(1).max(200),
  prompt: z.string().trim().min(1).max(60_000),
  target: z.enum(['system', 'user']).optional().default('system'),
})

export const createKnowledgeBaseSchema = z.object({
  name: z.string().trim().min(1).max(120),
  description: z.string().max(2000).optional().default(''),
  embeddingProvider: z.string().trim().min(1).max(80).optional(),
  embeddingModel: z.string().trim().min(1).max(200).optional(),
  embeddingDimension: z.number().int().min(1).max(8192).optional(),
  chunkSize: z.number().int().min(40).max(4000).optional(),
  overlapSize: z.number().int().min(0).max(3999).optional(),
  separator: z.string().max(64).optional(),
})

export const updateKnowledgeBaseSchema = z.object({
  name: z.string().trim().min(1).max(120).optional(),
  description: z.string().max(2000).optional(),
  chunkSize: z.number().int().min(40).max(4000).optional(),
  overlapSize: z.number().int().min(0).max(3999).optional(),
  separator: z.string().max(64).optional(),
})

export const knowledgeSearchSchema = z.object({
  query: z.string().trim().min(1).max(5000),
  topK: z.number().int().min(1).max(20).optional().default(5),
  scoreThreshold: z.number().min(0).max(1).optional().default(0),
  retrievalMode: z.enum(['vector', 'keyword', 'hybrid']).optional().default('keyword'),
  rerank: z.object({ enabled: z.boolean() }).optional(),
})

export const createAgentSchema = z.object({
  name: z.string().trim().min(1).max(120),
  description: z.string().max(2000).optional().default(''),
  config: agentDefinitionSchema,
})

export const updateAgentSchema = z.object({
  name: z.string().trim().min(1).max(120).optional(),
  description: z.string().max(2000).optional(),
  config: agentDefinitionSchema.optional(),
  status: z.enum(['draft', 'active', 'archived']).optional(),
})

export const createAgentConversationSchema = z.object({
  title: z.string().trim().min(1).max(120).optional(),
})

export const updateAgentConversationSchema = z.object({
  title: z.string().trim().min(1).max(120).optional(),
  status: z.enum(['active', 'archived']).optional(),
})

export const sendAgentMessageSchema = z.object({
  content: z.string().trim().min(1).max(20_000),
  attachments: z.array(z.record(z.string(), z.unknown())).max(10).optional().default([]),
  metadata: z.record(z.string(), z.unknown()).optional().default({}),
})

export const testAgentSchema = z.object({
  content: z.string().trim().min(1).max(20_000).default('你好，请介绍一下你的能力。'),
  metadata: z.record(z.string(), z.unknown()).optional().default({}),
})

export const retryAgentMessageSchema = z.object({
  userMessageId: z.string().trim().min(1).max(200),
})

const mcpTransportSchema = z.enum(['streamable-http', 'sse', 'stdio'])
const mcpAuthTypeSchema = z.enum([
  'none',
  'bearer',
  'api-key',
  'basic',
  'custom-header',
  'oauth2',
])

export const createMcpServerSchema = z
  .object({
    name: z.string().trim().min(1).max(120),
    slug: z
      .string()
      .trim()
      .min(1)
      .max(80)
      .regex(/^[a-z0-9][a-z0-9_-]*$/, 'slug 只能包含小写字母、数字、下划线和短横线。'),
    description: z.string().max(2000).optional().default(''),
    transport: mcpTransportSchema,
    endpoint: z.string().trim().url().max(2000).optional(),
    command: z.string().trim().min(1).max(2000).optional(),
    args: z.array(z.string().max(500)).max(100).optional().default([]),
    authType: mcpAuthTypeSchema.optional().default('none'),
    secretRef: secretRefSchema.optional(),
    headers: z
      .record(z.string().trim().min(1).max(120), mcpHeaderValueSchema)
      .optional()
      .default({}),
    allowlist: z.array(z.string().trim().min(1).max(255)).max(50).optional().default([]),
    toolAllowlist: z.array(z.string().trim().min(1).max(200)).max(200).optional().default([]),
    timeouts: z
      .object({
        connectMs: z.number().int().min(1000).max(120_000).optional(),
        requestMs: z.number().int().min(1000).max(300_000).optional(),
        sseMs: z.number().int().min(1000).max(600_000).optional(),
      })
      .optional()
      .default({}),
    enabled: z.boolean().optional().default(true),
  })
  .superRefine((value, context) => {
    if (value.transport === 'stdio' && !value.command) {
      context.addIssue({
        code: 'custom',
        path: ['command'],
        message: 'stdio 连接必须提供 command。',
      })
    }
    if (value.transport !== 'stdio' && !value.endpoint) {
      context.addIssue({
        code: 'custom',
        path: ['endpoint'],
        message: '远程 MCP 连接必须提供 endpoint。',
      })
    }
  })

export const updateMcpServerSchema = z.object({
  name: z.string().trim().min(1).max(120).optional(),
  slug: z
    .string()
    .trim()
    .min(1)
    .max(80)
    .regex(/^[a-z0-9][a-z0-9_-]*$/)
    .optional(),
  description: z.string().max(2000).optional(),
  transport: mcpTransportSchema.optional(),
  endpoint: z.string().trim().url().max(2000).nullable().optional(),
  command: z.string().trim().min(1).max(2000).nullable().optional(),
  args: z.array(z.string().max(500)).max(100).optional(),
  authType: mcpAuthTypeSchema.optional(),
  secretRef: secretRefSchema.nullable().optional(),
  keyId: z.string().trim().min(1).max(200).nullable().optional(),
  headers: z
    .record(z.string().trim().min(1).max(120), mcpHeaderValueSchema)
    .optional(),
  allowlist: z.array(z.string().trim().min(1).max(255)).max(50).optional(),
  toolAllowlist: z.array(z.string().trim().min(1).max(200)).max(200).optional(),
  timeouts: z
    .object({
      connectMs: z.number().int().min(1000).max(120_000).optional(),
      requestMs: z.number().int().min(1000).max(300_000).optional(),
      sseMs: z.number().int().min(1000).max(600_000).optional(),
    })
    .optional(),
  enabled: z.boolean().optional(),
})

const remoteMcpTransportSchema = z.enum(['streamable-http', 'sse'])
const mcpMarketAuthSchema = z.enum(['none', 'bearer', 'custom-header'])
const mcpManualAuthSchema = z.enum([
  'none',
  'bearer',
  'api-key',
  'custom-header',
])
const mcpManagedKeyAuthSchema = z.enum([
  'bearer',
  'api-key',
  'custom-header',
])
const managedSecretCategorySchema = z.enum(['mcp', 'env'])
const mcpConnectionTimeoutSchema = z
  .object({
    connectMs: z.number().int().min(1000).max(120_000).optional(),
    requestMs: z.number().int().min(1000).max(300_000).optional(),
    sseMs: z.number().int().min(1000).max(600_000).optional(),
  })
  .optional()
  .default({})
const mcpConnectionHeadersSchema = z
  .record(z.string().trim().min(1).max(120), z.string().max(4000))
  .optional()
  .default({})

/**
 * 市场连接计划只接受远程 MCP 配置，凭据值由服务端加密保存。
 */
export const mcpConnectPlanSchema = z
  .object({
    version: z.string().trim().min(1).max(120).optional(),
    name: z.string().trim().min(1).max(120).optional(),
    slug: z
      .string()
      .trim()
      .min(1)
      .max(80)
      .regex(/^[a-z0-9][a-z0-9_-]*$/)
      .optional(),
    transport: remoteMcpTransportSchema.optional().default('streamable-http'),
    endpoint: z.string().trim().url().max(4000).optional(),
    endpointIsSecret: z.boolean().optional().default(false),
    authType: mcpMarketAuthSchema.optional().default('none'),
    token: z.string().min(1).max(4000).optional(),
    headers: mcpConnectionHeadersSchema,
    allowlist: z.array(z.string().trim().min(1).max(255)).max(50).optional().default([]),
    toolAllowlist: z.array(z.string().trim().min(1).max(200)).max(200).optional().default([]),
    timeouts: mcpConnectionTimeoutSchema,
  })
  .strict()

/**
 * 手动连接必须提供名称、slug 和完整远程 endpoint。
 */
export const mcpManualConnectionSchema = z
  .object({
    name: z.string().trim().min(1).max(120),
    slug: z
      .string()
      .trim()
      .min(1)
      .max(80)
      .regex(/^[a-z0-9][a-z0-9_-]*$/, 'slug 只能包含小写字母、数字、下划线和短横线。'),
    description: z.string().max(2000).optional().default(''),
    transport: remoteMcpTransportSchema,
    endpoint: z.string().trim().url().max(4000),
    endpointIsSecret: z.boolean().optional().default(false),
    authType: mcpManualAuthSchema.optional().default('none'),
    keyId: z.string().trim().min(1).max(200).optional(),
    token: z.string().min(1).max(4000).optional(),
    headers: mcpConnectionHeadersSchema,
    allowlist: z.array(z.string().trim().min(1).max(255)).max(50).optional().default([]),
    toolAllowlist: z.array(z.string().trim().min(1).max(200)).max(200).optional().default([]),
    timeouts: mcpConnectionTimeoutSchema,
  })
  .strict()

const mcpManagedKeyNameSchema = z.string().trim().min(1).max(120)
const mcpManagedKeyValueSchema = z.string().min(1).max(4000)
const mcpManagedKeyHeaderSchema = z
  .string()
  .trim()
  .min(1)
  .max(120)
  .regex(/^[!#$%&'*+\-.^_`|~0-9A-Za-z]+$/, 'Header 名称不合法。')
  .optional()
const managedEnvKeySchema = z
  .string()
  .trim()
  .min(1)
  .max(120)
  .regex(/^[A-Z_][A-Z0-9_]*$/, '环境变量名只能包含大写字母、数字和下划线。')

/**
 * 系统设置中的 MCP 密钥只能保存密文，明文只在创建或替换时提交一次。
 */
export const mcpManagedKeyCreateSchema = z
  .object({
    name: mcpManagedKeyNameSchema,
    category: managedSecretCategorySchema.optional().default('mcp'),
    authType: mcpManagedKeyAuthSchema.optional(),
    key: mcpManagedKeyValueSchema,
    headerName: mcpManagedKeyHeaderSchema,
    envKey: managedEnvKeySchema.optional(),
    description: z.string().max(1000).optional().default(''),
  })
  .strict()
  .superRefine((value, context) => {
    if (value.category === 'mcp' && !value.authType) {
      context.addIssue({
        code: 'custom',
        path: ['authType'],
        message: 'MCP 密钥需要选择认证方式。',
      })
    }
    if (value.category === 'env' && !value.envKey) {
      context.addIssue({
        code: 'custom',
        path: ['envKey'],
        message: 'ENV 密钥需要填写环境变量名。',
      })
    }
    if (value.authType === 'custom-header' && !value.headerName) {
      context.addIssue({
        code: 'custom',
        path: ['headerName'],
        message: '自定义 Header 认证需要填写 Header 名称。',
      })
    }
  })

export const mcpManagedKeyUpdateSchema = z
  .object({
    name: mcpManagedKeyNameSchema.optional(),
    authType: mcpManagedKeyAuthSchema.optional(),
    key: mcpManagedKeyValueSchema.optional(),
    headerName: mcpManagedKeyHeaderSchema,
    envKey: managedEnvKeySchema.optional(),
    description: z.string().max(1000).optional(),
  })
  .strict()
  .superRefine((value, context) => {
    if (value.authType === 'custom-header' && !value.headerName) {
      context.addIssue({
        code: 'custom',
        path: ['headerName'],
        message: '自定义 Header 认证需要填写 Header 名称。',
      })
    }
  })

export const mcpConnectFromPlanSchema = z
  .object({
    planId: z.string().trim().min(1).max(200),
  })
  .strict()

export const mcpToolCallSchema = z.object({
  arguments: z.record(z.string(), z.unknown()).optional().default({}),
})

export const templateClonePlanSchema = z.object({
  targetName: z.string().trim().min(1).max(120),
  version: z.string().trim().min(1).max(80).optional(),
})

export const templateCloneSchema = z.object({
  planId: z.string().trim().min(1),
  targetName: z.string().trim().min(1).max(120),
  version: z.string().trim().min(1).max(80),
})

export const pluginInstallPlanSchema = z.object({
  entryId: z.string().trim().min(1),
  action: z.enum(['install', 'upgrade', 'rollback']),
  version: z.string().trim().min(1).max(80),
})

export const pluginInstallSchema = z.object({
  planId: z.string().trim().min(1),
  idempotencyKey: z.string().trim().min(1).max(200).optional(),
  highRiskConfirmed: z.boolean().optional().default(false),
})

export const pluginInstallUpdateSchema = z.object({
  enabled: z.boolean().optional(),
  credentials: z
    .array(pluginCredentialInputSchema)
    .max(30)
    .optional(),
})

export const pluginLifecycleSchema = z.object({
  planId: z.string().trim().min(1),
  idempotencyKey: z.string().trim().min(1).max(200).optional(),
  highRiskConfirmed: z.boolean().optional().default(false),
})
