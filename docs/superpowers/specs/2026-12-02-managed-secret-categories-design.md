# 密钥管理分类设计

## 目标

在系统设置的“密钥管理”中增加 `MCP` 与 `ENV` 两个分类。现有 MCP 密钥继续用于 MCP 连接；ENV 密钥保存服务端运行时环境变量，首个用途是提供技能导入所需的 GitHub Token。

## 方案

- 继续复用 `credentials` 表和 AES-256-GCM 加密能力，不新增明文存储。
- MCP 密钥保持 `metadata.type=mcp-auth`，兼容现有三条数据和绑定关系。
- ENV 密钥使用 `metadata.type=env-secret`、`metadata.category=env` 和 `metadata.envKey`。
- 列表、编辑回显、更新和删除接口统一覆盖两类密钥。
- ENV 变量名必须匹配 `^[A-Z_][A-Z0-9_]*$`，同一用户内不可重复。
- GitHub 技能导入按 `GITHUB_TOKEN`、`GH_TOKEN`、进程环境变量的顺序读取。
- 新增密钥时使用当前分类；编辑时分类不可变。
- MCP 连接选择器和手工添加弹窗只展示 MCP 分类，避免 ENV 密钥被误绑定。

## 数据

- GitHub Classic Token：名称“GitHub Classic Token”，变量名 `GITHUB_TOKEN`。
- GitHub Fine-grained Token：名称“GitHub Fine-grained Token”，变量名 `GH_TOKEN`。
- 两个 Token 均写入 ENV 分类，回复和日志不展示原文。

## 非目标

- 不把任意数据库环境变量直接注入所有进程。
- 不允许 ENV 密钥绑定到 MCP 连接。
- 不改变现有 MCP 密钥的认证方式和绑定关系。
- 不把明文密钥批量返回给前端。

## 验收

- 密钥管理可在 MCP 和 ENV 之间切换，并显示各分类数量。
- 现有 MCP 密钥仍可编辑、回显和删除。
- ENV 密钥可新增、编辑、回显、删除，并校验变量名及重复。
- GitHub 技能预览和更新检查优先使用密钥管理中的 ENV Token。
- 两个 GitHub Token 出现在 ENV 分类中，`.env` 不含 GitHub Token。
- 相关单元测试、结构测试、类型检查、构建和 UI 冒烟检查通过。
