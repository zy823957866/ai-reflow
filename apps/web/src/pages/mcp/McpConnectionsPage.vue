<template>
  <PageHeaderActions>
    <Button @click="manualOpen = true">
      <Plus :size="14" />
      手动添加 MCP
    </Button>
  </PageHeaderActions>

  <main class="flex min-h-[calc(100vh-62px)] flex-col bg-canvas">
    <section class="sticky top-0 z-10 border-b border-line bg-canvas/95 px-6 pb-3 pt-5 backdrop-blur max-md:px-4">
      <nav
        class="-mx-1 flex min-w-0 items-center gap-1 overflow-x-auto px-1 pb-1"
        aria-label="MCP 连接筛选"
      >
        <Button
          v-for="tab in statusTabs"
          :key="tab.value"
          variant="unstyled"
          type="button"
          class="h-8 shrink-0 rounded-[6px] border-0 px-3 text-[13px] transition-colors"
          :class="statusFilter === tab.value
            ? 'bg-[var(--surface-3)] font-650 text-ink'
            : 'bg-transparent text-muted hover:bg-[var(--surface-2)] hover:text-ink'"
          @click="statusFilter = tab.value"
        >
          {{ tab.label }}
          <span class="ml-1 text-[11px] font-normal text-subtle">{{ tab.count }}</span>
        </Button>
      </nav>

      <div class="mt-2 flex flex-wrap items-center justify-between gap-3">
        <div class="control-shell flex h-9 w-[300px] max-w-full items-center gap-2 rounded-[7px] border border-line bg-surface px-2.5">
          <Search :size="14" class="shrink-0 text-subtle" />
          <Input
            v-model="search"
            class="h-full min-w-0 flex-1 border-0 bg-transparent p-0 text-[12px] shadow-none"
            placeholder="搜索名称、slug 或地址"
            aria-label="搜索 MCP 连接"
          />
          <Button
            v-if="search"
            variant="ghost"
            size="icon-sm"
            type="button"
            class="!h-6 !w-6"
            title="清除搜索"
            aria-label="清除搜索"
            @click="search = ''"
          >
            <X :size="12" />
          </Button>
        </div>

        <div class="flex flex-wrap items-center gap-2">
          <Button
            variant="ghost"
            size="icon-sm"
            class="!h-8 !w-8 text-subtle"
            :disabled="loading"
            title="刷新连接"
            aria-label="刷新连接"
            @click="loadPage"
          >
            <RefreshCw :size="13" :class="loading ? 'animate-spin' : ''" />
          </Button>
        </div>
      </div>
    </section>

    <section class="min-h-0 flex-1 px-6 py-5 max-md:px-4">
      <div
        v-if="loading && !servers.length"
        class="flex min-h-[360px] flex-col items-center justify-center gap-2 text-[12px] text-subtle"
      >
        <LoaderCircle :size="22" class="animate-spin text-primary" />
        正在读取 MCP 连接
      </div>

      <div
        v-else-if="!servers.length"
        class="surface flex min-h-[320px] flex-col items-center justify-center gap-2 text-[12px] text-subtle"
      >
        <Plug :size="23" />
        <strong class="text-[13px] text-ink">还没有 MCP 连接</strong>
        <span>添加一个远程 MCP Server 后，工具会在这里出现。</span>
        <Button variant="outline" size="sm" class="mt-1" @click="manualOpen = true">
          <Plus :size="13" />
          手动添加 MCP
        </Button>
      </div>

      <div
        v-else-if="!filteredServers.length"
        class="surface flex min-h-[320px] flex-col items-center justify-center gap-2 text-[12px] text-subtle"
      >
        <SearchX :size="23" />
        <strong class="text-[12px] text-ink">没有匹配的连接</strong>
        <span>调整搜索或状态筛选后重试。</span>
        <Button variant="outline" size="sm" class="mt-1" @click="clearFilters">
          清除筛选
        </Button>
      </div>

      <div
        v-else
        class="grid grid-cols-[repeat(auto-fill,minmax(340px,1fr))] items-stretch gap-4 max-xl:grid-cols-[repeat(auto-fill,minmax(300px,1fr))] max-sm:grid-cols-1"
      >
        <McpConnectionCard
          v-for="server in filteredServers"
          :key="server.id"
          :server="server"
          @detail="openDetail"
          @toggle="toggleServer"
          @remove="askDelete"
        />
      </div>
    </section>
  </main>

  <Drawer
    :open="detailOpen"
    direction="right"
    :should-scale-background="false"
    @update:open="setDetailOpen"
  >
    <DrawerContent class="w-[min(1080px,100vw)] gap-0 p-0">
      <header class="flex min-h-[76px] items-center justify-between gap-4 border-b border-line px-5">
        <div class="flex min-w-0 items-center gap-3">
          <span class="flex h-10 w-10 shrink-0 items-center justify-center rounded-[8px] bg-primary-soft text-primary">
            <Plug :size="18" />
          </span>
          <div class="min-w-0">
            <DrawerTitle class="truncate text-[17px] font-700 text-ink">
              {{ selectedServer?.name || 'MCP 连接' }}
            </DrawerTitle>
            <DrawerDescription class="mt-1 block truncate font-mono text-[12px] text-subtle">
              {{ selectedEndpoint }} · {{ selectedServer?.slug }}
            </DrawerDescription>
          </div>
        </div>
        <div class="flex shrink-0 items-center gap-1.5">
          <DrawerClose as-child>
            <Button
              variant="ghost"
              size="icon-sm"
              class="!h-8 !w-8"
              title="关闭详情"
              aria-label="关闭详情"
            >
              <X :size="15" />
            </Button>
          </DrawerClose>
        </div>
      </header>

      <div v-if="!selectedServer" class="flex flex-1 items-center justify-center text-[12px] text-subtle">
        连接不存在或已被删除
      </div>

      <div v-else class="min-h-0 flex-1 overflow-y-auto p-5">
        <section class="surface mb-4 overflow-hidden" data-testid="mcp-connection-config">
          <div class="flex min-h-14 items-center justify-between gap-3 border-b border-line px-4 py-2.5">
            <div>
              <h2 class="m-0 text-[14px]">连接配置</h2>
              <p class="mb-0 mt-1 text-[11px] text-subtle">只读快照 · 凭据仅展示脱敏信息</p>
            </div>
            <div class="flex shrink-0 items-center gap-2">
              <Button
                v-if="selectedServer.authType === 'none' && !showAuthPanel"
                variant="outline"
                size="xs"
                class="h-7 gap-1 px-2 text-[11px]"
                @click="authPanelRequested = true"
              >
                <KeyRound :size="12" />
                配置认证
              </Button>
              <span class="rounded-[4px] border border-line px-1.5 py-0.5 text-[10px] text-subtle">
                只读
              </span>
            </div>
          </div>
          <div class="grid grid-cols-2 gap-px border-b border-line bg-line lg:grid-cols-[minmax(0,2fr)_repeat(3,minmax(0,1fr))]">
            <div class="col-span-2 flex min-h-[62px] min-w-0 flex-col justify-center gap-1 bg-surface px-4 py-2.5 lg:col-span-1">
              <span class="text-[10px] text-subtle">端点</span>
              <code class="select-all break-all font-mono text-[12px] text-ink">{{ selectedServer.endpoint }}</code>
            </div>
            <div class="flex min-h-[62px] min-w-0 flex-col justify-center gap-1 bg-surface px-4 py-2.5">
              <span class="text-[10px] text-subtle">传输协议</span>
              <strong class="truncate text-[12px] font-600 text-ink">
                {{ mcpTransportLabel(selectedServer.transport) }}
              </strong>
            </div>
            <div class="flex min-h-[62px] min-w-0 flex-col justify-center gap-1 bg-surface px-4 py-2.5">
              <span class="text-[10px] text-subtle">认证方式</span>
              <strong class="truncate text-[12px] font-600 text-ink">
                {{ mcpAuthLabel(selectedServer.authType) }}
              </strong>
            </div>
            <div class="flex min-h-[62px] min-w-0 flex-col justify-center gap-1 bg-surface px-4 py-2.5">
              <span class="text-[10px] text-subtle">凭据</span>
              <strong class="truncate font-mono text-[12px] font-500 text-ink">
                {{ selectedServer.hasCredential
                  ? selectedServer.credentialMask || '已配置'
                  : '未配置' }}
              </strong>
            </div>
          </div>
          <div class="border-b border-line px-4 py-2 text-[10px] font-600 tracking-wide text-subtle">
            完整配置
          </div>
          <div class="relative">
            <pre class="m-0 max-h-[180px] overflow-auto overscroll-contain bg-[var(--code-bg)] py-3.5 pl-3.5 pr-12 font-mono text-[11px] leading-[1.65] text-[#d8dbe5]">{{ connectionConfigText }}</pre>
            <button
              type="button"
              class="absolute right-2 top-2 inline-flex h-6 w-6 items-center justify-center rounded-[4px] border border-white/15 bg-white/10 text-[#c9cede] transition-colors hover:bg-white/20 hover:text-white focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-white/60"
              :title="configCopied ? '已复制' : '复制完整配置'"
              :aria-label="configCopied ? '已复制' : '复制完整配置'"
              @click="copyConnectionConfig"
            >
              <Check v-if="configCopied" :size="13" class="text-success" />
              <Copy v-else :size="13" />
            </button>
          </div>
        </section>

        <div
          class="grid items-start gap-4"
          :class="showAuthPanel
            ? 'grid-cols-[minmax(0,1fr)_360px] max-[1000px]:grid-cols-1'
            : 'grid-cols-1'"
        >
          <section class="surface overflow-hidden">
            <div class="flex min-h-14 items-center justify-between gap-3 border-b border-line px-4 py-2.5">
              <div>
                <h2 class="m-0 text-[14px]">工具目录</h2>
                <p class="mb-0 mt-1 text-[11px] text-subtle">
                  已启用 {{ enabledToolCount }} / {{ selectedTools.length }} 个工具 · {{ schemaRefreshed }}
                </p>
              </div>
              <Button
                variant="link"
                size="xs"
                class="gap-[5px] text-[12px]"
                :disabled="testingServerId === selectedServer.id"
                @click="refreshSelectedTools"
              >
                <RefreshCw :size="12" :class="testingServerId === selectedServer.id ? 'animate-spin' : ''" />
                刷新 schema
              </Button>
            </div>

            <div v-if="!selectedTools.length" class="flex min-h-[150px] flex-col items-center justify-center gap-2 px-4 text-center text-[12px] text-subtle">
              <Wrench :size="20" />
              <span>暂无工具缓存，点击“刷新 schema”读取工具目录。</span>
            </div>

            <div v-else class="overflow-auto">
              <table class="w-full min-w-[560px] border-collapse [&_th]:h-[35px] [&_th]:whitespace-nowrap [&_th]:border-b [&_th]:border-line [&_th]:bg-[var(--surface-2)] [&_th]:px-3 [&_th]:py-2.5 [&_th]:text-left [&_th]:text-[11px] [&_th]:font-500 [&_th]:text-subtle [&_td]:border-b [&_td]:border-line [&_td]:px-3 [&_td]:py-2.5 [&_td]:text-[12px] [&_td]:text-muted [&_tbody_tr:last-child_td]:border-b-0">
                <thead>
                  <tr>
                    <th>工具</th>
                    <th>注解</th>
                    <th>启用</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  <tr v-for="tool in selectedTools" :key="tool.name">
                    <td>
                      <div class="flex min-w-0 flex-col gap-0.5">
                        <strong class="font-mono text-[12px]">{{ tool.name }}</strong>
                        <small class="max-w-[420px] truncate text-[11px] text-subtle">{{ tool.description }}</small>
                      </div>
                    </td>
                    <td>
                      <span
                        class="rounded-[4px] px-1.5 py-0.5 text-[11px]"
                        :class="tool.destructive
                          ? 'bg-warning-soft text-warning'
                          : tool.readOnly
                            ? 'bg-success-soft text-success'
                            : 'bg-[var(--surface-3)] text-subtle'"
                      >
                        {{ tool.destructive ? '写操作' : tool.readOnly ? '只读' : '交互' }}
                      </span>
                    </td>
                    <td>
                      <Switch
                        :model-value="tool.enabled"
                        :title="tool.enabled ? '停用工具' : '启用工具'"
                        @update:model-value="toggleTool(tool)"
                      />
                    </td>
                    <td>
                      <Button variant="link" size="xs" class="text-[12px]" @click="openToolConsole(tool)">
                        测试调用
                      </Button>
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
            <div class="flex items-start gap-2 border-t border-line bg-[var(--surface-2)] px-4 py-2 text-[11px] leading-[1.5] text-subtle">
              <ShieldCheck :size="13" class="mt-0.5 shrink-0" />
              <span>工具输出视为不可信内容；凭证只由服务端加密保存，不进入事件。</span>
            </div>
          </section>

          <aside v-if="showAuthPanel" class="flex min-w-0 flex-col gap-4">
            <section class="surface overflow-hidden">
              <div class="flex min-h-14 items-center justify-between gap-3 border-b border-line px-4 py-2.5">
                <div>
                  <h2 class="m-0 text-[14px]">认证与密钥</h2>
                  <p class="mb-0 mt-1 text-[11px] text-subtle">测试调用和服务端请求共用这份凭据</p>
                </div>
                <span
                  class="inline-flex h-[22px] items-center rounded-[4px] px-1.5 text-[11px]"
                  :class="selectedServer.hasCredential
                    ? 'bg-success-soft text-success'
                    : 'bg-[var(--surface-3)] text-subtle'"
                >
                  {{ selectedServer.hasCredential ? '已配置' : '未配置' }}
                </span>
              </div>

              <div class="flex flex-col gap-3 p-4">
                <div class="flex items-center justify-between gap-2 text-[12px]">
                  <span class="text-subtle">认证方式</span>
                  <span class="font-600 text-ink">{{ mcpAuthLabel(selectedServer.authType) }}</span>
                </div>
                <div
                  v-if="selectedServer.hasCredential"
                  class="flex min-w-0 items-center gap-1.5 rounded-[5px] bg-[var(--surface-3)] px-2 py-1.5"
                >
                  <KeyRound :size="12" class="shrink-0 text-subtle" />
                  <span class="truncate font-mono text-[12px] text-ink">
                    {{ selectedServer.credentialMask || '已加密保存' }}
                  </span>
                </div>
                <p v-else class="m-0 rounded-[5px] bg-warning-soft px-2.5 py-2 text-[11px] leading-[1.55] text-warning">
                  {{ selectedServer.authType === 'none'
                    ? '当前连接按无需认证创建。如果上游要求授权，请绑定密钥，认证方式会自动切换。'
                    : '当前连接没有可用凭据。绑定一个已保存密钥后再测试调用。' }}
                </p>

                <div class="flex flex-col gap-1.5">
                  <Label for="mcp-detail-key" class="text-[12px]">绑定已保存密钥</Label>
                  <Select v-model="selectedKeyId" :disabled="bindingKey || keysLoading || !keys.length">
                    <SelectTrigger id="mcp-detail-key" class="w-full text-[12px]" aria-label="绑定已保存密钥">
                      <SelectValue placeholder="选择密钥" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem v-for="key in keys" :key="key.id" :value="key.id">
                        {{ key.name }} · {{ keyAuthLabel(key) }}
                      </SelectItem>
                    </SelectContent>
                  </Select>
                  <span class="text-[11px] leading-[1.5] text-subtle">
                    绑定后会立即使用该密钥重新测试连接。
                  </span>
                </div>

                <div class="flex flex-wrap items-center gap-2">
                  <Button
                    size="sm"
                    class="h-8 text-[12px]"
                    :disabled="!canBindKey"
                    @click="bindKey"
                  >
                    <LoaderCircle v-if="bindingKey" :size="13" class="animate-spin" />
                    <KeyRound v-else :size="13" />
                    {{ bindingKey ? '保存中' : '保存并测试' }}
                  </Button>
                  <Button
                    v-if="selectedServer.hasCredential"
                    variant="outline"
                    size="sm"
                    class="h-8 text-[12px]"
                    :disabled="bindingKey"
                    @click="unbindKey"
                  >
                    解除认证
                  </Button>
                </div>

                <div v-if="keysLoading" class="text-[11px] text-subtle">正在加载密钥…</div>
                <div v-else-if="!keys.length" class="rounded-[5px] bg-[var(--surface-2)] px-2.5 py-2 text-[11px] leading-[1.55] text-subtle">
                  还没有可用密钥，请先到
                  <RouterLink
                    to="/models?section=keys"
                    class="font-600 text-primary hover:underline"
                    @click="detailOpen = false"
                  >
                    系统设置 · 密钥管理
                  </RouterLink>
                  新增。
                </div>
              </div>
              <div class="flex items-start gap-1.5 border-t border-line bg-[var(--surface-2)] px-3.5 py-2 text-[11px] leading-[1.5] text-subtle">
                <ShieldCheck :size="13" class="mt-0.5 shrink-0" />
                <span>密钥使用 AES-256-GCM 加密存储，页面只展示末四位。</span>
              </div>
            </section>
          </aside>
        </div>
      </div>
    </DrawerContent>
  </Drawer>

  <McpManualAddDialog
    v-model:open="manualOpen"
    :keys="keys"
    :keys-loading="keysLoading"
    @created="handleManualCreated"
    @finished="loadPage"
  />

  <Dialog :open="Boolean(deleteTarget)" @update:open="(open) => !open && (deleteTarget = undefined)">
    <DialogContent class="w-[min(440px,calc(100vw-28px))]">
      <DialogTitle class="m-0 text-[17px] font-700">删除 MCP 连接</DialogTitle>
      <DialogDescription class="mb-4 mt-1.5 text-[12px] leading-[1.6] text-subtle">
        删除“{{ deleteTarget?.name }}”后，工作流将不能再调用它的工具。该操作无法撤销。
      </DialogDescription>
      <DialogFooter>
        <Button variant="outline" :disabled="deleting" @click="deleteTarget = undefined">取消</Button>
        <Button variant="destructive" :disabled="deleting" @click="confirmDelete">
          <LoaderCircle v-if="deleting" :size="14" class="animate-spin" />
          <Trash2 v-else :size="14" />
          {{ deleting ? '删除中' : '删除连接' }}
        </Button>
      </DialogFooter>
    </DialogContent>
  </Dialog>

  <Drawer
    :open="toolConsoleOpen && Boolean(activeTool)"
    direction="right"
    :should-scale-background="false"
    @update:open="(open) => !open && (toolConsoleOpen = false)"
  >
    <DrawerContent v-if="activeTool" class="w-[min(680px,100vw)] gap-0 p-0">
      <div data-testid="mcp-tool-debug" class="flex h-full min-h-0 flex-col">
        <header class="flex min-h-[70px] shrink-0 items-center justify-between gap-4 border-b border-line px-5 py-3">
          <div class="flex min-w-0 items-center gap-3">
            <span class="flex h-9 w-9 shrink-0 items-center justify-center rounded-[7px] bg-primary-soft text-primary">
              <Wrench :size="16" />
            </span>
            <div class="min-w-0">
              <DrawerTitle class="truncate text-[16px] font-700 text-ink">
                {{ activeTool.title || activeTool.name }}
              </DrawerTitle>
              <DrawerDescription class="mb-0 mt-1 truncate font-mono text-[11px] text-subtle">
                {{ activeTool.name }} · {{ selectedServer?.name }}
              </DrawerDescription>
            </div>
          </div>
          <DrawerClose as-child>
            <Button
              variant="ghost"
              size="icon-sm"
              class="!h-8 !w-8 shrink-0"
              title="关闭调试"
              aria-label="关闭调试"
            >
              <X :size="15" />
            </Button>
          </DrawerClose>
        </header>

        <div class="flex min-h-[54px] shrink-0 items-center justify-between gap-3 border-b border-line bg-[var(--surface-2)] px-5">
          <div class="inline-flex items-center rounded-[6px] border border-line bg-surface p-0.5" aria-label="调试视图">
            <Button
              variant="unstyled"
              type="button"
              class="h-7 rounded-[4px] px-3 text-[12px] transition-colors"
              :class="toolConsoleMode === 'call'
                ? 'bg-[var(--surface-3)] font-600 text-ink'
                : 'text-subtle hover:text-ink'"
              :aria-pressed="toolConsoleMode === 'call'"
              @click="toolConsoleMode = 'call'"
            >
              调用
            </Button>
            <Button
              variant="unstyled"
              type="button"
              class="h-7 rounded-[4px] px-3 text-[12px] transition-colors"
              :class="toolConsoleMode === 'schema'
                ? 'bg-[var(--surface-3)] font-600 text-ink'
                : 'text-subtle hover:text-ink'"
              :aria-pressed="toolConsoleMode === 'schema'"
              @click="toolConsoleMode = 'schema'"
            >
              Schema
            </Button>
          </div>
          <div class="flex min-w-0 items-center gap-1.5">
            <span
              class="rounded-[4px] px-1.5 py-0.5 text-[10px] font-600"
              :class="activeTool.destructive
                ? 'bg-warning-soft text-warning'
                : activeTool.readOnly
                  ? 'bg-success-soft text-success'
                  : 'bg-[var(--surface-3)] text-subtle'"
            >
              {{ activeTool.destructive ? '写操作' : activeTool.readOnly ? '只读' : '交互' }}
            </span>
            <span class="truncate font-mono text-[10px] text-subtle">
              {{ toolSchemaSummary }}
            </span>
          </div>
        </div>

        <div class="min-h-0 flex-1 overflow-hidden bg-[var(--surface-2)]/60">
          <div
            v-if="toolConsoleMode === 'call'"
            class="h-full overflow-y-auto overscroll-contain p-5"
          >
            <div class="flex items-start gap-2 rounded-[6px] border border-info/15 bg-info-soft px-3 py-2.5 text-[12px] leading-[1.55] text-info">
              <Info :size="14" class="mt-0.5 shrink-0" />
              <span>测试调用只验证连接、参数与结果 envelope，不会创建工作流运行或持久化输入。</span>
            </div>
            <div
              v-if="activeTool.destructive"
              class="mt-3 flex items-start gap-2 rounded-[6px] border border-warning/30 bg-warning-soft p-3 text-[12px] leading-[1.55] text-warning"
            >
              <CircleAlert :size="14" class="mt-0.5 shrink-0" />
              <div class="flex items-start gap-2">
                <Checkbox id="mcp-destructive-confirm" v-model="destructiveConfirmed" class="mt-0.5" />
                <Label for="mcp-destructive-confirm" class="font-normal leading-[1.55] text-warning">
                  我确认这是写操作；测试结果不会清理远端已产生的副作用。
                </Label>
              </div>
            </div>

            <section class="surface mt-4 overflow-hidden">
              <div class="flex min-h-11 items-center justify-between gap-2 border-b border-line px-3.5 py-2">
                <div class="flex items-baseline gap-2">
                  <strong class="font-mono text-[12px] text-ink">arguments</strong>
                  <span class="text-[10px] text-subtle">JSON</span>
                </div>
                <Button variant="link" size="xs" class="text-[12px]" @click="formatToolArgs">
                  格式化
                </Button>
              </div>
              <Textarea
                v-model="toolArgsText"
                class="min-h-[220px] resize-y rounded-none border-0 bg-[var(--code-bg)] p-3.5 font-mono text-[12px] leading-[1.65] text-[#d8dbe5] shadow-none focus-visible:ring-0"
                rows="10"
                spellcheck="false"
              />
            </section>

            <div v-if="toolArgError" class="mt-2.5 flex items-center gap-1.5 rounded-[6px] bg-danger-soft p-2.5 text-[12px] text-danger">
              <CircleAlert :size="13" class="shrink-0" />
              {{ toolArgError }}
            </div>

            <Button
              class="mt-3 !h-9 w-full text-[12px]"
              :disabled="toolRunning || (activeTool.destructive && !destructiveConfirmed)"
              @click="executeTool"
            >
              <LoaderCircle v-if="toolRunning" :size="14" class="animate-spin" />
              <Play v-else :size="14" />
              {{ toolRunning ? '调用中' : '执行测试调用' }}
            </Button>

            <section v-if="toolResult" class="surface mt-4 overflow-hidden">
              <div class="flex min-h-11 items-center justify-between gap-2 border-b border-line px-3.5 py-2">
                <strong class="font-mono text-[12px] text-ink">result envelope</strong>
                <span class="text-[11px] text-subtle">{{ toolDuration }} ms</span>
              </div>
              <pre class="m-0 overflow-x-auto bg-[var(--code-bg)] p-3.5 font-mono text-[12px] leading-[1.65] text-[#d8dbe5]">{{ toolResult }}</pre>
            </section>
          </div>

          <div
            v-else
            data-testid="mcp-tool-schema"
            class="h-full min-h-0 p-5"
          >
            <section class="surface flex h-full min-h-0 flex-col overflow-hidden">
              <div class="flex min-h-12 shrink-0 items-center justify-between gap-3 border-b border-line px-3.5 py-2">
                <div class="min-w-0">
                  <strong class="block font-mono text-[12px] text-ink">inputSchema</strong>
                  <span class="mt-0.5 block truncate font-mono text-[10px] text-subtle">
                    {{ activeTool.schemaHash }}
                  </span>
                </div>
                <Button
                  variant="link"
                  size="xs"
                  class="shrink-0 text-[12px]"
                  @click="copyText(toolSchemaText)"
                >
                  复制
                </Button>
              </div>
              <pre class="m-0 min-h-0 flex-1 overflow-auto overscroll-contain bg-[var(--code-bg)] p-4 font-mono text-[12px] leading-[1.65] text-[#d8dbe5]">{{ toolSchemaText }}</pre>
            </section>
          </div>
        </div>
      </div>
    </DrawerContent>
  </Drawer>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { RouterLink } from 'vue-router'
