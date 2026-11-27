# 用户登录与用户管理 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 将 `workspaces` 迁移为唯一的 `users` 账号与数据归属表，并补齐登录、管理员用户管理和按用户隔离的服务端与 Worker 运行链路。

**Architecture:** `users.id` 直接作为业务表的 `user_id`。API 使用 HttpOnly 签名 Cookie 认证，并按当前用户创建数据仓库。Worker 从全局队列领取任务后，以任务行上的 `user_id` 创建对应仓库和运行时。前端新增登录页、管理员用户管理页和路由守卫。

**Tech Stack:** Vue 3、Vue Router、Pinia、shadcn-vue/reka-ui、NestJS、postgres.js、PostgreSQL、Node.js `crypto`、Node test runner。

**Spec:** `docs/superpowers/specs/2026-11-27-user-auth-management-design.md`

## Global Constraints

- 用户字段固定为 `username`、`user_no`、`password`、`role`、`status`。
- 密码默认 `123456`，长度必须为 6 至 16 位。
- `status` 只允许整数 `0` 和 `1`。
- 新增用户角色固定为 `member`，前后端都不可提交为 `admin`。
- 初始管理员用户名为 `admin`，工号为 `ADMIN001`。
- Google 登录、GitHub 登录和“立即注册”只保留禁用入口。
- 密码列保存 scrypt 哈希，不保存明文。
- 不新增 session 表。

## Review Focus

- 禁用用户持有旧 Cookie 时，下一次请求必须立即拒绝。
- 新增用户接口收到 `role=admin` 时必须拒绝，不能只依赖前端禁用。
- 管理员停用自己时必须被拒绝，避免唯一管理账号被锁死。
- 跨用户访问工作流、运行或 Agent 资源时必须返回 404。
- Worker 处理非管理员用户任务时，不能读取默认管理员的数据。

---

### Task 1: Password and session primitives

**Files:**
- Create: `packages/platform/src/security/password.ts`
- Create: `apps/server/src/auth.ts`
- Modify: `packages/platform/src/index.ts`
- Test: `test/platform/security/password.test.ts`
- Test: `test/server/auth.test.ts`

**Interfaces:**
- Produces: `hashPassword(password: string): string`
- Produces: `verifyPassword(password: string, stored: string): boolean`
- Produces: `signSessionToken(input: { userId: string; role: 'admin' | 'member'; secret: string; now?: number }): string`
- Produces: `verifySessionToken(token: string, secret: string, now?: number): { userId: string; role: 'admin' | 'member' } | null`
- Produces: `sessionCookie(token: string, secure: boolean): string`
- Produces: `clearSessionCookie(secure: boolean): string`

- [ ] **Step 1: Write password tests**

Assert that `hashPassword('123456')` starts with `scrypt$`, differs across calls, accepts the original password, rejects a wrong password, and rejects malformed stored values.

- [ ] **Step 2: Run password tests and watch them fail**

Run: `pnpm --filter @ai-reflow/test exec tsx --test platform/security/password.test.ts`
Expected: FAIL because `packages/platform/src/security/password.ts` does not exist.

- [ ] **Step 3: Implement scrypt password hashing**

Use `scryptSync`, a 16-byte random salt, and format the stored value as `scrypt$<saltHex>$<hashHex>`. Compare with `timingSafeEqual`.

- [ ] **Step 4: Write session tests**

Assert valid round-trip, rejection after tampering, rejection after expiry, and `HttpOnly; SameSite=Lax` in the cookie.

- [ ] **Step 5: Run session tests and watch them fail**

Run: `pnpm --filter @ai-reflow/test exec tsx --test server/auth.test.ts`
Expected: FAIL because `apps/server/src/auth.ts` does not exist.

- [ ] **Step 6: Implement signed session tokens and cookie helpers**

Encode `{ sub, role, exp }` as base64url JSON and append an HMAC-SHA256 signature. Use a seven-day expiry.

- [ ] **Step 7: Run both test files**

Run: `pnpm --filter @ai-reflow/test exec tsx --test platform/security/password.test.ts server/auth.test.ts`
Expected: PASS.

