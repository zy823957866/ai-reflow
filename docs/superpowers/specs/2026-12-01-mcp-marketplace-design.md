# MCP 市场与连接中心设计

## 1. 背景与目标

ai-reflow 已有 `/mcp` 页面，能够管理外部 MCP Server、测试连接、缓存工具 schema、测试调用，并把已发布工作流暴露为 MCP Tool。但当前页面更接近运维后台，没有面向普通用户的市场发现和安装体验。

本次目标是：

- 主菜单把 `Agent` 改名为“智能体”。
- 把“MCP 连接”放到“插件市场”下方、“智能体”上方。
- 把“智能体”放到“技能市场”上方。
- 在 `/mcp` 增加类似技能市场的 MCP 市场。
- 支持从市场连接 MCP，也支持手动填写 URL 或粘贴 MCP JSON。
- 市场安装和手动添加复用同一套连接测试、工具发现和启用流程。
- 保留现有连接管理、工具 schema、测试调用和工作流 MCP 暴露能力。

最终菜单顺序：

```text
模板市场
插件市场
MCP 连接
智能体
技能市场
```

## 2. 产品范围

### 2.1 页面结构

`MCP 连接` 页面包含三个视图：

```text
[MCP 市场] [我的连接] [手动添加]
```

`MCP 市场`：

- 支持搜索、来源、分类、认证方式和 transport 筛选。
- 卡片展示名称、发布方、来源、版本、transport、认证方式、风险标签和连接状态。
- 已收录工具摘要时展示工具数量；只有官方 Registry 元数据时显示“连接后查看工具”。
- 点击卡片打开详情抽屉。
- 详情抽屉展示说明、发布方、版本、transport、认证要求、来源仓库、风险提示、版本历史和可选工具预览。
- 底部主操作使用“连接”，不使用容易误解为下载本地程序的“安装”。

`我的连接`：

- 保留当前 Server 列表、连接测试、工具目录、schema 查看、测试调用、启停、删除和调用审计。
- 增加市场来源、安装版本和连接状态展示。
- 显示工具 schema 变化、最后同步时间和失败原因。

`手动添加`：

- 支持表单填写名称、slug、transport、endpoint、认证方式和超时。
- 支持粘贴包含一个或多个 `mcpServers` 的 JSON。
- 支持“Dify 应用”“扣子 MCP”“自定义 HTTP”三个快速模板。
- 浏览器端不执行 `stdio`、`npx`、`uvx`、Docker 或任意本地命令。

### 2.2 市场来源

P0 采用混合目录：

1. 官方 MCP Registry：后台定时同步公开元数据。
2. 本地精选目录：由仓库内 manifest 提供中文名称、分类、精选标记、风险说明和连接模板。
3. 用户手动连接：不进入公共市场，只保存到当前工作区。

不实时代理扣子、Trae、Smithery 等第三方市场。它们的条目可以人工整理为精选 manifest，但不抓取页面，也不依赖其私有接口。

### 2.3 Dify 与扣子

- 扣子公开 MCP 条目可以整理为精选目录。
- 扣子付费插件的 MCP 配置通常使用 Bearer Token，走标准认证保存。
- Dify App Access Point 的连接 URL 可能直接包含凭证，整个 URL 按敏感信息处理。
- Dify URL 在列表和详情中只展示脱敏后的 host 与连接名称，不返回完整 URL。
- Dify 和扣子首发为手动添加中的连接模板，不作为可直接公开分发的固定 endpoint。

## 3. 非目标

- P0 不支持在 Web 服务中执行本地 `stdio` MCP。
- P0 不支持 npm、PyPI、Docker、MCPB 包下载和本地运行。
- P0 不实现 OAuth、动态客户端注册和第三方账号授权。
- P0 不实现公开提交、审核、评分、评论、付费和企业私有市场。
- P0 不修改 Workflow as MCP Tool 的协议和运行语义。
- P0 不依赖 Smithery Proxy、Connect 或 Toolbox。

## 4. 方案选择

### 方案 A：纯手工精选目录

只新增市场表和页面，条目由仓库 manifest 维护。

优点：实现快、质量可控、没有外部同步风险。

缺点：条目增长慢，无法形成持续更新的市场。

### 方案 B：官方 Registry 同步加本地精选

后台同步官方 MCP Registry，本地保存快照，并叠加中文分类、推荐和风险信息。

优点：来源稳定清晰，可持续扩展，同时保留运营和中文体验。

缺点：需要同步任务、来源适配和数据去重。

### 方案 C：实时代理第三方市场

用户浏览时直接查询扣子、Trae 或其他市场。

优点：看似条目最多。

