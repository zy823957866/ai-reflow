# MCP 密钥编辑回显 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 编辑 MCP 密钥时回显已保存的值，并通过眼睛按钮切换显示和隐藏。

**Architecture:** 后端新增单密钥解密读取函数和只读路由；前端编辑弹窗按需读取该路由，默认隐藏，眼睛按钮切换输入框类型。列表接口继续只返回掩码。

**Tech Stack:** Vue 3、shadcn-vue、lucide-vue-next、NestJS、PostgreSQL、node:test、tsx、pnpm。

**Spec:** `docs/superpowers/specs/2026-12-02-mcp-key-reveal-design.md`

## Global Constraints

- 列表接口继续只返回掩码。
- 单密钥明文接口必须带 `Cache-Control: no-store`。
- 只允许读取当前用户的 managed MCP 密钥。
- `custom-header` 只返回实际 Header 值。
- 密钥不进入日志、事件或审计。
- 工作区已有无关改动，本任务不创建提交。

## Review Focus

- 读取其他用户的密钥 ID 必须返回 404，不能泄露记录是否存在。
- `custom-header` 内部 JSON 不能原样显示给用户。
- 密钥读取失败时不能把空值当成原密钥提交并覆盖现有值。
- 未修改密钥时更新请求不能重复提交，也不能触发认证方式校验失败。

---

### Task 1: 后端单密钥解密接口

**Files:**
- Modify: `packages/platform/src/db/repositories/credential-store.ts`
- Modify: `packages/platform/src/index.ts`
- Modify: `apps/server/src/main.ts`
- Modify: `test/platform/mcp-market-connection.test.ts`

**Interfaces:**
- Produces: `revealManagedMcpKey(reader: DatabaseClient | Transaction, userId: string, keyId: string): Promise<string>`
- Produces: `GET /api/mcp/keys/:id/secret -> { key: string }`

- [ ] **Step 1: 写解密失败测试**

在 `test/platform/mcp-market-connection.test.ts` 增加 Bearer 和 `custom-header` 用例，使用真实的 AES-256-GCM 测试密文断言返回原始密钥值，而不是内部 JSON。

- [ ] **Step 2: 运行测试确认失败**

Run: `pnpm --filter @ai-reflow/test exec tsx --test --test-reporter spec platform/mcp-market-connection.test.ts`
Expected: FAIL，`revealManagedMcpKey` 不存在。

- [ ] **Step 3: 实现读取函数、导出和路由**

读取函数复用 `requireManagedMcpKey` 和解密工具；`custom-header` 从 JSON 中读取 metadata 指定的 Header。路由使用当前用户 ID，并设置 `Cache-Control: no-store`。

- [ ] **Step 4: 再跑测试确认通过**

Run: `pnpm --filter @ai-reflow/test exec tsx --test --test-reporter spec platform/mcp-market-connection.test.ts`
Expected: PASS。

### Task 2: 编辑弹窗回显与眼睛切换

**Files:**
- Modify: `apps/web/src/services/reflowApi.ts`
- Modify: `apps/web/src/pages/models/components/ManagedKeyDialog.vue`
- Modify: `test/web/mcp-market-structure.test.ts`

**Interfaces:**
- Consumes: `GET /api/mcp/keys/:id/secret`
- Produces: `revealMcpKey(keyId: string): Promise<{ key: string }>`

- [ ] **Step 1: 写前端结构失败测试**

断言 API 客户端调用单密钥接口，编辑弹窗包含 `revealMcpKey`、`showKey`、`Eye`、`EyeOff` 和密码/文本类型切换。

- [ ] **Step 2: 运行测试确认失败**

Run: `pnpm --filter @ai-reflow/test exec tsx --test --test-reporter spec web/mcp-market-structure.test.ts`
Expected: FAIL，缺少读取接口或眼睛切换。

- [ ] **Step 3: 实现前端回显**

编辑弹窗打开时读取密钥并填入表单，记录 `originalKey`；提交时仅在值或认证配置变化时发送 `key`。眼睛按钮切换 `showKey`，读取期间禁用保存。

- [ ] **Step 4: 验证**

Run: `pnpm typecheck && pnpm typecheck:server && pnpm typecheck:worker && pnpm --filter @ai-reflow/test test`
Expected: 全部通过。
