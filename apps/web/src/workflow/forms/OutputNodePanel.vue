<template>
  <div class="output-node-panel flex flex-col">
    <div class="output-mode-row flex items-center gap-10px border-b border-line px-16px py-12px">
      <div class="min-w-0 flex-1">
        <div class="flex items-center gap-6px text-[12px] text-muted">
          <Switch
            :model-value="streaming"
            :disabled="disabled"
            @update:model-value="updateStreaming"
          />
          <span>流式输出</span>
          <span
            class="rounded-3px px-4px py-1px font-mono text-[10px]"
            :class="streaming ? 'bg-primary-soft text-primary' : 'bg-surface-3 text-subtle'"
          >
            {{ streaming ? 'streaming' : 'blocking' }}
          </span>
        </div>
        <p class="mb-0 ml-0 mr-0 mt-5px text-[12px] leading-[1.5] text-subtle">
          {{ streaming ? '调用后持续推送运行事件，结束时下发最终结果。' : '未勾选时等待运行结束，一次调用直接返回结果。' }}
        </p>
      </div>
    </div>

    <div class="output-params px-16px pb-16px pt-13px">
      <div class="flex items-center justify-between gap-8px">
        <div class="flex min-w-0 items-center gap-6px">
          <span class="shrink-0 text-[12px] font-600 text-muted">输出参数</span>
          <span class="truncate text-[11px] text-subtle">{{ parameterSummary }}</span>
        </div>
        <Button
          type="button"
          variant="link"
          size="xs"
          class="gap-4px text-[12px]"
          :disabled="disabled"
          @click="addParameter"
        >
          <Plus :size="12" />
          添加参数
        </Button>
      </div>

      <div class="mt-8px flex flex-col gap-6px">
        <div
          v-for="row in rows"
          :key="row.id"
          class="output-param-row min-w-0 border border-line rounded-6px bg-surface px-8px py-7px"
          :class="isModified(row) ? 'param-card--modified' : ''"
        >
          <div class="flex min-w-0 items-center gap-5px">
            <Input
              class="h-28px min-w-0 flex-1 px-7px font-mono text-[12px]"
              :model-value="row.key"
              placeholder="参数名"
              :disabled="disabled"
              @update:model-value="updateKey(row.id, String($event))"
              @blur="$emit('flush')"
            />
            <span
              v-if="isModified(row)"
              class="shrink-0 rounded-3px bg-success-soft px-4px py-1px text-[10px] font-600 text-success"
            >
              已修改
            </span>
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              class="!h-24px !w-24px shrink-0 text-subtle"
              title="删除参数"
              :disabled="disabled"
              @click="removeParameter(row.id)"
            >
              <X :size="13" />
            </Button>
          </div>
          <VariableValueInput
            class="mt-7px"
            :model-value="row.value"
            :groups="variableGroups"
            :disabled="disabled"
            placeholder="引用上游输出"
            @update:model-value="updateValue(row.id, $event)"
            @blur="$emit('flush')"
          />
        </div>

        <div
          v-if="!rows.length"
          class="flex h-34px items-center justify-center border border-dashed border-border-strong rounded-6px text-[12px] text-subtle"
        >
          暂无输出参数
        </div>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import {
  computed,
  ref,
  watch,
} from 'vue'
import {
  Plus,
  X,
} from 'lucide-vue-next'
import {
  Button,
  Input,
  Switch,
} from '@ai-reflow/ui'
import VariableValueInput from '@/components/variables/VariableValueInput.vue'
import { buildWorkflowVariableGroups } from '@/components/variables/buildWorkflowVariables'
import { isNodeParamModified } from './nodeParamState'
import type {
  WorkflowDefinition,
  WorkflowNode,
} from '@/shared/types'

interface ParameterRow {
  id: string
  key: string
  value: unknown
}

const props = defineProps<{
  node: WorkflowNode
  definition: WorkflowDefinition
  disabled?: boolean
}>()

const emit = defineEmits<{
  'update-config': [
    nodeId: string,
    config: Record<string, unknown>,
    fieldKey: string,
  ]
  flush: []
}>()

const rows = ref<ParameterRow[]>([])
let rowSequence = 0
let lastOutputsJson = ''

/**
 * 开关缺省即流式，只有显式关闭才走阻塞。
 */
const streaming = computed(() => props.node.config.streaming !== false)

const variableGroups = computed(() =>
  buildWorkflowVariableGroups(props.definition, props.node.id),
)

const parameterSummary = computed(() =>
  `${rows.value.length} 个参数`,
)

watch(
  () => props.node.id,
  () => reconcileRows(props.node.config),
  { immediate: true },
)

