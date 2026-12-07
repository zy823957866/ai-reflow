import {
  AppError,
  compactJsonValue,
  redact,
  toRunError,
  type HumanTask,
  type NodeRunStatus,
  type RunEvent,
  type RunRecord,
  type RunStatus,
  type WorkflowCheckpoint,
  type WorkflowDefinition,
  type WorkflowResume,
  type WorkflowSuspension,
} from '@ai-reflow/core'
import type { DatabaseClient } from '../client'
import {
  iso,
  toNodeRuns,
  toHumanTask,
  toRunEvent,
  toRunRecord,
  type HumanTaskRow,
  type NodeRunRow,
  type RunEventRow,
  type RunRow,
} from './dto'
import { jsonb, notFound, publicId, type Transaction } from './helpers'

export interface RunListQuery {
  workflowId?: string
  versionId?: string
  status?: string
  kind?: string
  trigger?: string
  search?: string
  limit?: number
}

export interface ClaimedRun {
  id: string
  publicId: string
  userId: string
  workflowPublicId: string
  workflowVersionId: string | null
  definition: WorkflowDefinition
  runKind: RunRecord['runKind']
  trigger: RunRecord['trigger']
  input: Record<string, unknown>
  metadata: Record<string, unknown>
  checkpoint?: WorkflowCheckpoint
  resume?: WorkflowResume
}

/**
 * 运行、节点、事件、取消和 worker 领取的数据访问层。
 */
export class RunRepository {
  /**
   * 创建运行仓库；传入 null 时仅用于跨用户领取队列。
   *
   * @param sql PostgreSQL 连接。
   * @param userId 当前用户内部 ID。
   */
  constructor(
    private readonly sql: DatabaseClient,
    private readonly userId: string | null = null,
  ) {}

  /**
   * 读取已绑定的用户 ID，防止全局队列实例执行用户数据方法。
   *
   * @returns 当前用户 ID。
   */
  private get scopeUserId() {
    if (!this.userId) {
      throw new Error('USER_SCOPE_REQUIRED: 该操作需要明确的用户作用域。')
    }
    return this.userId
  }

  /**
   * 查询运行列表。
   * @param query 工作流、版本、状态、类型和关键词筛选。
   * @returns 按创建时间倒序的运行 DTO。
   */
  async list(query: RunListQuery = {}): Promise<RunRecord[]> {
    const rows = await this.sql<RunRow[]>`
      select
        r.*, w.public_id as workflow_public_id, w.name as workflow_name,
        v.public_id as version_public_id, v.version
      from runs r
      join workflows w on w.id = r.workflow_id
      left join workflow_versions v on v.id = r.workflow_version_id
      where r.user_id = ${this.scopeUserId}
        ${query.workflowId
          ? this.sql`and w.public_id = ${query.workflowId}`
          : this.sql``}
      order by r.created_at desc
      limit ${Math.min(500, Math.max(1, query.limit ?? 200))}
    `
    const searchText = query.search?.trim().toLowerCase()
    const filtered = rows.filter((row) => {
      if (query.workflowId && row.workflow_public_id !== query.workflowId) return false
      if (query.versionId && row.version_public_id !== query.versionId) return false
      if (query.status && row.status !== query.status) return false
      if (query.kind && row.run_kind !== query.kind) return false
      if (query.trigger && row.trigger !== query.trigger) return false
      if (!searchText) return true
      return (
        row.public_id.toLowerCase().includes(searchText) ||
        row.workflow_name.toLowerCase().includes(searchText) ||
        String(row.error?.code ?? '').toLowerCase().includes(searchText)
      )
    })
    if (!filtered.length) return []
    const nodeRows = await this.nodeRowsForRuns(filtered.map((row) => row.id))
    return filtered.map((row) =>
      toRunRecord(row, nodeRows.filter((node) => node.run_id === row.id)),
    )
  }

