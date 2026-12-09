# 图像生成节点实施计划

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 在“AI 能力”之后新增“多模态”分类，并交付可运行、可测试的“图像生成”节点。

**Architecture:** 新增独立的 `image-generation` 能力执行器、worker 图像服务、通用文件仓储与 `/api/files` 登录态接口；前端复用现有模型连接，提供原生 Inspector 配置、参考图上传和运行结果预览。

**Tech Stack:** TypeScript、Vue 3、NestJS、postgres.js、Node.js test runner、tsx、pnpm。

**Spec:** `docs/superpowers/specs/2026-12-07-image-generation-node-design.md`

## Global Constraints

- 节点类型固定为 `image-generation`，分类固定为 `多模态`。
- 节点选择器顺序为 `AI 能力`、`多模态`、`流程`、`输入输出`、`数据`、`知识`、`集成`。
- 参考图数量与生成数量合计最多 15；生成数量单独限制为 1 到 15。
- 用户上传参考图和远程参考图限制 20 MB；供应商返回图片限制 50 MB。
- 输出只保存 `/api/files/:id` 引用，不得保存 base64。
- 多图采用整批成功语义；缺图或任一持久化失败时清理本次已写文件并令节点失败。
- 引擎重试固定为 `retry.maxAttempts = 1`；图像执行器按 `retryCount` 最多自主重试一次。
- 仅网络失败、429、5xx、超时和临时下载失败可重试。
- 运行时仅支持 `openai`、`custom` 连接；其他 provider 返回 `IMAGE_PROVIDER_NOT_SUPPORTED`。
- 远程地址必须经过 `assertPublicNetworkHost()`，每次重定向重新校验。
- 保留工作区现有 `.gitignore` 修改，不回退任何用户已有改动。

## Review Focus

- 参考图引用解析后为空、为对象、为 `/api/files/:id`、为远程 URL 或 data URL 时，都必须得到明确的成功结果或稳定错误。
- 供应商响应数量不足、图片下载失败、MIME 不合法或存储中途失败时，不得留下“成功但缺图”的节点输出。
- 生成数量或参考图数量为小数、负数、字符串、0、15、16 时，前后端边界必须一致。
- 自定义宽高不是 16 的倍数、超出 64 到 8192、随机种子越界时，必须在发起供应商请求前拒绝。
- 取消、超时、429、5xx 与鉴权失败的重试结果必须区分，不能让不可重试错误重复扣费。

---

### Task 1: 核心契约、临时文件校验与文件仓储

**Files:**
- Create: `packages/platform/src/storage/image-file.ts`
- Create: `packages/platform/src/db/repositories/file-repository.ts`
- Create: `packages/platform/src/db/migrations/0028_files.sql`
- Modify: `packages/platform/src/index.ts`
- Modify: `packages/core/src/types.ts`
- Test: `test/platform/storage/image-file.test.ts`
- Test: `test/platform/db/repositories/file-repository.test.ts`

**Interfaces:**
- Produces: `detectImageMime(bytes: Uint8Array): 'image/png' | 'image/jpeg' | 'image/webp' | 'image/gif' | null`
- Produces: `assertImageBytes(input: { bytes: Uint8Array; mime?: string; maxBytes: number }): { mime: ImageMime; size: number }`
- Produces: `FileRepository.createFromBytes(input: { name: string; mime: string; bytes: Uint8Array; source: 'upload' | 'generated'; maxBytes?: number }): Promise<FileReference>`
- Produces: `FileRepository.getOwned(publicId: string): Promise<{ id; name; mime; size; url; bytes: Buffer }>`
- Produces: `FileRepository.getByIds(publicIds: string[]): Promise<FileRecord[]>`
- Produces: `FileRepository.removeOwned(publicId: string): Promise<void>`
- Produces: `NodeRuntimeServices.images` with the exact input/output from the spec section 10.1.

- [ ] **Step 1: Write failing image byte tests**

Test PNG/JPEG/WebP/GIF magic detection, MIME mismatch rejection, unsupported bytes, and size overflow. Assert the exact stable code `IMAGE_FILE_TYPE_UNSUPPORTED` or `IMAGE_FILE_TOO_LARGE`.

