# 浏览器控制技能与状态条 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [x]`) syntax for tracking.

**Goal:** 给 ai-reflow 增加可安装的浏览器控制技能，并在 Agent 对话页显示“AI 正在控制浏览器”的全宽状态条。

**Architecture:** 技能包复用本机 Runner 已授权的 `browser-use` 二进制；前端只消费现有 `tool.started` / `tool.output` / `tool.failed` 事件，从工具时间线派生控制状态，不新增接口或数据库字段。

**Tech Stack:** Vue 3、TypeScript、UnoCSS、lucide-vue-next、Node test、@ai-reflow/platform 技能 manifest 解析。

**Spec:** `docs/superpowers/specs/2026-12-04-browser-control-skill-design.md`

## Global Constraints

- 首版只控制浏览器，不实现 Windows 全局鼠标键盘控制。
- 状态条必须是对话区顶部通栏，不是卡片，也不能使用 `data-pane` 属性。
- 技能目录遵循仓库既有约定：`.agents/skills/browser-control/`。
- 技能 frontmatter 必须包含 `metadata.openclaw.requires.bins: ["browser-use"]` 和 `uv` 安装项。
- `agents-page` 内行高必须写显式比例（如 `leading-[1.5]`），不得写 `leading-4` 一类数字类名。
- 所有按钮使用 `@ai-reflow/ui` 的 `Button`，图标使用 `lucide-vue-next`。
- 不改数据库结构，不新增后端接口，不关闭用户浏览器。

## Review Focus

- `local__browser_use` 仅在工具处于 `running` 时展示状态条，结束或失败后必须自动隐藏。
- 同一次 invocation 有多个工具时，只能选中正在运行的浏览器工具，不能被其他运行中工具覆盖。
- `stdin` 缺失或无法识别动作时必须回退到“操作浏览器”，不能显示空白状态。
- 360px 左右移动端宽度下，标题、动作、时长和停止按钮不得互相遮挡。
- 技能 frontmatter 解析失败时必须继续按 prompt-only 处理，不能阻断技能安装列表。

---

### Task 1: 浏览器控制技能包

**Files:**
- Create: `.agents/skills/browser-control/SKILL.md`
- Create: `.agents/skills/browser-control/agents/openai.yaml`
- Test: `test/platform/skills/runtime-requirements.test.ts`

**Interfaces:**
- Consumes: `deriveSkillRuntimeRequirement(manifest)` 与 `readSkillRuntimeRequirements(data)`。
- Produces: 技能名 `browser-control`，运行时 binary `browser-use`。

- [x] **Step 1: 写失败测试**

```ts
const browserControlSkillMd = [
  '---',
  'name: browser-control',
  'description: Browser control through browser-use',
  'metadata:',
  '  openclaw:',
  '    requires:',
  '      bins: [browser-use]',
  '    install:',
  '      - id: uv',
  '        kind: uv',
  '        package: browser-use',
  '        bins: [browser-use]',
  '---',
].join('\n')

test('browser control skill declares the browser-use runtime', () => {
  assert.deepEqual(
    readSkillRuntimeRequirements(parseSkillMarkdown(browserControlSkillMd).data),
    {
      bins: ['browser-use'],
      installs: [{
        id: 'uv',
        kind: 'uv',
        package: 'browser-use',
        bins: ['browser-use'],
      }],
    },
  )
})
```

- [x] **Step 2: 运行测试确认缺少导入**

Run: `pnpm --filter @ai-reflow/platform test -- --test-name-pattern "browser control skill"`
Expected: FAIL，提示 `readSkillRuntimeRequirements` 或 `parseSkillMarkdown` 未导入。

- [x] **Step 3: 创建技能文件**

`SKILL.md` 正文必须要求 Agent：只调用已授权的 `local__browser_use`；一次任务维护一个工作标签页；操作前读取页面、操作后验证；页面变更后截图；只有用户要求查看时才激活标签页；登录密码、验证码和支付确认必须交还人工。

`agents/openai.yaml` 使用中文展示名“浏览器控制”，`default_prompt` 必须包含 `$browser-control`。

- [x] **Step 4: 运行测试确认通过**

Run: `pnpm --filter @ai-reflow/platform test -- --test-name-pattern "browser control skill"`
Expected: PASS。

---

### Task 2: 浏览器工具识别与控制状态派生

**Files:**
- Modify: `apps/web/src/pages/agents-page/types.ts`
- Modify: `apps/web/src/pages/agents-page/utils.ts`
- Modify: `apps/web/src/pages/agents-page/composables/useAgentWorkspace.ts`
- Test: `test/web/agent-browser-control.test.ts`

**Interfaces:**

```ts
export interface BrowserControlState {
  toolCallId: string
  name: string
  action: string
  startedAt?: string
}

export function isBrowserControlTool(name: string): boolean
export function browserControlAction(input: {
  args?: string[]
  stdin?: string
}): string
export function findRunningBrowserControl(
  items: ToolTimelineItem[],
): BrowserControlState | undefined
```

