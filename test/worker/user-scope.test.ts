import assert from 'node:assert/strict'
import test from 'node:test'
import {
  AgentInvocationRepository,
  KnowledgeIngestRepository,
  RunRepository,
} from '@ai-reflow/platform'
import { executionForTask } from '../../apps/worker/src/execution-scope'

const userId = '018f0000-0000-7000-8000-000000000001'

test('task execution selects the factory for the claimed user', () => {
  const calls: string[] = []
  const execution = executionForTask(
    (scope) => {
      calls.push(scope)
      return { scope }
    },
    { userId },
  )

  assert.deepEqual(calls, [userId])
  assert.equal(execution.scope, userId)
  assert.throws(
    () => executionForTask(() => ({}), { userId: '' }),
    /TASK_USER_SCOPE_MISSING/,
  )
})

test('run claims without a user filter and return the owner', async () => {
  const queries: string[] = []
  const sql = createClaimSql(queries, {
    lockedRun: [{ id: 'run-internal' }],
    run: [{
      id: 'run-internal',
      public_id: 'run_1',
      user_id: userId,
      workflow_id: 'workflow-internal',
      workflow_public_id: 'workflow_1',
      workflow_name: '退款流程',
      workflow_version_id: null,
      version_public_id: null,
      version: null,
      definition_snapshot: { schemaVersion: '1.0', nodes: [], edges: [] },
      run_kind: 'production',
      trigger: 'manual',
      input: {},
      metadata: {},
      status: 'queued',
    }],
  })
  const repository = new RunRepository(sql as never, null)

  const claimed = await repository.claimNext('worker_1')

  assert.equal(claimed?.userId, userId)
  assert.ok(queries.every((query) => !query.includes('user_id =')))
})

test('agent invocation claims without a user filter and return the owner', async () => {
  const queries: string[] = []
  const sql = createClaimSql(queries, {
    candidate: [{ id: 'invocation-internal', status: 'queued', user_id: userId }],
    invocation: [{
      id: 'invocation-internal',
      public_id: 'agi_1',
      user_id: userId,
      agent_id: null,
      conversation_id: null,
      kind: 'chat',
      definition_snapshot: { instructions: '回答用户问题。' },
      request: {},
      thread_id: 'thread_1',
      resume_checkpoint_id: null,
      attempts: 1,
      status: 'running',
    }],
  })
  const repository = new AgentInvocationRepository(sql as never, null)

  const claimed = await repository.claimNext('worker_1')

  assert.equal(claimed?.userId, userId)
  assert.ok(queries.every((query) => !query.includes('user_id =')))
})

test('ingest claims without a user filter and return the owner', async () => {
  const queries: string[] = []
  const sql = createClaimSql(queries, {
    candidate: [{ id: 'job-internal', user_id: userId }],
    ingest: [{
      id: 'job-internal',
      public_id: 'kij_1',
      user_id: userId,
      document_id: 'document-internal',
      kind: 'ingest',
      stage: 'parse',
      attempt: 1,
      max_attempts: 3,
      status: 'running',
      worker_id: 'worker_1',
      lease_expires_at: null,
      created_at: new Date(),
      updated_at: new Date(),
      document_public_id: 'doc_1',
      document_name: '退款政策.pdf',
      document_mime: 'application/pdf',
      document_extension: 'pdf',
      document_size_bytes: 1024,
      document_sha256: 'sha256',
      storage_key: 'documents/doc_1.pdf',
      kb_internal_id: 'kb-internal',
      kb_public_id: 'kb_1',
      kb_name: '售后知识库',
      embedding_provider: 'ollama',
      embedding_model: 'nomic-embed-text',
      embedding_dimension: 768,
      kb_metadata: {},
    }],
  })
  const repository = new KnowledgeIngestRepository(sql as never, null)

  const claimed = await repository.claimNext('worker_1')

  assert.equal(claimed?.userId, userId)
  assert.ok(queries.every((query) => !query.includes('user_id =')))
})

test('agent claims throttle expired-lease recovery within the interval', async () => {
  const queries: string[] = []
  const sql = createClaimSql(queries, {
    candidate: [{ id: 'invocation-internal', status: 'queued', user_id: userId }],
    invocation: [makeInvocationRow()],
  })
  const repository = new AgentInvocationRepository(sql as never, null)

  await repository.claimNext('worker_1', 60_000, 60_000)
  await repository.claimNext('worker_1', 60_000, 60_000)

  assert.equal(countAgentRecoveryQueries(queries), 1)
})

test('agent claims recover expired leases again when the interval elapses', async () => {
  const queries: string[] = []
  const sql = createClaimSql(queries, {
    candidate: [{ id: 'invocation-internal', status: 'queued', user_id: userId }],
    invocation: [makeInvocationRow()],
  })
  const repository = new AgentInvocationRepository(sql as never, null)

  await repository.claimNext('worker_1', 60_000, 0)
  await repository.claimNext('worker_1', 60_000, 0)

  assert.equal(countAgentRecoveryQueries(queries), 2)
})

