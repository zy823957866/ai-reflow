create table if not exists local_runners (
  id uuid primary key default uuidv7(),
  public_id text not null unique,
  user_id uuid not null references users(id) on delete cascade,
  name text not null,
  token_hash text not null unique,
  status text not null default 'active',
  os text not null default '',
  arch text not null default '',
  version text not null default '',
  capabilities jsonb not null default '{}'::jsonb,
  last_seen_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint uq_local_runners_user unique (user_id),
  constraint ck_local_runners_status check (status in ('active', 'revoked'))
);

create table if not exists local_runner_pairing_codes (
  id uuid primary key default uuidv7(),
  user_id uuid not null references users(id) on delete cascade,
  code_hash text not null unique,
  expires_at timestamptz not null,
  consumed_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists ix_local_runner_pairing_user_expiry
  on local_runner_pairing_codes (user_id, expires_at desc);

create table if not exists skill_runtime_grants (
  id uuid primary key default uuidv7(),
  public_id text not null unique,
  user_id uuid not null references users(id) on delete cascade,
  skill_install_id uuid not null references skill_installs(id) on delete cascade,
  runner_id uuid not null references local_runners(id) on delete cascade,
  bins jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now(),
  revoked_at timestamptz
);

create unique index if not exists uq_skill_runtime_grants_active
  on skill_runtime_grants (user_id, skill_install_id)
  where revoked_at is null;

create table if not exists local_runner_jobs (
  id uuid primary key default uuidv7(),
  public_id text not null unique,
  user_id uuid not null references users(id) on delete cascade,
  runner_id uuid not null references local_runners(id) on delete cascade,
  kind text not null,
  status text not null default 'pending',
  payload jsonb not null default '{}'::jsonb,
  result jsonb,
  error jsonb,
  timeout_ms integer not null default 60000,
  expires_at timestamptz not null,
  claimed_at timestamptz,
  finished_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint ck_local_runner_jobs_kind check (
    kind in ('exec_bin', 'install_runtime')
  ),
  constraint ck_local_runner_jobs_status check (
    status in ('pending', 'running', 'succeeded', 'failed', 'expired')
  )
);

create index if not exists ix_local_runner_jobs_claim
  on local_runner_jobs (runner_id, status, created_at);
