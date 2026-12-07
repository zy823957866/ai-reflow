<template>
  <div class="key-value-editor flex flex-col gap-6px">
    <div
      v-for="row in rows"
      :key="row.id"
      class="key-value-row flex items-center gap-5px"
    >
      <Input
        class="h-32px min-w-0 flex-1 px-8px font-mono text-[12px]"
        :model-value="row.key"
        :placeholder="keyPlaceholder"
        :disabled="disabled"
        @update:model-value="updateRow(row.id, 'key', String($event))"
      />
      <VariableValueInput
        v-if="variableGroups?.length"
        class="min-w-0 flex-1"
        :model-value="row.value"
        :groups="variableGroups"
        :placeholder="valuePlaceholder"
        :disabled="disabled"
        @update:model-value="updateRow(row.id, 'value', $event)"
      />
      <Input
        v-else
        class="h-32px min-w-0 flex-1 px-8px font-mono text-[12px]"
        :model-value="rowText(row.value)"
        :placeholder="valuePlaceholder"
        :disabled="disabled"
        @update:model-value="updateRow(row.id, 'value', String($event))"
      />
      <Button
        type="button"
        variant="ghost"
        size="icon-sm"
        class="shrink-0 text-subtle"
        title="删除"
        :disabled="disabled"
        @click="removeRow(row.id)"
      >
        <X :size="13" />
      </Button>
    </div>
    <Button
      v-if="!hideAddButton"
      type="button"
      variant="outline"
      class="h-30px border-dashed text-[12px] text-subtle"
      :disabled="disabled"
      @click="addRow"
    >
      <Plus :size="13" />
      添加一项
    </Button>
  </div>
</template>

<script setup lang="ts">
import { ref, watch } from 'vue'
import { Button, Input } from '@ai-reflow/ui'
import { Plus, X } from 'lucide-vue-next'
import VariableValueInput from '@/components/variables/VariableValueInput.vue'
import type { VariableGroup } from '@/components/variables/types'

interface Row {
  id: string
  key: string
  value: unknown
}

const props = withDefaults(defineProps<{
  modelValue?: Record<string, unknown>
  disabled?: boolean
  keyPlaceholder?: string
  valuePlaceholder?: string
  hideAddButton?: boolean
  variableGroups?: VariableGroup[]
}>(), {
  modelValue: () => ({}),
  disabled: false,
  keyPlaceholder: 'key',
  valuePlaceholder: 'value',
  hideAddButton: false,
  variableGroups: undefined,
})

const emit = defineEmits<{
  'update:modelValue': [value: Record<string, unknown>]
}>()

const rows = ref<Row[]>(createRows(props.modelValue))
let lastEmitted = JSON.stringify(props.modelValue)

watch(
  () => props.modelValue,
  (value) => {
    const serialized = JSON.stringify(value ?? {})
    if (serialized === lastEmitted) return
    rows.value = createRows(value)
    lastEmitted = serialized
  },
  { deep: true },
)

function createRows(value?: Record<string, unknown>) {
  return Object.entries(value ?? {}).map(([key, item]) => ({
    id: createId(),
    key,
    value: item,
  }))
}

function createId() {
  return globalThis.crypto?.randomUUID?.() ?? `row-${Date.now()}-${Math.random()}`
}

function emitRows() {
  const value = Object.fromEntries(
    rows.value
      .map((row) => [row.key.trim(), row.value] as const)
      .filter(([key]) => Boolean(key)),
  )
  lastEmitted = JSON.stringify(value)
  emit('update:modelValue', value)
}

function updateRow(id: string, field: 'key' | 'value', value: unknown) {
  const row = rows.value.find((item) => item.id === id)
  if (!row) return
  if (field === 'key') row.key = String(value)
  else row.value = value
  emitRows()
}

function rowText(value: unknown) {
  if (value === null || value === undefined) return ''
  if (typeof value === 'string') return value
  if (typeof value === 'number' || typeof value === 'boolean') return String(value)
  try {
    return JSON.stringify(value)
  } catch {
    return String(value)
  }
}

function addRow() {
  rows.value.push({ id: createId(), key: '', value: '' })
}

function removeRow(id: string) {
  rows.value = rows.value.filter((row) => row.id !== id)
  emitRows()
}

function addRowExternal() {
  if (props.disabled) return
  addRow()
}

defineExpose({
  addRow: addRowExternal,
})
</script>
