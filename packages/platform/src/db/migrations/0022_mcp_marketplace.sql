create table if not exists mcp_market_sources (
  id uuid primary key default uuidv7(),
  kind text not null,
  name text not null,
  base_url text,
  enabled boolean not null default true,
  sync_cursor text,
  last_synced_at timestamptz,
  last_error text,
  config jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint uq_mcp_market_sources_kind_name unique (kind, name),
  constraint ck_mcp_market_sources_kind check (
    kind in ('official_registry', 'curated')
  )
);

create table if not exists mcp_market_entries (
  id uuid primary key default uuidv7(),
  public_id text not null,
  source_id uuid not null references mcp_market_sources(id) on delete cascade,
  source_name text,
  slug text not null,
  name text not null,
  title text not null,
  description text not null default '',
  publisher text not null default '',
  publisher_verified boolean not null default false,
  official boolean not null default false,
  featured boolean not null default false,
  icon_url text not null default '',
  website_url text not null default '',
  repository_url text not null default '',
  categories jsonb not null default '[]'::jsonb,
  transport_kinds jsonb not null default '[]'::jsonb,
  auth_kinds jsonb not null default '[]'::jsonb,
  tool_preview jsonb not null default '[]'::jsonb,
  risk_level text not null default 'unknown',
  latest_version text not null default 'latest',
  status text not null default 'active',
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint uq_mcp_market_entries_public unique (public_id),
  constraint uq_mcp_market_entries_source_name unique (source_id, source_name),
  constraint ck_mcp_market_entries_risk check (
    risk_level in ('unknown', 'low', 'medium', 'high')
  ),
  constraint ck_mcp_market_entries_status check (
    status in ('active', 'deprecated', 'deleted')
  )
);

create index if not exists ix_mcp_market_entries_source_status
  on mcp_market_entries (source_id, status);
create index if not exists ix_mcp_market_entries_featured_name
  on mcp_market_entries (featured desc, name);

create table if not exists mcp_market_versions (
  id uuid primary key default uuidv7(),
  entry_id uuid not null references mcp_market_entries(id) on delete cascade,
  version text not null,
  manifest jsonb not null default '{}'::jsonb,
  manifest_hash text not null,
  remotes jsonb not null default '[]'::jsonb,
  packages jsonb not null default '[]'::jsonb,
  published_at timestamptz,
  status text not null default 'active',
  synced_at timestamptz not null default now(),
  constraint uq_mcp_market_versions_entry_version unique (entry_id, version),
  constraint ck_mcp_market_versions_status check (
    status in ('active', 'deprecated', 'deleted')
  )
);

create index if not exists ix_mcp_market_versions_entry_synced
  on mcp_market_versions (entry_id, synced_at desc);

alter table mcp_connections
  add column if not exists market_entry_id uuid references mcp_market_entries(id) on delete set null,
  add column if not exists market_version text,
  add column if not exists install_source text not null default 'manual',
  add column if not exists manifest_hash text,
  add column if not exists provisioning_status text not null default 'connected',
  add column if not exists provisioning_error jsonb not null default '{}'::jsonb,
  add column if not exists last_sync_at timestamptz,
  add column if not exists endpoint_credential_id uuid references credentials(id) on delete set null,
  add column if not exists endpoint_is_secret boolean not null default false,
  add column if not exists endpoint_label text not null default '';

alter table mcp_connections drop constraint if exists ck_mcp_connections_install_source;
alter table mcp_connections add constraint ck_mcp_connections_install_source check (
  install_source in ('manual', 'official_registry', 'curated')
);

alter table mcp_connections drop constraint if exists ck_mcp_connections_provisioning;
alter table mcp_connections add constraint ck_mcp_connections_provisioning check (
  provisioning_status in ('draft', 'testing', 'connected', 'failed')
);

alter table operation_plans drop constraint if exists ck_operation_plans_kind;
alter table operation_plans add constraint ck_operation_plans_kind check (
  kind in (
    'template_clone',
    'plugin_install',
    'plugin_upgrade',
    'plugin_rollback',
    'skill_install',
    'skill_upgrade',
    'mcp_connect',
    'mcp_upgrade'
  )
);
