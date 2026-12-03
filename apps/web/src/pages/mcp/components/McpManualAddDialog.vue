<template>
  <Dialog :open="open" @update:open="setOpen">
    <DialogContent
      class="flex max-h-[88vh] w-[min(760px,calc(100vw-28px))] flex-col gap-0 overflow-hidden p-0"
      :show-close="false"
    >
      <header class="flex items-start justify-between gap-4 border-b border-line px-5 py-4">
        <div class="min-w-0">
          <DialogTitle class="m-0 text-[17px] font-700 text-ink">手动添加 MCP</DialogTitle>
          <DialogDescription class="mb-0 mt-1 text-[12px] leading-[1.6] text-subtle">
            填写远程 MCP 地址，或粘贴标准 mcpServers JSON。连接创建后会先测试，再保持停用等待你启用。
          </DialogDescription>
        </div>
        <Button
          variant="ghost"
          size="icon-sm"
          class="!h-8 !w-8 shrink-0"
          title="关闭"
          aria-label="关闭"
          @click="close"
        >
          <X :size="15" />
        </Button>
      </header>

      <div class="flex min-h-0 flex-1 flex-col">
        <div class="flex items-center gap-1 border-b border-line px-5">
          <button
            v-for="tab in modeTabs"
            :key="tab.value"
            type="button"
            class="-mb-px inline-flex h-10 items-center gap-1.5 border-0 border-b-2 bg-transparent px-3 text-[12px] font-600 transition-colors"
            :class="mode === tab.value
              ? 'border-primary text-primary'
              : 'border-transparent text-subtle hover:text-ink'"
            @click="mode = tab.value"
          >
            <component :is="tab.icon" :size="13" />
            {{ tab.label }}
          </button>
        </div>

        <div class="min-h-0 flex-1 overflow-y-auto p-5">
          <div v-if="mode === 'form'" class="flex flex-col gap-4">
            <div class="grid gap-3 sm:grid-cols-2">
              <div class="flex min-w-0 flex-col gap-1.5">
                <Label for="manual-mcp-name">连接名称</Label>
                <Input
                  id="manual-mcp-name"
                  v-model="form.name"
                  autocomplete="off"
                  placeholder="例如：GitHub MCP"
                />
              </div>
              <div class="flex min-w-0 flex-col gap-1.5">
                <Label for="manual-mcp-slug">唯一标识</Label>
                <Input
                  id="manual-mcp-slug"
                  v-model="form.slug"
                  class="font-mono"
                  autocomplete="off"
                  placeholder="lowercase-slug"
                />
              </div>
              <div class="flex min-w-0 flex-col gap-1.5">
                <Label for="manual-mcp-transport">传输协议</Label>
                <Select v-model="form.transport">
                  <SelectTrigger id="manual-mcp-transport" class="w-full text-[12px]" aria-label="传输协议">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="streamable-http">Streamable HTTP</SelectItem>
                    <SelectItem value="sse">SSE</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div class="flex min-w-0 flex-col gap-1.5">
                <Label for="manual-mcp-auth">认证方式</Label>
                <Select v-model="form.authType">
                  <SelectTrigger id="manual-mcp-auth" class="w-full text-[12px]" aria-label="认证方式">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">无需认证</SelectItem>
                    <SelectItem value="bearer">Bearer Token</SelectItem>
                    <SelectItem value="custom-header">自定义 Header</SelectItem>
                    <SelectItem value="managed">使用已保存密钥</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div class="flex min-w-0 flex-col gap-1.5 sm:col-span-2">
                <Label for="manual-mcp-endpoint">远程 MCP 地址</Label>
                <Input
                  id="manual-mcp-endpoint"
                  v-model="form.endpoint"
                  class="font-mono text-[12px]"
                  placeholder="https://mcp.example.com/mcp"
                  autocomplete="off"
                  spellcheck="false"
                />
                <span class="text-[11px] leading-[1.5] text-subtle">
                  仅支持 HTTPS 远程地址；浏览器不会直接连接 MCP endpoint。
                </span>
              </div>
              <div v-if="form.authType === 'bearer'" class="flex min-w-0 flex-col gap-1.5 sm:col-span-2">
                <Label for="manual-mcp-token">Bearer Token</Label>
                <Input
                  id="manual-mcp-token"
                  v-model="form.token"
                  type="password"
                  autocomplete="new-password"
                  placeholder="只发送一次并由服务端加密保存"
                />
              </div>
              <template v-else-if="form.authType === 'custom-header'">
                <div class="flex min-w-0 flex-col gap-1.5">
                  <Label for="manual-mcp-header-name">Header 名称</Label>
                  <Input
                    id="manual-mcp-header-name"
                    v-model="form.headerName"
                    autocomplete="off"
                    placeholder="X-API-Key"
                  />
                </div>
                <div class="flex min-w-0 flex-col gap-1.5">
                  <Label for="manual-mcp-header-value">Header 值</Label>
                  <Input
                    id="manual-mcp-header-value"
                    v-model="form.headerValue"
                    type="password"
                    autocomplete="new-password"
                    placeholder="只发送一次并由服务端加密保存"
                  />
                </div>
              </template>
              <div v-else-if="form.authType === 'managed'" class="flex min-w-0 flex-col gap-1.5 sm:col-span-2">
                <Label for="manual-mcp-key">已保存密钥</Label>
                <Select v-model="form.keyId" :disabled="keysLoading || !keys.length">
                  <SelectTrigger id="manual-mcp-key" class="w-full text-[12px]" aria-label="已保存密钥">
                    <SelectValue placeholder="选择一个密钥" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem v-for="key in keys" :key="key.id" :value="key.id">
                      {{ key.name }} · {{ keyAuthLabel(key) }}
                    </SelectItem>
                  </SelectContent>
                </Select>
                <span class="text-[11px] leading-[1.5] text-subtle">
                  密钥由服务端加密保存，认证方式会跟随所选密钥自动应用。
                </span>
                <p v-if="keysLoading" class="m-0 text-[11px] text-subtle">正在加载密钥…</p>
                <p v-else-if="!keys.length" class="m-0 text-[11px] leading-[1.55] text-subtle">
                  还没有可用密钥，请先到
                  <RouterLink
                    to="/models?section=keys"
                    class="font-600 text-primary hover:underline"
                    @click="close"
                  >
                    系统设置 · 密钥管理
                  </RouterLink>
                  新增。
                </p>
              </div>
            </div>

            <div class="flex items-start gap-2 rounded-[6px] bg-[var(--surface-2)] px-3 py-2.5 text-[11px] leading-[1.55] text-subtle">
              <ShieldCheck :size="14" class="mt-0.5 shrink-0" />
              <span>只支持 Streamable HTTP 与 SSE 远程连接。stdio、npx、uvx 与本地命令不会执行。</span>
            </div>

            <div
              v-if="formError"
              class="flex items-start gap-2 rounded-[6px] bg-danger-soft px-3 py-2.5 text-[12px] leading-[1.6] text-danger"
            >
              <CircleAlert :size="14" class="mt-0.5 shrink-0" />
              {{ formError }}
            </div>
          </div>

          <div v-else class="flex flex-col gap-3">
            <div class="flex items-start justify-between gap-3">
              <div>
                <h3 class="m-0 text-[13px] font-650 text-ink">粘贴 mcpServers JSON</h3>
                <p class="mb-0 mt-1 text-[11px] text-subtle">
                  支持一个或多个远程服务；headers 中的敏感值只提交一次。
                </p>
              </div>
              <span class="shrink-0 whitespace-nowrap rounded-[4px] bg-[var(--surface-3)] px-1.5 py-0.5 text-[10px] text-subtle">
                仅 HTTPS
              </span>
            </div>
            <Textarea
              v-model="jsonText"
              class="min-h-[260px] rounded-[6px] border-0 bg-[var(--code-bg)] p-3 font-mono text-[12px] leading-[1.65] text-[#d8dbe5]"
              rows="12"
              spellcheck="false"
              placeholder='{"mcpServers":{"github":{"url":"https://mcp.example.com","headers":{"Authorization":"Bearer ..."}}}}'
            />
            <div class="flex items-start gap-2 rounded-[6px] bg-warning-soft px-3 py-2.5 text-[11px] leading-[1.55] text-warning">
              <CircleAlert :size="13" class="mt-0.5 shrink-0" />
              <span>包含 command、args、env 或 stdio 的配置会被整体拒绝：本地 stdio 连接暂不支持。</span>
            </div>
            <div
              v-if="jsonError"
              class="flex items-start gap-2 rounded-[6px] bg-danger-soft px-3 py-2.5 text-[12px] leading-[1.6] text-danger"
            >
              <CircleAlert :size="14" class="mt-0.5 shrink-0" />
              {{ jsonError }}
            </div>
          </div>

          <section v-if="results.length" class="mt-4 rounded-[7px] border border-line">
            <div class="border-b border-line px-3.5 py-2.5">
              <h3 class="m-0 text-[12px] font-650 text-ink">连接结果</h3>
            </div>
            <div class="divide-y divide-line">
              <div
                v-for="item in results"
                :key="item.name"
                class="flex min-w-0 items-start gap-2.5 px-3.5 py-2.5"
              >
                <CircleCheck
                  v-if="item.result?.test.ok"
                  :size="16"
                  class="mt-0.5 shrink-0 text-success"
                />
                <CircleAlert v-else :size="16" class="mt-0.5 shrink-0 text-danger" />
                <div class="min-w-0 flex-1">
                  <strong class="text-[12px] text-ink">{{ item.name }}</strong>
                  <p class="mb-0 mt-1 text-[11px] leading-[1.55]" :class="item.result?.test.ok ? 'text-success' : 'text-danger'">
                    <template v-if="item.result?.test.ok">
                      已测试并发现 {{ item.result.test.toolCount }} 个工具，连接保持停用。
                    </template>
                    <template v-else>{{ resultError(item) }}</template>
                  </p>
                </div>
              </div>
            </div>
          </section>
        </div>
      </div>

      <footer class="flex flex-wrap items-center justify-between gap-2 border-t border-line bg-[var(--surface-2)] px-5 py-3">
        <span class="text-[11px] text-subtle">
          {{ mode === 'form' ? '提交后会执行 initialize 与 tools/list。' : '每个服务会独立测试并返回结果。' }}
        </span>
        <div class="flex items-center gap-2">
          <Button variant="outline" @click="close">{{ results.length ? '关闭' : '取消' }}</Button>
          <Button v-if="mode === 'form'" :disabled="submitting" @click="submitForm">
            <LoaderCircle v-if="submitting" :size="14" class="animate-spin" />
            <Plug v-else :size="14" />
            {{ submitting ? '正在连接' : '连接并测试' }}
          </Button>
          <Button v-else :disabled="submitting" @click="submitJson">
            <LoaderCircle v-if="submitting" :size="14" class="animate-spin" />
            <Braces v-else :size="14" />
            {{ submitting ? '正在连接' : '解析并连接' }}
          </Button>
        </div>
      </footer>
    </DialogContent>
  </Dialog>
