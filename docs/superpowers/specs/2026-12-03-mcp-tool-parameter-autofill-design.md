# MCP 工具参数自动带出设计

## 1. 目标

工作流设计器的 MCP 节点在选中工具后，自动读取该工具的 `inputSchema`，展示全部参数的名称、类型和必填状态。参数值仍支持字面量和 `$input`、`$node` 变量。

手动“添加参数”能力继续保留，用于补充工具 schema 未声明但网关或插件额外接受的自定义字段。

## 2. 现状

- `/api/mcp/servers/:serverId/tools` 已返回工具的完整 `schema`、`schemaHash` 和启用状态。
- `EditorPage` 加载工具时只保留 `value` 和 `label`，丢弃了 `schema`。
- `McpNodePanel` 只能展示用户手动保存的 `arguments`，无法知道工具参数数量、名称、类型和必填状态。

## 3. 方案

采用方案 A：工具 schema 驱动完整参数列表。

- 选择工具时读取 `schema.properties`，按声明顺序生成全部参数行。
- 从 `schema.required` 生成必填状态；未出现在该数组中的参数显示为“可选”。
- 展示参数名、类型、标题、说明和默认值。
- 同名旧参数值优先保留。
- 没有旧值但 schema 提供 `default` 时带入默认值，包括 `0`、`false` 和空字符串。
- 工具参数名只读，避免保存后与工具 schema 不匹配。
- 切换工具时删除旧工具参数，保留用户在参数面板中手动添加的自定义参数。
- 参数值为空字符串、`null` 或 `undefined` 时不写入 `arguments`；`0`、`false`、对象和数组作为有效值保留。
- 没有 schema 或 schema 无 `properties` 时，仍可使用手动添加参数。

未采用的方案：

- 只带出必填参数：界面更短，但不能一眼看到工具全部参数。
- 增加“同步参数”按钮：仍需用户额外操作，不符合自动带出的目标。

## 4. 数据契约

`DesignerServices.loadMcpTools` 返回 `McpToolOption[]`：

```ts
interface McpToolOption extends SelectOption {
  schema?: Record<string, unknown>
}
```

新增纯函数模块 `apps/web/src/workflow/forms/mcpToolParameters.ts`：

```ts
interface McpToolParameter {
  name: string
  label: string
  type: string
  required: boolean
  description?: string
  defaultValue?: unknown
}

interface McpArgumentRowDraft {
  key: string
  value: unknown
  source: 'tool' | 'manual'
  label: string
  type: string
  required: boolean
  description?: string
}
```

该模块负责解析 schema、合并旧值和默认值、保留手动参数，以及把参数行转换为运行时 `arguments`。Vue 组件只持有行 ID 和交互状态。

## 5. 交互

参数区标题显示工具参数汇总，例如：

```text
调用参数        2 个参数 · 1 个必填        + 添加参数
```

工具参数行：

```text
city  string  必填
[ 参数值输入框 ] [变量按钮]
城市 adcode 或中文城市名
```

手动参数行仍提供可编辑参数名、值输入框和删除按钮。

## 6. 边界与错误处理

- `schema` 不是对象、`properties` 不是对象或字段定义不是对象时，按空 schema 处理。
- `required` 不是字符串数组时，所有参数按可选处理。
- 重复参数名由 schema 中的唯一属性名保证；手动参数与工具参数同名时以后者为准。
- 切换 MCP Server 时清空当前工具选择，同时只保留手动参数。
- schema 读取失败不阻塞手动参数编辑。

## 7. 验证

- 纯函数测试覆盖参数数量、名称、类型、必填、默认值、空值和手动参数保留。
- `pnpm typecheck` 通过。
- 工作流 Web 单元测试和完整 `@ai-reflow/test` 套件通过。
- 浏览器中切换 `amap-weather__current_weather` 和 `amap-weather__forecast`，确认参数自动变化，且手动参数仍可添加、编辑和删除。

## 8. 非目标

- 不增加复杂嵌套对象的可视化编辑器。
- 不运行前端必填校验，现有服务端 schema 校验继续负责最终约束。
- 不修改 MCP 协议、数据库结构或工具发现逻辑。
