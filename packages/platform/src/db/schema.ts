import {
  bigint,
  bigserial,
  boolean,
  customType,
  index,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  smallint,
  text,
  timestamp,
  unique,
  uuid,
} from 'drizzle-orm/pg-core'

const vector768 = customType<{ data: number[]; driverData: string }>({
  dataType() {
    return 'vector(768)'
  },
})

export const users = pgTable('users', {
  id: uuid('id').defaultRandom().primaryKey(),
  username: text('username').notNull(),
  userNo: text('user_no').notNull(),
  password: text('password').notNull(),
  role: text('role').notNull(),
  status: smallint('status').notNull(),
  settings: jsonb('settings').notNull().default({}),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  deletedAt: timestamp('deleted_at', { withTimezone: true }),
})

export const workflows = pgTable('workflows', {
  id: uuid('id').defaultRandom().primaryKey(),
  publicId: text('public_id').notNull(),
  userId: uuid('user_id').notNull(),
  name: text('name').notNull(),
  slug: text('slug').notNull(),
  description: text('description').notNull().default(''),
  status: text('status').notNull().default('draft'),
  tags: jsonb('tags').notNull().default([]),
  owner: jsonb('owner').notNull(),
  draftDefinition: jsonb('draft_definition').notNull(),
  revision: integer('revision').notNull().default(1),
  publishedVersionId: uuid('published_version_id'),
  publishedVersion: integer('published_version'),
  archivedAt: timestamp('archived_at', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
}, (table) => [
  unique('uq_workflows_workspace_public').on(table.userId, table.publicId),
  unique('uq_workflows_workspace_slug').on(table.userId, table.slug),
  index('ix_workflows_workspace_updated').on(table.userId, table.updatedAt),
])

export const workflowVersions = pgTable('workflow_versions', {
  id: uuid('id').defaultRandom().primaryKey(),
  publicId: text('public_id').notNull(),
  userId: uuid('user_id').notNull(),
  workflowId: uuid('workflow_id').notNull(),
  version: integer('version').notNull(),
  definition: jsonb('definition').notNull(),
  schemaHash: text('schema_hash').notNull(),
  manifestSnapshot: jsonb('manifest_snapshot').notNull().default([]),
  nodeCount: integer('node_count').notNull(),
  changelog: text('changelog').notNull().default(''),
  createdBy: text('created_by').notNull().default('Demo'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (table) => [
  unique('uq_workflow_versions_workspace_public').on(table.userId, table.publicId),
  unique('uq_workflow_versions_workflow_version').on(table.workflowId, table.version),
])

export const runs = pgTable('runs', {
  id: uuid('id').defaultRandom().primaryKey(),
  publicId: text('public_id').notNull(),
  userId: uuid('user_id').notNull(),
  workflowId: uuid('workflow_id').notNull(),
  workflowVersionId: uuid('workflow_version_id'),
  definitionSnapshot: jsonb('definition_snapshot').notNull(),
  runKind: text('run_kind').notNull(),
  trigger: text('trigger').notNull(),
  status: text('status').notNull().default('queued'),
  input: jsonb('input').notNull().default({}),
  output: jsonb('output'),
  error: jsonb('error'),
  metadata: jsonb('metadata').notNull().default({}),
  externalClientId: text('external_client_id'),
  idempotencyKey: text('idempotency_key'),
  cancelRequestedAt: timestamp('cancel_requested_at', { withTimezone: true }),
  startedAt: timestamp('started_at', { withTimezone: true }),
  finishedAt: timestamp('finished_at', { withTimezone: true }),
  durationMs: integer('duration_ms'),
  workerId: text('worker_id'),
  leaseExpiresAt: timestamp('lease_expires_at', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
}, (table) => [
  unique('uq_runs_workspace_public').on(table.userId, table.publicId),
  index('ix_runs_workspace_workflow_created').on(table.userId, table.workflowId, table.createdAt),
])

export const nodeRuns = pgTable('node_runs', {
  id: uuid('id').defaultRandom().primaryKey(),
  userId: uuid('user_id').notNull(),
  runId: uuid('run_id').notNull(),
  nodeId: text('node_id').notNull(),
  nodeType: text('node_type').notNull(),
  title: text('title').notNull(),
  attempt: integer('attempt').notNull().default(1),
  status: text('status').notNull().default('pending'),
  input: jsonb('input'),
  output: jsonb('output'),
  error: jsonb('error'),
  trace: jsonb('trace').notNull().default([]),
  usage: jsonb('usage').notNull().default({}),
  branch: text('branch'),
  startedAt: timestamp('started_at', { withTimezone: true }),
  finishedAt: timestamp('finished_at', { withTimezone: true }),
  durationMs: integer('duration_ms'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
}, (table) => [
  unique('uq_node_runs_run_node_attempt').on(table.runId, table.nodeId, table.attempt),
  index('ix_node_runs_workspace_run').on(table.userId, table.runId),
])

export const runEvents = pgTable('run_events', {
  id: bigserial('id', { mode: 'number' }).primaryKey(),
  userId: uuid('user_id').notNull(),
  runId: uuid('run_id').notNull(),
  seq: integer('seq').notNull(),
  type: text('type').notNull(),
  nodeId: text('node_id'),
  attempt: integer('attempt'),
  status: text('status'),
  payload: jsonb('payload').notNull().default({}),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (table) => [
  unique('uq_run_events_run_seq').on(table.runId, table.seq),
  index('ix_run_events_run_seq').on(table.runId, table.seq),
])

export const artifacts = pgTable('artifacts', {
  id: uuid('id').defaultRandom().primaryKey(),
  userId: uuid('user_id').notNull(),
  runId: uuid('run_id'),
  nodeRunId: uuid('node_run_id'),
  storageKey: text('storage_key').notNull(),
  fileName: text('file_name').notNull(),
  mime: text('mime').notNull(),
  sizeBytes: bigint('size_bytes', { mode: 'number' }).notNull(),
  sha256: text('sha256').notNull(),
  metadata: jsonb('metadata').notNull().default({}),
  expiresAt: timestamp('expires_at', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
})

export const knowledgeBases = pgTable('knowledge_bases', {
  id: uuid('id').defaultRandom().primaryKey(),
  publicId: text('public_id').notNull(),
  userId: uuid('user_id').notNull(),
  name: text('name').notNull(),
  description: text('description').notNull().default(''),
  embeddingProvider: text('embedding_provider').notNull(),
  embeddingModel: text('embedding_model').notNull(),
  embeddingDimension: integer('embedding_dimension').notNull().default(768),
  status: text('status').notNull().default('ready'),
  metadata: jsonb('metadata').notNull().default({}),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
}, (table) => [
  unique('uq_knowledge_bases_workspace_public').on(table.userId, table.publicId),
])

export const documents = pgTable('documents', {
  id: uuid('id').defaultRandom().primaryKey(),
  publicId: text('public_id').notNull(),
  userId: uuid('user_id').notNull(),
  kbId: uuid('kb_id').notNull(),
  name: text('name').notNull(),
  mime: text('mime').notNull(),
  extension: text('extension').notNull(),
  sizeBytes: bigint('size_bytes', { mode: 'number' }).notNull().default(0),
  sha256: text('sha256').notNull(),
  storageKey: text('storage_key').notNull(),
  status: text('status').notNull().default('queued'),
  previewStatus: text('preview_status').notNull().default('none'),
  stageError: jsonb('stage_error'),
  metadata: jsonb('metadata').notNull().default({}),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
})

export const documentChunks = pgTable('document_chunks', {
  id: uuid('id').defaultRandom().primaryKey(),
  userId: uuid('user_id').notNull(),
  documentId: uuid('document_id').notNull(),
  chunkIndex: integer('chunk_index').notNull(),
  content: text('content').notNull(),
  tokenCount: integer('token_count'),
  metadata: jsonb('metadata').notNull().default({}),
  embedding: vector768('embedding'),
  embeddingModel: text('embedding_model').notNull(),
  embeddingStatus: text('embedding_status').notNull().default('pending'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
}, (table) => [
  unique('uq_document_chunks_document_index').on(table.documentId, table.chunkIndex),
])

export const modelConnections = pgTable('model_connections', {
  id: uuid('id').defaultRandom().primaryKey(),
  publicId: text('public_id').notNull(),
  userId: uuid('user_id').notNull(),
  name: text('name').notNull(),
  provider: text('provider').notNull(),
  baseUrl: text('base_url'),
  defaultModel: text('default_model').notNull(),
  credentialId: uuid('credential_id'),
  fallbackOrder: jsonb('fallback_order').notNull().default([]),
  contextWindow: integer('context_window').notNull().default(0),
  status: text('status').notNull().default('healthy'),
  latencyMs: integer('latency_ms'),
  isDefault: boolean('is_default').notNull().default(false),
  enabled: boolean('enabled').notNull().default(true),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
})

export const agents = pgTable('agents', {
  id: uuid('id').defaultRandom().primaryKey(),
  publicId: text('public_id').notNull(),
  userId: uuid('user_id').notNull(),
  name: text('name').notNull(),
  description: text('description').notNull().default(''),
  config: jsonb('config').notNull(),
  revision: integer('revision').notNull().default(1),
  status: text('status').notNull().default('active'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
}, (table) => [
  unique('uq_agents_workspace_public').on(table.userId, table.publicId),
  unique('uq_agents_workspace_name').on(table.userId, table.name),
])

export const agentConversations = pgTable('agent_conversations', {
  id: uuid('id').defaultRandom().primaryKey(),
  publicId: text('public_id').notNull(),
  userId: uuid('user_id').notNull(),
  agentId: uuid('agent_id').notNull(),
  agentRevision: integer('agent_revision').notNull(),
  agentSnapshot: jsonb('agent_snapshot').notNull(),
  threadId: text('thread_id').notNull(),
  title: text('title').notNull().default('新会话'),
  status: text('status').notNull().default('active'),
  metadata: jsonb('metadata').notNull().default({}),
  lastMessageAt: timestamp('last_message_at', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
}, (table) => [
  unique('uq_agent_conversations_workspace_public').on(table.userId, table.publicId),
  unique('uq_agent_conversations_workspace_thread').on(table.userId, table.threadId),
])

export const agentMessages = pgTable('agent_messages', {
  id: uuid('id').defaultRandom().primaryKey(),
  publicId: text('public_id').notNull(),
  userId: uuid('user_id').notNull(),
  conversationId: uuid('conversation_id').notNull(),
  invocationId: uuid('invocation_id'),
  seq: integer('seq').notNull(),
  role: text('role').notNull(),
  content: jsonb('content').notNull(),
  status: text('status').notNull().default('pending'),
  citations: jsonb('citations').notNull().default([]),
  usage: jsonb('usage').notNull().default({}),
  error: jsonb('error'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
}, (table) => [
  unique('uq_agent_messages_workspace_public').on(table.userId, table.publicId),
  unique('uq_agent_messages_conversation_seq').on(table.conversationId, table.seq),
])

export const agentInvocations = pgTable('agent_invocations', {
  id: uuid('id').defaultRandom().primaryKey(),
  publicId: text('public_id').notNull(),
  userId: uuid('user_id').notNull(),
  agentId: uuid('agent_id'),
  conversationId: uuid('conversation_id'),
  runId: uuid('run_id'),
  nodeId: text('node_id'),
  kind: text('kind').notNull(),
  status: text('status').notNull().default('queued'),
  definitionSnapshot: jsonb('definition_snapshot').notNull(),
  request: jsonb('request').notNull().default({}),
  result: jsonb('result'),
  error: jsonb('error'),
  threadId: text('thread_id').notNull(),
  resumeCheckpointId: text('resume_checkpoint_id'),
  idempotencyKey: text('idempotency_key'),
  cancelRequestedAt: timestamp('cancel_requested_at', { withTimezone: true }),
  workerId: text('worker_id'),
  leaseExpiresAt: timestamp('lease_expires_at', { withTimezone: true }),
  attempts: integer('attempts').notNull().default(0),
  startedAt: timestamp('started_at', { withTimezone: true }),
  finishedAt: timestamp('finished_at', { withTimezone: true }),
  durationMs: integer('duration_ms'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
}, (table) => [
  unique('uq_agent_invocations_workspace_public').on(table.userId, table.publicId),
])

export const agentInvocationEvents = pgTable('agent_invocation_events', {
  id: bigserial('id', { mode: 'number' }).primaryKey(),
  userId: uuid('user_id').notNull(),
  invocationId: uuid('invocation_id').notNull(),
  seq: integer('seq').notNull(),
  type: text('type').notNull(),
  payload: jsonb('payload').notNull().default({}),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (table) => [
  unique('uq_agent_invocation_events_seq').on(table.invocationId, table.seq),
])

export const agentToolCalls = pgTable('agent_tool_calls', {
  id: uuid('id').defaultRandom().primaryKey(),
  userId: uuid('user_id').notNull(),
  invocationId: uuid('invocation_id').notNull(),
  callId: text('call_id').notNull(),
  toolName: text('tool_name').notNull(),
  idempotencyKey: text('idempotency_key').notNull(),
  status: text('status').notNull().default('started'),
  argumentsSummary: jsonb('arguments_summary').notNull().default({}),
  resultSummary: jsonb('result_summary'),
  error: jsonb('error'),
  startedAt: timestamp('started_at', { withTimezone: true }).notNull().defaultNow(),
  finishedAt: timestamp('finished_at', { withTimezone: true }),
}, (table) => [
  unique('uq_agent_tool_calls_invocation_key').on(table.invocationId, table.idempotencyKey),
])

export const knowledgeIngestJobs = pgTable('knowledge_ingest_jobs', {
  id: uuid('id').defaultRandom().primaryKey(),
  publicId: text('public_id').notNull(),
  userId: uuid('user_id').notNull(),
  documentId: uuid('document_id').notNull(),
  kind: text('kind').notNull().default('ingest'),
  status: text('status').notNull().default('queued'),
  stage: text('stage').notNull().default('parse'),
  attempt: integer('attempt').notNull().default(0),
  maxAttempts: integer('max_attempts').notNull().default(3),
  nextRetryAt: timestamp('next_retry_at', { withTimezone: true }),
  errorCode: text('error_code'),
  errorMessage: text('error_message'),
  workerId: text('worker_id'),
  leaseExpiresAt: timestamp('lease_expires_at', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
}, (table) => [
  unique('uq_knowledge_ingest_jobs_workspace_public').on(table.userId, table.publicId),
])

export const mcpMarketSources = pgTable('mcp_market_sources', {
  id: uuid('id').defaultRandom().primaryKey(),
  kind: text('kind').notNull(),
  name: text('name').notNull(),
  baseUrl: text('base_url'),
  enabled: boolean('enabled').notNull().default(true),
  syncCursor: text('sync_cursor'),
  lastSyncedAt: timestamp('last_synced_at', { withTimezone: true }),
  lastError: text('last_error'),
  config: jsonb('config').notNull().default({}),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
}, (table) => [
  unique('uq_mcp_market_sources_kind_name').on(table.kind, table.name),
])

export const mcpMarketEntries = pgTable('mcp_market_entries', {
  id: uuid('id').defaultRandom().primaryKey(),
  publicId: text('public_id').notNull(),
  sourceId: uuid('source_id').notNull(),
  sourceName: text('source_name'),
  slug: text('slug').notNull(),
  name: text('name').notNull(),
  title: text('title').notNull(),
  description: text('description').notNull().default(''),
  publisher: text('publisher').notNull().default(''),
  publisherVerified: boolean('publisher_verified').notNull().default(false),
  official: boolean('official').notNull().default(false),
  featured: boolean('featured').notNull().default(false),
  iconUrl: text('icon_url').notNull().default(''),
  websiteUrl: text('website_url').notNull().default(''),
  repositoryUrl: text('repository_url').notNull().default(''),
  categories: jsonb('categories').notNull().default([]),
  transportKinds: jsonb('transport_kinds').notNull().default([]),
  authKinds: jsonb('auth_kinds').notNull().default([]),
  toolPreview: jsonb('tool_preview').notNull().default([]),
  riskLevel: text('risk_level').notNull().default('unknown'),
  latestVersion: text('latest_version').notNull().default('latest'),
  status: text('status').notNull().default('active'),
  metadata: jsonb('metadata').notNull().default({}),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
}, (table) => [
  unique('uq_mcp_market_entries_public').on(table.publicId),
  unique('uq_mcp_market_entries_source_name').on(table.sourceId, table.sourceName),
  index('ix_mcp_market_entries_featured_name').on(table.featured, table.name),
])

export const mcpMarketVersions = pgTable('mcp_market_versions', {
  id: uuid('id').defaultRandom().primaryKey(),
  entryId: uuid('entry_id').notNull(),
  version: text('version').notNull(),
  manifest: jsonb('manifest').notNull().default({}),
  manifestHash: text('manifest_hash').notNull(),
  remotes: jsonb('remotes').notNull().default([]),
  packages: jsonb('packages').notNull().default([]),
  publishedAt: timestamp('published_at', { withTimezone: true }),
  status: text('status').notNull().default('active'),
  syncedAt: timestamp('synced_at', { withTimezone: true }).notNull().defaultNow(),
}, (table) => [
  unique('uq_mcp_market_versions_entry_version').on(table.entryId, table.version),
])

export const mcpConnections = pgTable('mcp_connections', {
  id: uuid('id').defaultRandom().primaryKey(),
  publicId: text('public_id').notNull(),
  userId: uuid('user_id').notNull(),
  scopeType: text('scope_type').notNull().default('workspace'),
  scopeId: uuid('scope_id'),
  name: text('name').notNull(),
  slug: text('slug').notNull(),
  transport: text('transport').notNull(),
  endpoint: text('endpoint'),
  command: text('command'),
  args: jsonb('args').notNull().default([]),
  headers: jsonb('headers').notNull().default({}),
  authType: text('auth_type').notNull().default('none'),
  credentialId: uuid('credential_id'),
  allowedHosts: jsonb('allowed_hosts').notNull().default([]),
  toolAllowlist: jsonb('tool_allowlist').notNull().default([]),
  timeouts: jsonb('timeouts').notNull().default({}),
  retryPolicy: jsonb('retry_policy').notNull().default({}),
  enabled: boolean('enabled').notNull().default(true),
  healthStatus: text('health_status').notNull().default('healthy'),
  lastCheckedAt: timestamp('last_checked_at', { withTimezone: true }),
  marketEntryId: uuid('market_entry_id'),
  marketVersion: text('market_version'),
  installSource: text('install_source').notNull().default('manual'),
  manifestHash: text('manifest_hash'),
  provisioningStatus: text('provisioning_status').notNull().default('connected'),
  provisioningError: jsonb('provisioning_error').notNull().default({}),
  lastSyncAt: timestamp('last_sync_at', { withTimezone: true }),
  endpointCredentialId: uuid('endpoint_credential_id'),
  endpointIsSecret: boolean('endpoint_is_secret').notNull().default(false),
  endpointLabel: text('endpoint_label').notNull().default(''),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
})

export const registryEntries = pgTable('registry_entries', {
  id: text('id').primaryKey(),
  kind: text('kind').notNull(),
  name: text('name').notNull(),
  publisher: text('publisher').notNull(),
  summary: text('summary').notNull().default(''),
  visibility: text('visibility').notNull().default('verified'),
  verified: boolean('verified').notNull().default(false),
  metadata: jsonb('metadata').notNull().default({}),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
})

export const pluginRegistryDismissals = pgTable(
  'plugin_registry_dismissals',
  {
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    entryId: text('entry_id')
      .notNull()
      .references(() => registryEntries.id, { onDelete: 'cascade' }),
    dismissedAt: timestamp('dismissed_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    primaryKey({ columns: [table.userId, table.entryId] }),
  ],
)

export const templateCatalog = pgTable('template_catalog', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  author: text('author').notNull(),
  summary: text('summary').notNull().default(''),
  category: text('category').notNull().default(''),
  tags: jsonb('tags').notNull().default([]),
  license: text('license').notNull().default('MIT'),
  preview: jsonb('preview').notNull().default({}),
  visibility: text('visibility').notNull().default('verified'),
  usageCount: integer('usage_count').notNull().default(0),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
})

export const skills = pgTable('skills', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  publisher: text('publisher').notNull(),
  summary: text('summary').notNull().default(''),
  type: text('type').notNull(),
  visibility: text('visibility').notNull().default('verified'),
  license: text('license').notNull().default('MIT'),
  metadata: jsonb('metadata').notNull().default({}),
  source: text('source'),
  slug: text('slug'),
  ownerUserId: uuid('owner_user_id').references(() => users.id, {
    onDelete: 'cascade',
  }),
  repoStars: integer('repo_stars').notNull().default(0),
  firstSeenAt: timestamp('first_seen_at', { withTimezone: true })
    .notNull()
    .defaultNow(),
  installCount: integer('install_count').notNull().default(0),
  official: boolean('official').notNull().default(false),
  sourceUrl: text('source_url'),
  sourceSubdir: text('source_subdir'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
})

export const skillVersions = pgTable(
  'skill_versions',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    skillId: text('skill_id')
      .notNull()
      .references(() => skills.id, { onDelete: 'cascade' }),
    version: text('version').notNull(),
    commitSha: text('commit_sha').notNull(),
    tarballKey: text('tarball_key').notNull().default(''),
    archiveSha256: text('archive_sha256').notNull().default(''),
    contentHash: text('content_hash').notNull(),
    manifest: jsonb('manifest').notNull().default({}),
    fileList: jsonb('file_list').notNull().default([]),
    scripts: jsonb('scripts').notNull().default([]),
    license: text('license').notNull().default(''),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    unique('uq_skill_versions_content').on(table.skillId, table.contentHash),
    index('ix_skill_versions_skill_created').on(table.skillId, table.createdAt),
  ],
)

export const skillAudits = pgTable('skill_audits', {
  id: uuid('id').defaultRandom().primaryKey(),
  skillId: text('skill_id')
    .notNull()
    .references(() => skills.id, { onDelete: 'cascade' }),
  versionId: uuid('version_id').references(() => skillVersions.id, {
    onDelete: 'cascade',
  }),
  provider: text('provider').notNull().default('internal'),
  status: text('status').notNull().default('unknown'),
  riskLevel: text('risk_level').notNull().default('none'),
  summary: text('summary').notNull().default(''),
  findings: jsonb('findings').notNull().default([]),
  auditedAt: timestamp('audited_at', { withTimezone: true }).notNull().defaultNow(),
})

export const skillImportPreviews = pgTable('skill_import_previews', {
  id: uuid('id').defaultRandom().primaryKey(),
  publicId: text('public_id').notNull(),
  userId: uuid('user_id')
    .notNull()
    .references(() => users.id, { onDelete: 'cascade' }),
  source: text('source').notNull(),
  sourceUrl: text('source_url').notNull(),
  ref: text('ref'),
  commitSha: text('commit_sha').notNull(),
  storageKey: text('storage_key').notNull(),
  archiveKey: text('archive_key').notNull(),
  skillCount: integer('skill_count').notNull().default(0),
  expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
  consumedAt: timestamp('consumed_at', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
})

export const skillInstalls = pgTable('skill_installs', {
  id: uuid('id').defaultRandom().primaryKey(),
  publicId: text('public_id').notNull(),
  userId: uuid('user_id')
    .notNull()
    .references(() => users.id, { onDelete: 'cascade' }),
  skillId: text('skill_id')
    .notNull()
    .references(() => skills.id, { onDelete: 'cascade' }),
  version: text('version').notNull(),
  previousVersion: text('previous_version'),
  versionId: uuid('version_id').references(() => skillVersions.id),
  manifestSnapshot: jsonb('manifest_snapshot').notNull().default({}),
  permissions: jsonb('permissions').notNull().default({}),
  enabled: boolean('enabled').notNull().default(true),
  status: text('status').notNull().default('active'),
  uninstalledAt: timestamp('uninstalled_at', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
})

export const skillMounts = pgTable('skill_mounts', {
  id: uuid('id').defaultRandom().primaryKey(),
  userId: uuid('user_id')
    .notNull()
    .references(() => users.id, { onDelete: 'cascade' }),
  skillInstallId: uuid('skill_install_id')
    .notNull()
    .references(() => skillInstalls.id, { onDelete: 'cascade' }),
  targetKind: text('target_kind').notNull().default('workflow_node'),
  agentId: uuid('agent_id').references(() => agents.id, { onDelete: 'cascade' }),
  workflowId: uuid('workflow_id').references(() => workflows.id, {
    onDelete: 'cascade',
  }),
  nodeId: text('node_id'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
})

export const skillInstallAudits = pgTable('skill_install_audits', {
  id: uuid('id').defaultRandom().primaryKey(),
  userId: uuid('user_id')
    .notNull()
    .references(() => users.id, { onDelete: 'cascade' }),
  installId: uuid('install_id').references(() => skillInstalls.id, {
    onDelete: 'cascade',
  }),
  skillId: text('skill_id').notNull(),
  action: text('action').notNull(),
  metadata: jsonb('metadata').notNull().default({}),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
})

export const skillPermissionGrants = pgTable('skill_permission_grants', {
  id: uuid('id').defaultRandom().primaryKey(),
  userId: uuid('user_id')
    .notNull()
    .references(() => users.id, { onDelete: 'cascade' }),
  installId: uuid('install_id')
    .notNull()
    .references(() => skillInstalls.id, { onDelete: 'cascade' }),
  kind: text('kind').notNull(),
  value: text('value').notNull(),
  grantedAt: timestamp('granted_at', { withTimezone: true }).notNull().defaultNow(),
  revokedAt: timestamp('revoked_at', { withTimezone: true }),
})

export const skillRunAudits = pgTable('skill_run_audits', {
  id: uuid('id').defaultRandom().primaryKey(),
  userId: uuid('user_id')
    .notNull()
    .references(() => users.id, { onDelete: 'cascade' }),
  installId: uuid('install_id').references(() => skillInstalls.id, {
    onDelete: 'set null',
  }),
  skillId: text('skill_id').notNull(),
  versionId: uuid('version_id').references(() => skillVersions.id, {
    onDelete: 'set null',
  }),
  scriptPath: text('script_path').notNull().default(''),
  status: text('status').notNull().default('pending'),
  exitCode: integer('exit_code'),
  durationMs: integer('duration_ms'),
  networkDomains: jsonb('network_domains').notNull().default([]),
  detail: jsonb('detail').notNull().default({}),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
})

export const skillInstallEvents = pgTable('skill_install_events', {
  id: uuid('id').defaultRandom().primaryKey(),
  skillId: text('skill_id')
    .notNull()
    .references(() => skills.id, { onDelete: 'cascade' }),
  userId: uuid('user_id')
    .notNull()
    .references(() => users.id, { onDelete: 'cascade' }),
  installId: uuid('install_id').references(() => skillInstalls.id, {
    onDelete: 'set null',
  }),
  action: text('action').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
})

export const schema = {
  users,
  workflows,
  workflowVersions,
  runs,
  nodeRuns,
  runEvents,
  artifacts,
  knowledgeBases,
  documents,
  documentChunks,
  modelConnections,
  agents,
  agentConversations,
  agentMessages,
  agentInvocations,
  agentInvocationEvents,
  agentToolCalls,
  knowledgeIngestJobs,
  mcpMarketSources,
  mcpMarketEntries,
  mcpMarketVersions,
  mcpConnections,
  registryEntries,
  pluginRegistryDismissals,
  templateCatalog,
  skills,
  skillVersions,
  skillAudits,
  skillImportPreviews,
  skillInstalls,
  skillMounts,
  skillInstallAudits,
  skillPermissionGrants,
  skillRunAudits,
  skillInstallEvents,
}
