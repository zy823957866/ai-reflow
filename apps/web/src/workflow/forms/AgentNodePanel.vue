<template>
  <div class="agent-node-panel flex flex-col">
    <section class="border-b border-line px-15px py-13px">
      <div class="mb-2.5 flex items-center justify-between gap-8px">
        <div class="flex min-w-0 items-center gap-5px">
          <MessageSquareText :size="13" class="text-subtle" />
          <span class="text-[12px] font-600 text-muted">输入参数</span>
          <span class="truncate text-[11px] text-subtle">
            2 个输入参数
          </span>
        </div>
        <span class="text-[12px] text-subtle">支持变量</span>
      </div>

      <div class="flex flex-col gap-3">
        <div
          class="min-w-0 border border-line rounded-6px bg-surface px-8px py-7px"
          :class="isModified('inputText') ? 'param-card--modified' : ''"
          data-field-key="inputText"
        >
          <div class="flex min-w-0 items-center justify-between gap-8px">
            <div class="flex min-w-0 items-center gap-5px">
              <span
                class="truncate font-mono text-[12px] font-600 text-ink"
              >
                文本
              </span>
              <span class="text-danger">*</span>
              <span class="shrink-0 rounded-3px bg-surface-3 px-4px py-1px font-mono text-[10px] text-subtle">
                {{ textParameterType }}
              </span>
            </div>
            <div class="flex shrink-0 items-center gap-4px">
              <span
                v-if="isModified('inputText')"
                class="rounded-3px bg-success-soft px-4px py-1px text-[10px] font-600 text-success"
              >
                已修改
              </span>
            </div>
          </div>
          <VariableValueInput
            class="mt-7px"
            :model-value="inputText"
            :groups="variableGroups"
            :disabled="disabled"
            :placeholder="textInputPlaceholder"
            @update:model-value="updateField('inputText', $event)"
            @blur="$emit('flush')"
          />
          <p v-if="errorFor('inputText')" class="m-0 text-[12px] text-danger">
            {{ errorFor('inputText') }}
          </p>
        </div>

        <div
          class="min-w-0 border border-line rounded-6px bg-surface px-8px py-7px"
          :class="isModified('inputAttachments') ? 'param-card--modified' : ''"
          data-field-key="inputAttachments"
        >
          <div class="flex min-w-0 items-center justify-between gap-8px">
            <div class="flex min-w-0 items-center gap-5px">
              <span
                class="truncate font-mono text-[12px] font-600 text-ink"
              >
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
            :model-value="inputAttachments"
            :groups="variableGroups"
            :disabled="disabled"
            :placeholder="attachmentInputPlaceholder"
            @update:model-value="updateField('inputAttachments', $event)"
            @blur="$emit('flush')"
          />
          <p class="mb-0 mt-5px text-[11px] leading-[1.45] text-subtle">
            附件会随本轮输入传给智能体；图片按多模态内容处理。
          </p>
          <p v-if="errorFor('inputAttachments')" class="m-0 text-[12px] text-danger">
            {{ errorFor('inputAttachments') }}
          </p>
        </div>
      </div>
    </section>

    <section class="px-15px py-13px">
      <div class="mb-2.5 flex items-center justify-between gap-8px">
        <div class="flex items-center gap-5px">
          <Bot :size="13" class="text-subtle" />
          <span class="text-[12px] font-600 text-muted">选择智能体</span>
        </div>
        <span class="rounded-3px bg-primary-soft px-4px py-1px text-[12px] text-primary">
          已启用 {{ agentOptions.length }}
        </span>
      </div>

      <div class="flex flex-col gap-6px" data-field-key="agentId">
        <Select
          :model-value="agentId"
          :disabled="disabled || !agentOptions.length"
          @update:model-value="updateField('agentId', String($event))"
        >
          <SelectTrigger class="h-35px px-10px text-[12px]">
            <SelectValue
              :placeholder="agentOptions.length ? '选择一个已启用的智能体' : '暂无已启用的智能体'"
            />
          </SelectTrigger>
          <SelectContent>
            <SelectItem
              v-for="option in agentOptions"
              :key="option.value"
              :value="option.value"
            >
              {{ option.label }}
            </SelectItem>
          </SelectContent>
        </Select>

        <p
          v-if="selectedAgent?.description"
          class="m-0 text-[12px] leading-1.5 text-subtle"
        >
          {{ selectedAgent.description }}
        </p>
        <p
          v-if="agentId && agentsLoaded && !selectedAgent"
          class="m-0 flex items-start gap-1.5 text-[12px] leading-1.5 text-warning"
        >
          <TriangleAlert :size="13" class="mt-0.5 shrink-0" />
          <span>当前引用的智能体已停用或不存在，请重新选择。</span>
        </p>
        <p
          v-if="!disabled && agentsLoaded && !agentOptions.length"
          class="m-0 text-[12px] leading-1.5 text-subtle"
        >
          请先在「智能体」页面启用一个 Agent。
        </p>
      </div>
    </section>
  </div>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import {
  Bot,
  MessageSquareText,
  TriangleAlert,
} from 'lucide-vue-next'
import {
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

const agentOptions = ref<SelectOption[]>([])
const agentsLoaded = ref(false)
const defaultConfig = getDefaultNodeConfig('agent')

const inputText = computed(() =>
  typeof props.node.config.inputText === 'string'
    ? props.node.config.inputText
    : '',
)
const inputAttachments = computed(() =>
  typeof props.node.config.inputAttachments === 'string'
    ? props.node.config.inputAttachments
    : props.node.config.inputAttachments ?? '',
)
const agentId = computed(() =>
  typeof props.node.config.agentId === 'string'
    ? props.node.config.agentId
    : '',
)
const selectedAgent = computed(() =>
  agentOptions.value.find((option) => option.value === agentId.value),
)
const variableGroups = computed(() =>
  buildWorkflowVariableGroups(props.definition, props.node.id),
)
const textVariablePath = computed(() =>
  extractVariablePath(inputText.value),
)
const attachmentVariablePath = computed(() =>
  extractVariablePath(inputAttachments.value),
)
const textParameterType = computed(() =>
  findVariable(variableGroups.value, textVariablePath.value)?.option.type
    ?? 'string',
)
const attachmentParameterType = computed(() =>
  findVariable(variableGroups.value, attachmentVariablePath.value)?.option.type
    ?? 'file',
)
const textInputPlaceholder = computed(() =>
  '请输入文本的值，或选择变量',
)
const attachmentInputPlaceholder = computed(() =>
  '请输入附件的值，或选择变量',
)

watch(
  () => props.services,
  async (services) => {
    if (!services?.loadAgentOptions) {
      agentsLoaded.value = true
      agentOptions.value = []
      return
    }
    try {
      agentOptions.value = await services.loadAgentOptions()
    } catch (cause) {
      services.notify?.(
        'error',
        cause instanceof Error ? cause.message : '智能体列表加载失败。',
      )
      agentOptions.value = []
    } finally {
      agentsLoaded.value = true
    }
  },
  { immediate: true },
)

/**
 * 更新单个节点配置字段。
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
 * 查找字段错误。
 * @param key 字段键。
 * @returns 错误文案。
 */
function errorFor(key: string) {
  return visibleFieldError(props.errors, key, { matchNested: true }) ?? ''
}

/**
 * 判断输入参数是否偏离智能体节点默认值。
 * @param key 参数键。
 * @returns 是否已修改。
 */
function isModified(key: string) {
  return isNodeParamModified(props.node.config[key], defaultConfig[key])
}

</script>
