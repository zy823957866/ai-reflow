insert into users (
  id, username, user_no, password, role, status
)
values (
  '00000000-0000-7000-8000-000000000001',
  'admin',
  'ADMIN001',
  'scrypt$37f88264d5873026129b5a699b3b9878$27b4ebde9d43d66dc9446bf28df9a7b6101df0539051903e6cc5997e2b99d0e04c5cd24114d994f629ecdfc33e0e242b7d88ca77f5ee29cbc0c0a0f1bd19215e',
  'admin',
  1
)
on conflict do nothing;
