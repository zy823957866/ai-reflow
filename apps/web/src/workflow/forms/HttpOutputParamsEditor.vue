<template>
  <div class="http-output-params flex flex-col gap-8px">
    <div class="flex items-center justify-between gap-8px">
      <div class="flex min-w-0 items-center gap-6px">
        <Label>输出参数</Label>
        <span class="truncate text-[11px] text-subtle">{{ parameterSummary }}</span>
      </div>
      <Button
        type="button"
        variant="outline"
        size="icon-sm"
        class="h-26px w-26px shrink-0"
        title="添加输出参数"
        :disabled="disabled"
        @click="addRow"
      >
        <Plus :size="13" />
      </Button>
    </div>

    <div class="flex flex-col gap-6px">
      <div
        v-for="row in rows"
        :key="row.id"
        class="rounded-6px border border-line bg-surface px-8px py-7px"
      >
        <div class="flex min-w-0 items-center gap-5px">
          <Input
            class="h-28px min-w-0 flex-1 px-7px font-mono text-[12px]"
            :model-value="row.name"
            placeholder="变量名"
            :disabled="disabled"
            @update:model-value="updateName(row.id, String($event))"
            @blur="$emit('flush')"
          />
          <Select
            :model-value="row.type"
            :disabled="disabled"
            @update:model-value="updateType(row.id, String($event))"
          >
            <SelectTrigger class="h-28px w-82px shrink-0 px-7px text-[12px]">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem
                v-for="option in httpOutputTypeOptions"
                :key="option.value"
                :value="option.value"
              >
                {{ option.label }}
              </SelectItem>
            </SelectContent>
          </Select>
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            class="!h-26px !w-26px shrink-0 text-subtle hover:text-danger"
            title="删除输出参数"
            :disabled="disabled"
            @click="removeRow(row.id)"
          >
            <Trash2 :size="12" />
          </Button>
        </div>

        <div class="mt-6px grid min-w-0 gap-5px" style="grid-template-columns: minmax(0, 1fr) minmax(0, 1fr)">
          <Input
            class="h-28px min-w-0 px-7px font-mono text-[12px]"
            :model-value="row.path"
            placeholder="响应路径，如 body.data.city"
            :disabled="disabled"
            @update:model-value="updatePath(row.id, String($event))"
            @blur="$emit('flush')"
          />
          <Input
            class="h-28px min-w-0 px-7px text-[12px]"
            :model-value="row.description"
            placeholder="描述"
            :disabled="disabled"
            @update:model-value="updateDescription(row.id, String($event))"
            @blur="$emit('flush')"
          />
        </div>
      </div>

      <div
        v-if="!rows.length"
        class="flex h-34px items-center justify-center border border-dashed border-border-strong rounded-6px text-[12px] text-subtle"
      >
        暂无输出参数
      </div>
    </div>

    <p class="m-0 text-[12px] leading-[1.5] text-subtle">
      响应路径可使用 body.data.city、statusCode 或 headers.x-request-id；留空时按变量名取值。
    </p>
  </div>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import {
  Button,
  Input,
  Label,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@ai-reflow/ui'
import { Plus, Trash2 } from 'lucide-vue-next'
import {
  createHttpOutputParam,
  httpOutputTypeOptions,
  normalizeHttpOutputParams,
  serializeHttpOutputParams,
  type HttpOutputParam,
  type HttpOutputValueType,
} from '@/shared/httpOutputs'

const props = withDefaults(defineProps<{
  modelValue?: unknown
  disabled?: boolean
}>(), {
  modelValue: undefined,
  disabled: false,
})

const emit = defineEmits<{
  'update:modelValue': [value: HttpOutputParam[]]
  flush: []
}>()

const rows = ref<HttpOutputParam[]>(normalizeHttpOutputParams(props.modelValue))
let lastEmitted = JSON.stringify(serializeHttpOutputParams(rows.value))

const parameterSummary = computed(() => `${rows.value.length} 个参数`)

watch(
  () => props.modelValue,
  (value) => {
    const serialized = JSON.stringify(
      serializeHttpOutputParams(normalizeHttpOutputParams(value)),
    )
    if (serialized === lastEmitted) return
    rows.value = normalizeHttpOutputParams(value)
    lastEmitted = serialized
  },
  { deep: true },
)

function addRow() {
  if (props.disabled) return
  let index = rows.value.length + 1
  const names = new Set(rows.value.map((row) => row.name))
  let name = `result${index}`
  while (names.has(name)) {
    index += 1
    name = `result${index}`
  }
  rows.value.push(createHttpOutputParam(name))
  emitRows()
  emit('flush')
}

function removeRow(id: string) {
  if (props.disabled) return
  rows.value = rows.value.filter((row) => row.id !== id)
  emitRows()
  emit('flush')
}

function updateName(id: string, name: string) {
  const row = rows.value.find((item) => item.id === id)
  if (!row || props.disabled) return
  const previousName = row.name
  row.name = name
  if (!row.path.trim() || row.path.trim() === previousName.trim()) {
    row.path = name
  }
  emitRows()
}

function updateType(id: string, type: string) {
  const row = rows.value.find((item) => item.id === id)
  if (!row || props.disabled) return
  row.type = httpOutputTypeOptions.some((option) => option.value === type)
    ? type as HttpOutputValueType
    : 'string'
  emitRows()
}

function updatePath(id: string, path: string) {
  const row = rows.value.find((item) => item.id === id)
  if (!row || props.disabled) return
  row.path = path
  emitRows()
}

function updateDescription(id: string, description: string) {
  const row = rows.value.find((item) => item.id === id)
  if (!row || props.disabled) return
  row.description = description
  emitRows()
}

function emitRows() {
  const value = serializeHttpOutputParams(rows.value)
  lastEmitted = JSON.stringify(value)
  emit('update:modelValue', value)
}
</script>
