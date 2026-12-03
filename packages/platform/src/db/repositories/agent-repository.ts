import {
  AppError,
  type AgentCitation,
  type AgentConversationMessage,
  type AgentDefinition,
} from '@ai-reflow/core'
import type { DatabaseClient } from '../client'
import { iso } from './dto'
import { jsonb, notFound, publicId, type Transaction } from './helpers'
import { appendInvocationEventRecord } from './agent-invocation-repository'

export interface AgentRow {
  id: string
  public_id: string
  user_id: string
  name: string
  description: string
  config: AgentDefinition
  revision: number
  status: string
  created_at: Date
  updated_at: Date
}

export interface ConversationRow {
  id: string
  public_id: string
  user_id: string
  agent_id: string
  agent_revision: number
  agent_snapshot: AgentDefinition
  thread_id: string
  title: string
  status: string
  metadata: Record<string, unknown>
  last_message_at: Date | null
  created_at: Date
  updated_at: Date
  agent_name?: string
  agent_public_id?: string
  message_count?: number
  last_message_preview?: string | null
}

export interface AgentMessageRow {
  id: string
  public_id: string
  user_id: string
  conversation_id: string
  invocation_id: string | null
  invocation_public_id?: string | null
  seq: number
  role: 'user' | 'assistant' | 'system'
  content: Record<string, unknown>
  status: string
  citations: AgentCitation[]
  usage: Record<string, unknown>
  error: Record<string, unknown> | null
  created_at: Date
  updated_at: Date
}

export interface AgentCreateInput {
  name: string
  description?: string
  config: AgentDefinition
}

export interface AgentUpdateInput {
  name?: string
  description?: string
  config?: AgentDefinition
  status?: 'draft' | 'active' | 'archived'
}

/**
 * 把 Agent 数据库行投影为 API DTO。
 * @param row Agent 行。
 * @returns 不含内部主键的 Agent DTO。
 */
export function toAgentDto(row: AgentRow) {
  return {
    id: row.public_id,
    name: row.name,
    description: row.description,
    config: row.config,
    revision: row.revision,
    status: row.status,
    createdAt: iso(row.created_at)!,
    updatedAt: iso(row.updated_at)!,
  }
}

/**
 * 把会话行投影为 API DTO。
 * @param row 会话行及可选聚合列。
 * @returns 会话 DTO。
 */
export function toAgentConversationDto(row: ConversationRow) {
  return {
    id: row.public_id,
    agentId: row.agent_public_id ?? row.agent_id,
    agentName: row.agent_name,
    revision: row.agent_revision,
    title: row.title,
    status: row.status,
    messageCount: row.message_count ?? 0,
    preview: row.last_message_preview ?? '',
    lastMessageAt: iso(row.last_message_at),
    createdAt: iso(row.created_at)!,
    updatedAt: iso(row.updated_at)!,
  }
}

/**
 * 把消息行投影为 API DTO。
 * @param row 消息行。
 * @returns 消息 DTO。
 */
export function toAgentMessageDto(row: AgentMessageRow) {
  return {
    id: row.public_id,
    conversationId: row.conversation_id,
    invocationId: row.invocation_public_id ?? row.invocation_id,
    seq: row.seq,
    role: row.role,
    content:
      typeof row.content.text === 'string' ? row.content.text : '',
    status: row.status,
    citations: row.citations,
    usage: row.usage,
    error: row.error,
    createdAt: iso(row.created_at)!,
    updatedAt: iso(row.updated_at)!,
  }
}

/**
 * Agent Profile 的数据访问层。
 */
export class AgentRepository {
  constructor(
    private readonly sql: DatabaseClient,
    private readonly userId: string,
  ) {}

