# 用户登录与用户管理设计

## 目标

为 AI Reflow 增加最小完整的账号体系：用户必须登录后才能使用系统；管理员可以创建用户、查看用户并启停账号；每个用户的数据相互隔离。

## 产品范围

- 登录使用用户名和密码。
- 用户字段固定为：用户名、工号、密码、角色、状态。
- 密码默认值为 `123456`，长度为 6 至 16 位。
- 角色只有 `admin` 和 `member`。系统只保留一个管理员，新增用户固定为成员且角色不可修改。
- 状态使用整数 `1` 表示启用、`0` 表示停用。
- 管理员可以切换其他用户状态；不能停用自己。
- Google 登录、GitHub 登录和“立即注册”只展示禁用入口，不实现真实流程。

## 数据模型

现有 `workspaces` 表在迁移中重命名为 `users`，成为唯一的账号与数据归属表。现有业务表上的 `workspace_id` 统一重命名为 `user_id`，继续作为数据隔离键。

`users` 字段：

- `id uuid primary key`
- `username text not null`，忽略大小写唯一
- `user_no text not null`，唯一
- `password text not null`，保存 scrypt 哈希
- `role text not null`，值为 `admin` 或 `member`
- `status smallint not null`，值为 `0` 或 `1`
- `settings jsonb not null default '{}'`
- `created_at timestamptz`
- `updated_at timestamptz`
- `deleted_at timestamptz`

现有 demo 数据归初始管理员：

- 用户名：`admin`
- 工号：`ADMIN001`
- 初始密码：`123456`

数据库通过部分唯一索引保证最多一个 `admin`。

## 登录态

- 使用 HMAC-SHA256 签名的 HttpOnly Cookie，名为 `reflow_session`。
- Cookie 保存用户 ID、角色和过期时间，不保存密码。
- 每次 API 请求都重新读取用户状态；状态为 `0` 时立即拒绝请求。
- 退出登录通过清除 Cookie 完成。
- 不新增 session 表，保持账号数据结构尽量精简。

## API

公开接口：

- `POST /api/auth/login`
- `GET /api/health`

登录后接口：

- `GET /api/auth/me`
- `POST /api/auth/logout`

管理员接口：

- `GET /api/users`
- `POST /api/users`
- `PATCH /api/users/:id/status`

其余 `/api` 接口全部要求有效登录态，并按当前用户的 `id` 作为 `user_id` 读取和写入数据。

## 页面

- `/login`：用户名、密码、登录按钮；Google、GitHub 与“立即注册”为禁用占位。
- `/users`：仅管理员可见；表格列为用户名、工号、角色、状态、创建时间；状态使用 `@ai-reflow/ui` 的 shadcn-vue `Switch`。
- 新增用户弹窗：用户名、工号、密码（默认 `123456`）、角色（禁用，固定成员）、状态。
- 侧边栏底部展示当前用户名和角色，并提供退出入口。

## 非目标

- 不实现 OAuth、注册、找回密码、修改密码、删除用户。
- 不实现多管理员或角色编辑。
- 不修改现有业务页面的视觉风格。

## 关键约束

- 状态只允许 `0` 和 `1`，前端和后端都校验。
- 密码只以 scrypt 哈希保存，接口从不返回密码。
- 新增用户接口忽略或拒绝 `admin` 角色。
- 所有跨用户读取必须返回 404，避免暴露资源存在性。
- Worker 需要按任务所属的 `user_id` 创建运行时，不能继续固定使用默认用户。
