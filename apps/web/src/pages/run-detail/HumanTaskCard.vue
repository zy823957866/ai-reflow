<template>
  <section class="rounded-[7px] border border-[#d9c58a] bg-[#fffaf0] p-3.5 shadow-sm">
    <div class="flex items-start justify-between gap-3">
      <div class="min-w-0">
        <div class="flex flex-wrap items-center gap-2">
          <span class="inline-flex items-center gap-1 rounded-[4px] bg-[#8a6d1f] px-1.5 py-0.5 text-[11px] font-600 text-white">
            <Hand :size="12" /> 等待人工介入
          </span>
          <strong class="text-[14px] text-ink">{{ task.title }}</strong>
          <span class="font-mono text-[11px] text-subtle">{{ task.nodeId }} · attempt {{ task.attempt }}</span>
        </div>
        <p v-if="task.description" class="mb-0 mt-1.5 text-[12px] leading-[1.6] text-muted">{{ task.description }}</p>
      </div>
      <span v-if="task.expiresAt" class="shrink-0 text-[11px] text-[#8a6d1f]">
        截止 {{ formatDateTime(task.expiresAt) }}
      </span>
    </div>

    <div v-if="fields.length" class="mt-3 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
      <div
        v-for="field in fields"
        :key="field.name"
        class="flex min-w-0 flex-col gap-1.5"
        :class="field.multiline ? 'sm:col-span-2' : ''"
      >
        <Label :for="`human-${task.id}-${field.name}`" class="text-[12px] text-muted">
          {{ field.label }}
          <span v-if="field.required" class="text-danger">*</span>
        </Label>

        <Checkbox
          v-if="field.kind === 'boolean'"
          :id="`human-${task.id}-${field.name}`"
          :model-value="Boolean(values[field.name])"
          @update:model-value="values[field.name] = Boolean($event)"
        />

        <Select
          v-else-if="field.kind === 'enum'"
          :model-value="String(values[field.name] ?? '')"
          @update:model-value="values[field.name] = $event"
        >
          <SelectTrigger :id="`human-${task.id}-${field.name}`" class="h-[34px] text-[12px]">
            <SelectValue :placeholder="field.placeholder" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem
              v-for="option in field.options"
              :key="option"
              :value="option"
            >
              {{ option }}
            </SelectItem>
          </SelectContent>
        </Select>

        <Input
          v-else-if="field.kind === 'number'"
          :id="`human-${task.id}-${field.name}`"
          :model-value="numberValue(field.name)"
          @update:model-value="values[field.name] = $event === '' ? undefined : Number($event)"
          type="number"
          class="h-[34px] text-[12px]"
          :placeholder="field.placeholder"
        />

        <Textarea
          v-else-if="field.multiline"
          :id="`human-${task.id}-${field.name}`"
          :model-value="textValue(field.name)"
          @update:model-value="values[field.name] = $event"
          class="min-h-[76px] text-[12px]"
          :placeholder="field.placeholder"
        />

        <Input
          v-else
          :id="`human-${task.id}-${field.name}`"
          :model-value="textValue(field.name)"
          @update:model-value="values[field.name] = $event"
          class="h-[34px] text-[12px]"
          :placeholder="field.placeholder"
        />
      </div>
    </div>

    <div class="mt-3 flex flex-col gap-1.5">
      <Label :for="`human-${task.id}-comment`" class="text-[12px] text-muted">
        {{ task.mode === 'approval' ? '审批意见' : '补充说明' }}
      </Label>
      <Textarea
        :id="`human-${task.id}-comment`"
        v-model="comment"
        class="min-h-[64px] text-[12px]"
        placeholder="可选"
      />
    </div>

    <p v-if="error" class="mb-0 mt-2 text-[12px] text-danger">{{ error }}</p>

    <div class="mt-3 flex flex-wrap items-center justify-end gap-2">
      <template v-if="task.mode === 'approval'">
        <Button
          v-if="task.decisionOptions.includes('rejected')"
          variant="destructive"
          :disabled="pending"
          @click="submit('rejected')"
        >
          <X :size="14" /> 驳回
        </Button>
        <Button
          v-if="task.decisionOptions.includes('approved')"
          :disabled="pending"
          @click="submit('approved')"
        >
          <Check :size="14" /> 通过并继续
        </Button>
      </template>
      <template v-else>
        <Button
          v-for="action in task.decisionOptions"
          :key="action"
          :variant="action === 'rejected' ? 'destructive' : 'default'"
          :disabled="pending"
          @click="submit(action)"
        >
          <component :is="action === 'rejected' ? X : Check" :size="14" />
          {{ action === 'approved' ? '提交并继续' : '驳回' }}
        </Button>
      </template>
    </div>
  </section>
