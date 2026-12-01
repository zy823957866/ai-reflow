<template>
  <section class="mx-auto w-full max-w-[980px]">
    <div class="mb-4">
      <h2 class="m-0 text-[16px] font-700 text-ink">手动添加 MCP 连接</h2>
      <p class="mb-0 mt-1 text-[11px] leading-[1.6] text-subtle">
        使用远程 HTTP 地址连接；连接创建后保持停用，测试成功再由你确认启用。
      </p>
    </div>

    <div class="mb-4 flex flex-wrap gap-2">
      <button
        v-for="preset in manualTemplatePresets"
        :key="preset.value"
        type="button"
        class="flex min-w-[190px] flex-1 items-start gap-2.5 rounded-[7px] border px-3 py-3 text-left transition-colors"
        :class="selectedTemplate === preset.value
          ? 'border-primary/45 bg-primary-soft'
          : 'border-line bg-surface hover:border-primary/25'"
        :aria-label="preset.value === 'dify'
          ? '使用 Dify 应用模板'
          : preset.value === 'coze'
            ? '使用扣子 MCP 模板'
            : '使用自定义 HTTP 模板'"
        @click="applyTemplate(preset.value)"
      >
        <span class="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-[6px] bg-surface text-primary">
          <component :is="templateIcon(preset.value)" :size="15" />
        </span>
        <span class="min-w-0">
          <strong class="block text-[12px] text-ink">{{ preset.label }}</strong>
          <small class="mt-1 block text-[10px] leading-[1.5] text-subtle">{{ preset.description }}</small>
        </span>
      </button>
    </div>

    <div class="mb-3 flex items-center gap-1 border-b border-line">
      <button
        v-for="tab in modeTabs"
        :key="tab.value"
        type="button"
        class="-mb-px inline-flex h-9 items-center gap-1.5 border-0 border-b-2 bg-transparent px-3 text-[12px] font-600 transition-colors"
        :class="mode === tab.value
          ? 'border-primary text-primary'
          : 'border-transparent text-subtle hover:text-ink'"
        @click="mode = tab.value"
      >
        <component :is="tab.icon" :size="13" />
        {{ tab.label }}
      </button>
    </div>

    <div
      v-if="mode === 'form'"
      class="rounded-[8px] border border-line bg-surface"
    >
      <div class="grid gap-3 p-4 sm:grid-cols-2">
        <div class="flex min-w-0 flex-col gap-1.5">
          <Label for="manual-mcp-name">连接名称</Label>
          <Input id="manual-mcp-name" v-model="form.name" autocomplete="off" />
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
            </SelectContent>
          </Select>
        </div>
        <div class="flex min-w-0 flex-col gap-1.5 sm:col-span-2">
          <Label for="manual-mcp-endpoint">远程 MCP 地址</Label>
          <Input
            id="manual-mcp-endpoint"
            v-model="form.endpoint"
            class="font-mono text-[12px]"
            :placeholder="endpointPlaceholder"
            autocomplete="off"
            spellcheck="false"
          />
          <span
            class="text-[11px] leading-[1.5]"
            :class="form.endpointIsSecret ? 'text-warning' : 'text-subtle'"
          >
            {{ form.endpointIsSecret
              ? '该完整地址可能直接包含凭证，只由服务端加密保存，不在列表和 API 响应中返回。'
              : '仅支持 HTTPS 远程地址；浏览器不会直接连接 MCP endpoint。' }}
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
            <Input id="manual-mcp-header-name" v-model="form.headerName" autocomplete="off" placeholder="X-API-Key" />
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
      </div>

      <div class="flex flex-wrap items-start gap-2 border-t border-line bg-[var(--surface-2)] px-4 py-3 text-[11px] leading-[1.55] text-subtle">
        <ShieldCheck :size="14" class="mt-0.5 shrink-0" />
        <span>P0 只支持 Streamable HTTP 与 SSE。本地 stdio 连接暂不支持。</span>
      </div>

      <div v-if="formError" class="mx-4 mt-3 flex items-start gap-2 rounded-[6px] bg-danger-soft p-2.5 text-[12px] leading-[1.6] text-danger">
        <CircleAlert :size="14" class="mt-0.5 shrink-0" />
        {{ formError }}
      </div>

      <div class="flex flex-wrap items-center justify-between gap-2 border-t border-line px-4 py-3">
        <span class="text-[11px] text-subtle">测试会执行 initialize 与 tools/list。</span>
        <Button :disabled="submitting" @click="submitForm">
          <LoaderCircle v-if="submitting" :size="14" class="animate-spin" />
          <Plug v-else :size="14" />
          {{ submitting ? '正在连接' : '连接并测试' }}
        </Button>
      </div>
    </div>

    <div v-else class="rounded-[8px] border border-line bg-surface">
      <div class="flex items-start justify-between gap-3 border-b border-line px-4 py-3">
        <div>
          <h3 class="m-0 text-[13px] font-650 text-ink">粘贴 mcpServers JSON</h3>
          <p class="mb-0 mt-1 text-[11px] text-subtle">
            支持一个或多个远程服务；headers 中的敏感值只提交一次。
          </p>
        </div>
        <span class="rounded-[4px] bg-[var(--surface-3)] px-1.5 py-0.5 font-mono text-[10px] text-subtle">
          HTTPS only
        </span>
      </div>
      <div class="p-4">
        <Textarea
          v-model="jsonText"
          class="min-h-[250px] rounded-[6px] border-0 bg-[var(--code-bg)] p-3 font-mono text-[12px] leading-[1.65] text-[#d8dbe5]"
          rows="12"
          spellcheck="false"
          placeholder='{"mcpServers":{"github":{"url":"https://mcp.example.com","headers":{"Authorization":"Bearer ..."}}}}'
        />
        <div class="mt-2 flex items-start gap-2 rounded-[6px] bg-warning-soft p-2.5 text-[11px] leading-[1.55] text-warning">
          <CircleAlert :size="13" class="mt-0.5 shrink-0" />
          <span>包含 command、args、env 或 stdio 的配置会被整体拒绝：本地 stdio 连接暂不支持。</span>
        </div>
        <div v-if="jsonError" class="mt-2 flex items-start gap-2 rounded-[6px] bg-danger-soft p-2.5 text-[12px] leading-[1.6] text-danger">
          <CircleAlert :size="14" class="mt-0.5 shrink-0" />
          {{ jsonError }}
        </div>
      </div>
      <div class="flex justify-end border-t border-line px-4 py-3">
        <Button :disabled="submitting" @click="submitJson">
          <LoaderCircle v-if="submitting" :size="14" class="animate-spin" />
          <Braces v-else :size="14" />
          {{ submitting ? '正在连接' : '解析并连接' }}
        </Button>
      </div>
    </div>

    <section v-if="results.length" class="mt-4 rounded-[8px] border border-line bg-surface">
      <div class="flex flex-wrap items-center justify-between gap-2 border-b border-line px-4 py-3">
        <div>
          <h3 class="m-0 text-[13px] font-650 text-ink">连接结果</h3>
          <p class="mb-0 mt-1 text-[11px] text-subtle">
            成功的连接仍保持停用，确认后再从“我的连接”启用。
          </p>
        </div>
        <Button
          v-if="firstSuccess"
          variant="outline"
          size="sm"
          class="h-8 text-[12px]"
          @click="$emit('view-connections', firstSuccess)"
        >
          查看我的连接
          <ArrowRight :size="13" />
        </Button>
      </div>
      <div class="divide-y divide-line">
        <div
          v-for="item in results"
          :key="item.name"
          class="flex min-w-0 items-start gap-2.5 px-4 py-3"
        >
          <CircleCheck
            v-if="item.result?.test.ok"
            :size="17"
            class="mt-0.5 shrink-0 text-success"
          />
          <CircleAlert
            v-else
            :size="17"
            class="mt-0.5 shrink-0 text-danger"
          />
          <div class="min-w-0 flex-1">
            <strong class="text-[12px] text-ink">{{ item.name }}</strong>
            <p
              v-if="item.result?.test.ok"
              class="mb-0 mt-1 text-[11px] leading-[1.55] text-success"
            >
              连接已测试，发现 {{ item.result.test.toolCount }} 个工具；确认后可在我的连接中启用。
            </p>
            <p
              v-else
              class="mb-0 mt-1 text-[11px] leading-[1.55] text-danger"
            >
              {{ resultError(item) }}
            </p>
          </div>
          <span
            class="shrink-0 rounded-[4px] px-1.5 py-0.5 text-[10px]"
            :class="item.result?.test.ok
              ? 'bg-success-soft text-success'
              : 'bg-danger-soft text-danger'"
          >
            {{ item.result?.test.ok ? '已测试' : '未通过' }}
          </span>
        </div>
      </div>
    </section>
  </section>