  /**
   * 读取单次运行与节点明细。
   * @param runId 外部运行 ID。
   * @returns 运行 DTO。
   */
  async get(runId: string): Promise<RunRecord> {
    const row = await this.requireRunRow(runId)
    const [nodeRows, taskRows] = await Promise.all([
      this.sql<NodeRunRow[]>`
        select * from node_runs
        where user_id = ${this.scopeUserId} and run_id = ${row.id}
        order by created_at, node_id, attempt
      `,
      this.sql<HumanTaskRow[]>`
        select *
        from human_tasks
        where user_id = ${this.scopeUserId} and run_id = ${row.id}
        order by created_at desc
      `,
    ])
    return toRunRecord(row, nodeRows, taskRows)
  }

  /**
   * 查询单次运行的节点执行记录。
   * @param runId 外部运行 ID。
   * @returns 节点运行 DTO 列表。
   */
  async nodeRuns(runId: string) {
    const run = await this.requireRunRow(runId)
    const rows = await this.sql<NodeRunRow[]>`
      select * from node_runs
      where user_id = ${this.scopeUserId} and run_id = ${run.id}
      order by created_at, node_id, attempt
    `
    return toNodeRuns(rows)
  }

  /**
   * 分页读取已落库的运行事件。
   * @param runId 外部运行 ID。
   * @param afterSeq 只返回大于该序号的事件。
   * @param limit 最大返回条数。
   * @returns 有序事件列表。
   */
  async eventsPage(runId: string, afterSeq = 0, limit = 200): Promise<RunEvent[]> {
    const run = await this.requireRunRow(runId)
    const rows = await this.sql<RunEventRow[]>`
      select
        e.seq, e.type, e.node_id, e.attempt, e.status, e.payload, e.created_at,
        ${runId}::text as run_public_id
      from run_events e
      where e.user_id = ${this.scopeUserId}
        and e.run_id = ${run.id}
        and e.seq > ${afterSeq}
      order by e.seq
      limit ${Math.min(1000, Math.max(1, limit))}
    `
    return rows.map(toRunEvent)
  }

  /**
   * 取消排队中或运行中的任务。
   * @param runId 外部运行 ID。
   * @returns 更新后的跨运行状态。
   */
  async cancel(runId: string): Promise<{ runId: string; status: RunStatus }> {
    return this.sql.begin(async (transaction) => {
      const [run] = await transaction<RunRow[]>`
        select
          r.*, w.public_id as workflow_public_id, w.name as workflow_name,
          v.public_id as version_public_id, v.version
        from runs r
        join workflows w on w.id = r.workflow_id
        left join workflow_versions v on v.id = r.workflow_version_id
        where r.user_id = ${this.scopeUserId}
          and r.public_id = ${runId}
        for update of r
      `
      if (!run) throw notFound('运行')
      if (['succeeded', 'failed', 'cancelled'].includes(run.status)) {
        return { runId, status: run.status }
      }
      const status: RunStatus =
        run.status === 'queued' || run.status === 'waiting'
          ? 'cancelled'
          : run.status
      await transaction`
        update runs
        set
          status = ${status},
          cancel_requested_at = now(),
          finished_at = case when ${status} = 'cancelled' then now() else finished_at end,
          duration_ms = case when ${status} = 'cancelled'
            then greatest(0, floor(extract(epoch from (now() - created_at)) * 1000))::int
            else duration_ms end,
          updated_at = now()
        where id = ${run.id}
      `
      if (status === 'cancelled') {
        await this.appendEventInTransaction(transaction, run.id, runId, {
          type: 'run.cancelled',
          status: 'cancelled',
          payload: { code: 'RUN_CANCELLED', message: '运行已取消。' },
        })
        await transaction`
          update node_runs
          set status = 'cancelled', finished_at = now(), updated_at = now()
          where run_id = ${run.id}
            and status in ('pending', 'running', 'waiting')
        `
        await transaction`
          update human_tasks
          set status = 'cancelled', updated_at = now()
          where run_id = ${run.id}
            and status = 'waiting'
        `
        await transaction`
          delete from run_checkpoints
          where run_id = ${run.id}
        `
      }
      return { runId, status }
    })
  }

