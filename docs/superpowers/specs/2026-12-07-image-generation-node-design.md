# 图像生成节点设计

日期：2026-12-07

状态：已批准

## 1. 意图

在工作流设计器中新增“多模态”分类，并把“图像生成”作为该分类的第一个节点。

节点需要提供接近扣子图像生成节点的配置体验，同时复用当前项目已经保存的模型连接。用户已经确认，当前配置的模型同时支持图片生成和图片解析，因此本设计不新增供应商账号体系，也不要求用户再配置一套图片服务凭据。

目标用户是正在编排工作流的业务人员。他们应该能够：

1. 选择已有模型连接，并在需要时覆盖连接默认模型。
2. 用提示词、负向提示词、参考图生成一张或多张图片。
3. 配置比例、分辨率、质量、数量、水印和随机种子。
4. 把生成结果继续传给下游节点，或者通过受控文件地址预览与下载。

## 2. 现状与约束

- 项目现有 `llm` 节点负责文本生成和视觉理解，没有图片生成执行器。
- 模型连接已经保存 Base URL、默认模型和加密 API Key，并支持 `openai` 与 `custom` 两类兼容连接。
- 前端已经声明 `DesignerServices.uploadFile()`，并调用 `/api/files`，但服务端没有对应接口。
- 对象存储目前只有 `put()`、`get()`、`delete()`，没有公开 URL、签名 URL 或文件元数据表。
- 生成图片的 base64 可能很大，不能写入节点输出并持久化到运行记录。
- 工作区已有用户的 `.gitignore` 修改，实施时必须保留。

## 3. 目标

- 在“AI 能力”之后显示独立“多模态”分组。
- 新增 `image-generation` 内置节点，分类为“多模态”。
- 支持模型连接和模型覆盖。
- 支持提示词、负向提示词和变量引用。
- 支持上传本地参考图、填写图片 URL、引用上游图片。
- 支持比例或自定义尺寸、分辨率、质量、数量、水印和种子。
- 支持一次性生成最多 15 张图片。
- 参考图数量与生成数量合计最多 15 张。
- 生成结果写入对象存储，节点只输出稳定文件引用。
- 统一处理超时、取消、一次重试、HTTP 错误和供应商响应格式。
- 为文件上传和读取提供登录态保护，并限制文件类型、大小和所有权。
- 保持现有节点和工作流定义的向后兼容。

## 4. 非目标

- 第一版不实现图片编辑蒙版、局部重绘、放大、抠图和风格训练。
- 第一版不实现按供应商单独配置 Seedream、通义万相等专用参数面板。
- 第一版不把生成图片直接暴露为公开的永久 URL。
- 第一版不实现跨用户共享图片库或素材管理页面。
- 第一版不新增独立图片 API Key、独立模型连接类型或独立供应商配置。
- 第一版不保证所有自定义供应商都接受负向提示词、水印和种子；这些字段按兼容方式尽力传递。
- 第一版克隆包含本地上传参考图的模板时，不复制用户文件；克隆后的工作流需要重新上传参考图。

## 5. 反目标

- 不能把大段 base64 图片直接放进节点输出、运行记录或工作流定义。
- 不能让浏览器直接携带模型 API Key 调用供应商。
- 不能让文件名、对象 key 或 URL 绕过用户边界。
- 不能在鉴权、参数错误或内容审核失败时自动重试并产生重复费用。
- 不能把生成失败伪装成成功节点，导致下游继续消费空结果。
- 不能假设 `/api/files` 已经存在。

## 6. 方案选择

### A. 独立图像生成运行时能力

新增 `NodeRuntimeServices.images.generate()` 和 `ImageGenerationExecutor`。worker 复用模型连接、凭据和 Base URL，负责请求供应商、下载或解码图片、写入对象存储并返回文件引用。

优点：

