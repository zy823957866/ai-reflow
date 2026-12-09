import type { AgentDefinition, AgentRuntimePort } from './agent'
import type { LocalRunnerJobResult } from './local-runner'
import type {
  SkillInstallSummary,
  SkillRuntimeRequirement,
  SkillScriptDeclaration,
} from './skills'

export type WorkflowStatus = 'draft' | 'published' | 'reviewing' | 'archived' | 'error'

export type RunKind = 'preview' | 'production'

export type RunTrigger =
  | 'manual_preview'
  | 'manual_trial'
  | 'api'
  | 'mcp'
  | 'webhook'
  | 'schedule'
  | 'event'
  | 'replay'

export type RunStatus =
  | 'queued'
  | 'pending'
  | 'running'
  | 'succeeded'
  | 'failed'
  | 'cancelled'
  | 'waiting'

export type NodeRunStatus =
  | 'pending'
  | 'running'
  | 'succeeded'
  | 'failed'
  | 'skipped'
  | 'cancelled'
  | 'waiting'

export interface WorkflowNode {
  id: string
  type: string
  title: string
  x: number
  y: number
  config: Record<string, unknown>
  manifestVersion?: string
}

export interface WorkflowEdge {
  id: string
  source: string
  target: string
  sourceHandle?: string
  targetHandle?: string
  label?: string
  type?: string
}

export interface WorkflowDefinition {
  schemaVersion: string
  name: string
  nodes: WorkflowNode[]
  edges: WorkflowEdge[]
}

export interface WorkflowDraft {
  workflowId: string
  name: string
  description: string
  status: WorkflowStatus
  tags: string[]
  revision: number
  savedAt: string
  publishedVersionId?: string
  publishedVersion?: number
  definition: WorkflowDefinition
}

export interface WorkflowCard {
  id: string
  name: string
  description: string
  status: WorkflowStatus
  tags: string[]
  owner: { id: string; name: string; initials: string }
  nodeCount: number
  runCount: number
  successRate: number
  updatedAt: string
  publishedVersion?: number
  publishedVersionId?: string
  lastRun?: {
    runId: string
    status: RunStatus
    at: string
  }
  previewGraph: {
    nodes: Array<{ type: string; x: number; y: number }>
    edges: Array<{ from: number; to: number }>
  }
}

export interface WorkflowVersion {
  id: string
  workflowId: string
  version: number
  createdAt: string
  changelog: string
  schemaHash: string
  nodeCount: number
  definition: WorkflowDefinition
  isCurrent?: boolean
}

export interface TracePhase {
  phase: string
  status: NodeRunStatus
  startedAt?: string
  finishedAt?: string
  durationMs?: number
  detail?: Record<string, unknown>
}

export interface NodeRunAttempt {
  attempt: number
  status: NodeRunStatus
  startedAt?: string
  finishedAt?: string
  durationMs?: number
  input?: unknown
  output?: unknown
  error?: {
    code: string
    message: string
  }
  trace?: TracePhase[]
  usage?: Record<string, unknown>
  branch?: string
}

export interface NodeRun {
  nodeId: string
  title: string
  type: string
  status: NodeRunStatus
  attempt?: number
  attempts?: NodeRunAttempt[]
  startedAt?: string
  finishedAt?: string
  durationMs?: number
  input?: unknown
  output?: unknown
  error?: {
    code: string
    message: string
  }
  trace?: TracePhase[]
  usage?: Record<string, unknown>
  branch?: string
}

export interface RunRecord {
  id: string
  workflowId: string
  workflowName: string
  versionId?: string
  version?: number
  runKind: RunKind
  trigger: Exclude<RunTrigger, 'replay'> | 'replay'
  status: RunStatus
  createdAt: string
  startedAt?: string
  finishedAt?: string
  durationMs?: number
  input: Record<string, unknown>
  output?: Record<string, unknown>
  error?: RunError
  definitionSnapshot?: WorkflowDefinition
  nodeRuns: NodeRun[]
  humanTasks?: HumanTask[]
  metadata: Record<string, unknown>
}

export type HumanTaskStatus = 'waiting' | 'completed' | 'cancelled' | 'timed_out'

export interface HumanTaskSubmission {
  action?: 'approved' | 'rejected' | 'timeout'
  values?: Record<string, unknown>
  comment?: string
}

