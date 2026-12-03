import {
  ApiError,
  apiDelete,
  apiGet,
  apiGetBlob,
  apiPatch,
  apiPost,
  apiUpload,
} from '@/api/client'
import type {
  RunEvent,
  RunRecord,
  WorkflowCard,
  WorkflowDefinition,
  WorkflowDraft,
  WorkflowVersion,
} from '@/shared/types'

export type AuthRole = 'admin' | 'member'

export interface AuthUser {
  id: string
  username: string
  userNo: string
  role: AuthRole
  status: 0 | 1
  createdAt: string
  updatedAt: string
}

/**
 * 读取当前登录用户。
 *
 * @returns 当前用户。
 */
export function getCurrentUser() {
  return apiGet<AuthUser>('/api/auth/me')
}

/**
 * 使用工号和密码登录。
 *
 * @param userNo 工号。
 * @param password 密码。
 * @returns 登录用户。
 */
export function loginUser(userNo: string, password: string) {
  return apiPost<AuthUser>('/api/auth/login', { userNo, password })
}

/**
 * 清除当前登录态。
 */
export function logoutUser() {
  return apiPost<{ ok: true }>('/api/auth/logout')
}

export interface ApiIssue {
  /** 错误码，用于程序化识别问题类别 */
  code: string
  /** 人类可读的错误描述 */
  message: string
  /** 关联的工作流节点 ID（仅节点相关问题时存在） */
  nodeId?: string
  /** 关联的表单字段名（仅字段相关问题时存在） */
  field?: string
}

export interface ReadinessResponse {
  /** 是否就绪（无阻断项时为 true） */
  ready: boolean
  /** 阻断项列表，需全部解决后版本才可运行 */
  blockers: ApiIssue[]
  /** 非阻断的警告列表 */
  warnings: ApiIssue[]
  /** 本次就绪检查覆盖的各类依赖数量统计 */
  checked: {
    /** 检查的模型连接数量 */
    models: number
    /** 检查的知识库数量 */
    knowledgeBases: number
    /** 检查的 MCP 服务数量 */
    mcpServers: number
    /** 检查的工作流节点数量 */
    nodes: number
  }
}

export interface RunCreatedResponse {
  /** 新建运行的 ID */
  runId: string
  /** 运行使用的固定发布版本 ID（非版本运行时可能为空） */
  workflowVersionId?: string
  /** 运行类型（如试运行 / 生产运行） */
  runKind: RunRecord['runKind']
  /** 触发来源（手动 / API / MCP / 定时等） */
  trigger: RunRecord['trigger']
  /** 运行的初始状态 */
  status: RunRecord['status']
  /** 相关资源链接 */
  links: {
    /** 运行详情接口地址 */
    detail: string
    /** 运行事件流接口地址 */
    events: string
  }
}

export interface ModelConnectionDto {
  /** 连接 ID */
  id: string
  /** 供应商标识（如 openai / anthropic） */
  provider: string
  /** 连接显示名称 */
  name: string
  /** 默认模型标识 */
  model: string
  /** API 基础地址 */
  baseUrl: string
  /** 连接健康状态 */
  status: 'healthy' | 'degraded' | 'failed'
  /** 是否为 workspace 默认连接 */
  isDefault: boolean
  /** 是否启用 */
  enabled: boolean
  /** 使用量统计 */
  usage: number
  /** 最近一次探测的延迟（毫秒） */
  latencyMs: number
  /** 模型上下文窗口大小（token 数） */
  contextWindow: number
  /** 故障回退顺序（依次回退的连接或模型 ID） */
  fallbackOrder: string[]
  /** 凭据脱敏展示值 */
  credentialMask: string
  /** 凭据状态（有效 / 即将过期 / 缺失） */
  credentialStatus: 'valid' | 'expiring' | 'missing'
  /** 是否已保存可用的 API Key */
  hasApiKey: boolean
  /** 密钥引用（secret:// 路径） */
  secretRef?: string
  /** 最后更新时间 */
  updatedAt: string
}

export interface ModelConnectionSelector {
  /** 供应商标识（如 openai / anthropic） */
  provider: string
  /** 可选连接 ID，用于同 Provider 多连接消歧 */
  id?: string
}

export interface ModelTestResponse {
  /** 测试是否成功 */
  ok: boolean
  /** 测试请求的往返延迟（毫秒） */
  latencyMs: number
  /** 该连接可用的模型标识列表 */
  models: string[]
  /** 失败时返回的错误详情 */
  error?: ApiIssue
}

export interface KnowledgeBaseDto {
  /** 知识库 ID */
  id: string
  /** 知识库显示名称 */
  name: string
  /** 知识库描述 */
  description: string
  /** 知识库中的文档数量 */
  documents: number
  /** 已生成的切片总数量 */
  chunks: number
  /** 知识库索引状态（就绪 / 索引中 / 失败） */
  status: 'ready' | 'indexing' | 'failed'
  /** 向量化模型标识 */
  embeddingModel: string
  /** 向量维度 */
  dimensions: number
  /** 单个切片的目标长度 */
  chunkSize: number
  /** 相邻切片之间的重叠长度 */
  overlapSize: number
  /** 切片时使用的分隔符 */
  separator: string
  /** 最后更新时间 */
  updatedAt: string
}

export interface KnowledgeDocumentDto {
  /** 文档 ID */
  id: string
  /** 所属知识库 ID（跨库列表场景可能为空） */
  kbId?: string
  /** 原始文件名 */
  name: string
  /** MIME 类型 */
  mime: string
  /** 文件扩展名 */
  extension: string
  /** 人类可读的文件大小 */
  size: string
  /** 文件大小（字节） */
  sizeBytes: number
  /** 已生成的切片数量 */
  chunks: number
  /** 切片策略名称 */
  chunkStrategy: string
  /** 文档处理状态（排队 / 解析 / 切片 / 向量化 / 就绪 / 失败） */
  status: 'queued' | 'parsing' | 'chunking' | 'embedding' | 'ready' | 'failed'
  /** 预览转换状态（未转换 / 转换中 / 就绪 / 失败 / 不支持） */
  previewStatus: 'none' | 'converting' | 'ready' | 'failed' | 'unsupported'
  /** 处理进度（0-100 百分比） */
  progress: number
  /** 失败原因的人类可读描述 */
  error?: string
  /** 失败发生的处理阶段 */
  errorStage?: 'parse' | 'normalize' | 'chunk' | 'embedding' | 'index'
  /** 稳定错误码 */
  errorCode?: string
  /** 该错误是否可通过重试恢复 */
  errorRetryable?: boolean
  /** 附加元数据 */
  metadata?: Record<string, unknown>
  /** 最后更新时间 */
  updatedAt: string
}

export interface KnowledgeIngestJobDto {
  /** 作业 ID */
  id: string
  /** 关联的文档 ID */
  documentId?: string
  /** 关联的文档名称 */
  documentName?: string
  /** 关联文档的当前状态 */
  documentStatus?: string
  /** 作业类型（首次入库 / 重试 / 重建索引） */
  kind: 'ingest' | 'retry' | 'reindex'
  /** 作业状态（排队 / 执行中 / 成功 / 失败 / 已取消） */
  status: 'queued' | 'running' | 'succeeded' | 'failed' | 'cancelled'
  /** 当前处理阶段（解析 / 归一化 / 切片 / 向量化 / 入索引） */
  stage: 'parse' | 'normalize' | 'chunk' | 'embedding' | 'index'
  /** 已尝试次数 */
  attempt: number
  /** 最大尝试次数 */
  maxAttempts: number
  /** 下次自动重试的时间 */
  nextRetryAt?: string
  /** 稳定错误码 */
  errorCode?: string
  /** 错误描述 */
  errorMessage?: string
  /** 正在执行该作业的 worker 标识 */
  workerId?: string
  /** 作业执行租约到期时间（用于超时回收） */
  leaseExpiresAt?: string
  /** 创建时间 */
  createdAt: string
  /** 最后更新时间 */
  updatedAt: string
}

export interface KnowledgeUploadResponse {
  /** 上传后的文档记录 */
  document: KnowledgeDocumentDto
  /** 关联的入库处理作业 */
  job: KnowledgeIngestJobDto
}

export interface KnowledgeSearchChunk {
  /** 切片 ID */
  id: string
  /** 所属文档 ID */
  documentId: string
  /** 所属文档名称 */
  documentName: string
  /** 切片在文档中的序号 */
  chunkIndex: number
  /** 命中的文本片段 */
  snippet: string
  /** 切片在原文中的位置描述 */
  location: string
  /** 综合相关性得分 */
  score: number
  /** 向量检索得分 */
  vectorScore?: number
  /** 全文检索得分 */
  fulltextScore?: number
  /** 重排序阶段得分 */
  rerankScore?: number
  /** 切片元数据 */
  metadata: Record<string, unknown>
}

export interface KnowledgeSearchResponse {
  /** 命中的切片列表（按相关性排序） */
  chunks: KnowledgeSearchChunk[]
  /** 引用列表（用于结果溯源） */
  citations: Array<Record<string, unknown>>
  /** 由命中切片拼接成的上下文文本，可直接注入提示词 */
  context: string
  /** 命中总数 */
  total: number
  /** 本次检索是否应用了重排序 */
  rerankApplied: boolean
  /** 实际使用的重排序模型 */
  rerankModel?: string
  /** 检索过程中的警告信息 */
  warnings?: string[]
}

export interface KnowledgeStatsDto {
  /** 文档总数 */
  documents: number
  /** 已就绪的文档数量 */
  ready: number
  /** 处理失败的文档数量 */
  failed: number
  /** 处理中的文档数量 */
  processing: number
  /** 切片总数 */
  chunks: number
  /** 已完成向量化的切片数量 */
  embeddedChunks: number
  /** 向量化模型标识 */
  embeddingModel: string
  /** 向量维度 */
  embeddingDimension: number
}

export interface DocumentChunkDto {
  /** 切片 ID */
  id: string
  /** 所属文档 ID */
  documentId: string
  /** 所属文档名称 */
  documentName: string
  /** 切片在文档中的序号 */
  chunkIndex: number
  /** 切片文本片段 */
  snippet: string
  /** 切片 token 数量 */
  tokenCount?: number
  /** 向量化状态（待处理 / 就绪 / 失败） */
  embeddingStatus: 'pending' | 'ready' | 'failed'
  /** 切片元数据 */
  metadata: Record<string, unknown>
  /** 切片在原文中的位置描述 */
  location: string
}

export interface KnowledgePreviewDto {
  /** 文档 ID */
  documentId: string
  /** 预览类型（如分页文档、表格等） */
  previewKind: string
  /** 预览转换状态 */
  previewStatus: string
  /** 分页预览数据（文档类预览） */
  pages: unknown
  /** 工作表预览数据（表格类预览） */
  sheets: unknown
  /** 预览生成失败的原因 */
  error?: string
}

export type AgentMemoryMode = 'none' | 'conversation' | 'run'

export interface AgentKnowledgeConfig {
  /** 启用检索的知识库 ID 列表 */
  knowledgeBaseIds: string[]
  /** 单次检索返回的最大切片数 */
  topK: number
  /** 相关性得分阈值，低于该值的切片会被过滤 */
  scoreThreshold: number
  /** 检索模式（向量 / 关键词 / 混合） */
  retrievalMode: 'vector' | 'keyword' | 'hybrid'
}

export interface AgentMcpToolConfig {
  /** MCP Server ID */
  serverId: string
  /** 工具原始名称 */
  toolName: string
  /** 覆盖工具原生描述的自定义说明 */
  description?: string
  /** 调用工具时固定的参数模板 */
  parameters?: Record<string, unknown>
}

export interface AgentPluginMethodConfig {
  /** 插件 registry 条目 ID */
  entryId: string
  /** 插件方法 ID */
  methodId: string
  /** 覆盖方法原生描述的自定义说明 */
  description?: string
  /** 添加时固化的输入 Schema 快照 */
  inputSchema?: Record<string, unknown>
  /** 执行前注入的默认参数 */
  defaultArguments?: Record<string, unknown>
  /** 不暴露给模型的参数名 */
  hiddenArguments?: string[]
}

export interface AgentDefinitionDto {
  /** 系统提示词（Agent 的核心指令） */
  instructions: string
  /** 输入表达式，用于从上游上下文提取输入 */
  inputExpression?: string
  /** 使用的模型连接 ID */
  modelConnectionId: string
  /** 指定模型标识（覆盖连接的默认模型） */
  model?: string
  /** 采样温度 */
  temperature?: number
  /** 单次生成的最大 token 数 */
  maxTokens?: number
  /** 知识库检索配置 */
  knowledge?: AgentKnowledgeConfig
  /** 允许调用的 MCP 工具列表 */
  mcpTools: AgentMcpToolConfig[]
  /** 允许调用的插件方法列表 */
  pluginMethods: AgentPluginMethodConfig[]
  /** 挂载的已安装技能 */
  skills?: AgentSkillConfigDto[]
  /** 单次执行的最大步数 */
  maxSteps: number
  /** 执行超时时间（毫秒） */
  timeoutMs: number
  /** 输出结构校验 schema */
  outputSchema?: Record<string, unknown>
  /** 记忆配置 */
  memory: {
    /** 记忆模式（不记忆 / 按会话 / 按运行） */
    mode: AgentMemoryMode
  }
}

