create table if not exists skill_catalog_dismissals (
  user_id uuid not null references users(id) on delete cascade,
  skill_id text not null references skills(id) on delete cascade,
  dismissed_at timestamptz not null default now(),
  primary key (user_id, skill_id)
);

create index if not exists ix_skill_catalog_dismissals_user
  on skill_catalog_dismissals (user_id, dismissed_at desc);