缺点：没有稳定公开契约，存在授权、合规、限流、页面变化和凭证泄漏风险，不适合作为基础设施。

本项目采用方案 B。

## 5. 总体架构

```text
官方 MCP Registry                本地精选 manifest
        |                                |
        +-------- 来源适配与规范化 --------+
                         |
                mcp_market_entries
                mcp_market_versions
                         |
                    市场查询 API
                         |
                   MCP 市场页面
                         |
                  连接计划与确认
                         |
                  mcp_connections
                         |
              initialize / tools/list
                         |
                     mcp_tools
```

市场浏览只读本地数据库，不直接访问外部来源。用户连接请求由服务端代理，浏览器不直接连接第三方 MCP。

## 6. 数据模型

### 6.1 `mcp_market_sources`

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `id` | uuid | 主键 |
| `kind` | text | `official_registry` 或 `curated` |
| `name` | text | 展示名称 |
| `base_url` | text | Registry 基础地址，精选来源可为空 |
| `enabled` | boolean | 是否启用同步 |
| `sync_cursor` | text | 上次完整同步的检查点 |
| `last_synced_at` | timestamptz | 最近成功同步时间 |
| `last_error` | text | 最近同步错误摘要 |
| `config` | jsonb | 适配器配置 |
| `created_at` / `updated_at` | timestamptz | 审计字段 |

### 6.2 `mcp_market_entries`

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `id` | uuid | 主键 |
| `public_id` | text | 稳定市场 ID |
| `source_id` | uuid | 来源 |
| `source_name` | text | 官方 Registry 的 reverse-DNS 名称 |
| `slug` | text | URL 与连接 slug 基础 |
| `name` / `title` | text | 内部名称与展示名称 |
| `description` | text | 说明 |
| `publisher` | text | 发布方 |
| `publisher_verified` | boolean | 命名空间验证状态 |
| `official` | boolean | 是否平台精选或官方维护 |
| `featured` | boolean | 是否推荐 |
| `icon_url` | text | 图标 |
| `website_url` | text | 官网 |
| `repository_url` | text | 源码仓库 |
| `categories` | jsonb | 分类 |
| `transport_kinds` | jsonb | `streamable-http`、`sse` 等 |
| `auth_kinds` | jsonb | `none`、`bearer`、`custom-header` 等 |
| `tool_preview` | jsonb | 可选工具摘要，仅精选来源提供 |
| `risk_level` | text | `unknown`、`low`、`medium`、`high` |
| `latest_version` | text | 最新可用版本 |
| `status` | text | `active`、`deprecated`、`deleted` |
| `metadata` | jsonb | 来源附加信息 |
| `created_at` / `updated_at` | timestamptz | 审计字段 |

唯一约束：`source_id + source_name`。

### 6.3 `mcp_market_versions`

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `id` | uuid | 主键 |
| `entry_id` | uuid | 市场条目 |
| `version` | text | 版本 |
| `manifest` | jsonb | 规范化后的 `server.json` |
| `manifest_hash` | text | 稳定哈希 |
| `remotes` | jsonb | 远程连接配置 |
| `packages` | jsonb | 包元数据，仅展示，不执行 |
| `published_at` | timestamptz | 上游发布时间 |
| `status` | text | `active`、`deprecated`、`deleted` |
| `synced_at` | timestamptz | 同步时间 |

唯一约束：`entry_id + version`。已发布的版本内容不可覆盖，内容变化时创建新版本。

### 6.4 `mcp_connections`

保留现有字段，新增：

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `market_entry_id` | uuid nullable | 来源市场条目 |
| `market_version` | text nullable | 安装版本 |
| `install_source` | text | `manual`、`official_registry`、`curated` |
| `manifest_hash` | text | 连接创建时的版本哈希 |
| `provisioning_status` | text | `draft`、`testing`、`connected`、`failed` |
| `last_sync_at` | timestamptz | 最近工具同步时间 |

`provisioning_status` 与现有 `health_status` 分工：

- `provisioning_status` 描述安装流程是否完成。
- `health_status` 描述连接完成后的运行健康度。

Dify 凭证 URL 不新增明文字段。完整 URL 保存到加密 `credentials`，`mcp_connections.endpoint` 只保存可公开的 URL 模板或脱敏占位。连接时由服务端解析并注入完整 URL。

### 6.5 `mcp_tools`

继续使用现有表，保存：

- 工具名、标题和说明。
- `inputSchema`、`outputSchema`。
- `annotations`。
- `schemaHash`。
- `enabled` 和 `lastSeenAt`。

市场同步不预先写入真实工具 schema，只有用户连接并成功执行 `tools/list` 后才写入。

### 6.6 操作计划

扩展 `operation_plans.kind`：