  /**
   * 把运行挂起到人工待办，持久化检查点并释放 worker 租约。
   *
   * @param run 已领取运行。
   * @param suspension 人工挂起信息。
   * @param checkpoint 可恢复的引擎状态。
   * @returns 新建的人工待办。
   */
  async suspendRun(
    run: ClaimedRun,
    suspension: WorkflowSuspension,
    checkpoint: WorkflowCheckpoint,
  ): Promise<HumanTask> {
    return this.sql.begin(async (transaction) => {
      await transaction`
        update runs
        set
          status = 'waiting',
          worker_id = null,
          lease_expires_at = null,
          updated_at = now()
        where id = ${run.id}
          and status = 'running'
      `
      await transaction`
        insert into run_checkpoints (
          run_id, user_id, state, waiting_node_id, waiting_attempt, updated_at
        )
        values (
          ${run.id}, ${this.scopeUserId}, ${jsonb(transaction, checkpoint)},
          ${suspension.nodeId}, ${suspension.attempt}, now()
        )
        on conflict (run_id) do update
        set
          state = excluded.state,
          waiting_node_id = excluded.waiting_node_id,
          waiting_attempt = excluded.waiting_attempt,
          updated_at = now()
      `
      const expiresAt =
        suspension.task.timeoutPolicy !== 'wait'
        && suspension.task.timeoutMs
          ? new Date(Date.now() + suspension.task.timeoutMs).toISOString()
          : null
      const [row] = await transaction<HumanTaskRow[]>`
        insert into human_tasks (
          public_id, user_id, run_id, node_id, attempt, status, mode, title,
          description, form_schema, decision_options, assignee, timeout_policy,
          timeout_ms, expires_at, payload
        )
        values (
          ${publicId('ht')}, ${this.scopeUserId}, ${run.id},
          ${suspension.nodeId}, ${suspension.attempt}, 'waiting',
          ${suspension.task.mode}, ${suspension.task.title},
          ${suspension.task.description ?? null},
          ${jsonb(transaction, suspension.task.formSchema ?? {})},
          ${jsonb(transaction, suspension.task.decisionOptions)},
          ${suspension.task.assignee ?? null},
          ${suspension.task.timeoutPolicy},
          ${suspension.task.timeoutMs ?? null},
          ${expiresAt},
          ${jsonb(transaction, suspension.task.payload ?? {})}
        )
        returning *
      `
      await this.appendEventInTransaction(
        transaction,
        run.id,
        run.publicId,
        {
          type: 'run.waiting',
          status: 'waiting',
          payload: {
            nodeId: suspension.nodeId,
            taskId: row.public_id,
            title: row.title,
          },
        },
      )
      return toHumanTask(
        { ...row, run_public_id: run.publicId },
        run.publicId,
      )
    })
  }

  /**
   * 查询运行的人工待办。
   *
   * @param runId 外部运行 ID。
   * @returns 按创建时间倒序的待办。
   */
  async humanTasks(runId: string): Promise<HumanTask[]> {
    const run = await this.requireRunRow(runId)
    const rows = await this.sql<HumanTaskRow[]>`
      select *
      from human_tasks
      where user_id = ${this.scopeUserId}
        and run_id = ${run.id}
      order by created_at desc
    `
    return rows.map((row) => toHumanTask(row, run.public_id))
  }