- [ ] **Step 2: Run the image byte tests and verify RED**

Run: `pnpm --filter @ai-reflow/platform test -- --test-name-pattern="image file"`

Expected: FAIL because `storage/image-file.ts` does not exist.

- [ ] **Step 3: Implement image byte validation**

Create `image-file.ts` with magic-byte detection and `assertImageBytes`; canonical MIME always comes from bytes, not the declared header.

- [ ] **Step 4: Write failing file repository tests**

Use a fake postgres tag and in-memory storage. Assert generated and uploaded files get `/api/files/{publicId}`, two user-scoped repositories cannot read each other's file, invalid image bytes are rejected before insert, and `removeOwned` deletes both metadata and object.

- [ ] **Step 5: Run repository tests and verify RED**

Run: `pnpm --filter @ai-reflow/platform test -- --test-name-pattern="file repository"`

Expected: FAIL because `FileRepository` does not exist.

- [ ] **Step 6: Implement migration and repository**

Add the `files` table exactly as specified. Generate `publicId('file')` and storage key `files/{userId}/{publicId}`, insert metadata only after storage succeeds, and delete the stored object if metadata insertion fails.

- [ ] **Step 7: Add core image runtime types**

Extend `NodeRuntimeServices` with optional `images.generate()` using the spec's types. Export the new platform modules from `packages/platform/src/index.ts`.

- [ ] **Step 8: Verify Task 1**

Run: `pnpm --filter @ai-reflow/platform test`

Expected: all platform tests pass.

### Task 2: 文件上传与受控读取 API

**Files:**
- Create: `apps/server/src/file-api.ts`
- Modify: `apps/server/src/main.ts`
- Test: `test/server/file-api.test.ts`

**Interfaces:**
- Consumes: `FileRepository` and `normalizeFilenameEncoding`.
- Produces: `uploadImageFile(input: { file?: MultipartFile; repository: FileRepository }): Promise<FileReference>`
- Produces: `fileResponseHeaders(file: { name; mime; size }): Record<string, string>`
- Produces routes `POST /api/files` and `GET /api/files/:id`.

- [ ] **Step 1: Write failing upload/read helper tests**

Assert a missing multipart file returns `FILE_REQUIRED`, a 20 MB upload reaches repository with `source: 'upload'`, uploads use repaired UTF-8 filenames, and response headers include inline disposition, no-sniff and `Cache-Control: private, max-age=3600`.

- [ ] **Step 2: Run the tests and verify RED**

Run: `pnpm --filter @ai-reflow/server test -- --test-name-pattern="file api"`

Expected: FAIL because `file-api.ts` does not exist.

- [ ] **Step 3: Implement file API helpers**

Validate the multipart file, call `FileRepository`, and build secure binary response headers. Cross-user and missing files stay a uniform 404 from `FileRepository`.

- [ ] **Step 4: Wire the controller routes**

Add a `POST files` route with a 20 MB `FileInterceptor`, and a `GET files/:id` route that streams `getOwned()` bytes with the helper headers.

- [ ] **Step 5: Verify Task 2**

Run: `pnpm --filter @ai-reflow/server test`

Expected: all server tests pass.

### Task 3: 图像生成执行器

**Files:**
- Create: `packages/capabilities/src/image-generation.ts`
- Modify: `packages/capabilities/src/index.ts`
- Test: `test/capabilities/image-generation-executor.test.ts`

**Interfaces:**
- Consumes: `context.services.images.generate()` from Task 1.
- Produces: `ImageGenerationExecutor` with `type = 'image-generation'`.
- Produces output `{ data, msg: 'success', isSuccess: true, errorBody: undefined, model, usage? }`.

- [ ] **Step 1: Write failing executor tests**

Cover no-reference execution, mixed reference objects, variable resolution, a valid 15-image request, rejection of 16 outputs or references plus outputs over 15, custom size/seed validation, missing provider, success passthrough, and one retry only when `retryable` is true.

- [ ] **Step 2: Run the tests and verify RED**

