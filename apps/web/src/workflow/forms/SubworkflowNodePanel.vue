<template>
  <div class="subworkflow-node-panel flex flex-col">
    <section class="border-b border-line px-15px pb-14px pt-13px">
      <div class="mb-10px flex items-center gap-5px text-[12px] font-600 text-muted">
        <Workflow :size="13" class="text-subtle" />
        <span>基础配置</span>
      </div>

      <div class="flex flex-col gap-12px">
        <div class="flex flex-col gap-6px" data-field-key="workflowId">
          <div class="flex items-center gap-5px">
            <Label class="text-[12px] text-muted">子工作流</Label>
            <span class="text-danger">*</span>
          </div>
          <Select
            :model-value="workflowId"
            :disabled="disabled || !workflowOptions.length"
            @update:model-value="updateWorkflow(String($event))"
          >
            <SelectTrigger class="h-35px px-10px text-[12px]">
              <SelectValue
                :placeholder="workflowOptions.length ? '请选择要调用的工作流' : '暂无可调用的工作流'"
              />
            </SelectTrigger>
            <SelectContent>
              <SelectItem
                v-for="option in workflowOptions"
                :key="option.value"
                :value="option.value"
              >
                {{ option.label }}
              </SelectItem>
            </SelectContent>
          </Select>
          <p v-if="errorFor('workflowId')" class="m-0 text-[12px] text-danger">
            {{ errorFor('workflowId') }}
          </p>
          <p
            v-else-if="workflowId && workflowOptions.length && !selectedWorkflow"
            class="m-0 text-[12px] leading-1.5 text-warning"
          >
            当前引用的工作流不存在或不可用，请重新选择。
          </p>
        </div>

        <div class="flex flex-col gap-6px" data-field-key="versionPolicy">
          <Label class="text-[12px] text-muted">版本策略</Label>
          <Select
            :model-value="versionPolicy"
            :disabled="disabled"
            @update:model-value="updateVersionPolicy(String($event))"
          >
            <SelectTrigger class="h-35px px-10px text-[12px]">
              <SelectValue placeholder="请选择版本策略" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="pinned">固定版本</SelectItem>
              <SelectItem value="latest">跟随最新</SelectItem>
            </SelectContent>
          </Select>
        </div>

        <div
          v-if="versionPolicy === 'pinned'"
          class="flex flex-col gap-6px"
          data-field-key="version"
        >
          <div class="flex items-center gap-5px">
            <Label class="text-[12px] text-muted">固定版本</Label>
            <span class="text-danger">*</span>
          </div>
          <Select
            :model-value="versionValue"
            :disabled="disabled || !workflowId || versionsLoading"
            @update:model-value="updateVersion(String($event))"
          >
            <SelectTrigger class="h-35px px-10px text-[12px]">
              <SelectValue
                :placeholder="versionsLoading
                  ? '正在读取版本'
                  : versionOptions.length
                    ? '请选择已发布版本'
                    : '暂无可选版本'"
              />
            </SelectTrigger>
            <SelectContent>
              <SelectItem
                v-for="option in versionOptions"
                :key="option.value"
                :value="option.value"
              >
                {{ option.label }}
              </SelectItem>
            </SelectContent>
          </Select>
          <p v-if="errorFor('version')" class="m-0 text-[12px] text-danger">
            {{ errorFor('version') }}
          </p>
          <p v-else-if="versionsError" class="m-0 text-[12px] text-danger">
            {{ versionsError }}
          </p>
          <p
            v-else-if="workflowId && !versionsLoading && !versionOptions.length"
            class="m-0 text-[12px] leading-1.5 text-warning"
          >
            该工作流尚无已发布版本，固定版本无法运行。
          </p>
        </div>
      </div>
    </section>

    <section class="px-15px py-13px">
      <div class="mb-10px flex min-w-0 items-center justify-between gap-8px">
        <div class="flex min-w-0 items-center gap-5px">
          <Braces :size="13" class="text-subtle" />
          <span class="text-[12px] font-600 text-muted">调用参数</span>
        </div>
        <span
          v-if="workflowId && !loading && !loadError"
          class="shrink-0 text-[11px] text-subtle"
        >
          {{ parameters.length }} 个参数
        </span>
      </div>

      <div
        v-if="!workflowId"
        class="flex items-start gap-7px rounded-6px bg-surface-2 p-10px text-[12px] leading-1.55 text-subtle"
      >
        <Info :size="14" class="mt-1px shrink-0" />
        <span>选择子工作流后，这里会自动带出它的输入参数。</span>
      </div>

      <div
        v-else-if="loading"
        class="flex h-32px items-center gap-7px text-[12px] text-subtle"
      >
        <LoaderCircle :size="14" class="animate-spin" />
        正在读取工作流参数
      </div>

      <div
        v-else-if="loadError"
        class="rounded-6px bg-danger-soft p-10px text-[12px] leading-1.55 text-danger"
      >
        {{ loadError }}
      </div>

      <div
        v-else-if="!parameters.length"
        class="rounded-6px bg-surface-2 p-10px text-[12px] leading-1.55 text-subtle"
      >
        该工作流的开始节点没有配置调用参数。
      </div>

      <div v-else class="flex flex-col gap-8px">
        <div
          v-for="parameter in parameters"
          :key="parameter.name"
          class="min-w-0 border border-line rounded-6px bg-surface px-8px py-8px"
          :data-field-key="`inputMapping.${parameter.name}`"
        >
          <div class="flex min-w-0 items-start justify-between gap-8px">
            <div class="min-w-0">
              <div class="flex min-w-0 flex-wrap items-center gap-5px">
                <span class="break-all font-mono text-[12px] font-600 text-ink">
                  {{ parameter.name }}
                </span>
                <span v-if="parameter.required" class="text-danger">*</span>
                <span class="shrink-0 rounded-3px bg-surface-3 px-4px py-1px font-mono text-[10px] text-subtle">
                  {{ parameter.type }}
                </span>
              </div>
              <p
                v-if="parameter.description"
                class="mb-0 mt-3px text-[11px] leading-1.45 text-subtle"
              >
                {{ parameter.description }}
              </p>
            </div>
          </div>

          <VariableValueInput
            class="mt-7px"
            :model-value="mappingValue(parameter.name)"
            :groups="variableGroups"
            :disabled="disabled"
            :placeholder="parameter.enum?.length
              ? `可选：${parameter.enum.join(' / ')}`
              : `请输入 ${parameter.name}，或选择变量`"
            @update:model-value="updateParameter(parameter.name, $event)"
            @blur="$emit('flush')"
          />

          <p
            v-if="errorFor(`inputMapping.${parameter.name}`) || errorFor('inputMapping')"
            class="mb-0 mt-5px text-[11px] leading-1.45 text-danger"
          >
            {{ errorFor(`inputMapping.${parameter.name}`) || errorFor('inputMapping') }}
          </p>
        </div>
      </div>
    </section>
  </div>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import {
  Braces,
  Info,
  LoaderCircle,
  Workflow,
} from 'lucide-vue-next'
import {
  Label,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@ai-reflow/ui'
import VariableValueInput from '@/components/variables/VariableValueInput.vue'
import { buildWorkflowVariableGroups } from '@/components/variables/buildWorkflowVariables'
import { visibleFieldError } from './validationErrors'
import type {
  DesignerServices,
  SelectOption,
  WorkflowCallParameter,
  WorkflowDefinition,
  WorkflowNode,
  WorkflowVersionOption,
} from '@/shared/types'

const props = defineProps<{
  node: WorkflowNode
  definition: WorkflowDefinition
  workflowOptions: SelectOption[]
  services?: DesignerServices
  disabled: boolean
  errors: Array<{ field?: string; message: string }>
}>()

const emit = defineEmits<{
  'update-config': [nodeId: string, config: Record<string, unknown>, fieldKey: string]
  'parameter-count': [count: number]
  flush: []
}>()

const parameters = ref<WorkflowCallParameter[]>([])
const loading = ref(false)
const loadError = ref('')
const versionOptions = ref<WorkflowVersionOption[]>([])
const versionsLoading = ref(false)
const versionsError = ref('')
let requestId = 0
let versionRequestId = 0

const workflowId = computed(() => String(props.node.config.workflowId ?? ''))
const versionPolicy = computed(() => String(props.node.config.versionPolicy ?? 'pinned'))
const versionValue = computed(() => {
  if (versionPolicy.value !== 'pinned') return ''
  const version = Number(props.node.config.version)
  if (Number.isInteger(version) && version > 0) return String(version)
  const versionId = String(props.node.config.versionId ?? '')
  return versionId
    ? versionOptions.value.find((option) => option.versionId === versionId)?.value ?? ''
    : ''
})
const selectedWorkflow = computed(() =>
  props.workflowOptions.find((option) => option.value === workflowId.value),
)
const variableGroups = computed(() =>
  buildWorkflowVariableGroups(props.definition, props.node.id),
)

watch(
  () => [
    workflowId.value,
    versionValue.value,
    props.services?.loadWorkflowParameters,
  ] as const,
  async ([id, version]) => {
    const currentRequest = ++requestId
    parameters.value = []
    loadError.value = ''
    emit('parameter-count', 0)
    if (!id) {
      loading.value = false
      return
    }
    if (!props.services?.loadWorkflowParameters) {
      loading.value = false
      loadError.value = '当前环境未接入工作流参数读取服务。'
      return
    }

    loading.value = true
    try {
      const result = await props.services.loadWorkflowParameters(
        id,
        version ? Number(version) : undefined,
      )
      if (currentRequest !== requestId || workflowId.value !== id) return
      parameters.value = result
      emit('parameter-count', result.length)
      applyDefaults(result)
    } catch (error) {
      if (currentRequest !== requestId) return
      loadError.value = error instanceof Error
        ? error.message
        : '读取工作流调用参数失败。'
    } finally {
      if (currentRequest === requestId) loading.value = false
    }
  },
  { immediate: true },
)

watch(
  () => [workflowId.value, props.services?.loadWorkflowVersions] as const,
  async ([id]) => {
    const currentRequest = ++versionRequestId
    versionOptions.value = []
    versionsError.value = ''
    if (!id) {
      versionsLoading.value = false
      return
    }
    if (!props.services?.loadWorkflowVersions) {
      versionsLoading.value = false
      versionsError.value = '当前环境未接入工作流版本读取服务。'
      return
    }
    versionsLoading.value = true
    try {
      const result = await props.services.loadWorkflowVersions(id)
      if (currentRequest !== versionRequestId || workflowId.value !== id) return
      versionOptions.value = result
      if (
        versionPolicy.value === 'pinned'
        && !versionValue.value
        && result.length
      ) {
        selectVersion(result[0])
        emit('flush')
      }
    } catch (error) {
      if (currentRequest !== versionRequestId) return
      versionsError.value = error instanceof Error
        ? error.message
        : '读取工作流版本失败。'
    } finally {
      if (currentRequest === versionRequestId) versionsLoading.value = false
    }
  },
  { immediate: true },
)

/**
 * 读取调用参数映射对象。
 * @returns 可写入的映射副本。
 */
function inputMapping(): Record<string, unknown> {
  const value = props.node.config.inputMapping
  if (value && typeof value === 'object' && !Array.isArray(value)) {
    return { ...(value as Record<string, unknown>) }
  }
  if (typeof value === 'string' && value.trim()) {
    try {
      const parsed: unknown = JSON.parse(value)
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        return { ...(parsed as Record<string, unknown>) }
      }
    } catch {
      // Keep malformed legacy values from blocking the generated form.
    }
  }
  return {}
}

