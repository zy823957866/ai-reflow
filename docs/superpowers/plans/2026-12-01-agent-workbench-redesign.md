# Agent 工作台重设计 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 将 `/agents` 与 `/agents/:id` 改成全宽、视觉统一、无需横向滑动的 Agent 管理与四栏工作台，并升级配置区交互。

**Architecture:** 保留现有 Agent API、路由和数据模型，把当前 1362 行的页面拆成路由入口、列表页、工作台页、业务 composable 和 `components/` 子组件。详情页使用一个连续的工作台外壳，通过竖向分隔线组织 `Agent 列表 -> Agent 配置 -> 聊天 -> 会话记录`，不再使用四张带间距的独立卡片。

**Tech Stack:** Vue 3.5、TypeScript、UnoCSS、`@ai-reflow/ui`、Vue Router、Playwright smoke test。

**Spec:** 本计划中的“设计决策”与 2026-12-01 用户需求。

## Global Constraints

- 页面文案使用简体中文，代码标识、命令和 API 字段保持原样。
- `/agents` 和 `/agents/:id` 都加入全宽路由，不再受 `max-w-[1440px]` 限制。
- 桌面端达到 1280px 及以上时，四栏顺序固定为：Agent 列表、Agent 配置、聊天、会话记录。
- 1440×900 下四栏必须同时可见，页面不得产生横向溢出。
- 不新增前端运行时依赖。输出 Schema 仍保存为现有 `Record<string, unknown>` JSON Schema。
- 保留工作区现有未提交改动，尤其是已经接入的 `skillInstalls` 和技能保存逻辑。
- 列表与详情都保持运维工具风格：紧凑、可扫描、少装饰，不用营销页式大标题和悬浮卡片堆叠。

## Design Decisions

### Approaches Considered

1. 继续使用四个独立 `surface` 卡片，只调整断点和宽度：改动小，但间距、阴影和滚动容器仍会造成割裂，放弃。
2. 使用一个连续工作台外壳，四栏用细边框和统一表头组织：信息密度最高，视觉关系最清楚，采用。
3. 把配置和会话折叠成右侧抽屉，只保留主线：适合窄屏，但无法满足“桌面一眼看到四栏”，仅作为窄屏降级方案。

### Desktop Layout

```text
┌ Agent 列表 184 ┬ Agent 配置 330 ┬ 聊天 flex ┬ 会话记录 220 ┐
│ 搜索 / 新建    │ 基础 能力 输出 │ 消息区    │ 新建 / 搜索  │
│ 当前 Agent     │ 表单滚动区     │ 输入区    │ 会话列表     │
└────────────────┴────────────────┴───────────┴──────────────┘
```

- 工作台外层使用 `h-[calc(100vh-62px)]` 和单一边框容器。
- 1280px 以下降为两栏或三栏，配置与会话使用侧滑层；768px 以下保留移动端标签，但顺序改为 `Agent / 配置 / 对话 / 会话`。
- 配置列内部使用 `基础`、`能力`、`输出` 三个标签，底部保存栏固定。

### Configuration Rules

- “系统指令”统一改名为“系统提示词”，创建弹窗同步修改。
- 知识检索使用复选列表框，展示知识库名称、描述、文档数和状态。
- 插件方法使用分组多选下拉框，按插件分组，支持组内全选、搜索、不可用项禁用。
- 技能使用多选下拉框，最多选择 5 个。
- 插件方法和技能的下方都有已选容器，每项占一行，描述单行省略并以 `title` 展示完整文本。
- 插件方法的参数默认值和隐藏参数保留，收进选中行的“参数”展开区，避免破坏现有能力。
- 输出 Schema 提供“字段”和“JSON”两种视图：字段视图展示名称、类型、必填、描述；JSON 视图用于高级编辑，两者可互转。
- `object` 类型不是普通叶子字段。每个对象字段都可以展开自己的子字段表，并拥有独立的 `required` 列表；字段名只要求在同一对象内唯一。
- `array` 字段单独配置“数组项类型”。数组项是对象时，继续使用同一套递归字段编辑能力。
- 标准 JSON Schema 的嵌套对象和对象数组完整支持，不使用 `profile.name` 这种方式扁平化。`$ref`、`oneOf`、`anyOf`、`allOf` 等无法无损映射的高级组合才降级到 JSON 视图，并保留原定义。

## File Structure