- 与现有 `llm`、`knowledge`、`plugin` 等运行时能力边界一致。
- 可以统一参考图、数量、超时、重试、取消和错误归一化。
- 可以把 base64 和远程图片持久化，节点输出保持轻量。
- 前端可以做成扣子式的原生配置，而不是通用 HTTP 表单。

代价：

- 需要同时修改核心类型、能力执行器、worker 服务、文件服务和前端面板。

### B. 复用大模型节点

让模型在文本响应中返回图片 URL 或 base64，再由前端或下游解析。

该方案不能稳定表达参考图、数量、水印、比例等参数，输出格式也依赖提示词，正式图像生成节点不采用。

### C. 通用 HTTP 节点预设

只提供扣子式表单，最终拼成 HTTP 请求。

该方案仍需用户理解接口细节，且无法统一持久化、重试和错误处理，不采用。

已选择方案 A。

## 7. 前端体验

### 7.1 节点选择器

分组顺序调整为：

```text
AI 能力
多模态
业务逻辑
输入 & 输出
数据处理
知识
集成
```

“多模态”是普通节点分类，不复用 `AI_CAPABILITY_ENTRIES` 的别名机制。

节点展示信息：

```text
名称：图像生成
类型：image-generation
分类：多模态
图标：image
摘要：模型 · 比例 · 数量
```

### 7.2 Inspector 配置面板

面板沿用现有大模型节点和技能节点的紧凑分区样式，提供以下区域。

#### 模型

- 模型连接：必填下拉框，复用 `loadModelOptions()`。
- 模型覆盖：可选文本框，留空时使用连接默认模型。
- 帮助说明：仅填写供应商实际支持的图片模型 ID。

#### 提示词

- 正向提示词：必填，支持变量。
- 负向提示词：可选，支持变量。

#### 参考图

参考图以可增删列表呈现，每项支持：

- 上传图片。
- 直接输入图片 URL。
- 引用上游图片变量，例如 `{{ $node.n_llm.output.data[0].url }}`。
- 选择上游文件变量。

上传后显示缩略图、文件名和移除按钮。无论来源是什么，运行时都会归一化为图片字节或可读取文件引用。

#### 输出设置

- 尺寸模式：比例、自定义。
- 比例：`1:1`、`4:3`、`3:4`、`16:9`、`9:16`。
- 自定义尺寸：宽、高。
- 分辨率：`1K`、`2K`、`4K`。
- 质量：`auto`、`low`、`medium`、`high`。
- 生成数量：1 到 15。
- 水印：开关。
- 随机种子：可选整数，留空表示随机。

#### 高级设置

- 超时：默认 600 秒，范围 1 到 900 秒。
- 失败重试：0 或 1 次，默认 0 次。

#### 输出预览

当选中的图像生成节点已有运行记录时，配置面板显示成功输出的缩略图列表。图片使用受控 `/api/files/:id` 地址展示；失败时显示稳定错误码和错误信息。

### 7.3 校验

前端即时校验并展示字段错误：

- 模型连接必填。
- 正向提示词在变量解析后必须非空。
- 参考图数量不超过 15。
- 生成数量为 1 到 15 的整数。
- 参考图数量加生成数量不超过 15。
- 自定义宽度和高度为 64 到 8192 的整数，且为 16 的倍数。
- 种子为 0 到 2147483647 的整数。

执行器再次执行相同校验，不能只依赖前端。

## 8. 节点配置契约

```ts
interface ImageGenerationNodeConfig {
  modelConnectionId: string
  model: string
  prompt: string
  negativePrompt: string
  referenceImages: ImageGenerationReference[]
  sizeMode: 'ratio' | 'custom'
  aspectRatio: '1:1' | '4:3' | '3:4' | '16:9' | '9:16'
  width: number
  height: number
  resolution: '1K' | '2K' | '4K'
  quality: 'auto' | 'low' | 'medium' | 'high'
  count: number
  watermark: boolean
  seed: number | null
  timeoutMs: number
  retryCount: 0 | 1
}

interface ImageGenerationReference {
  id: string
  source: 'upload' | 'url' | 'variable'
  value: string
  name?: string
  mime?: string
  size?: number
  url?: string
}
```