  /**
   * 处理已到期的人工待办。
   *
   * `timeout` 策略把原运行重新入队并走 timeout 分支；
   * `fail` 策略直接结束原运行。
   *
   * @param limit 单次最多处理的待办数量。
   * @returns 已处理的待办数量。
   */
  async expireHumanTasks(limit = 50): Promise<number> {
    return this.sql.begin(async (transaction) => {
      const tasks = await transaction<HumanTaskRow[]>`
        select t.*, r.public_id as run_public_id
        from human_tasks t
        join runs r on r.id = t.run_id
        where t.status = 'waiting'
          and t.expires_at is not null
          and t.expires_at <= now()
        order by t.expires_at
        for update of t skip locked
        limit ${Math.min(500, Math.max(1, limit))}
      `
      for (const task of tasks) {
        const submission = {
          action: 'timeout' as const,
          values: {},
          comment: '人工任务已超时。',
        }
        await transaction`
          update human_tasks
          set
            status = 'timed_out',
            submission = ${jsonb(transaction, submission)},
            submitted_at = now(),
            updated_at = now()
          where id = ${task.id}
            and status = 'waiting'
        `
        if (task.timeout_policy === 'fail') {
          const error = {
            code: 'HUMAN_TASK_TIMEOUT',
            message: `人工任务「${task.title}」等待超时。`,
            nodeId: task.node_id,
            retryable: false,
          }
          await transaction`
            update runs
            set
              status = 'failed',
              error = ${jsonb(transaction, error)},
              finished_at = now(),
              duration_ms = greatest(
                0,
                floor(extract(epoch from (now() - coalesce(started_at, created_at))) * 1000)
              )::int,
              worker_id = null,
              lease_expires_at = null,
              updated_at = now()
            where id = ${task.run_id}
              and status = 'waiting'
          `
          await transaction`
            delete from run_checkpoints
            where run_id = ${task.run_id}
          `
          await this.appendEventInTransaction(
            transaction,
            task.run_id,
            task.run_public_id!,
            {
              type: 'run.failed',
              nodeId: task.node_id,
              attempt: task.attempt,
              status: 'failed',
              payload: { error },
            },
            task.user_id,
          )
          continue
        }
        await transaction`
          update runs
          set
            status = 'queued',
            worker_id = null,
            lease_expires_at = null,
            updated_at = now()
          where id = ${task.run_id}
            and status = 'waiting'
        `
        await this.appendEventInTransaction(
          transaction,
          task.run_id,
          task.run_public_id!,
          {
            type: 'human.task.timed_out',
            nodeId: task.node_id,
            attempt: task.attempt,
            payload: {
              taskId: task.public_id,
              timeoutPolicy: task.timeout_policy,
            },
          },
          task.user_id,
        )
      }
      return tasks.length
    })
  }

  /**
   * 提交人工待办并把原运行重新入队。
   *
   * @param runId 外部运行 ID。
   * @param taskId 外部待办 ID。
   * @param input 审批动作、表单值和意见。
   * @returns 提交结果；重复提交返回 replayed。
   */
  async submitHumanTask(
    runId: string,
    taskId: string,
    input: {
      action?: string
      values?: Record<string, unknown>
      comment?: string
      submittedBy?: string
    },
  ) {
    return this.sql.begin(async (transaction) => {
      const [task] = await transaction<HumanTaskRow[]>`
        select t.*, r.public_id as run_public_id
        from human_tasks t
        join runs r on r.id = t.run_id
        where t.user_id = ${this.scopeUserId}
          and r.user_id = ${this.scopeUserId}
          and r.public_id = ${runId}
          and t.public_id = ${taskId}
        for update of t
      `
      if (!task) {
        throw new AppError({
          code: 'HUMAN_TASK_NOT_FOUND',
          message: '人工任务不存在。',
          status: 404,
        })
      }
      if (task.status === 'completed') {
        return {
          runId,
          taskId,
          status: 'completed' as const,
          replayed: true,
        }
      }
      if (task.status !== 'waiting') {
        throw new AppError({
          code: 'HUMAN_TASK_CLOSED',
          message: '人工任务已结束，不能再次提交。',
          status: 409,
        })
      }
      const decisionOptions = Array.isArray(task.decision_options)
        ? task.decision_options
          .filter((item): item is 'approved' | 'rejected' =>
            item === 'approved' || item === 'rejected',
          )
        : []
      const action = String(input.action ?? '').trim()
      if (!decisionOptions.includes(action as 'approved' | 'rejected')) {
        throw new AppError({
          code: 'HUMAN_TASK_ACTION_INVALID',
          message: '审批动作不在待办允许范围内。',
          status: 422,
        })
      }
      const submission = {
        action,
        values: input.values ?? {},
        comment: input.comment ?? '',
      }
      await transaction`
        update human_tasks
        set
          status = 'completed',
          submission = ${jsonb(transaction, submission)},
          submitted_by = ${input.submittedBy ?? null},
          submitted_at = now(),
          updated_at = now()
        where id = ${task.id}
          and status = 'waiting'
      `
      await transaction`
        update runs
        set
          status = 'queued',
          worker_id = null,
          lease_expires_at = null,
          cancel_requested_at = null,
          updated_at = now()
        where id = ${task.run_id}
          and status = 'waiting'
      `
      await this.appendEventInTransaction(
        transaction,
        task.run_id,
        runId,
        {
          type: 'human.task.submitted',
          nodeId: task.node_id,
          attempt: task.attempt,
          payload: {
            taskId,
            action,
            comment: submission.comment,
            submittedBy: input.submittedBy,
          },
        },
      )
      return {
        runId,
        taskId,
        status: 'completed' as const,
        replayed: false,
      }
    })
  }