test('ingest claims throttle expired-lease recovery within the interval', async () => {
  const queries: string[] = []
  const sql = createClaimSql(queries, {
    candidate: [{ id: 'job-internal', user_id: userId }],
    ingest: [makeIngestRow()],
  })
  const repository = new KnowledgeIngestRepository(sql as never, null)

  await repository.claimNext('worker_1', 120_000, 60_000)
  await repository.claimNext('worker_1', 120_000, 60_000)

  assert.equal(countIngestRecoveryQueries(queries), 1)
})

test('ingest claims recover expired leases again when the interval elapses', async () => {
  const queries: string[] = []
  const sql = createClaimSql(queries, {
    candidate: [{ id: 'job-internal', user_id: userId }],
    ingest: [makeIngestRow()],
  })
  const repository = new KnowledgeIngestRepository(sql as never, null)

  await repository.claimNext('worker_1', 120_000, 0)
  await repository.claimNext('worker_1', 120_000, 0)

  assert.equal(countIngestRecoveryQueries(queries), 2)
})

interface ClaimRows {
  lockedRun?: Array<Record<string, unknown>>
  run?: Array<Record<string, unknown>>
  candidate?: Array<Record<string, unknown>>
  invocation?: Array<Record<string, unknown>>
  ingest?: Array<Record<string, unknown>>
}

/**
 * 构造只覆盖队列领取 SQL 的假数据库。
 *
 * @param queries 记录执行过的 SQL。
 * @param rows 各查询的固定返回值。
 */
function createClaimSql(queries: string[], rows: ClaimRows) {
  const tag = (
    strings: TemplateStringsArray,
    ...values: unknown[]
  ): unknown => {
    const query = strings.join('?')
    queries.push(query)
    if (query.includes('::jsonb')) return { json: values[0] }
    if (query.includes('coalesce(max(seq)')) return [{ seq: 0 }]
    if (query.includes('insert into agent_invocation_events')) {
      return [{
        invocation_public_id: 'agi_1',
        seq: 1,
        type: 'invocation.started',
        payload: {},
        created_at: new Date(),
      }]
    }
    if (
      query.includes('from runs') &&
      query.includes('for update skip locked')
    ) {
      return rows.lockedRun ?? []
    }
    if (query.includes('from runs r')) return rows.run ?? []
    if (
      query.includes('select id, status') &&
      query.includes('from agent_invocations')
    ) {
      return rows.candidate ?? []
    }
    if (query.includes('returning *')) return rows.invocation ?? []
    if (
      query.includes('select id') &&
      query.includes('from knowledge_ingest_jobs')
    ) {
      return rows.candidate ?? []
    }
    if (query.includes('select') && query.includes('from knowledge_ingest_jobs j')) {
      return rows.ingest ?? []
    }
    return []
  }
  return Object.assign(tag, {
    async begin(task: (transaction: typeof tag) => Promise<unknown>) {
      return task(tag)
    },
  })
}

function countAgentRecoveryQueries(queries: string[]) {
  return queries.filter(
    (query) =>
      query.includes('from agent_invocations') &&
      query.includes("status = 'running'") &&
      query.includes('lease_expires_at'),
  ).length
}

function countIngestRecoveryQueries(queries: string[]) {
  return queries.filter(
    (query) =>
      query.includes('update knowledge_ingest_jobs') &&
      query.includes("status = 'queued'") &&
      query.includes("status = 'running'") &&
      query.includes('lease_expires_at'),
  ).length
}

function makeInvocationRow() {
  return {
    id: 'invocation-internal',
    public_id: 'agi_1',
    user_id: userId,
    agent_id: null,
    conversation_id: null,
    kind: 'chat',
    definition_snapshot: { instructions: '回答用户问题。' },
    request: {},
    thread_id: 'thread_1',
    resume_checkpoint_id: null,
    attempts: 1,
    status: 'running',
  }
}

function makeIngestRow() {
  return {
    id: 'job-internal',
    public_id: 'kij_1',
    user_id: userId,
    document_id: 'document-internal',
    kind: 'ingest',
    stage: 'parse',
    attempt: 1,
    max_attempts: 3,
    status: 'running',
    worker_id: 'worker_1',
    lease_expires_at: null,
    created_at: new Date(),
    updated_at: new Date(),
    document_public_id: 'doc_1',
    document_name: '退款政策.pdf',
    document_mime: 'application/pdf',
    document_extension: 'pdf',
    document_size_bytes: 1024,
    document_sha256: 'sha256',
    storage_key: 'documents/doc_1.pdf',
    kb_internal_id: 'kb-internal',
    kb_public_id: 'kb_1',
    kb_name: '售后知识库',
    embedding_provider: 'ollama',
    embedding_model: 'nomic-embed-text',
    embedding_dimension: 768,
    kb_metadata: {},
  }
}