  /**
   * 查询当前 workspace 的 Agent。
   * @param includeArchived 是否包含已归档记录。
   * @returns Agent DTO 列表。
   */
  async list(includeArchived = false) {
    const rows = await this.sql<AgentRow[]>`
      select *
      from agents
      where user_id = ${this.userId}
        ${includeArchived ? this.sql`` : this.sql`and status <> 'archived'`}
      order by updated_at desc
    `
    return rows.map(toAgentDto)
  }

  /**
   * 读取一个 Agent。
   * @param agentId 外部 Agent ID。
   * @returns Agent DTO。
   */
  async get(agentId: string) {
    return toAgentDto(await this.require(agentId))
  }

  /**
   * 创建 Agent，初始 revision 为 1。
   * @param input 名称、描述和配置。
   * @returns 新 Agent DTO。
   */
  async create(input: AgentCreateInput) {
    const [created] = await this.sql<Array<{ public_id: string }>>`
      insert into agents (
        public_id, user_id, name, description, config, revision, status
      )
      values (
        ${publicId('agent')}, ${this.userId}, ${input.name},
        ${input.description ?? ''}, ${jsonb(this.sql, input.config)}, 1, 'active'
      )
      returning public_id
    `
    return this.get(created.public_id)
  }

  /**
   * 更新 Agent；配置变化时 revision 原子递增。
   * @param agentId 外部 Agent ID。
   * @param input 部分更新字段。
   * @returns 更新后的 Agent DTO。
   */
  async update(agentId: string, input: AgentUpdateInput) {
    await this.sql.begin(async (transaction) => {
      const existing = await this.require(agentId, transaction, true)
      await transaction`
        update agents
        set
          name = ${input.name ?? existing.name},
          description = ${input.description ?? existing.description},
          config = ${jsonb(transaction, input.config ?? existing.config)},
          revision = revision + ${input.config ? 1 : 0},
          status = ${input.status ?? existing.status},
          updated_at = now()
        where user_id = ${this.userId} and id = ${existing.id}
      `
    })
    return this.get(agentId)
  }

  /**
   * 归档 Agent，不删除历史会话。
   * @param agentId 外部 Agent ID。
   * @returns 归档结果。
   */
  async archive(agentId: string) {
    await this.update(agentId, { status: 'archived' })
    return { archived: true as const }
  }

  /**
   * 读取创建会话时需要固定的 Agent 快照。
   * @param agentId 外部 Agent ID。
   * @returns 内部 ID、版本和配置。
   */
  async snapshot(agentId: string) {
    const agent = await this.require(agentId)
    if (agent.status !== 'active') {
      throw new AppError({
        code: 'AGENT_NOT_ACTIVE',
        message: 'Agent 已归档，不能创建新会话。',
        status: 409,
      })
    }
    return agent
  }

  private async require(
    agentId: string,
    sql: DatabaseClient | Transaction = this.sql,
    lock = false,
  ) {
    const [row] = await sql<AgentRow[]>`
      select *
      from agents
      where user_id = ${this.userId}
        and public_id = ${agentId}
      ${lock ? sql`for update` : sql``}
      limit 1
    `
    if (!row) throw notFound('Agent')
    return row
  }
}

/**
 * 会话、消息和发送事务的数据访问层。
 */
export class AgentConversationRepository {
  constructor(
    private readonly sql: DatabaseClient,
    private readonly userId: string,
  ) {}

  /**
   * 查询某个 Agent 的会话列表。
   * @param agentId 外部 Agent ID。
   * @returns 会话 DTO 列表。
   */
  async list(agentId: string) {
    const rows = await this.sql<ConversationRow[]>`
      select
        c.*, a.name as agent_name, a.public_id as agent_public_id,
        (
          select count(*)::int
          from agent_messages m
          where m.conversation_id = c.id
        ) as message_count,
        (
          select m.content->>'text'
          from agent_messages m
          where m.conversation_id = c.id
          order by m.seq desc
          limit 1
        ) as last_message_preview
      from agent_conversations c
      join agents a on a.id = c.agent_id
      where c.user_id = ${this.userId}
        and a.public_id = ${agentId}
      order by c.updated_at desc
    `
    return rows.map(toAgentConversationDto)
  }