Run: `pnpm --filter @ai-reflow/capabilities test -- --test-name-pattern="image generation executor"`

Expected: FAIL because the executor is not registered.

- [ ] **Step 3: Implement normalization and validation**

Resolve config variables, normalize all defaults, enforce the spec's limits before calling the service, and throw `NodeExecutionError` with the exact stable codes.

- [ ] **Step 4: Implement retry and output**

Call `images.generate()` with the normalized input. Retry once after 1000 ms only for `NodeExecutionError.retryable`; respect `context.signal`. Return the exact batch output shape.

- [ ] **Step 5: Register the executor**

Add `new ImageGenerationExecutor()` to `createCapabilityRegistry()` and export the module from `packages/capabilities/src/index.ts`.

- [ ] **Step 6: Verify Task 3**

Run: `pnpm --filter @ai-reflow/capabilities test`

Expected: all capability tests pass.

### Task 4: Worker 图像服务与供应商适配

**Files:**
- Create: `apps/worker/src/image-generation-service.ts`
- Modify: `apps/worker/src/runtime-services.ts`
- Test: `test/worker/image-generation-service.test.ts`

**Interfaces:**
- Produces: `createImageGenerationService(input: { sql; userId; storage?; fetchImpl? }): NodeRuntimeServices['images']`
- Consumes: `FileRepository`, `assertImageBytes`, `assertPublicNetworkHost`, model connection query and `readModelApiKey`.

- [ ] **Step 1: Write failing route-selection tests**

With a fake model connection and fake fetch, assert no references use `POST /images/generations`, references use multipart `POST /images/edits`, and 404/405/415 use `POST /chat/completions`.

- [ ] **Step 2: Run route tests and verify RED**

Run: `pnpm --filter @ai-reflow/worker test -- --test-name-pattern="image generation service"`

Expected: FAIL because the service does not exist.

- [ ] **Step 3: Implement model resolution and reference normalization**

Read the current user's enabled connection, resolve the API key, support only openai/custom, and normalize upload refs, local file refs, public URLs and image data URLs under the 20 MB limit.

- [ ] **Step 4: Implement provider requests and response parsing**

Map ratio/custom sizes, send the compatible fields, parse `b64_json`, URL, binary and chat image responses, and persist every image through `FileRepository`.

- [ ] **Step 5: Implement batch failure and cleanup**

Reject count mismatches as `IMAGE_PARTIAL_RESULT`; if any persist fails, delete all files created by this attempt and rethrow. Do not return upstream URLs.

- [ ] **Step 6: Implement network, MIME and redirect protections**

Validate every remote host, revalidate each of at most three redirects, abort bodies over limit, and detect MIME from bytes. Map 429/5xx/network/timeout/download failures to retryable stable errors.

- [ ] **Step 7: Wire worker services**

Create one image service in `createRuntimeServices()` using the existing user context and assign it to `services.images`.

- [ ] **Step 8: Verify Task 4**

Run: `pnpm --filter @ai-reflow/worker test`

Expected: all worker tests pass.

### Task 5: 前端节点注册、分类与配置契约

**Files:**
- Create: `apps/web/src/workflow/forms/imageGenerationNodeConfig.ts`
- Modify: `apps/web/src/shared/nodes.ts`
- Modify: `apps/web/src/workflow/palette/NodePicker.vue`
- Modify: `apps/web/src/workflow/canvas/GenericNodeCard.vue`
- Modify: `apps/web/src/components/NodeGlyph.vue`
- Test: `test/web/image-generation-node-config.test.ts`
- Test: `test/web/image-generation-node-palette.test.ts`

**Interfaces:**
- Produces: `ImageGenerationNodeConfig`
- Produces: `normalizeImageGenerationNodeConfig(value): ImageGenerationNodeConfig`
- Produces: `validateImageGenerationNodeConfig(value): Record<string, string>`
- Produces: manifest `image-generation`, category `多模态`, icon `image`, summary `模型 · 比例 · 数量`.

- [ ] **Step 1: Write failing config tests**

Assert all defaults, stable normalization, string/float/negative count rejection, 15 acceptance, 16 rejection, 16 px alignment, seed range and timeout/retry bounds.