  /**
   * 使用原定义快照和输入创建重放运行。
   * @param runId 原运行 ID。
   * @returns 新运行摘要。
   */
  async replay(runId: string) {
    const original = await this.requireRunRow(runId)
    const [created] = await this.sql<{ public_id: string }[]>`
      insert into runs (
        public_id, user_id, workflow_id, workflow_version_id,
        definition_snapshot, run_kind, trigger, status, input, metadata
      )
      values (
        ${publicId('run')}, ${this.scopeUserId}, ${original.workflow_id},
        ${original.workflow_version_id}, ${jsonb(this.sql, original.definition_snapshot)},
        ${original.run_kind}, 'replay', 'queued', ${jsonb(this.sql, original.input)},
        ${jsonb(this.sql, {
          ...original.metadata,
          replayedFrom: original.public_id,
          frozenAt: new Date().toISOString(),
        })}
      )
      returning public_id
    `
    return {
      runId: created.public_id,
      workflowVersionId: original.version_public_id ?? undefined,
      runKind: original.run_kind,
      trigger: 'replay' as const,
      status: 'queued' as const,
      links: {
        detail: `/runs/${created.public_id}`,
        events: `/api/runs/${created.public_id}/events`,
      },
    }
  }

  /**
   * worker 使用 SKIP LOCKED 原子领取最早的排队运行。
   * @param workerId worker 实例标识。
   * @param leaseMs 租约毫秒数。
   * @returns 已领取运行或 null。
   */
  async claimNext(workerId: string, leaseMs = 60_000): Promise<ClaimedRun | null> {
    return this.sql.begin(async (transaction) => {
      const [locked] = await transaction<Array<{ id: string }>>`
        select id
        from runs
        where ${this.userId
          ? transaction`user_id = ${this.userId}`
          : transaction`true`}
          and status = 'queued'
        order by created_at
        for update skip locked
        limit 1
      `
      if (!locked) return null
      const [run] = await transaction<RunRow[]>`
        select
          r.*, w.public_id as workflow_public_id, w.name as workflow_name,
          v.public_id as version_public_id, v.version
        from runs r
        join workflows w on w.id = r.workflow_id
        left join workflow_versions v on v.id = r.workflow_version_id
        where r.id = ${locked.id}
          ${this.userId
            ? transaction`and r.user_id = ${this.userId}`
            : transaction``}
        limit 1
      `
      if (!run) return null
      await transaction`
        update runs
        set
          status = 'running',
          started_at = coalesce(started_at, now()),
          worker_id = ${workerId},
          lease_expires_at = now() + (${leaseMs} * interval '1 millisecond'),
          updated_at = now()
        where id = ${run.id}
      `
      const [checkpointRow] = await transaction<Array<{
        state: WorkflowCheckpoint
        waiting_node_id: string
        waiting_attempt: number
      }>>`
        select state, waiting_node_id, waiting_attempt
        from run_checkpoints
        where run_id = ${run.id}
        limit 1
      `
      let resume: WorkflowResume | undefined
      if (checkpointRow) {
        const [task] = await transaction<HumanTaskRow[]>`
          select *
          from human_tasks
          where run_id = ${run.id}
            and node_id = ${checkpointRow.waiting_node_id}
            and attempt = ${checkpointRow.waiting_attempt}
            and status in ('completed', 'timed_out')
          order by submitted_at desc
          limit 1
        `
        if (task?.submission) {
          resume = {
            nodeId: checkpointRow.waiting_node_id,
            attempt: checkpointRow.waiting_attempt,
            output: {
              submitted: task.submission,
              decision: task.submission.action,
              comment: task.submission.comment,
              submittedBy: task.submitted_by,
              submittedAt: task.submitted_at ? iso(task.submitted_at) : undefined,
            },
            handle: task.submission.action,
          }
        }
      }
      return {
        id: run.id,
        publicId: run.public_id,
        userId: run.user_id,
        workflowPublicId: run.workflow_public_id,
        workflowVersionId: run.version_public_id,
        definition: run.definition_snapshot,
        runKind: run.run_kind,
        trigger: run.trigger,
        input: run.input,
        metadata: run.metadata,
        checkpoint: checkpointRow?.state,
        resume,
      }
    })
  }

