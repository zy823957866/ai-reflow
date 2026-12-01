<template>
  <Dialog :open="open" @update:open="$emit('update:open', $event)">
    <DialogContent
      class="left-auto right-0 top-0 flex h-full max-h-none w-[min(760px,100vw)] translate-0 flex-col gap-0 overflow-hidden rounded-none border-y-0 border-r-0 p-0"
      :show-close="false"
    >
      <header class="flex min-h-[76px] items-center justify-between gap-4 border-b border-line px-5">
        <div class="flex min-w-0 items-center gap-3">
          <span class="flex h-10 w-10 shrink-0 items-center justify-center rounded-[8px] bg-primary-soft text-primary">
            <Plug :size="19" />
          </span>
          <div class="min-w-0">
            <DialogTitle class="truncate text-[17px] font-700 text-ink">
              {{ entry?.title || entry?.name || 'MCP Server' }}
            </DialogTitle>
            <DialogDescription class="mt-1 block truncate text-[12px] text-subtle">
              {{ entry?.publisher }} · {{ entry ? marketSourceLabel(entry.source.kind) : '' }} · {{ entry ? marketVersionLabel(entry.latestVersion) : '' }}
            </DialogDescription>
          </div>
        </div>
        <DialogClose as-child>
          <Button variant="ghost" size="icon" title="关闭 MCP 详情" aria-label="关闭 MCP 详情">
            <X :size="16" />
          </Button>
        </DialogClose>
      </header>

      <div v-if="loading" class="flex flex-1 items-center justify-center gap-2 text-[12px] text-subtle">
        <LoaderCircle :size="20" class="animate-spin text-primary" />
        正在读取 MCP 条目
      </div>

      <div v-else-if="entry" class="min-h-0 flex-1 overflow-y-auto px-5 py-4">
        <div class="flex flex-wrap items-center gap-2">
          <span
            class="inline-flex items-center gap-1 rounded-[5px] px-2 py-1 text-[11px] font-600"
            :class="entryData.publisherVerified ? 'bg-success-soft text-success' : 'bg-warning-soft text-warning'"
          >
            <ShieldCheck :size="11" />
            {{ entryData.publisherVerified ? '发布方已验证' : '发布方未验证' }}
          </span>
          <span
            class="rounded-[5px] px-2 py-1 text-[11px] font-600"
            :class="marketRiskClass(entryData.riskLevel)"
          >
            {{ marketRiskLabel(entryData.riskLevel) }}
          </span>
          <span
            v-for="transport in entryData.transportKinds"
            :key="transport"
            class="rounded-[5px] bg-[var(--surface-3)] px-2 py-1 text-[11px] text-subtle"
          >
            {{ marketTransportLabel(transport) }}
          </span>
          <span
            v-if="connection"
            class="rounded-[5px] px-2 py-1 text-[11px]"
            :class="connection.provisioningStatus === 'failed'
              ? 'bg-danger-soft text-danger'
              : 'bg-success-soft text-success'"
          >
            当前连接：{{ provisioningStatusLabel(connection.provisioningStatus) }}
          </span>
        </div>

        <p class="mb-0 mt-4 text-[12px] leading-[1.7] text-muted">
          {{ entryData.description || '该条目暂未提供说明。' }}
        </p>

        <div class="mt-4 rounded-[7px] border border-warning/30 bg-warning-soft p-3 text-[12px] leading-[1.6] text-warning">
          <div class="flex items-start gap-2">
            <ShieldCheck :size="15" class="mt-0.5 shrink-0" />
            <span>发布方已验证不代表安全扫描通过。连接前请核对发布方、权限范围与工具副作用。</span>
          </div>
        </div>

        <div v-if="successResult" class="mt-4 rounded-[7px] border border-success/30 bg-success-soft p-4">
          <div class="flex items-start gap-2.5">
            <CircleCheck :size="19" class="mt-0.5 shrink-0 text-success" />
            <div class="min-w-0">
              <strong class="block text-[13px] text-success">连接已测试，确认后可在我的连接中启用</strong>
              <p class="mb-0 mt-1 text-[12px] leading-[1.6] text-muted">
                已发现 {{ successToolCount }} 个工具。连接当前保持停用，避免工作流在确认前调用。
              </p>
              <Button
                size="sm"
                class="mt-3 h-8 text-[12px]"
                @click="$emit('view-connections')"
              >
                查看我的连接
                <ArrowRight :size="13" />
              </Button>
            </div>
          </div>
        </div>

        <div
          v-else-if="connectResult && !connectResult.test.ok"
          class="mt-4 rounded-[7px] border border-danger/25 bg-danger-soft p-3 text-[12px] leading-[1.6] text-danger"
        >
          <div class="flex items-start gap-2">
            <CircleAlert :size="15" class="mt-0.5 shrink-0" />
            <div>
              <strong class="block">连接测试未通过</strong>
              <span>{{ phaseLabel(connectResult.test.phase) }}：{{ connectResult.test.error.message }}</span>
            </div>
          </div>
        </div>

        <section class="mt-5 rounded-[7px] border border-line">
          <div class="flex items-center justify-between gap-2 border-b border-line px-4 py-3">
            <div>
              <h3 class="m-0 text-[13px] font-650 text-ink">连接配置</h3>
              <p class="mb-0 mt-1 text-[11px] text-subtle">
                endpoint 只提交给当前工作区的服务端，浏览器不会直接连接 MCP。
              </p>
            </div>
            <span class="shrink-0 text-[11px] text-subtle">{{ entryData.authKinds.map(marketAuthLabel).join(' / ') }}</span>
          </div>

          <div class="grid gap-3 p-4 sm:grid-cols-2">
            <div class="flex min-w-0 flex-col gap-1.5">
              <Label for="mcp-market-name">连接名称</Label>
              <Input id="mcp-market-name" v-model="form.name" autocomplete="off" />
            </div>
            <div class="flex min-w-0 flex-col gap-1.5">
              <Label for="mcp-market-slug">唯一标识</Label>
              <Input
                id="mcp-market-slug"
                v-model="form.slug"
                class="font-mono"
                autocomplete="off"
                placeholder="lowercase-slug"
              />
            </div>
            <div class="flex min-w-0 flex-col gap-1.5">
              <Label for="mcp-market-version">版本</Label>
              <Select v-model="selectedVersion">
                <SelectTrigger id="mcp-market-version" class="w-full text-[12px]" aria-label="连接版本">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem
                    v-for="version in entry.versions"
                    :key="version.version"
                    :value="version.version"
                  >
                    {{ marketVersionLabel(version.version) }}
                  </SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div class="flex min-w-0 flex-col gap-1.5">
              <Label for="mcp-market-transport">传输协议</Label>
              <Select v-model="form.transport">
                <SelectTrigger id="mcp-market-transport" class="w-full text-[12px]" aria-label="传输协议">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="streamable-http">Streamable HTTP</SelectItem>
                  <SelectItem value="sse">SSE</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div class="flex min-w-0 flex-col gap-1.5 sm:col-span-2">
              <Label for="mcp-market-endpoint">
                {{ entryData.template?.endpointLabel || '远程 MCP 地址' }}
              </Label>
              <Input
                id="mcp-market-endpoint"
                v-model="form.endpoint"
                class="font-mono text-[12px]"
                :placeholder="entryData.template?.endpointPlaceholder || 'https://mcp.example.com/mcp'"
                autocomplete="off"
                spellcheck="false"
              />
              <span class="text-[11px] leading-[1.5] text-subtle">
                {{ form.endpointIsSecret ? '完整地址可能含凭证，只由服务端加密保存。' : '仅支持 HTTPS 远程地址。' }}
              </span>
            </div>
            <div class="flex min-w-0 flex-col gap-1.5">
              <Label for="mcp-market-auth">认证方式</Label>
              <Select v-model="form.authType">
                <SelectTrigger id="mcp-market-auth" class="w-full text-[12px]" aria-label="认证方式">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem
                    v-for="auth in authOptions"
                    :key="auth"
                    :value="auth"
                  >
                    {{ marketAuthLabel(auth) }}
                  </SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div v-if="form.authType === 'bearer'" class="flex min-w-0 flex-col gap-1.5">
              <Label for="mcp-market-token">Bearer Token</Label>
              <Input
                id="mcp-market-token"
                v-model="form.token"
                type="password"
                autocomplete="new-password"
                placeholder="只发送一次并由服务端加密"
              />
            </div>
            <div
              v-else-if="form.authType === 'custom-header'"
              class="flex min-w-0 flex-col gap-2 sm:col-span-2"
            >
              <div class="flex items-center justify-between gap-2">
                <Label>自定义 Header</Label>
                <Button variant="link" size="xs" class="text-[11px]" @click="addHeader">
                  <Plus :size="12" />
                  添加 Header
                </Button>
              </div>
              <div
                v-for="(header, index) in form.headers"
                :key="index"
                class="grid gap-2 sm:grid-cols-[minmax(0,0.8fr)_minmax(0,1.2fr)_28px]"
              >
                <Input v-model="header.name" placeholder="Header 名称" autocomplete="off" />
                <Input
                  v-model="header.value"
                  type="password"
                  placeholder="Header 值"
                  autocomplete="new-password"
                />
                <Button
                  variant="ghost"
                  size="icon-sm"
                  class="!h-9 !w-9 text-subtle"
                  title="移除 Header"
                  aria-label="移除 Header"
                  :disabled="form.headers.length === 1"
                  @click="removeHeader(index)"
                >
                  <Trash2 :size="13" />
                </Button>
              </div>
            </div>
          </div>

          <div v-if="connectError" class="mx-4 mb-3 flex items-start gap-2 rounded-[6px] bg-danger-soft p-2.5 text-[12px] leading-[1.6] text-danger">
            <CircleAlert :size="14" class="mt-0.5 shrink-0" />
            {{ connectError }}
          </div>

          <div class="flex flex-wrap items-center justify-between gap-2 border-t border-line bg-[var(--surface-2)] px-4 py-3">
            <span class="text-[11px] text-subtle">
              服务端将依次校验地址、初始化连接并读取 tools/list。
            </span>
            <Button
              size="sm"
              class="h-8 text-[12px]"
              :disabled="connecting || !canConnect"
              @click="connect"
            >
              <LoaderCircle v-if="connecting" :size="13" class="animate-spin" />
              <Plug v-else :size="13" />
              {{ connecting ? '正在测试连接' : canConnect ? '连接' : '本地安装暂不支持' }}
            </Button>
          </div>
        </section>

        <section class="mt-5">
          <div class="mb-2 flex items-center justify-between gap-2">
            <h3 class="m-0 text-[13px] font-650 text-ink">工具预览</h3>
            <span class="text-[11px] text-subtle">{{ marketToolLabel(entryData) }}</span>
          </div>
          <div v-if="entryData.toolPreview.length" class="overflow-hidden rounded-[7px] border border-line">
            <div
              v-for="tool in entryData.toolPreview"
              :key="tool.name"
              class="border-b border-line px-3 py-2.5 last:border-b-0"
            >
              <strong class="font-mono text-[12px] text-ink">{{ tool.name }}</strong>
              <p class="mb-0 mt-1 text-[11px] leading-[1.55] text-subtle">
                {{ tool.description || tool.title }}
              </p>
            </div>
          </div>
          <div v-else class="rounded-[7px] border border-dashed border-line px-4 py-5 text-center text-[12px] text-subtle">
            连接后查看工具
          </div>
        </section>

        <section class="mt-5">
          <h3 class="mb-2 text-[13px] font-650 text-ink">版本历史</h3>
          <div class="space-y-2">
            <div
              v-for="version in entryData.versions"
              :key="version.version"
              class="rounded-[7px] border border-line px-3 py-2.5"
            >
              <div class="flex flex-wrap items-center justify-between gap-2">
                <div class="flex items-center gap-2">
                  <strong class="font-mono text-[12px] text-ink">{{ marketVersionLabel(version.version) }}</strong>
                  <span
                    v-if="version.version === entryData.latestVersion"
                    class="rounded-[4px] bg-primary-soft px-1.5 py-0.5 text-[10px] text-primary"
                  >
                    最新
                  </span>
                  <span class="rounded-[4px] bg-[var(--surface-3)] px-1.5 py-0.5 text-[10px] text-subtle">
                    {{ marketRemoteCountLabel(version.remotes.length, Boolean(entryData.template)) }}
                  </span>
                </div>
                <span class="font-mono text-[10px] text-subtle">{{ version.manifestHash.slice(0, 16) }}</span>
              </div>
            </div>
          </div>
        </section>

        <section v-if="entryData.websiteUrl || entryData.repositoryUrl" class="mt-5 flex flex-wrap gap-2">
          <a
            v-if="entryData.websiteUrl"
            :href="entryData.websiteUrl"
            target="_blank"
            rel="noreferrer"
            class="inline-flex h-8 items-center gap-1.5 rounded-[6px] border border-line px-2.5 text-[11px] text-muted no-underline hover:text-primary"
          >
            <ExternalLink :size="12" />
            官网
          </a>
          <a
            v-if="entryData.repositoryUrl"
            :href="entryData.repositoryUrl"
            target="_blank"
            rel="noreferrer"
            class="inline-flex h-8 items-center gap-1.5 rounded-[6px] border border-line px-2.5 text-[11px] text-muted no-underline hover:text-primary"
          >
            <GitBranch :size="12" />
            源码仓库
          </a>
        </section>
      </div>
    </DialogContent>
  </Dialog>