```text
apps/web/src/pages/agents-page/
├── index.vue
├── api/
│   └── index.ts
├── components/
│   ├── AgentChatPanel.vue
│   ├── AgentCreateDialog.vue
│   ├── AgentKnowledgePicker.vue
│   ├── AgentListPage.vue
│   ├── AgentPluginMethodPicker.vue
│   ├── AgentSettingsPanel.vue
│   ├── AgentSidebar.vue
│   ├── AgentSkillPicker.vue
│   ├── AgentWorkbenchPage.vue
│   ├── ConversationList.vue
│   ├── MultiSelectDropdown.vue
│   ├── OutputSchemaEditor.vue
│   └── SelectedResourceList.vue
├── composables/
│   └── useAgentWorkspace.ts
├── markdown.ts
├── types.ts
└── utils.ts
```

`index.vue` 只负责根据路由渲染列表页或工作台页；数据加载、SSE、会话恢复和保存动作进入 `useAgentWorkspace.ts`；纯转换逻辑进入 `utils.ts`；页面只复用 `api/index.ts` 暴露的接口。

## Review Focus

1. 1440×900 下四栏同时存在、顺序正确且无横向滚动；由 `test/web/agent-workbench-structure.test.ts` 和 smoke 测试覆盖。
2. 切换 Agent、切换会话或刷新带 `invocation` query 的地址时，流式状态和消息不能串到另一个会话；由 composable 行为和 smoke 路由测试覆盖。
3. 标准嵌套对象和对象数组必须能在字段视图中递归编辑；`$ref`、`oneOf` 等高级组合在字段/JSON 视图切换后不能丢失；由 `test/web/agent-page-utils.test.ts` 覆盖。
4. 已选但当前不可用的插件方法必须继续保留并能保存；由插件分组工具测试和 smoke 配置页检查覆盖。
5. 技能最多 5 个、已有技能快照和 `contentHash` 不能因下拉框改造丢失；由技能选择器测试和现有 Agent API 测试覆盖。

## Tasks

### Task 1: 锁定新布局与文件边界

**Files:**
- Create: `test/web/agent-workbench-structure.test.ts`
- Modify: `test/workspace/workspace-check.test.mjs`
- Modify: `test/smoke/smoke.mjs`

**Interfaces:**
- Consumes: 路由名 `agents`、`agent-workbench`。
- Produces: 对全宽路由、四栏顺序、系统提示词、分组多选和输出 Schema 字段视图的结构断言。

- [ ] **Step 1: 写失败测试**

断言 `AppLayout.vue` 的 `fullWidthRoutes` 同时包含 `agents` 和 `agent-workbench`；`AgentWorkbenchPage.vue` 同时渲染四个带固定 `data-pane` 的栏位，顺序为 `agents/config/chat/conversations`；不再匹配 `min-width: 1540px`；页面包含“系统提示词”“输出字段”“JSON”视图。

- [ ] **Step 2: 运行测试确认失败**

Run: `pnpm --filter @ai-reflow/test exec tsx --test --test-reporter spec web/agent-workbench-structure.test.ts`

Expected: FAIL，因为新文件和新结构尚不存在。

- [ ] **Step 3: 更新现有 workspace 与 smoke 断言**

删除旧的三栏和 `wideSettings` 断言，改成四栏顺序、1440 宽度无横向溢出、移动端标签顺序 `Agent / 配置 / 对话 / 会话`。

- [ ] **Step 4: 提交测试契约**

```bash
git add test/web/agent-workbench-structure.test.ts test/workspace/workspace-check.test.mjs test/smoke/smoke.mjs
git commit -m "test(agent): define full-width workbench layout"
```

### Task 2: 拆分页面代码与页面 API

**Files:**
- Modify: `apps/web/src/pages/agents-page/index.vue`
- Create: `apps/web/src/pages/agents-page/api/index.ts`
- Create: `apps/web/src/pages/agents-page/composables/useAgentWorkspace.ts`
- Create: `apps/web/src/pages/agents-page/components/AgentListPage.vue`
- Create: `apps/web/src/pages/agents-page/components/AgentWorkbenchPage.vue`
- Move: `AgentSettingsPanel.vue`、`AgentPluginMethodPicker.vue`、`ConversationList.vue`、`AgentChatPanel.vue` 到 `components/`
- Modify: `apps/web/src/pages/agents-page/types.ts`

**Interfaces:**

```ts
// api/index.ts
export * from '@/services/reflowApi'

// useAgentWorkspace.ts
export function useAgentWorkspace(): {
  agents: Ref<AgentDto[]>
  selectedAgent: Ref<AgentDto | undefined>
  conversations: Ref<AgentConversationDto[]>
  messages: Ref<AgentMessageDto[]>
  activeConversationId: Ref<string>
  activeInvocation: Ref<AgentInvocationDto | undefined>
  openAgent(id: string): Promise<void>
  selectConversation(id: string): Promise<void>
  saveAgent(input: AgentSavedInput): Promise<void>
}
```