export interface HumanTask {
  id: string
  runId: string
  nodeId: string
  attempt: number
  status: HumanTaskStatus
  mode: 'form' | 'approval'
  title: string
  description?: string
  formSchema?: Record<string, unknown>
  decisionOptions: Array<'approved' | 'rejected'>
  assignee?: string
  timeoutPolicy: 'wait' | 'timeout' | 'fail'
  timeoutMs?: number
  expiresAt?: string
  payload?: Record<string, unknown>
  submission?: HumanTaskSubmission
  submittedBy?: string
  submittedAt?: string
  createdAt: string
  updatedAt: string
}

export interface ValidationIssue {
  code: string
  message: string
  nodeId?: string
  edgeId?: string
  field?: string
  severity?: 'error' | 'warning'
}

export interface ValidationResult {
  valid: boolean
  errors: ValidationIssue[]
  warnings: ValidationIssue[]
}

export interface RunError {
  code: string
  message: string
  nodeId?: string
  retryable?: boolean
  details?: Record<string, unknown>
}

export interface RunEvent {
  seq: number
  type: string
  runId: string
  nodeId?: string
  attempt?: number
  status?: NodeRunStatus | RunStatus
  at: string
  payload: Record<string, unknown>
}

export interface NodeExecutionContext {
  currentNodeId?: string
  runId: string
  attempt?: number
  userId: string
  workflowId: string
  workflowVersionId?: string
  workflowDepth?: number
  workflowPath?: string[]
  runKind: RunKind
  trigger: RunTrigger
  input: Record<string, unknown>
  variables: Record<string, unknown>
  outputs: Record<string, unknown>
  services?: NodeRuntimeServices
  signal: AbortSignal
  emit: (event: Omit<RunEvent, 'seq' | 'runId' | 'at'>) => Promise<void>
}

export interface KnowledgeContextChunk {
  id: string
  documentId: string
  documentName: string
  chunkIndex: number
  text: string
  metadata: Record<string, unknown>
  score: number
  citationId?: string
  location?: string
  knowledgeBaseId?: string
  fulltextScore?: number
  vectorScore?: number
}

export interface KnowledgeContextCitation {
  id: string
  chunkId: string
  documentId: string
  documentName: string
  chunkIndex: number
  location: string
  score: number
}

export type ImageGenerationResolution = '1K' | '2K' | '4K'
export type ImageGenerationQuality = 'auto' | 'low' | 'medium' | 'high'

export interface ImageGenerationRuntimeInput {
  connectionId: string
  model?: string
  prompt: string
  negativePrompt?: string
  referenceImages: unknown[]
  size: {
    mode: 'ratio' | 'custom'
    aspectRatio?: string
    width?: number
    height?: number
  }
  resolution: ImageGenerationResolution
  quality: ImageGenerationQuality
  count: number
  watermark: boolean
  seed?: number
  timeoutMs: number
  signal?: AbortSignal
}

export interface GeneratedImageFile {
  id: string
  name: string
  mime: string
  size: number
  url: string
  width?: number
  height?: number
  revisedPrompt?: string
}

export interface ImageGenerationRuntimeResult {
  images: GeneratedImageFile[]
  model: string
  usage?: Record<string, unknown>
}

