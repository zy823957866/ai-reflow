<template>
  <PageHeaderActions>
    <div class="flex items-center gap-2 max-md:flex-wrap">
      <span
        class="inline-flex h-[29px] items-center gap-[5px] rounded-[6px] px-[9px] text-[12px] font-600"
        :class="mcpError ? 'bg-danger-soft text-danger' : loading ? 'bg-[var(--surface-3)] text-subtle' : 'bg-[var(--surface-3)] text-muted'"
      >
        <span class="h-1.5 w-1.5 rounded-full" :class="mcpError ? 'bg-danger' : loading ? 'bg-subtle' : 'bg-muted'" />
        {{ mcpError ? '网关状态异常' : loading ? '网关同步中' : 'MCP 网关 · 本机' }}
      </span>
      <Button variant="outline" @click="openHelp">协议文档</Button>
    </div>
  </PageHeaderActions>

  <main class="px-7 pb-16 pt-[26px] max-md:px-4">
        <section class="mb-[18px] flex items-end justify-between gap-[22px] max-md:flex-col max-md:items-start">
          <div>
            <h1 class="m-0 text-[27px] font-[730]">MCP 连接</h1>
            <p class="mb-0 mt-[7px] text-[12px] leading-[1.55] text-subtle">发现并连接外部 MCP Server，也可以把固定发布版本的工作流暴露给外部客户端</p>
          </div>
          <div class="flex flex-wrap items-center justify-end gap-2">
            <Button variant="outline" @click="settingsOpen = true"><Settings2 :size="14" /> 网关设置</Button>
            <Button v-if="view === 'connections'" variant="outline" @click="openCatalogImport"><PackagePlus :size="14" /> 从目录导入</Button>
            <Button v-if="view === 'connections'" @click="addOpen = true"><Plus :size="14" /> 添加 Server</Button>
          </div>
        </section>

        <nav class="mb-5 flex gap-1 border-b border-line" aria-label="MCP 连接视图">
          <button
            v-for="tab in viewTabs"
            :key="tab.value"
            type="button"
            class="-mb-px inline-flex h-10 items-center gap-2 border-0 border-b-2 bg-transparent px-3 text-[12px] font-600 transition-colors"
            :class="view === tab.value ? 'border-primary text-primary' : 'border-transparent text-muted hover:text-ink'"
            @click="view = tab.value"
          >
            <component :is="tab.icon" :size="15" :stroke-width="1.8" />
            {{ tab.label }}
          </button>
        </nav>

        <template v-if="view === 'connections'">
        <section class="surface mb-3 grid grid-cols-1 gap-px overflow-hidden bg-line sm:grid-cols-2 xl:grid-cols-4">
          <div class="flex min-w-0 min-h-[78px] flex-col justify-center gap-[7px] bg-surface px-4 py-[13px]">
            <span class="text-[12px] text-subtle">已连接 Server</span>
            <div class="flex min-w-0 items-baseline gap-[7px]">
              <strong class="text-[19px] tabular-nums">{{ healthyServers }}</strong>
              <em class="whitespace-nowrap text-[12px] not-italic" :class="serverIssueCount ? 'text-danger' : 'text-subtle'">{{ serverIssueCount }} 异常 / {{ disabledServerCount }} 停用</em>
            </div>
          </div>
          <div class="flex min-w-0 min-h-[78px] flex-col justify-center gap-[7px] bg-surface px-4 py-[13px]">
            <span class="text-[12px] text-subtle">可用工具</span>
            <div class="flex min-w-0 items-baseline gap-[7px]"><strong class="text-[19px] tabular-nums">{{ totalTools }}</strong><em class="whitespace-nowrap text-[12px] not-italic text-success">{{ loadedToolCount }} 个已加载</em></div>
          </div>
          <div class="flex min-w-0 min-h-[78px] flex-col justify-center gap-[7px] bg-surface px-4 py-[13px]">
            <span class="text-[12px] text-subtle">今日调用</span>
            <div class="flex min-w-0 items-baseline gap-[7px]"><strong class="text-[19px] tabular-nums">{{ totalCalls.toLocaleString('zh-CN') }}</strong><em class="whitespace-nowrap text-[12px] not-italic text-subtle">{{ serverList.length }} / {{ totalServers }} 个 Server</em></div>
          </div>
          <div class="flex min-w-0 min-h-[78px] flex-col justify-center gap-[7px] bg-surface px-4 py-[13px]">
            <span class="text-[12px] text-subtle">平均延迟</span>
            <div class="flex min-w-0 items-baseline gap-[7px]"><strong class="text-[19px] tabular-nums">{{ averageLatency }}ms</strong><em class="whitespace-nowrap text-[12px] not-italic text-subtle">健康检查样本</em></div>
          </div>
        </section>

        <div class="grid grid-cols-[minmax(0,1fr)_390px] items-start gap-3 max-[1180px]:grid-cols-1">
          <div class="flex min-w-0 flex-col gap-3">
            <section class="surface overflow-hidden">
              <div class="flex min-h-14 items-center justify-between gap-3.5 border-b border-line px-3.5 py-2.5">
                <div>
                  <h2 class="m-0 text-[14px]">外部 MCP Server <span class="ml-1 text-[12px] font-500 text-subtle">客户端</span></h2>
                  <p class="mb-0 mt-1 text-[12px] text-subtle">streamable-http &gt; sse &gt; stdio（仅本机自托管）</p>
                </div>
                <Button variant="link" size="xs" class="gap-[5px] text-[12px]" :class="testingAll ? 'text-subtle' : 'text-primary'" @click="testAllServers">
                  <RefreshCw :size="12" :class="testingAll ? 'animate-spin' : ''" /> 全部同步
                </Button>
              </div>

              <div class="flex flex-wrap items-center gap-2 border-b border-line bg-[var(--surface-2)] px-3.5 py-2">
                <div class="relative min-w-[200px] flex-1">
                  <Search :size="13" class="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-subtle" />
                  <Input
                    v-model="serverSearch"
                    class="h-8 pl-8 text-[12px]"
                    placeholder="搜索名称、slug 或 endpoint"
                    @keydown.enter="reloadServers"
                  />
                </div>
                <Select v-model="serverStatus">
                  <SelectTrigger class="h-8 w-[112px] text-[12px]" aria-label="状态筛选">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">全部状态</SelectItem>
                    <SelectItem value="healthy">健康</SelectItem>
                    <SelectItem value="degraded">降级</SelectItem>
                    <SelectItem value="offline">离线</SelectItem>
                    <SelectItem value="error">异常</SelectItem>
                  </SelectContent>
                </Select>
                <Button variant="outline" size="sm" class="h-8 text-[12px]" @click="reloadServers">筛选</Button>
                <span class="ml-auto whitespace-nowrap text-[12px] text-subtle">
                  已加载 {{ serverList.length }} / {{ totalServers }}
                </span>
              </div>

              <div class="flex flex-col">
                <div
                  v-for="server in serverList"
                  :key="server.id"
                  role="button"
                  tabindex="0"
                  class="grid min-h-[54px] w-full cursor-pointer grid-cols-[6px_minmax(0,1fr)_86px_58px_66px_128px] items-center gap-2 border-0 border-b border-line bg-transparent px-3 text-left transition-colors hover:bg-[#fbfbff] last:border-b-0"
                  :class="selectedServerId === server.id ? 'bg-[#fbfbff] shadow-[inset_2px_0_var(--primary)]' : ''"
                  @click="selectedServerId = server.id"
                  @keydown.enter="selectedServerId = server.id"
                >
                  <span class="h-1.5 w-1.5 rounded-full" :class="!server.enabled ? 'bg-subtle' : server.status === 'healthy' ? 'bg-success' : server.status === 'degraded' ? 'bg-warning' : server.status === 'offline' ? 'bg-muted' : 'bg-danger'" />
                  <span class="flex min-w-0 flex-col gap-0.5">
                    <strong class="truncate text-[12px]">{{ server.name }}</strong>
                    <small class="truncate font-mono text-[12px] text-subtle">mcp.{{ server.slug }}.*</small>
                  </span>
                  <span class="inline-flex h-[19px] items-center justify-center rounded-[4px] bg-[var(--surface-3)] px-1.5 font-mono text-[12px] text-muted">{{ server.transport }}</span>
                  <span class="inline-flex items-center gap-[3px] text-[12px] text-subtle"><Link2 :size="11" /> {{ server.tools }}</span>
                  <span class="flex flex-col text-[12px]">{{ server.calls.toLocaleString('zh-CN') }}<small class="text-[12px] text-subtle">今日</small></span>
                  <span class="flex items-center justify-end gap-2">
                    <StatusBadge :status="server.enabled ? server.status : 'disabled'" />
                    <Switch
                      :model-value="server.enabled"
                      :title="server.enabled
                        ? '停用 Server'
                        : canEnableMcpConnection(server.provisioningStatus)
                          ? '启用 Server'
                          : '连接测试通过后才能启用'"
                      :disabled="!server.enabled && !canEnableMcpConnection(server.provisioningStatus)"
                      @update:model-value="toggleServer(server)"
                      @click.stop
                    />
                  </span>
                </div>
              </div>
              <div v-if="!serverList.length && !loading" class="flex min-h-[96px] items-center justify-center text-[12px] text-subtle">
                没有匹配的 MCP Server
              </div>
              <div ref="loadMoreSentinel" class="flex min-h-[38px] items-center justify-center border-t border-line">
                <Button
                  v-if="nextCursor"
                  variant="link"
                  size="xs"
                  class="text-[12px]"
                  :disabled="loadingMore"
                  @click="loadMoreServers"
                >
                  <LoaderCircle v-if="loadingMore" :size="12" class="animate-spin" />
                  {{ loadingMore ? '加载中' : '加载更多' }}
                </Button>
                <span v-else-if="serverList.length" class="text-[12px] text-subtle">已加载全部</span>
              </div>
              <div class="flex items-start gap-[7px] border-t border-line bg-[var(--surface-2)] px-3.5 py-2 text-[12px] leading-[1.5] text-subtle">
                <ShieldCheck :size="14" />
                <span>远端地址强制 allowlist 与凭证引用；SSRF、内网与回环地址根据策略拦截。stdio 只在 worker 中启动。</span>
              </div>
            </section>

            <section class="surface overflow-hidden">
              <div class="flex min-h-14 items-center justify-between gap-3.5 border-b border-line px-3.5 py-2.5">
                <div>
                  <h2 class="m-0 text-[14px]">工具目录 <span class="ml-1 rounded-[4px] bg-primary-soft px-1.5 py-0.5 text-[12px] font-500 text-primary">{{ selectedServer?.name }}</span></h2>
                  <p class="mb-0 mt-1 font-mono text-[12px] text-subtle">schema hash {{ schemaHash }} · {{ schemaRefreshed }} · 已启用 {{ enabledToolCount }} / {{ selectedTools.length }} 个工具</p>
                </div>
                <Button variant="link" size="xs" class="gap-[5px] text-[12px]" @click="refreshSchema">
                  <RefreshCw :size="12" /> 刷新 schema
                </Button>
              </div>
              <div class="overflow-auto">
                <table class="w-full min-w-[620px] border-collapse [&_th]:h-[35px] [&_th]:whitespace-nowrap [&_th]:border-b [&_th]:border-line [&_th]:bg-[var(--surface-2)] [&_th]:px-3 [&_th]:py-2.5 [&_th]:text-left [&_th]:text-[12px] [&_th]:font-500 [&_th]:text-subtle [&_td]:border-b [&_td]:border-line [&_td]:px-3 [&_td]:py-2.5 [&_td]:text-[12px] [&_td]:text-muted [&_tbody_tr:last-child_td]:border-b-0">
                  <thead>
                    <tr>
                      <th>工具</th>
                      <th>注解</th>
                      <th>启用</th>
                      <th>调用</th>
                      <th>延迟</th>
                      <th />
                    </tr>
                  </thead>
                  <tbody>
                    <tr v-for="tool in selectedTools" :key="tool.name">
                      <td>
                        <div class="flex min-w-0 flex-col gap-0.5">
                          <strong class="font-mono text-[12px]">{{ tool.name }}</strong>
                          <small class="max-w-[260px] truncate text-[12px] text-subtle">{{ tool.description }}</small>
                        </div>
                      </td>
                      <td>
                        <span class="rounded-[4px] px-1.5 py-0.5 text-[12px]" :class="tool.destructive ? 'bg-warning-soft text-warning' : tool.readOnly ? 'bg-success-soft text-success' : 'bg-[var(--surface-3)] text-subtle'">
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
                      <td>{{ tool.calls }}</td>
                      <td>{{ tool.latencyMs }}ms</td>
                      <td>
                        <Button variant="link" size="xs" class="text-[12px]" @click="openToolConsole(tool)">测试调用</Button>
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>
              <div class="flex items-center justify-between gap-2.5 border-t border-line bg-[var(--surface-2)] px-3.5 py-2 text-[12px] text-subtle">
                <span><ShieldCheck :size="13" /> 工具输出视为不可信内容；凭证只通过 secret_ref 注入，不进入事件。</span>
                <Button variant="link" size="xs" class="text-[12px]" @click="openToolSchema">查看 schema</Button>
              </div>
            </section>
          </div>

          <aside class="flex min-w-0 flex-col gap-3">
            <section class="overflow-hidden rounded-8px bg-[var(--code-bg)] text-[#d8dbe5] shadow-sm">
              <div class="flex h-10 items-center justify-between border-b border-white/10 px-3 text-[12px]">
                <div class="flex items-center gap-2"><span class="flex items-center gap-1"><i class="h-[5px] w-[5px] rounded-full bg-[#ff6b6b]" /><i class="h-[5px] w-[5px] rounded-full bg-[#ffd166]" /><i class="h-[5px] w-[5px] rounded-full bg-[#53d18a]" /></span><strong class="font-mono text-[12px]">mcp.json</strong></div>
                <Button variant="link" size="xs" class="text-[12px] text-[#9f97ff]" @click="copyText(clientJson)">复制配置</Button>
              </div>
              <pre class="m-0 max-h-[260px] overflow-auto px-3 py-3 font-mono text-[12px] leading-[1.65] text-[#d8dbe5]">{{ clientJson }}</pre>
              <div class="flex min-h-[38px] items-center justify-between gap-2.5 border-t border-white/10 px-3 text-[12px] text-[#939bad]">
                <span>Streamable HTTP · 仅本机</span>
                <div class="flex gap-0.5">
                  <Button variant="unstyled" type="button"
                    v-for="client in clientOptions"
                    :key="client"
                    class="h-[19px] rounded-[4px] border-0 px-[5px] text-[12px]"
                    :class="clientTab === client ? 'bg-white/15 text-white' : 'bg-transparent text-[#939bad]'"
                    @click="clientTab = client"
                  >{{ client }}</Button>
                </div>
              </div>
            </section>

            <section class="surface overflow-hidden">
              <div class="flex min-h-14 items-center justify-between gap-3.5 border-b border-line px-3.5 py-2.5">
                <div>
                  <h2 class="m-0 text-[14px]">工作流即工具 <span class="ml-1 rounded-[4px] bg-primary-soft px-1.5 py-0.5 text-[12px] font-500 text-primary">暴露中</span></h2>
                  <p class="mb-0 mt-1 text-[12px] text-subtle">版本绑定不会随草稿修改自动切换</p>
                </div>
                <span class="text-[12px] text-subtle">{{ enabledWorkflowTools }} 已开启</span>
              </div>
              <div class="flex flex-col">
                <div v-for="tool in workflowToolRows" :key="tool.id" class="flex min-h-[49px] items-center justify-between gap-2.5 border-b border-dashed border-line px-3">
                  <div>
                    <strong class="block text-[12px]">{{ tool.name }}</strong>
                    <span class="font-mono text-[12px] text-subtle">v{{ tool.version }} · {{ tool.authMode }} · {{ tool.tokenMask }}</span>
                  </div>
                  <div class="flex items-center gap-1">
                    <Switch :model-value="tool.enabled" @update:model-value="toggleWorkflowTool(tool)" />
                    <Button
                      v-if="tool.versionId"
                      as-child
                      variant="ghost"
                      size="icon-sm"
                      class="!h-6 !w-6"
                      title="打开固定版本"
                    >
                      <RouterLink :to="{ path: `/workflows/${tool.workflowId}/trial`, query: { versionId: tool.versionId } }">
                        <ExternalLink :size="13" />
                      </RouterLink>
                    </Button>
                  </div>
                </div>
              </div>
              <Button variant="ghost" class="min-h-[37px] w-full justify-start gap-[5px] rounded-none border-t border-line bg-[var(--surface-2)] px-3 text-[12px] font-normal text-muted" @click="copyText(mcpEndpoint)">
                <Server :size="12" />
                <span class="flex-1 font-mono">POST /mcp · {{ mcpHost }}</span>
                <Copy :size="12" />
              </Button>
            </section>

            <section class="surface overflow-hidden">
              <div class="flex min-h-14 items-center justify-between gap-3.5 border-b border-line px-3.5 py-2.5">
                <div><h2 class="m-0 text-[14px]">最近调用 <span class="ml-1 text-[12px] font-500 text-subtle">外部运行</span></h2></div>
                <span class="inline-flex items-center gap-[5px] rounded-[5px] bg-[var(--surface-3)] px-1.5 py-1 text-[12px] text-subtle"><span class="h-1.5 w-1.5 rounded-full bg-muted" /> trigger=mcp</span>
              </div>
              <div class="flex flex-col">
                <Button variant="unstyled" type="button"
                  v-for="call in recentCalls"
                  :key="call.id"
                  class="grid min-h-[48px] w-full grid-cols-[6px_minmax(0,1fr)_auto_44px] items-center gap-2 border-0 border-b border-dashed border-line bg-transparent px-3 text-left last:border-b-0 hover:bg-[var(--surface-2)]"
                  @click="call.runId && router.push(`/runs/${call.runId}`)"
                >
                  <span class="h-1.5 w-1.5 rounded-full" :class="call.status === 'succeeded' ? 'bg-success' : call.status === 'failed' ? 'bg-danger' : 'bg-warning'" />
                  <span class="flex min-w-0 flex-col gap-0.5">
                    <strong class="truncate font-mono text-[12px]">{{ call.tool }}</strong>
                    <small class="truncate text-[12px] text-subtle">{{ call.client }} · {{ formatDateTime(call.at) }}</small>
                  </span>
                  <StatusBadge :status="call.status" />
                  <span class="text-right text-[12px] text-subtle">{{ call.duration }}</span>
                </Button>
              </div>
            </section>
          </aside>
        </div>
        </template>

        <McpMarketView
          v-else-if="view === 'market'"
          @view-connections="showConnections"
        />

        <McpManualAddView
          v-else-if="view === 'manual'"
          @view-connections="showConnections"
        />
  </main>

  <Dialog v-model:open="addOpen">
      <DialogContent class="w-[min(620px,calc(100vw-28px))]">
        <DialogTitle class="m-0 text-[17px] font-700">添加外部 MCP Server</DialogTitle>
        <DialogDescription class="mb-[13px] mt-1.5 text-[12px] leading-[1.6] text-subtle">
          凭证只保存为 secret_ref；远端地址必须通过 allowlist，stdio 仅允许自托管 worker。
        </DialogDescription>
        <div class="flex flex-col gap-2.5">
          <div class="grid grid-cols-2 gap-[9px] max-[620px]:grid-cols-1">
            <div class="flex flex-col gap-[7px]">
              <Label for="mcp-server-name">名称</Label>
              <Input id="mcp-server-name" v-model="newServer.name" placeholder="例如：Linear" />
            </div>
            <div class="flex flex-col gap-[7px]">
              <Label for="mcp-server-slug">slug</Label>
              <Input id="mcp-server-slug" v-model="newServer.slug" placeholder="linear" />
            </div>
          </div>
          <div class="flex flex-col gap-[7px]">
            <Label>transport</Label>
            <Select v-model="newServer.transport">
              <SelectTrigger aria-label="transport">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="streamable-http">streamable-http</SelectItem>
                <SelectItem value="sse">sse</SelectItem>
                <SelectItem value="stdio">stdio（仅本机）</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div class="flex flex-col gap-[7px]">
            <Label for="mcp-server-endpoint">{{ newServer.transport === 'stdio' ? 'command' : 'endpoint' }}</Label>
            <Input
              id="mcp-server-endpoint"
              :model-value="serverEndpoint"
              :placeholder="serverEndpointPlaceholder"
              @update:model-value="setServerEndpoint"
            />
          </div>
          <div class="flex flex-col gap-[7px]">
            <Label>认证方式</Label>
            <Select v-model="newServer.authType">
              <SelectTrigger aria-label="认证方式">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="none">无认证</SelectItem>
                <SelectItem value="bearer">Bearer Token</SelectItem>
                <SelectItem value="api-key">API Key（X-API-Key）</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div class="flex flex-col gap-[7px]">
            <Label for="mcp-server-secret">凭证引用</Label>
            <Input
              id="mcp-server-secret"
              :model-value="serverSecretRef"
              placeholder="secret://env/MCP_TOKEN"
              @update:model-value="setServerSecretRef"
            />
            <span class="text-[12px] leading-[1.55] text-subtle">仅保存引用，令牌值由服务端环境变量提供。</span>
          </div>
          <div class="flex flex-col gap-[7px]">
            <Label for="mcp-server-allowlist">允许的 host（逗号分隔）</Label>
            <Input
              id="mcp-server-allowlist"
              :model-value="serverAllowlist"
              placeholder="mcp.example.com"
              @update:model-value="setServerAllowlist"
            />
          </div>
          <div v-if="newServerError" class="flex items-center gap-1.5 rounded-[6px] bg-danger-soft p-2 text-[12px] text-danger">
            <CircleAlert :size="14" /> {{ newServerError }}
          </div>
        </div>
        <DialogFooter class="mt-5">
          <DialogClose as-child><Button variant="outline">取消</Button></DialogClose>
          <Button @click="addServer">添加并测试</Button>
        </DialogFooter>
      </DialogContent>
  </Dialog>

  <Dialog v-model:open="catalogOpen">
    <DialogContent class="flex max-h-[86vh] w-[min(700px,calc(100vw-28px))] flex-col">
      <DialogTitle class="m-0 text-[17px] font-700">从插件目录导入</DialogTitle>
      <DialogDescription class="mb-3 mt-1.5 text-[12px] leading-[1.6] text-subtle">
        每个插件对应一条独立 MCP 连接，endpoint、allowlist 与工具白名单会自动填好；一次可选 1–5 个。
      </DialogDescription>
      <div class="flex min-h-0 flex-1 flex-col gap-2.5">
        <div class="flex flex-col gap-[7px]">
          <Label for="mcp-catalog-url">目录地址</Label>
          <div class="flex gap-2">
            <Input
              id="mcp-catalog-url"
              v-model="catalogUrl"
              class="flex-1"
              placeholder="https://plugins.example.com"
              @keydown.enter="searchCatalogPage(true)"
            />
            <Button variant="outline" :disabled="catalogLoading" @click="searchCatalogPage(true)">
              <Search :size="14" /> 搜索
            </Button>
          </div>
        </div>
        <div class="flex flex-col gap-[7px]">
          <Label for="mcp-catalog-query">关键词</Label>
          <Input
            id="mcp-catalog-query"
            v-model="catalogQuery"
            placeholder="按名称、标签或工具搜索"
            @keydown.enter="searchCatalogPage(true)"
          />
        </div>
        <div class="flex items-center justify-between gap-2 text-[12px] text-subtle">
          <span>已选 {{ catalogSelected.length }} / 5 · 共 {{ catalogTotal }} 个插件</span>
          <span v-if="catalogLoading">目录加载中…</span>
        </div>
        <div v-if="catalogError" class="flex items-center gap-1.5 rounded-[6px] bg-danger-soft p-2 text-[12px] text-danger">
          <CircleAlert :size="14" /> {{ catalogError }}
        </div>
        <div class="min-h-[120px] flex-1 overflow-y-auto rounded-[6px] border border-line">
          <label
            v-for="item in catalogItems"
            :key="item.mcpId"
            class="flex cursor-pointer items-start gap-2.5 border-b border-line px-3 py-2.5 last:border-b-0"
            :class="catalogSelected.includes(item.mcpId) ? 'bg-primary-soft' : 'bg-surface'"
          >
            <Checkbox
              class="mt-0.5"
              :model-value="catalogSelected.includes(item.mcpId)"
              :disabled="!catalogSelected.includes(item.mcpId) && catalogSelected.length >= 5"
              @update:model-value="toggleCatalogItem(item)"
            />
            <span class="flex min-w-0 flex-1 flex-col gap-0.5">
              <span class="flex min-w-0 items-center gap-1.5">
                <strong class="truncate text-[12px]">{{ item.name }}</strong>
                <code class="truncate font-mono text-[12px] text-subtle">{{ item.mcpId }}</code>
                <em class="ml-auto shrink-0 not-italic text-[12px] text-subtle">v{{ item.version }} · {{ item.toolCount }} 工具</em>
              </span>
              <small class="line-clamp-2 text-[12px] leading-[1.5] text-subtle">{{ item.description || '暂无说明' }}</small>
              <span class="flex flex-wrap gap-1">
                <i v-for="tag in item.tags" :key="tag" class="not-italic rounded-[4px] bg-[var(--surface-3)] px-1.5 py-0.5 text-[12px] text-muted">{{ tag }}</i>
              </span>
            </span>
          </label>
          <div v-if="!catalogItems.length && !catalogLoading" class="flex min-h-[120px] items-center justify-center px-4 text-center text-[12px] text-subtle">
            {{ catalogSearched ? '没有匹配的插件' : '输入目录地址后点击搜索' }}
          </div>
          <div v-if="catalogNextCursor" class="flex justify-center border-t border-line p-2">
            <Button variant="link" size="xs" class="text-[12px]" :disabled="catalogLoading" @click="searchCatalogPage(false)">加载更多</Button>
          </div>
        </div>
        <div class="flex flex-col gap-[7px]">
          <Label for="mcp-catalog-secret">凭据引用</Label>
          <Input id="mcp-catalog-secret" v-model="catalogSecretRef" placeholder="secret://env/PLUGIN_API_KEY" />
          <span class="text-[12px] leading-[1.55] text-subtle">导入后所有连接共用该引用，不会保存明文。</span>
        </div>
        <div v-if="catalogResults.length" class="rounded-[6px] border border-line">
          <div
            v-for="result in catalogResults"
            :key="result.mcpId"
            class="flex items-center gap-2 border-b border-line px-2.5 py-1.5 text-[12px] last:border-b-0"
          >
            <span class="h-1.5 w-1.5 rounded-full" :class="result.status === 'created' ? 'bg-success' : result.status === 'skipped' ? 'bg-warning' : 'bg-danger'" />
            <strong class="font-mono">{{ result.mcpId }}</strong>
            <span class="text-subtle">{{ result.status === 'created' ? '已创建' : result.status === 'skipped' ? '已存在，跳过' : result.message || '导入失败' }}</span>
          </div>
        </div>
      </div>
      <DialogFooter class="mt-4">
        <DialogClose as-child><Button variant="outline">关闭</Button></DialogClose>
        <Button :disabled="!catalogSelected.length || catalogImporting" @click="importSelected">
          <LoaderCircle v-if="catalogImporting" :size="14" class="animate-spin" />
          {{ catalogImporting ? '导入中' : catalogSelected.length ? `导入 ${catalogSelected.length} 个插件` : '导入插件' }}
        </Button>
      </DialogFooter>
    </DialogContent>
  </Dialog>

  <Dialog :open="toolConsoleOpen && Boolean(activeTool)" @update:open="(open) => !open && (toolConsoleOpen = false)">
    <DialogContent
      v-if="activeTool"
      class="left-auto top-0 flex h-full max-h-none w-[min(620px,100vw)] translate-0 flex-col gap-0 rounded-none border-y-0 border-r-0 p-0"
      :show-close="false"
    >
      <div class="flex min-h-[62px] items-center justify-between gap-3.5 border-b border-line px-4 py-3">
        <div>
          <DialogTitle class="text-[16px]">{{ activeTool.name }}</DialogTitle>
          <DialogDescription class="mt-1">{{ selectedServer?.name }} · 测试调用，不写入工作流</DialogDescription>
        </div>
        <Button variant="ghost" size="icon" @click="toolConsoleOpen = false"><X :size="16" /></Button>
      </div>
      <div class="flex-1 overflow-y-auto p-4">
        <div class="flex items-start gap-2 rounded-[6px] bg-info-soft px-2.5 py-2 text-[12px] leading-[1.5] text-info">
          <Info :size="14" />
          <span>测试调用只验证连接、参数与结果 envelope，不会创建工作流运行或持久化输入。</span>
        </div>
        <div v-if="activeTool.destructive" class="mt-2.5 flex items-start gap-2 rounded-[6px] border border-warning/30 bg-warning-soft p-2.5 text-[12px] leading-[1.5] text-warning">
          <CircleAlert :size="14" />
          <div class="flex items-start gap-2">
            <Checkbox id="mcp-destructive-confirm" v-model="destructiveConfirmed" class="mt-0.5" />
            <Label for="mcp-destructive-confirm" class="font-normal leading-[1.5] text-warning">
            我确认这是写操作；测试结果不会清理远端已产生的副作用。
            </Label>
          </div>
        </div>
        <section class="mt-3">
          <div class="mb-2 flex items-center justify-between gap-2">
            <strong class="font-mono text-[12px]">arguments</strong>
            <Button variant="link" size="xs" class="text-[12px]" @click="formatToolArgs">格式化</Button>
          </div>
          <Textarea v-model="toolArgsText" class="min-h-[170px] rounded-[6px] border-0 bg-[var(--code-bg)] p-2.5 font-mono text-[12px] leading-[1.6] text-[#d8dbe5]" rows="8" spellcheck="false" />
          <div v-if="toolArgError" class="mt-2 flex items-center gap-1.5 rounded-[6px] bg-danger-soft p-2 text-[12px] text-danger"><CircleAlert :size="13" /> {{ toolArgError }}</div>
        </section>
        <Button class="mt-2.5 !h-[34px] w-full text-[12px]" :disabled="toolRunning || (activeTool.destructive && !destructiveConfirmed)" @click="executeTool">
          <LoaderCircle v-if="toolRunning" :size="14" class="animate-spin" />
          <Play v-else :size="14" />
          {{ toolRunning ? '调用中' : '执行测试调用' }}
        </Button>

        <section v-if="toolResult" class="mt-3">
          <div class="mb-2 flex items-center justify-between gap-2">
            <strong class="font-mono text-[12px]">result envelope</strong>
            <span class="text-[12px] text-subtle">{{ toolDuration }} ms</span>
          </div>
          <pre class="m-0 max-h-[260px] overflow-auto rounded-[6px] bg-[var(--code-bg)] p-2.5 font-mono text-[12px] leading-[1.6] text-[#d8dbe5]">{{ toolResult }}</pre>
        </section>

        <section class="mt-3">
          <div class="mb-2 flex items-center justify-between gap-2">
            <strong class="font-mono text-[12px]">inputSchema</strong>
            <Button variant="link" size="xs" class="text-[12px]" @click="copyText(toolSchemaText)">复制</Button>
          </div>
          <pre class="m-0 max-h-[260px] overflow-auto rounded-[6px] bg-[var(--code-bg)] p-2.5 font-mono text-[12px] leading-[1.6] text-[#d8dbe5]">{{ toolSchemaText }}</pre>
        </section>
      </div>
      <div class="flex justify-end gap-2 border-t border-line bg-[var(--surface-2)] px-4 py-3">
        <Button variant="outline" @click="toolConsoleOpen = false">关闭</Button>
        <Button :disabled="toolRunning" @click="executeTool">执行</Button>
      </div>
    </DialogContent>
  </Dialog>

  <Dialog v-model:open="settingsOpen">
      <DialogContent class="w-[min(470px,calc(100vw-28px))]">
        <DialogTitle class="m-0 text-[17px] font-700">MCP 网关设置</DialogTitle>
        <DialogDescription class="mb-[13px] mt-1.5 text-[12px] leading-[1.6] text-subtle">
          默认要求 Bearer 或 API Key；仅本地开发可显式开启匿名访问。
        </DialogDescription>
        <div class="grid grid-cols-2 gap-px overflow-hidden rounded-[6px] border border-line bg-line">
          <div class="flex min-h-[42px] flex-col gap-0.5 bg-[var(--surface-2)] px-2.5 py-2 text-[12px]"><span class="text-subtle">MCP 地址</span><strong class="font-mono text-muted">{{ mcpHost }}</strong></div>
          <div class="flex min-h-[42px] flex-col gap-0.5 bg-[var(--surface-2)] px-2.5 py-2 text-[12px]"><span class="text-subtle">协议</span><strong class="text-muted">Streamable HTTP</strong></div>
          <div class="flex min-h-[42px] flex-col gap-0.5 bg-[var(--surface-2)] px-2.5 py-2 text-[12px]"><span class="text-subtle">stdio</span><strong class="text-muted">仅自托管 worker</strong></div>
          <div class="flex min-h-[42px] flex-col gap-0.5 bg-[var(--surface-2)] px-2.5 py-2 text-[12px]"><span class="text-subtle">远端内网访问</span><strong class="text-danger">默认拒绝</strong></div>
        </div>
        <div class="mt-3 flex items-start gap-2 rounded-[6px] bg-warning-soft p-2.5 text-[12px] leading-[1.5] text-warning">
          <ShieldCheck :size="14" />
          <span>OAuth、Resources、Prompts 与自动健康巡检属于 P1，当前未接入。</span>
        </div>
        <DialogFooter class="mt-5">
          <DialogClose as-child><Button variant="outline">关闭</Button></DialogClose>
        </DialogFooter>
      </DialogContent>
  </Dialog>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue'
