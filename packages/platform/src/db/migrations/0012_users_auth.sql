alter table workspaces rename to users;

do $$
declare
  item record;
begin
  for item in
    select table_name
    from information_schema.columns
    where table_schema = 'public'
      and column_name = 'workspace_id'
  loop
    execute format(
      'alter table %I rename column workspace_id to user_id',
      item.table_name
    );
  end loop;
end
$$;

alter table users
  add column if not exists username text,
  add column if not exists user_no text,
  add column if not exists password text,
  add column if not exists role text not null default 'member',
  add column if not exists status smallint not null default 1;

update users
set
  username = 'admin',
  user_no = 'ADMIN001',
  password = 'scrypt$37f88264d5873026129b5a699b3b9878$27b4ebde9d43d66dc9446bf28df9a7b6101df0539051903e6cc5997e2b99d0e04c5cd24114d994f629ecdfc33e0e242b7d88ca77f5ee29cbc0c0a0f1bd19215e',
  role = 'admin',
  status = 1
where id = '00000000-0000-7000-8000-000000000001';

update users
set
  username = 'user_' || substring(replace(id::text, '-', '') from 1 for 8),
  user_no = 'USER' || upper(substring(replace(id::text, '-', '') from 1 for 8)),
  password = 'scrypt$37f88264d5873026129b5a699b3b9878$27b4ebde9d43d66dc9446bf28df9a7b6101df0539051903e6cc5997e2b99d0e04c5cd24114d994f629ecdfc33e0e242b7d88ca77f5ee29cbc0c0a0f1bd19215e',
  role = 'member',
  status = 1
where username is null;

alter table users
  drop column if exists name,
  drop column if exists slug;

alter table users
  alter column username set not null,
  alter column user_no set not null,
  alter column password set not null,
  alter column role drop default,
  alter column role set not null,
  alter column status drop default,
  alter column status set not null;

alter table users
  add constraint ck_users_role check (role in ('admin', 'member')),
  add constraint ck_users_status check (status in (0, 1));

create unique index if not exists uq_users_username_lower
  on users (lower(username))
  where deleted_at is null;
create unique index if not exists uq_users_user_no
  on users (user_no)
  where deleted_at is null;
create unique index if not exists uq_users_single_admin
  on users (role)
  where role = 'admin' and deleted_at is null;