- [ ] **Step 1: 将现有 `index.vue` 的状态、路由同步和 SSE 逻辑移入 composable**
- [ ] **Step 2: 新增 `AgentListPage.vue` 与 `AgentWorkbenchPage.vue`，让 `index.vue` 只做路由分发**
- [ ] **Step 3: 把所有组件引用改到 `components/`，把 `formatDate`、`modelLabel`、`requestError` 等纯函数移入 `utils.ts`**
- [ ] **Step 4: 运行类型检查**

Run: `pnpm --filter @ai-reflow/web typecheck`

Expected: PASS。

- [ ] **Step 5: 提交拆分**

```bash
git add apps/web/src/pages/agents-page
git commit -m "refactor(agent): split page by responsibility"
```

### Task 3: 全宽外壳与 Agent 列表重设计

**Files:**
- Modify: `apps/web/src/components/AppLayout.vue`
- Modify: `apps/web/src/pages/agents-page/components/AgentListPage.vue`
- Modify: `apps/web/src/pages/agents-page/components/AgentCreateDialog.vue`

**Interfaces:**
- Consumes: `listAgents()`、`createAgent()`、模型与技能资源。
- Produces: 可搜索的 Agent 表格和全宽页面入口。

- [ ] **Step 1: 向 `fullWidthRoutes` 加入 `agents` 和 `agent-workbench`**
- [ ] **Step 2: 用管理表格替换大标题加卡片网格**

列固定为：Agent、模型、知识库、工具与技能、更新时间、操作。Agent 单元格显示头像、名称、说明和 revision；操作列使用打开工作台图标按钮。

- [ ] **Step 3: 增加顶部工具栏**

包含搜索框、刷新按钮和“新建 Agent”。搜索匹配名称、说明和模型名；空状态区分“没有 Agent”和“没有搜索结果”。

- [ ] **Step 4: 创建弹窗将“系统指令”改为“系统提示词”**
- [ ] **Step 5: 运行类型检查与结构测试**

Run: `pnpm --filter @ai-reflow/web typecheck`

Run: `pnpm --filter @ai-reflow/test exec tsx --test --test-reporter spec web/agent-workbench-structure.test.ts`

Expected: PASS。

- [ ] **Step 6: 提交**

```bash
git add apps/web/src/components/AppLayout.vue apps/web/src/pages/agents-page
git commit -m "feat(agent): add full-width management page"
```

### Task 4: 连续四栏工作台

**Files:**
- Modify: `apps/web/src/pages/agents-page/components/AgentWorkbenchPage.vue`
- Modify: `apps/web/src/pages/agents-page/components/AgentSidebar.vue`
- Modify: `apps/web/src/pages/agents-page/components/ConversationList.vue`
- Modify: `apps/web/src/pages/agents-page/components/AgentChatPanel.vue`

**Interfaces:**
- Consumes: `useAgentWorkspace()`。
- Produces: `data-pane="agents|config|chat|conversations"` 四个稳定栏位。

- [ ] **Step 1: 用一个 `surface` 外壳替换四张卡片**

外层无 `gap`，内层四个直接子栏位用 `border-left` 分隔；每栏独立滚动，聊天输入区固定在栏位底部。

- [ ] **Step 2: 设置响应式列宽**

```css
.agent-workbench-grid {
  grid-template-columns: 184px 330px minmax(0, 1fr) 220px;
}

@media (min-width: 1720px) {
  .agent-workbench-grid {
    grid-template-columns: 220px 380px minmax(0, 1fr) 280px;
  }
}
```

- [ ] **Step 3: 统一下拉框、选中项和列标题的视觉语言**

列标题固定高度，使用 `surface-2` 背景；当前 Agent 和当前会话使用左侧 2px 主色线加浅主色背景，不使用大面积高饱和色块。

- [ ] **Step 4: 把会话列表移到最右侧，保持顺序**

聊天列只保留消息与输入；新建会话、筛选和切换会话留在最右栏。

- [ ] **Step 5: 更新窄屏降级**

1280px 以下删除第四栏的常驻展示，改为会话侧滑层；768px 以下使用统一移动端标签，顺序为 `Agent / 配置 / 对话 / 会话`。

- [ ] **Step 6: 运行类型检查**

