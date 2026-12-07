<template>
  <div class="mcp-node-panel flex flex-col gap-16px px-16px pb-17px pt-14px">
    <div class="field-row flex flex-col gap-7px">
      <div class="flex items-center gap-5px text-[12px] text-muted">
        <span>MCP Server</span>
        <span class="text-danger">*</span>
      </div>
      <Select
        :model-value="serverId"
        :disabled="disabled || loadingServers || !serverOptions.length"
        @update:model-value="updateServer"
      >
        <SelectTrigger class="h-35px px-10px text-[12px]">
          <SelectValue :placeholder="serverPlaceholder" />
        </SelectTrigger>
        <SelectContent>
          <SelectItem
            v-for="option in serverOptions"
            :key="option.value"
            :value="option.value"
          >
            {{ option.label }}
          </SelectItem>
        </SelectContent>
      </Select>
      <div v-if="serverError" class="text-[12px] leading-[1.45] text-danger">
        {{ serverError }}
      </div>
    </div>

    <div class="field-row flex flex-col gap-7px">
      <div class="flex items-center gap-5px text-[12px] text-muted">
        <span>工具名</span>
        <span class="text-danger">*</span>
        <LoaderCircle
          v-if="loadingTools"
          :size="12"
          class="animate-spin text-subtle"
        />
      </div>
      <Select
        :model-value="selectedToolName"
        :disabled="disabled || !serverId || loadingTools || !toolOptions.length"
        @update:model-value="updateToolName"
      >
        <SelectTrigger class="h-35px px-10px text-[12px]">
          <SelectValue :placeholder="toolPlaceholder" />
        </SelectTrigger>
        <SelectContent>
          <SelectItem
            v-for="option in toolOptions"
            :key="option.value"
            :value="option.value"
          >
            {{ option.label }}
          </SelectItem>
        </SelectContent>
      </Select>
      <div class="text-[12px] leading-[1.55] text-subtle">
        仅显示当前 MCP 已启用的工具。
      </div>
    </div>

    <div class="field-row flex flex-col gap-8px">
      <div class="flex items-center justify-between gap-8px">
        <div class="flex min-w-0 items-center gap-6px">
          <span class="shrink-0 text-[12px] text-muted">调用参数</span>
          <span
            v-if="selectedTool"
            class="truncate text-[11px] text-subtle"
          >
            {{ parameterSummary }}
          </span>
        </div>
        <Button
          type="button"
          variant="link"
          size="xs"
          class="gap-4px text-[12px]"
          :disabled="disabled"
          @click="addArgument"
        >
          <Plus :size="12" />
          添加参数
        </Button>
      </div>

      <div class="flex flex-col gap-6px">
        <div
          v-for="row in argumentRows"
          :key="row.id"
          class="min-w-0 border border-line rounded-6px bg-surface px-8px py-7px"
          :class="isModified(row) ? 'param-card--modified' : ''"
        >
          <div
            v-if="row.source === 'tool'"
            class="flex min-w-0 items-center justify-between gap-8px"
          >
            <div class="flex min-w-0 items-center gap-5px">
              <span
                class="truncate font-mono text-[12px] font-600 text-ink"
                :title="row.key"
              >
                {{ row.key }}
              </span>
              <span
                v-if="row.label !== row.key"
                class="truncate text-[11px] text-muted"
              >
                {{ row.label }}
              </span>
              <span v-if="row.required" class="text-danger">*</span>
              <span class="shrink-0 rounded-3px bg-surface-3 px-4px py-1px font-mono text-[10px] text-subtle">
                {{ row.type }}
              </span>
            </div>
            <div class="flex shrink-0 items-center gap-4px">
              <span
                v-if="isModified(row)"
                class="rounded-3px bg-success-soft px-4px py-1px text-[10px] font-600 text-success"
              >
                已修改
              </span>
            </div>
          </div>
          <div
            v-else
            class="flex min-w-0 items-center gap-5px"
          >
            <Input
              class="h-28px min-w-0 flex-1 px-7px font-mono text-[12px]"
              :model-value="row.key"
              placeholder="参数名"
              :disabled="disabled"
              @update:model-value="updateArgumentKey(row.id, String($event))"
              @blur="$emit('flush')"
            />
            <span class="shrink-0 rounded-3px bg-surface-3 px-4px py-1px text-[10px] text-subtle">
              自定义
            </span>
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
              @click="removeArgument(row.id)"
            >
              <X :size="13" />
            </Button>
          </div>
          <VariableValueInput
            class="mt-7px"
            :model-value="row.value"
            :groups="variableGroups"
            :disabled="disabled"
            placeholder="参数值"
            @update:model-value="updateArgumentValue(row.id, $event)"
            @blur="$emit('flush')"
          />
          <p
            v-if="row.description"
            class="mb-0 mt-5px text-[11px] leading-[1.45] text-subtle"
          >
            {{ row.description }}
          </p>
        </div>

        <div
          v-if="!argumentRows.length"
          class="flex h-34px items-center justify-center border border-dashed border-border-strong rounded-6px text-[12px] text-subtle"
        >
          暂无参数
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
  LoaderCircle,
  Plus,
  X,
} from 'lucide-vue-next'
import {
  Button,
  Input,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@ai-reflow/ui'
import VariableValueInput from '@/components/variables/VariableValueInput.vue'
import { buildWorkflowVariableGroups } from '@/components/variables/buildWorkflowVariables'
import {
  buildMcpArgumentRows,
  mcpArgumentsFromRows,
  readMcpToolParameters,
  type McpArgumentRowDraft,
} from './mcpToolParameters'
import { isNodeParamModified } from './nodeParamState'
import { visibleFieldError } from './validationErrors'
import type {
  DesignerServices,
  McpToolOption,
  SelectOption,
  WorkflowDefinition,
  WorkflowNode,
} from '@/shared/types'

interface ArgumentRow extends McpArgumentRowDraft {
  id: string
}

const props = defineProps<{
  node: WorkflowNode
  definition: WorkflowDefinition
  services?: DesignerServices
  disabled?: boolean
  errors?: Array<{ field?: string; message: string }>
}>()

const emit = defineEmits<{
  'update-config': [
    nodeId: string,
    config: Record<string, unknown>,
    fieldKey: string,
  ]
  flush: []
}>()

const serverOptions = ref<SelectOption[]>([])
const toolOptions = ref<McpToolOption[]>([])
const loadingServers = ref(false)
const loadingTools = ref(false)
const argumentRows = ref<ArgumentRow[]>([])
let rowSequence = 0
let lastArgumentsJson = ''

const serverId = computed(() =>
  typeof props.node.config.serverId === 'string'
    ? props.node.config.serverId
    : '',
)

const selectedToolName = computed(() => {
  const configured = props.node.config.toolName
  if (typeof configured === 'string' && configured) return configured
  const legacy = props.node.config.toolNames
  if (typeof legacy === 'string' && legacy) return legacy
  if (Array.isArray(legacy)) {
    return legacy.find(
      (item): item is string => typeof item === 'string' && Boolean(item),
    ) ?? ''
  }
  return ''
})

const selectedTool = computed(() =>
  toolOptions.value.find(
    (option) => option.value === selectedToolName.value,
  ),
)

const toolParameters = computed(() =>
  readMcpToolParameters(selectedTool.value?.schema),
)

const parameterSummary = computed(() => {
  const count = toolParameters.value.length
  return `${count} 个工具参数`
})

const variableGroups = computed(() =>
  buildWorkflowVariableGroups(props.definition, props.node.id),
)

const serverError = computed(() =>
  visibleFieldError(props.errors, 'serverId'),
)

const serverPlaceholder = computed(() => {
  if (loadingServers.value) return '正在读取 MCP Server'
  if (!serverOptions.value.length) return '暂无可用 MCP Server'
  return '请选择'
})

const toolPlaceholder = computed(() => {
  if (!serverId.value) return '请先选择 MCP Server'
  if (loadingTools.value) return '正在读取工具'
  if (!toolOptions.value.length) return '当前 MCP 暂无已启用工具'
  return '请选择工具'
})

watch(
  () => props.services,
  () => void loadServers(),
  { immediate: true },
)

watch(
  () => [props.services, serverId.value] as const,
  () => void loadTools(),
  { immediate: true },
)

watch(
  () => props.node.id,
  () => {
    reconcileRows(props.node.config.arguments)
  },
  { immediate: true },
)

watch(
  () => props.node.config.arguments,
  (value) => {
    const serialized = JSON.stringify(
      value && typeof value === 'object' && !Array.isArray(value)
        ? value
        : {},
    )
    if (serialized === lastArgumentsJson) return
    reconcileRows(value)
  },
  { deep: true },
)

/**
 * 读取可选 MCP 连接。
 */
async function loadServers() {
  if (!props.services?.loadMcpServers) {
    serverOptions.value = []
    return
  }
  loadingServers.value = true
  try {
    serverOptions.value = await props.services.loadMcpServers()
  } catch (error) {
    serverOptions.value = []
    props.services.notify?.(
      'error',
      error instanceof Error ? error.message : 'MCP Server 加载失败。',
    )
  } finally {
    loadingServers.value = false
  }
}

/**
 * 读取当前 Server 的可用工具。
 */
async function loadTools() {
  if (!serverId.value || !props.services?.loadMcpTools) {
    toolOptions.value = []
    return
  }
  loadingTools.value = true
  try {
    toolOptions.value = await props.services.loadMcpTools(serverId.value)
    reconcileRows(currentArgumentValues())
  } catch (error) {
    toolOptions.value = []
    props.services.notify?.(
      'error',
      error instanceof Error ? error.message : 'MCP 工具加载失败。',
    )
  } finally {
    loadingTools.value = false
  }
}

/**
 * 切换 MCP Server 并清空不再匹配的工具选择。
 * @param value 新 Server ID。
 */
function updateServer(value: unknown) {
  if (props.disabled) return
  argumentRows.value = argumentRows.value.filter(
    (row) => row.source === 'manual',
  )
  const argumentsValue = mcpArgumentsFromRows(argumentRows.value)
  lastArgumentsJson = JSON.stringify(argumentsValue)
  updateConfig({
    serverId: String(value),
    toolName: '',
    arguments: argumentsValue,
  }, 'serverId')
  emit('flush')
}

/**
 * 更新选中的工具。
 * @param value 工具名。
 */
function updateToolName(value: unknown) {
  if (props.disabled) return
  const toolName = String(value)
  const tool = toolOptions.value.find((option) => option.value === toolName)
  replaceArgumentRows(
    buildMcpArgumentRows({
      schema: tool?.schema,
      existingArguments: currentArgumentValues(),
      previousRows: argumentRows.value,
    }),
  )
  const argumentsValue = mcpArgumentsFromRows(argumentRows.value)
  lastArgumentsJson = JSON.stringify(argumentsValue)
  updateConfig({
    toolName,
    arguments: argumentsValue,
  }, 'toolName')
  emit('flush')
}

/**
 * 添加一个空参数行。
 */
function addArgument() {
  if (props.disabled) return
  const keys = new Set(argumentRows.value.map((row) => row.key))
  let index = argumentRows.value.length + 1
  let key = `param${index}`
  while (keys.has(key)) {
    index += 1
    key = `param${index}`
  }
  argumentRows.value.push({
    id: nextRowId(),
    key,
    value: '',
    source: 'manual',
    label: key,
    type: 'custom',
    required: false,
  })
  commitArguments()
  emit('flush')
}

/**
 * 删除指定参数行。
 * @param id 参数行 ID。
 */
function removeArgument(id: string) {
  if (props.disabled) return
  const target = argumentRows.value.find((row) => row.id === id)
  if (!target || target.source !== 'manual') return
  argumentRows.value = argumentRows.value.filter((row) => row.id !== id)
  commitArguments()
  emit('flush')
}

/**
 * 更新参数名。
 * @param id 参数行 ID。
 * @param key 新参数名。
 */
function updateArgumentKey(id: string, key: string) {
  if (props.disabled) return
  const row = argumentRows.value.find((item) => item.id === id)
  if (!row || row.source !== 'manual') return
  row.key = key
  row.label = key
  commitArguments()
}

/**
 * 更新参数值。
 * @param id 参数行 ID。
 * @param value 新参数值。
 */
function updateArgumentValue(id: string, value: unknown) {
  if (props.disabled) return
  const row = argumentRows.value.find((item) => item.id === id)
  if (!row) return
  row.value = value
  commitArguments()
}

/**
 * 将参数行同步回节点配置。
 */
function commitArguments() {
  const args = mcpArgumentsFromRows(argumentRows.value)
  lastArgumentsJson = JSON.stringify(args)
  updateConfig({ arguments: args }, 'arguments')
}

/**
 * 写入节点配置并移除旧版多工具字段。
 * @param patch 配置补丁。
 * @param fieldKey 变更字段键。
 */
function updateConfig(
  patch: Record<string, unknown>,
  fieldKey: string,
) {
  const next = { ...props.node.config, ...patch }
  if ('serverId' in patch || 'toolName' in patch) {
    delete next.toolNames
  }
  emit('update-config', props.node.id, next, fieldKey)
}

/**
 * 将参数对象转换为可编辑行。
 * @param value 参数对象。
 * @returns 参数行。
 */
function toArgumentRows(value: unknown): ArgumentRow[] {
  if (typeof value === 'string' && value.trim()) {
    return [{
      id: nextRowId(),
      key: 'query',
      value,
      source: 'manual',
      label: 'query',
      type: 'custom',
      required: false,
    }]
  }
  if (!value || typeof value !== 'object' || Array.isArray(value)) return []
  return Object.entries(value as Record<string, unknown>).map(([key, item]) => ({
    id: nextRowId(),
    key,
    value: item,
    source: 'manual',
    label: key,
    type: 'custom',
    required: false,
  }))
}

/**
 * 用当前工具 schema 重建参数行并保留手动参数。
 * @param value 已有参数对象或旧版字符串值。
 */
function reconcileRows(value: unknown) {
  replaceArgumentRows(
    buildMcpArgumentRows({
      schema: selectedTool.value?.schema,
      existingArguments: toArgumentObject(value),
      previousRows: toArgumentRows(value),
    }),
  )
  lastArgumentsJson = JSON.stringify(mcpArgumentsFromRows(argumentRows.value))
}

/**
 * 将工具或手动参数草稿转换为带稳定行 ID 的状态。
 * @param rows 参数草稿。
 */
function replaceArgumentRows(rows: readonly McpArgumentRowDraft[]) {
  const existingIds = new Map(
    argumentRows.value.map((row) => [row.key, row.id]),
  )
  argumentRows.value = rows.map((row) => ({
    ...row,
    id: existingIds.get(row.key) ?? nextRowId(),
  }))
}

/**
 * 读取当前参数行的有效值。
 * @returns 参数对象。
 */
function currentArgumentValues() {
  return mcpArgumentsFromRows(argumentRows.value)
}

/**
 * 将旧版字符串或对象参数归一化为对象。
 * @param value 节点参数配置。
 * @returns 参数对象。
 */
function toArgumentObject(value: unknown) {
  if (typeof value === 'string' && value.trim()) return { query: value }
  return value && typeof value === 'object' && !Array.isArray(value)
    ? value as Record<string, unknown>
    : {}
}

/**
 * 生成稳定的参数行 ID。
 * @returns 行 ID。
 */
function nextRowId() {
  rowSequence += 1
  return `arg_${rowSequence}`
}

/**
 * 判断 MCP 参数行是否偏离工具默认值或属于自定义参数。
 * @param row 参数行。
 * @returns 是否已修改。
 */
function isModified(row: ArgumentRow) {
  if (row.source === 'manual') {
    return Boolean(row.key.trim() || row.value)
  }
  return isNodeParamModified(row.value, row.defaultValue)
}
</script>