  /**
   * 新建会话并固定 Agent revision 与快照。
   * @param agentId 外部 Agent ID。
   * @param input 可选标题。
   * @returns 会话 DTO。
   */
  async create(agentId: string, input: { title?: string } = {}) {
    const agent = await new AgentRepository(this.sql, this.userId).snapshot(agentId)
    const conversationPublicId = publicId('conv')
    await this.sql`
      insert into agent_conversations (
        public_id, user_id, agent_id, agent_revision, agent_snapshot,
        thread_id, title, status
      )
      values (
        ${conversationPublicId}, ${this.userId}, ${agent.id},
        ${agent.revision}, ${jsonb(this.sql, agent.config)},
        ${`conversation:${conversationPublicId}`}, ${input.title ?? '新会话'}, 'active'
      )
    `
    return this.get(conversationPublicId)
  }

  /**
   * 查询会话详情。
   * @param conversationId 外部会话 ID。
   * @returns 会话 DTO。
   */
  async get(conversationId: string) {
    const row = await this.require(conversationId)
    return toAgentConversationDto(row)
  }

  /**
   * 重命名或归档会话。
   * @param conversationId 外部会话 ID。
   * @param input 修改字段。
   * @returns 更新后的会话。
   */
  async update(
    conversationId: string,
    input: { title?: string; status?: 'active' | 'archived' },
  ) {
    const row = await this.require(conversationId)
    await this.sql`
      update agent_conversations
      set
        title = ${input.title ?? row.title},
        status = ${input.status ?? row.status},
        updated_at = now()
      where user_id = ${this.userId} and id = ${row.id}
    `
    return this.get(conversationId)
  }

  /**
   * 删除会话及其消息、invocation 记录。
   *
   * @param conversationId 外部会话 ID。
   * @returns 删除确认。
   */
  async remove(conversationId: string) {
    const row = await this.require(conversationId)
    await this.sql`
      delete from agent_conversations
      where user_id = ${this.userId}
        and id = ${row.id}
    `
    return { deleted: true as const }
  }

  /**
   * 分页读取会话消息。
   * @param conversationId 外部会话 ID。
   * @param afterSeq 只读取该序号之后的消息。
   * @param limit 最大条数。
   * @returns 消息 DTO 列表。
   */
  async messages(conversationId: string, afterSeq = 0, limit = 200) {
    const conversation = await this.require(conversationId)
    const rows = await this.sql<AgentMessageRow[]>`
      select m.*, i.public_id as invocation_public_id
      from agent_messages m
      left join agent_invocations i on i.id = m.invocation_id
      where m.user_id = ${this.userId}
        and m.conversation_id = ${conversation.id}
        and m.seq > ${afterSeq}
      order by m.seq
      limit ${Math.min(500, Math.max(1, limit))}
    `
    return rows.map(toAgentMessageDto)
  }

