# MCP 市场与连接中心 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 把 `/mcp` 升级为支持市场发现、远程连接计划、手动添加和现有连接管理的“MCP 连接”中心。

**Architecture:** 市场数据落 PostgreSQL，本地精选目录在仓库内维护，官方 MCP Registry 由服务端按页同步为快照。市场连接与手动添加统一经过一次性计划、服务端 SSRF 校验、`initialize`、`tools/list` 和 schema 缓存；P0 只接受远程 `streamable-http`/`sse`，不执行本地 `stdio`。

**Tech Stack:** Vue 3、vue-router、Tailwind/UnoCSS、NestJS、PostgreSQL、postgres.js、Zod、MCP TypeScript SDK、node:test、tsx、pnpm。

**Spec:** `docs/superpowers/specs/2026-12-01-mcp-marketplace-design.md`

## Global Constraints

- 主菜单顺序固定为：模板市场、插件市场、MCP 连接、智能体、技能市场。
- `/mcp` 路由保持不变，页面标题固定为“MCP 连接”。
- 市场操作统一使用“连接”，不得使用会被理解为下载本地程序的“安装”。
- P0 只允许 `streamable-http` 和 `sse`；拒绝 `stdio`、`npx`、`uvx`、Docker、`command`、`args`、`env`。
- 浏览器不得直连 MCP endpoint，所有连接与工具发现由服务端代理。
- 只允许 HTTPS；本地开发仅在 `AI_REFLOW_ALLOW_PRIVATE=true` 时允许 HTTP/私网。
- Dify 完整 URL、Bearer token 和自定义 header 值只能加密落库，不出现在 API、日志、错误、事件或审计中。
- 官方 Registry 的“发布方已验证”只表示命名空间验证，不表示安全扫描通过。
- Registry 浏览请求只读本地快照，不实时访问 Registry。
- 未知工具数量显示“连接后查看工具”，不得伪造为 0 个工具。
- 新连接默认 `enabled=false`，只有 `provisioning_status=connected` 后才允许启用。
- 现有 `/api/mcp/servers`、工具 schema、Workflow as MCP Tool 和调用审计保持兼容。
- 所有用户可见文案使用简体中文。

## Review Focus

- Dify URL 的 query、path token 或 userinfo 一旦出现在列表、详情、错误或审计中，用户会泄漏可直接调用其应用空间的凭证。
- 粘贴 JSON 同时含 `url` 与 `command` 时，如果浏览器只取 `url`，用户会误以为本地命令被安全忽略；应明确拒绝并要求改为远程配置。
- 连接测试成功但用户尚未确认时，如果 `enabled` 自动变为 true，任何工作流都可能立即调用未确认工具；应保持停用直到用户启用。
- Registry 条目没有远程 endpoint 时，如果仍展示可点击“连接”，用户会遇到无法解释的失败；应展示“本地安装暂不支持”并禁用连接。
- 连接失败后如果工具缓存仍可被工作流发现，用户会调用未完成 provisioning 的工具；失败连接必须保持停用且不扩大可用工具范围。

---

### Task 1: 导航与 MCP 页面骨架

**Files:**
- Modify: `apps/web/src/components/Menu.vue`
- Modify: `apps/web/src/router/index.ts`
- Modify: `apps/web/src/pages/McpPage.vue`
- Modify: `test/web/plugin-market-structure.test.ts`
- Modify: `test/web/skills-market-structure.test.ts`
- Create: `test/web/mcp-market-structure.test.ts`

**Interfaces:**
- Consumes: 现有 vue-router `meta.title` 和 `Menu.vue` 的 `primaryNav`.
- Produces: `primaryNav` 中 `{ to: '/mcp', label: 'MCP 连接', icon: Plug }`；`McpPage.vue` 暴露 `view: 'market' | 'connections' | 'manual'` 作为后续视图切换状态。

- [ ] **Step 1: 写导航和页面骨架失败测试**

在 `test/web/mcp-market-structure.test.ts` 断言菜单包含“智能体”且不含 `label: 'Agent'`，`/mcp` 位于 `/plugins` 之后、`/agents` 之前，路由标题为“MCP 连接”，页面包含“MCP 市场”“我的连接”“手动添加”。同步把旧测试中的否定断言改为新顺序断言。

- [ ] **Step 2: 运行测试确认失败**

Run: `pnpm --filter @ai-reflow/test exec tsx --test --test-reporter spec web/mcp-market-structure.test.ts web/plugin-market-structure.test.ts web/skills-market-structure.test.ts`
Expected: FAIL，提示缺少菜单顺序、页面标题或视图标签。

- [ ] **Step 3: 修改菜单、路由和页面标题/视图切换**

