<template>
  <div class="http-request-node-panel flex flex-col">
    <section class="border-b border-line px-16px py-14px">
      <div class="grid items-start gap-8px" style="grid-template-columns: 96px minmax(0, 1fr)">
        <div class="flex flex-col gap-6px">
          <Label>请求方式</Label>
          <Select
            :model-value="method"
            :disabled="disabled"
            @update:model-value="updateField('method', String($event))"
          >
            <SelectTrigger class="h-34px px-9px font-mono text-[12px]">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem v-for="item in methods" :key="item" :value="item">
                {{ item }}
              </SelectItem>
            </SelectContent>
          </Select>
        </div>
        <div class="flex min-w-0 flex-col gap-6px" data-field-key="url">
          <Label>请求 URL</Label>
          <VariableValueInput
            :model-value="url"
            :groups="variableGroups"
            :disabled="disabled"
            placeholder="https://api.example.com/v1/items"
            @update:model-value="updateField('url', $event)"
            @blur="$emit('flush')"
          />
        </div>
      </div>

      <div class="mt-14px flex flex-col gap-6px">
        <Label>内容类型</Label>
        <Select
          :model-value="contentType"
          :disabled="disabled"
          @update:model-value="updateField('contentType', String($event))"
        >
          <SelectTrigger class="h-34px px-9px font-mono text-[12px]">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem
              v-for="item in contentTypes"
              :key="item"
              :value="item"
            >
              {{ item }}
            </SelectItem>
          </SelectContent>
        </Select>
      </div>
    </section>

    <section class="flex flex-col gap-14px border-b border-line px-16px py-14px">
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
            @click="headerEditor?.addRow()"
          >
            <Plus :size="13" />
          </Button>
        </div>
        <KeyValueEditor
          ref="headerEditor"
          :model-value="headers"
          :variable-groups="variableGroups"
          :disabled="disabled"
          hide-add-button
          key-placeholder="Header 名称"
          value-placeholder="Header 值或变量"
          @update:model-value="updateField('headers', $event)"
        />
      </div>

      <div class="flex flex-col gap-6px">
        <div class="flex items-center justify-between gap-8px">
          <Label>Query 参数</Label>
          <Button
            type="button"
            variant="outline"
            size="icon-sm"
            class="h-26px w-26px"
            title="添加 Query 参数"
            :disabled="disabled"
            @click="queryEditor?.addRow()"
          >
            <Plus :size="13" />
          </Button>
        </div>
        <KeyValueEditor
          ref="queryEditor"
          :model-value="queryParams"
          :variable-groups="variableGroups"
          :disabled="disabled"
          hide-add-button
          key-placeholder="参数名"
          value-placeholder="参数值或变量"
          @update:model-value="updateField('queryParams', $event)"
        />
      </div>
    </section>

    <section class="border-b border-line px-16px py-14px">
      <SchemaFieldsEditor
        :model-value="bodySchema"
        :disabled="disabled"
        title="请求 Body"
        preview-label="JSON Schema"
        empty-text="尚未配置请求 Body"
        help-text="字段默认值会作为请求值，支持在默认值中引用上游变量。"
        dialog-title="配置请求 Body"
        dialog-description="定义请求 Body 的字段、类型、默认值与必填规则；默认值支持 {{ $input.field }} 变量。"
        empty-editor-text="还没有请求 Body 字段"
        @update:model-value="updateBodySchema"
      />
    </section>

    <section class="border-b border-line px-16px py-14px" data-field-key="outputs">
      <HttpOutputParamsEditor
        :model-value="outputs"
        :disabled="disabled"
        @update:model-value="updateField('outputs', $event)"
        @flush="$emit('flush')"
      />
    </section>

    <section class="px-16px py-14px">
      <div class="grid gap-10px" style="grid-template-columns: minmax(0, 1fr) minmax(0, 1fr)">
        <div class="flex flex-col gap-6px">
          <Label>超时（毫秒）</Label>
          <Input
            class="h-32px px-8px font-mono text-[12px]"
            type="number"
            min="1000"
            :model-value="timeoutMs"
            :disabled="disabled"
            @update:model-value="updateTimeout(String($event))"
            @blur="$emit('flush')"
          />
        </div>
        <div class="flex flex-col justify-end gap-8px pb-1px">
          <label class="flex items-center justify-between gap-8px text-[12px] text-muted">
            <span>允许内网地址</span>
            <Switch
              :model-value="allowPrivate"
              :disabled="disabled"
              @update:model-value="updateField('allowPrivate', Boolean($event))"
            />
          </label>
          <label class="flex items-center justify-between gap-8px text-[12px] text-muted">
            <span>跟随重定向</span>
            <Switch
              :model-value="followRedirects"
              :disabled="disabled"
              @update:model-value="updateField('followRedirects', Boolean($event))"
            />
          </label>
        </div>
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
import { Plus } from 'lucide-vue-next'
import SchemaFieldsEditor from '@/components/SchemaFieldsEditor.vue'
import VariableValueInput from '@/components/variables/VariableValueInput.vue'
import { buildWorkflowVariableGroups } from '@/components/variables/buildWorkflowVariables'
import type {
  WorkflowDefinition,
  WorkflowNode,
} from '@/shared/types'
import HttpOutputParamsEditor from './HttpOutputParamsEditor.vue'
import KeyValueEditor from './KeyValueEditor.vue'
import { buildJsonBodySample } from './webhookRequest'

const props = defineProps<{
  node: WorkflowNode
  definition: WorkflowDefinition
  disabled: boolean
}>()

const emit = defineEmits<{
  'update-config': [
    nodeId: string,
    config: Record<string, unknown>,
    fieldKey: string,
  ]
  flush: []
}>()

const methods = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'HEAD']
const contentTypes = [
  'application/json',
  'application/x-www-form-urlencoded',
  'multipart/form-data',
  'text/plain',
]

const headerEditor = ref<{ addRow: () => void } | null>(null)
const queryEditor = ref<{ addRow: () => void } | null>(null)

const variableGroups = computed(() =>
  buildWorkflowVariableGroups(props.definition, props.node.id),
)
const method = computed(() => String(props.node.config.method ?? 'GET'))
const url = computed(() => String(props.node.config.url ?? ''))
const contentType = computed(() =>
  String(props.node.config.contentType ?? 'application/json'),
)
const headers = computed(() => toRecord(props.node.config.headers))
const queryParams = computed(() => toRecord(props.node.config.queryParams))
const bodySchema = computed(() => toRecord(props.node.config.bodySchema))
const outputs = computed(() => props.node.config.outputs)
const timeoutMs = computed(() => Number(props.node.config.timeoutMs ?? 30000))
const allowPrivate = computed(() => props.node.config.allowPrivate === true)
const followRedirects = computed(() => props.node.config.followRedirects !== false)

function updateField(key: string, value: unknown) {
  if (props.disabled) return
  emit('update-config', props.node.id, {
    ...props.node.config,
    [key]: value,
  }, key)
}

function updateBodySchema(value: Record<string, unknown> | undefined) {
  const schema = value ?? {}
  if (props.disabled) return
  emit('update-config', props.node.id, {
    ...props.node.config,
    bodySchema: schema,
    body: buildJsonBodySample(schema),
  }, 'bodySchema')
}

function updateTimeout(value: string) {
  const number = Number(value)
  if (!Number.isFinite(number)) return
  updateField('timeoutMs', Math.max(1000, Math.trunc(number)))
}

function toRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? value as Record<string, unknown>
    : {}
}
</script>