  /**
   * 发送消息并在同一事务内创建 invocation。
   * @param conversationId 外部会话 ID。
   * @param input 消息正文、附件和元数据。
   * @returns 用户消息、助手占位和 invocation 链接。
   */
  async sendMessage(
    conversationId: string,
    input: {
      content: string
      attachments?: Array<Record<string, unknown>>
      metadata?: Record<string, unknown>
      idempotencyKey?: string
    },
  ) {
    if (input.idempotencyKey) {
      const replay = await this.findIdempotentSend(
        conversationId,
        input.idempotencyKey,
      )
      if (replay) return replay
    }
    try {
      return await this.sql.begin(async (transaction) => {
        let conversation = await this.require(
          conversationId,
          transaction,
          true,
        )
        // 同一 key 的并发请求可能在事务外都看不到首条记录。
        // 拿到会话锁后必须再查一次，否则会被 active 检查错误阻断。
        if (input.idempotencyKey) {
          const replay = await this.findIdempotentSend(
            conversationId,
            input.idempotencyKey,
            transaction,
          )
          if (replay) return replay
        }
        if (conversation.status !== 'active') {
          throw new AppError({
            code: 'CONVERSATION_ARCHIVED',
            message: '会话已归档，不能继续发送消息。',
            status: 409,
          })
        }
        conversation =
          (await this.refreshSnapshotIfModelUnavailable(
            conversation,
            transaction,
          )) ?? conversation
        await this.assertNotBusy(transaction, conversation.id)
        const history = await this.history(transaction, conversation.id)
        const [latest] = await transaction<Array<{ seq: number }>>`
          select coalesce(max(seq), 0)::int as seq
          from agent_messages
          where conversation_id = ${conversation.id}
        `
        const userPublicId = publicId('msg')
        const assistantPublicId = publicId('msg')
        const userSeq = latest.seq + 1
        const assistantSeq = userSeq + 1
        await transaction`
          insert into agent_messages (
            public_id, user_id, conversation_id, seq, role, content,
            status, citations, usage
          )
          values (
            ${userPublicId}, ${this.userId}, ${conversation.id}, ${userSeq},
            'user', ${jsonb(transaction, { text: input.content })}, 'completed',
            ${jsonb(transaction, [])}, ${jsonb(transaction, {})}
          )
        `
        await transaction`
          insert into agent_messages (
            public_id, user_id, conversation_id, seq, role, content,
            status, citations, usage
          )
          values (
            ${assistantPublicId}, ${this.userId}, ${conversation.id},
            ${assistantSeq}, 'assistant', ${jsonb(transaction, { text: '' })},
            'pending', ${jsonb(transaction, [])}, ${jsonb(transaction, {})}
          )
        `
        const invocationPublicId = publicId('agi')
        const [invocation] = await transaction<Array<{ id: string }>>`
          insert into agent_invocations (
            public_id, user_id, agent_id, conversation_id, kind, status,
            definition_snapshot, request, thread_id, idempotency_key
          )
          values (
            ${invocationPublicId}, ${this.userId}, ${conversation.agent_id},
            ${conversation.id}, 'chat', 'queued',
            ${jsonb(transaction, conversation.agent_snapshot)},
            ${jsonb(transaction, {
              content: input.content,
              attachments: input.attachments ?? [],
              metadata: input.metadata ?? {},
              userMessageId: userPublicId,
              assistantMessageId: assistantPublicId,
              history,
            })},
            ${conversation.thread_id}, ${input.idempotencyKey ?? null}
          )
          returning id
        `
        await transaction`
          update agent_messages
          set invocation_id = ${invocation.id}
          where conversation_id = ${conversation.id}
            and public_id in (${userPublicId}, ${assistantPublicId})
        `
        await appendInvocationEventRecord(
          transaction,
          this.userId,
          invocation.id,
          'invocation.queued',
          { status: 'queued' },
        )
        await transaction`
          update agent_conversations
          set
            title = case
              when title = '新会话' then left(${input.content}, 40)
              else title
            end,
            last_message_at = now(),
            updated_at = now()
          where id = ${conversation.id}
        `
        const messages = await transaction<AgentMessageRow[]>`
          select m.*, i.public_id as invocation_public_id
          from agent_messages m
          left join agent_invocations i on i.id = m.invocation_id
          where m.conversation_id = ${conversation.id}
            and m.public_id in (${userPublicId}, ${assistantPublicId})
          order by m.seq
        `
        return {
          conversationId,
          userMessageId: userPublicId,
          assistantMessageId: assistantPublicId,
          invocationId: invocationPublicId,
          status: 'queued' as const,
          events: `/api/agent-invocations/${invocationPublicId}/events`,
          messages: messages.map(toAgentMessageDto),
        }
      })
    } catch (error) {
      if (
        input.idempotencyKey &&
        isIdempotencyUniqueViolation(error)
      ) {
        const replay = await this.findIdempotentSend(
          conversationId,
          input.idempotencyKey,
        )
        if (replay) return replay
      }
      throw error
    }
  }