/**
 * 读取单个调用参数的当前值。
 * @param name 参数名。
 * @returns 参数值。
 */
function mappingValue(name: string) {
  return inputMapping()[name]
}

/**
 * 更新工作流选择，并清空上一工作流的参数映射。
 * @param nextWorkflowId 新工作流 ID。
 */
function updateWorkflow(nextWorkflowId: string) {
  emit('update-config', props.node.id, {
    ...props.node.config,
    workflowId: nextWorkflowId,
    version: null,
    versionId: null,
    inputMapping: {},
  }, 'workflowId')
  emit('flush')
}

/**
 * 更新版本策略。
 * @param nextPolicy 新策略。
 */
function updateVersionPolicy(nextPolicy: string) {
  emit('update-config', props.node.id, {
    ...props.node.config,
    versionPolicy: nextPolicy,
  }, 'versionPolicy')
  if (nextPolicy === 'pinned' && !versionValue.value && versionOptions.value.length) {
    selectVersion(versionOptions.value[0])
  }
  emit('flush')
}

/**
 * 写入用户明确选择的固定版本。
 *
 * @param nextVersion 版本号字符串。
 */
function updateVersion(nextVersion: string) {
  const option = versionOptions.value.find(
    (candidate) => candidate.value === nextVersion,
  )
  if (option) selectVersion(option)
  emit('flush')
}