import {
  Button,
  Checkbox,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogTitle,
  Drawer,
  DrawerClose,
  DrawerContent,
  DrawerDescription,
  DrawerTitle,
  Input,
  Label,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Switch,
  Textarea,
} from '@ai-reflow/ui'
import {
  Check,
  CircleAlert,
  Copy,
  Info,
  KeyRound,
  LoaderCircle,
  Play,
  Plug,
  Plus,
  RefreshCw,
  Search,
  SearchX,
  ShieldCheck,
  Trash2,
  Wrench,
  X,
} from 'lucide-vue-next'
import PageHeaderActions from '@/components/PageHeaderActions.vue'
import McpConnectionCard from './components/McpConnectionCard.vue'
import McpManualAddDialog from './components/McpManualAddDialog.vue'
import type {
  McpManagedKeyDto,
  McpServerDto,
  McpToolDto,
} from '@/services/reflowApi'
import {
  callMcpTool,
  deleteMcpServer,
  listMcpKeys,
  listMcpServersPage,
  listMcpTools,
  testMcpServer,
  updateMcpServer,
} from '@/services/reflowApi'
import {
  canEnableMcpConnection,
  endpointHost,
  mcpAuthLabel,
  mcpTransportLabel,
  toggleToolAllowlist,
} from './utils'
import { notifyError, notifySuccess } from '@/shared/toast'