import { RouterLink, useRouter } from 'vue-router'
import {
  Cable,
  CircleAlert,
  Copy,
  ExternalLink,
  Info,
  Link2,
  LoaderCircle,
  PackagePlus,
  Play,
  Plus,
  RefreshCw,
  Search,
  Server,
  Settings2,
  ShieldCheck,
  Store,
  X,
} from 'lucide-vue-next'
import {
  Button,
  Checkbox,
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogTitle,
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
import PageHeaderActions from '@/components/PageHeaderActions.vue'
import StatusBadge from '@/components/StatusBadge.vue'
import McpManualAddView from './mcp/components/McpManualAddView.vue'
import McpMarketView from './mcp/components/McpMarketView.vue'
import {
  canEnableMcpConnection,
  canSyncMcpConnection,
  toggleToolAllowlist,
} from './mcp/utils'
import {
  buildMcpEndpoint,
  endpointHost,
  resolveRuntimeApiOrigin,
} from '@/utils/publicEndpoint'
import {
  callMcpTool,
  createMcpServer,
  getWorkflowMcpExposure,
  importMcpServersFromCatalog,
  listMcpCalls,
  listMcpServersPage,
  listMcpTools,
  searchMcpCatalog,
  listWorkflows,
  testMcpServer,
  updateMcpServer,
  upsertWorkflowMcpExposure,
  type McpCatalogImportResult,
  type McpCatalogItem,
  type McpCallDto,
  type McpServerDto,
  type WorkflowMcpExposureDto,
} from '@/services/reflowApi'

interface McpServerItem {
  id: string
  name: string
  slug: string
  endpoint: string
  transport: 'streamable-http' | 'sse' | 'stdio'
  status: McpServerDto['status']
  enabled: boolean
  provisioningStatus?: McpServerDto['provisioningStatus']
  tools: number
  calls: number
  latencyMs: number
  secretRef: string
  allowlist: string[]
}

interface McpToolItem {
  id: string
  name: string
  title: string
  description: string
  readOnly: boolean
  destructive: boolean
  calls: number
  latencyMs: number
  schema: Record<string, unknown>
  schemaHash: string
  enabled: boolean
}

interface WorkflowToolRow {
  id: string
  workflowId: string
  name: string
  title: string
  description: string
  version: number
  versionId: string
  enabled: boolean
  authMode: WorkflowMcpExposureDto['authMode']
  tokenMask: string
  outputMode: WorkflowMcpExposureDto['outputMode']
  timeoutMs: number
  maxConcurrency: number
}

const router = useRouter()
const mcpEndpoint = buildMcpEndpoint(resolveRuntimeApiOrigin())
const mcpHost = endpointHost(mcpEndpoint)
const serverList = ref<McpServerItem[]>([])
const view = ref<'market' | 'connections' | 'manual'>('market')
const viewTabs = [
  { value: 'market' as const, label: 'MCP 市场', icon: Store },
  { value: 'connections' as const, label: '我的连接', icon: Server },
  { value: 'manual' as const, label: '手动添加', icon: Cable },
]
const allServerTools = ref<Record<string, McpToolItem[]>>({})
const selectedServerId = ref('')
const serverSearch = ref('')
const serverStatus = ref('all')
const nextCursor = ref<string | undefined>()
const totalServers = ref(0)
const loadingMore = ref(false)
const loadMoreSentinel = ref<HTMLElement | null>(null)
const pageSize = 30
const clientTab = ref<'Claude' | 'Cursor' | 'Codex'>('Claude')
const clientOptions: Array<'Claude' | 'Cursor' | 'Codex'> = ['Claude', 'Cursor', 'Codex']
const addOpen = ref(false)
const settingsOpen = ref(false)
const testingAll = ref(false)
const loading = ref(false)
const mcpError = ref('')
const schemaRefreshed = ref('尚未加载工具目录')
const newServer = reactive({
  name: '',
  slug: '',
  transport: 'streamable-http' as McpServerItem['transport'],
  endpoint: '',
  authType: 'none' as 'none' | 'bearer' | 'api-key',
  secretRef: '',
  allowlist: '',
})
const serverEndpoint = computed(() => newServer.endpoint)
const serverEndpointPlaceholder = computed(() =>
  newServer.transport === 'stdio' ? 'npx -y @example/mcp' : 'https://mcp.example.com',
)
const serverSecretRef = computed(() => newServer.secretRef)
const serverAllowlist = computed(() => newServer.allowlist)
const newServerError = ref('')
const toolConsoleOpen = ref(false)
const activeToolName = ref('')
const toolArgsText = ref('{}')
const toolArgError = ref('')
const toolRunning = ref(false)
const toolResult = ref('')
const toolDuration = ref(0)
const destructiveConfirmed = ref(false)
const workflowToolRows = ref<WorkflowToolRow[]>([])
const recentCallRows = ref<McpCallDto[]>([])
const catalogOpen = ref(false)
const catalogUrl = ref('http://127.0.0.1:8790')
const catalogQuery = ref('')
const catalogLoading = ref(false)
const catalogSearched = ref(false)
const catalogError = ref('')
const catalogItems = ref<McpCatalogItem[]>([])
const catalogNextCursor = ref<string | undefined>()
const catalogTotal = ref(0)
const catalogSelected = ref<string[]>([])
const catalogSecretRef = ref('secret://env/PLUGIN_API_KEY')
const catalogImporting = ref(false)
const catalogResults = ref<McpCatalogImportResult['items']>([])
const recentCalls = computed(() => {
  return recentCallRows.value.map((call) => ({
    id: call.id,
    runId: call.runId ?? '',
    tool: call.toolName,
    client: call.clientId ?? 'unknown',
    status: call.status,
    duration: call.durationMs === undefined ? '—' : `${call.durationMs}ms`,
    at: call.at,
  }))
})
const selectedServer = computed(() => serverList.value.find((server) => server.id === selectedServerId.value))
/**
 * 统计已启用且通过最近健康检查的 Server。
 */
const healthyServers = computed(() =>
  serverList.value.filter((server) => server.enabled && server.status === 'healthy').length,
)
/**
 * 统计已启用但处于降级、离线或错误状态的 Server。
 */
const serverIssueCount = computed(() =>
  serverList.value.filter((server) => server.enabled && server.status !== 'healthy').length,
)
/**
 * 统计已被用户停用的 Server，与异常状态分开展示。
 */
const disabledServerCount = computed(() =>
  serverList.value.filter((server) => !server.enabled).length,
)
const totalTools = computed(() => serverList.value.reduce((total, server) => total + server.tools, 0))
const loadedToolCount = computed(() =>
  Object.values(allServerTools.value).flat().length,
)
const totalCalls = computed(() => serverList.value.reduce((total, server) => total + server.calls, 0))
const averageLatency = computed(() => {
  const values = serverList.value.map((server) => server.latencyMs).filter(Boolean).sort((a, b) => a - b)
  if (!values.length) return 0
  return Math.round(values.reduce((sum, value) => sum + value, 0) / values.length)
})
const selectedTools = computed<McpToolItem[]>(() =>
  selectedServerId.value ? allServerTools.value[selectedServerId.value] ?? [] : [],
)
const enabledToolCount = computed(() =>
  selectedTools.value.filter((tool) => tool.enabled).length,
)
const activeTool = computed(() => selectedTools.value.find((tool) => tool.name === activeToolName.value))
const toolSchemaText = computed(() => JSON.stringify(activeTool.value?.schema ?? {}, null, 2))
const schemaHash = computed(() => activeTool.value?.schemaHash ?? '暂无 schema')
const enabledWorkflowTools = computed(() => workflowToolRows.value.filter((tool) => tool.enabled).length)
const clientJson = computed(() => {
  const config = {
    mcpServers: {
      'ai-reflow': {
        url: mcpEndpoint,
        headers: {
          Authorization: 'Bearer ${AI_REFLOW_MCP_TOKEN}',
        },
      },
    },
  }
  if (clientTab.value === 'Codex') {
    return JSON.stringify(
      {
        mcpServers: {
          ...config.mcpServers,
          headers: { Authorization: 'Bearer ${AI_REFLOW_MCP_TOKEN}', 'X-Client': 'codex' },
        },
      },
      null,
      2,
    )
  }
  if (clientTab.value === 'Cursor') {
    return JSON.stringify(
      {
        mcpServers: {
          'ai-reflow': {
            url: mcpEndpoint,
            transport: 'streamable-http',
            env: { AI_REFLOW_MCP_TOKEN: '${env:AI_REFLOW_MCP_TOKEN}' },
          },
        },
      },
      null,
      2,
    )
  }
  return JSON.stringify(config, null, 2)
})

watch(selectedServerId, (serverId) => {
  if (serverId) void loadServerTools(serverId)
})

let searchTimer: ReturnType<typeof setTimeout> | undefined
let loadMoreObserver: IntersectionObserver | undefined

onMounted(() => {
  void loadPage()
  loadMoreObserver = new IntersectionObserver(
    (entries) => {
      if (entries.some((entry) => entry.isIntersecting)) void loadMoreServers()
    },
    { rootMargin: '240px' },
  )
  watch(
    loadMoreSentinel,
    (element) => {
      loadMoreObserver?.disconnect()
      if (element) loadMoreObserver?.observe(element)
    },
    { flush: 'post' },
  )
})

onBeforeUnmount(() => {
  loadMoreObserver?.disconnect()
  if (searchTimer) clearTimeout(searchTimer)
})

watch(serverSearch, () => {
  if (searchTimer) clearTimeout(searchTimer)
  searchTimer = setTimeout(() => {
    void loadPage()
  }, 300)
})

watch(serverStatus, () => {
  void loadPage()
})

/**
 * 将服务端 MCP Server DTO 映射为页面状态。
 *
 * @param server 真实 Server DTO。
 * @returns 页面 Server。
 */
function toServerItem(server: McpServerDto): McpServerItem {
  return {
    id: server.id,
    name: server.name,
    slug: server.slug,
    endpoint: server.endpoint,
    transport: server.transport,
    status: server.status,
    enabled: server.enabled,
    provisioningStatus: server.provisioningStatus,
    tools: server.tools,
    calls: server.calls,
    latencyMs: server.latencyMs,
    secretRef: server.secretRef ?? '',
    allowlist: server.allowlist,
  }
}

/**
 * 查询真实 Server、工具缓存、入站暴露与调用审计。
 */
async function loadPage() {
  if (loading.value) return
  loading.value = true
  mcpError.value = ''
  try {
    const [page, calls] = await Promise.all([
      listMcpServersPage({
        search: serverSearch.value.trim() || undefined,
        status: serverStatus.value === 'all' ? undefined : serverStatus.value,
        limit: pageSize,
      }),
      listMcpCalls({ direction: 'inbound', limit: 4 }),
    ])
    serverList.value = page.items.map(toServerItem)
    nextCursor.value = page.nextCursor
    totalServers.value = page.total
    recentCallRows.value = calls
    allServerTools.value = {}
    if (!serverList.value.some((server) => server.id === selectedServerId.value)) {
      selectedServerId.value = serverList.value[0]?.id ?? ''
    } else if (selectedServerId.value) {
      await loadServerTools(selectedServerId.value)
    }
    await loadWorkflowExposures()
  } catch (error) {
    mcpError.value = error instanceof Error ? error.message : 'MCP 数据加载失败。'
  } finally {
    loading.value = false
  }
}

/**
 * 市场或手动连接完成后切回连接管理，并选中新连接。
 */
async function showConnections(connection?: McpServerDto) {
  await loadPage()
  if (connection) selectedServerId.value = connection.id
  view.value = 'connections'
}

/**
 * 重新加载第一页，保留当前搜索与状态筛选。
 */
function reloadServers() {
  void loadPage()
}

/**
 * 按游标追加下一页 Server。
 */
async function loadMoreServers() {
  if (loadingMore.value || loading.value || !nextCursor.value) return
  loadingMore.value = true
  mcpError.value = ''
  try {
    const page = await listMcpServersPage({
      search: serverSearch.value.trim() || undefined,
      status: serverStatus.value === 'all' ? undefined : serverStatus.value,
      cursor: nextCursor.value,
      limit: pageSize,
    })
    const existing = new Set(serverList.value.map((server) => server.id))
    serverList.value = [
      ...serverList.value,
      ...page.items.map(toServerItem).filter((server) => !existing.has(server.id)),
    ]
    nextCursor.value = page.nextCursor
    totalServers.value = page.total
  } catch (error) {
    mcpError.value = error instanceof Error ? error.message : 'MCP 列表加载更多失败。'
  } finally {
    loadingMore.value = false
  }
}

/**
 * 加载指定 Server 工具缓存。
 *
 * @param serverId Server ID。
 */
async function loadServerTools(serverId: string) {
  try {
    const tools = (await listMcpTools(serverId)).map(toToolItem)
    allServerTools.value = { ...allServerTools.value, [serverId]: tools }
    const server = serverList.value.find((item) => item.id === serverId)
    schemaRefreshed.value = server?.tools
      ? `缓存 ${server.tools} 个工具`
      : '当前 Server 没有工具缓存'
  } catch (error) {
    mcpError.value = error instanceof Error ? error.message : '工具目录加载失败。'
  }
}

/**
 * 将工具 DTO 映射为页面工具。
 *
 * @param tool 后端工具缓存 DTO。
 * @returns 页面工具。
 */
function toToolItem(tool: {
  id: string
  name: string
  title: string
  description: string
  readOnly: boolean
  destructive: boolean
  calls: number
  latencyMs: number
  schema: Record<string, unknown>
  schemaHash: string
  enabled: boolean
}): McpToolItem {
  return {
    id: tool.id,
    name: tool.name,
    title: tool.title,
    description: tool.description,
    readOnly: tool.readOnly,
    destructive: tool.destructive,
    calls: tool.calls,
    latencyMs: tool.latencyMs,
    schema: tool.schema,
    schemaHash: tool.schemaHash,
    enabled: tool.enabled,
  }
}

/**
 * 查询每个工作流的入站暴露，只展示已配置项。
 */
async function loadWorkflowExposures() {
  const workflows = await listWorkflows()
  const responses = await Promise.all(workflows.map(async (workflow) => {
    try {
      return await getWorkflowMcpExposure(workflow.id)
    } catch {
      return null
    }
  }))
  workflowToolRows.value = responses
    .filter((response): response is NonNullable<typeof response> => Boolean(response?.exposure))
    .map((response) => toWorkflowToolRow(response.exposure!))
}

/**
 * 将入站暴露 DTO 映射为页面行。
 *
 * @param exposure 入站暴露 DTO。
 * @returns 页面工作流工具。
 */
function toWorkflowToolRow(exposure: WorkflowMcpExposureDto): WorkflowToolRow {
  return {
    id: exposure.id,
    workflowId: exposure.workflowId,
    name: exposure.toolName,
    title: exposure.title,
    description: exposure.description,
    version: exposure.workflowVersion,
    versionId: exposure.workflowVersionId,
    enabled: exposure.enabled,
    authMode: exposure.authMode,
    tokenMask: exposure.authMode === 'none'
      ? '无需认证'
      : exposure.tokenMasked ?? '未配置令牌',
    outputMode: exposure.outputMode,
    timeoutMs: exposure.timeoutMs,
    maxConcurrency: exposure.maxConcurrency,
  }
}

/**
 * 启用或停用 MCP Server，并恢复可重试的降级状态。
 * @param server 目标 MCP Server。
 */
async function toggleServer(server: McpServerItem) {
  mcpError.value = ''
  if (
    !server.enabled
    && !canEnableMcpConnection(server.provisioningStatus)
  ) {
    mcpError.value = '连接尚未通过测试，不能启用。'
    return
  }
  try {
    await updateMcpServer(server.id, { enabled: !server.enabled })
    await loadPage()
  } catch (error) {
    mcpError.value = error instanceof Error ? error.message : 'Server 状态更新失败。'
  }
}

/**
 * 更新当前连接的工具白名单，让用户在启用连接前确认可用工具。
 */
async function toggleTool(tool: McpToolItem) {
  if (!selectedServer.value) return
  mcpError.value = ''
  try {
    await updateMcpServer(selectedServer.value.id, {
      toolAllowlist: toggleToolAllowlist(selectedTools.value, tool.name),
    })
    await loadServerTools(selectedServer.value.id)
  } catch (error) {
    mcpError.value = error instanceof Error ? error.message : '工具白名单更新失败。'
  }
}

/** 批量执行真实连接测试并刷新工具目录。 */
async function testAllServers() {
  if (testingAll.value) return
  const syncTargets = serverList.value.filter(canSyncMcpConnection)
  if (!syncTargets.length) {
    schemaRefreshed.value = '没有可同步的已启用连接'
    return
  }
  testingAll.value = true
  mcpError.value = ''
  try {
    const results = await Promise.allSettled(
      syncTargets.map((server) => testMcpServer(server.id)),
    )
    const failures = results.filter((result) => result.status === 'rejected').length
    schemaRefreshed.value = failures
      ? `同步完成，${failures} 个 Server 测试失败`
      : '同步完成，工具目录已刷新'
    await loadPage()
  } catch (error) {
    mcpError.value = error instanceof Error ? error.message : 'MCP 同步失败。'
  } finally {
    testingAll.value = false
  }
}

/** 刷新工具 schema 摘要并展示同步状态。 */
async function refreshSchema() {
  if (!selectedServer.value || testingAll.value) return
  testingAll.value = true
  mcpError.value = ''
  schemaRefreshed.value = '正在刷新…'
  try {
    await testMcpServer(selectedServer.value.id)
    await loadServerTools(selectedServer.value.id)
    schemaRefreshed.value = '工具目录已刷新'
    await loadPage()
  } catch (error) {
    mcpError.value = error instanceof Error ? error.message : 'schema 刷新失败。'
  } finally {
    testingAll.value = false
  }
}

/** 更新 MCP Server endpoint 或 command。 */
function setServerEndpoint(value: string | number) {
  newServer.endpoint = String(value)
}

/** 更新 MCP Server 凭证引用。 */
function setServerSecretRef(value: string | number) {
  newServer.secretRef = String(value)
}

/** 更新 MCP Server host 白名单。 */
function setServerAllowlist(value: string | number) {
  newServer.allowlist = String(value)
}

/** 校验表单并添加外部 MCP Server。 */
async function addServer() {
  newServerError.value = ''
  if (!newServer.name.trim() || !newServer.slug.trim() || !newServer.endpoint.trim()) {
    newServerError.value = '名称、slug 与 endpoint / command 必填。'
    return
  }
  if (serverList.value.some((server) => server.slug === newServer.slug.trim())) {
    newServerError.value = 'slug 已存在，请换一个唯一标识。'
    return
  }
  if (newServer.transport === 'stdio') {
    newServerError.value = 'stdio 只允许在自托管 worker 中启动，浏览器端不能直接执行命令。'
    return
  }
  const secretRef = newServer.secretRef.trim()
  if (newServer.authType !== 'none' && !secretRef) {
    newServerError.value = '选择认证方式后必须填写 secret:// 凭据引用。'
    return
  }
  if (newServer.authType === 'bearer' && !/^secret:\/\/env\/[A-Za-z_][A-Za-z0-9_]*$/.test(secretRef)) {
    newServerError.value = 'Bearer 鉴权目前只支持 secret://env/变量名 形式的凭据引用。'
    return
  }
  try {
    const created = await createMcpServer({
      name: newServer.name.trim(),
      slug: newServer.slug.trim(),
      transport: newServer.transport,
      endpoint: newServer.endpoint.trim(),
      authType: newServer.authType,
      secretRef: secretRef || undefined,
      headers:
        newServer.authType === 'bearer' && secretRef
          ? { Authorization: secretRef }
          : undefined,
      allowlist: newServer.allowlist
        .split(',')
        .map((item) => item.trim())
        .filter(Boolean),
    })
    addOpen.value = false
    Object.assign(newServer, {
      name: '',
      slug: '',
      transport: 'streamable-http',
      endpoint: '',
      authType: 'none',
      secretRef: '',
      allowlist: '',
    })
    await loadPage()
    selectedServerId.value = created.id
  } catch (error) {
    newServerError.value = error instanceof Error ? error.message : 'MCP Server 创建失败。'
  }
}

/** 打开从插件目录导入的对话框。 */
function openCatalogImport() {
  catalogOpen.value = true
  catalogError.value = ''
  catalogResults.value = []
  catalogSelected.value = []
}

/**
 * 查询插件目录；reset=true 时替换列表，否则按游标追加。
 *
 * @param reset 是否从第一页重新搜索。
 */
async function searchCatalogPage(reset: boolean) {
  if (catalogLoading.value) return
  const catalogAddress = catalogUrl.value.trim()
  if (!catalogAddress) {
    catalogError.value = '请填写目录地址。'
    return
  }
  catalogLoading.value = true
  catalogError.value = ''
  try {
    const page = await searchMcpCatalog({
      catalogUrl: catalogAddress,
      q: catalogQuery.value.trim() || undefined,
      cursor: reset ? undefined : catalogNextCursor.value,
      limit: 20,
    })
    const existing = new Set(catalogItems.value.map((item) => item.mcpId))
    catalogItems.value = reset
      ? page.items
      : [
          ...catalogItems.value,
          ...page.items.filter((item) => !existing.has(item.mcpId)),
        ]
    catalogNextCursor.value = page.nextCursor
    catalogTotal.value = page.total
    catalogSearched.value = true
  } catch (error) {
    catalogError.value = error instanceof Error ? error.message : '插件目录查询失败。'
  } finally {
    catalogLoading.value = false
  }
}

/**
 * 勾选或取消一个待导入插件，最多 5 个。
 *
 * @param item 目录插件。
 */
function toggleCatalogItem(item: McpCatalogItem) {
  const index = catalogSelected.value.indexOf(item.mcpId)
  if (index >= 0) {
    catalogSelected.value = catalogSelected.value.filter((mcpId) => mcpId !== item.mcpId)
    return
  }
  if (catalogSelected.value.length >= 5) {
    catalogError.value = '一次最多导入 5 个插件。'
    return
  }
  catalogError.value = ''
  catalogSelected.value = [...catalogSelected.value, item.mcpId]
}

/** 批量导入已勾选的插件并刷新 Server 列表。 */
async function importSelected() {
  if (!catalogSelected.value.length || catalogImporting.value) return
  catalogImporting.value = true
  catalogError.value = ''
  try {
    const result = await importMcpServersFromCatalog({
      catalogUrl: catalogUrl.value.trim(),
      mcpIds: [...catalogSelected.value],
      secretRef: catalogSecretRef.value.trim() || undefined,
    })
    catalogResults.value = result.items
    catalogSelected.value = []
    const firstCreated = result.items.find((item) => item.status === 'created')
    await loadPage()
    if (firstCreated?.serverId) selectedServerId.value = firstCreated.serverId
  } catch (error) {
    catalogError.value = error instanceof Error ? error.message : '插件导入失败。'
  } finally {
    catalogImporting.value = false
  }
}

/**
 * 打开工具测试控制台并写入对应示例参数。
 * @param tool 目标 MCP 工具。
 */
function openToolConsole(tool: McpToolItem) {
  activeToolName.value = tool.name
  toolArgsText.value = '{}'
  toolResult.value = ''
  toolArgError.value = ''
  destructiveConfirmed.value = false
  toolConsoleOpen.value = true
}

/** 解析并格式化工具 JSON 参数。 */
function formatToolArgs() {
  try {
    toolArgsText.value = JSON.stringify(JSON.parse(toolArgsText.value), null, 2)
    toolArgError.value = ''
  } catch {
    toolArgError.value = 'arguments 必须是合法 JSON。'
  }
}

/** 校验 JSON 参数后执行一次真实 MCP 工具测试调用。 */
async function executeTool() {
  if (!activeTool.value || toolRunning.value) return
  let args: Record<string, unknown>
  try {
    args = JSON.parse(toolArgsText.value) as Record<string, unknown>
    toolArgError.value = ''
  } catch {
    toolArgError.value = 'arguments 必须是合法 JSON。'
    return
  }
  if (!selectedServer.value) return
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
    toolArgError.value = error instanceof Error ? error.message : 'MCP 工具调用失败。'
  } finally {
    toolRunning.value = false
  }
}