`Menu.vue` 使用 `Plug` 图标；`router/index.ts` 将 `/agents` 标题改为“智能体”，`/mcp` 标题改为“MCP 连接”。`McpPage.vue` 增加三段式视图切换，但本任务只接通现有连接内容。

- [ ] **Step 4: 再跑测试确认通过**

Run: `pnpm --filter @ai-reflow/test exec tsx --test --test-reporter spec web/mcp-market-structure.test.ts web/plugin-market-structure.test.ts web/skills-market-structure.test.ts`
Expected: PASS。

- [ ] **Step 5: 提交**

```bash
git add apps/web/src/components/Menu.vue apps/web/src/router/index.ts apps/web/src/pages/McpPage.vue test/web/mcp-market-structure.test.ts test/web/plugin-market-structure.test.ts test/web/skills-market-structure.test.ts
git commit -m "feat(mcp): add marketplace navigation shell"
```

### Task 2: 市场规范化与精选目录

**Files:**
- Create: `packages/platform/src/mcp-market/normalize.ts`
- Create: `packages/platform/src/mcp-market/curated.ts`
- Modify: `packages/platform/src/index.ts`
- Create: `test/platform/mcp-market-normalize.test.ts`

**Interfaces:**
- Produces:
  - `normalizeRegistryServer(input: RegistryServerItem): NormalizedRegistryEntry`
  - `sanitizeEndpoint(endpoint: string): { endpoint: string; endpointLabel: string; host: string }`
  - `CURATED_MCP_MARKET: CuratedMcpEntry[]`
  - `CuratedMcpEntry.template: { endpoint?: string; transport: 'streamable-http' | 'sse'; authType: McpAuthType; endpointIsSecret?: boolean }`

- [ ] **Step 1: 写规范化失败测试**

测试 Registry 条目映射 `name/slug/title/publisher/remotes/packages`，`packages` 只保留展示元数据；测试 Dify URL `https://dify.example.com/mcp?token=secret` 脱敏后不含 `token`；测试精选目录至少包含 GitHub、Context7、DeepWiki、Dify、扣子，且没有真实 token/私有 URL。

- [ ] **Step 2: 运行测试确认失败**

Run: `pnpm --filter @ai-reflow/test exec tsx --test --test-reporter spec platform/mcp-market-normalize.test.ts`
Expected: FAIL，模块或导出不存在。

- [ ] **Step 3: 实现纯函数和精选 manifest**

Registry 适配器只把 `remotes` 当作可执行连接信息，`packages` 只作为展示元数据；无 `title` 时从 `name` 最后一段生成展示名。精选条目不得包含 token，Dify/扣子模板留空 endpoint 并要求用户填写。

- [ ] **Step 4: 运行测试确认通过**

Run: `pnpm --filter @ai-reflow/test exec tsx --test --test-reporter spec platform/mcp-market-normalize.test.ts`
Expected: PASS。

- [ ] **Step 5: 提交**

```bash
git add packages/platform/src/mcp-market packages/platform/src/index.ts test/platform/mcp-market-normalize.test.ts
git commit -m "feat(mcp): add market normalization and curated catalog"
```

### Task 3: 市场持久化与连接计划

**Files:**
- Create: `packages/platform/src/db/migrations/0022_mcp_marketplace.sql`
- Modify: `packages/platform/src/db/schema.ts`
- Modify: `packages/platform/src/db/repositories/operation-plan-repository.ts`
- Modify: `packages/platform/src/db/repositories/credential-store.ts`
- Create: `packages/platform/src/db/repositories/mcp-market-repository.ts`
- Modify: `packages/platform/src/db/repositories/mcp-repository.ts`
- Modify: `packages/platform/src/index.ts`
- Modify: `packages/core/src/schemas.ts`
- Create: `test/platform/mcp-market-connection.test.ts`

**Interfaces:**
- Produces:
  - `McpMarketRepository.list(query)`, `.detail(publicId)`, `.createConnectPlan(publicId, input)`, `.syncOfficialServers(items)`, `.syncStatus()`
  - `McpRepository.provisionFromPlan(planId)`, `.manualProvision(input)`, `.refreshTools(serverId)`
  - `storeMcpSecret(...)`, `readMcpSecret(...)`
  - `mcpConnectPlanSchema`, `mcpManualConnectionSchema`
  - 连接 DTO 增加 `marketEntryId?`, `marketVersion?`, `installSource`, `provisioningStatus`, `lastSyncAt?`, `endpointLabel`, `host`

- [ ] **Step 1: 写市场持久化与计划失败测试**

断言迁移包含三张市场表、连接 provisioning 字段和 `mcp_connect`/`mcp_upgrade` 计划类型；断言 connect plan schema 拒绝 `stdio`、`command`、`args`、`env`；断言 Dify endpoint 加密后公共 DTO 只有脱敏 host。

