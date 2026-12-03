# 密钥管理分类 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 为密钥管理增加 MCP / ENV 分类，并让 GitHub 技能导入从 ENV 密钥读取 Token。

**Architecture:** 复用现有 `credentials` 加密仓库和 `/api/mcp/keys` 接口，通过 metadata 与 DTO 增加 `category`、`envKey`。前端按分类过滤与创建；服务端新增 ENV 读取函数并接入技能预览、更新检查。

**Tech Stack:** TypeScript, Zod, Vue 3, Kysely, Node test runner, Playwright

**Spec:** `docs/superpowers/specs/2026-12-02-managed-secret-categories-design.md`

## Global Constraints

- 保持简体中文界面文案。
- 密钥明文不得写入日志、测试快照或最终回复。
- 现有 MCP 密钥记录必须继续可用。
- 同一用户的 ENV 变量名必须唯一。
- 手动文件修改使用 `apply_patch`。

## Review Focus

- ENV 变量名重复时必须明确报错，不得覆盖旧值。
- 编辑 ENV 时不修改密钥值时，必须保留原密文。
- MCP 连接选择器不得出现 ENV 密钥。
- GitHub 导入无 ENV Token 时仍应回退到进程环境变量。
- 三端类型与现有 MCP 绑定流程不得回归。

---

### Task 1: 后端密钥分类与 ENV 仓库

**Files:**
- Modify: `packages/core/src/schemas.ts`
- Modify: `packages/platform/src/db/repositories/credential-store.ts`
- Modify: `packages/platform/src/index.ts`
- Test: `test/platform/mcp-market-connection.test.ts`

**Interfaces:**
- Produces: `ManagedSecretCategory = 'mcp' | 'env'`
- Produces: `ManagedMcpKeyInput.category?: ManagedSecretCategory`
- Produces: `ManagedMcpKeyInput.envKey?: string`
- Produces: `readManagedEnvSecret(reader, userId, envKey): Promise<string | null>`
- DTO adds `category: ManagedSecretCategory` and optional `envKey: string`

- [ ] **Step 1: Write failing repository tests**

Add tests asserting that creating an ENV secret stores `type=env-secret`, `category=env`, `envKey=GITHUB_TOKEN`, that duplicate keys throw `ENV_SECRET_KEY_EXISTS`, and that `readManagedEnvSecret` decrypts the matching value.

- [ ] **Step 2: Run tests to verify they fail**

Run: `pnpm --filter @ai-reflow/test test -- test/platform/mcp-market-connection.test.ts`
Expected: FAIL because ENV creation and `readManagedEnvSecret` are missing.

- [ ] **Step 3: Implement schemas and repository support**

Add `category` default `mcp` and optional `envKey` to the create schema. For `env`, require a valid uppercase variable name; for `mcp`, require `authType`. Extend list/create/update/remove/reveal to cover both metadata types while keeping MCP binding helpers restricted to `mcp-auth`.

- [ ] **Step 4: Run repository tests**

Run: `pnpm --filter @ai-reflow/test test -- test/platform/mcp-market-connection.test.ts`
Expected: PASS.

### Task 2: GitHub 技能导入读取 ENV Token

**Files:**
- Modify: `apps/server/src/main.ts`
- Test: `test/web/mcp-market-structure.test.ts`

**Interfaces:**
- Consumes: `readManagedEnvSecret(reader, userId, envKey)` from Task 1.
- Produces: `resolveSkillImportToken(sql, userId): Promise<string | undefined>` in `main.ts`.

- [ ] **Step 1: Write failing structure test**

Assert that skill preview and update routes pass a token resolved from ENV secrets and that lookup order includes `GITHUB_TOKEN`, `GH_TOKEN`, then process environment.

- [ ] **Step 2: Run test to verify it fails**

Run: `pnpm --filter @ai-reflow/test test -- test/web/mcp-market-structure.test.ts`
Expected: FAIL because no ENV-backed token resolver exists.

- [ ] **Step 3: Implement token resolver and wire both routes**

Make `previewSkillImport` and `checkSkillUpdate` async, resolve the token from ENV secrets, and pass it through `SkillImportDependencies.token`.

- [ ] **Step 4: Run structure test**

Run: `pnpm --filter @ai-reflow/test test -- test/web/mcp-market-structure.test.ts`
Expected: PASS.

### Task 3: 前端 MCP / ENV 分类

**Files:**
- Modify: `apps/web/src/services/reflowApi.ts`
- Modify: `apps/web/src/pages/models/index.vue`
- Modify: `apps/web/src/pages/models/components/ManagedKeyList.vue`
- Modify: `apps/web/src/pages/models/components/ManagedKeyDialog.vue`
- Modify: `apps/web/src/pages/mcp/McpConnectionsPage.vue`
- Test: `test/web/mcp-market-structure.test.ts`

**Interfaces:**
- Consumes: DTO fields `category` and `envKey` from Task 1.
- Produces: `ManagedSecretCategory` frontend type and category-aware create/edit payloads.

- [ ] **Step 1: Extend failing frontend structure tests**

Assert `MCP` / `ENV` tabs, ENV variable-name field, category-aware create payload, and MCP connection filtering by `category === 'mcp'`.

- [ ] **Step 2: Run test to verify it fails**

Run: `pnpm --filter @ai-reflow/test test -- test/web/mcp-market-structure.test.ts`
Expected: FAIL because the category UI is missing.

- [ ] **Step 3: Implement category state and forms**

Add tab counts and filtering in `ManagedKeyList`, category-aware fields and validation in `ManagedKeyDialog`, and current-category creation in `models/index.vue`.

- [ ] **Step 4: Restrict MCP selectors**

Filter `listMcpKeys()` results to MCP category before passing them to MCP detail and manual-add controls.

- [ ] **Step 5: Run frontend and platform tests**

Run: `pnpm --filter @ai-reflow/test test -- test/web/mcp-market-structure.test.ts test/platform/mcp-market-connection.test.ts`
Expected: PASS.

### Task 4: 写入 GitHub Token 并验证

**Files:**
- No source file changes.
- Data: active local database `credentials` table.

**Interfaces:**
- Consumes: ENV secret repository from Task 1.

- [ ] **Step 1: Remove all GitHub token entries from `.env`**

Verify no `GITHUB_TOKEN=` or `GH_TOKEN=` line remains.

- [ ] **Step 2: Insert both provided tokens as ENV secrets**

Use the server-side repository with `DEFAULT_USER_ID`; names and variable keys follow the spec. Do not print values.

- [ ] **Step 3: Verify persisted metadata and decryptability**

Assert two ENV records exist, variable names are correct, and the values decrypt without writing them to output.

- [ ] **Step 4: Run full verification**

Run:

```powershell
pnpm typecheck
pnpm typecheck:server
pnpm --filter @ai-reflow/worker typecheck
pnpm test
pnpm build
```

Expected: all commands exit 0.

- [ ] **Step 5: Restart services and run UI check**

Restart only the backend, verify `/api/health`, then run the managed-key section of `pnpm smoke:mcp-marketplace` or an equivalent Playwright check at desktop and mobile widths.