interface McpToolItem extends McpToolDto {}

const servers = ref<McpServerDto[]>([])
const loading = ref(false)
const search = ref('')
const statusFilter = ref<'all' | 'enabled' | 'disabled' | 'issue'>('all')
const manualOpen = ref(false)
const detailOpen = ref(false)
const selectedServerId = ref('')
const toolsByServer = ref<Record<string, McpToolItem[]>>({})
const schemaRefreshed = ref('尚未加载工具目录')
const testingServerId = ref('')
const deleteTarget = ref<McpServerDto>()
const deleting = ref(false)

const keys = ref<McpManagedKeyDto[]>([])
const keysLoading = ref(false)
const selectedKeyId = ref('')
const bindingKey = ref(false)
const authPanelRequested = ref(false)

const toolConsoleOpen = ref(false)
const toolConsoleMode = ref<'call' | 'schema'>('call')
const activeToolName = ref('')
const toolArgsText = ref('{}')
const toolArgError = ref('')
const toolRunning = ref(false)
const toolResult = ref('')
const toolDuration = ref(0)
const destructiveConfirmed = ref(false)
const toolSchemaText = ref('{}')
const toolSchemaSummary = ref('')
const configCopied = ref(false)
let configCopiedTimer: ReturnType<typeof setTimeout> | undefined

