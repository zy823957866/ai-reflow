# Worker Queue Optimization Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Reduce idle PostgreSQL polling, heartbeat write amplification, and queue scan cost without changing worker job semantics.

**Architecture:** Keep PostgreSQL as the source of truth and retain `SKIP LOCKED` leases. Add adaptive polling, configurable timing/pool limits, throttled expired-lease recovery, and targeted partial indexes.

**Tech Stack:** TypeScript, Node test runner, postgres.js, PostgreSQL migrations, pnpm.

**Spec:** Conversation-approved optimization plan in this thread (2026-11-30).

## Global Constraints

- Preserve existing job status, lease, retry, cancellation, and user-scope semantics.
- Do not revert unrelated worktree changes.
- Default behavior must remain safe for a single worker process.
- New environment variables must have defaults so existing `.env` files keep working.

## Review Focus

- A new job must still be claimed promptly after an idle period.
- Worker shutdown must still drain active jobs and stop polling.
- Agent and ingest expired leases must still be recovered.
- Migration SQL must be additive and safe to re-run through the existing migration runner.
- Higher database pool limits must not change repository scoping.

---

### Task 1: Adaptive idle polling

**Files:**
- Modify: `apps/worker/src/roles/role-pool.ts`
- Test: `test/worker/roles/role-pool.test.ts`

**Interfaces:**
- Produces: `nextPollDelay(previousDelayMs, options): number`
- Produces: optional `maxPollIntervalMs`, `jitterRatio`, `random`, and `sleep` options on `RolePoolOptions`

- [x] Write a failing test for exponential idle delays, cap, jitter, and reset after a job.
- [x] Run the role-pool test and verify the new imports/functions fail.
- [x] Implement adaptive polling with jitter and preserved abort behavior.
- [x] Run the role-pool test until it passes.

### Task 2: Configurable worker timing and pool limit

**Files:**
- Modify: `packages/platform/src/config.ts`
- Modify: `packages/platform/src/db/client.ts`
- Modify: `apps/worker/src/main.ts`
- Modify: `apps/worker/src/roles/agent-role.ts`
- Modify: `apps/worker/src/roles/ingest-role.ts`
- Test: `test/worker/roles/config.test.ts`
- Test: `test/platform/db/client.test.ts`

**Interfaces:**
- Produces env defaults: `WORKER_MAX_POLL_INTERVAL_MS=5000`, `WORKER_POLL_JITTER_RATIO=0.2`, `WORKER_HEARTBEAT_INTERVAL_MS=5000`, `WORKER_DRAFT_FLUSH_INTERVAL_MS=300`, `WORKER_DATABASE_POOL_MAX=24`
- Produces: `createDatabase(databaseUrl, maxConnections = 12)`

- [x] Write failing tests for config defaults/overrides and worker pool sizing.
- [x] Run the focused tests and verify failure.
- [x] Implement config fields, pool parameter, and pass the values into role execution.
- [x] Run focused tests until they pass.

### Task 3: Throttle expired-lease recovery

**Files:**
- Modify: `packages/platform/src/db/repositories/agent-invocation-repository.ts`
- Modify: `packages/platform/src/db/repositories/knowledge-ingest-repository.ts`
- Test: `test/worker/user-scope.test.ts`

**Interfaces:**
- Produces: optional third `claimNext` parameter `recoveryIntervalMs`, default `5000`

- [x] Write failing tests proving repeated claims skip recovery within the interval and recover again when it expires.
- [x] Run the focused tests and verify failure.
- [x] Implement per-repository recovery throttling while preserving the first recovery.
- [x] Run the focused tests until they pass.

### Task 4: Queue indexes

**Files:**
- Create: `packages/platform/src/db/migrations/0012_worker_queue_indexes.sql`

- [x] Add partial indexes for global agent/ingest claims and expired leases.
- [x] Run the migration against the local database and verify it applies.

### Task 5: Documentation

**Files:**
- Modify: `infra/compose/README.md`

- [x] Document the new worker tuning variables and the optional `worker-core` / `worker-ingest` split.
- [x] Run the full worker test suite, typecheck, and migration verification.

### Task 6: Bound per-user execution caches

**Files:**
- Create: `apps/worker/src/execution-cache.ts`
- Modify: `apps/worker/src/main.ts`
- Modify: `packages/platform/src/config.ts`
- Test: `test/worker/execution-cache.test.ts`
- Test: `test/worker/roles/config.test.ts`

**Interfaces:**
- Produces: `BoundedCache<K, V>` with `get`, `set`, and `size`
- Produces: `WORKER_EXECUTION_CACHE_MAX=256`

- [x] Write failing tests for LRU eviction and cache size configuration.
- [x] Run the focused tests and verify failure.
- [x] Implement the bounded cache and use it for workflow and ingest execution caches.
- [x] Run the focused tests until they pass.
