<template>
  <div class="start-node-panel">
    <section v-if="entryMode === 'manual'" class="start-section border-b border-line px-16px py-14px">
      <SchemaFieldsEditor
        :model-value="inputSchema"
        :disabled="disabled"
        title="输入参数"
        preview-label="JSON Schema"
        empty-text="尚未配置输入参数"
        help-text="输入参数仅可在这里打开配置弹框修改，保存时校验字段定义。"
        dialog-title="配置输入参数"
        dialog-description="定义手动运行时需要填写的字段、类型、描述、默认值与必填规则。"
        empty-editor-text="还没有输入字段"
        @update:model-value="updateInputSchema"
      />
    </section>

    <section v-if="entryMode === 'manual'" class="start-section border-b border-line px-16px py-14px">
      <div class="flex items-start justify-between gap-10px">
        <div class="flex min-w-0 items-start gap-8px">
          <span class="flex h-28px w-28px shrink-0 items-center justify-center rounded-6px bg-primary-soft text-primary">
            <Clock3 :size="14" />
          </span>
          <div class="min-w-0">
            <div class="text-[12px] font-600 text-ink">触发器设置</div>
            <p class="mb-0 ml-0 mr-0 mt-3px text-[12px] leading-1.5 text-subtle">
              开启后按设定的时间自动运行工作流。
            </p>
          </div>
        </div>
        <Switch
          :model-value="schedule.enabled"
          :disabled="disabled"
          @update:model-value="toggleSchedule"
        />
      </div>

      <div v-if="schedule.enabled" class="mt-13px">
        <ScheduleTriggerEditor
          :model-value="schedule"
          :disabled="disabled"
          @update:model-value="updateSchedule"
        />
      </div>
    </section>

    <section v-if="entryMode === 'webhook'" class="start-section border-b border-line">
      <div class="webhook-fields flex flex-col gap-14px px-16px py-14px">
        <div class="grid items-start gap-8px" style="grid-template-columns: 96px minmax(0, 1fr)">
          <div class="flex flex-col gap-6px">
            <Label>请求方式</Label>
            <Select
              :model-value="webhookMethod"
              :disabled="disabled"
              @update:model-value="updateField('webhookMethod', String($event))"
            >
              <SelectTrigger class="h-34px px-9px font-mono text-[12px]">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem v-for="method in methods" :key="method" :value="method">
                  {{ method }}
                </SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div class="flex min-w-0 flex-col gap-6px">
            <Label>请求 URL</Label>
            <div class="flex min-w-0 items-center gap-5px">
              <Input
                class="h-34px min-w-0 flex-1 px-9px font-mono text-[12px]"
                :model-value="webhookUrl"
                :placeholder="webhookUrlPlaceholder"
                disabled
              />
              <Button
                type="button"
                variant="outline"
                size="icon-sm"
                class="h-34px w-34px shrink-0"
                title="复制请求 URL"
                :disabled="disabled"
                @click="copyWebhookUrl"
              >
                <Copy :size="13" />
              </Button>
            </div>
            <span class="text-[12px] leading-1.45 text-subtle">请求 URL 由系统生成后自动显示。</span>
          </div>
        </div>

        <div class="flex flex-col gap-6px">
          <Label>内容类型</Label>
          <Select
            :model-value="webhookContentType"
            :disabled="disabled"
            @update:model-value="updateField('webhookContentType', String($event))"
          >
            <SelectTrigger class="h-34px px-9px font-mono text-[12px]">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem
                v-for="contentType in contentTypes"
                :key="contentType"
                :value="contentType"
              >
                {{ contentType }}
              </SelectItem>
            </SelectContent>
          </Select>
        </div>

        <div class="flex flex-col gap-6px">
          <div class="flex items-center justify-between gap-8px">
            <Label>请求 Header</Label>
            <Button
              type="button"
              variant="outline"
              size="icon-sm"
              class="h-26px w-26px"
              title="添加请求 Header"
              :disabled="disabled"
              @click="addHeaderRow"
            >
              <Plus :size="13" />
            </Button>
          </div>
          <KeyValueEditor
            ref="headerEditor"
            :model-value="webhookHeaders"
            :disabled="disabled"
            hide-add-button
            key-placeholder="Header 名称"
            value-placeholder="Header 值"
            @update:model-value="updateField('webhookHeaders', $event)"
          />
        </div>

        <WebhookQueryEditor
          :model-value="webhookParams"
          :disabled="disabled"
          @update:model-value="updateField('webhookParams', $event)"
        />

        <SchemaFieldsEditor
          :model-value="webhookBodySchema"
          :disabled="disabled"
          title="请求 Body"
          preview-label="JSON Schema"
          empty-text="尚未配置请求 Body"
          help-text="请求 Body 仅可在这里打开配置弹框修改，保存时校验字段定义。"
          dialog-title="配置请求 Body"
          dialog-description="定义请求 Body 的字段、类型、描述、默认值与必填规则。"
          empty-editor-text="还没有请求 Body 字段"
          @update:model-value="updateWebhookBodySchema"
        />
      </div>
    </section>
  </div>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'