export interface NodeRuntimeServices {
  secrets?: {
    /**
     * 解析 `secret://` 引用。
     * @param ref 凭据引用。
     * @returns 明文密钥，只在内存中使用。
     */
    resolve(ref: string): Promise<string>
  }
  llm?: {
    generate(input: {
      connectionId: string
      model?: string
      systemPrompt?: string
      prompt: string
      temperature?: number
      maxTokens?: number
      responseFormat?: 'text' | 'json_object'
      signal?: AbortSignal
    }): Promise<{
      text: string
      structured?: Record<string, unknown>
      usage?: Record<string, unknown>
      model?: string
    }>
  }
  images?: {
    /**
     * 使用已保存的模型连接生成并持久化图片。
     */
    generate(
      input: ImageGenerationRuntimeInput,
    ): Promise<ImageGenerationRuntimeResult>
  }
  mcp?: {
    call(input: {
      serverId: string
      toolName: string
      arguments: Record<string, unknown>
      timeoutMs?: number
      signal?: AbortSignal
    }): Promise<Record<string, unknown>>
  }
  plugins?: {
    /**
     * 调用已安装插件方法。
     * @param input 插件、方法、参数与取消信号。
     * @returns 方法原始结果与执行来源。
     */
    call(input: {
      entryId: string
      methodId: string
      arguments: Record<string, unknown>
      timeoutMs?: number
      signal?: AbortSignal
    }): Promise<{
      result: unknown
      source: string
      protocol: 'http' | 'mcp' | 'transform' | 'daemon'
    }>
  }
  knowledge?: {
    retrieve(input: {
      knowledgeBaseIds: string[]
      query: string
      topK: number
      scoreThreshold: number
      retrievalMode?: 'vector' | 'keyword' | 'hybrid'
      signal?: AbortSignal
    }): Promise<{
      chunks: KnowledgeContextChunk[]
      citations: KnowledgeContextCitation[]
      context: string
      total: number
      warnings?: string[]
    }>
  }
  skills?: {
    /**
     * 读取已安装技能或固定版本的运行时内容。
     *
     * @param input 安装 ID 或技能 ID + contentHash。
     * @returns SKILL.md 正文与脚本声明。
     */
    load(input: {
      installId?: string
      skillId?: string
      contentHash?: string
    }): Promise<{
      skillId: string
      name: string
      version: string
      contentHash: string
      body: string
      scripts: SkillScriptDeclaration[]
      type: string
      runtime?: SkillRuntimeRequirement
    }>
  }
  localRunner?: {
    /**
     * 在进入模型前校验技能声明的本机二进制是否可执行。
     */
    status(input: {
      installId: string
      runtime: SkillRuntimeRequirement
    }): Promise<NonNullable<SkillInstallSummary['runtimeStatus']>>
    /**
     * 将已授权的本机二进制任务加入队列并等待结果。
     */
    call(input: {
      installId: string
      grantId: string
      bin: string
      args: string[]
      stdin?: string
      timeoutMs?: number
      conversationId?: string
      invocationId?: string
      signal?: AbortSignal
    }): Promise<LocalRunnerJobResult>
  }
  agentProfiles?: {
    /**
     * 按外部 Agent ID 读取已保存的 Profile。
     *
     * 工作流智能体节点只保存引用，运行时读取当前 revision 的定义。
     *
     * @param agentId 外部 Agent ID。
     * @returns Agent 状态与可序列化定义。
     */
    get(agentId: string): Promise<{
      id: string
      name: string
      status: string
      config: AgentDefinition
    }>
  }
  agent?: AgentRuntimePort
  subworkflow?: {
    /**
     * 执行固定版本或最新发布版本的子工作流。
     *
     * @param input 子工作流、版本、输入与父运行定位信息。
     * @returns 子运行 ID、状态、输出和 usage。
     */
    invoke(input: {
      workflowId: string
      versionPolicy: 'pinned' | 'latest'
      version?: number
      versionId?: string
      input: Record<string, unknown>
      variables?: Record<string, unknown>
      timeoutMs?: number
      maxDepth?: number
      allowCycle?: boolean
      depth: number
      workflowPath: string[]
      parentRunId: string
      parentNodeId: string
      runKind: RunKind
      trigger: RunTrigger
      signal?: AbortSignal
    }): Promise<{
      runId: string
      status: 'succeeded' | 'failed' | 'cancelled'
      output?: Record<string, unknown>
      usage?: Record<string, unknown>
      error?: RunError
      versionId?: string
      version?: number
    }>
  }
}

export interface NodeExecutionResult {
  output: Record<string, unknown>
  handle?: string
  suspend?: {
    kind: 'human'
    task: HumanTaskDraft
  }
}

export interface HumanTaskDraft {
  mode: 'form' | 'approval'
  title: string
  description?: string
  formSchema?: Record<string, unknown>
  decisionOptions: Array<'approved' | 'rejected'>
  assignee?: string
  timeoutPolicy: 'wait' | 'timeout' | 'fail'
  timeoutMs?: number
  payload?: Record<string, unknown>
}

export interface WorkflowSuspension {
  kind: 'human'
  nodeId: string
  attempt: number
  task: HumanTaskDraft
}

export interface WorkflowCheckpoint {
  version: 1
  nodeStatuses: Record<string, NodeRunStatus>
  edgeActive: Record<string, boolean>
  nodeOutputs: Record<string, unknown>
  usage: Record<string, unknown>
  finalOutput?: Record<string, unknown>
}

export interface WorkflowResume {
  nodeId: string
  attempt?: number
  output: Record<string, unknown>
  handle?: string
}

export interface WorkflowRunResult {
  status: 'succeeded' | 'failed' | 'cancelled' | 'waiting'
  output?: Record<string, unknown>
  error?: RunError
  nodeOutputs: Record<string, unknown>
  usage?: Record<string, unknown>
  checkpoint?: WorkflowCheckpoint
  suspension?: WorkflowSuspension
}
