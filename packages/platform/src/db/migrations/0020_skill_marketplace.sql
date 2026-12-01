alter table skills
  add column if not exists source text,
  add column if not exists slug text,
  add column if not exists owner_user_id uuid references users(id) on delete cascade,
  add column if not exists repo_stars integer not null default 0,
  add column if not exists first_seen_at timestamptz not null default now(),
  add column if not exists install_count integer not null default 0,
  add column if not exists official boolean not null default false,
  add column if not exists source_url text,
  add column if not exists source_subdir text;

alter table skills drop constraint if exists ck_skills_type;
alter table skills add constraint ck_skills_type check (
  type in ('prompt', 'tool', 'code', 'script', 'hybrid')
);

create unique index if not exists uq_skills_source_slug
  on skills (source, slug)
  where source is not null;

create table if not exists skill_versions (
  id uuid primary key default uuidv7(),
  skill_id text not null references skills(id) on delete cascade,
  version text not null,
  commit_sha text not null,
  tarball_key text not null default '',
  archive_sha256 text not null default '',
  content_hash text not null,
  manifest jsonb not null default '{}'::jsonb,
  file_list jsonb not null default '[]'::jsonb,
  scripts jsonb not null default '[]'::jsonb,
  license text not null default '',
  created_at timestamptz not null default now(),
  constraint uq_skill_versions_content unique (skill_id, content_hash)
);

create index if not exists ix_skill_versions_skill_created
  on skill_versions (skill_id, created_at desc);

create table if not exists skill_audits (
  id uuid primary key default uuidv7(),
  skill_id text not null references skills(id) on delete cascade,
  version_id uuid references skill_versions(id) on delete cascade,
  provider text not null default 'internal',
  status text not null default 'unknown',
  risk_level text not null default 'none',
  summary text not null default '',
  findings jsonb not null default '[]'::jsonb,
  audited_at timestamptz not null default now(),
  constraint ck_skill_audits_status check (
    status in ('pass', 'warn', 'fail', 'unknown')
  ),
  constraint ck_skill_audits_risk check (
    risk_level in ('none', 'low', 'medium', 'high', 'critical')
  )
);

create index if not exists ix_skill_audits_skill_version
  on skill_audits (skill_id, version_id, audited_at desc);

create table if not exists skill_import_previews (
  id uuid primary key default uuidv7(),
  public_id text not null,
  user_id uuid not null references users(id) on delete cascade,
  source text not null,
  source_url text not null,
  ref text,
  commit_sha text not null,
  storage_key text not null,
  archive_key text not null,
  skill_count integer not null default 0,
  expires_at timestamptz not null,
  consumed_at timestamptz,
  created_at timestamptz not null default now(),
  constraint uq_skill_import_previews_user_public unique (user_id, public_id)
);

create index if not exists ix_skill_import_previews_user_expiry
  on skill_import_previews (user_id, expires_at);

create table if not exists skill_install_events (
  id uuid primary key default uuidv7(),
  skill_id text not null references skills(id) on delete cascade,
  user_id uuid not null references users(id) on delete cascade,
  install_id uuid references skill_installs(id) on delete set null,
  action text not null,
  created_at timestamptz not null default now()
);

create index if not exists ix_skill_install_events_skill_created
  on skill_install_events (skill_id, created_at desc);

create unique index if not exists uq_skill_install_events_first_install
  on skill_install_events (skill_id, user_id)
  where action = 'install';

alter table skill_installs
  add column if not exists version_id uuid references skill_versions(id),
  add column if not exists status text not null default 'active',
  add column if not exists uninstalled_at timestamptz;

alter table skill_installs drop constraint if exists ck_skill_installs_status;
alter table skill_installs add constraint ck_skill_installs_status check (
  status in ('active', 'disabled', 'failed')
);

alter table skill_installs
  drop constraint if exists uq_skill_installs_workspace_skill;

create unique index if not exists uq_skill_installs_user_skill_active
  on skill_installs (user_id, skill_id)
  where uninstalled_at is null;

alter table skill_mounts
  drop constraint if exists uq_skill_mounts_install_workflow_node;

alter table skill_mounts alter column workflow_id drop not null;

alter table skill_mounts
  add column if not exists target_kind text not null default 'workflow_node',
  add column if not exists agent_id uuid references agents(id) on delete cascade;

alter table skill_mounts drop constraint if exists ck_skill_mounts_target;
alter table skill_mounts add constraint ck_skill_mounts_target check (
  (
    target_kind = 'agent'
    and agent_id is not null
    and workflow_id is null
    and node_id is null
  )
  or (
    target_kind = 'workflow_node'
    and agent_id is null
    and workflow_id is not null
  )
);

create unique index if not exists uq_skill_mounts_agent
  on skill_mounts (skill_install_id, agent_id)
  where agent_id is not null;

create unique index if not exists uq_skill_mounts_workflow_node
  on skill_mounts (skill_install_id, workflow_id, node_id)
  where workflow_id is not null;

create table if not exists skill_install_audits (
  id uuid primary key default uuidv7(),
  user_id uuid not null references users(id) on delete cascade,
  install_id uuid references skill_installs(id) on delete cascade,
  skill_id text not null,
  action text not null,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists ix_skill_install_audits_install
  on skill_install_audits (install_id, created_at desc);

create table if not exists skill_permission_grants (
  id uuid primary key default uuidv7(),
  user_id uuid not null references users(id) on delete cascade,
  install_id uuid not null references skill_installs(id) on delete cascade,
  kind text not null,
  value text not null,
  granted_at timestamptz not null default now(),
  revoked_at timestamptz,
  constraint ck_skill_permission_kind check (kind in ('network_domain'))
);

create unique index if not exists uq_skill_permission_active
  on skill_permission_grants (install_id, kind, value)
  where revoked_at is null;

create table if not exists skill_run_audits (
  id uuid primary key default uuidv7(),
  user_id uuid not null references users(id) on delete cascade,
  install_id uuid references skill_installs(id) on delete set null,
  skill_id text not null,
  version_id uuid references skill_versions(id) on delete set null,
  script_path text not null default '',
  status text not null default 'pending',
  exit_code integer,
  duration_ms integer,
  network_domains jsonb not null default '[]'::jsonb,
  detail jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists ix_skill_run_audits_install
  on skill_run_audits (install_id, created_at desc);

alter table operation_plans drop constraint if exists ck_operation_plans_kind;
alter table operation_plans add constraint ck_operation_plans_kind check (
  kind in (
    'template_clone',
    'plugin_install',
    'plugin_upgrade',
    'plugin_rollback',
    'skill_install',
    'skill_upgrade'
  )
);