- [ ] **Step 8: Commit**

```bash
git add packages/platform/src/security/password.ts packages/platform/src/index.ts apps/server/src/auth.ts test/platform/security/password.test.ts test/server/auth.test.ts
git commit -m "feat(auth): add password and session primitives"
```

### Task 2: Migrate workspaces to users and add the user repository

**Files:**
- Create: `packages/platform/src/db/migrations/0012_users_auth.sql`
- Create: `packages/platform/src/db/repositories/user-repository.ts`
- Modify: `packages/platform/src/db/schema.ts`
- Modify: `packages/platform/src/db/repositories/*.ts`
- Modify: `packages/platform/src/db/seed.ts`
- Modify: `apps/**`, `packages/**`, `test/**` for the mechanical `workspaceId` → `userId` and `workspace_id` → `user_id` rename
- Test: `test/platform/db/repositories/user-repository.test.ts`

**Interfaces:**
- Produces: `UserRow`, `UserDto`, `CreateUserInput`
- Produces: `UserRepository.findByUsername(username: string): Promise<UserRow | null>`
- Produces: `UserRepository.findById(id: string): Promise<UserDto | null>`
- Produces: `UserRepository.list(): Promise<UserDto[]>`
- Produces: `UserRepository.create(input: CreateUserInput): Promise<UserDto>`
- Produces: `UserRepository.updateStatus(id: string, status: 0 | 1): Promise<UserDto>`

- [ ] **Step 1: Write repository tests**

Assert that create always stores role `member`, rejects a non-member role, hashes the password, maps status to `0 | 1`, and never returns `password` in DTOs.

- [ ] **Step 2: Run the tests and watch them fail**

Run: `pnpm --filter @ai-reflow/test exec tsx --test platform/db/repositories/user-repository.test.ts`
Expected: FAIL because `UserRepository` does not exist.

- [ ] **Step 3: Add migration `0012_users_auth.sql`**

Rename `workspaces` to `users`; add `username`, `user_no`, `password`, `role`, `status`; drop `name` and `slug`; seed the demo row as `admin` / `ADMIN001` with the precomputed scrypt hash for `123456`; rename every public `workspace_id` column to `user_id`; add username and user-number unique indexes plus the single-admin partial unique index.

- [ ] **Step 4: Update Drizzle schema and repositories**

Rename the schema table to `users`, change every store scope field to `user_id`/`userId`, and replace all fixed `DEFAULT_WORKSPACE_ID` usage with `DEFAULT_USER_ID`.

- [ ] **Step 5: Implement `UserRepository`**

Always hash passwords before insert, force role `member`, use `status in (0,1)`, and expose only safe DTO fields.

- [ ] **Step 6: Run platform tests**

Run: `pnpm --filter @ai-reflow/test run test:platform`
Expected: PASS.

- [ ] **Step 7: Run type checks**

Run: `pnpm typecheck:server && pnpm typecheck:worker`
Expected: PASS.

- [ ] **Step 8: Commit**

```bash
git add packages apps test docs
git commit -m "feat(auth): migrate workspace scope to users"
```

### Task 3: Add server authentication and user management APIs

**Files:**
- Modify: `apps/server/src/main.ts`
- Modify: `packages/platform/src/config.ts`
- Modify: `.env.example`
- Test: `test/server/user-api.test.ts`

**Interfaces:**
- Produces: `GET /api/auth/me`
- Produces: `POST /api/auth/login`
- Produces: `POST /api/auth/logout`
- Produces: `GET /api/users`
- Produces: `POST /api/users`
- Produces: `PATCH /api/users/:id/status`

- [ ] **Step 1: Write API-boundary tests**

Assert public path detection, admin-only authorization, status validation, password length validation, rejection of `role=admin`, and self-disable rejection.

- [ ] **Step 2: Run the tests and watch them fail**

Run: `pnpm --filter @ai-reflow/test exec tsx --test server/user-api.test.ts`
Expected: FAIL because the auth and user API helpers do not exist.

- [ ] **Step 3: Implement the global auth guard**