- [ ] **Step 2: 运行测试确认失败**

Run: `pnpm --filter @ai-reflow/test exec tsx --test --test-reporter spec platform/mcp-market-connection.test.ts`
Expected: FAIL，迁移、schema 或仓库导出不存在。

- [ ] **Step 3: 添加迁移、凭证 helper 和仓库**

`McpMarketRepository` 懒加载并 upsert 精选目录，按搜索/来源/分类/认证/transport 筛选并返回 facets。连接计划保存市场 ID、版本、manifest hash、endpoint、transport、认证类型和风险摘要。`McpRepository` 从计划创建 `draft` 连接，测试成功改为 `connected`，失败保留 `failed` 且 `enabled=false`。

- [ ] **Step 4: 实现 Dify 凭证 URL 和手动连接**

新增 `endpoint_credential_id`。当 `endpointIsSecret=true` 时完整 URL 加密保存，公开 `endpoint` 清空、`endpointLabel` 只含 host；连接时服务端解密完整 URL。Bearer/header 明文值加密保存，旧的 `secret://env/NAME` 继续兼容。

- [ ] **Step 5: 运行测试确认通过**

Run: `pnpm --filter @ai-reflow/test exec tsx --test --test-reporter spec platform/mcp-market-connection.test.ts`
Expected: PASS。

- [ ] **Step 6: 提交**

```bash
git add packages/platform/src/db/migrations/0022_mcp_marketplace.sql packages/platform/src/db/schema.ts packages/platform/src/db/repositories/operation-plan-repository.ts packages/platform/src/db/repositories/credential-store.ts packages/platform/src/db/repositories/mcp-market-repository.ts packages/platform/src/db/repositories/mcp-repository.ts packages/platform/src/index.ts packages/core/src/schemas.ts test/platform/mcp-market-connection.test.ts
git commit -m "feat(mcp): persist marketplace and connection plans"
```

### Task 4: 官方 Registry 同步与市场 API

**Files:**
- Create: `apps/server/src/mcp-registry.ts`
- Modify: `apps/server/src/main.ts`
- Create: `test/server/mcp-registry.test.ts`

**Interfaces:**
- Produces:
  - `fetchRegistryPage(query, deps?)`
  - `syncOfficialRegistry(repository, deps?)`
  - `GET /api/mcp/market`
  - `GET /api/mcp/market/:id`
  - `POST /api/mcp/market/sync`
  - `POST /api/mcp/market/:id/connect-plan`
  - `POST /api/mcp/connections/from-plan`
  - `POST /api/mcp/connections/manual`
  - `POST /api/mcp/connections/:id/refresh-tools`

- [ ] **Step 1: 写 Registry 适配器失败测试**

测试 `version=latest` 和 `limit` 查询参数、分页 cursor、非 2xx 错误、超大响应上限，以及同步失败不覆盖上一份快照的仓库调用顺序。

- [ ] **Step 2: 运行测试确认失败**

Run: `pnpm --filter @ai-reflow/test exec tsx --test --test-reporter spec server/mcp-registry.test.ts`
Expected: FAIL，模块不存在。

- [ ] **Step 3: 实现 Registry fetch 与同步 API**

固定基础地址 `https://registry.modelcontextprotocol.io/v0/servers`，使用 `redirect: 'manual'`、15 秒超时和 10 MB 上限；每页全部规范化后交给仓库事务 upsert。同步接口仅管理员可用，失败只更新来源错误摘要，不删除上次成功条目。

- [ ] **Step 4: 接通市场与连接 API**

保留现有 `/api/mcp/servers` 路由。新增市场与统一连接路由，手动连接和 from-plan 都返回 `{ connection, test }`；测试失败响应仍为 200，但 `connection.provisioningStatus='failed'`。

- [ ] **Step 5: 运行测试与类型检查**

Run: `pnpm --filter @ai-reflow/test exec tsx --test --test-reporter spec server/mcp-registry.test.ts`
Expected: PASS。

Run: `pnpm typecheck:server`
Expected: exit 0。

- [ ] **Step 6: 提交**

```bash
git add apps/server/src/mcp-registry.ts apps/server/src/main.ts test/server/mcp-registry.test.ts
git commit -m "feat(mcp): sync registry snapshots and expose marketplace api"
```

### Task 5: MCP 市场、详情与手动添加 UI

