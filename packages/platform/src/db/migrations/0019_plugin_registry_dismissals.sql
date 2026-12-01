create table if not exists plugin_registry_dismissals (
  user_id uuid not null references users(id) on delete cascade,
  entry_id text not null references registry_entries(id) on delete cascade,
  dismissed_at timestamptz not null default now(),
  primary key (user_id, entry_id)
);

create index if not exists ix_plugin_registry_dismissals_user
  on plugin_registry_dismissals (user_id, dismissed_at desc);