onBeforeUnmount(() => {
  if (configCopiedTimer) clearTimeout(configCopiedTimer)
})

const selectedServer = computed(() =>
  servers.value.find((server) => server.id === selectedServerId.value),
)
const selectedEndpoint = computed(() =>
  selectedServer.value?.endpointLabel
  || selectedServer.value?.host
  || endpointHost(selectedServer.value?.endpoint ?? ''),
)
const selectedTools = computed(() =>
  selectedServerId.value ? toolsByServer.value[selectedServerId.value] ?? [] : [],
)
const enabledToolCount = computed(() =>
  selectedTools.value.filter((tool) => tool.enabled).length,
)
const enabledServerCount = computed(() =>
  servers.value.filter((server) => server.enabled).length,
)
const issueServerCount = computed(() =>
  servers.value.filter((server) =>
    server.provisioningStatus === 'failed'
    || (server.enabled && server.status !== 'healthy'),
  ).length,
)
const activeTool = computed(() =>
  selectedTools.value.find((tool) => tool.name === activeToolName.value),
)
const canBindKey = computed(() => {
  const server = selectedServer.value
  return Boolean(
    server
    && selectedKeyId.value
    && selectedKeyId.value !== server.managedKeyId
    && !bindingKey.value,
  )
})
const showAuthPanel = computed(() => {
  const server = selectedServer.value
  if (!server) return false
  return authPanelRequested.value || (server.authType ?? 'none') !== 'none'
})
const connectionConfigText = computed(() => {
  const server = selectedServer.value
  if (!server) return ''
  const headers = Object.fromEntries(
    Object.keys(server.headers ?? {}).map((name) => [name, '[已脱敏]']),
  )
  return JSON.stringify({
    name: server.name,
    slug: server.slug,
    endpoint: server.endpoint,
    transport: server.transport,
    authType: server.authType ?? 'none',
    credential: {
      configured: Boolean(server.hasCredential),
      mask: server.credentialMask ?? null,
    },
    headers,
    hostAllowlist: server.allowlist ?? [],
    toolAllowlist: server.toolAllowlist ?? [],
    timeouts: server.timeouts ?? {},
    enabled: server.enabled,
    provisioningStatus: server.provisioningStatus ?? null,
  }, null, 2)
})