export interface AgentSkillConfigDto {
  installId: string
  versionId?: string
  contentHash?: string
  description?: string
}

export interface AgentDto {
  /** Agent ID */
  id: string
  /** Agent 名称 */
  name: string
  /** Agent 描述 */
  description: string
  /** Agent 定义配置 */
  config: AgentDefinitionDto
  /** 配置修订版本号（配置变更时递增） */
  revision: number
  /** Agent 状态 */
  status: string
  /** 创建时间 */
  createdAt: string
  /** 最后更新时间 */
  updatedAt: string
}

export interface AgentConversationDto {
  /** 会话 ID */
  id: string
  /** 所属 Agent ID */
  agentId: string
  /** Agent 名称快照（冗余展示用） */
  agentName?: string
  /** 会话创建时固定的 Agent 修订版本号 */
  revision: number
  /** 会话标题 */
  title: string
  /** 会话状态（active / archived 等） */
  status: string
  /** 会话中的消息数量 */
  messageCount: number
  /** 最近一条消息的摘要 */
  preview: string
  /** 最近一条消息的时间 */
  lastMessageAt?: string
  /** 创建时间 */
  createdAt: string
  /** 最后更新时间 */
  updatedAt: string
}

export interface AgentCitationDto {
  /** 引用记录 ID */
  id?: string
  /** 命中的知识库切片 ID */
  chunkId?: string
  /** 来源文档 ID */
  documentId: string
  /** 来源文档名称 */
  documentName: string
  /** 命中切片的序号 */
  chunkIndex?: number
  /** 命中内容在原文中的位置描述 */
  location?: string
  /** 相关性得分 */
  score?: number
  /** 允许携带的扩展字段 */
  [key: string]: unknown
}

export interface AgentMessageDto {
  /** 消息 ID */
  id: string
  /** 所属会话 ID */
  conversationId: string
  /** 关联的 invocation ID（助手消息的生成调用） */
  invocationId?: string | null
  /** 消息在会话中的序号 */
  seq: number
  /** 消息角色（用户 / 助手 / 系统） */
  role: 'user' | 'assistant' | 'system'
  /** 消息正文 */
  content: string
  /** 消息状态 */
  status: string
  /** 该消息引用的知识库来源 */
  citations: AgentCitationDto[]
  /** token 用量信息 */
  usage: Record<string, unknown>
  /** 生成失败时的错误对象 */
  error?: Record<string, unknown> | null
  /** 创建时间 */
  createdAt: string
  /** 最后更新时间 */
  updatedAt: string
}

export interface AgentInvocationDto {
  /** invocation ID */
  id: string
  /** 被调用的 Agent ID */
  agentId?: string | null
  /** 所属会话 ID */
  conversationId?: string | null
  /** 关联的工作流运行 ID（作为节点执行时） */
  runId?: string | null
  /** 关联的工作流节点 ID（作为节点执行时） */
  nodeId?: string | null
  /** 调用来源（对话 / 工作流节点 / 外部） */
  kind: 'chat' | 'workflow_node' | 'external'
  /** 调用状态 */
  status: string
  /** 调用时固定的 Agent 定义快照 */
  definitionSnapshot: AgentDefinitionDto
  /** 请求参数 */
  request: Record<string, unknown>
  /** 成功时的结果 */
  result?: Record<string, unknown> | null
  /** 失败时的错误对象 */
  error?: Record<string, unknown> | null
  /** 执行线程 ID（用于跨调用续接上下文） */
  threadId: string
  /** 中断后恢复所用的检查点 ID */
  resumeCheckpointId?: string | null
  /** 已尝试次数 */
  attempts: number
  /** 请求取消的时间 */
  cancelRequestedAt?: string
  /** 正在执行该调用的 worker 标识 */
  workerId?: string | null
  /** 执行租约到期时间（用于超时回收） */
  leaseExpiresAt?: string
  /** 开始执行时间 */
  startedAt?: string
  /** 结束时间 */
  finishedAt?: string
  /** 总耗时（毫秒） */
  durationMs?: number
  /** 创建时间 */
  createdAt: string
  /** 最后更新时间 */
  updatedAt: string
}

export interface AgentInvocationEventDto {
  /** 事件序号（用于排序与断点续传） */
  seq: number
  /** 事件类型 */
  type: string
  /** 所属 invocation ID */
  invocationId: string
  /** 事件发生时间 */
  at: string
  /** 事件负载内容 */
  payload: Record<string, unknown>
}

export interface AgentMessageAcceptedResponse {
  /** 会话 ID */
  conversationId: string
  /** 已落库的用户消息 ID */
  userMessageId: string
  /** 助手占位消息 ID（等待生成完成） */
  assistantMessageId: string
  /** 新建的 invocation ID */
  invocationId: string
  /** 受理状态 */
  status: string
  /** 事件流订阅地址 */
  events: string
  /** 会话当前的消息列表 */
  messages: AgentMessageDto[]
}

export interface SkillRuntimeInstallDto {
  /** 依赖安装声明 ID */
  id: string
  /** 受支持的安装器 */
  kind: 'uv'
  /** uv 工具包名 */
  package: string
  /** 安装后提供的二进制 */
  bins: string[]
  /** 可选的展示名称 */
  label?: string
}

export interface SkillRuntimeRequirementDto {
  /** 技能声明的本机二进制白名单 */
  bins: string[]
  /** 可由 Runner 安装的依赖 */
  installs: SkillRuntimeInstallDto[]
}

export interface SkillRuntimeStatusDto {
  /** 当前本机执行状态 */
  status:
    | 'prompt_only'
    | 'ready'
    | 'runner_offline'
    | 'missing_bin'
    | 'grant_required'
    | 'unsupported'
  /** Runner 能力中缺少的二进制 */
  missingBins: string[]
  /** Runner 是否在线 */
  runnerOnline: boolean
  /** 当前绑定的 Runner ID */
  runnerId?: string
  /** ready 状态下用于执行的本机授权 ID */
  grantId?: string
}

export interface SkillDto {
  /** Skill ID */
  id: string
  /** Skill 名称 */
  name: string
  /** 发布者 */
  publisher: string
  /** 简要说明 */
  summary: string
  /** Skill 类型 */
  type: string
  /** 可见性范围 */
  visibility: string
  /** 当前版本号 */
  version: string
  /** Skill 状态 */
  status: string
  /** owner/repo */
  source: string
  /** 技能 slug */
  slug: string
  /** 官方标识 */
  official: boolean
  /** 安装量 */
  installCount: number
  /** 仓库 Star */
  repoStars?: number
  /** 首次收录时间 */
  firstSeenAt?: string
  /** 许可证 */
  license?: string
  /** 内容哈希 */
  contentHash?: string
  /** 审计摘要 */
  audit: SkillAuditDto
  /** 技能声明的本机运行时依赖 */
  runtime?: SkillRuntimeRequirementDto
  /** 当前用户安装状态 */
  installed?: {
    installId: string
    enabled: boolean
    version: string
    updateAvailable?: boolean
  }
}

export interface SkillAuditFindingDto {
  code: string
  level: 'info' | 'warn' | 'fail'
  message: string
}

export interface SkillAuditDto {
  status: 'pass' | 'warn' | 'fail' | 'unknown'
  riskLevel: 'none' | 'low' | 'medium' | 'high' | 'critical'
  summary: string
  findings: SkillAuditFindingDto[]
  auditedAt?: string
}

export interface SkillFileDto {
  path: string
  size: number
  sha256: string
  text?: string
  binary?: boolean
}

export interface SkillCatalogPageDto {
  items: SkillDto[]
  total: number
  page: number
  pageSize: number
  facets?: {
    sources: Array<{
      value: string
      count: number
    }>
  }
}

