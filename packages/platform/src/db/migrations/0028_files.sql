create table if not exists files (
  id uuid primary key default uuidv7(),
  public_id text not null,
  user_id uuid not null references users(id),
  name text not null,
  mime text not null,
  size integer not null,
  storage_key text not null,
  source text not null default 'upload',
  created_at timestamptz not null default now(),
  constraint uq_files_user_public unique (user_id, public_id),
  constraint uq_files_storage_key unique (storage_key),
  constraint ck_files_source check (source in ('upload', 'generated'))
);

create index if not exists ix_files_user_created
  on files (user_id, created_at desc);