默认配置：

```ts
{
  modelConnectionId: '',
  model: '',
  prompt: '',
  negativePrompt: '',
  referenceImages: [],
  sizeMode: 'ratio',
  aspectRatio: '1:1',
  width: 1024,
  height: 1024,
  resolution: '2K',
  quality: 'auto',
  count: 1,
  watermark: false,
  seed: null,
  timeoutMs: 600000,
  retryCount: 0,
}
```

模型覆盖必须存在，因为连接可能以文本模型作为默认模型，而图像节点需要使用同一连接下的图片模型 ID。

## 9. 输出契约

成功输出：

```ts
{
  data: Array<{
    id: string
    name: string
    mime: string
    size: number
    url: string
    width?: number
    height?: number
    revisedPrompt?: string
  }>,
  msg: 'success',
  isSuccess: true,
  errorBody: undefined,
  model: string,
  usage?: Record<string, unknown>,
}
```

节点失败时抛出 `NodeExecutionError`，由引擎标记节点失败。第一版不返回 `isSuccess: false` 后继续执行，避免下游把失败结果当成功消费。`errorBody` 字段保留在输出 Schema 中，为后续“允许软失败”配置留出兼容空间。

## 10. 运行时设计

### 10.1 核心端口

在 `NodeRuntimeServices` 增加：

```ts
images?: {
  generate(input: {
    connectionId: string
    model?: string
    prompt: string
    negativePrompt?: string
    referenceImages: unknown[]
    size: { mode: 'ratio' | 'custom'; aspectRatio?: string; width?: number; height?: number }
    resolution: '1K' | '2K' | '4K'
    quality: 'auto' | 'low' | 'medium' | 'high'
    count: number
    watermark: boolean
    seed?: number
    timeoutMs: number
    signal?: AbortSignal
  }): Promise<{
    images: Array<{
      id: string
      name: string
      mime: string
      size: number
      url: string
      width?: number
      height?: number
      revisedPrompt?: string
    }>
    model: string
    usage?: Record<string, unknown>
  }>
}
```

### 10.2 执行器

新增 `ImageGenerationExecutor`，注册类型为 `image-generation`。

执行步骤：

1. 解析节点配置变量。
2. 校验模型、提示词、数量、尺寸和种子。
3. 归一化参考图数组并检查总数。
4. 调用 `context.services.images.generate()`。
5. 返回统一 `data/msg/isSuccess/errorBody` 输出。
6. 将可重试错误交给执行器内部的一次重试策略；不可重试错误立即抛出。

执行器不直接访问数据库、对象存储或供应商密钥。

### 10.3 worker 图像服务

在 `apps/worker/src/runtime-services.ts` 或独立模块中实现图像服务：

1. 按 `connectionId` 查询当前用户已启用的模型连接。
2. 读取加密的 `model-api-key` 或环境变量兜底密钥。
3. 使用连接 Base URL 和调用时模型覆盖值。
4. 读取、校验和归一化参考图。
5. 请求图片接口。
6. 解析 URL、base64 或二进制响应。
7. 将图片写入对象存储并创建文件记录。
8. 返回持久化文件引用。

### 10.4 供应商兼容顺序

采用自动兼容模式，不为每个模型写专用分支。

#### 无参考图

首选 `POST {baseUrl}/images/generations`，JSON 请求。

标准字段：

```json
{
  "model": "实际模型",
  "prompt": "正向提示词",
  "n": 1,
  "size": "1024x1024",
  "quality": "auto",
  "response_format": "b64_json"
}
```

负向提示词会增加为独立的 `negative_prompt` 字段，并同时保留在可读请求描述中。水印、种子、比例和分辨率在 `custom` 连接下附带为兼容字段；OpenAI 连接只发送标准字段。