</template>

<script setup lang="ts">
import { computed, reactive, ref } from 'vue'
import {
  Button,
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
  ArrowRight,
  Bot,
  Braces,
  CircleAlert,
  CircleCheck,
  Cloud,
  Globe2,
  LoaderCircle,
  Plug,
  ShieldCheck,
} from 'lucide-vue-next'
import { notifyError, notifySuccess } from '@/shared/toast'
import { provisionMcpManual } from '@/services/reflowApi'
import type {
  McpManualDraft,
  McpManualResult,
  McpManualTemplate,
  McpServerDto,
} from '../types'
import {
  manualTemplatePresets,
  parseMcpServerJson,
  slugFromName,
} from '../utils'

const emit = defineEmits<{
  'view-connections': [connection?: McpServerDto]
}>()

const modeTabs = [
  { value: 'form' as const, label: '表单填写', icon: Plug },
  { value: 'json' as const, label: 'JSON 导入', icon: Braces },
]
const mode = ref<'form' | 'json'>('form')
const selectedTemplate = ref<McpManualTemplate>('http')
const submitting = ref(false)
const formError = ref('')
const jsonError = ref('')
const jsonText = ref('')
const results = ref<McpManualResult[]>([])
const form = reactive<McpManualDraft>({
  ...manualTemplatePresets.find((item) => item.value === 'http')!.draft,
})

