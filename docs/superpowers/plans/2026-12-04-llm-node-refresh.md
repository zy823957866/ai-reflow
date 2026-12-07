# 大模型节点改造实施计划

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 重做大模型节点配置面板，并让资源选择、视觉理解、JSON 输出和思考模式通过共享 AgentRuntime 流式执行。

**Architecture:** Web 使用专属 `LlmNodePanel` 复用现有变量、资源选择器和 Schema 编辑器；capabilities 将大模型配置映射为 AgentDefinition；AgentRuntime 扩展视觉消息、推理流和思考开关；旧模型 Provider 保留为无 AgentRuntime 时的兼容回退。

**Tech Stack:** Vue 3、TypeScript、LangGraph AgentRuntime、ChatOpenAI、Node test runner、Playwright。

**Spec:** `docs/superpowers/specs/2026-12-04-llm-node-refresh-design.md`

## Global Constraints

- 用户界面和沟通始终使用简体中文。
- 不修改数据库、模型连接管理页、SSE 传输协议和运行事件存储结构。
- 大模型节点始终流式输出，不再提供关闭开关。
- 思考模式默认开启，输出字段为 `reasoningContent`。
- 不撤销工作区中与本需求无关的已有修改。
- JSON 输出统一使用现有 `SchemaFieldsEditor` 和 `outputSchema` 契约。

## Review Focus

- 旧大模型节点没有 `outputFormat`、`thinkingEnabled` 和资源字段时必须按默认值正常打开。
- 视觉输入为变量且运行时解析为空时必须明确失败，而不是把变量原文发给模型。
- 模型流只有推理增量、没有正文增量时不能丢正文最终结果。
- AgentRuntime 不可用时普通模型调用仍应完成，并继续产生 `token.delta`。
- 输出格式从 JSON 切回文本或 Markdown 时，隐藏的 `outputSchema` 不应再触发结构化解析。

---

### Task 1: 扩展 AgentRuntime 的视觉与推理流

**Files:**
- Modify: `packages/core/src/agent.ts`
- Modify: `packages/capabilities/src/agent/providers.ts`
- Modify: `packages/capabilities/src/agent/runtime.ts`
- Modify: `packages/capabilities/src/agent/executor.ts`
- Test: `test/capabilities/agent/runtime.test.ts`
- Test: `test/capabilities/agent/providers.test.ts`

**Interfaces:**
- Consumes: 现有 `AgentDefinition`、`AgentInvokeInput`、`AgentChatProviderInput`。
- Produces: `AgentDefinition.thinkingEnabled?: boolean`、`AgentInvokeResult.reasoningContent: string`、事件 `reasoning.delta`、多模态输入键 `visionImage`。

- [ ] **Step 1: 写失败测试**

在 `runtime.test.ts` 增加：带 `additional_kwargs.reasoning_content` 的 chunk 产生 `reasoning.delta` 且结果含 `reasoningContent`；`input.visionImage` 生成含 `image_url` 的 HumanMessage；`thinkingEnabled` 传入 Provider。
在 `providers.test.ts` 增加：`thinkingEnabled=false` 时 OpenAI factory 收到 `modelKwargs.enable_thinking=false`。

- [ ] **Step 2: 运行测试确认失败**

Run: `pnpm --filter @ai-reflow/test exec tsx --test --test-reporter spec capabilities/agent/runtime.test.ts capabilities/agent/providers.test.ts`

Expected: FAIL，缺少 `reasoningContent`、`reasoning.delta`、`visionImage` 或 `modelKwargs`。

- [ ] **Step 3: 实现运行时扩展**

`AgentRuntimeEvent` 增加 `reasoning.delta`；`AgentInvokeResult` 增加 `reasoningContent`。Runtime 在 `call_model` 中读取 chunk 的 `reasoning_content`/`reasoning`，累积并以 `reasoning.delta` 发出。`messagesForInvocation` 在 `input.visionImage` 为非空字符串时构造 `{ type: 'image_url', image_url: { url } }` content block。Provider options 增加 `modelKwargs`，ChatOpenAI 使用 `enable_thinking`，Ollama 使用 `think`。

- [ ] **Step 4: 运行测试确认通过**

Run: `pnpm --filter @ai-reflow/test exec tsx --test --test-reporter spec capabilities/agent/runtime.test.ts capabilities/agent/providers.test.ts`

Expected: PASS。

### Task 2: 将 LlmExecutor 接到 AgentRuntime

**Files:**
- Modify: `packages/capabilities/src/index.ts`
- Test: `test/capabilities/llm-executor.test.ts`

**Interfaces:**
- Consumes: Task 1 的 `AgentDefinition.thinkingEnabled`、`reasoningContent` 和 `reasoning.delta`。
- Produces: 节点事件 `token.delta`、`reasoning.delta`；输出 `text/structured/reasoningContent/citations/toolCalls/usage/model/finishReason`。