- [x] **Step 1: 写失败测试**

覆盖：`local__browser_use` 为真、普通工具为假；`new_tab` 返回“打开网页”、`click_at_xy` 返回“点击页面”、`capture_screenshot` 返回“截取页面”、空输入返回“操作浏览器”；只选择最后一个 `running` 浏览器工具；已结束的工具不产生状态。

- [x] **Step 2: 运行测试确认失败**

Run: `pnpm --filter @ai-reflow/test test -- --test-name-pattern "browser control"`
Expected: FAIL，提示导出函数不存在。

- [x] **Step 3: 实现类型与纯函数**

动作识别读取 `args.join(' ') + stdin`，按最后一次出现的动作命名，优先级仅用于同一位置并列。`findRunningBrowserControl` 从数组尾部向前找第一个 `status === 'running'` 且名称匹配的项，动作与开始时间来自 `detail`。

- [x] **Step 4: 在 composable 中暴露计算值**

```ts
const activeBrowserControl = computed(() =>
  activeInvocation.value
    ? findRunningBrowserControl(
        toolGroups.value[activeInvocation.value.id] ?? [],
      )
    : undefined,
)
```

- [x] **Step 5: 运行测试确认通过**

Run: `pnpm --filter @ai-reflow/test test -- --test-name-pattern "browser control"`
Expected: PASS。

---

### Task 3: 控制中状态条组件

**Files:**
- Create: `apps/web/src/pages/agents-page/components/AgentControlBar.vue`
- Test: `test/web/agent-workbench-structure.test.ts`

**Interfaces:**
- Consumes: `BrowserControlState`。
- Produces: 组件 props `control: BrowserControlState`、`cancelling?: boolean`；事件 `stop`。

- [x] **Step 1: 写结构测试**

断言组件存在 `<Globe`、`AI 正在控制浏览器`、`停止控制`、`browser-use`、`prefers-reduced-motion`，且不出现 `<button`。

- [x] **Step 2: 运行测试确认失败**

Run: `pnpm --filter @ai-reflow/test test -- --test-name-pattern "control bar"`
Expected: FAIL，组件文件不存在。

- [x] **Step 3: 实现全宽状态条**

结构为顶部通栏：左侧浏览器图标与呼吸点，中间标题和当前动作，右侧运行时长、`browser-use` 标签和停止按钮。用 1 秒定时器刷新时长，卸载时清理。顶部扫描线动画在 `prefers-reduced-motion: reduce` 下关闭。

- [x] **Step 4: 运行结构测试确认通过**

Run: `pnpm --filter @ai-reflow/test test -- --test-name-pattern "control bar"`
Expected: PASS。

---

### Task 4: 对话面板接入

**Files:**
- Modify: `apps/web/src/pages/agents-page/components/AgentChatPanel.vue`
- Modify: `apps/web/src/pages/agents-page/components/AgentWorkbenchPage.vue`
- Test: `test/web/agent-workbench-structure.test.ts`

**Interfaces:**
- Consumes: `activeBrowserControl` 与现有 `stopInvocation`。
- Produces: 桌面端和移动端聊天面板都接收 `browserControl` prop。

- [x] **Step 1: 写接入测试**

断言 `AgentChatPanel` props 包含 `browserControl`，模板在错误提示之前渲染 `AgentControlBar`；断言 `AgentWorkbenchPage` 两次传入 `:browser-control="activeBrowserControl"`。

- [x] **Step 2: 运行测试确认失败**

Run: `pnpm --filter @ai-reflow/test test -- --test-name-pattern "browser control bar"`
Expected: FAIL。

- [x] **Step 3: 接入两个聊天面板**

从 composable 解构 `activeBrowserControl`，桌面端与移动端都传 prop。聊天面板在头部下方、错误提示之前渲染状态条，`@stop` 复用现有停止事件。

- [x] **Step 4: 运行测试确认通过**

Run: `pnpm --filter @ai-reflow/test test -- --test-name-pattern "browser control bar"`
Expected: PASS。

---

### Task 5: 完整验证

**Files:**
- Verify only.

**Interfaces:**
- Consumes: 前四个任务的产物。
- Produces: 可交付的类型、测试和构建结果。

- [x] **Step 1: 运行相关测试**

Run: `pnpm --filter @ai-reflow/test test -- --test-name-pattern "browser control|browser-use"`
Expected: PASS。

- [x] **Step 2: 运行 Web 类型检查**

Run: `pnpm --filter @ai-reflow/web typecheck`
Expected: 退出码 0。

- [x] **Step 3: 运行 Web 构建**

Run: `pnpm --filter @ai-reflow/web build`
Expected: 退出码 0。

- [x] **Step 4: 桌面与移动视觉检查**

在 `http://127.0.0.1:5173` 打开 Agent 对话页，用临时注入的浏览器工具状态检查：1440px 与 390px 宽度下状态条为通栏、不遮挡头部与消息、停止按钮可点击；无运行中浏览器工具时不可见。