/**
 * 切换已入站暴露工作流工具的启用状态。
 *
 * @param tool 当前工作流工具。
 */
async function toggleWorkflowTool(tool: WorkflowToolRow) {
  mcpError.value = ''
  try {
    await upsertWorkflowMcpExposure(tool.workflowId, {
      workflowVersionId: tool.versionId,
      enabled: !tool.enabled,
      toolName: tool.name,
      title: tool.title,
      description: tool.description,
      outputMode: tool.outputMode,
      visibility: 'private',
      authMode: tool.authMode === 'oauth2' ? 'api-key' : tool.authMode,
      timeoutMs: tool.timeoutMs,
      maxConcurrency: tool.maxConcurrency,
    })
    await loadWorkflowExposures()
  } catch (error) {
    mcpError.value = error instanceof Error ? error.message : '入站工具状态更新失败。'
  }
}

/** 打开当前 Server 首个工具的 schema 控制台。 */
function openToolSchema() {
  if (selectedTools.value[0]) openToolConsole(selectedTools.value[0])
}

/** 打开 MCP 网关设置和协议说明抽屉。 */
function openHelp() {
  settingsOpen.value = true
}

/**
 * 将文本写入系统剪贴板。
 * @param value 待复制文本。
 */
async function copyText(value: string) {
  await navigator.clipboard?.writeText(value)
}

/**
 * 格式化真实调用时间。
 *
 * @param value ISO 时间。
 * @returns 本地时间文本。
 */
function formatDateTime(value: string): string {
  return new Date(value).toLocaleString('zh-CN', {
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  })
}

watch([selectedServerId, activeToolName], () => {
  toolResult.value = ''
})
</script>