- `mcp_connect`
- `mcp_upgrade`

连接计划保存：

- 市场条目与版本。
- endpoint 和 transport。
- 认证类型。
- manifest hash。
- 预计工具范围与风险摘要。
- 需要用户确认的项目。

## 7. 同步与适配

### 7.1 官方 Registry 同步

- 使用服务端任务定时同步，建议每小时一次。
- 首次同步分页拉取 `version=latest`。
- 后续使用 `updated_since` 增量同步。
- 所有分页完成后才更新检查点。
- 时间窗口保留少量重叠，按 `source_name + version` 去重。
- 处理 `active`、`deprecated`、`deleted` 状态。
- 同步失败保留上次成功数据，记录错误并在页面展示。
- 不在用户请求链路中实时访问 Registry。
- 当前 OpenAPI 路径以实际 `openapi.yaml` 为准，不硬编码旧版本文档路径。

### 7.2 数据规范化

官方条目映射到内部模型时：

- `name` 作为 `source_name`。
- `title` 缺失时从名称生成展示名。
- `remotes` 提取远程 transport 和认证提示。
- `packages` 只保存展示，不进入可执行流程。
- `repository` 映射为仓库信息。
- `_meta` 保存到 `metadata`，用于后续扩展。
- 没有远程连接方式的条目可展示，但 P0 标记“本地安装暂不支持”。

### 7.3 精选目录

精选 manifest 由仓库维护，至少包含：

```json
{
  "name": "GitHub",
  "publisher": "GitHub",
  "categories": ["开发工具", "代码"],
  "featured": true,
  "riskLevel": "medium",
  "sourceName": "io.github.github/github-mcp-server",
  "template": {
    "transport": "streamable-http",
    "authType": "bearer"
  }
}
```

精选条目可以引用官方条目，也可以独立提供一条远程连接模板。精选数据不得包含真实 token 或用户私有 URL。

## 8. API

### 8.1 市场

| 方法 | 路径 | 说明 |
| --- | --- | --- |
| `GET` | `/api/mcp/market` | 搜索、筛选、分页 |
| `GET` | `/api/mcp/market/:id` | 条目详情与版本 |
| `POST` | `/api/mcp/market/:id/connect-plan` | 创建连接计划 |
| `POST` | `/api/mcp/connections/from-plan` | 消费计划并创建连接 |

市场查询参数：

- `q`
- `source`
- `category`
- `auth`
- `transport`
- `featured`
- `sort=name|updated|featured`
- `page`
- `pageSize`

### 8.2 连接

保留现有接口，并补充：

| 方法 | 路径 | 说明 |
| --- | --- | --- |
| `POST` | `/api/mcp/connections/manual` | 手动连接，创建后先测试 |
| `POST` | `/api/mcp/connections/:id/test` | 测试连接并刷新工具 |
| `POST` | `/api/mcp/connections/:id/refresh-tools` | 只刷新工具快照 |
| `GET` | `/api/mcp/connections/:id/tools` | 读取工具缓存 |
| `PATCH` | `/api/mcp/connections/:id` | 编辑、启停 |
| `DELETE` | `/api/mcp/connections/:id` | 删除连接 |

`POST /api/mcp/connections/manual` 和 `from-plan` 都返回统一连接 DTO。连接首次创建时默认 `enabled=false`，测试和工具发现成功后才允许启用。

## 9. 连接流程

### 9.1 市场连接

```text
打开市场详情
-> 选择版本
-> 查看认证要求
-> 填写 token 或 header
-> 创建连接计划
-> 服务端校验 endpoint、SSRF、认证和 manifest
-> 创建 draft 连接
-> initialize
-> tools/list
-> 保存工具快照
-> 用户确认工具与风险
-> 启用连接
```

如果测试失败：

- 连接保留为 `failed`，允许编辑后重试。
- 不启用、不展示为可用工具。
- 页面显示阶段化错误：地址校验、网络连接、协议初始化、工具发现或 schema 保存。

### 9.2 手动添加

表单模式：

- 名称、slug、transport、endpoint。
- 认证类型和凭据。
- allowlist、超时和工具白名单。

JSON 模式：

- 解析一个或多个 `mcpServers`。
- 只接受远程 `url` 和 `headers`。
- 检测到 `command`、`args`、`env` 时提示“本地 stdio 连接暂不支持”。
- 粘贴内容中的敏感值只发送一次，服务端加密保存。

JSON 解析完成后仍进入市场连接相同的测试和确认流程。

### 9.3 Dify 凭证 URL