Allow `/api/health` and `/api/auth/login`; require the signed cookie for other `/api` routes; load the user from `users`; reject status `0`; attach the safe authenticated user to the request.

- [ ] **Step 4: Implement auth and user controllers**

Login verifies username/password and writes the HttpOnly cookie. Logout clears it. User creation defaults password to `123456` and forces `member`. Status updates reject disabling the current administrator.

- [ ] **Step 5: Scope `ApiController` by request user**

Inject the request, replace every `database.workspaceId` repository construction with the authenticated user ID, and keep MCP token authentication independent.

- [ ] **Step 6: Enable credentialed CORS**

Set `credentials: true` and allow the existing web origins.

- [ ] **Step 7: Run server tests**

Run: `pnpm --filter @ai-reflow/test run test:server`
Expected: PASS.

- [ ] **Step 8: Commit**

```bash
git add apps/server packages/platform .env.example test/server
git commit -m "feat(auth): add login and user management APIs"
```

### Task 4: Make worker queues user-aware

**Files:**
- Modify: `packages/platform/src/db/repositories/run-repository.ts`
- Modify: `packages/platform/src/db/repositories/agent-invocation-repository.ts`
- Modify: `packages/platform/src/db/repositories/knowledge-ingest-repository.ts`
- Modify: `apps/worker/src/main.ts`
- Modify: `apps/worker/src/runtime-services.ts`
- Modify: `apps/worker/src/agent-runtime-factory.ts`
- Modify: `apps/worker/src/roles/agent-role.ts`
- Modify: `apps/worker/src/roles/ingest-role.ts`
- Test: `test/worker/user-scope.test.ts`

**Interfaces:**
- Produces: `ClaimedRun.userId`
- Produces: `ClaimedAgentInvocation.userId`
- Produces: `ClaimedIngestJob.userId`
- Produces: queue repositories that can claim across all users when constructed without a user ID.

- [ ] **Step 1: Write worker scope tests**

Assert that each claimed row carries its user ID and that execution repositories are created with that ID.

- [ ] **Step 2: Run the tests and watch them fail**

Run: `pnpm --filter @ai-reflow/test exec tsx --test worker/user-scope.test.ts`
Expected: FAIL because claimed jobs do not expose `userId`.

- [ ] **Step 3: Add cross-user claim support**

When the repository has no user ID, claim globally and return the row owner. Scoped data methods continue to require a concrete `userId`.

- [ ] **Step 4: Use task owner in worker execution**

Create per-task repositories, runtime services and ingest chunk stores from the claimed `userId`.

- [ ] **Step 5: Run worker tests and type checks**

Run: `pnpm --filter @ai-reflow/test run test:worker && pnpm typecheck:worker`
Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add packages/platform apps/worker test/worker
git commit -m "feat(worker): process queues across user scopes"
```

### Task 5: Add web authentication store and route guard

**Files:**
- Create: `apps/web/src/stores/auth.ts`
- Create: `apps/web/src/stores/index.ts`
- Modify: `apps/web/src/api/client.ts`
- Modify: `apps/web/src/services/reflowApi.ts`
- Modify: `apps/web/src/router/index.ts`
- Modify: `apps/web/src/main.ts`
- Test: `test/web/auth-routing.test.ts`

**Interfaces:**
- Produces: `AuthUser` with `id`, `username`, `userNo`, `role`, `status`
- Produces: `useAuthStore().loadMe()`, `login()`, `logout()`

- [ ] **Step 1: Write routing tests**

Assert `/login` is public, `/users` requires admin, protected routes redirect when `me` fails, and API calls use credentials.

- [ ] **Step 2: Run the tests and watch them fail**

Run: `pnpm --filter @ai-reflow/test exec tsx --test web/auth-routing.test.ts`
Expected: FAIL because the auth store and routes do not exist.

- [ ] **Step 3: Implement auth store and API methods**

Load the current user once, expose login/logout, and clear state on 401.

- [ ] **Step 4: Implement router guard and API credentials**

Redirect unauthenticated users to `/login?redirect=...` and non-admin users away from `/users`.

- [ ] **Step 5: Run web tests**

Run: `pnpm --filter @ai-reflow/test exec tsx --test web/auth-routing.test.ts`
Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add apps/web test/web
git commit -m "feat(web): add auth store and route guard"
```