#### 有参考图

首选 `POST {baseUrl}/images/edits`，使用 multipart：

- `model`
- `prompt`
- `image` 或 `image[]`
- `n`
- `size`
- `quality`
- `response_format`
- 可选兼容字段

参考图先下载或读取为 Blob，再放入表单。

#### chat/completions 兜底

仅在图片接口返回 `404`、`405` 或 `415` 时尝试 `POST {baseUrl}/chat/completions`：

- 请求中带 `modalities: ["image", "text"]`。
- 解析 `choices[].message.images`、多模态 content part 中的 `image_url`，或 data URL。
- 如果模型只返回 Markdown 图片链接或 URL 文本，则提取第一个或多个公网图片 URL。

鉴权失败、参数错误、内容审核失败和限流不触发 chat 兜底，避免重复扣费。

### 10.5 尺寸映射

- `custom`：直接使用 `width x height`。
- `ratio`：根据比例和分辨率计算尺寸，宽高取 16 的倍数。
- 长边像素目标：`1K=1024`、`2K=2048`、`4K=4096`。
- 计算结果超过 8192 或供应商拒绝时保留原始配置并返回稳定错误，不静默改成其他比例。
- 对只接受固定尺寸的兼容供应商，允许后续在实现中增加模型能力表；第一版不硬编码具体型号。

## 11. 文件服务

### 11.1 数据模型

新增迁移 `packages/platform/src/db/migrations/0028_files.sql`：

```sql
create table if not exists files (
  id uuid primary key default uuidv7(),
  public_id text not null,
  user_id uuid not null references users(id),
  name text not null,
  mime text not null,
  size integer not null,
  storage_key text not null,
  source text not null default 'upload',
  created_at timestamptz not null default now(),
  constraint uq_files_user_public unique (user_id, public_id),
  constraint uq_files_storage_key unique (storage_key),
  constraint ck_files_source check (source in ('upload', 'generated'))
);
```

### 11.2 FileRepository

提供：

- `createFromBytes(input)`：写入对象存储并保存元数据。
- `getOwned(publicId)`：按当前用户读取文件和存储 key。
- `getByIds(publicIds)`：供 worker 在用户边界内批量读取参考图。

生成图片和上传图片都使用同一仓储，但 `source` 区分来源。

### 11.3 API

```text
POST /api/files
GET  /api/files/:id
```

上传接口：

- 仅接受 `image/png`、`image/jpeg`、`image/webp`、`image/gif`。
- 单文件最大 20 MB。
- 文件名为空时使用默认名。
- 返回 `id`、`name`、`mime`、`size`、`url`。
- `url` 固定为 `/api/files/{id}`。

读取接口：

- 必须登录。
- 只能读取当前用户拥有的文件。
- 返回正确 `Content-Type`、`Content-Length` 和 inline `Content-Disposition`。
- 设置 `Cache-Control: private, max-age=3600`。
- 对象不存在或不属于当前用户时统一返回 404。

### 11.4 网络与内容限制

- 远程参考图和供应商返回的图片 URL 都必须经过 `assertPublicNetworkHost()`。
- 禁止 `file:`、`data:` 以外的非 HTTP 协议作为远程地址。
- data URL 只接受图片 MIME，并限制解码后 20 MB。
- 远程参考图下载限制 20 MB，超限中止。
- 供应商直接返回的生成图片限制 50 MB，以容纳高分辨率 PNG；超过限制中止并返回明确错误。
- 下载后根据响应头和图片魔数校验 MIME，不能只信任扩展名。
- 重定向最多 3 次，每次重定向都重新校验目标主机。
- 生成结果优先使用 `b64_json`；如果供应商只返回 URL，worker 下载后持久化。
- 任何图片都不以外链形式写进最终节点输出，避免链接过期和跨用户泄露。

## 12. 超时、取消和重试