  /**
   * 创建并立即初始化一条同步子工作流运行。
   *
   * 子运行由父 worker 直接执行，不进入全局队列，避免父运行占用唯一
   * worker 时相互等待。
   *
   * @param input 子工作流、固定版本、输入与父运行元数据。
   * @returns 可供执行上下文使用的新运行。
   */
  async beginChildRun(input: {
    workflowId: string
    workflowVersionId: string
    definition: WorkflowDefinition
    input: Record<string, unknown>
    runKind: RunRecord['runKind']
    trigger: RunRecord['trigger']
    timeoutMs: number
    metadata?: Record<string, unknown>
  }): Promise<ClaimedRun> {
    const [workflow] = await this.sql<Array<{
      id: string
      public_id: string
      user_id: string
    }>>`
      select id, public_id, user_id
      from workflows
      where user_id = ${this.scopeUserId}
        and public_id = ${input.workflowId}
        and archived_at is null
      limit 1
    `
    if (!workflow) throw notFound('子工作流')
    const [version] = await this.sql<Array<{
      id: string
      public_id: string
    }>>`
      select id, public_id
      from workflow_versions
      where user_id = ${this.scopeUserId}
        and workflow_id = ${workflow.id}
        and public_id = ${input.workflowVersionId}
      limit 1
    `
    if (!version) throw notFound('子工作流版本')

    const runPublicId = publicId('run')
    const [created] = await this.sql<{ id: string }[]>`
      insert into runs (
        public_id, user_id, workflow_id, workflow_version_id,
        definition_snapshot, run_kind, trigger, status, input, metadata,
        started_at
      )
      values (
        ${runPublicId}, ${this.scopeUserId}, ${workflow.id}, ${version.id},
        ${jsonb(this.sql, input.definition)}, ${input.runKind},
        ${input.trigger}, 'running', ${jsonb(this.sql, input.input)},
        ${jsonb(this.sql, {
          timeoutMs: input.timeoutMs,
          frozenAt: new Date().toISOString(),
          ...input.metadata,
        })},
        now()
      )
      returning id
    `
    return {
      id: created.id,
      publicId: runPublicId,
      userId: this.scopeUserId,
      workflowPublicId: workflow.public_id,
      workflowVersionId: version.public_id,
      definition: input.definition,
      runKind: input.runKind,
      trigger: input.trigger,
      input: input.input,
      metadata: input.metadata ?? {},
    }
  }

  /**
   * 初始化运行中的节点记录与运行开始事件。
   * @param run 已领取运行。
   * @returns 开始或恢复事件。
   */
  async startClaimedRun(run: ClaimedRun) {
    if (run.checkpoint) {
      return this.appendEvent(run.publicId, {
        type: 'run.resumed',
        status: 'running',
        payload: {
          checkpoint: true,
          nodeId: run.resume?.nodeId,
        },
      })
    }
    for (const node of run.definition.nodes) {
      await this.sql`
        insert into node_runs (
          user_id, run_id, node_id, node_type, title, attempt, status
        )
        values (
          ${this.scopeUserId}, ${run.id}, ${node.id}, ${node.type},
          ${node.title}, ${1}, 'pending'
        )
        on conflict (run_id, node_id, attempt) do nothing
      `
    }
    return this.appendEvent(run.publicId, {
      type: 'run.started',
      status: 'running',
      payload: { workerId: run.metadata.workerId ?? undefined },
    })
  }