</template>

<script setup lang="ts">
import { computed, reactive, ref, watch } from 'vue'
import { RouterLink } from 'vue-router'
import {
  Button,
  Dialog,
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
  Textarea,
} from '@ai-reflow/ui'
import {
  Braces,
  CircleAlert,
  CircleCheck,
  LoaderCircle,
  Plug,
  ShieldCheck,
  X,
} from 'lucide-vue-next'
import { notifyError, notifySuccess } from '@/shared/toast'
import { provisionMcpManual } from '@/services/reflowApi'
import type {
  McpManualResult,
  McpServerDto,
} from '../types'
import type { McpManagedKeyDto } from '@/services/reflowApi'
import {
  parseMcpServerJson,
  slugFromName,
} from '../utils'

const props = withDefaults(defineProps<{
  open: boolean
  keys?: McpManagedKeyDto[]
  keysLoading?: boolean
}>(), {
  keys: () => [],
  keysLoading: false,
})

const emit = defineEmits<{
  'update:open': [open: boolean]
  created: [connection: McpServerDto]
  finished: []
}>()

const modeTabs = [
  { value: 'form' as const, label: '表单填写', icon: Plug },
  { value: 'json' as const, label: 'JSON 导入', icon: Braces },
]
const mode = ref<'form' | 'json'>('form')
const submitting = ref(false)
const formError = ref('')
const jsonError = ref('')
const jsonText = ref('')
const results = ref<McpManualResult[]>([])
const form = reactive({
  name: '',
  slug: '',
  transport: 'streamable-http' as 'streamable-http' | 'sse',
  endpoint: '',
  authType: 'none' as 'none' | 'bearer' | 'custom-header' | 'managed',
  keyId: '',
  token: '',
  headerName: '',
  headerValue: '',
})