**Files:**
- Create: `apps/web/src/pages/mcp/types.ts`
- Create: `apps/web/src/pages/mcp/utils.ts`
- Create: `apps/web/src/pages/mcp/composables/useMcpMarket.ts`
- Create: `apps/web/src/pages/mcp/components/McpMarketView.vue`
- Create: `apps/web/src/pages/mcp/components/McpMarketCard.vue`
- Create: `apps/web/src/pages/mcp/components/McpDetailDrawer.vue`
- Create: `apps/web/src/pages/mcp/components/McpManualAddView.vue`
- Modify: `apps/web/src/pages/McpPage.vue`
- Modify: `apps/web/src/services/reflowApi.ts`
- Create: `test/web/mcp-json-import.test.ts`
- Create: `test/web/mcp-market-structure.test.ts`

**Interfaces:**
- Consumes: Task 4 API DTO。
- Produces:
  - `parseMcpServerJson(text): Array<{ name: string; endpoint: string; headers: Record<string, string> }>`
  - `useMcpMarket()` 返回 `entries/loading/filters/page/total/facets/refresh/openDetail/detailEntry/closeDetail`
  - 三个视图标签：`MCP 市场`、`我的连接`、`手动添加`

- [ ] **Step 1: 写 JSON 解析和 UI 结构失败测试**

JSON 测试接受一个或多个远程 `mcpServers`，拒绝 `command/args/env`、非 URL 和非 HTTPS；结构测试断言三个标签、筛选控件、“连接”而非“安装”、Dify/扣子模板、未知工具数量文案、详情抽屉风险提示。

- [ ] **Step 2: 运行测试确认失败**

Run: `pnpm --filter @ai-reflow/test exec tsx --test --test-reporter spec web/mcp-json-import.test.ts web/mcp-market-structure.test.ts`
Expected: FAIL，页面模块和导出不存在。

- [ ] **Step 3: 实现 API DTO、composable 与市场视图**

市场卡片展示名称、发布方、来源、版本、transport、认证、风险、工具摘要和连接状态。筛选栏使用 Select + 搜索框；卡片网格为响应式 1/2/3 列；空态提供清除筛选。

- [ ] **Step 4: 实现详情连接流程**

详情抽屉展示说明、版本历史、来源链接、风险提示和“发布方已验证不代表安全扫描通过”。连接时允许填写 endpoint 与凭据，先创建计划再消费计划；成功后提示“连接已测试，确认后可在我的连接中启用”。

- [ ] **Step 5: 实现手动添加表单与 JSON 模式**

表单提供 Dify、扣子、自定义 HTTP 模板；Dify 自动把 endpoint 标记为敏感 URL。JSON 模式检测到本地命令字段时在浏览器端阻止提交并显示“本地 stdio 连接暂不支持”。成功后面板展示阶段化结果与“查看我的连接”。

- [ ] **Step 6: 接入现有 McpPage**

保留现有连接管理模板作为“我的连接”，顶部加入三段式 tab。市场或手动添加成功后刷新连接列表并切回“我的连接”。

- [ ] **Step 7: 运行测试、类型检查和构建**

Run: `pnpm --filter @ai-reflow/test exec tsx --test --test-reporter spec web/mcp-json-import.test.ts web/mcp-market-structure.test.ts`
Expected: PASS。

Run: `pnpm typecheck`
Expected: exit 0。

Run: `pnpm build`
Expected: exit 0。

- [ ] **Step 8: 提交**

```bash
git add apps/web/src/pages/mcp apps/web/src/pages/McpPage.vue apps/web/src/services/reflowApi.ts test/web/mcp-json-import.test.ts test/web/mcp-market-structure.test.ts
git commit -m "feat(mcp): add marketplace and manual connection views"
```

### Task 6: 全量验证与页面检查

**Files:**
- Modify: `docs/superpowers/specs/2026-12-01-mcp-marketplace-design.md` only if an implementation ruling changes the agreed behavior

- [ ] **Step 1: 运行全量测试**

Run: `pnpm test`
Expected: 全部测试 PASS，0 failures。

- [ ] **Step 2: 运行全部类型检查和构建**

Run: `pnpm typecheck`
Expected: exit 0。

Run: `pnpm typecheck:server`
Expected: exit 0。

Run: `pnpm typecheck:worker`
Expected: exit 0。

Run: `pnpm build`
Expected: exit 0。

- [ ] **Step 3: 启动页面并做桌面/移动视觉检查**

Run: `pnpm dev:web`
Expected: Vite 输出本地 URL。

使用 Playwright 检查 `/mcp` 三个标签、市场卡片、详情抽屉、手动添加表单和移动端无横向溢出；截图保存到 `artifacts/mcp-marketplace-check/`。

- [ ] **Step 4: 复核安全与兼容清单**

逐条核对 Global Constraints 和 Review Focus；确认 Dify URL、Bearer token、header 不出现在响应文本或日志，`stdio` 被拒绝，现有连接测试和 Workflow as MCP Tool 测试仍通过。

