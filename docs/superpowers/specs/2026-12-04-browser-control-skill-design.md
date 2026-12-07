# 浏览器控制技能与“控制中”状态条设计

## 目标

给 `ai-reflow` 增加一个可安装、可挂载、可实际执行的浏览器控制技能，并在 Agent 对话页展示类似 Codex “ChatGPT 正在控制你的电脑”的控制中状态。

首个版本只控制浏览器，不控制整台电脑。复用现有本机 Runner、`browser-use` CLI、技能安装与授权链路，避免新造一套高权限桌面执行器。

## 非目标

- 不实现 Windows 全局鼠标键盘控制。
- 不实现系统级悬浮层或覆盖其他应用的控制提示。
- 不自动安装或自动配对本机 Runner。
- 不新增浏览器视频流或云端浏览器计费能力。

## 现状

- 技能市场支持导入 GitHub 技能或本地技能包。
- `SKILL.md` 的 `metadata.openclaw.requires.bins` 会被解析为技能的本机运行时依赖。
- 本机 Runner 已能执行用户显式授权的 `browser-use`，并限制参数、输入输出大小和执行时间。
- Agent 执行期间通过 SSE 发出 `tool.started`、`tool.output`、`tool.failed` 和终态事件。
- `AgentChatPanel.vue` 已有会话状态、停止生成和工具时间线。

## 方案选择

### 方案 A：只做视觉壳

新增技能卡片和控制中状态条，但不接入真实执行。

优点是快；缺点是无法完成用户真正要的控制能力。放弃。

### 方案 B：浏览器控制

新增一个面向 `browser-use` 的技能包，复用现有本机 Runner 执行；在 Agent 对话页根据正在运行的浏览器工具显示控制中状态条。

优点是真实可用、权限边界清晰、与现有架构一致；缺点是不能操作浏览器以外的应用。选择此方案。

### 方案 C：完整桌面控制

新增独立 Windows 执行器，提供截图、控件树、鼠标键盘和系统级权限确认。

能力最完整，但需要新的高权限进程、安全审计和跨应用授权。放到后续阶段。放弃首版。

## 详细设计

### 1. 浏览器控制技能包

新增 `.agents/skills/browser-control/SKILL.md`（沿用仓库现有技能目录约定）：

- `name: browser-control`
- `description` 明确用于真实浏览器交互、网页操作、截图和本地页面验证。
- 声明 `metadata.openclaw.requires.bins: ["browser-use"]`。
- 声明 `uv` 安装项 `browser-use`，使未安装的机器可以通过 Runner 安装依赖。
- 指令要求 Agent 使用已授权的 `local__browser_use` 工具，通过 Python stdin 驱动浏览器。
- 指令要求一次任务只维护一个工作标签页；用户要求查看时再切到前台。
- 指令要求操作前读取页面状态，操作后验证结果；页面变更或用户要求时保存截图。
- 指令禁止把登录密码、验证码、支付确认等敏感操作自动化，遇到需要人工确认的步骤必须停下。

新增 `.agents/skills/browser-control/agents/openai.yaml`，提供中文展示名和默认调用提示。

### 2. 控制中状态识别

在 `apps/web/src/pages/agents-page/utils.ts` 增加纯函数：

- `isBrowserControlTool(name)`：识别 `local__browser_use` 等浏览器工具名。
- `browserControlAction(item)`：从工具参数、命令或 stdin 中提取可读动作，例如“打开网页”“输入文本”“点击页面”“截取页面”。

在 `useAgentWorkspace` 中增加 `activeBrowserControl` 计算值：

- 只看当前活动 invocation。
- 从 `toolGroups` 中找到状态为 `running` 的浏览器工具。
- 返回工具 ID、动作文案、开始时间和工具名。

### 3. 控制中状态条

新增 `apps/web/src/pages/agents-page/components/AgentControlBar.vue`。

视觉结构：

- 对话区顶部通栏状态条，不是卡片。
- 左侧浏览器图标和呼吸状态点。
- 主标题：“AI 正在控制浏览器”。
- 次行显示当前动作，过长时截断。
- 右侧显示运行时长、`browser-use` 标签和“停止控制”按钮。
- 顶部细扫描线使用低频动画；`prefers-reduced-motion` 下关闭动画。

交互：

- “停止控制”复用现有 `@stop`，取消当前 invocation。
- 取消中显示“停止中”并禁用按钮。
- 工具结束后状态条自动消失，不额外增加状态存储。

### 4. 页面接入

`AgentChatPanel.vue` 接收 `activeBrowserControl` 和 `cancelling`，在顶部错误提示之前渲染控制条。

`AgentWorkbenchPage.vue` 把 `activeBrowserControl` 传给桌面端和移动端两个聊天面板。

### 5. 安全边界

- 技能只能在用户完成 Runner 配对、依赖安装和二进制授权后执行。
- 状态条不提供额外权限，只展示现有工具事件。
- 停止按钮只取消当前 invocation，不关闭用户浏览器。
- 首版不实现桌面控制、系统级输入注入或跨应用截图。

### 6. 验证

- `pnpm --filter @ai-reflow/web typecheck`
- `pnpm --filter @ai-reflow/web build`
- 使用本地开发服务器检查桌面与移动布局，确认状态条不重叠、不撑破聊天区。
- 验证技能包 frontmatter 能被现有 `deriveSkillRuntimeRequirement` 解析出 `browser-use`。

## 交付范围

- 新增浏览器控制技能包。
- 新增控制中状态条组件。
- 接入 Agent 工作区状态与对话面板。
- 不修改数据库结构，不新增后端接口。