- 用户粘贴完整 Dify URL。
- 服务端解析 URL，提取 host、path 和敏感查询参数。
- 完整 URL 写入 credentials。
- 公共 DTO 返回 `endpointLabel` 和 `host`，不返回 token。
- 日志、错误、审计和事件中只记录脱敏 URL。
- 凭证轮换时更新 credential，不改变连接身份。

## 10. 前端组件

建议拆分：

```text
apps/web/src/pages/mcp/
  index.vue
  composables/useMcpMarket.ts
  components/McpMarketView.vue
  components/McpMarketCard.vue
  components/McpDetailDrawer.vue
  components/McpConnectDialog.vue
  components/McpConnectionsView.vue
  components/McpManualAddView.vue
  components/McpToolList.vue
  components/McpToolSchemaDialog.vue
  components/McpCallConsole.vue
  components/McpWorkflowExposure.vue
```

迁移策略：

- 先把现有 `McpPage.vue` 中可复用的 Server 列表、工具表和调用控制台抽成组件。
- 再增加市场、手动添加和详情抽屉。
- 最后删除旧页面中的重复模板。

页面沿用当前设计系统：

- 分类、来源、认证和 transport 使用 Select。
- 搜索框、刷新和添加按钮放在页头或筛选栏。
- 卡片使用 8px 圆角，工具和写操作使用紧凑徽标。
- 图标使用 `lucide-vue-next`。
- 不为每个按钮写说明文字，使用 title 和 aria-label 描述图标操作。

## 11. 安全约束

- 浏览器不能直连 MCP endpoint，统一由服务端代理。
- 只允许 HTTPS；本地开发显式开启私有网络后才允许 HTTP。
- 继续拦截内网、回环、云元数据地址和异常重定向。
- 凭证只通过加密 credential 或 `secret_ref` 注入。
- API、日志、事件和审计不返回明文 token。
- `tools/list` 的描述、schema 和 annotations 均视为发布方提供的数据。
- 写操作只做风险提示和确认，不能把 `readOnlyHint` 当成可信安全证明。
- 工具输出视为不可信内容，不直接进入系统提示词。
- 市场条目标记“发布方已验证”时，必须同时说明它不代表安全扫描通过。
- P0 不执行 `packages` 中的命令、参数或环境变量。

## 12. 兼容与迁移

- `/mcp` 路由保持不变，避免旧链接失效。
- 现有 `mcp_connections`、`mcp_tools`、`workflow_mcp_exposures` 和 `mcp_call_audit` 数据迁移保持向后兼容。
- 现有目录导入接口暂时保留，但不再作为 MCP 市场主数据源；后续单独下线。
- 菜单测试需要从“MCP 不在主导航”改为“MCP 连接位于插件市场和智能体之间”。
- 技能市场测试需要从“技能在插件市场之上”改为新菜单顺序。
- 不影响节点 Inspector 的 MCP 工具选择和 Workflow as MCP Tool。

## 13. 验收标准

### 13.1 导航

- 菜单显示“智能体”，不再显示“Agent”。
- 顺序为“模板市场、插件市场、MCP 连接、智能体、技能市场”。
- `/mcp` 页面标题为“MCP 连接”。

### 13.2 市场

- 市场列表支持搜索、来源、分类、认证和 transport 筛选。
- 已同步数据不依赖实时外部请求。
- 条目详情能展示版本、来源、认证要求和安全提示。
- 未知工具数量不伪造，显示“连接后查看工具”。

### 13.3 连接

- 无认证和 Bearer 远程 MCP 可以完成连接和工具发现。
- 连接失败不产生可用工具。
- 手动表单和 JSON 导入走同一流程。
- `stdio` 配置在浏览器端被明确拒绝。
- Dify 凭证 URL 不出现在 API 响应、日志和审计中。

### 13.4 兼容

- 现有 MCP Server 继续可测试、启停和调用。
- 工具 schema hash 继续保存并可检测变化。
- Workflow as MCP Tool 保持可用。
- 全量测试通过，相关结构测试同步更新。

## 14. 实施顺序

1. 菜单、路由和页面骨架。
2. 数据库迁移与市场 DTO。
3. 官方 Registry 适配、增量同步和精选 manifest。
4. 市场列表、详情和筛选。
5. 连接计划、统一连接流程和工具发现。
6. 手动表单、JSON 导入、Dify 和扣子模板。
7. 旧 MCP 页面组件拆分与兼容。
8. 测试、构建和视觉检查。

## 15. 关键取舍

- 市场数据先落库，不实时代理，保证速度和稳定性。
- P0 只做远程 MCP，避免 Web SaaS 执行本地包。
- Dify 凭证 URL 按密钥处理，而不是普通 endpoint。
- 市场安装和手动添加共用后端流程，避免形成两套连接语义。
- 市场采用技能市场的发现体验，但不照搬技能安装概念。