/**
 * 复制完整配置 JSON 到剪贴板，并短暂给出成功反馈。
 */
async function copyConnectionConfig() {
  const text = connectionConfigText.value
  if (!text) return
  try {
    await navigator.clipboard.writeText(text)
  } catch {
    notifyError({
      title: '复制失败',
      description: '浏览器拒绝了剪贴板访问，请手动选中配置内容复制。',
    })
    return
  }
  configCopied.value = true
  if (configCopiedTimer) clearTimeout(configCopiedTimer)
  configCopiedTimer = setTimeout(() => {
    configCopied.value = false
  }, 1600)
  notifySuccess('已复制完整配置')
}

const filteredServers = computed(() => {
  const keyword = search.value.trim().toLowerCase()
  return servers.value.filter((server) => {
    if (statusFilter.value === 'enabled' && !server.enabled) return false
    if (statusFilter.value === 'disabled' && server.enabled) return false
    if (
      statusFilter.value === 'issue'
      && server.provisioningStatus !== 'failed'
      && !(server.enabled && server.status !== 'healthy')
    ) {
      return false
    }
    if (!keyword) return true
    return [
      server.name,
      server.slug,
      server.endpointLabel ?? '',
      server.host ?? '',
      server.endpoint,
    ].some((value) => value.toLowerCase().includes(keyword))
  })
})
const statusTabs = computed(() => [
  { value: 'all' as const, label: '全部', count: servers.value.length },
  {
    value: 'enabled' as const,
    label: '已启用',
    count: enabledServerCount.value,
  },
  {
    value: 'disabled' as const,
    label: '已停用',
    count: servers.value.filter((server) => !server.enabled).length,
  },
  {
    value: 'issue' as const,
    label: '需处理',
    count: issueServerCount.value,
  },
])