  /**
   * 从指定用户轮次创建新的助手生成。
   * @param conversationId 外部会话 ID。
   * @param userMessageId 外部用户消息 ID。
   * @returns 新 invocation 与助手占位。
   */
  async retryMessage(conversationId: string, userMessageId: string) {
    return this.sql.begin(async (transaction) => {
      let conversation = await this.require(conversationId, transaction, true)
      conversation =
        (await this.refreshSnapshotIfModelUnavailable(
          conversation,
          transaction,
        )) ?? conversation
      await this.assertNotBusy(transaction, conversation.id)
      const [userMessage] = await transaction<AgentMessageRow[]>`
        select *
        from agent_messages
        where user_id = ${this.userId}
          and conversation_id = ${conversation.id}
          and public_id = ${userMessageId}
          and role = 'user'
        limit 1
      `
      if (!userMessage) throw notFound('用户消息')
      const history = await this.history(
        transaction,
        conversation.id,
        userMessage.seq,
      )
      const [latest] = await transaction<Array<{ seq: number }>>`
        select coalesce(max(seq), 0)::int as seq
        from agent_messages
        where conversation_id = ${conversation.id}
      `
      const assistantPublicId = publicId('msg')
      const assistantSeq = latest.seq + 1
      await transaction`
        insert into agent_messages (
          public_id, user_id, conversation_id, seq, role, content,
          status, citations, usage
        )
        values (
          ${assistantPublicId}, ${this.userId}, ${conversation.id},
          ${assistantSeq}, 'assistant', ${jsonb(transaction, { text: '' })},
          'pending', ${jsonb(transaction, [])}, ${jsonb(transaction, {})}
        )
      `
      const invocationPublicId = publicId('agi')
      const content =
        typeof userMessage.content.text === 'string'
          ? userMessage.content.text
          : ''
      const [invocation] = await transaction<Array<{ id: string }>>`
        insert into agent_invocations (
          public_id, user_id, agent_id, conversation_id, kind, status,
          definition_snapshot, request, thread_id
        )
        values (
          ${invocationPublicId}, ${this.userId}, ${conversation.agent_id},
          ${conversation.id}, 'chat', 'queued',
          ${jsonb(transaction, conversation.agent_snapshot)},
          ${jsonb(transaction, {
            content,
            attachments: [],
            metadata: { retryOf: userMessageId },
            userMessageId,
            assistantMessageId: assistantPublicId,
            history,
          })},
          ${conversation.thread_id}
        )
        returning id
      `
      await transaction`
        update agent_messages
        set invocation_id = ${invocation.id}
        where conversation_id = ${conversation.id}
          and public_id = ${assistantPublicId}
      `
      await appendInvocationEventRecord(
        transaction,
        this.userId,
        invocation.id,
        'invocation.queued',
        { status: 'queued', retry: true },
      )
      await transaction`
        update agent_conversations
        set last_message_at = now(), updated_at = now()
        where id = ${conversation.id}
      `
      const messages = await transaction<AgentMessageRow[]>`
        select * from agent_messages
        where conversation_id = ${conversation.id}
          and public_id = ${assistantPublicId}
      `
      return {
        conversationId,
        userMessageId,
        assistantMessageId: assistantPublicId,
        invocationId: invocationPublicId,
        status: 'queued' as const,
        events: `/api/agent-invocations/${invocationPublicId}/events`,
        messages: messages.map(toAgentMessageDto),
      }
    })
  }

