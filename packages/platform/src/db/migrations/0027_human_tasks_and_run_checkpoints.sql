create table if not exists run_checkpoints (
  run_id uuid primary key references runs(id) on delete cascade,
  user_id uuid not null references users(id) on delete cascade,
  state jsonb not null,
  waiting_node_id text not null,
  waiting_attempt integer not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint ck_run_checkpoints_attempt check (waiting_attempt >= 1)
);

create index if not exists ix_run_checkpoints_user
  on run_checkpoints (user_id, updated_at desc);

create table if not exists human_tasks (
  id uuid primary key default uuidv7(),
  public_id text not null,
  user_id uuid not null references users(id) on delete cascade,
  run_id uuid not null references runs(id) on delete cascade,
  node_id text not null,
  attempt integer not null default 1,
  status text not null default 'waiting',
  mode text not null default 'approval',
  title text not null,
  description text,
  form_schema jsonb not null default '{}'::jsonb,
  decision_options jsonb not null default '["approved","rejected"]'::jsonb,
  assignee text,
  timeout_policy text not null default 'wait',
  timeout_ms integer,
  expires_at timestamptz,
  payload jsonb not null default '{}'::jsonb,
  submission jsonb,
  submitted_by text,
  submitted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint uq_human_tasks_user_public unique (user_id, public_id),
  constraint uq_human_tasks_run_node_attempt unique (run_id, node_id, attempt),
  constraint ck_human_tasks_attempt check (attempt >= 1),
  constraint ck_human_tasks_status check (
    status in ('waiting', 'completed', 'cancelled', 'timed_out')
  ),
  constraint ck_human_tasks_mode check (mode in ('form', 'approval')),
  constraint ck_human_tasks_timeout_policy check (
    timeout_policy in ('wait', 'timeout', 'fail')
  )
);

create index if not exists ix_human_tasks_user_status
  on human_tasks (user_id, status, created_at desc);
create index if not exists ix_human_tasks_run
  on human_tasks (run_id, created_at desc);
create index if not exists ix_human_tasks_due
  on human_tasks (status, expires_at)
  where status = 'waiting' and expires_at is not null;