const endpointPlaceholder = computed(() => {
  if (selectedTemplate.value === 'dify') {
    return 'https://your-dify.example.com/mcp/...'
  }
  if (selectedTemplate.value === 'coze') {
    return 'https://your-coze-mcp.example.com/mcp'
  }
  return 'https://mcp.example.com/mcp'
})
const firstSuccess = computed(() =>
  results.value.find((item) => item.result?.test.ok)?.result?.connection,
)

function templateIcon(template: McpManualTemplate) {
  if (template === 'dify') return Cloud
  if (template === 'coze') return Bot
  return Globe2
}

function applyTemplate(template: McpManualTemplate) {
  selectedTemplate.value = template
  const preset = manualTemplatePresets.find((item) => item.value === template)
  if (preset) Object.assign(form, preset.draft)
  formError.value = ''
  results.value = []
}

async function submitForm() {
  if (submitting.value) return
  formError.value = ''
  results.value = []
  const error = validateForm()
  if (error) {
    formError.value = error
    return
  }

  submitting.value = true
  try {
    const headers = form.authType === 'custom-header'
      ? { [form.headerName.trim()]: form.headerValue }
      : {}
    const result = await provisionMcpManual({
      name: form.name.trim(),
      slug: form.slug.trim(),
      transport: form.transport,
      endpoint: form.endpoint.trim(),
      endpointIsSecret: form.endpointIsSecret,
      authType: form.authType,
      token: form.authType === 'bearer' ? form.token : undefined,
      headers,
    })
    results.value = [{ name: form.name.trim(), result }]
    clearSecrets()
    if (result.test.ok) {
      notifySuccess('连接已测试', `${form.name.trim()} 已加入我的连接。`)
    }
  } catch (cause) {
    const message = requestMessage(cause, 'MCP 连接添加失败。')
    formError.value = message
    results.value = [{ name: form.name.trim(), error: message }]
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
  if (
    form.authType === 'custom-header'
    && (!form.headerName.trim() || !form.headerValue)
  ) {
    return '自定义 Header 认证需要填写 Header 名称和值。'
  }
  return ''
}

function clearSecrets() {
  form.token = ''
  form.headerValue = ''
}

function resultError(item: McpManualResult) {
  if (item.error) return item.error
  if (item.result && !item.result.test.ok) {
    return `${phaseLabel(item.result.test.phase)}：${item.result.test.error.message}`
  }
  return '连接未完成。'
}

function phaseLabel(phase: string) {
  if (phase === 'address') return '地址校验'
  if (phase === 'connect') return '网络连接'
  if (phase === 'initialize') return '协议初始化'
  if (phase === 'tools') return '工具发现'
  if (phase === 'schema') return 'Schema 保存'
  return '连接测试'
}

function requestMessage(cause: unknown, fallback: string) {
  return cause instanceof Error && cause.message ? cause.message : fallback
}
</script>