- [ ] **Step 1: 写失败测试**

创建 `llm-executor.test.ts`，用 mock `services.agent.invoke` 断言配置映射、上下文与用户提示合并、`thinkingEnabled` 默认值、`message.delta -> token.delta`、`reasoning.delta` 透传和最终输出。增加无 AgentRuntime 时 `services.llm.generate` 兼容测试。

- [ ] **Step 2: 运行测试确认失败**

Run: `pnpm --filter @ai-reflow/test exec tsx --test --test-reporter spec capabilities/llm-executor.test.ts`

Expected: FAIL，LlmExecutor 尚未调用 AgentRuntime。

- [ ] **Step 3: 实现 AgentDefinition 映射和流式桥接**

`LlmExecutor` 优先调用 `context.services.agent.invoke`，把系统提示、上下文、用户提示、知识库、MCP、插件、技能、输出格式和思考开关映射到 AgentDefinition。`message.delta` 透传为 `token.delta`，推理增量透传为 `reasoning.delta`。无 AgentRuntime 时调用现有 `llm.generate` 并返回兼容输出。

- [ ] **Step 4: 运行测试确认通过**

Run: `pnpm --filter @ai-reflow/test exec tsx --test --test-reporter spec capabilities/llm-executor.test.ts`

Expected: PASS。

### Task 3: 新增大模型专属面板

**Files:**
- Create: `apps/web/src/workflow/forms/LlmNodePanel.vue`
- Modify: `apps/web/src/workflow/inspector/InspectorPanel.vue`
- Modify: `apps/web/src/shared/nodes.ts`
- Modify: `apps/web/src/workflow/forms/SchemaForm.vue`
- Test: `test/web/llm-node-config.test.ts`

**Interfaces:**
- Consumes: `DesignerServices.loadModelOptions/loadKnowledgeOptions/loadSkillOptions`、`VariableValueInput`、`SchemaFieldsEditor`、`AgentMcpToolPicker`、`AgentPluginMethodPicker`。
- Produces: 节点配置字段契约见设计文档；面板通过 `update-config` 和 `flush` 与原 Inspector 保存链路对接。

- [ ] **Step 1: 写失败测试**

增加纯配置测试，断言旧配置默认 `outputFormat=text`、`thinkingEnabled=true`、`stream=true`，JSON 格式只保留结构化解析，文本/Markdown 忽略旧 `outputSchema`。

- [ ] **Step 2: 运行测试确认失败**

Run: `pnpm --filter @ai-reflow/test exec tsx --test --test-reporter spec web/llm-node-config.test.ts`

Expected: FAIL，默认值归一化函数不存在。

- [ ] **Step 3: 实现面板与归一化配置**

创建 `LlmNodePanel.vue`，按设计顺序渲染字段。上下文、系统提示和用户提示支持变量；视觉输入使用 `VariableValueInput`；知识库/技能使用多选下拉；MCP 和插件复用 Agent 选择器；输出格式使用三段选择；JSON 使用 `SchemaFieldsEditor`；思考模式默认开启。InspectorPanel 对 `node.type === 'llm'` 渲染专属面板。Manifest 默认值改为 `stream:true`、`outputFormat:'text'`、`thinkingEnabled:true`。

- [ ] **Step 4: 运行测试与类型检查**

Run: `pnpm --filter @ai-reflow/test exec tsx --test --test-reporter spec web/llm-node-config.test.ts`
Run: `pnpm typecheck`

Expected: PASS，typecheck 退出码 0。

### Task 4: 实时展示流式输出并验证

**Files:**
- Modify: `apps/web/src/workflow/shared/ExecutionTabs.vue`
- Verify: `apps/web/src/pages/TrialPage.vue`
- Verify: `apps/web/src/workflow/WorkflowDesigner.vue`

**Interfaces:**
- Consumes: `RunEvent[]` 中的 `token.delta` 和 `reasoning.delta`。
- Produces: 输出标签页中的实时正文和推理预览。

- [ ] **Step 1: 实现实时输出累积**

按 `nodeId` 累加 `token.delta.payload.text`；推理增量单独累积。运行中输出页显示实时正文、思考区和最终输出，结束后保留 `run.output`。

- [ ] **Step 2: 运行全量验证**

Run: `pnpm typecheck`
Run: `pnpm typecheck:worker`
Run: `pnpm --filter @ai-reflow/test test`
Run: `pnpm build`

Expected: 全部 PASS，构建退出码 0。

- [ ] **Step 3: 浏览器验证**

启动 Web 和工作流编辑页，打开大模型节点，检查桌面与窄屏布局；切换 JSON 输出并打开配置弹窗；运行含流式事件的预览，确认输出区增量更新且无文本重叠。

Expected: 面板顺序与设计一致，无重叠，JSON 编辑器和流式输出可用。