- 每个请求使用 `AbortSignal.any([context.signal, AbortSignal.timeout(timeoutMs)])`。
- 用户取消运行时抛出 `IMAGE_GENERATION_CANCELLED`。
- 超时抛出 `IMAGE_GENERATION_TIMEOUT`，`retryable=true`。
- 仅以下情况允许一次重试：
  - 网络连接失败。
  - HTTP 429。
  - HTTP 5xx。
  - 图片下载临时失败。
- `retryCount` 最大为 1。
- 参数错误、鉴权失败、内容审核、文件类型错误和输出格式不可识别不重试。
- 重试之间的等待为 1000 ms，并响应取消信号。
- 引擎已有通用 `retry` 配置，但不会区分 `NodeExecutionError.retryable`。图像节点固定写入 `retry.maxAttempts = 1`，由图像服务和执行器根据 `retryCount` 只重试可重试错误，避免鉴权、参数或内容审核错误被引擎盲目重复执行。

## 13. 错误归一化

稳定错误码至少包括：

```text
IMAGE_MODEL_REQUIRED
IMAGE_PROMPT_REQUIRED
IMAGE_REFERENCE_LIMIT
IMAGE_OUTPUT_LIMIT
IMAGE_SIZE_INVALID
IMAGE_SEED_INVALID
IMAGE_CONNECTION_NOT_FOUND
IMAGE_CREDENTIAL_MISSING
IMAGE_PROVIDER_NOT_SUPPORTED
IMAGE_REQUEST_FAILED
IMAGE_RATE_LIMITED
IMAGE_TIMEOUT
IMAGE_CANCELLED
IMAGE_RESPONSE_INVALID
IMAGE_PARTIAL_RESULT
IMAGE_DOWNLOAD_FAILED
IMAGE_FILE_TOO_LARGE
IMAGE_FILE_TYPE_UNSUPPORTED
FILE_NOT_FOUND
```

错误信息面向用户说明可操作原因，不包含 API Key、完整供应商响应或内部堆栈。

## 14. 文件与模块影响

预计修改或新增：

```text
apps/web/src/shared/nodes.ts
apps/web/src/shared/types.ts
apps/web/src/workflow/palette/NodePicker.vue
apps/web/src/workflow/palette/nodeCategories.ts
apps/web/src/workflow/inspector/InspectorPanel.vue
apps/web/src/workflow/canvas/GenericNodeCard.vue
apps/web/src/workflow/forms/ImageGenerationNodePanel.vue
apps/web/src/components/NodeGlyph.vue
apps/web/src/pages/EditorPage.vue

packages/core/src/types.ts
packages/capabilities/src/index.ts
packages/capabilities/src/image-generation.ts

packages/platform/src/db/migrations/0028_files.sql
packages/platform/src/db/repositories/file-repository.ts
packages/platform/src/storage/object-storage.ts
packages/platform/src/index.ts

apps/worker/src/runtime-services.ts
apps/worker/src/image-generation-service.ts
apps/server/src/main.ts
```

如果实现时发现文件读取、MIME 检测或图像服务适合同一模块复用，可以拆分辅助文件，但不得扩大节点权限边界。

## 15. 测试策略

### 单元测试

- 节点 Manifest 分类、默认值、输出字段。
- 节点选择器顺序和“AI 能力”后出现“多模态”。
- 图像节点配置归一化和前端校验。
- 图像生成执行器：
  - 无参考图请求 `/images/generations`。
  - 有参考图请求 `/images/edits`。
  - 15 张限制。
  - chat 兜底仅在指定状态码触发。
  - base64 输出转文件引用。
  - 取消、超时和重试。
  - 错误码归一化。
- 文件仓储：
  - 用户隔离。
  - 文件类型与大小校验。
  - 对象 key 安全。
- 图片地址安全检查：
  - 回环、私网、IPv6 和域名解析结果。
  - 重定向目标。

### 服务端测试

- `POST /api/files` 上传成功和非法类型。
- `GET /api/files/:id` 所有者读取。
- 其他用户读取时返回 404。
- 文件名 encoding 修复。