Run: `pnpm --filter @ai-reflow/web typecheck`

Expected: PASS。

- [ ] **Step 7: 提交**

```bash
git add apps/web/src/pages/agents-page
git commit -m "feat(agent): unify four-column workbench"
```

### Task 5: 配置基础区与知识多选

**Files:**
- Modify: `apps/web/src/pages/agents-page/components/AgentSettingsPanel.vue`
- Create: `apps/web/src/pages/agents-page/components/AgentKnowledgePicker.vue`
- Modify: `apps/web/src/pages/agents-page/utils.ts`

**Interfaces:**

```ts
export interface AgentKnowledgeOption {
  id: string
  name: string
  description: string
  documents: number
  status: 'ready' | 'indexing' | 'failed'
}
```

- [ ] **Step 1: 在配置列加入 `基础 / 能力 / 输出` 标签和固定保存栏**
- [ ] **Step 2: 将“系统指令”改成“系统提示词”**
- [ ] **Step 3: 用复选列表框替换知识库按钮标签**

每行包含 `Checkbox`、知识库名称、描述、文档数和状态；选中数量显示在分组标题右侧。

- [ ] **Step 4: 保留检索模式、召回数量、最低分数和运行边界字段**
- [ ] **Step 5: 运行类型检查**

Run: `pnpm --filter @ai-reflow/web typecheck`

Expected: PASS。

- [ ] **Step 6: 提交**

```bash
git add apps/web/src/pages/agents-page
git commit -m "feat(agent): improve settings and knowledge selection"
```

### Task 6: 插件方法与技能分组多选

**Files:**
- Create: `apps/web/src/pages/agents-page/components/MultiSelectDropdown.vue`
- Create: `apps/web/src/pages/agents-page/components/SelectedResourceList.vue`
- Create: `apps/web/src/pages/agents-page/components/AgentSkillPicker.vue`
- Modify: `apps/web/src/pages/agents-page/components/AgentPluginMethodPicker.vue`
- Modify: `apps/web/src/pages/agents-page/utils.ts`
- Modify: `packages/core/src/skills.ts`
- Modify: `packages/platform/src/db/repositories/skill-repository.ts`
- Modify: `apps/web/src/services/reflowApi.ts`
- Test: `test/platform/db/repositories/skill-repository.test.ts`

**Interfaces:**

```ts
export interface MultiSelectOption {
  id: string
  title: string
  description?: string
  disabled?: boolean
  unavailableReason?: string
}

export interface MultiSelectGroup {
  id: string
  label: string
  options: MultiSelectOption[]
}
```

`MultiSelectDropdown` 接收 `modelValue: string[]`，发出 `update:modelValue`；技能与插件方法各自负责把领域对象映射成上述 option。

- [ ] **Step 1: 给技能安装 DTO 增加 `description`**

从已安装版本的 `manifest_snapshot.description` 映射到 `SkillInstallSummary`、服务端 DTO 和前端 `SkillInstallDto`，缺失时为空字符串。

- [ ] **Step 2: 实现通用多选下拉框**

支持触发器计数、搜索、分组、组内全选/取消全选、禁用项、点击外部关闭和 Escape 关闭。

- [ ] **Step 3: 实现已选列表容器**

每行一项，展示标题和描述，`truncate` 单行省略，并提供 `title` 和移除按钮。

- [ ] **Step 4: 改造插件方法选择器**

按 `pluginEntryId` 分组；保留参数默认值和隐藏参数编辑，但折叠进当前选中行的“参数”展开区；不可用方法继续显示且不能新增。

- [ ] **Step 5: 新增技能多选选择器**

最多 5 个；选中项展示名称和描述；保存时继续写入 `installId` 与 `contentHash`。

- [ ] **Step 6: 运行测试**

Run: `pnpm --filter @ai-reflow/test exec tsx --test --test-reporter spec platform/db/repositories/skill-repository.test.ts`

Run: `pnpm --filter @ai-reflow/web typecheck`

Expected: PASS。

- [ ] **Step 7: 提交**

```bash
git add apps/web/src/pages/agents-page apps/web/src/services/reflowApi.ts packages/core/src/skills.ts packages/platform/src/db/repositories/skill-repository.ts test/platform/db/repositories/skill-repository.test.ts
git commit -m "feat(agent): add grouped plugin and skill pickers"
```

### Task 7: 可视化输出 Schema

**Files:**
- Create: `apps/web/src/pages/agents-page/components/OutputSchemaEditor.vue`
- Modify: `apps/web/src/pages/agents-page/components/AgentSettingsPanel.vue`
- Modify: `apps/web/src/pages/agents-page/utils.ts`
- Create: `test/web/agent-page-utils.test.ts`