const selectedManagedKey = computed(() =>
  props.keys.find((key) => key.id === form.keyId),
)

watch(
  () => props.open,
  (open) => {
    if (!open) return
    mode.value = 'form'
    formError.value = ''
    jsonError.value = ''
    results.value = []
    form.keyId = ''
    clearSecrets()
  },
)

watch(
  () => form.name,
  (name, previous) => {
    if (!form.slug || form.slug === slugFromName(previous ?? '')) {
      form.slug = slugFromName(name)
    }
  },
)

watch(
  () => form.authType,
  (authType) => {
    if (authType === 'managed' && !form.keyId && props.keys.length === 1) {
      form.keyId = props.keys[0].id
    }
  },
)

watch(
  () => props.keys,
  (keys) => {
    if (form.keyId && !keys.some((key) => key.id === form.keyId)) {
      form.keyId = ''
    }
  },
)

async function submitForm() {
  if (submitting.value) return
  formError.value = ''
  const error = validateForm()
  if (error) {
    formError.value = error
    return
  }

  submitting.value = true
  try {
    const authType = form.authType
    const usingManaged = authType === 'managed'
    const manualAuthType = authType === 'managed' ? undefined : authType
    const headers = !usingManaged && form.authType === 'custom-header'
      ? { [form.headerName.trim()]: form.headerValue }
      : {}
    const result = await provisionMcpManual({
      name: form.name.trim(),
      slug: form.slug.trim(),
      transport: form.transport,
      endpoint: form.endpoint.trim(),
      authType: usingManaged
        ? selectedManagedKey.value?.authType ?? 'bearer'
        : manualAuthType,
      keyId: usingManaged ? form.keyId : undefined,
      token: !usingManaged && form.authType === 'bearer' ? form.token : undefined,
      headers,
    })
    if (result.test.ok) {
      notifySuccess('连接已测试', `${form.name.trim()} 已加入 MCP 连接。`)
      emit('created', result.connection)
      close()
      return
    }
    results.value = [{ name: form.name.trim(), result }]
    notifyError({
      title: 'MCP 连接测试失败',
      description: result.test.error.message,
    })
  } catch (cause) {
    const message = requestMessage(cause, 'MCP 连接添加失败。')
    notifyError({ title: 'MCP 连接添加失败', description: message })
  } finally {
    submitting.value = false
  }
}