import {
  Button,
  Input,
  Label,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Switch,
} from '@ai-reflow/ui'
import {
  Clock3,
  Copy,
  Plus,
} from 'lucide-vue-next'
import type { WorkflowNode } from '@/shared/types'
import SchemaFieldsEditor from '@/components/SchemaFieldsEditor.vue'
import KeyValueEditor from './KeyValueEditor.vue'
import ScheduleTriggerEditor from './ScheduleTriggerEditor.vue'
import WebhookQueryEditor from './WebhookQueryEditor.vue'
import {
  buildScheduleCron,
  normalizeScheduleTrigger,
  type ScheduleTriggerConfig,
} from './startTrigger'
import {
  buildJsonBodySample,
  normalizeWebhookQueryParams,
} from './webhookRequest'

const props = defineProps<{
  node: WorkflowNode
  disabled: boolean
  workflowId?: string
}>()

const emit = defineEmits<{
  commit: [config: Record<string, unknown>]
  flush: []
  notify: [level: 'info' | 'warn' | 'error', message: string]
}>()

const methods = ['POST', 'GET', 'PUT', 'PATCH', 'DELETE']
const contentTypes = [
  'application/json',
  'application/x-www-form-urlencoded',
  'multipart/form-data',
  'text/plain',
]

const entryMode = computed(() => String(props.node.config.entryMode ?? 'manual'))
const inputSchema = computed(() => toRecord(props.node.config.inputSchema))
const schedule = computed(() => normalizeScheduleTrigger(props.node.config.scheduleTrigger))
const webhookMethod = computed(() => String(props.node.config.webhookMethod ?? 'POST'))
const webhookUrl = computed(() => String(props.node.config.webhookUrl ?? ''))
const webhookContentType = computed(() =>
  String(props.node.config.webhookContentType ?? 'application/json'),
)
const webhookHeaders = computed(() => toRecord(props.node.config.webhookHeaders))
const webhookParams = computed(() =>
  normalizeWebhookQueryParams(props.node.config.webhookParams),
)
const webhookBodySchema = computed(() => {
  const schema = toRecord(props.node.config.webhookBodySchema)
  if (Object.keys(schema).length) return schema
  const legacy = toRecord(props.node.config.webhookBody)
  return legacy.type === 'object' && legacy.properties ? legacy : {}
})
const webhookUrlPlaceholder = computed(() => {
  const origin = typeof window === 'undefined' ? 'https://your-domain.com' : window.location.origin
  const workflow = props.workflowId || '<workflow-id>'
  const path = String(props.node.config.webhookPath ?? 'start').replace(/^\/+/, '')
  return `${origin}/api/hooks/${workflow}/${path}`
})

const headerEditor = ref<{ addRow: () => void } | null>(null)

function toRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? value as Record<string, unknown>
    : {}
}

function commit(patch: Record<string, unknown>) {
  if (props.disabled) return
  emit('commit', { ...props.node.config, ...patch })
}

function updateField(key: string, value: unknown) {
  commit({ [key]: value })
}

function updateInputSchema(value: Record<string, unknown> | undefined) {
  commit({ inputSchema: value ?? {} })
}

function toggleSchedule(enabled: boolean) {
  const next = normalizeScheduleTrigger({ ...schedule.value, enabled })
  commit({
    scheduleTrigger: next,
    scheduleCron: enabled ? buildScheduleCron(next) : '',
  })
  emit('flush')
}

function updateSchedule(value: ScheduleTriggerConfig) {
  commit({
    scheduleTrigger: value,
    scheduleCron: value.enabled ? buildScheduleCron(value) : '',
  })
}

function addHeaderRow() {
  headerEditor.value?.addRow()
}

function updateWebhookBodySchema(
  value: Record<string, unknown> | undefined,
) {
  const schema = value ?? {}
  commit({
    webhookBodySchema: schema,
    webhookBody: buildJsonBodySample(schema),
  })
}

async function copyWebhookUrl() {
  const value = webhookUrl.value || webhookUrlPlaceholder.value
  await navigator.clipboard?.writeText(value)
  emit('notify', 'info', '已复制 Webhook 请求 URL')
}
</script>