export interface WebSkillDto {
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

export interface WebSkillCatalogPageDto {
  items: WebSkillDto[]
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

export interface SkillDetailDto extends SkillDto {
  sourceUrl?: string
  sourceSubdir?: string
  readme?: string
  files: SkillFileDto[]
  scripts: Array<Record<string, unknown>>
  versions: Array<{
    version: string
    commit: string
    contentHash: string
    createdAt: string
  }>
  audits: SkillAuditDto[]
  related: Array<{ id: string; name: string; summary: string }>
}

export interface SkillPreviewSkillDto {
  skillId: string
  slug: string
  name: string
  description: string
  version: string
  license: string
  path: string
  contentHash: string
  body: string
  type: string
  files: SkillFileDto[]
  scripts: Array<Record<string, unknown>>
  runtime?: SkillRuntimeRequirementDto
  audit: SkillAuditDto
}

export interface SkillImportPreviewDto {
  previewId: string
  source: string
  sourceUrl: string
  commit: string
  ref?: string
  sourceSubdir?: string
  expiresAt: string
  skills: SkillPreviewSkillDto[]
}

export interface SkillInstallPlanDto {
  planId: string
  expiresAt: string
  canInstall: boolean
  blockers: string[]
  skills: Array<{
    skillId: string
    name: string
    version: string
    contentHash: string
    auditStatus: string
    auditSummary: string
  }>
}

export interface SkillInstallDto {
  installId: string
  skillId: string
  name: string
  description: string
  source: string
  slug: string
  type: string
  version: string
  contentHash: string
  enabled: boolean
  audit: SkillAuditDto
  runtime?: SkillRuntimeRequirementDto
  runtimeStatus?: SkillRuntimeStatusDto
  mountCount: number
  installedAt: string
  updatedAt: string
}

export interface LocalRunnerCapabilitiesDto {
  /** Runner 版本 */
  version: string
  /** 操作系统 */
  os: string
  /** CPU 架构 */
  arch: string
  /** 当前 Runner 可执行的二进制 */
  bins: string[]
}

export interface LocalRunnerSummaryDto {
  /** Runner ID */
  runnerId: string
  /** 展示名称 */
  name: string
  /** 配对状态 */
  status: 'active' | 'revoked'
  /** 是否在心跳窗口内 */
  online: boolean
  /** 最近一次上报的能力 */
  capabilities: LocalRunnerCapabilitiesDto
  /** 最近心跳时间 */
  lastSeenAt?: string
  /** 配对时间 */
  createdAt: string
}

export interface LocalRunnerPairingCodeDto {
  /** 一次性配对码 */
  code: string
  /** 配对码过期时间 */
  expiresAt: string
}

export interface LocalRunnerPairResultDto {
  /** 配对后的 Runner ID */
  runnerId: string
  /** 仅配对时返回的 Runner token */
  token: string
}

export interface LocalRunnerHeartbeatResultDto extends LocalRunnerSummaryDto {}

export interface LocalRunnerJobDto {
  /** 任务 ID */
  id: string
  /** 任务类型 */
  kind: 'exec_bin' | 'install_runtime'
  /** 结构化任务参数 */
  payload: Record<string, unknown>
  /** 任务超时时间 */
  timeoutMs: number
  /** 任务过期时间 */
  expiresAt: string
}

export interface SkillMountDto {
  id: string
  installId: string
  skillName: string
  agentId: string
  agentName: string
  createdAt: string
}

export interface SkillUpdateCheckDto {
  previewId: string
  expiresAt: string
  commit: string
  currentVersion: string
  currentContentHash: string
  latestVersion: string
  latestContentHash: string
  changed: boolean
  audit: SkillAuditDto
  files: SkillFileDto[]
  changes: {
    addedFiles: string[]
    removedFiles: string[]
    addedFindings: SkillAuditFindingDto[]
    previousAuditStatus: string
    nextAuditStatus: string
  }
}

export interface McpServerDto {
  /** MCP Server ID */
  id: string
  /** Server 显示名称 */
  name: string
  /** Server 说明 */
  description?: string
  /** URL 友好的唯一标识 */
  slug: string
  /** 连接作用域 */
  scopeType?: string
  /** 服务端点地址 */
  endpoint: string
  /** 脱敏后的 endpoint 展示值 */
  endpointLabel?: string
  /** endpoint host */
  host?: string
  /** 传输协议（流式 HTTP / SSE / 标准输入输出） */
  transport: 'streamable-http' | 'sse' | 'stdio'
  /** 健康状态（健康 / 降级 / 离线 / 错误） */
  status: 'healthy' | 'degraded' | 'offline' | 'error'
  /** 是否启用 */
  enabled: boolean
  /** 缓存的工具数量 */
  tools: number
  /** 累计调用次数 */
  calls: number
  /** 最近探测延迟（毫秒） */
  latencyMs: number
  /** 凭据引用（secret:// 路径） */
  secretRef?: string
  /** 认证方式 */
  authType?: string
  /** 当前绑定的系统密钥 ID */
  managedKeyId?: string
  /** 当前凭据脱敏提示 */
  credentialMask?: string
  /** 是否已配置认证凭据 */
  hasCredential?: boolean
  /** 自定义请求头；值可以是 secret:// 引用 */
  headers?: Record<string, string>
  /** 允许调用的工具白名单 */
  allowlist: string[]
  /** 工具白名单（MCP 调用级） */
  toolAllowlist?: string[]
  /** 最近一次健康检查时间 */
  lastCheckedAt?: string
  /** 市场来源条目 ID */
  marketEntryId?: string
  /** 连接时使用的市场版本 */
  marketVersion?: string
  /** 连接来源（手动 / 官方注册表 / 精选目录） */
  installSource?: 'manual' | 'official_registry' | 'curated'
  /** 连接清单哈希 */
  manifestHash?: string
  /** 新建连接的开通状态 */
  provisioningStatus?: 'draft' | 'testing' | 'connected' | 'failed'
  /** 脱敏后的开通失败信息 */
  provisioningError?: Record<string, unknown>
  /** 最近一次工具同步时间 */
  lastSyncAt?: string
  /** 超时设置 */
  timeouts?: Record<string, unknown>
  /** 创建时间 */
  createdAt?: string
  /** 更新时间 */
  updatedAt?: string
}

export type McpManagedKeyAuthType = 'bearer' | 'api-key' | 'custom-header'
export type ManagedSecretCategory = 'mcp' | 'env'

export interface McpManagedKeyDto {
  /** 密钥 ID */
  id: string
  /** 密钥展示名称 */
  name: string
  /** 密钥分类 */
  category: ManagedSecretCategory
  /** 认证方式 */
  authType: McpManagedKeyAuthType
  /** 自定义 Header 名称 */
  headerName?: string
  /** ENV 变量名 */
  envKey?: string
  /** 用途说明 */
  description?: string
  /** 脱敏提示 */
  maskedHint: string
  /** 正在使用该密钥的 MCP 连接数量 */
  usedBy: number
  /** 创建时间 */
  createdAt: string
  /** 更新时间 */
  updatedAt: string
}

export type McpMarketTransport = 'streamable-http' | 'sse'
export type McpMarketAuthType = 'none' | 'bearer' | 'custom-header'
export type McpMarketRiskLevel = 'unknown' | 'low' | 'medium' | 'high'

export interface McpMarketToolPreviewDto {
  /** 工具原始名称 */
  name: string
  /** 工具展示名称 */
  title: string
  /** 工具说明 */
  description: string
}

export interface McpMarketTemplateDto {
  /** 预留 endpoint；用户私有端点为空 */
  endpoint?: string
  /** endpoint 展示名称 */
  endpointLabel?: string
  /** endpoint 输入提示 */
  endpointPlaceholder?: string
  /** 默认传输协议 */
  transport: McpMarketTransport
  /** 默认认证方式 */
  authType: McpMarketAuthType
  /** endpoint 是否包含敏感信息 */
  endpointIsSecret?: boolean
  /** 是否必须由用户提供 endpoint */
  requiresEndpoint?: boolean
}

export interface McpMarketRemoteDto {
  /** 远程 MCP 传输协议 */
  type: McpMarketTransport
  /** 远程 MCP endpoint */
  url: string
  /** 发布方声明的认证 Header */
  headers: Array<{
    name: string
    description?: string
    isRequired: boolean
    isSecret: boolean
  }>
}

export interface McpMarketVersionDto {
  /** 市场版本 */
  version: string
  /** 规范化清单哈希 */
  manifestHash: string
  /** 可连接远程配置 */
  remotes: McpMarketRemoteDto[]
  /** 仅用于展示的包元数据 */
  packages: unknown[]
  /** 上游发布时间 */
  publishedAt?: string
  /** 版本状态 */
  status: string
  /** 快照同步时间 */
  syncedAt: string
}

export interface McpMarketEntryDto {
  /** 市场公开 ID */
  id: string
  /** 数据库内部 ID */
  internalId: string
  /** 稳定市场 ID */
  publicId: string
  /** 官方 Registry reverse-DNS 名称 */
  sourceName?: string
  /** 市场来源 */
  source: {
    kind: 'official_registry' | 'curated'
    name: string
  }
  /** URL 友好的连接 slug */
  slug: string
  /** 内部名称 */
  name: string
  /** 展示名称 */
  title: string
  /** 条目说明 */
  description: string
  /** 发布方 */
  publisher: string
  /** 发布方命名空间是否已验证 */
  publisherVerified: boolean
  /** 是否官方精选 */
  official: boolean
  /** 是否推荐 */
  featured: boolean
  /** 图标地址 */
  iconUrl: string
  /** 官网 */
  websiteUrl: string
  /** 源码仓库 */
  repositoryUrl: string
  /** 分类 */
  categories: string[]
  /** 可用远程传输协议 */
  transportKinds: McpMarketTransport[]
  /** 认证方式 */
  authKinds: McpMarketAuthType[]
  /** 工具预览；空数组表示连接后读取 */
  toolPreview: McpMarketToolPreviewDto[]
  /** 风险等级 */
  riskLevel: McpMarketRiskLevel
  /** 最新版本 */
  latestVersion: string
  /** 条目状态 */
  status: string
  /** 最新版本清单哈希 */
  manifestHash: string
  /** 精选连接模板 */
  template?: McpMarketTemplateDto
  /** 收录时间 */
  createdAt: string
  /** 更新时间 */
  updatedAt: string
}

export interface McpMarketDetailDto extends McpMarketEntryDto {
  /** 最近同步的版本历史 */
  versions: McpMarketVersionDto[]
}

export interface McpMarketFacetValue {
  /** 筛选值 */
  value: string
  /** 匹配条目数 */
  count: number
}

export interface McpMarketFacetsDto {
  /** 来源 facets */
  sources: McpMarketFacetValue[]
  /** 分类 facets */
  categories: McpMarketFacetValue[]
  /** 认证 facets */
  auth: McpMarketFacetValue[]
  /** transport facets */
  transports: McpMarketFacetValue[]
}

export interface McpMarketPageDto {
  /** 当前页条目 */
  items: McpMarketEntryDto[]
  /** 当前页号 */
  page: number
  /** 每页条数 */
  pageSize: number
  /** 匹配总数 */
  total: number
  /** 市场筛选 facets */
  facets: McpMarketFacetsDto
}

export interface McpConnectPlanDto {
  /** 一次性连接计划 ID */
  planId: string
  /** 幂等键 */
  idempotencyKey?: string
  /** 计划过期时间 */
  expiresAt?: string
  /** 连接前确认信息 */
  preview: {
    name: string
    slug: string
    transport: McpMarketTransport
    endpointLabel: string
    host: string
    authType: McpMarketAuthType
    riskLevel: McpMarketRiskLevel
    toolPreview: McpMarketToolPreviewDto[]
    requiresConfirmation: boolean
  }
}

export interface McpProvisionResultDto {
  /** 新建连接；默认仍处于停用状态 */
  connection: McpServerDto
  /** 初始化、工具发现与 schema 保存结果 */
  test:
    | {
        ok: true
        latencyMs: number
        protocolVersion?: string
        toolCount: number
        schemaChanges: {
          added: number
          updated: number
          disappeared: number
        }
      }
    | {
        ok: false
        phase: 'address' | 'connect' | 'initialize' | 'tools' | 'schema'
        error: {
          code: string
          message: string
          phase: string
        }
      }
}

export interface McpToolDto {
  /** 工具 ID */
  id: string
  /** 工具原始名称 */
  name: string
  /** 工具展示名称 */
  title: string
  /** 工具用途描述 */
  description: string
  /** 是否只读（无副作用） */
  readOnly: boolean
  /** 是否具有破坏性 */
  destructive: boolean
  /** 累计调用次数 */
  calls: number
  /** 平均调用延迟（毫秒） */
  latencyMs: number
  /** 工具参数 schema */
  schema: Record<string, unknown>
  /** schema 内容哈希（用于检测工具定义变更） */
  schemaHash: string
  /** 是否启用 */
  enabled: boolean
}

export interface McpCallResponse {
  /** 工具返回的原始结果 */
  result: unknown
  /** 工具返回的结构化内容 */
  structuredContent?: unknown
  /** 工具是否报告了错误 */
  isError: boolean
  /** 调用的用量信息 */
  usage: Record<string, unknown>
  /** 调用耗时（毫秒） */
  durationMs: number
}

export interface TemplateVersionDto {
  /** 模板版本 ID */
  id: string
  /** 版本号 */
  version: string
  /** 版本发布时间 */
  createdAt: string
  /** 工作流定义的 schema 版本 */
  schemaVersion: string
  /** 版本变更说明 */
  changelog: string
  /** 该版本依赖的插件列表 */
  requiredPlugins: unknown[]
  /** 该版本依赖的模型列表 */
  requiredModels: unknown[]
  /** 该版本依赖的密钥列表 */
  requiredSecrets: unknown[]
  /** 该版本依赖的知识库列表 */
  requiredKnowledge: unknown[]
  /** 该版本依赖的节点类型列表 */
  nodeDependencies: Array<{
    /** 节点类型标识 */
    type: string
    /** 节点版本 */
    version: string
    /** 节点显示名称 */
    displayName: string
    /** 节点来源的插件 ID */
    pluginId?: string
  }>
  /** 该版本的工作流定义快照 */
  definition: WorkflowDefinition
  /** 画布预览图数据 */
  previewGraph: Record<string, unknown>
  /** 版本清单 */
  manifest: Record<string, unknown>
}

export interface TemplateDto {
  /** 模板 ID */
  id: string
  /** 模板名称 */
  name: string
  /** 作者 */
  author: string
  /** 模板描述 */
  description: string
  /** 模板分类 */
  category: string
  /** 标签列表 */
  tags: string[]
  /** 许可证类型 */
  license: string
  /** 可见性范围 */
  visibility: string
  /** 累计安装次数 */
  installs: number
  /** 是否精选推荐 */
  featured: boolean
  /** 图标标识 */
  icon: string
  /** 主题强调色 */
  accent: string
  /** 最后更新时间 */
  updatedAt: string
  /** 最新版本号 */
  latestVersion: string
  /** 历史版本列表 */
  versions: TemplateVersionDto[]
  /** 最新版本的工作流定义 */
  definition: WorkflowDefinition
  /** 画布预览图数据 */
  previewGraph: Record<string, unknown>
  /** 使用示例 */
  examples: Record<string, unknown>
}

export interface TemplateClonePlanDto {
  /** 克隆计划 ID（执行克隆时需携带） */
  planId: string
  /** 来源模板 ID */
  templateId: string
  /** 目标模板版本号 */
  version: string
  /** 克隆生成的新工作流名称 */
  targetName: string
  /** 克隆将引入的依赖列表 */
  dependencies: Array<Record<string, unknown>>
  /** 当前 workspace 缺失的依赖列表 */
  missingDependencies: Array<Record<string, unknown>>
  /** 非阻断的警告信息 */
  warnings: string[]
  /** 无法执行克隆的阻断原因 */
  blockingReasons: string[]
  /** 是否会自动安装依赖（固定为 false，需人工确认） */
  willAutoInstall: false
  /** 是否会写入密钥（固定为 false，需人工配置） */
  willWriteSecrets: false
  /** 是否可以执行克隆 */
  canClone: boolean
  /** 计划过期时间 */
  expiresAt: string
}

export interface RegistryVersionDto {
  /** 版本号 */
  version: string
  /** 版本发布时间 */
  releasedAt: string
  /** 兼容性说明 */
  compatibility: string
  /** 所需引擎版本 */
  engine: string
  /** 定义 schema 版本 */
  schemaVersion: string
  /** 包大小（人类可读） */
  size: string
  /** 是否已废弃 */
  deprecated: boolean
  /** 版本变更日志 */
  changelog: string
  /** 依赖的其他插件列表 */
  dependencies: Array<{
    /** 依赖插件 ID */
    id: string
    /** 依赖插件名称 */
    name: string
    /** 依赖插件版本 */
    version: string
  }>
  /** 包完整性校验信息 */
  verification: {
    /** 校验和状态（一致 / 缺失 / 不匹配） */
    checksum: 'ok' | 'missing' | 'mismatch'
    /** 签名状态（已验证 / 缺失 / 无效） */
    signature: 'verified' | 'missing' | 'invalid'
    /** 许可证类型 */
    license: string
    /** 许可证是否被策略阻止 */
    licenseBlocked: boolean
  }
  /** 版本清单 */
  manifest: Record<string, unknown>
  /** 包校验和 */
  checksum: string
  /** 包签名值 */
  signature?: string
  /** 许可证类型 */
  license: string
}

export interface RegistryEntryDto {
  /** registry 条目 ID */
  id: string
  /** 插件名称 */
  name: string
  /** 发布者 */
  publisher: string
  /** 简要说明 */
  summary: string
  /** 详细描述 */
  description: string
  /** 插件类别（工具 / 工具包 / 模型 / 数据源 / 触发器 / 节点包） */
  kind: PluginKindDto
  /** 最新版本号 */
  latestVersion: string
  /** 图标标识 */
  icon: string
  /** 主题强调色 */
  accent: string
  /** 插件市场分类 */
  category?: string
  /** 可见性范围 */
  visibility?: string
  /** 是否通过官方认证 */
  verified: boolean
  /** 累计安装次数 */
  installs: number
  /** 最后更新时间 */
  updatedAt: string
  /** 插件能力标签列表 */
  capabilities: string[]
  /** 插件所需的权限列表 */
  permissions: PluginPermissionDto[]
  /** 插件所需的凭据列表 */
  credentials: PluginCredentialDto[]
  /** 插件提供的工具列表 */
  tools: Array<{
    /** 工具名称 */
    name: string
    /** 工具描述 */
    description: string
    /** 工具对应的节点类型 */
    nodeType?: string
  }>
  /** 可独立添加的插件方法 */
  methods: PluginMethodDescriptorDto[]
  /** 附加元数据 */
  metadata?: Record<string, unknown>
  /** 全部可用版本列表 */
  versions: RegistryVersionDto[]
  /** 当前 workspace 的安装信息（未安装时不存在） */
  install?: {
    /** 安装 ID */
    installId: string
    /** 已安装的版本号 */
    version: string
    /** 是否启用 */
    enabled: boolean
    /** 安装状态 */
    status: string
  }
}

export interface PluginImportResultDto {
  /** created 表示新增版本，unchanged 表示相同 checksum 已存在 */
  status: 'created' | 'unchanged'
  /** 导入后的插件条目 */
  entry: RegistryEntryDto
  /** 导入或命中的不可变版本 */
  version: RegistryVersionDto
}

export type PluginMethodCredentialState =
  | 'not_installed'
  | 'missing'
  | 'ready'

export interface PluginMethodDescriptorDto {
  /** 插件 registry 条目 ID */
  pluginEntryId: string
  /** 插件显示名称 */
  pluginName: string
  /** 当前 workspace 安装 ID */
  installId?: string
  /** 方法 ID */
  methodId: string
  /** 方法显示名称 */
  name: string
  /** 方法说明 */
  description: string
  /** 工作流节点类型 */
  nodeType: string
  /** 参数 JSON Schema */
  inputSchema: Record<string, unknown>
  /** 输出 JSON Schema */
  outputSchema: Record<string, unknown>
  /** 只读、危险和开放网络注解 */
  annotations: {
    readOnly: boolean
    destructive: boolean
    idempotent: boolean
    openWorld: boolean
  }
  /** 凭据状态 */
  credentialState: PluginMethodCredentialState
  /** 运行时协议 */
  protocol: 'http' | 'mcp' | 'transform' | 'unavailable'
  /** 当前是否可以添加并执行 */
  available: boolean
}

export type PluginKindDto =
  | 'tool'
  | 'toolkit'
  | 'model'
  | 'datasource'
  | 'trigger'
  | 'node-pack'

export type PluginCredentialDto = {
  /** 凭据键名 */
  key: string
  /** 凭据显示名称 */
  label?: string
  /** 认证类型（API Key / OAuth / Bearer） */
  authType: 'api-key' | 'oauth' | 'bearer'
  /** 凭据状态（缺失 / 已配置 / 即将过期） */
  state: 'missing' | 'configured' | 'expiring'
  /** 脱敏后的凭据预览 */
  masked?: string
  /** 凭据过期时间 */
  expiresAt?: string
  /** 上次验证通过时间 */
  verifiedAt?: string
  /** 是否必需 */
  required: boolean
  /** Dify 凭据控件类型 */
  type?: 'secret-input' | 'select' | 'text-input' | string
  /** 下拉选项 */
  options?: Array<{ label: string; value: string }>
  /** 默认值 */
  default?: string
  /** 输入提示 */
  placeholder?: string
  /** 字段说明 */
  help?: string
}

export type PluginPermissionDto = {
  /** 权限分组（网络 / 文件 / 密钥 / MCP / 代码 / 资源） */
  group: 'network' | 'files' | 'secrets' | 'mcp' | 'code' | 'resources'
  /** 权限显示名称 */
  label: string
  /** 权限值列表（如具体域名或路径） */
  values: string[]
  /** 是否高风险权限 */
  highRisk: boolean
}

export interface PluginInstallDto {
  /** 安装 ID */
  installId: string
  /** registry 条目 ID */
  entryId: string
  /** 插件名称 */
  name: string
  /** 已安装版本号 */
  version: string
  /** 升级 / 回滚前的版本号 */
  previousVersion?: string
  /** 安装状态 */
  status: string
  /** 是否启用 */
  enabled: boolean
  /** 凭据配置列表 */
  credentials: PluginCredentialDto[]
  /** 已授权的权限快照 */
  permissions: Record<string, unknown>
  /** 受该安装影响的工作流列表 */
  affectedWorkflows: unknown[]
  /** 安装时间 */
  installedAt: string
  /** 最后更新时间 */
  updatedAt: string
}

export interface PluginInstallPlanDto extends Record<string, unknown> {
  /** 计划 ID（执行安装时需携带） */
  planId: string
  /** 计划动作（安装 / 升级 / 回滚） */
  action: 'install' | 'upgrade' | 'rollback'
  /** registry 条目 ID */
  entryId: string
  /** 已有安装的 ID（升级 / 回滚时存在） */
  installId?: string
  /** 当前版本（尚未安装时为 null） */
  fromVersion: string | null
  /** 目标版本号 */
  toVersion: string
  /** 受影响的工作流 ID 列表 */
  affectedWorkflowIds: string[]
  /** 依赖解析结果列表 */
  dependencies: Array<{
    /** 依赖条目 ID */
    id: string
    /** 依赖名称 */
    name: string
    /** 依赖版本 */
    version: string
    /** 解析状态（可用 / 缺失 / 冲突） */
    state: 'available' | 'missing' | 'conflict'
    /** 完整依赖链描述 */
    chain?: string
  }>
  /** 所需权限列表 */
  permissions: PluginPermissionDto[]
  /** 所需凭据列表 */
  credentials: PluginCredentialDto[]
  /** 包完整性校验信息 */
  verification: {
    /** 校验和状态（一致 / 缺失 / 不匹配） */
    checksum: 'ok' | 'missing' | 'mismatch'
    /** 签名状态（已验证 / 缺失 / 无效） */
    signature: 'verified' | 'missing' | 'invalid'
    /** 许可证类型 */
    license: string
    /** 许可证是否被策略阻止 */
    licenseBlocked: boolean
  }
  /** 目标版本是否已废弃 */
  deprecated: boolean
  /** 无法执行安装的阻断原因 */
  blockers: string[]
  /** 非阻断的警告信息 */
  warnings: string[]
  /** 是否高风险操作（需二次确认） */
  highRisk: boolean
  /** 执行安装时必须携带的幂等键 */
  idempotencyKey: string
  /** 计划过期时间 */
  expiresAt: string
  /** 是否可以执行安装 */
  canInstall: boolean
}

export interface PluginAuditDto {
  /** 审计事件 ID */
  id: string
  /** 关联的安装 ID */
  installId?: string
  /** 关联的 registry 条目 ID */
  entryId: string
  /** 审计动作类型（安装 / 升级 / 启停等） */
  action: string
  /** 操作者标识 */
  actor: string
  /** 事件发生时间 */
  at: string
  /** 附加信息 */
  metadata: Record<string, unknown>
}

/**
 * 查询当前 workspace 的工作流卡片。
 *
 * @returns 真实工作流列表。
 */
export function listWorkflows() {
  return apiGet<WorkflowCard[]>('/api/workflows')
}

/**
 * 查询单个工作流草稿。
 *
 * @param workflowId 外部工作流 ID。
 * @returns 工作流草稿。
 */
export function getWorkflow(workflowId: string) {
  return apiGet<WorkflowDraft>(`/api/workflows/${workflowId}`)
}

/**
 * 创建空白工作流。
 *
 * @param input 名称与描述。
 * @returns 新草稿。
 */
export function createWorkflow(input: { name: string; description?: string }) {
  return apiPost<WorkflowDraft>('/api/workflows', input)
}

/**
 * 更新工作流元数据。
 *
 * @param workflowId 外部工作流 ID。
 * @param input 名称、描述、标签或定义。
 * @returns 更新后的草稿。
 */
export function updateWorkflow(
  workflowId: string,
  input: {
    name?: string
    description?: string
    tags?: string[]
    definition?: WorkflowDefinition
    revision?: number
  },
) {
  return apiPatch<WorkflowDraft>(`/api/workflows/${workflowId}`, input)
}

/**
 * 归档工作流。
 *
 * @param workflowId 外部工作流 ID。
 * @returns 归档确认。
 */
export function archiveWorkflow(workflowId: string) {
  return apiDelete<{ archived: true }>(`/api/workflows/${workflowId}`)
}

/**
 * 复制工作流为新的草稿。
 *
 * @param workflowId 源工作流 ID。
 * @returns 新草稿。
 */
export function duplicateWorkflow(workflowId: string) {
  return apiPost<WorkflowDraft>(`/api/workflows/${workflowId}/duplicate`)
}

/**
 * 查询固定发布版本。
 *
 * @param workflowId 外部工作流 ID。
 * @returns 版本列表。
 */
export function listWorkflowVersions(workflowId: string) {
  return apiGet<WorkflowVersion[]>(`/api/workflows/${workflowId}/versions`)
}

/**
 * 查询指定发布版本。
 *
 * @param workflowId 外部工作流 ID。
 * @param versionId 外部版本 ID。
 * @returns 固定版本快照。
 */
export function getWorkflowVersion(workflowId: string, versionId: string) {
  return apiGet<WorkflowVersion>(
    `/api/workflows/${workflowId}/versions/${versionId}`,
  )
}

/**
 * 查询固定版本的依赖就绪状态。
 *
 * @param workflowId 外部工作流 ID。
 * @param versionId 外部版本 ID。
 * @returns 阻断项、警告和检查计数。
 */
export function getWorkflowReadiness(workflowId: string, versionId: string) {
  return apiGet<ReadinessResponse>(
    `/api/workflows/${workflowId}/versions/${versionId}/readiness`,
  )
}

/**
 * 创建固定发布版本的真实试运行。
 *
 * @param workflowId 外部工作流 ID。
 * @param input 版本、触发与输入。
 * @returns 入队运行摘要。
 */
export function createProductionRun(
  workflowId: string,
  input: {
    workflowVersionId: string
    trigger: 'manual_trial' | 'api' | 'mcp' | 'webhook' | 'schedule' | 'event'
    input: Record<string, unknown>
    options?: { timeoutMs?: number }
  },
  idempotencyKey?: string,
) {
  return apiPost<RunCreatedResponse>(
    `/api/workflows/${workflowId}/runs`,
    input,
    idempotencyKey ? { 'Idempotency-Key': idempotencyKey } : undefined,
  )
}

/**
 * 查询运行列表。
 *
 * @param query 工作流、版本、状态、类型、触发和关键词。
 * @returns 运行记录。
 */
export function listRuns(query?: {
  workflowId?: string
  versionId?: string
  status?: string
  kind?: string
  trigger?: string
  search?: string
  limit?: number
}) {
  return apiGet<RunRecord[]>('/api/runs', query)
}

/**
 * 查询单次运行详情。
 *
 * @param runId 外部运行 ID。
 * @returns 运行记录。
 */
export function getRun(runId: string) {
  return apiGet<RunRecord>(`/api/runs/${runId}`)
}

/**
 * 分页查询运行事件。
 *
 * @param runId 外部运行 ID。
 * @param afterSeq 起始序号。
 * @param limit 最大条数。
 * @returns 已落库事件。
 */
export function listRunEvents(runId: string, afterSeq = 0, limit = 1000) {
  return apiGet<RunEvent[]>(`/api/runs/${runId}/events/page`, {
    after: afterSeq,
    limit,
  })
}

/**
 * 请求取消运行。
 *
 * @param runId 外部运行 ID。
 * @returns 最新运行状态。
 */
export function cancelRun(runId: string) {
  return apiPost<{ runId: string; status: RunRecord['status'] }>(
    `/api/runs/${runId}/cancel`,
  )
}

/**
 * 使用原定义快照和输入创建重放运行。
 *
 * @param runId 原运行 ID。
 * @returns 新运行摘要。
 */
export function replayRun(runId: string) {
  return apiPost<RunCreatedResponse>(`/api/runs/${runId}/replay`)
}

/**
 * 查询模型连接目录。
 *
 * @returns 模型连接列表。
 */
export function listModelConnections() {
  return apiGet<ModelConnectionDto[]>('/api/model-connections/model_setting')
}

/**
 * 创建模型连接。
 *
 * @param input 连接配置、API Key 或 secret_ref。
 * @returns 新连接。
 */
export function createModelConnection(input: {
  name: string
  provider: string
  baseUrl?: string | null
  defaultModel: string
  contextWindow: number
  secretRef?: string
  apiKey?: string
  fallbackOrder?: string[]
}) {
  return apiPost<ModelConnectionDto>(
    '/api/model-connections/model_setting',
    input,
  )
}

/**
 * 更新模型连接。
 *
 * @param selector Provider 与可选模型连接 ID。
 * @param input 修改字段。
 * @returns 更新后的连接。
 */
export function updateModelConnection(
  selector: ModelConnectionSelector,
  input: Partial<{
    name: string
    provider: string
    baseUrl: string | null
    defaultModel: string
    contextWindow: number
    fallbackOrder: string[]
    isDefault: boolean
    enabled: boolean
    secretRef: string
    apiKey: string
    clearApiKey: boolean
  }>,
) {
  return apiPatch<ModelConnectionDto>(
    modelSettingPath(selector),
    input,
  )
}

/**
 * 读取单个模型连接保存的 API Key，仅供编辑表单回显。
 *
 * @param selector Provider 与可选模型连接 ID。
 * @returns 已保存的 API Key 明文；未保存时为空。
 */
export function revealModelConnectionApiKey(selector: ModelConnectionSelector) {
  return apiGet<{ apiKey: string | null }>(
    '/api/model-connections/model_setting/api-key',
    {
      provider: selector.provider,
      ...(selector.id ? { id: selector.id } : {}),
    },
  )
}

/**
 * 删除模型连接。
 *
 * @param selector Provider 与可选模型连接 ID。
 * @returns 删除确认。
 */
export function deleteModelConnection(selector: ModelConnectionSelector) {
  return apiDelete<{ deleted: true }>(modelSettingPath(selector))
}

/**
 * 测试模型连接。
 *
 * @param selector Provider 与可选模型连接 ID。
 * @returns 延迟、模型和错误。
 */
export function testModelConnection(selector: ModelConnectionSelector) {
  return apiPost<ModelTestResponse>(
    '/api/model-connections/model_setting/test',
    selector,
  )
}

/**
 * 从供应商拉取可用模型列表。
 *
 * @param input Provider、可选连接 ID、Base URL 与 API Key。
 * @returns 模型标识列表。
 */
export function discoverModelConnection(input: {
  provider: string
  id?: string
  baseUrl?: string | null
  apiKey?: string
}) {
  return apiPost<{ models: string[] }>(
    '/api/model-connections/model_setting/discover-models',
    input,
  )
}

/**
 * 构造固定模型设置资源地址。
 *
 * @param selector Provider 与可选模型连接 ID。
 * @returns 带查询选择器的 API 路径。
 */
function modelSettingPath(selector: ModelConnectionSelector) {
  return `/api/model-connections/model_setting?${new URLSearchParams({
    provider: selector.provider,
    ...(selector.id ? { id: selector.id } : {}),
  })}`
}

/**
 * 查询知识库列表。
 *
 * @returns 知识库统计。
 */
export function listKnowledgeBases(query?: {
  search?: string
  status?: string
}) {
  return apiGet<KnowledgeBaseDto[]>('/api/knowledge-bases', query)
}

/**
 * 创建知识库。
 *
 * @param input 名称、描述和 embedding 配置。
 * @returns 新知识库。
 */
export function createKnowledgeBase(input: {
  name: string
  description?: string
  embeddingProvider?: string
  embeddingModel?: string
  embeddingDimension?: number
}) {
  return apiPost<KnowledgeBaseDto>('/api/knowledge-bases', input)
}

/**
 * 查询单个知识库。
 *
 * @param knowledgeBaseId 知识库 ID。
 * @returns 知识库统计。
 */
export function getKnowledgeBase(knowledgeBaseId: string) {
  return apiGet<KnowledgeBaseDto>(`/api/knowledge-bases/${knowledgeBaseId}`)
}

/**
 * 更新知识库名称或描述。
 *
 * @param knowledgeBaseId 知识库 ID。
 * @param input 修改字段。
 * @returns 更新后的知识库。
 */
export function updateKnowledgeBase(
  knowledgeBaseId: string,
  input: {
    name?: string
    description?: string
    chunkSize?: number
    overlapSize?: number
    separator?: string
  },
) {
  return apiPatch<KnowledgeBaseDto>(`/api/knowledge-bases/${knowledgeBaseId}`, input)
}

/**
 * 删除知识库。
 *
 * @param knowledgeBaseId 知识库 ID。
 * @returns 删除确认。
 */
export function deleteKnowledgeBase(knowledgeBaseId: string) {
  return apiDelete<{ deleted: true }>(`/api/knowledge-bases/${knowledgeBaseId}`)
}

/**
 * 查询知识库文档。
 *
 * @param knowledgeBaseId 知识库 ID。
 * @returns 文档列表。
 */
export function listKnowledgeDocuments(knowledgeBaseId: string) {
  return apiGet<KnowledgeDocumentDto[]>(
    `/api/knowledge-bases/${knowledgeBaseId}/documents`,
  )
}

/**
 * 上传文档到知识库。
 *
 * @param knowledgeBaseId 知识库 ID。
 * @param file 待上传文件。
 * @returns 上传后文档记录。
 */
export function uploadKnowledgeDocument(knowledgeBaseId: string, file: File) {
  const formData = new FormData()
  formData.append('file', file)
  return apiUpload<KnowledgeUploadResponse>(
    `/api/knowledge-bases/${knowledgeBaseId}/documents`,
    formData,
  )
}

/**
 * 查询单个文档详情。
 *
 * @param documentId 文档 ID。
 * @returns 文档详情。
 */
export function getKnowledgeDocument(documentId: string) {
  return apiGet<KnowledgeDocumentDto>(`/api/documents/${documentId}`)
}

/**
 * 删除文档及其切片。
 *
 * @param documentId 文档 ID。
 * @returns 删除确认。
 */
export function deleteKnowledgeDocument(documentId: string) {
  return apiDelete<{ deleted: true }>(`/api/documents/${documentId}`)
}

/**
 * 重试失败阶段的文档 ingest。
 *
 * @param documentId 文档 ID。
 * @returns ingest 状态。
 */
export function retryKnowledgeDocument(documentId: string) {
  return apiPost<KnowledgeIngestJobDto>(`/api/documents/${documentId}/retry`)
}

/**
 * 重建文档索引。
 *
 * @param documentId 文档 ID。
 * @returns 重建任务状态。
 */
export function reindexKnowledgeDocument(documentId: string) {
  return apiPost<KnowledgeIngestJobDto>(`/api/documents/${documentId}/reindex`)
}

/**
 * 查询知识库入库作业详情。
 *
 * @param jobId 外部作业 ID。
 * @returns 作业状态、阶段和稳定错误。
 */
export function getKnowledgeIngestJob(jobId: string) {
  return apiGet<KnowledgeIngestJobDto>(`/api/knowledge-ingest-jobs/${jobId}`)
}

/**
 * 取消尚未完成的知识库入库作业。
 *
 * @param jobId 外部作业 ID。
 * @returns 最新作业状态。
 */
export function cancelKnowledgeIngestJob(jobId: string) {
  return apiPost<KnowledgeIngestJobDto>(
    `/api/knowledge-ingest-jobs/${jobId}/cancel`,
  )
}

/**
 * 执行知识库混合检索。
 *
 * @param knowledgeBaseId 知识库 ID。
 * @param input 查询和检索参数。
 * @returns 切片、引用和上下文。
 */
export function searchKnowledge(
  knowledgeBaseId: string,
  input: {
    query: string
    topK?: number
    scoreThreshold?: number
    retrievalMode?: 'vector' | 'keyword' | 'hybrid'
    rerank?: { enabled: boolean }
  },
) {
  return apiPost<KnowledgeSearchResponse>(
    `/api/knowledge-bases/${knowledgeBaseId}/search`,
    input,
  )
}

/**
 * 查询文档切片。
 *
 * @param documentId 文档 ID。
 * @returns chunk 列表。
 */
export function listDocumentChunks(documentId: string) {
  return apiGet<DocumentChunkDto[]>(`/api/documents/${documentId}/chunks`)
}

/**
 * 查询知识库聚合统计。
 *
 * @param knowledgeBaseId 知识库 ID。
 * @returns 文档、切片和失败状态统计。
 */
export function getKnowledgeStats(knowledgeBaseId: string) {
  return apiGet<KnowledgeStatsDto>(`/api/knowledge-bases/${knowledgeBaseId}/stats`)
}

/**
 * 查询文档预览描述。
 *
 * @param documentId 文档 ID。
 * @returns 预览状态、页和工作表元数据。
 */
export function getKnowledgePreview(documentId: string) {
  return apiGet<KnowledgePreviewDto>(`/api/documents/${documentId}/preview`)
}

/**
 * 获取文档原始附件，用于原件预览。
 *
 * @param documentId 文档 ID。
 * @returns 原始文件 Blob。
 */
export function getKnowledgeSource(documentId: string) {
  return apiGetBlob(`/api/documents/${documentId}/source`)
}

/**
 * 分页查询技能市场目录。
 *
 * @param query 搜索、筛选、排序与分页。
 * @returns 当前页技能。
 */
export function listSkills(query: {
  q?: string
  type?: string
  source?: string
  visibility?: string
  official?: boolean
  audit?: string
  sort?: 'name' | 'installs' | 'updated'
  page?: number
  pageSize?: number
} = {}) {
  return apiGet<SkillCatalogPageDto>('/api/skills', {
    ...query,
    official: query.official ? '1' : undefined,
  })
}

/**
 * 查询 skills.sh 网页技能目录。
 *
 * @param query 搜索、分类、来源与分页。
 * @returns 网页技能卡片与筛选分面。
 */
export function listWebSkills(query: {
  q?: string
  category?: string
  source?: string
  page?: number
  pageSize?: number
} = {}) {
  return apiGet<WebSkillCatalogPageDto>('/api/skills/web', query)
}

/**
 * 查询技能详情。
 *
 * @param id owner/repo/slug。
 * @returns 文件、审计与版本历史。
 */
export function getSkillDetail(id: string) {
  return apiGet<SkillDetailDto>('/api/skills/detail', { id })
}

/**
 * 从当前用户的技能目录删除技能；已安装时先卸载。
 *
 * @param id owner/repo/slug。
 * @returns 删除确认。
 */
export function deleteCatalogSkill(id: string) {
  return apiDelete<{ deleted: true }>(`/api/skills/${encodeURIComponent(id)}`)
}

/**
 * 预览 GitHub 或 skills.sh 来源。
 *
 * @param input 来源与可选 ref。
 * @returns 仓库内可导入技能。
 */
export function previewSkillImport(input: {
  sourceUrl: string
  ref?: string
}) {
  return apiPost<SkillImportPreviewDto>('/api/skill-imports/preview', input)
}

/**
 * 预览本地技能压缩包。
 *
 * @param file 包含 SKILL.md 的 ZIP 包。
 * @returns 可安装的技能预览。
 */
export function previewLocalSkillImport(file: File) {
  const formData = new FormData()
  formData.append('file', file)
  return apiUpload<SkillImportPreviewDto>('/api/skill-imports/local', formData)
}

/**
 * 基于预览创建安装计划。
 *
 * @param input 预览与选中技能。
 * @returns 待确认计划。
 */
export function createSkillInstallPlan(input: {
  previewId: string
  skillIds: string[]
}) {
  return apiPost<SkillInstallPlanDto>('/api/skill-install-plans', input)
}

/**
 * 执行技能安装计划。
 *
 * @param input 计划、幂等键与高风险确认。
 * @returns 新安装记录。
 */
export function installSkills(input: {
  planId: string
  idempotencyKey?: string
  highRiskConfirmed?: boolean
  confirmationReason?: string
}) {
  return apiPost<SkillInstallDto[]>('/api/skill-installs', input)
}

/**
 * 查询已安装技能。
 *
 * @returns 当前用户安装记录。
 */
export function listSkillInstalls() {
  return apiGet<SkillInstallDto[]>('/api/skill-installs')
}

/**
 * 查询当前用户配对的本机 Runner。
 *
 * @returns Runner 摘要；尚未配对时为空。
 */
export function getLocalRunnerCurrent() {
  return apiGet<LocalRunnerSummaryDto | undefined>(
    '/api/local-runners/current',
  )
}

/**
 * 创建一次性 Runner 配对码。
 *
 * @returns 配对码与过期时间。
 */
export function createLocalRunnerPairingCode() {
  return apiPost<LocalRunnerPairingCodeDto>(
    '/api/local-runners/pairing-codes',
  )
}

/**
 * 撤销当前 Runner 及其全部本机执行授权。
 *
 * @returns 撤销确认。
 */
export function revokeLocalRunner() {
  return apiDelete<{ revoked: true }>('/api/local-runners/current')
}

/**
 * 显式授权技能声明的本机二进制。
 *
 * @param installId 技能安装 ID。
 * @param bins 用户确认授权的二进制白名单。
 * @returns 授权 ID 与实际授权范围。
 */
export function grantSkillRuntime(installId: string, bins: string[]) {
  return apiPost<{ grantId: string; bins: string[] }>(
    `/api/skill-installs/${installId}/runtime-grants`,
    { bins },
  )
}

/**
 * 为技能声明的受支持依赖创建本机安装任务。
 *
 * @param installId 技能安装 ID。
 * @returns 已排队的 Runner 任务。
 */
export function installSkillRuntime(installId: string) {
  return apiPost<LocalRunnerJobDto>(
    `/api/skill-installs/${installId}/runtime-install`,
  )
}

/**
 * 启用或停用技能。
 *
 * @param installId 安装 ID。
 * @param enabled 是否启用。
 * @returns 更新后的安装记录。
 */
export function updateSkillInstall(installId: string, enabled: boolean) {
  return apiPatch<SkillInstallDto>(`/api/skill-installs/${installId}`, {
    enabled,
  })
}

/**
 * 卸载技能。
 *
 * @param installId 安装 ID。
 * @returns 卸载确认。
 */
export function uninstallSkill(installId: string) {
  return apiDelete<{ deleted: true }>(`/api/skill-installs/${installId}`)
}

/**
 * 检查技能上游更新。
 *
 * @param installId 安装 ID。
 * @returns 新版预览与文件差异。
 */
export function checkSkillUpdate(installId: string) {
  return apiPost<SkillUpdateCheckDto>(
    `/api/skill-installs/${installId}/check-update`,
  )
}

/**
 * 创建技能升级计划。
 *
 * @param installId 安装 ID。
 * @param previewId 更新预览 ID。
 * @returns 升级计划。
 */
export function createSkillUpgradePlan(
  installId: string,
  previewId: string,
) {
  return apiPost<SkillInstallPlanDto>(
    `/api/skill-installs/${installId}/upgrade-plan`,
    { previewId },
  )
}

/**
 * 执行技能升级。
 *
 * @param installId 安装 ID。
 * @param input 计划与高风险确认。
 * @returns 更新后的安装记录。
 */
export function upgradeSkill(
  installId: string,
  input: {
    planId: string
    idempotencyKey?: string
    highRiskConfirmed?: boolean
    confirmationReason?: string
  },
) {
  return apiPost<SkillInstallDto>(
    `/api/skill-installs/${installId}/upgrade`,
    input,
  )
}

/**
 * 查询技能挂载。
 *
 * @param query 按安装或 Agent 过滤。
 * @returns 挂载列表。
 */
export function listSkillMounts(query: {
  installId?: string
  agentId?: string
} = {}) {
  return apiGet<SkillMountDto[]>('/api/skill-mounts', query)
}

/**
 * 把技能挂载到 Agent。
 *
 * @param installId 安装 ID。
 * @param agentId Agent ID。
 * @returns 新挂载。
 */
export function mountSkill(installId: string, agentId: string) {
  return apiPost<SkillMountDto>('/api/skill-mounts', { installId, agentId })
}

/**
 * 解除技能挂载。
 *
 * @param mountId 挂载 ID。
 * @returns 解除确认。
 */
export function unmountSkill(mountId: string) {
  return apiDelete<{ deleted: true }>(`/api/skill-mounts/${mountId}`)
}

/**
 * 读取安装技能中的文本文件。
 *
 * @param installId 安装 ID。
 * @param path 技能目录内相对路径。
 * @returns 文件文本与内容哈希。
 */
export function getSkillInstallFile(installId: string, path = 'SKILL.md') {
  return apiGet<{ path: string; content: string; contentHash: string }>(
    `/api/skill-installs/${installId}/files`,
    { path },
  )
}

/**
 * 查询 MCP 出站连接。
 *
 * @returns MCP Server 列表。
 */
export function listMcpServers() {
  return apiGet<McpServerDto[]>('/api/mcp/servers')
}

export interface McpServerPage {
  /** 当前页 Server */
  items: McpServerDto[]
  /** 下一页游标 */
  nextCursor?: string
  /** 满足筛选条件的总数 */
  total: number
}

/**
 * 游标分页查询 MCP 出站连接。
 *
 * @param query 搜索、筛选、游标与条数。
 * @returns 当前页与下一页游标。
 */
export function listMcpServersPage(query: {
  search?: string
  status?: string
  transport?: string
  cursor?: string
  limit?: number
} = {}) {
  return apiGet<McpServerPage>('/api/mcp/servers/page', query)
}

/**
 * 查询本地 MCP 市场快照。
 *
 * @param query 搜索、来源、分类、认证、transport 和分页条件。
 * @returns 市场条目与筛选 facets。
 */
export function listMcpMarket(query: {
  q?: string
  source?: string
  category?: string
  auth?: string
  transport?: string
  featured?: boolean
  sort?: 'name' | 'updated' | 'featured'
  page?: number
  pageSize?: number
} = {}) {
  return apiGet<McpMarketPageDto>('/api/mcp/market', query)
}

/**
 * 查询市场条目详情与版本历史。
 *
 * @param entryId 市场公开 ID。
 * @returns 条目详情。
 */
export function getMcpMarketEntry(entryId: string) {
  return apiGet<McpMarketDetailDto>(
    `/api/mcp/market/${encodeURIComponent(entryId)}`,
  )
}

/**
 * 创建一次性 MCP 连接计划。
 *
 * @param entryId 市场公开 ID。
 * @param input endpoint、版本、认证与安全配置。
 * @returns 待确认连接计划。
 */
export function createMcpConnectPlan(
  entryId: string,
  input: {
    version?: string
    name?: string
    slug?: string
    transport?: McpMarketTransport
    endpoint?: string
    endpointIsSecret?: boolean
    authType?: McpMarketAuthType
    token?: string
    headers?: Record<string, string>
    allowlist?: string[]
    toolAllowlist?: string[]
    timeouts?: {
      connectMs?: number
      requestMs?: number
      sseMs?: number
    }
  } = {},
) {
  return apiPost<McpConnectPlanDto>(
    `/api/mcp/market/${encodeURIComponent(entryId)}/connect-plan`,
    input,
  )
}

/**
 * 消费连接计划，创建并测试停用状态的连接。
 *
 * @param planId 一次性计划 ID。
 * @returns 连接与测试结果。
 */
export function provisionMcpFromPlan(planId: string) {
  return apiPost<McpProvisionResultDto>(
    '/api/mcp/connections/from-plan',
    { planId },
  )
}

/**
 * 手动添加远程 MCP 连接并立即测试。
 *
 * @param input 连接、认证与安全配置。
 * @returns 连接与测试结果。
 */
export function provisionMcpManual(input: {
  name: string
  slug: string
  description?: string
  transport: McpMarketTransport
  endpoint: string
  endpointIsSecret?: boolean
  authType?: 'none' | 'bearer' | 'api-key' | 'custom-header'
  keyId?: string
  token?: string
  headers?: Record<string, string>
  allowlist?: string[]
  toolAllowlist?: string[]
  timeouts?: {
    connectMs?: number
    requestMs?: number
    sseMs?: number
  }
}) {
  return apiPost<McpProvisionResultDto>(
    '/api/mcp/connections/manual',
    input,
  )
}

/**
 * 刷新已存在连接的工具缓存。
 *
 * @param connectionId MCP 连接 ID。
 * @returns 最新连接与测试结果。
 */
export function refreshMcpConnectionTools(connectionId: string) {
  return apiPost<McpProvisionResultDto>(
    `/api/mcp/connections/${encodeURIComponent(connectionId)}/refresh-tools`,
  )
}

export interface McpCatalogImportResult {
  /** 每个插件的导入结果 */
  items: Array<{
    mcpId: string
    status: 'created' | 'skipped' | 'failed'
    serverId?: string
    code?: string
    message?: string
  }>
}

export interface McpCatalogItem {
  /** 插件 id */
  mcpId: string
  /** 插件名称 */
  name: string
  /** 插件说明 */
  description: string
  /** 插件版本 */
  version: string
  /** 搜索标签 */
  tags: string[]
  /** 工具数量 */
  toolCount: number
}

export interface McpCatalogPage {
  /** 当前页插件 */
  items: McpCatalogItem[]
  /** 下一页游标 */
  nextCursor?: string
  /** 匹配总数 */
  total: number
}

/**
 * 通过服务端代理查询插件目录，规避浏览器 CORS。
 *
 * @param query 目录地址、关键词、游标与条数。
 * @returns 目录分页结果。
 */
export function searchMcpCatalog(query: {
  catalogUrl: string
  q?: string
  cursor?: string
  limit?: number
}) {
  return apiGet<McpCatalogPage>('/api/mcp/servers/catalog', query)
}

/**
 * 从插件目录批量导入 MCP Server。
 *
 * @param input 目录地址、插件 id 与可选凭据引用。
 * @returns 每个插件的导入结果。
 */
export function importMcpServersFromCatalog(input: {
  catalogUrl: string
  mcpIds: string[]
  secretRef?: string
}) {
  return apiPost<McpCatalogImportResult>(
    '/api/mcp/servers/from-catalog',
    input,
  )
}

/**
 * 创建 MCP Server。
 *
 * @param input 连接与安全配置。
 * @returns 新 Server。
 */
export function createMcpServer(input: {
  name: string
  slug: string
  transport: 'streamable-http' | 'sse' | 'stdio'
  endpoint?: string
  command?: string
  secretRef?: string
  authType?: 'none' | 'bearer' | 'api-key' | 'basic' | 'custom-header' | 'oauth2'
  headers?: Record<string, string>
  allowlist?: string[]
}) {
  return apiPost<McpServerDto>('/api/mcp/servers', input)
}

/**
 * 更新 MCP Server 配置。
 *
 * @param serverId MCP Server ID。
 * @param input 修改字段。
 * @returns 更新后的 Server。
 */
export function updateMcpServer(
  serverId: string,
  input: Partial<{
    name: string
    slug: string
    transport: McpServerDto['transport']
    endpoint: string
    secretRef: string
    keyId: string | null
    authType: 'none' | 'bearer' | 'api-key' | 'basic' | 'custom-header' | 'oauth2'
    headers: Record<string, string>
    allowlist: string[]
    toolAllowlist: string[]
    enabled: boolean
  }>,
) {
  return apiPatch<McpServerDto>(`/api/mcp/servers/${serverId}`, input)
}

/**
 * 删除 MCP Server。
 *
 * @param serverId MCP Server ID。
 * @returns 删除确认。
 */
export function deleteMcpServer(serverId: string) {
  return apiDelete<{ deleted: true }>(`/api/mcp/servers/${serverId}`)
}

/**
 * 测试 MCP 连接并刷新工具缓存。
 *
 * @param serverId MCP Server ID。
 * @returns 健康状态和工具数。
 */
export function testMcpServer(serverId: string) {
  return apiPost<{
    ok: boolean
    latencyMs: number
    protocolVersion?: string
    toolCount: number
    error?: ApiIssue
  }>(`/api/mcp/servers/${serverId}/test`)
}

/**
 * 查询 MCP 工具缓存。
 *
 * @param serverId MCP Server ID。
 * @returns 工具 schema 与 annotation。
 */
export function listMcpTools(serverId: string) {
  return apiGet<McpToolDto[]>(`/api/mcp/servers/${serverId}/tools`)
}

/**
 * 执行一次不写工作流的 MCP 测试调用。
 *
 * @param serverId MCP Server ID。
 * @param toolName 工具原始名称。
 * @param args 工具参数。
 * @returns 标准化调用结果。
 */
export function callMcpTool(
  serverId: string,
  toolName: string,
  args: Record<string, unknown>,
) {
  return apiPost<McpCallResponse>(
    `/api/mcp/servers/${serverId}/tools/${toolName}/test`,
    { arguments: args },
  )
}

/**
 * 查询系统设置中的 MCP 密钥。
 *
 * @returns 不含明文和密文的密钥元数据。
 */
export function listMcpKeys() {
  return apiGet<McpManagedKeyDto[]>('/api/mcp/keys')
}

/**
 * 读取单个 MCP 密钥明文，仅供编辑表单回显。
 *
 * @param keyId 密钥 ID。
 * @returns 已解密且可直接用于认证的密钥值。
 */
export function revealMcpKey(keyId: string) {
  return apiGet<{ key: string }>(
    `/api/mcp/keys/${encodeURIComponent(keyId)}/secret`,
  )
}

/**
 * 新增可复用的 MCP 密钥。
 *
 * @param input 名称、认证方式和一次性密钥值。
 * @returns 新建密钥元数据。
 */
export function createMcpKey(input: {
  name: string
  category?: ManagedSecretCategory
  authType?: McpManagedKeyAuthType
  key: string
  headerName?: string
  envKey?: string
  description?: string
}) {
  return apiPost<McpManagedKeyDto>('/api/mcp/keys', input)
}

/**
 * 更新 MCP 密钥；不传 key 时保留原密钥值。
 *
 * @param keyId 密钥 ID。
 * @param input 部分更新字段。
 * @returns 更新后的密钥元数据。
 */
export function updateMcpKey(
  keyId: string,
  input: Partial<{
    name: string
    authType: McpManagedKeyAuthType
    key: string
    headerName: string
    envKey: string
    description: string
  }>,
) {
  return apiPatch<McpManagedKeyDto>(
    `/api/mcp/keys/${encodeURIComponent(keyId)}`,
    input,
  )
}

/**
 * 删除未被连接引用的 MCP 密钥。
 *
 * @param keyId 密钥 ID。
 * @returns 删除确认。
 */
export function deleteMcpKey(keyId: string) {
  return apiDelete<{ deleted: true }>(
    `/api/mcp/keys/${encodeURIComponent(keyId)}`,
  )
}

/**
 * 查询模板市场目录。
 *
 * @returns 模板详情列表。
 */
export function listTemplates() {
  return apiGet<TemplateDto[]>('/api/templates')
}

/**
 * 查询模板详情。
 *
 * @param templateId 模板 ID。
 * @returns 模板版本与依赖。
 */
export function getTemplate(templateId: string) {
  return apiGet<TemplateDto>(`/api/templates/${templateId}`)
}

/**
 * 计算模板克隆计划。
 *
 * @param templateId 模板 ID。
 * @param input 目标名称与版本。
 * @returns 依赖、冲突和确认信息。
 */
export function createTemplateClonePlan(
  templateId: string,
  input: { targetName: string; version?: string },
) {
  return apiPost<TemplateClonePlanDto>(
    `/api/templates/${templateId}/clone-plan`,
    input,
  )
}

/**
 * 按 clone plan 创建新草稿。
 *
 * @param templateId 模板 ID。
 * @param input planId 与目标名称。
 * @returns 导入结果。
 */
export function cloneTemplate(
  templateId: string,
  input: { planId: string; targetName: string; version: string },
  idempotencyKey?: string,
) {
  return apiPost<{
    importId: string
    workflow: WorkflowDraft
    missingDependencies: unknown[]
    warnings: string[]
    canPreview: boolean
  }>(
    `/api/templates/${templateId}/clone`,
    input,
    idempotencyKey ? { 'Idempotency-Key': idempotencyKey } : undefined,
  )
}

/**
 * 使用工作流校验接口验证任意定义，不读取草稿也不写入数据库。
 *
 * @param workflowId 任意可见工作流 ID。
 * @param definition 待校验定义。
 * @returns 结构化校验结果。
 */
export function validateWorkflowDefinition(
  workflowId: string,
  definition: WorkflowDefinition,
) {
  return apiPost<Record<string, unknown>>(
    `/api/workflows/${workflowId}/validate`,
    { definition },
  )
}

/**
 * 查询插件 registry 条目。
 *
 * @param query kind、关键词和分页条件。
 * @returns 插件条目与版本。
 */
export function listRegistryEntries(query?: {
  kind?: string
  search?: string
  limit?: number
}) {
  return apiGet<RegistryEntryDto[]>('/api/registry/entries', query)
}

/**
 * 查询插件 registry 条目详情。
 *
 * @param entryId registry entry ID。
 * @returns 插件条目与全部版本。
 */
export function getRegistryEntry(entryId: string) {
  return apiGet<RegistryEntryDto>(`/api/registry/entries/${entryId}`)
}

/**
 * 从当前用户的插件目录删除卡片。
 *
 * @param entryId registry entry ID。
 * @returns 删除确认。
 */
export function deleteRegistryEntry(entryId: string) {
  return apiDelete<{ deleted: true }>(
    `/api/registry/entries/${encodeURIComponent(entryId)}`,
  )
}

/**
 * 导入经过校验的插件 JSON 快照。
 *
 * @param snapshot 插件条目、版本、权限和逐方法执行定义。
 * @returns 导入状态与不可变版本。
 */
export function importPluginSnapshot(snapshot: unknown) {
  return apiPost<PluginImportResultDto>('/api/plugins/import', { snapshot })
}

export interface DifyMarketItemDto {
  pluginId: string
  name: string
  publisher: string
  brief: string
  iconUrl: string
  version: string
  installCount: number
  tags: string[]
  updatedAt?: string
}

export interface DifyMarketPageDto {
  items: DifyMarketItemDto[]
  total: number
  page: number
  pageSize: number
}

export interface DifyToolPreviewDto {
  id: string
  title: string
  description: string
  status: 'ready' | 'needs_manual'
  protocol: 'http' | 'transform' | 'daemon' | 'unavailable'
  reason?: string
  inputSchema: Record<string, unknown>
  credentialKeys: string[]
}

export interface DifyCredentialPreviewDto {
  key: string
  required: boolean
  label: string
  type: 'secret-input' | 'select' | 'text-input' | string
  options: Array<{ label: string; value: string }>
  default?: string
  placeholder?: string
  help?: string
}

export interface DifyPluginPreviewDto {
  pluginId: string
  name: string
  publisher: string
  description: string
  version: string
  category: string
  iconUrl: string
  tools: DifyToolPreviewDto[]
  credentials: DifyCredentialPreviewDto[]
  network: string[]
  warnings: string[]
  snapshot?: Record<string, unknown>
}

export interface DifyImportResultDto extends PluginImportResultDto {
  /** 一键启用后的插件安装 */
  install?: PluginInstallDto
  /** 导入已成功时的安装启用结果 */
  activation?: {
    status: 'enabled' | 'blocked'
    blockers: string[]
  }
}

/**
 * 搜索 Dify Marketplace 的工具插件。
 *
 * @param input 关键词、页码、页大小和排序。
 * @returns Dify 工具插件分页。
 */
export function listDifyMarketPlugins(input: {
  q?: string
  page: number
  pageSize: number
  sort: 'install_count' | 'updated_at'
}) {
  return apiGet<DifyMarketPageDto>('/api/plugins/dify/market', input)
}

/**
 * 下载并解析一个 Dify 插件包。
 *
 * @param input Dify 插件 ID 和可选版本。
 * @returns 工具状态、凭据、网络权限和服务端生成的快照。
 */
export function previewDifyPlugin(input: {
  pluginId: string
  version?: string
}) {
  return apiGet<DifyPluginPreviewDto>('/api/plugins/dify/preview', input)
}

/**
 * 把选中的 Dify 工具方法导入本地 registry。
 *
 * @param input Dify 插件 ID、可选版本和 ready 方法 ID。
 * @returns 与 JSON 快照导入一致的结果。
 */
export function importDifyPlugin(input: {
  pluginId: string
  version?: string
  methodIds: string[]
  activate?: boolean
  credentials?: Array<{
    key: string
    value: string
    authType?: 'api-key' | 'oauth' | 'bearer'
  }>
}) {
  return apiPost<DifyImportResultDto>('/api/plugins/import/dify', input)
}

/**
 * 查询当前 workspace 的插件安装。
 *
 * @returns 安装记录、凭据和权限快照。
 */
export function listPluginInstalls() {
  return apiGet<PluginInstallDto[]>('/api/plugin-installs')
}

/**
 * 查询当前 workspace 可用的插件方法。
 *
 * @param input 是否包含禁用插件。
 * @returns 方法描述符列表。
 */
export function listPluginMethods(input: { enabledOnly?: boolean } = {}) {
  const query = input.enabledOnly === false ? '?enabledOnly=false' : ''
  return apiGet<PluginMethodDescriptorDto[]>(`/api/plugin-methods${query}`)
}

/**
 * 查询插件方法，并在旧服务端缺少专用路由时从 registry 条目回退。
 *
 * registry 条目的 methods 已经包含安装与凭据投影，适合在服务端尚未重启到
 * 新版本时保持市场、工作流面板和 Agent 选择器可用。
 *
 * @param input 是否包含禁用插件。
 * @returns 方法描述符列表。
 */
export async function listPluginMethodsCompat(
  input: { enabledOnly?: boolean } = {},
) {
  try {
    return await listPluginMethods(input)
  } catch (cause) {
    if (!(cause instanceof ApiError) || cause.status !== 404) throw cause
    const entries = await listRegistryEntries({ limit: 100 })
    return entries.flatMap((entry) => entry.methods)
  }
}

/**
 * 计算插件安装、升级或回滚计划。
 *
 * @param input entryId、动作和目标版本。
 * @returns planId、依赖、权限和阻断项。
 */
export function createPluginInstallPlan(input: {
  entryId: string
  action: 'install' | 'upgrade' | 'rollback'
  version: string
}) {
  return apiPost<PluginInstallPlanDto>('/api/registry/install-plan', input)
}

/**
 * 按已确认计划安装插件。
 *
 * @param input planId、幂等键和高风险确认。
 * @returns 安装记录。
 */
export function installPlugin(
  input: { planId: string; idempotencyKey: string; highRiskConfirmed: boolean },
) {
  return apiPost<PluginInstallDto>('/api/plugin-installs', input, {
    'Idempotency-Key': input.idempotencyKey,
  })
}

/**
 * 启用或禁用插件安装。
 *
 * @param installId 安装 ID。
 * @param enabled 目标状态。
 * @returns 更新后的安装记录。
 */
export function setPluginInstallEnabled(installId: string, enabled: boolean) {
  return apiPatch<PluginInstallDto>(`/api/plugin-installs/${installId}`, {
    enabled,
  })
}

/**
 * 配置插件必需凭据。新客户端提交真实值，旧客户端仍可提交 secret:// 引用。
 *
 * @param installId 安装 ID。
 * @param credentials 凭据 key 与 value 或兼容 secretRef。
 * @returns 更新后的安装。
 */
export function configurePluginCredentials(
  installId: string,
  credentials: Array<{
    key: string
    value?: string
    secretRef?: string
    authType?: 'api-key' | 'oauth' | 'bearer'
  }>,
) {
  return apiPatch<PluginInstallDto>(`/api/plugin-installs/${installId}`, {
    credentials,
  })
}

/**
 * 按一次性升级计划切换插件版本。
 *
 * @param installId 安装 ID。
 * @param input 计划与幂等键。
 * @returns 更新后的安装。
 */
export function upgradePlugin(
  installId: string,
  input: {
    planId: string
    idempotencyKey: string
    highRiskConfirmed?: boolean
  },
) {
  return apiPost<PluginInstallDto>(
    `/api/plugin-installs/${installId}/upgrade`,
    input,
    { 'Idempotency-Key': input.idempotencyKey },
  )
}

/**
 * 按一次性回滚计划切换到 previousVersion。
 *
 * @param installId 安装 ID。
 * @param input 计划与幂等键。
 * @returns 更新后的安装。
 */
export function rollbackPlugin(
  installId: string,
  input: {
    planId: string
    idempotencyKey: string
    highRiskConfirmed?: boolean
  },
) {
  return apiPost<PluginInstallDto>(
    `/api/plugin-installs/${installId}/rollback`,
    input,
    { 'Idempotency-Key': input.idempotencyKey },
  )
}

/**
 * 查询插件安装审计。
 *
 * @param installId 安装 ID。
 * @returns 审计事件。
 */
export function listPluginAudit(installId: string) {
  return apiGet<PluginAuditDto[]>(
    `/api/plugin-installs/${installId}/audit`,
  )
}

/**
 * 查询本地 registry 同步状态。
 *
 * @returns 来源、条目数、版本数和同步时间。
 */
export function getRegistrySyncStatus() {
  return apiGet<{
    source: string
    state: string
    entries: number
    versions: number
    syncedAt?: string
  }>('/api/registry/sync-status')
}

/**
 * 请求同步远程 registry。
 *
 * P1 尚未接入时服务端会返回明确的 501 能力错误，页面不得伪造成功状态。
 *
 * @returns 服务端同步结果。
 */
export function syncRegistry() {
  return apiPost<Record<string, unknown>>('/api/registry/sync', {})
}

/**
 * 卸载插件安装。
 *
 * @param installId 安装 ID。
 * @returns 删除确认。
 */
export function uninstallPlugin(installId: string) {
  return apiDelete<{ deleted: true }>(`/api/plugin-installs/${installId}`)
}

export interface PluginMethodDebugDto {
  /** 实际使用的执行协议 */
  protocol: 'http' | 'mcp' | 'transform'
  /** 从校验到返回的总耗时（毫秒） */
  durationMs: number
  /** 归一化后的方法返回值 */
  result: unknown
}

/**
 * 直接调试一个已安装插件方法。
 *
 * @param entryId 插件 registry 条目 ID。
 * @param methodId 方法 ID。
 * @param args 方法参数。
 * @returns 协议、耗时和执行结果。
 */
export function debugPluginMethod(
  entryId: string,
  methodId: string,
  args: Record<string, unknown>,
) {
  return apiPost<PluginMethodDebugDto>(
    `/api/plugins/${encodeURIComponent(entryId)}/methods/${encodeURIComponent(methodId)}/debug`,
    { arguments: args },
  )
}

/**
 * 查询当前 workspace 的 Agent。
 *
 * @returns Agent Profile 列表。
 */
export function listAgents() {
  return apiGet<AgentDto[]>('/api/agents')
}

/**
 * 查询单个 Agent Profile。
 *
 * @param agentId 外部 Agent ID。
 * @returns Agent 配置与 revision。
 */
export function getAgent(agentId: string) {
  return apiGet<AgentDto>(`/api/agents/${agentId}`)
}

/**
 * 创建 Agent Profile。
 *
 * @param input 名称、描述和可序列化定义。
 * @returns 新建 Agent。
 */
export function createAgent(input: {
  name: string
  description?: string
  config: AgentDefinitionDto
}) {
  return apiPost<AgentDto>('/api/agents', input)
}

/**
 * 更新 Agent Profile；配置变化会递增 revision。
 *
 * @param agentId 外部 Agent ID。
 * @param input 可修改字段。
 * @returns 更新后的 Agent。
 */
export function updateAgent(
  agentId: string,
  input: {
    name?: string
    description?: string
    config?: AgentDefinitionDto
  },
) {
  return apiPatch<AgentDto>(`/api/agents/${agentId}`, input)
}

/**
 * 归档 Agent，保留历史会话。
 *
 * @param agentId 外部 Agent ID。
 * @returns 归档确认。
 */
export function archiveAgent(agentId: string) {
  return apiDelete<{ archived: true }>(`/api/agents/${agentId}`)
}

/**
 * 使用 Agent 当前配置创建一次性测试调用。
 *
 * @param agentId 外部 Agent ID。
 * @param input 测试内容与元数据。
 * @returns 已排队的 invocation。
 */
export function testAgent(
  agentId: string,
  input: { content?: string; metadata?: Record<string, unknown> } = {},
) {
  return apiPost<AgentInvocationDto>(`/api/agents/${agentId}/test`, input)
}

/**
 * 查询 Agent 会话列表。
 *
 * @param agentId 外部 Agent ID。
 * @returns 会话摘要。
 */
export function listAgentConversations(agentId: string) {
  return apiGet<AgentConversationDto[]>(
    `/api/agents/${agentId}/conversations`,
  )
}

/**
 * 创建会话并固定当前 Agent 快照。
 *
 * @param agentId 外部 Agent ID。
 * @param input 可选标题。
 * @returns 新会话。
 */
export function createAgentConversation(
  agentId: string,
  input: { title?: string } = {},
) {
  return apiPost<AgentConversationDto>(
    `/api/agents/${agentId}/conversations`,
    input,
  )
}

/**
 * 查询会话详情。
 *
 * @param conversationId 外部会话 ID。
 * @returns 会话摘要。
 */
export function getAgentConversation(conversationId: string) {
  return apiGet<AgentConversationDto>(
    `/api/agent-conversations/${conversationId}`,
  )
}

/**
 * 重命名或归档 Agent 会话。
 *
 * @param conversationId 外部会话 ID。
 * @param input 标题与状态。
 * @returns 更新后的会话。
 */
export function updateAgentConversation(
  conversationId: string,
  input: { title?: string; status?: 'active' | 'archived' },
) {
  return apiPatch<AgentConversationDto>(
    `/api/agent-conversations/${conversationId}`,
    input,
  )
}

/**
 * 删除 Agent 会话及其消息和调用记录。
 *
 * @param conversationId 外部会话 ID。
 * @returns 删除确认。
 */
export function deleteAgentConversation(conversationId: string) {
  return apiDelete<{ deleted: true }>(
    `/api/agent-conversations/${conversationId}`,
  )
}

/**
 * 分页读取会话消息。
 *
 * @param conversationId 外部会话 ID。
 * @param query 起始序号与条数。
 * @returns 用户和助手消息。
 */
export function listAgentMessages(
  conversationId: string,
  query: { after?: number; limit?: number } = {},
) {
  return apiGet<AgentMessageDto[]>(
    `/api/agent-conversations/${conversationId}/messages`,
    query,
  )
}

/**
 * 发送消息并创建 Agent invocation。
 *
 * @param conversationId 外部会话 ID。
 * @param input 消息正文、附件和元数据。
 * @param idempotencyKey 客户端幂等键。
 * @returns 用户消息、助手占位和 invocation 链接。
 */
export function sendAgentMessage(
  conversationId: string,
  input: {
    content: string
    attachments?: Array<Record<string, unknown>>
    metadata?: Record<string, unknown>
  },
  idempotencyKey?: string,
) {
  return apiPost<AgentMessageAcceptedResponse>(
    `/api/agent-conversations/${conversationId}/messages`,
    input,
    idempotencyKey ? { 'Idempotency-Key': idempotencyKey } : undefined,
  )
}

/**
 * 从指定用户消息重新生成助手回答。
 *
 * @param conversationId 外部会话 ID。
 * @param userMessageId 用户消息 ID。
 * @returns 新 invocation 与助手占位。
 */
export function retryAgentMessage(
  conversationId: string,
  userMessageId: string,
) {
  return apiPost<AgentMessageAcceptedResponse>(
    `/api/agent-conversations/${conversationId}/messages/retry`,
    { userMessageId },
  )
}

/**
 * 查询 invocation 详情。
 *
 * @param invocationId 外部 invocation ID。
 * @returns 状态、结果和 checkpoint。
 */
export function getAgentInvocation(invocationId: string) {
  return apiGet<AgentInvocationDto>(
    `/api/agent-invocations/${invocationId}`,
  )
}

/**
 * 读取会话的 invocation 列表。
 *
 * @param query 会话筛选与数量。
 * @returns 按创建时间倒序的 invocation。
 */
export function listAgentInvocations(
  query: { conversationId?: string; limit?: number } = {},
) {
  return apiGet<AgentInvocationDto[]>(
    '/api/agent-invocations',
    query,
  )
}

/**
 * 分页读取已落库的 invocation 事件。
 *
 * @param invocationId 外部 invocation ID。
 * @param afterSeq 起始事件序号。
 * @param limit 最大条数。
 * @returns 有序事件。
 */
export function listAgentInvocationEvents(
  invocationId: string,
  afterSeq = 0,
  limit = 1000,
) {
  return apiGet<AgentInvocationEventDto[]>(
    `/api/agent-invocations/${invocationId}/events/page`,
    { after: afterSeq, limit },
  )
}

/**
 * 请求取消 Agent invocation。
 *
 * @param invocationId 外部 invocation ID。
 * @returns 最新状态。
 */
export function cancelAgentInvocation(invocationId: string) {
  return apiPost<{ invocationId: string; status: string }>(
    `/api/agent-invocations/${invocationId}/cancel`,
  )
}

/**
 * 从失败或中断状态恢复 invocation。
 *
 * @param invocationId 外部 invocation ID。
 * @returns 更新后的 invocation。
 */
export function resumeAgentInvocation(invocationId: string) {
  return apiPost<AgentInvocationDto>(
    `/api/agent-invocations/${invocationId}/resume`,
  )
}

/**
 * 通过 fetch SSE 订阅 Agent invocation，支持 after 和 Last-Event-ID。
 *
 * @param input invocation ID、起始序号和生命周期回调。
 * @returns 取消订阅函数。
 */
export function subscribeAgentInvocationEvents(input: {
  invocationId: string
  afterSeq?: number
  onEvent: (event: AgentInvocationEventDto) => void
  onError: (error: Error) => void
  onEnd: () => void
}) {
  const controller = new AbortController()
  let ended = false
  let cursor = input.afterSeq ?? 0
  let retries = 0
  let terminalSeen = false

  function finish() {
    if (ended) return
    ended = true
    input.onEnd()
  }

  async function consume() {
    const query = cursor ? `?after=${encodeURIComponent(String(cursor))}` : ''
    const response = await fetch(
      `/api/agent-invocations/${encodeURIComponent(input.invocationId)}/events${query}`,
      {
        headers: {
          Accept: 'text/event-stream',
          ...(cursor ? { 'Last-Event-ID': String(cursor) } : {}),
        },
        signal: controller.signal,
      },
    )
    if (!response.ok) {
      let message = response.statusText || 'Agent 事件流请求失败。'
      try {
        const body = (await response.json()) as {
          error?: { message?: string }
        }
        message = body.error?.message ?? message
      } catch {
        // Keep the HTTP status text when the server did not return JSON.
      }
      throw new ApiError({
        status: response.status,
        code: `HTTP_${response.status}`,
        message,
        retryable: response.status >= 500 || response.status === 429,
      })
    }
    if (!response.body) {
      throw new ApiError({
        status: 0,
        code: 'SSE_BODY_MISSING',
        message: 'Agent 事件流没有响应正文。',
        retryable: true,
      })
    }
    const reader = response.body.getReader()
    const decoder = new TextDecoder()
    let buffer = ''
    while (!controller.signal.aborted) {
      const { done, value } = await reader.read()
      if (done) break
      buffer += decoder.decode(value, { stream: true })
      const blocks = buffer.split(/\r?\n\r?\n/)
      buffer = blocks.pop() ?? ''
      for (const block of blocks) {
        const parsed = parseAgentSseBlock(block)
        if (!parsed) continue
        let event: AgentInvocationEventDto
        try {
          event = JSON.parse(parsed.data) as AgentInvocationEventDto
        } catch {
          throw new Error('收到无法解析的 Agent 事件。')
        }
        if (parsed.event) event.type = parsed.event
        if (Number.isFinite(parsed.id) && parsed.id > 0) event.seq = parsed.id
        if (Number.isFinite(event.seq)) {
          cursor = Math.max(cursor, event.seq)
        }
        if (isTerminalAgentEvent(event.type)) terminalSeen = true
        input.onEvent(event)
      }
    }
  }

  async function connect() {
    while (!ended && !controller.signal.aborted) {
      try {
        await consume()
        if (terminalSeen) {
          finish()
          return
        }
        throw new ApiError({
          status: 0,
          code: 'SSE_DISCONNECTED',
          message: 'Agent 事件流连接中断。',
          retryable: true,
        })
      } catch (error) {
        if (ended || controller.signal.aborted) return
        const normalized =
          error instanceof Error ? error : new Error(String(error))
        if (
          (error instanceof ApiError && !error.retryable) ||
          retries >= 8
        ) {
          input.onError(normalized)
          finish()
          return
        }
        retries += 1
        await waitForRetry(
          Math.min(5_000, 500 * 2 ** (retries - 1)),
          controller.signal,
        )
      }
    }
  }

  void connect()

  return () => {
    if (ended) return
    ended = true
    controller.abort()
  }
}

function isTerminalAgentEvent(type: string) {
  return (
    type === 'invocation.completed' ||
    type === 'invocation.failed' ||
    type === 'invocation.cancelled'
  )
}

function waitForRetry(delayMs: number, signal: AbortSignal) {
  return new Promise<void>((resolve) => {
    if (signal.aborted) {
      resolve()
      return
    }
    const timer = setTimeout(resolve, delayMs)
    signal.addEventListener(
      'abort',
      () => {
        clearTimeout(timer)
        resolve()
      },
      { once: true },
    )
  })
}

/**
 * 解析单个 SSE block。
 *
 * @param block SSE 原始文本块。
 * @returns 事件序号、类型和 JSON 数据。
 */
function parseAgentSseBlock(block: string) {
  let id = 0
  let event = ''
  const data: string[] = []
  block.split(/\r?\n/).forEach((line) => {
    if (line.startsWith('id:')) id = Number(line.slice(3).trim())
    else if (line.startsWith('event:')) event = line.slice(6).trim()
    else if (line.startsWith('data:')) data.push(line.slice(5).trimStart())
  })
  if (!data.length) return null
  return { id, event, data: data.join('\n') }
}

/**
 * 已从服务端删除的 legacy 路径也集中在这里，避免页面重复拼接。
 *
 * @param runId 外部运行 ID。
 * @returns 原始事件分页。
 */
export function listLegacyRunEvents(runId: string) {
  return listRunEvents(runId)
}