/**
 * 将版本号与版本 ID 一并写入节点配置。
 *
 * @param option 已发布版本选项。
 */
function selectVersion(option: WorkflowVersionOption) {
  emit('update-config', props.node.id, {
    ...props.node.config,
    version: option.version,
    versionId: option.versionId,
  }, 'version')
}

/**
 * 写入单个调用参数。
 * @param name 参数名。
 * @param value 参数值。
 */
function updateParameter(name: string, value: unknown) {
  const mapping = inputMapping()
  mapping[name] = value
  emit('update-config', props.node.id, {
    ...props.node.config,
    inputMapping: mapping,
  }, `inputMapping.${name}`)
}

/**
 * 将 Schema 默认值补充到尚未配置的调用参数。
 * @param fields 调用参数列表。
 */
function applyDefaults(fields: WorkflowCallParameter[]) {
  const mapping = inputMapping()
  let changed = false
  for (const field of fields) {
    if (Object.prototype.hasOwnProperty.call(mapping, field.name)) continue
    if (field.defaultValue === undefined) continue
    mapping[field.name] = structuredClone(field.defaultValue)
    changed = true
  }
  if (!changed) return
  emit('update-config', props.node.id, {
    ...props.node.config,
    inputMapping: mapping,
  }, 'inputMapping')
}

/**
 * 查找参数字段错误。
 * @param key 字段键。
 * @returns 错误文案。
 */
function errorFor(key: string) {
  return visibleFieldError(props.errors, key)
}
</script>