### 前端测试

- Inspector 渲染模型、提示词、参考图、比例、分辨率、数量和高级设置。
- 图片输出预览存在。
- 移动视口下字段和缩略图不重叠。

### 集成与构建

```text
pnpm test
pnpm typecheck
pnpm build
```

如果仓库脚本名称不同，使用根 `package.json` 中现有等价命令。

## 16. 端到端验收

1. 打开工作流编辑器，节点选择器显示“AI 能力”。
2. “AI 能力”后显示“多模态”，组内第一个节点为“图像生成”。
3. 添加节点后，Inspector 显示模型连接和模型覆盖。
4. 填写提示词、选择比例、分辨率、数量和水印后，配置保存到工作流草稿。
5. 上传参考图后显示缩略图，刷新页面后文件引用仍可读取。
6. 参考图数量加生成数量超过 15 时，前后端都拒绝执行。
7. 使用有效模型连接执行，输出包含持久化图片 URL。
8. 运行记录不包含 base64 大字符串。
9. 下游节点可以引用 `data[0].url`。
10. 取消运行后节点显示取消错误，不继续重试。
11. 桌面和移动视口下配置面板无横向溢出、字段重叠或按钮遮挡。

## 17. 多图结果语义

生成数量大于 1 时采用整批成功语义：

- 供应商返回图片数量少于请求数量时，节点失败并返回 `IMAGE_PARTIAL_RESULT`。
- 任意一张图片下载、MIME 校验或对象存储写入失败时，节点整体失败。
- 节点失败时尽力删除本次已经写入的生成文件，避免形成不可引用的孤儿文件。
- 重试时重新请求整批图片，不为失败子项做差异补发。
- 成功输出的 `data.length` 必须等于配置的生成数量。

这样可以避免下游把不完整批次误当成完整结果，也避免跨供应商实现复杂且不一致的补图逻辑。

## 18. 构建者审查后的定案

以下事项经过构建视角审查，由本设计直接定案：

### 模型连接范围

模型连接下拉继续展示当前用户所有已启用连接，不根据模型名称猜测图片能力。运行时不支持 `anthropic` 或 `azure-openai` 专用适配时返回 `IMAGE_PROVIDER_NOT_SUPPORTED`，并提示改用 `openai` 或 `custom` 兼容连接。

### 文件大小

用户上传参考图限制为 20 MB；供应商直接返回的生成图片限制为 50 MB。两个限制分开，避免 4K PNG 因上传限制被误拒绝。

### 重试归属

节点配置仍使用面向用户的 `retryCount`。执行器把 `retry.maxAttempts` 固定为 1，防止引擎不区分错误类型地重复调用；图像适配层根据 `retryCount` 和 `retryable` 自主重试。

### 模板克隆

第一版不为模板克隆复制上传文件。克隆后的图像节点保留文件引用，但读取时仍受当前用户所有权约束；用户需要重新上传本地参考图。后续若模板市场需要携带媒体资产，应单独设计资产克隆与引用复制。

## 19. 实施顺序

1. 先补核心端口、Manifest、配置归一化和文件数据模型。
2. 实现文件仓储、上传和读取 API。
3. 实现 worker 图像服务和 `ImageGenerationExecutor`。
4. 实现前端节点分类、配置面板、参考图上传和输出预览。
5. 补单元、服务端、前端和类型测试。
6. 启动本地服务，用浏览器验证桌面和移动布局，再执行完整构建。

## 20. 留给实施者的决定

- 根据实际模型连接返回结果，调整可选兼容字段和固定尺寸映射。
- 选择图片魔数检测的本地轻量实现或现有依赖方案。
- 选择输出预览的缩略图尺寸和裁切方式，但不得造成 Inspector 横向溢出。
- 如果仓库已有通用文件服务命名，可以复用该命名，但接口契约和安全边界保持不变。