</template>

<script setup lang="ts">
import { computed, reactive, ref, watch } from 'vue'
import { Check, Hand, X } from 'lucide-vue-next'
import {
  Button,
  Checkbox,
  Input,
  Label,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Textarea,
} from '@ai-reflow/ui'
import { formatDateTime } from '@/shared/format'
import type { HumanTask } from '@/shared/types'

interface SchemaProperty {
  type?: string
  title?: string
  description?: string
  enum?: unknown[]
  format?: string
  'x-widget'?: string
}

interface HumanField {
  name: string
  label: string
  kind: 'string' | 'number' | 'boolean' | 'enum'
  required: boolean
  multiline: boolean
  placeholder: string
  options: string[]
}

const props = defineProps<{
  task: HumanTask
  pending?: boolean
}>()

const emit = defineEmits<{
  submit: [payload: {
    action: 'approved' | 'rejected'
    values: Record<string, unknown>
    comment: string
  }]
}>()

const values = reactive<Record<string, unknown>>({})
const comment = ref('')
const error = ref('')

const schema = computed(() => {
  const raw = props.task.formSchema
  if (!raw || typeof raw !== 'object') return {}
  return raw as {
    properties?: Record<string, SchemaProperty>
    required?: string[]
  }
})

const fields = computed<HumanField[]>(() => {
  const properties = schema.value.properties ?? {}
  const required = new Set(schema.value.required ?? [])
  return Object.entries(properties).map(([name, property]) => {
    const options = Array.isArray(property.enum)
      ? property.enum.map((item) => String(item))
      : []
    const type = property.type ?? 'string'
    const kind =
      options.length
        ? 'enum'
        : type === 'boolean'
          ? 'boolean'
          : type === 'number' || type === 'integer'
            ? 'number'
            : 'string'
    const multiline =
      kind === 'string'
      && (
        property.format === 'textarea'
        || property['x-widget'] === 'textarea'
        || String(property.description ?? '').length > 80
      )
    return {
      name,
      label: property.title ?? name,
      kind,
      required: required.has(name),
      multiline,
      placeholder: property.description ?? '',
      options,
    }
  })
})

watch(
  () => props.task.id,
  () => {
    for (const key of Object.keys(values)) delete values[key]
    for (const field of fields.value) {
      values[field.name] =
        field.kind === 'boolean'
          ? false
          : field.kind === 'number'
            ? undefined
            : ''
    }
    comment.value = ''
    error.value = ''
  },
  { immediate: true },
)

/**
 * 把字段值安全转换为文本输入。
 * @param name 字段名。
 * @returns 文本值。
 */
function textValue(name: string) {
  const value = values[name]
  return typeof value === 'string' || typeof value === 'number'
    ? String(value)
    : ''
}

/**
 * 把字段值安全转换为数字输入。
 * @param name 字段名。
 * @returns 数字值或 undefined。
 */
function numberValue(name: string) {
  const value = values[name]
  return typeof value === 'number' ? value : undefined
}

/**
 * 校验必填字段并提交人工结果。
 * @param action 审批动作。
 */
function submit(action: 'approved' | 'rejected') {
  error.value = ''
  for (const field of fields.value) {
    if (!field.required) continue
    const value = values[field.name]
    if (
      field.kind === 'boolean'
        ? value !== true && value !== false
        : value === undefined || value === null || String(value).trim() === ''
    ) {
      error.value = `请填写${field.label}。`
      return
    }
  }
  emit('submit', {
    action,
    values: { ...values },
    comment: comment.value,
  })
}
</script>