</template>

<script setup lang="ts">
import { computed, reactive, ref, watch } from 'vue'
import {
  Button,
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogTitle,
  Input,
  Label,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@ai-reflow/ui'
import {
  ArrowRight,
  CircleAlert,
  CircleCheck,
  ExternalLink,
  GitBranch,
  LoaderCircle,
  Plug,
  Plus,
  ShieldCheck,
  Trash2,
  X,
} from 'lucide-vue-next'
import { notifySuccess } from '@/shared/toast'
import {
  createMcpConnectPlan,
  provisionMcpFromPlan,
} from '@/services/reflowApi'
import type {
  McpMarketAuthType,
  McpMarketDetailDto,
  McpMarketTransport,
  McpProvisionResultDto,
  McpServerDto,
} from '../types'
import {
  marketAuthLabel,
  marketRiskClass,
  marketRiskLabel,
  marketRemoteCountLabel,
  marketSourceLabel,
  marketToolLabel,
  marketTransportLabel,
  marketVersionLabel,
  provisioningStatusLabel,
} from '../utils'

const props = defineProps<{
  open: boolean
  entry?: McpMarketDetailDto
  loading?: boolean
  connection?: McpServerDto
}>()

const emit = defineEmits<{
  'update:open': [open: boolean]
  provisioned: [connection: McpServerDto]
  'view-connections': []
}>()

const form = reactive({
  name: '',
  slug: '',
  endpoint: '',
  endpointIsSecret: false,
  transport: 'streamable-http' as McpMarketTransport,
  authType: 'none' as McpMarketAuthType,
  token: '',
  headers: [{ name: '', value: '' }],
})
const selectedVersion = ref('')
const connecting = ref(false)
const connectError = ref('')
const connectResult = ref<McpProvisionResultDto>()
const entryData = computed(() => props.entry as McpMarketDetailDto)

const selectedVersionData = computed(() =>
  props.entry?.versions.find(
    (version) => version.version === selectedVersion.value,
  ) ?? props.entry?.versions[0],
)
const selectedRemote = computed(() =>
  selectedVersionData.value?.remotes[0],
)
const canConnect = computed(() =>
  Boolean(props.entry?.transportKinds.length || props.entry?.template?.requiresEndpoint),
)
const successResult = computed(() =>
  connectResult.value?.test.ok ? connectResult.value : undefined,
)
const successToolCount = computed(() => {
  const test = connectResult.value?.test
  return test?.ok ? test.toolCount : 0
})
const authOptions = computed(() => {
  const values = new Set<McpMarketAuthType>(
    props.entry?.authKinds.length ? props.entry.authKinds : ['none'],
  )
  if (props.entry?.template?.authType) {
    values.add(props.entry.template.authType)
  }
  return [...values]
})

watch(
  () => [props.open, props.entry?.id] as const,
  ([open]) => {
    if (!open || !props.entry) return
    applyDefaults()
  },
  { immediate: true },
)

watch(selectedVersion, () => {
  if (!props.entry) return
  applyRemoteDefaults()
})

function applyDefaults() {
  const entry = props.entry
  if (!entry) return
  const template = entry.template
  const firstVersion = entry.versions.find(
    (version) => version.version === entry.latestVersion,
  ) ?? entry.versions[0]
  selectedVersion.value = firstVersion?.version ?? entry.latestVersion
  const remote = firstVersion?.remotes[0]
  form.name = entry.name
  form.slug = entry.slug
  form.endpoint = template?.endpoint || remote?.url || ''
  form.endpointIsSecret = Boolean(template?.endpointIsSecret)
  form.transport = template?.transport || remote?.type || entry.transportKinds[0] || 'streamable-http'
  form.authType = template?.authType
    || (entry.authKinds.includes('bearer')
      ? 'bearer'
      : entry.authKinds.includes('custom-header')
        ? 'custom-header'
        : 'none')
  form.token = ''
  form.headers = [{ name: '', value: '' }]
  const declaredHeader = remote?.headers.find(
    (header) => header.name.toLowerCase() !== 'authorization',
  )
  if (form.authType === 'custom-header' && declaredHeader) {
    form.headers = [{ name: declaredHeader.name, value: '' }]
  }
  connectError.value = ''
  connectResult.value = undefined
}

function applyRemoteDefaults() {
  const entry = props.entry
  if (!entry) return
  const remote = selectedVersionData.value?.remotes[0]
  if (!remote) return
  if (!form.endpoint.trim() || form.endpoint === entry.template?.endpoint) {
    form.endpoint = remote.url
  }
  form.transport = remote.type
}

function addHeader() {
  form.headers.push({ name: '', value: '' })
}

function removeHeader(index: number) {
  if (form.headers.length <= 1) return
  form.headers.splice(index, 1)
}

/**
 * 创建一次性计划并立即消费，连接始终以停用状态保存。
 */
async function connect() {
  if (!props.entry || connecting.value) return
  connectError.value = ''
  connectResult.value = undefined
  const error = validateForm()
  if (error) {
    connectError.value = error
    return
  }

  connecting.value = true
  try {
    const headers = form.authType === 'custom-header'
      ? Object.fromEntries(
          form.headers
            .filter((header) => header.name.trim())
            .map((header) => [header.name.trim(), header.value]),
        )
      : {}
    const plan = await createMcpConnectPlan(props.entry.id, {
      version: selectedVersion.value || undefined,
      name: form.name.trim(),
      slug: form.slug.trim(),
      transport: form.transport,
      endpoint: form.endpoint.trim(),
      endpointIsSecret: form.endpointIsSecret,
      authType: form.authType,
      token: form.authType === 'bearer' ? form.token : undefined,
      headers,
    })
    const result = await provisionMcpFromPlan(plan.planId)
    connectResult.value = result
    form.token = ''
    form.headers = form.headers.map((header) => ({ ...header, value: '' }))
    emit('provisioned', result.connection)
    if (result.test.ok) {
      notifySuccess(
        '连接已测试',
        '确认工具与风险后，在我的连接中启用。',
      )
    }
  } catch (cause) {
    connectError.value =
      cause instanceof Error && cause.message
        ? cause.message
        : 'MCP 连接创建失败。'
  } finally {
    connecting.value = false
  }
}

function validateForm() {
  if (!form.name.trim()) return '请填写连接名称。'
  if (!/^[a-z0-9][a-z0-9_-]*$/.test(form.slug.trim())) {
    return '唯一标识只能包含小写字母、数字、下划线和短横线。'
  }
  let url: URL
  try {
    url = new URL(form.endpoint.trim())
  } catch {
    return '远程 MCP 地址必须是合法 URL。'
  }
  if (url.protocol !== 'https:') {
    return '远程 MCP 地址只支持 HTTPS。'
  }
  if (form.authType === 'bearer' && !form.token) {
    return 'Bearer 认证需要填写 Token。'
  }
  if (
    form.authType === 'custom-header'
    && !form.headers.some(
      (header) => header.name.trim() && header.value,
    )
  ) {
    return '自定义 Header 认证至少需要填写一组名称和值。'
  }
  return ''
}

function phaseLabel(phase: string) {
  if (phase === 'address') return '地址校验'
  if (phase === 'connect') return '网络连接'
  if (phase === 'initialize') return '协议初始化'
  if (phase === 'tools') return '工具发现'
  if (phase === 'schema') return 'Schema 保存'
  return '连接测试'
}
</script>