  /**
   * 更新 worker 心跳租约并检查是否收到取消请求。
   * @param runId 运行内部 ID。
   * @param workerId worker 标识。
   * @returns 是否应中止执行。
   */
  async heartbeat(runId: string, workerId: string): Promise<boolean> {
    const [row] = await this.sql<Array<{ cancel_requested_at: Date | null }>>`
      update runs
      set
        lease_expires_at = now() + interval '60 seconds',
        updated_at = now()
      where id = ${runId}
        and status = 'running'
        and worker_id = ${workerId}
      returning cancel_requested_at
    `
    return Boolean(row?.cancel_requested_at)
  }

  /**
   * 追加运行事件、更新节点投影并做统一脱敏。
   * @param runPublicId 外部运行 ID。
   * @param event 事件数据。
   * @returns 已落库事件。
   */
  async appendEvent(
    runPublicId: string,
    event: Omit<RunEvent, 'seq' | 'runId' | 'at'>,
  ): Promise<RunEvent> {
    return this.sql.begin(async (transaction) => {
      const [run] = await transaction<Array<{ id: string; user_id: string }>>`
        select id, user_id
        from runs
        where user_id = ${this.scopeUserId} and public_id = ${runPublicId}
        for update
      `
      if (!run) throw notFound('运行')
      const row = await this.appendEventInTransaction(
        transaction,
        run.id,
        runPublicId,
        event,
      )
      await this.updateNodeProjection(transaction, run.id, event)
      return row
    })
  }

  /**
   * 在已有事务中分配序号并写入事件。
   * @param transaction 当前事务。
   * @param runInternalId 运行内部 UUID。
   * @param runPublicId 外部运行 ID。
   * @param event 事件数据。
   * @returns 已落库事件。
   */
  private async appendEventInTransaction(
    transaction: Transaction,
    runInternalId: string,
    runPublicId: string,
    event: Omit<RunEvent, 'seq' | 'runId' | 'at'>,
    userId = this.scopeUserId,
  ): Promise<RunEvent> {
    const [latest] = await transaction<{ seq: number }[]>`
      select coalesce(max(seq), 0)::int as seq
      from run_events
      where run_id = ${runInternalId}
    `
    const seq = latest.seq + 1
    const payload = redact(compactJsonValue(event.payload))
    const [row] = await transaction<RunEventRow[]>`
      insert into run_events (
        user_id, run_id, seq, type, node_id, attempt, status, payload
      )
      values (
        ${userId}, ${runInternalId}, ${seq}, ${event.type},
        ${event.nodeId ?? null}, ${event.attempt ?? null},
        ${event.status ?? null}, ${jsonb(transaction, payload)}
      )
      returning seq, type, node_id, attempt, status, payload, created_at
    `
    return toRunEvent({ ...row, run_public_id: runPublicId })
  }

  /**
   * 按节点事件同步 node_runs 状态、输出、trace 和错误。
   * @param transaction 当前事务。
   * @param runId 运行内部 UUID。
   * @param event 节点事件。
   */
  private async updateNodeProjection(
    transaction: Transaction,
    runId: string,
    event: Omit<RunEvent, 'seq' | 'runId' | 'at'>,
  ) {
    if (!event.nodeId) return
    const nodeId = event.nodeId
    const attempt = event.attempt ?? 1
    const payload = event.payload
    const execution = payload.output && typeof payload.output === 'object'
      ? payload.output as Record<string, unknown>
      : {}
    const output = execution.output
    const branch = typeof execution.handle === 'string' ? execution.handle : null
    const trace = Array.isArray(payload.trace) ? payload.trace : []
    const error = payload.error && typeof payload.error === 'object'
      ? payload.error as Record<string, unknown>
      : null
    if (event.type === 'node.started') {
      await transaction`
        insert into node_runs (
          user_id, run_id, node_id, node_type, title, attempt, status,
          started_at, updated_at
        )
        values (
          ${this.scopeUserId}, ${runId}, ${nodeId}, ${String(payload.type ?? 'unknown')},
          ${String(payload.title ?? nodeId)}, ${attempt}, 'running', now(), now()
        )
        on conflict (run_id, node_id, attempt) do update
        set status = 'running', started_at = coalesce(node_runs.started_at, now()),
          updated_at = now()
      `
      return
    }
    if (event.type === 'node.waiting') {
      await transaction`
        update node_runs
        set status = 'waiting', updated_at = now()
        where run_id = ${runId}
          and node_id = ${nodeId}
          and attempt = ${attempt}
      `
      return
    }
    const terminal = ['node.succeeded', 'node.failed', 'node.skipped', 'node.cancelled']
    if (!terminal.includes(event.type)) return
    await transaction`
      update node_runs
      set
        status = ${event.status ?? 'failed'},
        output = ${output === undefined ? transaction`output` : jsonb(transaction, output)},
        error = ${error ? jsonb(transaction, error) : transaction`error`},
        trace = ${jsonb(transaction, trace)},
        usage = ${jsonb(transaction, payload.usage ?? execution.usage ?? {})},
        branch = ${branch},
        finished_at = now(),
        duration_ms = ${typeof payload.durationMs === 'number' ? payload.durationMs : null},
        updated_at = now()
      where run_id = ${runId}
        and node_id = ${nodeId}
        and attempt = ${attempt}
    `
  }

