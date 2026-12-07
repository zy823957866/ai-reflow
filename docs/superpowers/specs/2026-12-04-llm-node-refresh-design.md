# 大模型节点改造设计

## 目标

把工作流大模型节点改成面向当前模型能力的专属配置面板，并让界面选择的知识库、MCP 工具、插件方法和技能在运行时真正生效。大模型输出统一走流式事件，支持保存并返回 `reasoning_content`。

## 现状

- 大模型节点由通用 `SchemaForm` 渲染，字段为模型、温度、最大输出、系统提示、用户消息、会话记忆和流式开关。
- `LlmExecutor` 只调用一次 `llm.generate()`，worker 使用 `response.json()`，没有 `token.delta`。
- Agent 运行时已经具备知识检索、MCP/插件工具循环、技能加载、结构化输出和流式消息事件。
- Web 已有公共变量输入框、MCP/插件选择器，以及截图对应的 `SchemaFieldsEditor`。

## 方案对比

1. 专属面板 + 共享 AgentRuntime：复用现有工具循环和流式能力，资源选择可以立即执行。改动跨 Web、core、capabilities，但不会维护第二套执行器。
2. 只改 Web 面板：快，但知识库、MCP、插件和技能只保存不执行，不是完整功能。
3. 扩展 `llm.generate()` 自建工具循环：接口简单，但会和 AgentRuntime 重复实现工具、技能和取消逻辑。

采用方案 1。没有资源或 AgentRuntime 时保留现有单次模型 Provider 作为兼容回退。

## 配置契约

大模型节点新增或调整以下字段：

- `modelConnectionId`: 模型连接。
- `context`: 上下文文本，支持 `{{ }}` 变量。
- `systemPrompt`: 系统提示词。
- `prompt`: 用户提示词。
- `visionEnabled`: 是否启用视觉理解，默认 `false`。
- `visionInput`: 图片 URL、data URL 或变量表达式。
- `knowledgeBaseIds`: `string[]`。
- `mcpTools`: `{ serverId, toolName, description?, parameters? }[]`。
- `pluginMethods`: `{ entryId, methodId, description?, inputSchema?, defaultArguments?, hiddenArguments? }[]`。
- `skills`: `{ installId, contentHash? }[]`。
- `outputFormat`: `text | markdown | json`，默认 `text`。
- `outputSchema`: JSON 输出结构，仅 `outputFormat=json` 时生效。
- `thinkingEnabled`: 是否请求思考模式并返回推理内容，默认 `true`。
- `stream`: 固定为 `true`，不再提供关闭开关。

## 交互

配置顺序固定为：

1. 模型
2. 输入参数
3. 系统提示词
4. 用户提示词
5. 视觉理解开关与变量输入
6. 知识库
7. MCP
8. 插件
9. 技能
10. 输出格式
11. JSON 输出结构
12. 思考模式

输入参数沿用智能体节点的变量输入卡片样式，节点配置字段仍为 `context`。大模型节点不再展示“运行输入（端口）”，也不再提供“输出”Tab。

系统提示词提供三个操作：

- AI 优化：使用当前模型连接调用 `POST /api/prompts/optimize`，左右对比原文和优化结果，确认后替换当前提示词。
- 加入提示词库：填写名称和描述，将当前提示词保存到浏览器本地提示词库。
- 提示词库：双栏弹框浏览提示词名称、描述和正文，并将选中模板应用到当前节点。

知识库、MCP 工具、插件方法和技能使用同一套多选下拉与已选资源列表。公共多选下拉的展开图标使用 `+`，展开时旋转为关闭状态。

输出格式使用三段式选择；JSON 时展示 `SchemaFieldsEditor` 的 Zod Schema 只读预览和配置弹窗。思考模式默认开启，关闭时写入 `thinkingEnabled=false`。

## 运行时

- `LlmExecutor` 把节点配置转换为 `AgentDefinition` 和运行输入。
- 系统提示词进入 `instructions`；上下文和用户提示词合并为用户消息文本。
- 视觉输入通过多模态 `image_url` content block 传入模型。
- 知识库、MCP、插件和技能直接映射到 AgentDefinition。
- `message.delta` 转为运行事件 `token.delta`；推理增量转为 `reasoning.delta`。
- 节点输出包含 `text`、`structured`、`reasoningContent`、`citations`、`toolCalls`、`usage`、`model` 和 `finishReason`。
- 执行器完成时继续由 `node.succeeded` 写入最终输出；试运行输出页实时累积 `token.delta`。

## 思考模式

`thinkingEnabled=true` 时向 OpenAI 兼容模型透传 `enable_thinking`，并从流式 chunk 的 `additional_kwargs.reasoning_content` 或 `reasoning` 读取推理文本。关闭时透传 `enable_thinking=false`。模型不支持该参数时由 Provider 返回可读错误，不静默伪造推理内容。

## 边界

- 未选择模型时沿用现有必填校验。
- 空系统提示和空用户提示提供稳定默认值，避免 Agent schema 拒绝空字符串。
- 视觉开关开启但输入为空时在运行前报 `LLM_VISION_INPUT_REQUIRED`。
- JSON 输出解析失败沿用 `MODEL_STRUCTURED_OUTPUT_INVALID`。
- 资源服务未配置时由 AgentRuntime fail closed，不降级成“假装调用”。
- 旧节点中的 `conversationId`、温度和最大输出值保留，不在面板中删除。

## 非目标

- 不新增数据库表。
- 提示词库暂存于浏览器 `localStorage`，不参与跨设备同步。
- 不修改模型连接管理页。
- 不实现独立多模态文件上传，视觉输入只接受可解析为 URL、data URL 或变量表达式的值。
- 不修改发布、运行事件存储和 SSE 传输协议。

## 验证

- 纯运行时测试覆盖流式文本、推理增量、视觉消息和 LlmExecutor 流式事件映射。
- Web 单元测试覆盖大模型配置兼容和输出格式选择。
- `pnpm typecheck`、`pnpm typecheck:worker`、完整测试套件和 Web 构建通过。
- 浏览器检查面板在桌面与窄屏无明显重叠，JSON 结构编辑器可打开，流式输出区能显示增量文本。