onMounted(() => {
  void loadPage()
  void loadKeys()
})

async function loadPage() {
  if (loading.value) return
  loading.value = true
  try {
    const page = await listMcpServersPage({ limit: 200 })
    servers.value = page.items
    if (
      selectedServerId.value
      && !servers.value.some((server) => server.id === selectedServerId.value)
    ) {
      detailOpen.value = false
      selectedServerId.value = ''
    }
  } catch (error) {
    notifyError({
      title: 'MCP 连接加载失败',
      description: errorMessage(error, 'MCP 连接加载失败。'),
      retry: () => {
        void loadPage()
      },
    })
  } finally {
    loading.value = false
  }
}

async function loadKeys() {
  keysLoading.value = true
  try {
    const items = await listMcpKeys()
    keys.value = items.filter((key) => key.category === 'mcp')
  } catch (error) {
    notifyError({
      title: 'MCP 密钥加载失败',
      description: errorMessage(error, 'MCP 密钥加载失败。'),
      retry: () => {
        void loadKeys()
      },
    })
  } finally {
    keysLoading.value = false
  }
}

function clearFilters() {
  search.value = ''
  statusFilter.value = 'all'
}

async function openDetail(server: McpServerDto) {
  selectedServerId.value = server.id
  selectedKeyId.value = server.managedKeyId ?? ''
  authPanelRequested.value = false
  detailOpen.value = true
  await loadServerTools(server.id)
}