  /**
   * 更新助手消息的流式草稿。
   * @param messageId 外部消息 ID。
   * @param text 当前累计文本。
   */
  async updateAssistantDraft(
    messageId: string,
    text: string,
    claim?: { workerId: string; attempt: number },
  ) {
    const [updated] = await this.sql<Array<{ public_id: string }>>`
      update agent_messages m
      set
        content = ${jsonb(this.sql, { text })},
        status = 'streaming',
        updated_at = now()
      where m.user_id = ${this.userId}
        and m.public_id = ${messageId}
        and m.role = 'assistant'
        ${claim
          ? this.sql`and exists (
              select 1
              from agent_invocations i
              where i.id = m.invocation_id
                and i.user_id = m.user_id
                and i.status = 'running'
                and i.worker_id = ${claim.workerId}
                and i.attempts = ${claim.attempt}
                and (
                  i.lease_expires_at is null
                  or i.lease_expires_at > now()
                )
            )`
          : this.sql``}
      returning m.public_id
    `
    return Boolean(updated)
  }

  /**
   * 完成、失败或取消助手消息。
   * @param messageId 外部消息 ID。
   * @param input 最终内容、引用、usage 和错误。
   */
  async completeAssistantMessage(
    messageId: string,
    input: {
      text: string
      status: 'completed' | 'failed' | 'cancelled'
      citations?: AgentCitation[]
      usage?: Record<string, unknown>
      error?: Record<string, unknown>
    },
    claim?: { workerId: string; attempt: number },
  ) {
    const [updated] = await this.sql<Array<{ public_id: string }>>`
      update agent_messages m
      set
        content = ${jsonb(this.sql, { text: input.text })},
        status = ${input.status},
        citations = ${jsonb(this.sql, input.citations ?? [])},
        usage = ${jsonb(this.sql, input.usage ?? {})},
        error = ${input.error ? jsonb(this.sql, input.error) : null},
        updated_at = now()
      where m.user_id = ${this.userId}
        and m.public_id = ${messageId}
        and m.role = 'assistant'
        ${claim
          ? this.sql`and exists (
              select 1
              from agent_invocations i
              where i.id = m.invocation_id
                and i.user_id = m.user_id
                and i.status = 'running'
                and i.worker_id = ${claim.workerId}
                and i.attempts = ${claim.attempt}
                and (
                  i.lease_expires_at is null
                  or i.lease_expires_at > now()
                )
            )`
          : this.sql``}
      returning m.public_id
    `
    if (!updated) return false
    await this.sql`
      update agent_conversations c
      set last_message_at = now(), updated_at = now()
      from agent_messages m
      where m.public_id = ${messageId}
        and m.user_id = ${this.userId}
        and m.conversation_id = c.id
    `
    return true
  }

  private async require(
    conversationId: string,
    sql: DatabaseClient | Transaction = this.sql,
    lock = false,
  ) {
    const [row] = await sql<ConversationRow[]>`
      select c.*, a.name as agent_name, a.public_id as agent_public_id
      from agent_conversations c
      join agents a on a.id = c.agent_id
      where c.user_id = ${this.userId}
        and c.public_id = ${conversationId}
      ${lock ? sql`for update of c` : sql``}
      limit 1
    `
    if (!row) throw notFound('会话')
    return row
  }

  /**
   * 会话快照中的模型连接失效时，续接到 Agent 当前 revision。
   *
   * 只有旧连接不存在或已禁用，且 Agent 当前连接可用时才更新，避免改变
   * 仍正常工作的固定快照。
   *
   * @param conversation 当前会话。
   * @param transaction 发送消息事务。
   * @returns 已续接的会话；无需续接时返回 undefined。
   */
  private async refreshSnapshotIfModelUnavailable(
    conversation: ConversationRow,
    transaction: Transaction,
  ) {
    const [updated] = await transaction<ConversationRow[]>`
      update agent_conversations c
      set
        agent_revision = a.revision,
        agent_snapshot = a.config,
        updated_at = now()
      from agents a
      where c.id = ${conversation.id}
        and c.user_id = ${this.userId}
        and a.id = c.agent_id
        and a.user_id = c.user_id
        and a.status = 'active'
        and not exists (
          select 1
          from model_connections m
          where m.user_id = c.user_id
            and m.public_id = c.agent_snapshot->>'modelConnectionId'
            and m.enabled = true
        )
        and exists (
          select 1
          from model_connections m
          where m.user_id = a.user_id
            and m.public_id = a.config->>'modelConnectionId'
            and m.enabled = true
        )
      returning c.*
    `
    return updated
  }

