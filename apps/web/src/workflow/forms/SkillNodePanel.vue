<template>
  <div class="skill-node-panel flex flex-col">
    <section class="border-b border-line px-15px py-13px">
      <div class="flex flex-col gap-6px" data-field-key="modelConnectionId">
        <div class="flex items-center gap-5px">
          <Label>模型</Label>
          <span class="text-danger">*</span>
        </div>
        <Select
          :model-value="modelConnectionId"
          :disabled="disabled || loading || !modelOptions.length"
          @update:model-value="updateField('modelConnectionId', String($event))"
        >
          <SelectTrigger class="h-35px px-10px text-[12px]">
            <SelectValue :placeholder="modelPlaceholder" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem
              v-for="option in modelOptions"
              :key="option.value"
              :value="option.value"
            >
              {{ option.label }}
            </SelectItem>
          </SelectContent>
        </Select>
        <p v-if="errorFor('modelConnectionId')" class="m-0 text-[12px] text-danger">
          {{ errorFor('modelConnectionId') }}
        </p>
      </div>
    </section>

    <section class="border-b border-line px-15px py-13px">
      <div class="flex flex-col gap-6px" data-field-key="installId">
        <div class="flex min-w-0 items-center gap-5px">
          <Sparkles :size="13" class="shrink-0 text-subtle" />
          <Label>技能</Label>
          <span class="text-danger">*</span>
          <LoaderCircle
            v-if="loading"
            :size="12"
            class="shrink-0 animate-spin text-subtle"
          />
        </div>
        <Select
          :model-value="installId"
          :disabled="disabled || loading || !skillOptions.length"
          @update:model-value="updateField('installId', String($event))"
        >
          <SelectTrigger class="h-35px px-10px text-[12px]">
            <SelectValue :placeholder="skillPlaceholder" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem
              v-for="option in skillOptions"
              :key="option.value"
              :value="option.value"
            >
              {{ option.label }}
            </SelectItem>
          </SelectContent>
        </Select>
        <p v-if="errorFor('installId')" class="m-0 text-[12px] text-danger">
          {{ errorFor('installId') }}
        </p>
      </div>
    </section>

    <section class="px-15px py-13px">
      <div class="mb-2.5 flex items-center justify-between gap-8px">
        <div class="flex min-w-0 items-center gap-5px">
          <MessageSquareText :size="13" class="shrink-0 text-subtle" />
          <span class="text-[12px] font-600 text-muted">输入参数</span>
          <span class="truncate text-[11px] text-subtle">
            2 个输入参数
          </span>
        </div>
        <span class="shrink-0 text-[12px] text-subtle">支持变量</span>
      </div>

      <div class="flex flex-col gap-3">
        <div
          class="min-w-0 border border-line rounded-6px bg-surface px-8px py-7px"
          :class="isModified('input') ? 'param-card--modified' : ''"
          data-field-key="input"
        >
          <div class="flex min-w-0 items-center justify-between gap-8px">
            <div class="flex min-w-0 items-center gap-5px">
              <span class="truncate font-mono text-[12px] font-600 text-ink">
                文本
              </span>
              <span class="text-danger">*</span>
              <span class="shrink-0 rounded-3px bg-surface-3 px-4px py-1px font-mono text-[10px] text-subtle">
                {{ inputParameterType }}
              </span>
            </div>
            <div class="flex shrink-0 items-center gap-4px">
              <span
                v-if="isModified('input')"
                class="rounded-3px bg-success-soft px-4px py-1px text-[10px] font-600 text-success"
              >
                已修改
              </span>
            </div>
          </div>
          <VariableValueInput
            class="mt-7px"
            :model-value="inputValue"
            :groups="variableGroups"
            :disabled="disabled"
            placeholder="请输入文本的值，或选择变量"
            @update:model-value="updateField('input', $event)"
            @blur="$emit('flush')"
          />
          <p v-if="errorFor('input')" class="m-0 mt-5px text-[12px] text-danger">
            {{ errorFor('input') }}
          </p>
        </div>

        <div
          class="min-w-0 border border-line rounded-6px bg-surface px-8px py-7px"
          :class="isModified('inputAttachments') ? 'param-card--modified' : ''"
          data-field-key="inputAttachments"
        >
          <div class="flex min-w-0 items-center justify-between gap-8px">
            <div class="flex min-w-0 items-center gap-5px">
              <span class="truncate font-mono text-[12px] font-600 text-ink">
                附件
              </span>
              <span class="shrink-0 rounded-3px bg-surface-3 px-4px py-1px font-mono text-[10px] text-subtle">
                {{ attachmentParameterType }}
              </span>
            </div>
            <div class="flex shrink-0 items-center gap-4px">
              <span
                v-if="isModified('inputAttachments')"
                class="rounded-3px bg-success-soft px-4px py-1px text-[10px] font-600 text-success"
              >
                已修改
              </span>
            </div>
          </div>
          <VariableValueInput
            class="mt-7px"
            :model-value="attachmentValue"
            :groups="variableGroups"
            :disabled="disabled"
            placeholder="请输入附件的值，或选择变量"
            @update:model-value="updateField('inputAttachments', $event)"
            @blur="$emit('flush')"
          />
          <p class="mb-0 mt-5px text-[11px] leading-[1.45] text-subtle">
            附件会随本轮输入传给技能；图片按多模态内容处理。
          </p>
          <p v-if="errorFor('inputAttachments')" class="m-0 text-[12px] text-danger">
            {{ errorFor('inputAttachments') }}
          </p>
        </div>
      </div>
    </section>
  </div>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import {
  LoaderCircle,
  MessageSquareText,
  Sparkles,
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
import {
  extractVariablePath,
  findVariable,
} from '@/components/variables/types'
import type {
  DesignerServices,
  SelectOption,
  WorkflowDefinition,
  WorkflowNode,
} from '@/shared/types'
import { getDefaultNodeConfig } from '@/shared/registry'
import { isNodeParamModified } from './nodeParamState'
import { visibleFieldError } from './validationErrors'

const props = withDefaults(defineProps<{
  node: WorkflowNode
  definition: WorkflowDefinition
  services?: DesignerServices
  disabled?: boolean
  errors?: Array<{ field?: string; message: string }>
}>(), {
  services: undefined,
  disabled: false,
  errors: () => [],
})

const emit = defineEmits<{
  'update-config': [
    nodeId: string,
    config: Record<string, unknown>,
    fieldKey: string,
  ]
  flush: []
}>()

const modelOptions = ref<SelectOption[]>([])
const skillOptions = ref<SelectOption[]>([])
const loading = ref(false)
const defaultConfig = getDefaultNodeConfig('skill')

const modelConnectionId = computed(() =>
  typeof props.node.config.modelConnectionId === 'string'
    ? props.node.config.modelConnectionId
    : '',
)
const installId = computed(() =>
  typeof props.node.config.installId === 'string'
    ? props.node.config.installId
    : '',
)
const inputValue = computed(() => props.node.config.input ?? '')
const attachmentValue = computed(() => props.node.config.inputAttachments ?? '')
const variableGroups = computed(() =>
  buildWorkflowVariableGroups(props.definition, props.node.id),
)
const inputParameterType = computed(() => {
  const path = extractVariablePath(inputValue.value)
  return findVariable(variableGroups.value, path)?.option.type ?? 'string'
})
const attachmentParameterType = computed(() => {
  const path = extractVariablePath(attachmentValue.value)
  return findVariable(variableGroups.value, path)?.option.type ?? 'file'
})
const modelPlaceholder = computed(() => {
  if (loading.value) return '正在读取模型'
  if (!modelOptions.value.length) return '暂无可用模型连接'
  return '选择模型连接'
})
const skillPlaceholder = computed(() => {
  if (loading.value) return '正在读取技能'
  if (!skillOptions.value.length) return '暂无已安装技能'
  return '选择技能'
})

watch(
  () => props.services,
  async (services) => {
    if (!services) return
    loading.value = true
    try {
      const [models, skills] = await Promise.all([
        services.loadModelOptions?.() ?? [],
        services.loadSkillOptions?.() ?? [],
      ])
      modelOptions.value = models
      skillOptions.value = skills
    } catch (cause) {
      modelOptions.value = []
      skillOptions.value = []
      services.notify?.(
        'error',
        cause instanceof Error ? cause.message : '技能节点资源加载失败。',
      )
    } finally {
      loading.value = false
    }
  },
  { immediate: true },
)

/**
 * 更新单个技能节点配置字段。
 * @param key 字段键。
 * @param value 新值。
 */
function updateField(key: string, value: unknown) {
  if (props.disabled) return
  emit('update-config', props.node.id, {
    ...props.node.config,
    [key]: value,
  }, key)
}

/**
 * 读取字段校验错误。
 * @param field 字段键。
 * @returns 首条错误文本。
 */
function errorFor(field: string) {
  return visibleFieldError(props.errors, field, { matchNested: true })
}

/**
 * 判断输入参数是否偏离技能节点默认值。
 * @param key 参数键。
 * @returns 是否已修改。
 */
function isModified(key: string) {
  return isNodeParamModified(props.node.config[key], defaultConfig[key])
}
</script>