  /**
   * 完成运行并持久化终态、输出、错误和 usage。
   * @param runId 运行内部 ID。
   * @param result 引擎返回结果。
   */
  async completeRun(
    runId: string,
    result: {
      status: 'succeeded' | 'failed' | 'cancelled'
      output?: Record<string, unknown>
      error?: unknown
      usage?: Record<string, unknown>
    },
  ) {
    const error = result.error ? toRunError(result.error) : null
    await this.sql`
      update runs
      set
        status = ${result.status},
        output = ${result.output ? jsonb(this.sql, redact(result.output)) : null},
        error = ${error ? jsonb(this.sql, redact(error)) : null},
        metadata = metadata || ${jsonb(this.sql, { usage: result.usage ?? {} })},
        finished_at = now(),
        duration_ms = greatest(0, floor(extract(epoch from (now() - started_at)) * 1000))::int,
        lease_expires_at = null,
        updated_at = now()
      where id = ${runId}
    `
    await this.sql`
      delete from run_checkpoints
      where run_id = ${runId}
    `
  }

  /**
   * 标记运行引擎异常并释放租约。
   * @param runId 运行内部 ID。
   * @param error 原始异常。
   */
  async failClaimedRun(runId: string, error: unknown) {
    const normalized = toRunError(error)
    await this.sql`
      update runs
      set
        status = 'failed',
        error = ${jsonb(this.sql, normalized)},
        finished_at = now(),
        duration_ms = greatest(0, floor(extract(epoch from (now() - coalesce(started_at, created_at)) * 1000))::int,
        lease_expires_at = null,
        updated_at = now()
      where id = ${runId}
        and status = 'running'
    `
    await this.sql`
      delete from run_checkpoints
      where run_id = ${runId}
    `
  }

  /**
   * 批量查询多次运行的节点记录。
   * @param runIds 运行内部 UUID 列表。
   * @returns 节点记录。
   */
  private async nodeRowsForRuns(runIds: string[]) {
    return this.sql<NodeRunRow[]>`
      select * from node_runs
      where user_id = ${this.scopeUserId}
        and run_id = any(${runIds}::uuid[])
      order by created_at, node_id, attempt
    `
  }

  /**
   * 通过外部 ID 读取运行及工作流/版本投影。
   * @param publicId 外部运行 ID。
   * @returns 运行数据库记录。
   */
  async requireRunRow(publicId: string): Promise<RunRow> {
    const [row] = await this.sql<RunRow[]>`
      select
        r.*, w.public_id as workflow_public_id, w.name as workflow_name,
        v.public_id as version_public_id, v.version
      from runs r
      join workflows w on w.id = r.workflow_id
      left join workflow_versions v on v.id = r.workflow_version_id
      where r.user_id = ${this.scopeUserId}
        and r.public_id = ${publicId}
      limit 1
    `
    if (!row) throw notFound('运行')
    return row
  }
}
