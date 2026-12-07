# MCP Tool Parameter Autofill Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Automatically show every MCP tool parameter, its name, type, required state, description and default when a tool is selected, while retaining manual custom parameters.

**Architecture:** Preserve the tool `schema` returned by the existing MCP tools API, then use a pure TypeScript module to convert JSON Schema into argument-row drafts and serialize those rows back into runtime arguments. The Vue panel handles row identity, user input and config emission only.

**Tech Stack:** Vue 3, TypeScript, Node test runner via `tsx`, JSON Schema data from the existing MCP repository.

**Spec:** `docs/superpowers/specs/2026-12-03-mcp-tool-parameter-autofill-design.md`

## Global Constraints

- Always use Simplified Chinese for user-facing communication.
- Do not modify MCP protocol, database schema or tool discovery behavior.
- Keep the existing “添加参数” action for manual custom parameters.
- Tool parameter names are read-only; manual parameter names remain editable.
- Do not revert or commit unrelated changes in the existing dirty worktree.

## Review Focus

- Missing or malformed `schema.properties` must produce an empty parameter list without breaking manual editing.
- `required` must accept only string entries; malformed values must not mark parameters required.
- Defaults `0`, `false` and `""` must be distinguished from “no default”.
- Blank values must be omitted from `arguments`, while `0` and `false` remain valid.
- Switching tools must replace old tool rows, preserve manual rows and retain matching parameter values.

---

### Task 1: Add pure MCP tool parameter conversion

**Files:**
- Create: `apps/web/src/workflow/forms/mcpToolParameters.ts`
- Create: `test/web/mcp-tool-parameters.test.ts`

**Interfaces:**
- Consumes: `SelectOption` from `apps/web/src/shared/types.ts` and raw MCP tool API rows containing `name`, `title`, `enabled` and `schema`.
- Produces:
  - `toMcpToolOptions(tools: ReadonlyArray<{ name: string; title?: string; enabled: boolean; schema?: Record<string, unknown> }>): McpToolOption[]`
  - `readMcpToolParameters(schema: unknown): McpToolParameter[]`
  - `buildMcpArgumentRows(input: { schema: unknown; existingArguments?: Record<string, unknown>; previousRows?: readonly McpArgumentRowDraft[]; preserveManual?: boolean }): McpArgumentRowDraft[]`
  - `mcpArgumentsFromRows(rows: readonly Pick<McpArgumentRowDraft, 'key' | 'value'>[]): Record<string, unknown>`

- [x] **Step 1: Write the failing tests**

Create `test/web/mcp-tool-parameters.test.ts` with literal fixtures and assertions for:

```ts
assert.deepEqual(readMcpToolParameters(schema).map(({ name, label, type, required, defaultValue }) => ({
  name, label, type, required, defaultValue,
})), [
  {
    name: 'city',
    label: '城市',
    type: 'string',
    required: true,
    defaultValue: '110000',
  },
  {
    name: 'days',
    label: 'days',
    type: 'integer',
    required: false,
    defaultValue: 4,
  },
])
assert.deepEqual(
  buildMcpArgumentRows({
    schema,
    existingArguments: { city: '330100' },
    previousRows: [
      {
        key: 'query',
        value: 'legacy',
        source: 'tool',
        label: 'query',
        type: 'string',
        required: false,
      },
      {
        key: 'trace_id',
        value: 'abc',
        source: 'manual',
        label: 'trace_id',
        type: 'custom',
        required: false,
      },
    ],
  }).map(({ key, value, source }) => ({ key, value, source })),
  [
    { key: 'city', value: '330100', source: 'tool' },
    { key: 'days', value: 4, source: 'tool' },
    { key: 'trace_id', value: 'abc', source: 'manual' },
  ],
)
assert.deepEqual(
  mcpArgumentsFromRows([
    { key: 'city', value: '' },
    { key: 'days', value: 0 },
    { key: 'quiet', value: false },
    { key: 'empty', value: null },
  ]),
  { days: 0, quiet: false },
)
assert.deepEqual(
  buildMcpArgumentRows({
    schema: {
      type: 'object',
      properties: {
        count: { type: 'number', default: 0 },
        enabled: { type: 'boolean', default: false },
        label: { type: 'string', default: '' },
      },
    },
  }).map(({ key, value }) => ({ key, value })),
  [
    { key: 'count', value: 0 },
    { key: 'enabled', value: false },
    { key: 'label', value: '' },
  ],
)
assert.deepEqual(readMcpToolParameters({ properties: [] }), [])
```

- [x] **Step 2: Run the test and verify it fails**

Run:

```powershell
pnpm --filter @ai-reflow/test exec tsx --test --test-reporter spec web/mcp-tool-parameters.test.ts
```

Expected: FAIL because `mcpToolParameters.ts` does not exist.

- [x] **Step 3: Implement the pure conversion module**

Create `apps/web/src/workflow/forms/mcpToolParameters.ts`.

- Parse only top-level object properties in declaration order.
- Build required membership from string entries in `schema.required`.
- Use property `title` as label fallback to the parameter name.
- Preserve `description` and schema `default`.
- Preserve existing matching values before defaults.
- Rebuild tool rows from the new schema, then append previous manual rows whose keys do not collide with tool parameters when `preserveManual` is not `false`.
- Omit `undefined`, `null`, and whitespace-only string values when serializing arguments.