watch(
  () => props.node.config.outputs,
  () => {
    const serialized = JSON.stringify(outputsObject(props.node.config.outputs))
    if (serialized === lastOutputsJson) return
    reconcileRows(props.node.config)
  },
  { deep: true },
)

/**
 * 切换流式输出。
 * @param value 新的开关值。
 */
function updateStreaming(value: unknown) {
  if (props.disabled) return
  updateConfig({ streaming: Boolean(value) }, 'streaming')
  emit('flush')
}

/**
 * 追加一个空输出参数。
 */
function addParameter() {
  if (props.disabled) return
  const keys = new Set(rows.value.map((row) => row.key))
  let index = rows.value.length + 1
  let key = `result${index}`
  while (keys.has(key)) {
    index += 1
    key = `result${index}`
  }
  rows.value.push({
    id: nextRowId(),
    key,
    value: '',
  })
  commitRows()
  emit('flush')
}

/**
 * 删除指定输出参数。
 * @param id 参数行 ID。
 */
function removeParameter(id: string) {
  if (props.disabled) return
  rows.value = rows.value.filter((row) => row.id !== id)
  commitRows()
  emit('flush')
}

/**
 * 更新参数名。
 * @param id 参数行 ID。
 * @param key 新的参数名。
 */
function updateKey(id: string, key: string) {
  if (props.disabled) return
  const row = rows.value.find((item) => item.id === id)
  if (!row) return
  row.key = key
  commitRows()
}

/**
 * 更新参数引用的上游输出。
 * @param id 参数行 ID。
 * @param value 变量引用或字面量。
 */
function updateValue(id: string, value: unknown) {
  if (props.disabled) return
  const row = rows.value.find((item) => item.id === id)
  if (!row) return
  row.value = value
  commitRows()
}

/**
 * 将参数行写回节点配置，并清理旧版输出字段。
 */
function commitRows() {
  const outputs = rowsToObject(rows.value)
  lastOutputsJson = JSON.stringify(outputs)
  const next: Record<string, unknown> = { ...props.node.config, outputs }
  delete next.outputMapping
  delete next.content
  delete next.mode
  emit('update-config', props.node.id, next, 'outputs')
}

/**
 * 写入单个配置字段。
 * @param patch 配置补丁。
 * @param fieldKey 变更字段键。
 */
function updateConfig(
  patch: Record<string, unknown>,
  fieldKey: string,
) {
  emit('update-config', props.node.id, { ...props.node.config, ...patch }, fieldKey)
}

/**
 * 用节点配置重建参数行，兼容旧的 outputMapping 与 content。
 * @param config 节点配置。
 */
function reconcileRows(config: Record<string, unknown>) {
  const outputs = outputsObject(config.outputs)
  const source = Object.keys(outputs).length
    ? outputs
    : legacyOutputs(config)
  const existingIds = new Map(rows.value.map((row) => [row.key, row.id]))
  rows.value = Object.entries(source).map(([key, value]) => ({
    id: existingIds.get(key) ?? nextRowId(),
    key,
    value,
  }))
  lastOutputsJson = JSON.stringify(outputs)
}

/**
 * 把旧版输出映射转换为参数对象。
 * @param config 节点配置。
 * @returns 参数对象。
 */
function legacyOutputs(config: Record<string, unknown>) {
  const mapping = config.outputMapping
  if (mapping && typeof mapping === 'object' && !Array.isArray(mapping)) {
    return mapping as Record<string, unknown>
  }
  if (typeof config.content === 'string' && config.content.trim()) {
    return { text: config.content }
  }
  return {}
}

/**
 * 归一化输出参数对象。
 * @param value 节点配置中的 outputs。
 * @returns 参数对象。
 */
function outputsObject(value: unknown) {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? value as Record<string, unknown>
    : {}
}

/**
 * 将参数行转换为对象，忽略空参数名。
 * @param list 参数行。
 * @returns 参数对象。
 */
function rowsToObject(list: ParameterRow[]) {
  const result: Record<string, unknown> = {}
  for (const row of list) {
    const key = row.key.trim()
    if (!key) continue
    result[key] = row.value
  }
  return result
}

/**
 * 生成稳定的参数行 ID。
 * @returns 行 ID。
 */
function nextRowId() {
  rowSequence += 1
  return `out_${rowSequence}`
}

/**
 * 判断输出参数是否已有配置值。
 * @param row 输出参数行。
 * @returns 是否已修改。
 */
function isModified(row: ParameterRow) {
  return isNodeParamModified(row.value, undefined)
}
</script>