**Interfaces:**

```ts
export type OutputFieldType =
  | 'string'
  | 'number'
  | 'integer'
  | 'boolean'
  | 'object'
  | 'array'

export interface OutputFieldDraft {
  id: string
  name: string
  type: OutputFieldType
  required: boolean
  description: string
  children?: OutputFieldDraft[]
  item?: {
    type: OutputFieldType
    children?: OutputFieldDraft[]
  }
  jsonSchemaExtras?: Record<string, unknown>
}

export function parseOutputSchema(
  schema?: Record<string, unknown>,
): { fields: OutputFieldDraft[]; supported: boolean }

export function buildOutputSchema(
  fields: OutputFieldDraft[],
): Record<string, unknown>
```

- [ ] **Step 1: 写 Schema 转换失败测试**

覆盖空 Schema、字符串/数字/布尔字段、必填数组、描述保留、字段名重复报错、两层以上嵌套对象、对象数组、不同对象中允许同名字段，以及 `oneOf` 判定为不支持字段视图。

- [ ] **Step 2: 实现字段视图**

表格列：字段名、类型、必填、描述、删除。支持新增字段和上移/下移按钮；类型使用 `Select`，必填使用 `Checkbox`。对象字段显示“N 个子字段”和展开按钮，展开后在同一容器内递归渲染子字段；数组字段先选择数组项类型，项类型为对象时继续渲染子字段。

- [ ] **Step 3: 实现 JSON 视图**

展示生成的 JSON Schema，可手工编辑；JSON 无法解析时阻止保存并显示行内错误。

- [ ] **Step 4: 处理复杂 Schema**

嵌套对象、对象数组和空对象属于字段视图原生支持的场景，不降级。只有 `$ref`、`oneOf`、`anyOf`、`allOf` 等无法无损映射的 Schema 才自动进入 JSON 视图，显示“当前结构包含高级定义，请使用 JSON 编辑”，不覆盖原值。未知但合法的关键字写入 `jsonSchemaExtras`，视图切换后原样写回。

- [ ] **Step 5: 替换配置面板里的纯 `Textarea`**
- [ ] **Step 6: 运行测试**

Run: `pnpm --filter @ai-reflow/test exec tsx --test --test-reporter spec web/agent-page-utils.test.ts`

Expected: PASS。

- [ ] **Step 7: 提交**

```bash
git add apps/web/src/pages/agents-page test/web/agent-page-utils.test.ts
git commit -m "feat(agent): add structured output schema editor"
```

### Task 8: 回归与视觉验收

**Files:**
- Modify: `test/smoke/smoke.mjs`
- Modify: `test/workspace/workspace-check.test.mjs`

- [ ] **Step 1: 运行目标测试**

Run: `pnpm --filter @ai-reflow/test exec tsx --test --test-reporter spec web/agent-workbench-structure.test.ts web/agent-page-utils.test.ts`

Expected: PASS。

- [ ] **Step 2: 运行类型检查和构建**

Run: `pnpm --filter @ai-reflow/web typecheck`

Run: `pnpm --filter @ai-reflow/web build`

Expected: 两个命令均退出码 0。

- [ ] **Step 3: 运行 workspace 检查**

Run: `node --test test/workspace/workspace-check.test.mjs`

Expected: PASS。

- [ ] **Step 4: 运行 smoke 并检查截图**

Run: `pnpm smoke`

检查 `agent-workbench-1440x900.png`、1920 宽截图、1024 宽截图和 390×844 截图：四栏顺序正确、无横向溢出、配置标签可切换、下拉框可打开、已选容器文字不溢出。

- [ ] **Step 5: 最终提交**

```bash
git add test/smoke/smoke.mjs test/workspace/workspace-check.test.mjs
git commit -m "test(agent): verify redesigned workbench"
```

## Self-Review

- 需求中的全宽列表、四栏详情顺序、系统提示词、知识多选、插件分组多选、技能多选、已选描述列表和可视化输出 Schema 均有对应任务。
- 业务数据接口保持现有 `/api/agents`、`/api/agent-conversations` 和 `/api/agent-invocations` 不变。
- 新布局在 1440px 下不需要横向滑动，1280px 以下才启用侧滑降级。
- 标准嵌套对象和对象数组可在字段视图中递归编辑，高级组合 Schema 和不可用插件方法都有明确的保留策略，不会因界面升级丢配置。
