# 问题分类与人工介入实施计划

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 在集成分组中交付可执行的“问题分类”和可暂停、可恢复的“人工介入”。

**Architecture:** 问题分类由新的 capability executor 调用模型并返回动态分支；人工介入由引擎返回挂起结果，worker 持久化检查点后释放租约，提交接口把原运行重新入队并从检查点恢复。

**Tech Stack:** TypeScript、Vue 3、NestJS、PostgreSQL、tsx test、Zod、现有 LLM 运行时。

**Spec:** `docs/superpowers/specs/2026-12-05-question-classifier-human-approval-design.md`

## Global Constraints

- 工作区已有用户改动，禁止回滚无关文件。
- 手工编辑使用 `apply_patch`。
- 问题分类分组必须是 `集成`，节点顺序为 HTTP 请求、问题分类、人工介入、代码、数据库、文件。
- 人工等待不得占用 worker；恢复不得重跑已完成节点。
- 检查点不得写入返回前端的 `runs.metadata`。
- 保持 `approved` 历史连线兼容。

## Review Focus

- 分类模型返回未知类别或非法 JSON 时，必须走 `fallback`。
- 分类低置信度时，必须走 `fallback`。
- 人工任务重复提交时，只能恢复一次。
- 人工等待恢复后，不得再次执行等待节点或等待前的节点。
- 运行被取消时，等待中的待办也必须结束。

---

### Task 1: 节点目录与动态端口

**Files:**
- Modify: `apps/web/src/shared/nodes.ts`
- Modify: `apps/web/src/workflow/canvas/GenericNodeCard.vue`
- Modify: `apps/web/src/workflow/canvas/FlowCanvas.vue`
- Modify: `packages/core/src/validation.ts`
- Test: `test/web/question-classifier-node.test.ts`
- Test: `test/server/workflow-definition-validation.test.ts`

**Interfaces:**
- Produces: `question-classifier` manifest、`human` 的 `approved/rejected/timeout` manifest 端口、`class.<id>/fallback` 动态端口解析。

- [ ] 写动态端口、类别校验和节点顺序测试。
- [ ] 运行测试确认失败。
- [ ] 实现 Manifest、画布端口和校验。
- [ ] 运行定向测试确认通过。

### Task 2: 问题分类执行器

**Files:**
- Modify: `packages/capabilities/src/index.ts`
- Test: `test/capabilities/question-classifier.test.ts`

**Interfaces:**
- Produces: `QuestionClassifierExecutor`
- Produces: `createCapabilityRegistry()` 中包含 `question-classifier`

- [ ] 写模型命中、低置信度兜底、非法 JSON 兜底和模型失败测试。
- [ ] 运行测试确认失败。
- [ ] 实现 prompt 构造、JSON 解析和分支选择。
- [ ] 运行测试确认通过。

### Task 3: 运行检查点与人工待办存储

**Files:**
- Create: `packages/platform/src/db/migrations/0027_human_tasks_and_run_checkpoints.sql`
- Modify: `packages/platform/src/db/repositories/run-repository.ts`
- Modify: `packages/platform/src/db/repositories/dto.ts`
- Modify: `packages/core/src/types.ts`
- Modify: `packages/platform/src/index.ts`
- Test: `test/platform/db/repositories/human-task-repository.test.ts`

**Interfaces:**
- Produces: `RunCheckpoint`、`HumanTask` DTO。
- Produces: `RunRepository.suspendRun()`、`submitHumanTask()`、`humanTasks()`。

- [ ] 写待办创建、幂等提交、取消和 DTO 测试。
- [ ] 运行测试确认失败。
- [ ] 新增迁移、DTO 映射和仓库事务方法。
- [ ] 运行测试确认通过。

### Task 4: 引擎挂起与检查点恢复

**Files:**
- Modify: `packages/core/src/types.ts`
- Modify: `packages/core/src/node/executor.ts`
- Modify: `packages/engine/src/index.ts`
- Modify: `packages/capabilities/src/index.ts`
- Test: `test/capabilities/human-suspension.test.ts`

**Interfaces:**
- Produces: `NodeExecutionResult.suspend`
- Produces: `executeWorkflow()` 的 `waiting` 结果和 `checkpoint/resume` 输入。

- [ ] 写人工节点挂起、恢复原节点、跳过已完成节点测试。
- [ ] 运行测试确认失败。
- [ ] 实现 `HumanExecutor`、引擎状态序列化和恢复注入。
- [ ] 运行测试确认通过。

### Task 5: Worker 挂起与恢复

**Files:**
- Modify: `packages/platform/src/db/repositories/run-repository.ts`
- Modify: `apps/worker/src/main.ts`
- Test: `test/worker/human-resume.test.ts`

**Interfaces:**
- Consumes: `RunRepository.suspendRun()`、`ClaimedRun.checkpoint`、`ClaimedRun.resume`。
- Produces: 运行 `waiting` 后释放租约，提交后原运行重新领取。

- [ ] 写等待释放租约、恢复原运行和超时不触发失败测试。
- [ ] 运行测试确认失败。
- [ ] 修改 `claimNext/startClaimedRun/executeClaimedRun`。
- [ ] 运行测试确认通过。

### Task 6: API 与运行详情人工表单

**Files:**
- Modify: `apps/server/src/main.ts`
- Modify: `packages/core/src/schemas.ts`
- Modify: `apps/web/src/services/reflowApi.ts`
- Modify: `apps/web/src/pages/RunDetailPage.vue`
- Create: `apps/web/src/pages/run-detail/HumanTaskCard.vue`
- Test: `test/server/human-task-api.test.ts`
- Test: `test/web/human-task-ui.test.ts`

**Interfaces:**
- Produces: `POST /api/runs/:id/human-tasks/:taskId/submit`
- Produces: `submitHumanTask()` 前端 API。

- [ ] 写提交校验、重复提交和表单渲染测试。
- [ ] 运行测试确认失败。
- [ ] 实现接口、前端 API 和待办卡片。
- [ ] 运行测试确认通过。

### Task 7: 文档、全量验证与浏览器检查

**Files:**
- Modify: `docs/需求拆解/05-node-catalog.md`
- Modify: `docs/需求拆解/test-cases.csv`

- [ ] 更新节点目录，移除“分类合并进 llm”约定。
- [ ] 运行 `pnpm test`。
- [ ] 运行 `pnpm typecheck`、`pnpm typecheck:server`、`pnpm typecheck:worker`、`pnpm build`。
- [ ] 浏览器验证节点顺序、动态分支、等待运行和恢复提交。
