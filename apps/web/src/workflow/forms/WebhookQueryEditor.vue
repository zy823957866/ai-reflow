<template>
  <div class="webhook-query-editor flex flex-col gap-6px">
    <div class="flex items-center justify-between gap-8px">
      <Label>Query 参数</Label>
      <Button
        type="button"
        variant="outline"
        size="icon-sm"
        class="h-26px w-26px"
        title="添加 Query 参数"
        :disabled="disabled"
        @click="addRow"
      >
        <Plus :size="13" />
      </Button>
    </div>

    <div class="overflow-hidden rounded-6px border border-line bg-surface">
      <Table>
        <TableHeader>
          <TableRow class="bg-[var(--surface-2)]">
            <TableHead class="h-30px">变量名</TableHead>
            <TableHead class="h-30px w-104px">类型</TableHead>
            <TableHead class="h-30px w-54px text-center">必填</TableHead>
            <TableHead class="h-30px w-44px text-right">操作</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          <TableRow v-for="row in rows" :key="row.id">
            <TableCell class="p-1.5">
              <Input
                :model-value="row.name"
                class="h-28px w-full px-7px font-mono text-[12px]"
                placeholder="变量名"
                :disabled="disabled"
                @update:model-value="updateRow(row.id, 'name', String($event))"
              />
            </TableCell>
            <TableCell class="p-1.5">
              <Select
                :model-value="row.type"
                :disabled="disabled"
                @update:model-value="updateType(row.id, String($event))"
              >
                <SelectTrigger class="h-28px px-7px text-[12px]">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem
                    v-for="option in typeOptions"
                    :key="option.value"
                    :value="option.value"
                  >
                    {{ option.label }}
                  </SelectItem>
                </SelectContent>
              </Select>
            </TableCell>
            <TableCell class="p-1.5 text-center">
              <Checkbox
                :model-value="row.required"
                :disabled="disabled"
                @update:model-value="updateRequired(row.id, Boolean($event))"
              />
            </TableCell>
            <TableCell class="p-1.5 text-right">
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                class="!h-26px !w-26px text-subtle hover:text-danger"
                title="删除 Query 参数"
                :disabled="disabled"
                @click="removeRow(row.id)"
              >
                <Trash2 :size="12" />
              </Button>
            </TableCell>
          </TableRow>

          <TableRow v-if="!rows.length">
            <TableCell colspan="4" class="py-12px text-center text-[12px] text-subtle">
              还没有 Query 参数
            </TableCell>
          </TableRow>
        </TableBody>
      </Table>
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref, watch } from 'vue'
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
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@ai-reflow/ui'
import { Plus, Trash2 } from 'lucide-vue-next'
import {
  createWebhookQueryParam,
  normalizeWebhookQueryParams,
  type WebhookQueryParam,
  type WebhookQueryValueType,
} from './webhookRequest'

const props = withDefaults(defineProps<{
  modelValue?: unknown
  disabled?: boolean
}>(), {
  modelValue: undefined,
  disabled: false,
})

const emit = defineEmits<{
  'update:modelValue': [value: WebhookQueryParam[]]
}>()

const typeOptions: Array<{ value: WebhookQueryValueType; label: string }> = [
  { value: 'string', label: '字符串' },
  { value: 'number', label: '数字' },
  { value: 'boolean', label: '布尔值' },
]

const rows = ref<WebhookQueryParam[]>(normalizeWebhookQueryParams(props.modelValue))
let lastEmitted = JSON.stringify(toPersisted(rows.value))

watch(
  () => props.modelValue,
  (value) => {
    const serialized = JSON.stringify(toPersisted(normalizeWebhookQueryParams(value)))
    if (serialized === lastEmitted) return
    rows.value = normalizeWebhookQueryParams(value)
    lastEmitted = serialized
  },
  { deep: true },
)

function updateRow(
  id: string,
  field: 'name',
  value: string,
) {
  const row = rows.value.find((item) => item.id === id)
  if (!row) return
  row[field] = value
  emitRows()
}

function updateType(id: string, value: string) {
  const row = rows.value.find((item) => item.id === id)
  if (!row) return
  row.type = typeOptions.some((option) => option.value === value)
    ? value as WebhookQueryValueType
    : 'string'
  emitRows()
}

function updateRequired(id: string, required: boolean) {
  const row = rows.value.find((item) => item.id === id)
  if (!row) return
  row.required = required
  emitRows()
}

function addRow() {
  if (props.disabled) return
  rows.value.push(createWebhookQueryParam())
}

function removeRow(id: string) {
  rows.value = rows.value.filter((row) => row.id !== id)
  emitRows()
}

function emitRows() {
  const value = toPersisted(rows.value)
  lastEmitted = JSON.stringify(value)
  emit('update:modelValue', value)
}

function toPersisted(items: WebhookQueryParam[]) {
  return items
    .filter((item) => item.name.trim())
    .map((item) => ({
      id: item.id,
      name: item.name.trim(),
      type: item.type,
      required: item.required,
    }))
}
</script>
