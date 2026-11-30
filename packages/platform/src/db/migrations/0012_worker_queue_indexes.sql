create index if not exists ix_agent_invocations_claim
  on agent_invocations (created_at)
  where status in ('queued', 'interrupted');

create index if not exists ix_agent_invocations_expired
  on agent_invocations (lease_expires_at)
  where status = 'running';

create index if not exists ix_knowledge_ingest_jobs_claim
  on knowledge_ingest_jobs (next_retry_at, created_at)
  where status = 'queued';

create index if not exists ix_knowledge_ingest_jobs_expired
  on knowledge_ingest_jobs (lease_expires_at)
  where status = 'running';