- [x] **Step 4: Run the focused test and verify it passes**

Run:

```powershell
pnpm --filter @ai-reflow/test exec tsx --test --test-reporter spec web/mcp-tool-parameters.test.ts
```

Expected: all tests PASS.

### Task 2: Preserve tool schema in designer services

**Files:**
- Modify: `apps/web/src/shared/types.ts`
- Modify: `apps/web/src/pages/EditorPage.vue`
- Test: `test/web/mcp-tool-parameters.test.ts`
- Modify: `test/web/mcp-node-panel.test.ts`

**Interfaces:**
- Consumes: `McpToolOption` returned by `loadMcpTools`.
- Produces: `loadMcpTools(serverId: string): Promise<McpToolOption[]>` where every enabled option contains the API `schema`.

- [x] **Step 1: Add a failing service-contract assertion**

Add a test fixture to `test/web/mcp-tool-parameters.test.ts` that maps one enabled and one disabled API tool through `toMcpToolOptions`, asserting that only the enabled tool remains and its `schema`, `value`, and `label` survive.

- [x] **Step 2: Run the focused test and verify it fails**

Run:

```powershell
pnpm --filter @ai-reflow/test exec tsx --test --test-reporter spec web/mcp-tool-parameters.test.ts
```

Expected: FAIL because `toMcpToolOptions` is not exported.

- [x] **Step 3: Implement and wire the contract**

- Add `McpToolOption extends SelectOption` with `schema?: Record<string, unknown>` in `apps/web/src/shared/types.ts`.
- Change `DesignerServices.loadMcpTools` to return `Promise<McpToolOption[]>`.
- Export `toMcpToolOptions(tools)` from `mcpToolParameters.ts`; filter disabled tools and map `{ value: name, label: title || name, schema }`.
- Change `EditorPage` MCP tool response typing to include `schema` and use `toMcpToolOptions`.

- [x] **Step 4: Run focused tests and typecheck**

Run:

```powershell
pnpm --filter @ai-reflow/test exec tsx --test --test-reporter spec web/mcp-tool-parameters.test.ts
pnpm typecheck
```

Expected: tests PASS and `vue-tsc` exits with code 0.

### Task 3: Auto-populate and render tool parameters in the MCP panel

**Files:**
- Modify: `apps/web/src/workflow/forms/McpNodePanel.vue`
- Modify: `test/web/mcp-node-panel.test.ts`

**Interfaces:**
- Consumes: `McpToolOption[]` and the pure functions from Task 1.
- Produces: argument rows with `source: 'tool' | 'manual'`, required/type badges, automatic tool-schema reconciliation, and unchanged manual add/edit/delete behavior.

- [x] **Step 1: Extend the panel structure test so it fails**

In `test/web/mcp-node-panel.test.ts`, assert that the panel imports `buildMcpArgumentRows` and `readMcpToolParameters`, renders `row.required`, `row.type`, `row.description`, keeps the `添加参数` action, and only allows manual rows to be renamed/deleted.

Run:

```powershell
pnpm --filter @ai-reflow/test exec tsx --test --test-reporter spec web/mcp-node-panel.test.ts
```

Expected: FAIL on the new assertions.

- [x] **Step 2: Update row state and tool selection behavior**

- Extend local `ArgumentRow` with `source`, `label`, `type`, `required`, and `description`.
- Convert existing config arguments into manual rows on initial load.
- When the selected tool schema is available after `loadTools`, rebuild tool rows while preserving manual rows.
- On `updateToolName`, update `toolName` and generated `arguments` in one config emission.
- On MCP Server change, clear tool rows and retain only manual rows.
- Preserve literal and variable input through `VariableValueInput`.

- [x] **Step 3: Update the parameter section UI**

- Show the selected tool's parameter count and required count.
- Render each parameter's name, type, required/optional state and description.
- Tool parameter names are read-only and have no delete action.
- Manual parameter names remain editable, with the existing delete action.
- Keep the “添加参数” button and empty state.

- [x] **Step 4: Run focused tests and typecheck**

Run:

```powershell
pnpm --filter @ai-reflow/test exec tsx --test --test-reporter spec web/mcp-node-panel.test.ts web/mcp-tool-parameters.test.ts
pnpm typecheck
```

Expected: all focused tests PASS and typecheck exits with code 0.

### Task 4: Full verification

**Files:**
- Verify only.

**Interfaces:**
- Consumes: all prior tasks.
- Produces: evidence that the feature works in code and in the running workflow designer.

- [x] **Step 1: Run the full test suite**

Run:

```powershell
pnpm --filter @ai-reflow/test test
```

Expected: all tests PASS.

- [x] **Step 2: Run the web production build**

Run:

```powershell
pnpm build
```

Expected: build exits with code 0.

- [x] **Step 3: Verify the live interaction**

Open the workflow editor and select `amap-weather__current_weather`, then `amap-weather__forecast`.

Expected:

- Current weather shows its `city` parameter with type and required/optional state.
- Forecast shows both `city` and `days`.
- `days` shows its `4` default.
- Existing matching values survive tool selection.
- “添加参数” adds an editable custom row.
- Custom rows survive switching between tools.
- No text overlaps at the narrow inspector width.