### Task 6: Build the login page with reserved providers

**Files:**
- Create: `apps/web/src/pages/LoginPage.vue`
- Modify: `apps/web/src/App.vue`
- Modify: `apps/web/src/router/index.ts`
- Test: `test/web/login-page.test.ts`

- [ ] **Step 1: Write login-page tests**

Assert username/password fields, 6-16 password bounds, disabled Google/GitHub buttons, disabled registration entry, and redirect handling.

- [ ] **Step 2: Run the tests and watch them fail**

Run: `pnpm --filter @ai-reflow/test exec tsx --test web/login-page.test.ts`
Expected: FAIL because `LoginPage.vue` does not exist.

- [ ] **Step 3: Implement the login page**

Use shared `Button`, `Input`, `Label`, and `BrandMark`. Keep the app-focused visual language and show inline credentials errors.

- [ ] **Step 4: Run login-page tests**

Run: `pnpm --filter @ai-reflow/test exec tsx --test web/login-page.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add apps/web/src/pages/LoginPage.vue apps/web/src/App.vue apps/web/src/router/index.ts test/web/login-page.test.ts
git commit -m "feat(web): add login experience"
```

### Task 7: Build user management and navigation

**Files:**
- Create: `apps/web/src/pages/UsersPage.vue`
- Modify: `apps/web/src/components/Menu.vue`
- Modify: `apps/web/src/router/index.ts`
- Test: `test/web/users-page.test.ts`

- [ ] **Step 1: Write users-page tests**

Assert columns for username, user number, role, status and creation time; the create dialog disables role; status uses `Switch`; current admin cannot disable self; reserved auth providers do not call external APIs.

- [ ] **Step 2: Run the tests and watch them fail**

Run: `pnpm --filter @ai-reflow/test exec tsx --test web/users-page.test.ts`
Expected: FAIL because `UsersPage.vue` does not exist.

- [ ] **Step 3: Implement the users page**

Follow the existing management page patterns, use a table, a create dialog, and a `Switch` that calls the status API and reverts on failure.

- [ ] **Step 4: Add admin-only navigation and account footer**

Show “用户管理” only for `admin`; show current username, user number, role and logout in the sidebar footer.

- [ ] **Step 5: Run users-page tests**

Run: `pnpm --filter @ai-reflow/test exec tsx --test web/users-page.test.ts`
Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add apps/web/src/pages/UsersPage.vue apps/web/src/components/Menu.vue apps/web/src/router/index.ts test/web/users-page.test.ts
git commit -m "feat(web): add user management"
```

### Task 8: Seed, migrate, and verify end to end

**Files:**
- Modify: `packages/platform/src/db/seed.ts`
- Modify: `.env.example`
- Modify: `infra/compose/docker-compose.yml`
- Modify: `docs/需求拆解/13-database-schema-and-relationships.md` only where the users model supersedes workspaces

- [ ] **Step 1: Update seed and environment examples**

Seed `admin` / `ADMIN001` / password `123456`; replace workspace environment names with user names; add optional `SESSION_SECRET`.

- [ ] **Step 2: Run the migration against the configured database**

Run: `pnpm db:migrate`
Expected: migration `0012_users_auth.sql` applies or is already applied.

- [ ] **Step 3: Run the seed**

Run: `pnpm db:seed`
Expected: seed completes and admin login is available.

- [ ] **Step 4: Run the full automated suite**

Run: `pnpm test && pnpm typecheck && pnpm typecheck:server && pnpm typecheck:worker`
Expected: PASS.

- [ ] **Step 5: Run the app and verify login pages in a browser**

Run: `pnpm dev`
Expected: `/login` renders, admin can log in, `/users` lists users, status switch works, Google/GitHub/register controls are disabled.

- [ ] **Step 6: Commit**

```bash
git add packages/platform/src/db/seed.ts .env.example infra/compose/docker-compose.yml docs
git commit -m "chore(auth): seed admin and document user model"
```
