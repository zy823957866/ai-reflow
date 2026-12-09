import {
  All,
  ArgumentsHost,
  Body,
  CanActivate,
  Catch,
  Controller,
  Delete,
  ExecutionContext,
  ExceptionFilter,
  Get,
  Header,
  Headers,
  HttpCode,
  HttpException,
  Inject,
  Injectable,
  Module,
  Param,
  Patch,
  Post,
  Query,
  Req,
  Res,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common'
import { NestFactory, REQUEST } from '@nestjs/core'
import { FileInterceptor } from '@nestjs/platform-express'
import {
  AppError,
  createMcpServerSchema,
  createKnowledgeBaseSchema,
  createWorkflowSchema,
  createModelConnectionSchema,
  discoverModelConnectionSchema,
  knowledgeSearchSchema,
  localRunnerCompleteSchema,
  localRunnerHeartbeatSchema,
  localRunnerPairSchema,
  mcpConnectFromPlanSchema,
  mcpConnectPlanSchema,
  mcpManagedKeyCreateSchema,
  mcpManagedKeyUpdateSchema,
  mcpManualConnectionSchema,
  mcpToolCallSchema,
  modelSettingSelectorSchema,
  optimizePromptSchema,
  previewRunSchema,
  pluginInstallPlanSchema,
  pluginInstallSchema,
  pluginInstallUpdateSchema,
  pluginLifecycleSchema,
  productionRunSchema,
  publishWorkflowSchema,
  skillInstallInputSchema,
  skillInstallPlanInputSchema,
  skillInstallUpdateSchema,
  skillMountInputSchema,
  skillRuntimeGrantSchema,
  skillSourceInputSchema,
  skillUpgradePlanInputSchema,
  submitHumanTaskSchema,
  templateClonePlanSchema,
  templateCloneSchema,
  updateKnowledgeBaseSchema,
  updateMcpServerSchema,
  updateModelConnectionSchema,
  updateWorkflowSchema,
  type WorkflowDefinition,
} from '@ai-reflow/core'
import type { ServerResponse } from 'node:http'
import type { ZodType } from 'zod'
import {
  AgentConversationRepository,
  AgentInvocationRepository,
  AgentRepository,
  CatalogRepository,
  KnowledgeIngestRepository,
  KnowledgeRepository,
  LocalRunnerRepository,
  McpMarketRepository,
  McpRepository,
  ModelRepository,
  PluginRepository,
  RunRepository,
  SkillRepository,
  TemplateRepository,
  WorkflowRepository,
  UserRepository,
  configureOutboundProxy,
  createManagedMcpKey,
  createObjectStorage,
  createDatabase,
  debugPluginMethod,
  ensureDifyPluginInstalled,
  FileRepository,
  listManagedMcpKeys,
  loadEnvironment,
  removeManagedMcpKey,
  revealManagedMcpKey,
  updateManagedMcpKey,
  verifyPassword,
  type DatabaseClient,
  type UserDto,
} from '@ai-reflow/platform'
import { createKnowledgeSearchService } from './knowledge-search'
import { pluginMethodDebugSchema } from './plugin-debug'
import {
  fetchCatalogPage,
  fetchCatalogPlugin,
  importMcpFromCatalogSchema,
  toMcpServerInput,
} from './mcp-catalog'
import { syncOfficialRegistry } from './mcp-registry'
import {
  fileResponseHeaders,
  uploadImageFile,
} from './file-api'
import {
  AgentApiOperations,
  initialEventSeq,
  isTerminalInvocationStatus,
  readAllInvocationEvents,
  sseFrame,
} from './agent-api'
import {
  pluginImportRequestSchema,
  preparePluginSnapshot,
} from './plugin-import'
import {
  difyImportRequestSchema,
  difyMarketQuerySchema,
  difyPreviewQuerySchema,
  downloadDifyPlugin,
  fetchDifyPluginDetail,
  searchDifyToolPlugins,
} from './dify-market'
import {
  buildDifyPluginPreview,
  selectReadyMethods,
  unzipDifyPackage,
} from './dify-plugin'
import {
  buildPromptOptimizationBody,
  readPromptOptimizationText,
} from './prompt-optimizer'
import {
  activateImportedDifyPlugin,
  validateDifyActivationCredentials,
} from './dify-import'
import {
  buildLocalSkillImportPreview,
  buildSkillImportPreview,
  buildSkillUpdatePreview,
} from './skill-import'
import { resolveSkillImportToken } from './skill-import-auth'
import { listWebSkills } from './skills-sh-catalog'
import {
  assertAdmin,
  assertCanChangeUserStatus,
  assertCanDeleteUser,
  assertMemberAccount,
  isPublicApiPath,
  parseCreateUserBody,
  parseLoginBody,
  parseUpdateUserBody,
  parseUserPasswordBody,
  parseUserStatusBody,
} from './user-api'
import {
  clearSessionCookie,
  readSessionCookie,
  sessionCookie,
  signSessionToken,
  verifySessionToken,
} from './auth'
import { WebhookApiOperations } from './webhook-api'

interface ApiResponse {
  writableEnded: boolean
  setHeader(name: string, value: string): void
  flushHeaders(): void
  write(chunk: string): void
  end(): void
  on(event: 'close', listener: () => void): void
}

interface ApiRequest {
  headers: Record<string, string | string[] | undefined>
  query: Record<string, string | string[] | undefined>
  on?(event: 'close', listener: () => void): void
}

interface MultipartFile {
  originalname: string
  mimetype: string
  buffer: Buffer
  size: number
}

interface AuthenticatedRequest {
  headers: Record<string, string | string[] | undefined>
  method: string
  path?: string
  url: string
  secure?: boolean
  authUser?: UserDto
}

interface CookieResponse {
  setHeader(name: string, value: string): void
}

interface WebhookResponse {
  status(code: number): WebhookResponse
  setHeader(name: string, value: string): void
  json(body: unknown): void
}

/**
 * 管理单进程数据库连接和 MCP 默认用户。
 */
@Injectable()
class DatabaseService {
  private readonly database = createDatabase(loadEnvironment().DATABASE_URL)
  readonly sql: DatabaseClient = this.database.sql
  readonly userId = loadEnvironment().DEFAULT_USER_ID

  /**
   * 关闭 PostgreSQL 连接池。
   */
  async close() {
    await this.sql.end()
  }
}

/**
 * 校验 `/api` 请求的签名 Cookie，并把当前用户挂到请求上。
 */
@Injectable()
class AuthGuard implements CanActivate {
  /**
   * 注入数据库服务。
   *
   * @param database 数据库连接。
   */
  constructor(@Inject(DatabaseService) private readonly database: DatabaseService) {}

  /**
   * 放行公开路径和跨域预检，其余请求要求有效且启用的用户。
   *
   * @param context NestJS 执行上下文。
   * @returns 始终允许继续处理。
   */
  async canActivate(context: ExecutionContext) {
    const request = context.switchToHttp().getRequest<AuthenticatedRequest>()
    if (request.method === 'OPTIONS' || isPublicApiPath(request.path ?? request.url)) {
      return true
    }

    const token = readSessionCookie(requestHeader(request, 'cookie'))
    const claims = token
      ? verifySessionToken(token, sessionSecret())
      : null
    if (!claims) {
      throw new AppError({
        code: 'UNAUTHENTICATED',
        message: '登录状态已失效，请重新登录。',
        status: 401,
      })
    }

    const user = await new UserRepository(this.database.sql).findById(claims.userId)
    if (!user || user.status !== 1) {
      throw new AppError({
        code: 'ACCOUNT_DISABLED',
        message: '账号不存在或已停用。',
        status: 401,
      })
    }
    request.authUser = user
    return true
  }
}

/**
 * 把 AppError 与 Zod 错误转换为稳定的 JSON 响应。
 */
@Catch()
class ApiExceptionFilter implements ExceptionFilter {
  /**
   * 处理控制器抛出的任意异常。
   * @param exception 原始异常。
   * @param host NestJS 参数宿主。
   */
  catch(exception: unknown, host: ArgumentsHost) {
    const response = host.switchToHttp().getResponse<{
      status(code: number): unknown
      json(body: unknown): void
      setHeader(name: string, value: string): void
    }>()
    if (exception instanceof AppError) {
      response.status(exception.status)
      response.json({
        error: {
          code: exception.code,
          message: exception.message,
          retryable: exception.retryable,
          details: exception.details,
          issues: exception.issues,
        },
      })
      return
    }
    if (exception instanceof HttpException) {
      response.status(exception.getStatus())
      response.json({
        error: { code: 'HTTP_ERROR', message: exception.message },
      })
      return
    }
    console.error(exception)
    response.status(500)
    response.json({
      error: {
        code: 'INTERNAL_ERROR',
        message: exception instanceof Error ? exception.message : '服务内部错误。',
      },
    })
  }
}

/**
 * 登录、当前用户和退出接口。
 */
@Controller('api/auth')
class AuthController {
  /**
   * 注入数据库与当前请求。
   *
   * @param database 数据库服务。
   * @param request 已由 AuthGuard 认证的请求。
   */
  constructor(
    @Inject(DatabaseService) private readonly database: DatabaseService,
    @Inject(REQUEST) private readonly request: AuthenticatedRequest,
  ) {}

  /**
   * 返回当前登录用户。
   *
   * @returns 不含密码的用户信息。
   */
  @Get('me')
  me() {
    if (!this.request.authUser) {
      throw new AppError({
        code: 'UNAUTHENTICATED',
        message: '请先登录。',
        status: 401,
      })
    }
    return this.request.authUser
  }

  /**
   * 校验工号和密码并写入 HttpOnly 会话 Cookie。
   *
   * @param body 登录凭据。
   * @param response 用于设置 Cookie 的响应。
   * @returns 当前用户。
   */
  @Post('login')
  @HttpCode(200)
  async login(
    @Body() body: unknown,
    @Res({ passthrough: true }) response: CookieResponse,
  ) {
    const input = parseLoginBody(body)
    const repository = new UserRepository(this.database.sql)
    const row = await repository.findByUserNo(input.userNo)
    if (!row || !verifyPassword(input.password, row.password)) {
      throw new AppError({
        code: 'INVALID_CREDENTIALS',
        message: '工号或密码错误。',
        status: 401,
      })
    }
    if (row.status !== 1) {
      throw new AppError({
        code: 'ACCOUNT_DISABLED',
        message: '账号已停用，请联系管理员。',
        status: 403,
      })
    }
    const user = await repository.findById(row.id)
    if (!user) {
      throw new AppError({
        code: 'ACCOUNT_DISABLED',
        message: '账号不存在或已停用。',
        status: 401,
      })
    }
    const token = signSessionToken({
      userId: user.id,
      role: user.role,
      secret: sessionSecret(),
    })
    response.setHeader(
      'Set-Cookie',
      sessionCookie(token, isSecureRequest(this.request)),
    )
    return user
  }

  /**
   * 清除会话 Cookie。
   *
   * @param response 用于设置 Cookie 的响应。
   * @returns 退出结果。
   */
  @Post('logout')
  @HttpCode(200)
  logout(@Res({ passthrough: true }) response: CookieResponse) {
    response.setHeader(
      'Set-Cookie',
      clearSessionCookie(isSecureRequest(this.request)),
    )
    return { ok: true }
  }
}

/**
 * 管理员用户管理接口。
 */
@Controller('api/users')
class UsersController {
  /**
   * 注入数据库与当前请求。
   *
   * @param database 数据库服务。
   * @param request 已由 AuthGuard 认证的请求。
   */
  constructor(
    @Inject(DatabaseService) private readonly database: DatabaseService,
    @Inject(REQUEST) private readonly request: AuthenticatedRequest,
  ) {}

  /**
   * 查询全部用户。
   *
   * @returns 用户列表。
   */
  @Get()
  list() {
    assertAdmin(this.request.authUser)
    return this.users().list()
  }

  /**
   * 创建成员账号。
   *
   * @param body 用户名、工号、密码和状态。
   * @returns 新用户。
   */
  @Post()
  @HttpCode(201)
  create(@Body() body: unknown) {
    assertAdmin(this.request.authUser)
    return this.users().create(parseCreateUserBody(body))
  }

  /**
   * 启用或停用用户。
   *
   * @param id 用户 ID。
   * @param body 目标状态。
   * @returns 更新后的用户。
   */
  @Patch(':id/status')
  updateStatus(@Param('id') id: string, @Body() body: unknown) {
    const actor = this.request.authUser
    assertAdmin(actor)
    const status = parseUserStatusBody(body)
    assertCanChangeUserStatus(actor, id, status)
    return this.users().updateStatus(id, status)
  }

  /**
   * 更新用户资料与状态。
   *
   * @param id 用户 ID。
   * @param body 用户名、工号和状态。
   * @returns 更新后的用户。
   */
  @Patch(':id')
  async update(@Param('id') id: string, @Body() body: unknown) {
    const actor = this.request.authUser
    assertAdmin(actor)
    const input = parseUpdateUserBody(body)
    assertCanChangeUserStatus(actor, id, input.status)
    assertMemberAccount(await this.users().findById(id))
    return this.users().update(id, input)
  }

  /**
   * 修改成员账号密码。
   *
   * @param id 用户 ID。
   * @param body 新密码。
   * @returns 更新后的用户。
   */
  @Patch(':id/password')
  async updatePassword(@Param('id') id: string, @Body() body: unknown) {
    assertAdmin(this.request.authUser)
    assertMemberAccount(await this.users().findById(id))
    return this.users().updatePassword(id, parseUserPasswordBody(body))
  }

  /**
   * 软删除用户账号。
   *
   * @param id 用户 ID。
   * @returns 删除确认。
   */
  @Delete(':id')
  @HttpCode(200)
  async remove(@Param('id') id: string) {
    const actor = this.request.authUser
    assertAdmin(actor)
    assertCanDeleteUser(actor, id)
    assertMemberAccount(await this.users().findById(id))
    return this.users().remove(id)
  }

  /**
   * 创建用户仓库。
   *
   * @returns 用户仓库。
   */
  private users() {
    return new UserRepository(this.database.sql)
  }
}

/**
 * 当前登录用户的本机 Runner 管理与技能执行授权接口。
 */
@Controller('api')
class LocalRunnersController {
  /**
   * 注入数据库和当前请求。
   *
   * @param database 数据库服务。
   * @param request 已由 AuthGuard 认证的请求。
   */
  constructor(
    @Inject(DatabaseService) private readonly database: DatabaseService,
    @Inject(REQUEST) private readonly request: AuthenticatedRequest,
  ) {}

  /**
   * 创建一次性配对码。
   *
   * @returns 配对码与过期时间。
   */
  @Post('local-runners/pairing-codes')
  @HttpCode(201)
  createPairingCode() {
    return this.repository().createPairingCode()
  }

  /**
   * 用一次性配对码注册本机 Runner。
   *
   * @param body 配对码、名称和设备能力。
   * @returns Runner 标识与一次性返回的 token。
   */
  @Post('local-runners/pair')
  @HttpCode(201)
  pair(@Body() body: unknown) {
    return LocalRunnerRepository.pairWithCode(
      this.database.sql,
      parseBody(localRunnerPairSchema, body),
    )
  }

  /**
   * 查询当前用户的 Runner。
   *
   * @returns Runner 摘要或空值。
   */
  @Get('local-runners/current')
  current() {
    return this.repository().current()
  }

  /**
   * 撤销当前用户 Runner 和全部本地执行授权。
   *
   * @returns 撤销确认。
   */
  @Delete('local-runners/current')
  revoke() {
    return this.repository().revoke()
  }

  /**
   * 创建当前用户的 Runner 仓库。
   *
   * @returns Runner 仓库。
   */
  private repository() {
    if (!this.request.authUser) {
      throw new AppError({
        code: 'UNAUTHENTICATED',
        message: '请先登录。',
        status: 401,
      })
    }
    return new LocalRunnerRepository(
      this.database.sql,
      this.request.authUser.id,
    )
  }
}

/**
 * 本机 Runner 使用独立 Bearer token 领取和回传任务。
 */
@Controller('api')
class LocalRunnerController {
  /**
   * 注入数据库和当前请求。
   *
   * @param database 数据库服务。
   * @param request 当前 HTTP 请求。
   */
  constructor(
    @Inject(DatabaseService) private readonly database: DatabaseService,
    @Inject(REQUEST) private readonly request: AuthenticatedRequest,
  ) {}

  /**
   * 更新 Runner 心跳和本机二进制能力。
   *
   * @param body Runner 能力清单。
   * @returns 当前 Runner 摘要。
   */
  @Post('local-runner/heartbeat')
  @HttpCode(200)
  async heartbeat(@Body() body: unknown) {
    const identity = await this.identity()
    const input = parseBody(localRunnerHeartbeatSchema, body)
    const repository = new LocalRunnerRepository(
      this.database.sql,
      identity.userId,
    )
    const runner = await repository.heartbeat(
      identity.runnerId,
      input.capabilities,
    )
    return {
      runner,
      allowedBins: await repository.authorizedBins(identity.runnerId),
      declaredBins: await repository.declaredRuntimeBins(),
    }
  }

  /**
   * 领取属于当前 Runner 的最早任务。
   *
   * @returns 待执行任务或 null。
   */
  @Post('local-runner/jobs/claim')
  @HttpCode(200)
  async claim() {
    const identity = await this.identity()
    const job = await new LocalRunnerRepository(
      this.database.sql,
      identity.userId,
    ).claim(identity.runnerId)
    return { job: job ?? null }
  }

  /**
   * 回传任务执行结果。
   *
   * @param id 任务外部标识。
   * @param body 执行结果。
   * @returns 完成确认。
   */
  @Post('local-runner/jobs/:id/result')
  @HttpCode(200)
  async complete(@Param('id') id: string, @Body() body: unknown) {
    const identity = await this.identity()
    const input = parseBody(localRunnerCompleteSchema, body)
    return new LocalRunnerRepository(
      this.database.sql,
      identity.userId,
    ).complete(identity.runnerId, id, input.result)
  }

  /**
   * 解析并验证 Runner 独立 token。
   *
   * @returns Runner 归属用户与 Runner 标识。
   */
  private identity() {
    return LocalRunnerRepository.authenticate(
      this.database.sql,
      localRunnerToken(this.request),
    )
  }
}

/**
 * Reflow P0 REST 与 SSE 控制面。
 */
@Controller('api')
class ApiController {
  /**
   * 注入数据库和当前请求。
   *
   * @param database 数据库服务。
   * @param request 已由 AuthGuard 认证的请求。
   */
  constructor(
    @Inject(DatabaseService) private readonly database: DatabaseService,
    @Inject(REQUEST) private readonly request: AuthenticatedRequest,
  ) {}

  /**
   * 读取当前登录用户 ID。
   *
   * @returns 当前用户 ID。
   */
  private currentUserId() {
    if (!this.request.authUser) {
      throw new AppError({
        code: 'UNAUTHENTICATED',
        message: '请先登录。',
        status: 401,
      })
    }
    return this.request.authUser.id
  }

  /**
   * 创建当前用户的工作流仓库。
   * @returns 工作流仓库。
   */
  private workflows() {
    return new WorkflowRepository(this.database.sql, this.currentUserId())
  }

  /**
   * 创建 Webhook 业务编排层。
   *
   * @returns 使用已发布工作流版本创建生产运行的服务。
   */
  private webhookApi() {
    return new WebhookApiOperations({
      resolvePublishedWebhook: (workflowId) =>
        WorkflowRepository.resolvePublishedWebhook(this.database.sql, workflowId),
      createRun: (input) =>
        new WorkflowRepository(this.database.sql, input.target.userId)
          .createProductionRun(input.target.workflowId, {
            workflowVersionId: input.target.versionId,
            trigger: input.trigger,
            input: input.input,
            metadata: input.metadata,
            idempotencyKey: input.idempotencyKey,
          }),
      waitForRun: (input) => this.waitForWebhookRun(input),
    })
  }

  /**
   * 轮询运行直到终态，供阻塞模式直接返回结果。
   * @param input 运行归属、运行 ID 与超时。
   * @returns 终态与输出；超时返回 timeout。
   */
  private async waitForWebhookRun(input: {
    userId: string
    runId: string
    timeoutMs: number
  }) {
    const runs = new RunRepository(this.database.sql, input.userId)
    const deadline = Date.now() + input.timeoutMs
    while (Date.now() < deadline) {
      const run = await runs.get(input.runId)
      if (run.status === 'succeeded') {
        return { status: 'succeeded' as const, output: run.output }
      }
      if (run.status === 'failed') {
        return {
          status: 'failed' as const,
          error: run.error
            ? { code: run.error.code, message: run.error.message }
            : undefined,
        }
      }
      if (run.status === 'cancelled') {
        return { status: 'cancelled' as const }
      }
      await new Promise((resolve) => setTimeout(resolve, 300))
    }
    return { status: 'timeout' as const }
  }

  /**
   * 创建当前用户的运行仓库。
   * @returns 运行仓库。
   */
  private runs() {
    return new RunRepository(this.database.sql, this.currentUserId())
  }

  /**
   * 创建当前用户的文件仓储。
   */
  private files() {
    return new FileRepository(this.database.sql, this.currentUserId())
  }

  /**
   * 创建 Agent Profile 仓库。
   * @returns Agent 仓库。
   */
  private agents() {
    return new AgentRepository(this.database.sql, this.currentUserId())
  }

  /**
   * 创建 Agent 会话仓库。
   * @returns 会话与消息仓库。
   */
  private conversations() {
    return new AgentConversationRepository(
      this.database.sql,
      this.currentUserId(),
    )
  }

  /**
   * 创建 Agent invocation 仓库。
   * @returns 调用、事件和工具历史仓库。
   */
  private invocations() {
    return new AgentInvocationRepository(
      this.database.sql,
      this.currentUserId(),
    )
  }

  /**
   * 创建知识库 ingest job 仓库。
   * @returns 入库作业仓库。
   */
  private ingestJobs() {
    return new KnowledgeIngestRepository(
      this.database.sql,
      this.currentUserId(),
    )
  }

  /**
   * 创建 Agent API 业务编排层。
   * @returns 使用当前用户仓库的 API 服务。
   */
  private agentApi() {
    return new AgentApiOperations({
      agents: this.agents(),
      conversations: this.conversations(),
      invocations: this.invocations(),
      knowledge: this.knowledge(),
      ingestJobs: this.ingestJobs(),
    })
  }

  /**
   * 创建当前用户的目录仓库。
   * @returns 目录仓库。
   */
  private catalog() {
    return new CatalogRepository(this.database.sql, this.currentUserId())
  }

  /**
   * 创建当前用户的模型连接仓库。
   *
   * @returns 模型连接仓库。
   */
  private modelsRepository() {
    return new ModelRepository(this.database.sql, this.currentUserId())
  }

  /**
   * 创建当前用户的知识库仓库。
   *
   * @returns 知识库仓库。
   */
  private knowledge() {
    return new KnowledgeRepository(this.database.sql, this.currentUserId())
  }

  /**
   * 创建知识库检索服务。
   *
   * @returns 支持向量、全文和混合模式的检索服务。
   */
  private knowledgeSearch() {
    return createKnowledgeSearchService(this.knowledge())
  }

  /**
   * 创建当前用户的出站 MCP 仓库。
   *
   * @returns MCP 仓库。
   */
  private mcp() {
    return new McpRepository(this.database.sql, this.currentUserId())
  }

  /**
   * 创建 MCP 市场与连接计划仓库。
   */
  private mcpMarket() {
    return new McpMarketRepository(this.database.sql, this.currentUserId())
  }

  /**
   * 创建模板市场仓库。
   *
   * @returns 模板仓库。
   */
  private templates() {
    return new TemplateRepository(this.database.sql, this.currentUserId())
  }

  /**
   * 创建插件市场与生命周期仓库。
   *
   * @returns 插件仓库。
   */
  private plugins() {
    return new PluginRepository(this.database.sql, this.currentUserId())
  }

  /**
   * 创建技能市场、安装与挂载仓库。
   *
   * @returns 技能仓库。
   */
  private skills() {
    return new SkillRepository(
      this.database.sql,
      this.currentUserId(),
      createObjectStorage(),
    )
  }

  /**
   * 下载并静态解析一个 Dify 工具插件包。
   *
   * 预览和正式导入共用该流程，导入时由服务端重新解析，不信任前端快照。
   *
   * @param pluginId Dify 插件 ID，格式为 org/name。
   * @param version 可选版本，缺省取市场 latest_version。
   * @returns 解析后的插件预览与可导入快照。
   */
  private async loadDifyPreview(pluginId: string, version?: string) {
    const detail = await fetchDifyPluginDetail(pluginId)
    const resolvedVersion = version ?? detail.version
    const packageBytes = await downloadDifyPlugin(pluginId, resolvedVersion)
    const runtimeEnabled = Boolean(
      String(process.env.PLUGIN_DAEMON_URL ?? '').trim()
      && String(process.env.PLUGIN_DAEMON_KEY ?? '').trim(),
    )
    const preview = buildDifyPluginPreview({
      files: unzipDifyPackage(packageBytes),
      pluginId,
      version: resolvedVersion,
      packageIdentifier: detail.packageIdentifier,
      runtimeEnabled,
      detail: {
        name: detail.name,
        publisher: detail.publisher,
        brief: detail.brief,
        iconUrl: detail.iconUrl,
        tags: detail.tags,
      },
    })
    return { preview, packageBytes, packageIdentifier: detail.packageIdentifier }
  }

  /**
   * 健康检查。
   * @returns 服务与数据库状态。
   */
  @Get('health')
  async health() {
    await this.database.sql`select 1`
    return { ok: true, service: 'ai-reflow-server', database: 'up' }
  }

  /**
   * 上传参考图片。
   */
  @Post('files')
  @HttpCode(201)
  @UseInterceptors(
    FileInterceptor('file', {
      limits: { fileSize: 20 * 1024 * 1024 },
      defParamCharset: 'utf8',
    }),
  )
  uploadFile(@UploadedFile() file?: MultipartFile) {
    return uploadImageFile({
      file,
      repository: this.files(),
    })
  }

  /**
   * 读取当前用户拥有的图片。
   */
  @Get('files/:id')
  async file(
    @Param('id') id: string,
    @Res() response: ServerResponse,
  ) {
    const source = await this.files().getOwned(id)
    for (const [name, value] of Object.entries(fileResponseHeaders(source))) {
      response.setHeader(name, value)
    }
    response.end(source.bytes)
  }

  /**
   * 查询 Agent 列表。
   */
  @Get('agents')
  listAgents() {
    return this.agentApi().listAgents()
  }

  /**
   * 创建 Agent。
   * @param body 名称、描述和 AgentDefinition。
   */
  @Post('agents')
  @HttpCode(201)
  createAgent(@Body() body: unknown) {
    return this.agentApi().createAgent(body)
  }

  /**
   * 读取 Agent 详情。
   * @param id 外部 Agent ID。
   */
  @Get('agents/:id')
  getAgent(@Param('id') id: string) {
    return this.agentApi().getAgent(id)
  }

  /**
   * 更新 Agent 配置并递增 revision。
   * @param id 外部 Agent ID。
   * @param body 部分更新字段。
   */
  @Patch('agents/:id')
  updateAgent(@Param('id') id: string, @Body() body: unknown) {
    return this.agentApi().updateAgent(id, body)
  }

  /**
   * 归档 Agent，保留历史会话。
   * @param id 外部 Agent ID。
   */
  @Delete('agents/:id')
  archiveAgent(@Param('id') id: string) {
    return this.agentApi().archiveAgent(id)
  }

  /**
   * 使用 Agent 当前快照创建一次性测试 invocation。
   * @param id 外部 Agent ID。
   * @param body 测试输入。
   */
  @Post('agents/:id/test')
  @HttpCode(202)
  testAgent(@Param('id') id: string, @Body() body: unknown) {
    return this.agentApi().testAgent(id, body)
  }

  /**
   * 查询 Agent 会话列表。
   * @param id 外部 Agent ID。
   */
  @Get('agents/:id/conversations')
  listAgentConversations(@Param('id') id: string) {
    return this.agentApi().listConversations(id)
  }

  /**
   * 创建会话并固定 Agent 当前配置快照。
   * @param id 外部 Agent ID。
   * @param body 可选的会话标题。
   */
  @Post('agents/:id/conversations')
  @HttpCode(201)
  createAgentConversation(
    @Param('id') id: string,
    @Body() body: unknown,
  ) {
    return this.agentApi().createConversation(id, body)
  }

  /**
   * 读取会话详情。
   * @param id 外部会话 ID。
   */
  @Get('agent-conversations/:id')
  getAgentConversation(@Param('id') id: string) {
    return this.agentApi().getConversation(id)
  }

  /**
   * 重命名或归档会话。
   * @param id 外部会话 ID。
   * @param body 标题和状态。
   */
  @Patch('agent-conversations/:id')
  updateAgentConversation(
    @Param('id') id: string,
    @Body() body: unknown,
  ) {
    return this.agentApi().updateConversation(id, body)
  }

  /**
   * 删除会话及其消息与调用记录。
   * @param id 外部会话 ID。
   */
  @Delete('agent-conversations/:id')
  deleteAgentConversation(@Param('id') id: string) {
    return this.agentApi().deleteConversation(id)
  }

  /**
   * 分页读取会话消息。
   * @param id 外部会话 ID。
   * @param query after 与 limit。
   */
  @Get('agent-conversations/:id/messages')
  agentMessages(
    @Param('id') id: string,
    @Query() query: Record<string, string>,
  ) {
    return this.agentApi().messages(id, query)
  }

  /**
   * 发送消息并创建 Agent invocation。
   * @param id 外部会话 ID。
   * @param body 消息内容、附件和元数据。
   * @param idempotencyKey 可选的客户端幂等键。
   */
  @Post('agent-conversations/:id/messages')
  @HttpCode(202)
  sendAgentMessage(
    @Param('id') id: string,
    @Body() body: unknown,
    @Headers('idempotency-key') idempotencyKey?: string,
  ) {
    return this.agentApi().sendMessage(id, body, idempotencyKey)
  }

  /**
   * 从指定用户轮次重新生成助手回答。
   * @param id 外部会话 ID。
   * @param body 用户消息 ID。
   */
  @Post('agent-conversations/:id/messages/retry')
  @HttpCode(202)
  retryAgentMessage(
    @Param('id') id: string,
    @Body() body: unknown,
  ) {
    return this.agentApi().retryMessage(id, body)
  }

  /**
   * 读取会话的 Agent invocation 列表。
   * @param query 会话、状态与数量筛选。
   */
  @Get('agent-invocations')
  listAgentInvocations(@Query() query: Record<string, string>) {
    return this.agentApi().listInvocations(query)
  }

  /**
   * 读取 Agent invocation 详情。
   * @param id 外部 invocation ID。
   */
  @Get('agent-invocations/:id')
  getAgentInvocation(@Param('id') id: string) {
    return this.agentApi().getInvocation(id)
  }

  /**
   * 分页读取 invocation 事件。
   * @param id 外部 invocation ID。
   * @param query after 与 limit。
   */
  @Get('agent-invocations/:id/events/page')
  agentInvocationEventsPage(
    @Param('id') id: string,
    @Query() query: Record<string, string>,
  ) {
    return this.agentApi().invocationEvents(id, query)
  }

  /**
   * 以 SSE 推送 invocation backlog 与后续事件。
   * @param id 外部 invocation ID。
   * @param request HTTP 请求。
   * @param response SSE 响应。
   * @param query after 游标。
   */
  @Get('agent-invocations/:id/events')
  async agentInvocationEvents(
    @Param('id') id: string,
    @Req() request: ApiRequest,
    @Res() response: ApiResponse,
    @Query() query: Record<string, string>,
  ) {
    let lastSeq = initialEventSeq(request.headers, query)
    response.setHeader(
      'Content-Type',
      'text/event-stream; charset=utf-8',
    )
    response.setHeader('Cache-Control', 'no-cache, no-transform')
    response.setHeader('Connection', 'keep-alive')
    response.setHeader('X-Accel-Buffering', 'no')
    response.flushHeaders()
    let closed = false
    request.on?.('close', () => {
      closed = true
    })
    response.on('close', () => {
      closed = true
    })
    const send = (event: { seq: number; type: string } & Record<string, unknown>) => {
      response.write(sseFrame(event))
      lastSeq = event.seq
    }
    try {
      while (!closed && !response.writableEnded) {
        const events = await readAllInvocationEvents(
          (after, limit) =>
            this.invocations().eventsPage(id, after, limit),
          lastSeq,
          200,
        )
        events.forEach(send)
        const invocation = await this.invocations().get(id)
        if (isTerminalInvocationStatus(invocation.status)) break
        await new Promise((resolve) => setTimeout(resolve, 350))
      }
      response.end()
    } catch {
      if (!response.writableEnded) response.end()
    }
  }

  /**
   * 请求取消 Agent invocation。
   * @param id 外部 invocation ID。
   */
  @Post('agent-invocations/:id/cancel')
  @HttpCode(200)
  cancelAgentInvocation(@Param('id') id: string) {
    return this.agentApi().cancelInvocation(id)
  }

  /**
   * 从 Checkpoint 恢复中断或失败的 invocation。
   * @param id 外部 invocation ID。
   */
  @Post('agent-invocations/:id/resume')
  @HttpCode(202)
  resumeAgentInvocation(@Param('id') id: string) {
    return this.agentApi().resumeInvocation(id)
  }

  /**
   * 接收外部 Webhook，并创建已发布工作流的生产运行。
   *
   * @param workflowId 外部工作流 ID。
   * @param path 工作流配置的 Webhook 路径。
   * @param request 原始请求方法与请求头。
   * @param response 用于输出开始节点配置的动态响应。
   * @param query URL Query 参数。
   * @param body JSON 或表单请求体。
   * @param idempotencyKey 可选的调用方幂等键。
   */
  @All('hooks/:workflowId/*path')
  async webhook(
    @Param('workflowId') workflowId: string,
    @Param('path') path: string | string[],
    @Req() request: AuthenticatedRequest,
    @Res() response: WebhookResponse,
    @Query() query: Record<string, unknown>,
    @Body() body: unknown,
    @Headers('idempotency-key') idempotencyKey?: string,
  ) {
    const result = await this.webhookApi().handle({
      workflowId,
      path: Array.isArray(path) ? path.join('/') : String(path ?? ''),
      method: request.method,
      query,
      body,
      idempotencyKey,
    })
    response.status(result.statusCode)
    response.setHeader('X-Run-ID', result.runId)
    if (result.responseMode === 'streaming') {
      await this.streamWebhookRun(
        request as unknown as ApiRequest,
        response as unknown as ApiResponse,
        result.runId,
        result.userId,
      )
      return
    }
    response.json(result.body)
  }

  /**
   * 以 SSE 推送 Webhook 运行的实时事件与最终结果。
   * @param request 原始请求。
   * @param response SSE 响应。
   * @param runId 运行 ID。
   * @param userId 运行归属用户。
   */
  private async streamWebhookRun(
    request: ApiRequest,
    response: ApiResponse,
    runId: string,
    userId: string,
  ) {
    const runs = new RunRepository(this.database.sql, userId)
    response.setHeader('Content-Type', 'text/event-stream; charset=utf-8')
    response.setHeader('Cache-Control', 'no-cache, no-transform')
    response.setHeader('Connection', 'keep-alive')
    response.setHeader('X-Accel-Buffering', 'no')
    response.flushHeaders()
    let lastSeq = 0
    let closed = false
    request.on?.('close', () => {
      closed = true
    })
    response.on('close', () => {
      closed = true
    })
    const deadline = Date.now() + 600_000
    try {
      while (!closed && !response.writableEnded && Date.now() < deadline) {
        const events = await runs.eventsPage(runId, lastSeq, 100)
        for (const event of events) {
          response.write(
            `id: ${event.seq}\nevent: ${event.type}\ndata: ${JSON.stringify(event)}\n\n`,
          )
          lastSeq = event.seq
        }
        const run = await runs.get(runId)
        if (['succeeded', 'failed', 'cancelled'].includes(run.status)) break
        await new Promise((resolve) => setTimeout(resolve, 400))
      }
    } catch {
      // 连接中断时直接结束，已写出的事件仍保留在运行记录中。
    }
    if (!response.writableEnded) response.end()
  }

  /**
   * 查询工作流卡片列表。
   * @param query 搜索、状态、标签和排序条件。
   * @returns 卡片列表。
   */
  @Get('workflows')
  listWorkflows(@Query() query: Record<string, string>) {
    return this.workflows().list({
      search: query.search,
      status: query.status,
      tag: query.tag,
      sort: query.sort as 'updated' | 'runs' | 'count' | 'success' | undefined,
      limit: query.limit ? Number(query.limit) : undefined,
    })
  }

  /**
   * 创建空白工作流或从模板创建草稿。
   * @param body 创建参数。
   * @returns 新草稿。
   */
  @Post('workflows')
  @HttpCode(201)
  async createWorkflow(@Body() body: unknown) {
    const input = parseBody(createWorkflowSchema, body)
    if (!input.templateId) return this.workflows().create(input)
    const template = await this.catalog().templateDefinition(input.templateId)
    return this.workflows().create({
      ...input,
      definition: template.definition as unknown as WorkflowDefinition,
    })
  }

  /**
   * 读取工作流草稿。
   * @param id 外部工作流 ID。
   * @returns 草稿 DTO。
   */
  @Get('workflows/:id')
  getWorkflow(@Param('id') id: string) {
    return this.workflows().get(id)
  }

  /**
   * 更新工作流元数据或草稿。
   * @param id 外部工作流 ID。
   * @param body 修改字段和 revision。
   * @returns 更新后的草稿。
   */
  @Patch('workflows/:id')
  async updateWorkflow(@Param('id') id: string, @Body() body: unknown) {
    const input = parseBody(updateWorkflowSchema, body)
    if (input.definition && !input.revision) {
      throw new AppError({
        code: 'REVISION_REQUIRED',
        message: '保存草稿定义时必须提供 revision。',
        status: 400,
      })
    }
    const revision = input.revision ?? (await this.workflows().get(id)).revision
    return this.workflows().update(id, { ...input, revision })
  }

  /**
   * 归档工作流。
   * @param id 外部工作流 ID。
   * @returns 归档结果。
   */
  @Delete('workflows/:id')
  archiveWorkflow(@Param('id') id: string) {
    return this.workflows().archive(id)
  }

  /**
   * 复制工作流草稿。
   * @param id 源工作流 ID。
   * @returns 新草稿。
   */
  @Post('workflows/:id/duplicate')
  duplicateWorkflow(@Param('id') id: string) {
    return this.workflows().duplicate(id)
  }

  /**
   * 编译校验客户端提交的定义。
   * @param id 工作流 ID。
   * @param body 定义或直接定义对象。
   * @returns 校验结果。
   */
  @Post('workflows/:id/validate')
  validateWorkflow(
    @Param('id') _id: string,
    @Body() body: { definition?: WorkflowDefinition } | WorkflowDefinition,
  ) {
    const definition = 'definition' in body && body.definition ? body.definition : body
    return this.workflows().validate(definition as WorkflowDefinition)
  }

  /**
   * 发布不可变工作流版本。
   * @param id 工作流 ID。
   * @param body revision 与版本说明。
   * @returns 新版本摘要。
   */
  @Post('workflows/:id/publish')
  async publish(@Param('id') id: string, @Body() body: unknown) {
    const input = parseBody(publishWorkflowSchema, body)
    return this.workflows().publish(id, input.revision, input.changelog)
  }

  /**
   * 查询发布版本列表。
   * @param id 工作流 ID。
   * @returns 版本列表。
   */
  @Get('workflows/:id/versions')
  versions(@Param('id') id: string) {
    return this.workflows().versions(id)
  }

  /**
   * 查询单个固定发布版本。
   * @param id 工作流 ID。
   * @param versionId 外部版本 ID。
   * @returns 版本 DTO。
   */
  @Get('workflows/:id/versions/:versionId')
  version(
    @Param('id') id: string,
    @Param('versionId') versionId: string,
  ) {
    return this.workflows().version(id, versionId)
  }

  /**
   * 检查固定发布版本的真实执行就绪状态。
   * @param id 工作流 ID。
   * @param versionId 外部版本 ID。
   * @returns 阻断项与警告。
   */
  @Get('workflows/:id/versions/:versionId/readiness')
  readiness(
    @Param('id') id: string,
    @Param('versionId') versionId: string,
  ) {
    return this.workflows().readiness(id, versionId)
  }

  /**
   * 创建草稿预览运行。
   * @param id 工作流 ID。
   * @param body 预览定义、输入和超时。
   * @param idempotencyKey 幂等键。
   * @returns 入队运行摘要。
   */
  @Post('workflows/:id/preview')
  async preview(
    @Param('id') id: string,
    @Body() body: unknown,
    @Headers('idempotency-key') idempotencyKey?: string,
  ) {
    const input = parseBody(previewRunSchema, body)
    return this.workflows().createPreviewRun(id, {
      definition: input.definition,
      input: input.input,
      timeoutMs: input.options?.timeoutMs,
      idempotencyKey,
    })
  }

  /**
   * 创建固定发布版本运行。
   * @param id 工作流 ID。
   * @param body 固定版本、触发方式、输入和超时。
   * @param idempotencyKey 幂等键。
   * @returns 入队运行摘要。
   */
  @Post('workflows/:id/runs')
  async runWorkflow(
    @Param('id') id: string,
    @Body() body: unknown,
    @Headers('idempotency-key') idempotencyKey?: string,
  ) {
    const input = parseBody(productionRunSchema, body)
    return this.workflows().createProductionRun(id, {
      workflowVersionId: input.workflowVersionId,
      trigger: input.trigger,
      input: input.input,
      timeoutMs: input.options?.timeoutMs,
      idempotencyKey,
    })
  }

  /**
   * 查询运行列表。
   * @param query 运行筛选条件。
   * @returns 运行 DTO 列表。
   */
  @Get('runs')
  listRuns(@Query() query: Record<string, string>) {
    return this.runs().list({
      workflowId: query.workflowId,
      versionId: query.versionId,
      status: query.status,
      kind: query.kind,
      trigger: query.trigger,
      search: query.search,
      limit: query.limit ? Number(query.limit) : undefined,
    })
  }

  /**
   * 查询单次运行详情。
   * @param id 外部运行 ID。
   * @returns 运行 DTO。
   */
  @Get('runs/:id')
  getRun(@Param('id') id: string) {
    return this.runs().get(id)
  }

  /**
   * 查询运行的节点执行明细。
   * @param id 外部运行 ID。
   * @returns 节点 DTO 列表。
   */
  @Get('runs/:id/node-runs')
  nodeRuns(@Param('id') id: string) {
    return this.runs().nodeRuns(id)
  }

  /**
   * 查询运行的人工任务与提交结果。
   * @param id 外部运行 ID。
   * @returns 人工待办列表。
   */
  @Get('runs/:id/human-tasks')
  humanTasks(@Param('id') id: string) {
    return this.runs().humanTasks(id)
  }

  /**
   * 提交人工待办并把原运行重新入队。
   * @param id 外部运行 ID。
   * @param taskId 外部人工任务 ID。
   * @param body 审批动作、表单值与意见。
   * @returns 提交结果。
   */
  @Post('runs/:id/human-tasks/:taskId/submit')
  submitHumanTask(
    @Param('id') id: string,
    @Param('taskId') taskId: string,
    @Body() body: unknown,
  ) {
    const input = parseBody(submitHumanTaskSchema, body)
    return this.runs().submitHumanTask(id, taskId, {
      ...input,
      submittedBy: this.request.authUser?.username,
    })
  }

  /**
   * 分页查询历史运行事件。
   * @param id 外部运行 ID。
   * @param query after 与 limit。
   * @returns 事件列表。
   */
  @Get('runs/:id/events/page')
  eventsPage(
    @Param('id') id: string,
    @Query() query: Record<string, string>,
  ) {
    return this.runs().eventsPage(
      id,
      Number(query.after ?? query.afterSeq ?? 0),
      Number(query.limit ?? 200),
    )
  }

  /**
   * 以 SSE 推送数据库 backlog 与后续事件。
   * @param id 外部运行 ID。
   * @param request HTTP 请求。
   * @param response SSE 响应。
   * @param query after 序号。
   */
  @Get('runs/:id/events')
  async events(
    @Param('id') id: string,
    @Req() request: ApiRequest,
    @Res() response: ApiResponse,
    @Query() query: Record<string, string>,
  ) {
    const lastHeader = request.headers['last-event-id']
    const initialSeq = Number(
      Array.isArray(lastHeader) ? lastHeader[0] : lastHeader ?? query.after ?? query.afterSeq ?? 0,
    )
    response.setHeader('Content-Type', 'text/event-stream; charset=utf-8')
    response.setHeader('Cache-Control', 'no-cache, no-transform')
    response.setHeader('Connection', 'keep-alive')
    response.setHeader('X-Accel-Buffering', 'no')
    response.flushHeaders()
    let lastSeq = Number.isFinite(initialSeq) ? initialSeq : 0
    let closed = false
    request.on?.('close', () => {
      closed = true
    })
    response.on('close', () => {
      closed = true
    })
    const send = (event: { seq: number; type: string }) => {
      response.write(`id: ${event.seq}\nevent: ${event.type}\ndata: ${JSON.stringify(event)}\n\n`)
      lastSeq = event.seq
    }
    try {
      const backlog = await this.runs().eventsPage(id, lastSeq, 1000)
      backlog.forEach(send)
      while (!closed && !response.writableEnded) {
        const events = await this.runs().eventsPage(id, lastSeq, 100)
        events.forEach(send)
        const run = await this.runs().get(id)
        if (
          ['succeeded', 'failed', 'cancelled'].includes(run.status) &&
          !events.some((event) => ['run.completed', 'run.failed', 'run.cancelled'].includes(event.type))
        ) {
          const event = events.at(-1) ?? {
            seq: lastSeq,
            type: run.status === 'succeeded' ? 'run.completed' : run.status === 'failed' ? 'run.failed' : 'run.cancelled',
          }
          if (event.seq > lastSeq) send(event as { seq: number; type: string })
          break
        }
        if (['succeeded', 'failed', 'cancelled'].includes(run.status)) break
        await new Promise((resolve) => setTimeout(resolve, 450))
      }
      response.end()
    } catch {
      if (!response.writableEnded) response.end()
    }
  }

  /**
   * 请求取消运行。
   * @param id 外部运行 ID。
   * @returns 最新运行状态。
   */
  @Post('runs/:id/cancel')
  cancelRun(@Param('id') id: string) {
    return this.runs().cancel(id)
  }

  /**
   * 使用原定义快照重放运行。
   * @param id 原运行 ID。
   * @returns 新运行摘要。
   */
  @Post('runs/:id/replay')
  replayRun(@Param('id') id: string) {
    return this.runs().replay(id)
  }

  /**
   * 查询知识库列表。
   *
   * @param query 名称搜索与状态筛选。
   * @returns 知识库 DTO 列表。
   */
  @Get('knowledge-bases')
  knowledgeBases(@Query() query: Record<string, string>) {
    return this.knowledge().list({
      search: query.search,
      status: query.status,
    })
  }

  /**
   * 创建知识库。
   *
   * @param body 名称、描述和 embedding 配置。
   * @returns 新知识库 DTO。
   */
  @Post('knowledge-bases')
  @HttpCode(201)
  async createKnowledgeBase(@Body() body: unknown) {
    return this.knowledge().create(parseBody(createKnowledgeBaseSchema, body))
  }

  /**
   * 查询单个知识库。
   *
   * @param id 外部知识库 ID。
   * @returns 知识库 DTO。
   */
  @Get('knowledge-bases/:id')
  getKnowledgeBase(@Param('id') id: string) {
    return this.knowledge().get(id)
  }

  /**
   * 更新知识库名称或描述。
   *
   * @param id 外部知识库 ID。
   * @param body 修改字段。
   * @returns 更新后的知识库 DTO。
   */
  @Patch('knowledge-bases/:id')
  async updateKnowledgeBase(@Param('id') id: string, @Body() body: unknown) {
    return this.knowledge().update(id, parseBody(updateKnowledgeBaseSchema, body))
  }

  /**
   * 删除未被工作流引用的知识库。
   *
   * @param id 外部知识库 ID。
   * @returns 删除确认。
   */
  @Delete('knowledge-bases/:id')
  removeKnowledgeBase(@Param('id') id: string) {
    return this.knowledge().remove(id)
  }

  /**
   * 查询知识库文档。
   *
   * @param id 外部知识库 ID。
   * @param query 文档状态、类型和名称搜索。
   * @returns 文档 DTO 列表。
   */
  @Get('knowledge-bases/:id/documents')
  knowledgeDocuments(
    @Param('id') id: string,
    @Query() query: Record<string, string>,
  ) {
    return this.knowledge().documents(id, {
      status: query.status,
      type: query.type,
      search: query.search,
    })
  }

  /**
   * 接收文档上传。对象存储未配置时返回稳定 503。
   *
   * @returns 当前部署的上传能力状态。
   */
  @Post('knowledge-bases/:id/documents')
  @HttpCode(201)
  @UseInterceptors(
    FileInterceptor('file', {
      limits: { fileSize: 50 * 1024 * 1024 },
      defParamCharset: 'utf8',
    }),
  )
  uploadKnowledgeDocument(
    @Param('id') id: string,
    @UploadedFile() file?: MultipartFile,
  ) {
    if (!file) {
      throw new AppError({
        code: 'KNOWLEDGE_FILE_REQUIRED',
        message: '请选择要上传的文件。',
        status: 400,
      })
    }
    return this.agentApi().uploadDocument(id, {
      filename: file.originalname,
      mime: file.mimetype,
      bytes: file.buffer,
      declaredSize: file.size,
    })
  }

  /**
   * 执行知识库检索测试。
   *
   * @param id 外部知识库 ID。
   * @param body 查询、TopK、阈值和检索模式。
   * @returns 切片、引用和上下文。
   */
  @Post('knowledge-bases/:id/search')
  @HttpCode(200)
  async searchKnowledge(@Param('id') id: string, @Body() body: unknown) {
    return this.knowledgeSearch().search(
      id,
      parseBody(knowledgeSearchSchema, body),
    )
  }

  /**
   * 查询知识库文档、切片和处理状态统计。
   *
   * @param id 外部知识库 ID。
   * @returns 聚合统计。
   */
  @Get('knowledge-bases/:id/stats')
  knowledgeStats(@Param('id') id: string) {
    return this.knowledge().stats(id)
  }

  /**
   * 兼容旧的全文检索验证路径。
   *
   * @param id 外部知识库 ID。
   * @param body query 与 topK。
   * @returns 切片、引用和上下文。
   */
  @Post('knowledge-bases/:id/retrieve')
  @HttpCode(200)
  retrieve(@Param('id') id: string, @Body() body: unknown) {
    const input = parseBody(knowledgeSearchSchema, body)
    return this.knowledgeSearch().search(id, {
      ...input,
      retrievalMode: 'keyword',
    })
  }

  /**
   * 查询文档详情。
   *
   * @param id 外部文档 ID。
   * @returns 文档 DTO。
   */
  @Get('documents/:id')
  document(@Param('id') id: string) {
    return this.knowledge().document(id)
  }

  /**
   * 返回文档原始附件，用于知识库预览。
   *
   * @param id 外部文档 ID。
   * @param response 二进制响应。
   * @returns 原始文件内容。
   */
  @Get('documents/:id/source')
  async documentSource(
    @Param('id') id: string,
    @Res() response: ServerResponse,
  ) {
    const source = await this.knowledge().source(id)
    response.setHeader('Content-Type', source.mime || 'application/octet-stream')
    response.setHeader('Content-Length', String(source.bytes.byteLength))
    response.setHeader(
      'Content-Disposition',
      fileResponseHeaders({
        name: source.name,
        mime: source.mime,
        size: source.sizeBytes,
      })['Content-Disposition'],
    )
    response.setHeader('Cache-Control', 'private, max-age=300')
    response.setHeader('X-Content-Type-Options', 'nosniff')
    response.setHeader(
      'Content-Security-Policy',
      "sandbox; default-src 'none'; img-src 'self' data: blob:; style-src 'unsafe-inline'",
    )
    response.end(source.bytes)
  }

  /**
   * 删除文档、切片与预览记录。
   *
   * @param id 外部文档 ID。
   * @returns 删除确认。
   */
  @Delete('documents/:id')
  removeDocument(@Param('id') id: string) {
    return this.knowledge().removeDocument(id)
  }

  /**
   * 从失败阶段重试文档 ingest。
   *
   * @param id 外部文档 ID。
   * @returns 当前部署的重试能力状态。
   */
  @Post('documents/:id/retry')
  retryDocument(@Param('id') id: string) {
    return this.knowledge().retryDocument(id)
  }

  /**
   * 重建文档索引。
   *
   * @param id 外部文档 ID。
   * @returns 当前部署的重建能力状态。
   */
  @Post('documents/:id/reindex')
  reindexDocument(@Param('id') id: string) {
    return this.knowledge().reindexDocument(id)
  }

  /**
   * 查询知识库入库作业状态。
   *
   * @param id 外部作业 ID。
   * @returns 作业阶段、尝试次数和错误信息。
   */
  @Get('knowledge-ingest-jobs/:id')
  knowledgeIngestJob(@Param('id') id: string) {
    return this.agentApi().getIngestJob(id)
  }

  /**
   * 取消尚未完成的入库作业。
   *
   * @param id 外部作业 ID。
   * @returns 最新作业状态。
   */
  @Post('knowledge-ingest-jobs/:id/cancel')
  @HttpCode(200)
  cancelKnowledgeIngestJob(@Param('id') id: string) {
    return this.agentApi().cancelIngestJob(id)
  }

  /**
   * 分页查询文档切片。
   *
   * @param id 外部文档 ID。
   * @param query offset 与 limit。
   * @returns 切片列表。
   */
  @Get('documents/:id/chunks')
  documentChunks(
    @Param('id') id: string,
    @Query() query: Record<string, string>,
  ) {
    return this.knowledge().chunks(
      id,
      Number(query.offset ?? 0),
      Number(query.limit ?? 100),
    )
  }

  /**
   * 查询文档预览描述。
   *
   * @param id 外部文档 ID。
   * @returns 预览状态和页/工作表元数据。
   */
  @Get('documents/:id/preview')
  documentPreview(@Param('id') id: string) {
    return this.knowledge().preview(id)
  }

  /**
   * 查询模型连接列表，或按 Provider 查询单个连接。
   *
   * @param query 可选的 Provider 与连接 ID。
   * @returns 模型连接列表或单个模型连接 DTO。
   */
  @Get('model-connections/model_setting')
  modelConnections(@Query() query: Record<string, string>) {
    if (query.provider === undefined) return this.modelsRepository().list()
    const selector = parseBody(modelSettingSelectorSchema, query)
    return this.modelsRepository().resolve(selector)
  }

  /**
   * 读取单个模型连接保存的 API Key，仅供编辑表单回显。
   *
   * @param query Provider 与可选连接 ID。
   * @returns 已保存的 API Key 明文；secret_ref 或环境变量兜底时为空。
   */
  @Get('model-connections/model_setting/api-key')
  @Header('Cache-Control', 'no-store')
  revealModelConnectionApiKey(@Query() query: Record<string, string>) {
    const selector = parseBody(modelSettingSelectorSchema, query)
    return this.modelsRepository().revealApiKey(selector)
  }

  /**
   * 创建模型连接。
   *
   * @param body 连接配置、API Key 或 secret_ref。
   * @returns 新建模型连接 DTO。
   */
  @Post('model-connections/model_setting')
  @HttpCode(201)
  async createModelConnection(@Body() body: unknown) {
    return this.modelsRepository().create(parseBody(createModelConnectionSchema, body))
  }

  /**
   * 更新模型连接。
   *
   * @param query Provider 与可选连接 ID。
   * @param body 部分更新字段。
   * @returns 更新后的模型连接 DTO。
   */
  @Patch('model-connections/model_setting')
  async updateModelConnection(
    @Query() query: Record<string, string>,
    @Body() body: unknown,
  ) {
    const selector = parseBody(modelSettingSelectorSchema, query)
    const connection = await this.modelsRepository().resolve(selector)
    return this.modelsRepository().update(
      connection.id,
      parseBody(updateModelConnectionSchema, body),
    )
  }

  /**
   * 删除未被工作流引用的模型连接。
   *
   * @param query Provider 与可选连接 ID。
   * @returns 删除确认。
   */
  @Delete('model-connections/model_setting')
  async removeModelConnection(@Query() query: Record<string, string>) {
    const selector = parseBody(modelSettingSelectorSchema, query)
    const connection = await this.modelsRepository().resolve(selector)
    return this.modelsRepository().remove(connection.id)
  }

  /**
   * 使用真实供应商 endpoint 测试模型连接。
   *
   * @param body Provider 与可选连接 ID。
   * @returns 延迟、模型列表和错误。
   */
  @Post('model-connections/model_setting/test')
  async testModelConnection(@Body() body: unknown) {
    const selector = parseBody(modelSettingSelectorSchema, body)
    const connection = await this.modelsRepository().resolve(selector)
    return this.modelsRepository().test(connection.id)
  }

  /**
   * 从供应商拉取可用模型列表。
   *
   * 支持已保存连接复用凭据，也支持新建表单直接传入 Base URL 与 API Key。
   *
   * @param body Provider、可选连接 ID、Base URL 与 API Key。
   * @returns 可用模型标识列表。
   */
  @Post('model-connections/model_setting/discover-models')
  async discoverModelConnection(@Body() body: unknown) {
    return this.modelsRepository().discover(
      parseBody(discoverModelConnectionSchema, body),
    )
  }

  /**
   * 使用当前模型连接优化系统提示词或用户提示词。
   *
   * @param body 模型连接、原始提示词与提示词类型。
   * @returns 优化后的提示词与模型标识。
   */
  @Post('prompts/optimize')
  async optimizePrompt(@Body() body: unknown) {
    const input = parseBody(optimizePromptSchema, body)
    const connection = await this.modelsRepository().get(input.connectionId)
    const response = await this.modelsRepository().chatCompletion(
      input.connectionId,
      buildPromptOptimizationBody({
        model: connection.model,
        prompt: input.prompt,
        target: input.target,
      }),
    )
    return {
      prompt: readPromptOptimizationText(response),
      model: connection.model,
    }
  }

  /**
   * 兼容旧模型目录路径。
   *
   * @returns 模型连接 DTO 列表。
   */
  @Get('models')
  legacyModels() {
    return this.modelsRepository().list()
  }

  /**
   * 查询出站 MCP Server 列表。
   *
   * @param query 搜索、健康状态和 transport。
   * @returns MCP Server DTO 列表。
   */
  @Get('mcp/servers')
  mcpServers(@Query() query: Record<string, string>) {
    return this.mcp().list({
      search: query.search,
      status: query.status,
      transport: query.transport,
    })
  }

  /**
   * 游标分页查询出站 MCP Server。
   *
   * @param query 搜索、筛选、游标与分页大小。
   * @returns 当前页与下一页游标。
   */
  @Get('mcp/servers/page')
  mcpServerPage(@Query() query: Record<string, string>) {
    const limit = query.limit ? Number(query.limit) : undefined
    return this.mcp().page({
      search: query.search,
      status: query.status,
      transport: query.transport,
      cursor: query.cursor,
      limit: Number.isFinite(limit) ? limit : undefined,
    })
  }

  /**
   * 查询 MCP 市场条目。
   */
  @Get('mcp/market')
  mcpMarketEntries(@Query() query: Record<string, string>) {
    return this.mcpMarket().list({
      q: query.q,
      source: query.source,
      category: query.category,
      auth: query.auth,
      transport: query.transport,
      featured: query.featured,
      sort: query.sort as 'name' | 'updated' | 'featured' | undefined,
      page: query.page ? Number(query.page) : undefined,
      pageSize: query.pageSize ? Number(query.pageSize) : undefined,
    })
  }

  /**
   * 查询官方 Registry 最近同步状态。
   */
  @Get('mcp/market/sync-status')
  mcpMarketSyncStatus() {
    return this.mcpMarket().syncStatus()
  }

  /**
   * 查询 MCP 市场条目详情与版本。
   */
  @Get('mcp/market/:id')
  mcpMarketEntry(@Param('id') id: string) {
    return this.mcpMarket().detail(id)
  }

  /**
   * 管理员触发官方 Registry 全量快照同步。
   */
  @Post('mcp/market/sync')
  @HttpCode(200)
  syncMcpMarket() {
    assertAdmin(this.request.authUser)
    return syncOfficialRegistry(this.mcpMarket())
  }

  /**
   * 创建一次性 MCP 连接计划。
   */
  @Post('mcp/market/:id/connect-plan')
  @HttpCode(201)
  createMcpConnectPlan(@Param('id') id: string, @Body() body: unknown) {
    return this.mcpMarket().createConnectPlan(
      id,
      parseBody(mcpConnectPlanSchema, body ?? {}),
    )
  }

  /**
   * 消费连接计划并测试新建连接。
   */
  @Post('mcp/connections/from-plan')
  @HttpCode(200)
  provisionMcpFromPlan(@Body() body: unknown) {
    return this.mcp().provisionFromPlan(
      parseBody(mcpConnectFromPlanSchema, body).planId,
    )
  }

  /**
   * 手动添加远程 MCP 连接并立即测试。
   */
  @Post('mcp/connections/manual')
  @HttpCode(200)
  manualMcpConnection(@Body() body: unknown) {
    return this.mcp().manualProvision(
      parseBody(mcpManualConnectionSchema, body),
    )
  }

  /**
   * 只刷新连接的工具缓存。
   */
  @Post('mcp/connections/:id/refresh-tools')
  @HttpCode(200)
  refreshMcpConnectionTools(@Param('id') id: string) {
    return this.mcp().refreshTools(id)
  }

  /**
   * 代理查询插件目录。
   *
   * @param query 目录地址、关键词、游标与条数。
   * @returns 目录分页结果。
   */
  @Get('mcp/servers/catalog')
  mcpServerCatalog(@Query() query: Record<string, string>) {
    const limit = query.limit ? Number(query.limit) : undefined
    return fetchCatalogPage(query.catalogUrl ?? query.url ?? '', {
      q: query.q,
      cursor: query.cursor,
      limit: Number.isFinite(limit) ? limit : undefined,
    })
  }

  /**
   * 从插件目录批量导入 MCP Server。
   *
   * @param body 目录地址、插件 id、凭据引用与超时。
   * @returns 每个插件的导入结果。
   */
  @Post('mcp/servers/from-catalog')
  async importMcpServersFromCatalog(@Body() body: unknown) {
    const input = parseBody(importMcpFromCatalogSchema, body)
    const results: Array<Record<string, unknown>> = []
    for (const mcpId of [...new Set(input.mcpIds)]) {
      const slug = mcpId.toLowerCase()
      if (
        /^[a-z0-9][a-z0-9_-]*$/.test(slug) &&
        await this.mcp().existsBySlug(slug)
      ) {
        results.push({
          mcpId,
          status: 'skipped',
          message: '已存在同 slug 的 MCP Server。',
        })
        continue
      }
      try {
        const plugin = await fetchCatalogPlugin(
          input.catalogUrl,
          mcpId,
          input.requestTimeoutMs,
        )
        const created = await this.mcp().create(
          toMcpServerInput(plugin, input.secretRef),
        )
        results.push({ mcpId, status: 'created', serverId: created.id })
      } catch (error) {
        results.push({
          mcpId,
          status: 'failed',
          code: error instanceof AppError ? error.code : 'CATALOG_IMPORT_FAILED',
          message: error instanceof Error ? error.message : String(error),
        })
      }
    }
    return { items: results }
  }

  /**
   * 创建出站 MCP Server。
   *
   * @param body transport、endpoint/command、allowlist 和 secret_ref。
   * @returns 新 Server DTO。
   */
  @Post('mcp/servers')
  @HttpCode(201)
  createMcpServer(@Body() body: unknown) {
    return this.mcp().create(parseBody(createMcpServerSchema, body))
  }

  /**
   * 查询单个出站 MCP Server。
   *
   * @param id 外部 Server ID。
   * @returns Server DTO。
   */
  @Get('mcp/servers/:id')
  mcpServer(@Param('id') id: string) {
    return this.mcp().get(id)
  }

  /**
   * 更新出站 MCP Server。
   *
   * @param id 外部 Server ID。
   * @param body 部分连接配置。
   * @returns 更新后的 Server DTO。
   */
  @Patch('mcp/servers/:id')
  updateMcpServer(@Param('id') id: string, @Body() body: unknown) {
    return this.mcp().update(id, parseBody(updateMcpServerSchema, body))
  }

  /**
   * 删除未被工作流引用的 MCP Server。
   *
   * @param id 外部 Server ID。
   * @returns 删除确认。
   */
  @Delete('mcp/servers/:id')
  removeMcpServer(@Param('id') id: string) {
    return this.mcp().remove(id)
  }

  /**
   * 测试外部 MCP 连接并刷新 tools/list 缓存。
   *
   * @param id 外部 Server ID。
   * @returns 延迟、协议版本与 schema 变化。
   */
  @Post('mcp/servers/:id/test')
  testMcpServer(@Param('id') id: string) {
    return this.mcp().test(id)
  }

  /**
   * 查询已缓存 MCP 工具。
   *
   * @param id 外部 Server ID。
   * @returns 工具 schema 与注解。
   */
  @Get('mcp/servers/:id/tools')
  mcpTools(@Param('id') id: string) {
    return this.mcp().tools(id)
  }

  /**
   * 执行一次不创建工作流运行的 MCP 工具测试。
   *
   * @param id 外部 Server ID。
   * @param tool 工具原始名称。
   * @param body 工具参数。
   * @returns 标准化调用 envelope。
   */
  @Post('mcp/servers/:id/tools/:tool/test')
  testMcpTool(
    @Param('id') id: string,
    @Param('tool') tool: string,
    @Body() body: unknown,
  ) {
    const input = parseBody(mcpToolCallSchema, body)
    return this.mcp().callTool(id, tool, input.arguments)
  }

  /**
   * 停用 MCP Server，保留工具缓存与历史审计。
   *
   * @param id 外部 Server ID。
   * @returns 更新后的 Server DTO。
   */
  @Post('mcp/servers/:id/disable')
  disableMcpServer(@Param('id') id: string) {
    return this.mcp().disable(id)
  }

  /**
   * 查询系统设置中的 MCP 密钥。
   *
   * @returns 不含明文和密文的密钥元数据。
   */
  @Get('mcp/keys')
  mcpKeys() {
    return listManagedMcpKeys(this.database.sql, this.currentUserId())
  }

  /**
   * 读取单个 MCP 密钥明文，仅供编辑表单回显。
   *
   * @param id 密钥 ID。
   * @returns 已解密且可直接用于认证的密钥值。
   */
  @Get('mcp/keys/:id/secret')
  @Header('Cache-Control', 'no-store')
  async revealMcpKey(@Param('id') id: string) {
    const key = await revealManagedMcpKey(
      this.database.sql,
      this.currentUserId(),
      id,
    )
    return { key }
  }

  /**
   * 新增可复用的 MCP 密钥。
   *
   * @param body 密钥名称、认证方式与一次性密钥值。
   * @returns 新建密钥元数据。
   */
  @Post('mcp/keys')
  @HttpCode(201)
  createMcpKey(@Body() body: unknown) {
    const input = parseBody(mcpManagedKeyCreateSchema, body)
    return this.database.sql.begin((transaction) =>
      createManagedMcpKey(transaction, this.currentUserId(), input),
    )
  }

  /**
   * 更新 MCP 密钥元数据或替换密钥值。
   *
   * @param id 密钥 ID。
   * @param body 部分更新字段。
   * @returns 更新后的密钥元数据。
   */
  @Patch('mcp/keys/:id')
  updateMcpKey(@Param('id') id: string, @Body() body: unknown) {
    const input = parseBody(mcpManagedKeyUpdateSchema, body)
    return this.database.sql.begin((transaction) =>
      updateManagedMcpKey(transaction, this.currentUserId(), id, input),
    )
  }

  /**
   * 删除未被连接引用的 MCP 密钥。
   *
   * @param id 密钥 ID。
   * @returns 删除确认。
   */
  @Delete('mcp/keys/:id')
  removeMcpKey(@Param('id') id: string) {
    return removeManagedMcpKey(this.database.sql, this.currentUserId(), id)
  }

  /**
   * 查询模板市场目录。
   *
   * @param query 搜索、分类和排序条件。
   * @returns 模板 DTO 列表。
   */
  @Get('templates')
  templateMarket(@Query() query: Record<string, string>) {
    return this.templates().list({
      search: query.search,
      category: query.category,
      sort: query.sort,
    })
  }

  /**
   * 查询模板详情与全部版本。
   *
   * @param id 模板 ID。
   * @returns 模板 DTO。
   */
  @Get('templates/:id')
  templateDetail(@Param('id') id: string) {
    return this.templates().get(id)
  }

  /**
   * 查询指定模板版本与依赖清单。
   *
   * @param id 模板 ID。
   * @param version 模板版本。
   * @returns 版本 DTO。
   */
  @Get('templates/:id/versions/:version')
  templateVersion(
    @Param('id') id: string,
    @Param('version') version: string,
  ) {
    return this.templates().version(id, version)
  }

  /**
   * 计算并持久化模板克隆计划。
   *
   * @param id 模板 ID。
   * @param body 目标名称与可选版本。
   * @returns 缺失依赖、阻断项和 planId。
   */
  @Post('templates/:id/clone-plan')
  @HttpCode(200)
  templateClonePlan(@Param('id') id: string, @Body() body: unknown) {
    return this.templates().clonePlan(id, parseBody(templateClonePlanSchema, body))
  }

  /**
   * 消费模板克隆计划并创建新草稿。
   *
   * @param id 模板 ID。
   * @param body planId、目标名称与版本。
   * @returns 导入记录与新草稿。
   */
  @Post('templates/:id/clone')
  @HttpCode(201)
  cloneTemplate(@Param('id') id: string, @Body() body: unknown) {
    return this.templates().clone(id, parseBody(templateCloneSchema, body))
  }

  /**
   * 查询模板导入结果。
   *
   * @param id 导入记录 ID。
   * @returns 工作流、依赖与警告快照。
   */
  @Get('template-imports/:id')
  templateImport(@Param('id') id: string) {
    return this.templates().importResult(id)
  }

  /**
   * 查询插件 registry 条目。
   *
   * @param query 关键词、插件类型与 limit。
   * @returns registry 条目 DTO。
   */
  @Get('registry/entries')
  registryEntries(@Query() query: Record<string, string>) {
    return this.plugins().listEntries({
      search: query.search,
      kind: query.kind,
      limit: query.limit ? Number(query.limit) : undefined,
    })
  }

  /**
   * 查询插件 registry 详情和全部版本。
   *
   * @param id registry entry_id。
   * @returns 插件详情 DTO。
   */
  @Get('registry/entries/:id')
  registryEntry(@Param('id') id: string) {
    return this.plugins().getEntry(id)
  }

  /**
   * 从当前用户的插件目录删除卡片。
   *
   * @param id registry entry_id。
   * @returns 删除确认。
   */
  @Delete('registry/entries/:id')
  deleteRegistryEntry(@Param('id') id: string) {
    return this.plugins().dismissEntry(id)
  }

  /**
   * 查询指定 registry 版本的不可变 manifest。
   *
   * @param id registry entry_id。
   * @param version 插件版本。
   * @returns 版本 DTO。
   */
  @Get('registry/entries/:id/versions/:version')
  registryVersion(
    @Param('id') id: string,
    @Param('version') version: string,
  ) {
    return this.plugins().getVersion(id, version)
  }

  /**
   * 计算安装、升级或回滚计划。
   *
   * @param body entryId、action 与 version。
   * @returns 带 planId 的权限和依赖审查结果。
   */
  @Post('registry/install-plan')
  @HttpCode(200)
  registryInstallPlan(@Body() body: unknown) {
    return this.plugins().createInstallPlan(parseBody(pluginInstallPlanSchema, body))
  }

  /**
   * 查询 registry 本地同步状态。
   *
   * @returns 条目、版本和最近同步时间。
   */
  @Get('registry/sync-status')
  registrySyncStatus() {
    return this.plugins().syncStatus()
  }

  /**
   * P1 远程 catalog 同步尚未接入，返回稳定能力错误。
   */
  @Post('registry/sync')
  registrySync() {
    throw new AppError({
      code: 'REGISTRY_REMOTE_SYNC_NOT_IMPLEMENTED',
      message: '远程 registry 同步属于 P1，当前仅提供本地 seed catalog。',
      status: 501,
    })
  }

  /**
   * 查询当前用户的活跃插件安装。
   *
   * @returns 安装生命周期 DTO。
   */
  @Get('plugin-installs')
  pluginInstalls() {
    return this.plugins().listInstalls()
  }

  /**
   * 查询当前 workspace 已启用插件暴露的方法。
   *
   * 工作流节点面板与 Agent 方法选择器共用该接口，避免各自拼装工具描述。
   *
   * @param query enabledOnly=false 时包含已安装但禁用的插件。
   * @returns 可独立添加的方法描述符。
   */
  @Get('plugin-methods')
  pluginMethods(@Query() query: Record<string, string>) {
    return this.plugins().listMethods({
      enabledOnly: query.enabledOnly !== 'false',
    })
  }

  /**
   * 查询插件安装详情。
   *
   * @param id 外部安装 ID。
   * @returns 凭据、权限和影响工作流。
   */
  @Get('plugin-installs/:id')
  pluginInstall(@Param('id') id: string) {
    return this.plugins().getInstall(id)
  }

  /**
   * 查询插件安装审计。
   *
   * @param id 外部安装 ID。
   * @returns 审计事件列表。
   */
  @Get('plugin-installs/:id/audit')
  pluginInstallAudit(@Param('id') id: string) {
    return this.plugins().audits(id)
  }

  /**
   * 直接调试已安装插件方法。
   *
   * 使用与工作流相同的安装校验、凭据解析和执行适配器，返回耗时与归一化结果。
   *
   * @param id 插件 registry 条目 ID。
   * @param methodId 方法 ID。
   * @param body 方法参数。
   * @returns 协议、耗时与执行结果。
   */
  @Post('plugins/:id/methods/:methodId/debug')
  @HttpCode(200)
  debugPlugin(
    @Param('id') id: string,
    @Param('methodId') methodId: string,
    @Body() body: unknown,
  ) {
    const input = parseBody(pluginMethodDebugSchema, body)
    return debugPluginMethod({
      sql: this.database.sql,
      userId: this.currentUserId(),
      entryId: id,
      methodId,
      arguments: input.arguments ?? {},
    })
  }

  /**
   * 按 planId 安装插件。
   *
   * @param body planId、幂等键和高风险确认。
   * @param idempotencyHeader 可选 Idempotency-Key。
   * @returns 安装记录 DTO。
   */
  @Post('plugin-installs')
  @HttpCode(201)
  installPlugin(
    @Body() body: unknown,
    @Headers('idempotency-key') idempotencyHeader?: string,
  ) {
    const input = parseBody(pluginInstallSchema, body)
    return this.plugins().install({
      ...input,
      idempotencyKey: idempotencyHeader ?? input.idempotencyKey,
    })
  }

  /**
   * 启用、禁用或配置插件凭据。
   *
   * @param id 外部安装 ID。
   * @param body 启停或 secret:// 凭据。
   * @returns 更新后的安装 DTO。
   */
  @Patch('plugin-installs/:id')
  updatePluginInstall(@Param('id') id: string, @Body() body: unknown) {
    return this.plugins().updateInstall(id, parseBody(pluginInstallUpdateSchema, body))
  }

  /**
   * 按升级计划切换插件版本。
   *
   * @param id 外部安装 ID。
   * @param body planId 与幂等键。
   * @returns 更新后的安装 DTO。
   */
  @Post('plugin-installs/:id/upgrade')
  @HttpCode(200)
  upgradePlugin(
    @Param('id') id: string,
    @Body() body: unknown,
    @Headers('idempotency-key') idempotencyHeader?: string,
  ) {
    const input = parseBody(pluginLifecycleSchema, body)
    return this.plugins().upgrade(id, {
      ...input,
      idempotencyKey: idempotencyHeader ?? input.idempotencyKey,
    })
  }

  /**
   * 按回滚计划恢复到 previousVersion。
   *
   * @param id 外部安装 ID。
   * @param body planId 与幂等键。
   * @returns 更新后的安装 DTO。
   */
  @Post('plugin-installs/:id/rollback')
  @HttpCode(200)
  rollbackPlugin(
    @Param('id') id: string,
    @Body() body: unknown,
    @Headers('idempotency-key') idempotencyHeader?: string,
  ) {
    const input = parseBody(pluginLifecycleSchema, body)
    return this.plugins().rollback(id, {
      ...input,
      idempotencyKey: idempotencyHeader ?? input.idempotencyKey,
    })
  }

  /**
   * 软卸载插件并保留凭据、权限、运行与审计历史。
   *
   * @param id 外部安装 ID。
   * @returns 卸载确认。
   */
  @Delete('plugin-installs/:id')
  uninstallPlugin(@Param('id') id: string) {
    return this.plugins().uninstall(id)
  }

  /**
   * 导入校验后的 HTTP 或 MCP 插件 JSON 快照。
   *
   * @param body 插件条目、版本、权限和逐方法执行定义。
   * @returns 导入状态、条目与不可变版本。
   */
  @Post('plugins/import')
  @HttpCode(200)
  importPluginSnapshot(@Body() body: unknown) {
    assertAdmin(this.request.authUser)
    const input = parseBody(pluginImportRequestSchema, body)
    return this.plugins().importSnapshot(
      preparePluginSnapshot(input.snapshot),
    )
  }

  /**
   * 搜索 Dify Marketplace 中的工具插件。
   *
   * @param query 关键词、页码、页大小和排序方式。
   * @returns 固定 category=tool 的市场分页。
   */
  @Get('plugins/dify/market')
  difyMarket(@Query() query: Record<string, string>) {
    assertAdmin(this.request.authUser)
    return searchDifyToolPlugins(parseBody(difyMarketQuerySchema, query))
  }

  /**
   * 下载 Dify 插件包并返回静态转换预览。
   *
   * @param query pluginId 与可选 version。
   * @returns 工具状态、凭据、网络权限和可选 JSON 快照。
   */
  @Get('plugins/dify/preview')
  async difyPreview(@Query() query: Record<string, string>) {
    assertAdmin(this.request.authUser)
    const input = parseBody(difyPreviewQuerySchema, query)
    const loaded = await this.loadDifyPreview(input.pluginId, input.version)
    return loaded.preview
  }

  /**
   * 将选中的 Dify 工具方法导入本地 registry。
   *
   * @param body pluginId、可选 version 和 methodIds。
   * @returns 与 JSON 快照导入一致的条目和版本结果。
   */
  @Post('plugins/import/dify')
  @HttpCode(200)
  async importDifyPlugin(@Body() body: unknown) {
    assertAdmin(this.request.authUser)
    const input = parseBody(difyImportRequestSchema, body)
    const { preview, packageBytes, packageIdentifier } =
      await this.loadDifyPreview(input.pluginId, input.version)
    const snapshot = selectReadyMethods(preview, input.methodIds)
    const usesRuntime = preview.tools.some(
      (tool) =>
        input.methodIds.includes(tool.id) && tool.protocol === 'daemon',
    )
    if (usesRuntime) {
      await ensureDifyPluginInstalled({
        packageBytes,
        pluginId: input.pluginId,
        packageIdentifier,
      })
    }
    const prepared = preparePluginSnapshot(snapshot)
    const permissions =
      snapshot.permissions && typeof snapshot.permissions === 'object'
        ? snapshot.permissions as Record<string, unknown>
        : {}
    const allowedKeys = Array.isArray(permissions.secrets)
      ? permissions.secrets.map(String)
      : []
    const requiredKeys = allowedKeys.filter((key) =>
      preview.credentials.find((credential) => credential.key === key)?.required
        !== false,
    )
    const credentials = input.activate
      ? validateDifyActivationCredentials({
          declaredKeys: preview.credentials.map((credential) => credential.key),
          allowedKeys,
          requiredKeys,
          credentials: input.credentials ?? [],
        })
      : []
    const imported = await this.plugins().importSnapshot(prepared)
    if (!input.activate) return imported
    const repository = this.plugins()
    try {
      const activation = await activateImportedDifyPlugin({
        entryId: imported.entry.id,
        version: imported.version.version,
        credentials,
        listInstalls: () => repository.listInstalls(),
        createInstallPlan: (plan) => repository.createInstallPlan(plan),
        install: (install) => repository.install(install),
        updateInstall: (installId, update) =>
          repository.updateInstall(installId, update),
      })
      return { ...imported, ...activation }
    } catch (error) {
      const appError = error instanceof AppError
        ? error
        : new AppError({
            code: 'DIFY_PLUGIN_INSTALL_FAILED',
            message: error instanceof Error ? error.message : String(error),
            status: 500,
          })
      throw new AppError({
        code: appError.code,
        message: appError.message,
        status: appError.status,
        retryable: appError.retryable,
        details: {
          ...appError.details,
          entryId: imported.entry.id,
          imported: true,
        },
        issues: appError.issues,
      })
    }
  }

  /**
   * 兼容旧插件目录路径。
   *
   * @returns registry 条目 DTO。
   */
  @Get('plugins')
  legacyPlugins() {
    return this.plugins().listEntries()
  }

  /**
   * 查询 Skills 目录。
   * @returns Skills DTO。
   */
  @Get('skills')
  skillsCatalog(@Query() query: Record<string, string>) {
    return this.skills().listCatalog({
      q: query.q,
      type: query.type,
      source: query.source,
      visibility: query.visibility,
      official: query.official === '1' || query.official === 'true',
      audit: query.audit,
      sort: query.sort === 'installs' || query.sort === 'updated'
        ? query.sort
        : 'name',
      page: Number(query.page ?? 1) || 1,
      pageSize: Number(query.pageSize ?? 24) || 24,
    })
  }

  /**
   * 查询 skills.sh 网页技能目录。
   *
   * @param query 搜索、分类、来源与分页。
   */
  @Get('skills/web')
  webSkillsCatalog(@Query() query: Record<string, string>) {
    return listWebSkills({
      q: query.q,
      category: query.category,
      source: query.source,
      page: Number(query.page ?? 1) || 1,
      pageSize: Number(query.pageSize ?? 24) || 24,
    })
  }

  /**
   * 查询技能详情。
   *
   * @param id 技能标识。
   */
  @Get('skills/detail')
  skillDetail(@Query('id') id: string) {
    if (!id) {
      throw new AppError({
        code: 'SKILL_ID_REQUIRED',
        message: '缺少技能标识。',
        status: 422,
      })
    }
    return this.skills().detail(id)
  }

  /**
   * 从当前用户的技能目录删除技能；已安装时先卸载。
   *
   * @param id 技能标识。
   * @returns 删除确认。
   */
  @Delete('skills/:id')
  deleteSkill(@Param('id') id: string) {
    return this.skills().dismissCatalogSkill(id)
  }

  /**
   * 预览 GitHub 或 skills.sh 来源中的技能。
   *
   * @param body 来源地址与可选 ref。
   */
  @Post('skill-imports/preview')
  async previewSkillImport(@Body() body: unknown) {
    const input = parseBody(skillSourceInputSchema, body)
    const token = await resolveSkillImportToken(
      this.database.sql,
      this.currentUserId(),
    )
    return buildSkillImportPreview({
      repository: this.skills(),
      sourceUrl: input.sourceUrl,
      ref: input.ref,
      token,
    })
  }

  /**
   * 预览用户上传的本地技能 ZIP。
   *
   * @param file 包含一个或多个 SKILL.md 的压缩包。
   */
  @Post('skill-imports/local')
  @UseInterceptors(
    FileInterceptor('file', {
      limits: { fileSize: 20 * 1024 * 1024 },
      defParamCharset: 'utf8',
    }),
  )
  previewLocalSkillImport(@UploadedFile() file?: MultipartFile) {
    if (!file) {
      throw new AppError({
        code: 'SKILL_FILE_REQUIRED',
        message: '请选择包含 SKILL.md 的技能文件夹或 ZIP 包。',
        status: 400,
      })
    }
    return buildLocalSkillImportPreview({
      repository: this.skills(),
      archiveBytes: file.buffer,
      filename: file.originalname,
      userId: this.currentUserId(),
    })
  }

  /**
   * 创建技能安装计划。
   *
   * @param body 预览与选中的技能。
   */
  @Post('skill-install-plans')
  createSkillInstallPlan(@Body() body: unknown) {
    const input = parseBody(skillInstallPlanInputSchema, body)
    return this.skills().createInstallPlan(input.previewId, input.skillIds)
  }

  /**
   * 按计划安装技能。
   *
   * @param body 计划、幂等键与高风险确认。
   */
  @Post('skill-installs')
  @HttpCode(201)
  installSkills(@Body() body: unknown) {
    return this.skills().install(parseBody(skillInstallInputSchema, body))
  }

  /**
   * 查询已安装技能。
   */
  @Get('skill-installs')
  skillInstalls() {
    return this.skills().listInstalls()
  }

  /**
   * 查询技能安装详情。
   *
   * @param id 外部安装 ID。
   */
  @Get('skill-installs/:id')
  skillInstall(@Param('id') id: string) {
    return this.skills().getInstall(id)
  }

  /**
   * 启用或停用技能。
   *
   * @param id 外部安装 ID。
   * @param body 启停状态。
   */
  @Patch('skill-installs/:id')
  updateSkillInstall(@Param('id') id: string, @Body() body: unknown) {
    return this.skills().updateInstall(
      id,
      parseBody(skillInstallUpdateSchema, body),
    )
  }

  /**
   * 卸载技能。
   *
   * @param id 外部安装 ID。
   */
  @Delete('skill-installs/:id')
  uninstallSkill(@Param('id') id: string) {
    return this.skills().uninstall(id)
  }

  /**
   * 查询技能安装审计。
   *
   * @param id 外部安装 ID。
   */
  @Get('skill-installs/:id/audits')
  skillInstallAudits(@Param('id') id: string) {
    return this.skills().installAudits(id)
  }

  /**
   * 读取安装技能中的文本文件。
   *
   * @param id 外部安装 ID。
   * @param query 文件相对路径。
   */
  @Get('skill-installs/:id/files')
  skillInstallFile(
    @Param('id') id: string,
    @Query('path') path?: string,
  ) {
    return this.skills().fileText(id, path || 'SKILL.md')
  }

  /**
   * 检查技能上游更新。
   *
   * @param id 外部安装 ID。
   */
  @Post('skill-installs/:id/check-update')
  async checkSkillUpdate(@Param('id') id: string) {
    const token = await resolveSkillImportToken(
      this.database.sql,
      this.currentUserId(),
    )
    return buildSkillUpdatePreview({
      repository: this.skills(),
      installId: id,
      token,
    })
  }

  /**
   * 创建技能升级计划。
   *
   * @param id 外部安装 ID。
   * @param body 升级预览。
   */
  @Post('skill-installs/:id/upgrade-plan')
  createSkillUpgradePlan(@Param('id') id: string, @Body() body: unknown) {
    const input = parseBody(skillUpgradePlanInputSchema, body)
    return this.skills().createUpgradePlan(id, input.previewId)
  }

  /**
   * 执行技能升级。
   *
   * @param id 外部安装 ID。
   * @param body 计划、幂等键与高风险确认。
   */
  @Post('skill-installs/:id/upgrade')
  upgradeSkill(@Param('id') id: string, @Body() body: unknown) {
    return this.skills().upgrade(
      id,
      parseBody(skillInstallInputSchema, body),
    )
  }

  /**
   * 授权技能声明的本机二进制在本机 Runner 执行。
   *
   * @param id 外部安装 ID。
   * @param body 用户确认的二进制白名单。
   * @returns 授权标识与范围。
   */
  @Post('skill-installs/:id/runtime-grants')
  @HttpCode(201)
  grantSkillRuntime(@Param('id') id: string, @Body() body: unknown) {
    const input = parseBody(skillRuntimeGrantSchema, body)
    return new LocalRunnerRepository(
      this.database.sql,
      this.currentUserId(),
    ).grantRuntime(id, input.bins)
  }

  /**
   * 为技能声明的受支持依赖创建本机安装任务。
   *
   * @param id 外部安装 ID。
   * @returns 排队后的安装任务。
   */
  @Post('skill-installs/:id/runtime-install')
  @HttpCode(202)
  installSkillRuntime(@Param('id') id: string) {
    return new LocalRunnerRepository(
      this.database.sql,
      this.currentUserId(),
    ).enqueueRuntimeInstall(id)
  }

  /**
   * 查询技能挂载。
   *
   * @param query 按安装或 Agent 过滤。
   */
  @Get('skill-mounts')
  skillMounts(@Query() query: Record<string, string>) {
    return this.skills().listMounts({
      installId: query.installId,
      agentId: query.agentId,
    })
  }

  /**
   * 把技能挂载到 Agent。
   *
   * @param body 安装与 Agent 标识。
   */
  @Post('skill-mounts')
  @HttpCode(201)
  mountSkill(@Body() body: unknown) {
    const input = parseBody(skillMountInputSchema, body)
    return this.skills().mountToAgent(input.installId, input.agentId)
  }

  /**
   * 解除技能挂载。
   *
   * @param id 挂载 ID。
   */
  @Delete('skill-mounts/:id')
  unmountSkill(@Param('id') id: string) {
    return this.skills().unmount(id)
  }
}

/**
 * 原生 Node 请求扩展，用于读取 Nest 已解析的 JSON 请求体。
 */
/**
 * 读取单个请求头值。
 *
 * @param request 原生 HTTP 请求。
 * @param name 小写请求头名。
 * @returns 请求头字符串或 undefined。
 */
function requestHeader(
  request: { headers: Record<string, string | string[] | undefined> },
  name: string,
) {
  const value = request.headers[name]
  return Array.isArray(value) ? value[0] : value
}

/**
 * 读取本机 Runner 独立 token。
 *
 * @param request 当前 HTTP 请求。
 * @returns Bearer 或专用请求头中的 token。
 */
function localRunnerToken(request: AuthenticatedRequest) {
  const authorization = requestHeader(request, 'authorization')
  if (authorization?.startsWith('Bearer ')) {
    return authorization.slice('Bearer '.length).trim()
  }
  return requestHeader(request, 'x-local-runner-token')?.trim() ?? ''
}

/**
 * 读取会话签名密钥，未单独配置时复用加密密钥。
 *
 * @returns 会话签名密钥。
 */
function sessionSecret() {
  const config = loadEnvironment()
  return config.SESSION_SECRET ?? config.ENCRYPTION_KEY
}

/**
 * 判断请求是否通过 HTTPS。
 *
 * @param request 当前请求。
 * @returns 是否应写入 Secure Cookie。
 */
function isSecureRequest(request: AuthenticatedRequest) {
  return request.secure === true
    || requestHeader(request, 'x-forwarded-proto') === 'https'
}

/**
 * 解析请求体并抛出可定位字段的 Zod 错误。
 * @param schema 请求体 schema。
 * @param value 原始请求体。
 * @returns 已校验数据。
 */
function parseBody<T>(schema: ZodType<T>, value: unknown): T {
  const parsed = schema.safeParse(value)
  if (parsed.success) return parsed.data
  throw new AppError({
    code: 'REQUEST_INVALID',
    message: '请求参数未通过校验。',
    status: 400,
    issues: parsed.error.issues.map((issue) => ({
      code: 'REQUEST_INVALID',
      message: issue.message,
      field: issue.path.join('.'),
    })),
  })
}

/**
 * server NestJS 模块。
 */
@Module({
  controllers: [
    AuthController,
    UsersController,
    LocalRunnersController,
    LocalRunnerController,
    ApiController,
  ],
  providers: [DatabaseService],
})
class ServerModule {}

/**
 * 启动控制面服务并优雅关闭数据库连接。
 */
async function bootstrap() {
  configureOutboundProxy()
  const config = loadEnvironment()
  const app = await NestFactory.create(ServerModule, { logger: ['error', 'warn', 'log'] })
  app.enableShutdownHooks()
  app.useGlobalGuards(new AuthGuard(app.get(DatabaseService)))
  app.enableCors({
    origin: config.WEB_ORIGIN,
    credentials: true,
    allowedHeaders: [
      'Content-Type',
      'Idempotency-Key',
      'Last-Event-ID',
      'Authorization',
      'X-API-Key',
      'Mcp-Session-Id',
      'Mcp-Protocol-Version',
      'X-AI-Reflow-Client',
      'X-Local-Runner-Token',
    ],
    exposedHeaders: ['Mcp-Session-Id', 'Mcp-Protocol-Version'],
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
  })
  app.useGlobalFilters(new ApiExceptionFilter())
  await app.listen(config.API_PORT, config.API_HOST)
  console.log(`AI Reflow API 已启动：http://${config.API_HOST}:${config.API_PORT}/api/health`)
}

bootstrap().catch((error) => {
  console.error(error)
  process.exitCode = 1
})