  private async assertNotBusy(
    transaction: Transaction,
    conversationInternalId: string,
  ) {
    const [active] = await transaction<Array<{ public_id: string }>>`
      select public_id
      from agent_invocations
      where user_id = ${this.userId}
        and conversation_id = ${conversationInternalId}
        and status in ('queued', 'running', 'waiting')
      limit 1
    `
    if (active) {
      throw new AppError({
        code: 'CONVERSATION_BUSY',
        message: '当前会话已有正在执行的回答，请等待完成或先停止。',
        status: 409,
        details: { invocationId: active.public_id },
      })
    }
  }

  private async history(
    transaction: Transaction,
    conversationInternalId: string,
    beforeSeq?: number,
  ): Promise<AgentConversationMessage[]> {
    const rows = await transaction<AgentMessageRow[]>`
      select *
      from agent_messages
      where user_id = ${this.userId}
        and conversation_id = ${conversationInternalId}
        ${beforeSeq ? transaction`and seq < ${beforeSeq}` : transaction``}
        and status = 'completed'
        and role in ('user', 'assistant')
      order by seq desc
      limit 40
    `
    return rows.reverse().map((row) => ({
      role: row.role,
      content: typeof row.content.text === 'string' ? row.content.text : '',
      citations: row.citations,
      createdAt: iso(row.created_at),
    }))
  }

  private async findIdempotentSend(
    conversationId: string,
    idempotencyKey: string,
    sql: DatabaseClient | Transaction = this.sql,
  ) {
    const [row] = await sql<Array<{
      public_id: string
      conversation_public_id: string
      status: string
      request: Record<string, unknown>
    }>>`
      select
        i.public_id, c.public_id as conversation_public_id,
        i.status, i.request
      from agent_invocations i
      join agent_conversations c on c.id = i.conversation_id
      where i.user_id = ${this.userId}
        and i.idempotency_key = ${idempotencyKey}
      limit 1
    `
    if (!row) return null
    if (row.conversation_public_id !== conversationId) {
      throw new AppError({
        code: 'IDEMPOTENCY_KEY_CONFLICT',
        message: '该 Idempotency-Key 已用于其他会话。',
        status: 409,
      })
    }
    const userMessageId = stringValue(row.request.userMessageId)
    const assistantMessageId = stringValue(
      row.request.assistantMessageId,
    )
    if (!userMessageId || !assistantMessageId) return null
    const messages = await sql<AgentMessageRow[]>`
      select *
      from agent_messages
      where user_id = ${this.userId}
        and conversation_id = (
          select id from agent_conversations
          where user_id = ${this.userId}
            and public_id = ${conversationId}
        )
        and public_id in (${userMessageId}, ${assistantMessageId})
      order by seq
    `
    return {
      conversationId,
      userMessageId,
      assistantMessageId,
      invocationId: row.public_id,
      status: row.status,
      events: `/api/agent-invocations/${row.public_id}/events`,
      messages: messages.map(toAgentMessageDto),
    }
  }
}

function stringValue(value: unknown) {
  return typeof value === 'string' && value ? value : undefined
}

function isIdempotencyUniqueViolation(error: unknown) {
  if (!error || typeof error !== 'object') return false
  const record = error as {
    code?: unknown
    constraint?: unknown
    constraint_name?: unknown
  }
  return (
    record.code === '23505' &&
    (record.constraint ===
      'uq_agent_invocations_user_idempotency' ||
      record.constraint_name ===
        'uq_agent_invocations_user_idempotency')
  )
}