async function submitJson() {
  if (submitting.value) return
  jsonError.value = ''
  results.value = []
  let servers
  try {
    servers = parseMcpServerJson(jsonText.value)
  } catch (cause) {
    jsonError.value = requestMessage(cause, 'MCP JSON 解析失败。')
    return
  }

  submitting.value = true
  const usedSlugs = new Map<string, number>()
  const nextResults: McpManualResult[] = []
  try {
    for (const server of servers) {
      const baseSlug = slugFromName(server.name)
      const count = (usedSlugs.get(baseSlug) ?? 0) + 1
      usedSlugs.set(baseSlug, count)
      const slug = count === 1 ? baseSlug : `${baseSlug}-${count}`
      const hasHeaders = Object.keys(server.headers).length > 0
      try {
        const result = await provisionMcpManual({
          name: server.name,
          slug,
          transport: 'streamable-http',
          endpoint: server.endpoint,
          authType: hasHeaders ? 'custom-header' : 'none',
          headers: server.headers,
        })
        nextResults.push({ name: server.name, result })
      } catch (cause) {
        nextResults.push({
          name: server.name,
          error: requestMessage(cause, 'MCP 连接添加失败。'),
        })
      }
    }
    results.value = nextResults
    jsonText.value = ''
    const successCount = nextResults.filter((item) => item.result?.test.ok).length
    if (successCount) {
      notifySuccess(
        'MCP JSON 已处理',
        `${successCount} / ${nextResults.length} 个连接通过测试，仍保持停用。`,
      )
      emit('finished')
    }
    const failed = nextResults.filter((item) =>
      item.error || (item.result && !item.result.test.ok),
    )
    if (failed.length) {
      notifyError({
        title: successCount ? '部分 MCP 连接失败' : 'MCP 连接测试失败',
        description: resultError(failed[0]),
      })
    }
  } finally {
    submitting.value = false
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
  if (url.username || url.password) {
    return '不要把账号密码写在远程 MCP 地址中。'
  }
  if (form.authType === 'bearer' && !form.token) {
    return 'Bearer 认证需要填写 Token。'
  }
  if (form.authType === 'managed' && !form.keyId) {
    return props.keys.length
      ? '请选择要复用的密钥。'
      : '还没有可用密钥，请先在系统设置中新增密钥。'
  }
  if (
    form.authType === 'custom-header'
    && (!form.headerName.trim() || !form.headerValue)
  ) {
    return '自定义 Header 认证需要填写 Header 名称和值。'
  }
  return ''
}

function keyAuthLabel(key: McpManagedKeyDto) {
  if (key.authType === 'custom-header') {
    return `Header · ${key.headerName || '未命名'}`
  }
  if (key.authType === 'api-key') return 'API Key'
  return 'Bearer Token'
}

function clearSecrets() {
  form.token = ''
  form.headerValue = ''
}

function resultError(item: McpManualResult) {
  if (item.error) return item.error
  if (item.result && !item.result.test.ok) {
    return item.result.test.error.message
  }
  return '连接未完成。'
}

function requestMessage(cause: unknown, fallback: string) {
  return cause instanceof Error && cause.message ? cause.message : fallback
}

function setOpen(open: boolean) {
  emit('update:open', open)
}

function close() {
  emit('update:open', false)
}
</script>