function setDetailOpen(open: boolean) {
  detailOpen.value = open
  if (!open) {
    toolConsoleOpen.value = false
    authPanelRequested.value = false
  }
}

async function loadServerTools(serverId: string) {
  try {
    const tools = await listMcpTools(serverId)
    toolsByServer.value = { ...toolsByServer.value, [serverId]: tools }
    const server = servers.value.find((item) => item.id === serverId)
    schemaRefreshed.value = server?.tools
      ? `缓存 ${server.tools} 个工具`
      : '当前连接没有工具缓存'
  } catch (error) {
    notifyError({
      title: '工具目录加载失败',
      description: errorMessage(error, '工具目录加载失败。'),
      retry: () => {
        void loadServerTools(serverId)
      },
    })
  }
}

async function toggleServer(server: McpServerDto) {
  if (
    !server.enabled
    && !canEnableMcpConnection(server.provisioningStatus)
  ) {
    notifyError({
      title: '无法启用 MCP 连接',
      description: '连接尚未通过测试，不能启用。',
    })
    return
  }
  try {
    await updateMcpServer(server.id, { enabled: !server.enabled })
    await loadPage()
    notifySuccess(
      server.enabled ? 'MCP 连接已停用' : 'MCP 连接已启用',
      server.name,
    )
  } catch (error) {
    notifyError({
      title: 'MCP 连接状态更新失败',
      description: errorMessage(error, '连接状态更新失败。'),
    })
  }
}

async function testServer(server: McpServerDto) {
  if (testingServerId.value) return
  testingServerId.value = server.id
  try {
    const result = await testMcpServer(server.id)
    await loadPage()
    if (selectedServerId.value === server.id) {
      await loadServerTools(server.id)
    }
    if (!result.ok) {
      notifyError({
        title: 'MCP 连接测试失败',
        description: result.error?.message ?? '无法连接外部 MCP Server。',
      })
      return
    }
    notifySuccess(
      'MCP 连接测试通过',
      `${server.name} · ${result.toolCount} 个工具`,
    )
  } catch (error) {
    notifyError({
      title: 'MCP 连接测试失败',
      description: errorMessage(error, 'MCP 连接测试失败。'),
      retry: () => {
        void testServer(server)
      },
    })
  } finally {
    testingServerId.value = ''
  }
}

async function refreshSelectedTools() {
  if (!selectedServer.value) return
  await testServer(selectedServer.value)
}