- [ ] **Step 2: Write failing palette tests**

Assert `AI 能力` remains first, `多模态` is second and contains `image-generation` first, and the manifest defaults/output fields match the spec.

- [ ] **Step 3: Run web tests and verify RED**

Run: `pnpm exec tsx --test --test-reporter spec test/web/image-generation-node-config.test.ts test/web/image-generation-node-palette.test.ts`

Expected: FAIL because the config module and node do not exist.

- [ ] **Step 4: Implement config normalization and validation**

Return field-keyed user-facing Chinese errors; keep counts and dimensions as numbers and seed as `number | null`.

- [ ] **Step 5: Register the manifest and palette group**

Insert `多模态` immediately after the AI bucket in `categoryOrder`, add label `多模态`, register `image-generation`, add the image glyph, and add the canvas summary.

- [ ] **Step 6: Verify Task 5**

Run: `pnpm exec tsx --test --test-reporter spec test/web/image-generation-node-config.test.ts test/web/image-generation-node-palette.test.ts`

Expected: PASS.

### Task 6: Inspector 图像生成面板

**Files:**
- Create: `apps/web/src/workflow/forms/ImageGenerationNodePanel.vue`
- Modify: `apps/web/src/workflow/inspector/InspectorPanel.vue`
- Test: `test/web/image-generation-node-panel.test.ts`

**Interfaces:**
- Consumes: normalized config and validation from Task 5.
- Consumes: `services.loadModelOptions()`, `services.uploadFile()`, workflow variable groups and `nodeRun`.
- Produces config updates through `update-config` and `flush`.

- [ ] **Step 1: Write failing panel wiring tests**

Assert Inspector renders the panel, passes `nodeRun`, labels the section `图像生成配置`, and the panel includes model, prompt, negative prompt, reference list, ratio/custom size, resolution, quality, count, watermark, seed, timeout, retry and output image preview.

- [ ] **Step 2: Run panel tests and verify RED**

Run: `pnpm exec tsx --test --test-reporter spec test/web/image-generation-node-panel.test.ts`

Expected: FAIL because the panel is not wired.

- [ ] **Step 3: Implement model and prompt sections**

Load model options once, allow an optional model override, and use `RichTextField` for prompt/negative prompt with workflow variables.

- [ ] **Step 4: Implement reference images**

Support upload, URL/variable entry, thumbnail, remove and add actions. Enforce image type and 20 MB client-side. Store stable file references without base64.

- [ ] **Step 5: Implement output and advanced settings**

Use segmented controls for size mode, ratio, resolution and quality; numeric inputs for width, height, count and seed; switches for watermark; second-based timeout and retry controls.

- [ ] **Step 6: Implement output preview**

Read successful `nodeRun.output.data`, render protected image URLs in a two-column responsive grid, and keep the panel free of horizontal overflow.

- [ ] **Step 7: Verify Task 6**

Run: `pnpm exec tsx --test --test-reporter spec test/web/image-generation-node-panel.test.ts`

Expected: PASS.

### Task 7: 全量验证与浏览器验收

**Files:**
- Verify only.

- [ ] **Step 1: Run all Node tests**

Run: `pnpm test`

Expected: exit code 0 and zero failures.

- [ ] **Step 2: Run type checks**

Run: `pnpm typecheck && pnpm typecheck:server && pnpm typecheck:worker`

Expected: all commands exit 0.

- [ ] **Step 3: Run production build**

Run: `pnpm build`

Expected: exit code 0.

- [ ] **Step 4: Start the app and verify in a real browser**

Start `pnpm dev`, log in with the existing local account, add an image node, and verify the palette order, Inspector fields, reference upload, output preview, and no overlap at desktop and mobile widths.

Expected: `多模态` appears directly after `AI 能力`; image generation is first in the group; panels scroll without horizontal overflow.

- [ ] **Step 5: Verify persistence and runtime output**

Use the configured image-capable model to run one image. Confirm the output contains `/api/files/...`, the image renders, and run JSON contains no base64 payload.

Expected: node succeeds and downstream can reference `data[0].url`.