/**
 * 把已保存密钥绑定到当前连接，并立即重新测试。
 */
async function bindKey() {
  const server = selectedServer.value
  if (!server || !selectedKeyId.value || bindingKey.value) return
  bindingKey.value = true
  try {
    const updated = await updateMcpServer(server.id, {
      keyId: selectedKeyId.value,
    })
    await Promise.all([loadPage(), loadKeys()])
    selectedKeyId.value = updated.managedKeyId ?? selectedKeyId.value
    notifySuccess('密钥已绑定', updated.name)
    const fresh = servers.value.find((item) => item.id === server.id)
    if (fresh) await testServer(fresh)
  } catch (error) {
    notifyError({
      title: '密钥绑定失败',
      description: errorMessage(error, '密钥绑定失败。'),
    })
  } finally {
    bindingKey.value = false
  }
}

/**
 * 解除当前连接的认证绑定。
 */
async function unbindKey() {
  const server = selectedServer.value
  if (!server || bindingKey.value) return
  bindingKey.value = true
  try {
    await updateMcpServer(server.id, { keyId: null })
    await Promise.all([loadPage(), loadKeys()])
    selectedKeyId.value = ''
    notifySuccess('认证已解除', server.name)
  } catch (error) {
    notifyError({
      title: '解除认证失败',
      description: errorMessage(error, '解除认证失败。'),
    })
  } finally {
    bindingKey.value = false
  }
}

async function toggleTool(tool: McpToolItem) {
  if (!selectedServer.value) return
  try {
    await updateMcpServer(selectedServer.value.id, {
      toolAllowlist: toggleToolAllowlist(selectedTools.value, tool.name),
    })
    await loadServerTools(selectedServer.value.id)
    notifySuccess(tool.enabled ? '工具已停用' : '工具已启用', tool.name)
  } catch (error) {
    notifyError({
      title: '工具白名单更新失败',
      description: errorMessage(error, '工具白名单更新失败。'),
    })
  }
}

function openToolConsole(tool: McpToolItem) {
  activeToolName.value = tool.name
  toolConsoleMode.value = 'call'
  toolArgsText.value = '{}'
  toolResult.value = ''
  toolArgError.value = ''
  destructiveConfirmed.value = false
  toolSchemaText.value = JSON.stringify(tool.schema ?? {}, null, 2)
  const properties = tool.schema?.properties
  const propertyCount = properties
    && typeof properties === 'object'
    && !Array.isArray(properties)
    ? Object.keys(properties).length
    : 0
  const requiredCount = Array.isArray(tool.schema?.required)
    ? tool.schema.required.length
    : 0
  toolSchemaSummary.value = `${propertyCount} 个参数 · ${requiredCount} 项必填`
  toolConsoleOpen.value = true
}

function formatToolArgs() {
  try {
    toolArgsText.value = JSON.stringify(JSON.parse(toolArgsText.value), null, 2)
    toolArgError.value = ''
  } catch {
    toolArgError.value = 'arguments 必须是合法 JSON。'
  }
}

async function executeTool() {
  if (!activeTool.value || toolRunning.value) return
  if (!selectedServer.value) return
  let args: Record<string, unknown>
  try {
    args = JSON.parse(toolArgsText.value) as Record<string, unknown>
    toolArgError.value = ''
  } catch {
    toolArgError.value = 'arguments 必须是合法 JSON。'
    return
  }
  if (activeTool.value.destructive && !destructiveConfirmed.value) {
    toolArgError.value = '写操作需要先勾选风险确认。'
    return
  }
  toolRunning.value = true
  toolResult.value = ''
  try {
    const response = await callMcpTool(
      selectedServer.value.id,
      activeTool.value.name,
      args,
    )
    toolDuration.value = response.durationMs
    toolResult.value = JSON.stringify(response, null, 2)
  } catch (error) {
    notifyError({
      title: 'MCP 工具调用失败',
      description: errorMessage(error, 'MCP 工具调用失败。'),
      retry: () => {
        void executeTool()
      },
    })
  } finally {
    toolRunning.value = false
  }
}

function keyAuthLabel(key: McpManagedKeyDto) {
  if (key.authType === 'custom-header') {
    return `Header · ${key.headerName || '未命名'}`
  }
  if (key.authType === 'api-key') return 'API Key'
  return 'Bearer Token'
}

function askDelete(server: McpServerDto) {
  deleteTarget.value = server
}

async function confirmDelete() {
  if (!deleteTarget.value || deleting.value) return
  const target = deleteTarget.value
  deleting.value = true
  try {
    await deleteMcpServer(target.id)
    deleteTarget.value = undefined
    await loadPage()
    notifySuccess('MCP 连接已删除', target.name)
  } catch (error) {
    notifyError({
      title: 'MCP 连接删除失败',
      description: errorMessage(error, 'MCP 连接删除失败。'),
    })
  } finally {
    deleting.value = false
  }
}

async function handleManualCreated(connection: McpServerDto) {
  manualOpen.value = false
  await loadPage()
  await openDetail(connection)
}

function copyText(value: string) {
  void navigator.clipboard?.writeText(value)
}

function errorMessage(error: unknown, fallback: string) {
  return error instanceof Error && error.message ? error.message : fallback
}
</script>
