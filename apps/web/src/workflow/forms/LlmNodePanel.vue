<template>
  <div class="llm-node-panel flex flex-col">
    <section class="border-b border-line px-15px py-13px">
      <div class="flex flex-col gap-6px" data-field-key="modelConnectionId">
        <div class="flex items-center gap-5px">
          <Label>模型</Label>
          <span class="text-danger">*</span>
        </div>
        <Select
          :model-value="config.modelConnectionId"
          :disabled="disabled || !modelOptions.length"
          @update:model-value="updateField('modelConnectionId', String($event))"
        >
          <SelectTrigger class="h-35px px-10px text-[12px]">
            <SelectValue
              :placeholder="modelOptions.length ? '选择模型连接' : '暂无可用模型连接'"
            />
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
      <div class="mb-2.5 flex items-center justify-between gap-8px">
        <div class="flex min-w-0 items-center gap-5px">
          <MessageSquareText :size="13" class="shrink-0 text-subtle" />
          <span class="text-[12px] font-600 text-muted">输入参数</span>
          <span class="truncate text-[11px] text-subtle">2 个输入参数</span>
        </div>
        <span class="shrink-0 text-[12px] text-subtle">支持变量</span>
      </div>

      <div class="flex flex-col gap-3">
        <div
          class="min-w-0 border border-line rounded-6px bg-surface px-8px py-7px"
          :class="isModified('context') ? 'param-card--modified' : ''"
          data-field-key="context"
        >
          <div class="flex min-w-0 items-center justify-between gap-8px">
            <div class="flex min-w-0 items-center gap-5px">
              <span class="truncate font-mono text-[12px] font-600 text-ink">
                文本
              </span>
              <span class="text-danger">*</span>
              <span class="shrink-0 rounded-3px bg-surface-3 px-4px py-1px font-mono text-[10px] text-subtle">
                {{ textParameterType }}
              </span>
            </div>
            <div class="flex shrink-0 items-center gap-4px">
              <span
                v-if="isModified('context')"
                class="rounded-3px bg-success-soft px-4px py-1px text-[10px] font-600 text-success"
              >
                已修改
              </span>
            </div>
          </div>
          <VariableValueInput
            class="mt-7px"
            :model-value="config.context"
            :groups="variableGroups"
            :disabled="disabled"
            placeholder="请输入文本内容，或选择上游节点输出变量"
            @update:model-value="updateField('context', $event)"
            @blur="$emit('flush')"
          />
          <p v-if="errorFor('context')" class="m-0 mt-5px text-[12px] text-danger">
            {{ errorFor('context') }}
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
            :model-value="inputAttachments"
            :groups="variableGroups"
            :disabled="disabled"
            placeholder="请输入附件的值，或选择变量"
            @update:model-value="updateField('inputAttachments', $event)"
            @blur="$emit('flush')"
          />
          <p class="mb-0 mt-5px text-[11px] leading-[1.45] text-subtle">
            附件会随本轮输入传给模型；图片按多模态内容处理。
          </p>
          <p v-if="errorFor('inputAttachments')" class="m-0 text-[12px] text-danger">
            {{ errorFor('inputAttachments') }}
          </p>
        </div>
      </div>
    </section>

    <section class="border-b border-line px-15px py-13px">
      <div class="flex flex-col gap-6px" data-field-key="systemPrompt">
        <div class="flex flex-wrap items-center justify-between gap-6px">
          <div class="flex items-center gap-5px">
            <Label>系统提示词</Label>
            <span class="text-[12px] text-subtle">支持变量</span>
          </div>
          <div class="flex flex-wrap items-center gap-1">
            <Button
              variant="ghost"
              size="xs"
              type="button"
              class="!h-6 gap-1 px-1.5 text-[11px] text-subtle"
              title="打开提示词库"
              :disabled="disabled"
              @click="promptLibraryOpen = true"
            >
              <LibraryBig :size="11" />
              提示词库
            </Button>
            <Button
              variant="ghost"
              size="xs"
              type="button"
              class="!h-6 gap-1 px-1.5 text-[11px] text-subtle"
              title="将当前系统提示词保存到提示词库"
              :disabled="disabled"
              @click="openPromptSave"
            >
              <BookPlus :size="11" />
              加入提示词库
            </Button>
            <Button
              variant="ghost"
              size="xs"
              type="button"
              class="!h-6 gap-1 px-1.5 text-[11px] text-primary"
              title="使用 AI 优化当前系统提示词"
              :disabled="disabled || optimizing"
              @click="optimizeSystemPrompt"
            >
              <LoaderCircle
                v-if="optimizing"
                :size="11"
                class="animate-spin"
              />
              <Sparkles v-else :size="11" />
              AI 优化
            </Button>
          </div>
        </div>
        <RichTextField
          :model-value="config.systemPrompt"
          :groups="variableGroups"
          :disabled="disabled"
          :max-height="300"
          placeholder="规定模型角色、边界与回答方式。"
          @update:model-value="updateField('systemPrompt', $event)"
          @blur="$emit('flush')"
        />
      </div>
    </section>

    <section class="border-b border-line px-15px py-13px">
      <div class="flex flex-col gap-10px">
        <div class="flex items-center justify-between gap-12px">
          <div class="min-w-0">
            <div class="flex items-center gap-5px">
              <Label>视觉理解</Label>
            </div>
            <p class="mb-0 mt-3px text-[12px] leading-1.5 text-subtle">
              将图片变量作为多模态输入发送给模型。
            </p>
          </div>
          <Switch
            :model-value="config.visionEnabled"
            :disabled="disabled"
            @update:model-value="updateField('visionEnabled', Boolean($event))"
          />
        </div>
        <div v-if="config.visionEnabled" class="flex flex-col gap-6px" data-field-key="visionInput">
          <Label>图片输入</Label>
          <VariableValueInput
            :model-value="config.visionInput"
            :groups="variableGroups"
            :disabled="disabled"
            placeholder="选择图片变量或输入图片 URL"
            @update:model-value="updateField('visionInput', $event)"
            @blur="$emit('flush')"
          />
          <p v-if="errorFor('visionInput')" class="m-0 text-[12px] text-danger">
            {{ errorFor('visionInput') }}
          </p>
        </div>
      </div>
    </section>

    <section class="border-b border-line px-15px py-13px">
      <div class="flex flex-col gap-14px">
        <div data-field-key="knowledgeBaseIds">
          <LlmKnowledgePicker
            :model-value="config.knowledgeBaseIds"
            :options="knowledgeOptions"
            :disabled="disabled"
            :loading="resourceLoading"
            @update:model-value="updateField('knowledgeBaseIds', $event)"
          />
        </div>

        <div data-field-key="mcpTools">
          <AgentMcpToolPicker
            :model-value="mcpTools"
            :disabled="disabled"
            @update:model-value="updateField('mcpTools', $event)"
          />
        </div>

        <div data-field-key="pluginMethods">
          <AgentPluginMethodPicker
            :model-value="pluginMethods"
            :disabled="disabled"
            @update:model-value="updateField('pluginMethods', $event)"
          />
        </div>

        <div data-field-key="skills">
          <LlmSkillPicker
            :model-value="skillIds"
            :options="skillOptions"
            :disabled="disabled"
            :loading="resourceLoading"
            :max="5"
            @update:model-value="updateSkillIds"
          />
        </div>
      </div>
    </section>

    <section class="border-b border-line px-15px py-13px">
      <div class="flex flex-col gap-9px" data-field-key="outputFormat">
        <Label>输出变量配置</Label>
        <div class="grid grid-cols-3 gap-2px rounded-6px border border-line bg-surface-2 p-2px">
          <Button
            v-for="format in outputFormats"
            :key="format.value"
            type="button"
            variant="unstyled"
            class="h-27px min-w-0 rounded-4px border-0 bg-transparent px-7px text-[12px] text-subtle"
            :class="config.outputFormat === format.value
              ? 'bg-surface font-600 text-primary shadow-sm'
              : ''"
            :disabled="disabled"
            @click="updateField('outputFormat', format.value)"
          >
            {{ format.label }}
          </Button>
        </div>
      </div>
      <div v-if="config.outputFormat === 'json'" class="mt-11px" data-field-key="outputSchema">
        <SchemaFieldsEditor
          :model-value="config.outputSchema"
          title="JSON 输出结构"
          preview-label="Zod Schema"
          :disabled="disabled"
          @update:model-value="updateField('outputSchema', $event)"
        />
      </div>
    </section>

    <section class="px-15px py-13px">
      <div class="flex items-center justify-between gap-12px" data-field-key="thinkingEnabled">
        <div class="min-w-0">
          <div class="flex items-center gap-6px">
            <Label>思考模式</Label>
            <span class="rounded-3px bg-primary-soft px-4px py-1px font-mono text-[12px] text-primary">
              reasoning_content
            </span>
          </div>
          <p class="mb-0 mt-3px text-[12px] leading-1.5 text-subtle">
            默认开启，关闭时不请求模型推理内容。
          </p>
        </div>
        <Switch
          :model-value="config.thinkingEnabled"
          :disabled="disabled"
          @update:model-value="updateField('thinkingEnabled', Boolean($event))"
        />
      </div>
    </section>

    <PromptLibraryDialog
      v-model:open="promptLibraryOpen"
      :prompts="promptLibrary"
      @select="applyLibraryPrompt"
    />
    <PromptSaveDialog
      v-model:open="promptSaveOpen"
      :prompt="config.systemPrompt"
      :suggested-name="suggestedPromptName"
      @saved="reloadPromptLibrary"
    />
    <PromptOptimizeDialog
      v-model:open="promptOptimizeOpen"
      :original="optimizeOriginal"
      :optimized="optimizeResult"
      :loading="optimizing"
      :error-message="optimizeError"
      @apply="applyOptimizedPrompt"
    />
  </div>
</template>

<script setup lang="ts">
import {
  computed,
  ref,
  watch,
} from 'vue'
import {
  Button,
  Label,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Switch,
} from '@ai-reflow/ui'
import {
  BookPlus,
  LibraryBig,
  LoaderCircle,
  MessageSquareText,
  Sparkles,
} from 'lucide-vue-next'
import SchemaFieldsEditor from '@/components/SchemaFieldsEditor.vue'
import VariableValueInput from '@/components/variables/VariableValueInput.vue'
import { buildWorkflowVariableGroups } from '@/components/variables'
import {
  extractVariablePath,
  findVariable,
} from '@/components/variables/types'
import AgentMcpToolPicker from '@/pages/agents-page/components/AgentMcpToolPicker.vue'
import AgentPluginMethodPicker from '@/pages/agents-page/components/AgentPluginMethodPicker.vue'
import type {
  AgentMcpToolConfig,
  AgentPluginMethodConfig,
} from '@/pages/agents-page/api'
import type {
  DesignerServices,
  SelectOption,
  WorkflowDefinition,
  WorkflowNode,
} from '@/shared/types'
import { getDefaultNodeConfig } from '@/shared/registry'
import { optimizePrompt } from '@/services/reflowApi'
import { notifyByLevel, notifyError } from '@/shared/toast'
import RichTextField from './RichTextField.vue'
import LlmKnowledgePicker from './LlmKnowledgePicker.vue'
import LlmSkillPicker from './LlmSkillPicker.vue'
import PromptLibraryDialog from './PromptLibraryDialog.vue'
import PromptSaveDialog from './PromptSaveDialog.vue'
import PromptOptimizeDialog from './PromptOptimizeDialog.vue'
import {
  normalizeLlmNodeConfig,
  type LlmOutputFormat,
} from './llmNodeConfig'
import { isNodeParamModified } from './nodeParamState'
import {
  listPromptLibrary,
  type PromptLibraryItem,
} from './promptLibrary'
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

const outputFormats: Array<{
  value: LlmOutputFormat
  label: string
}> = [
  { value: 'text', label: '文本' },
  { value: 'markdown', label: 'Markdown' },
  { value: 'json', label: 'JSON' },
]

const modelOptions = ref<SelectOption[]>([])
const knowledgeOptions = ref<SelectOption[]>([])
const skillOptions = ref<SelectOption[]>([])
const resourceLoading = ref(false)
const promptLibrary = ref<PromptLibraryItem[]>(listPromptLibrary())
const promptLibraryOpen = ref(false)
const promptSaveOpen = ref(false)
const promptOptimizeOpen = ref(false)
const optimizing = ref(false)
const optimizeOriginal = ref('')
const optimizeResult = ref('')
const optimizeError = ref('')
const defaultConfig = getDefaultNodeConfig('llm')

const config = computed(() => normalizeLlmNodeConfig(props.node.config))
const inputAttachments = computed(() => config.value.inputAttachments ?? '')
const variableGroups = computed(() =>
  buildWorkflowVariableGroups(props.definition, props.node.id),
)
const textVariablePath = computed(() =>
  extractVariablePath(config.value.context),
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
const suggestedPromptName = computed(() => `${props.node.title} · 系统提示词`)
const mcpTools = computed(() =>
  config.value.mcpTools as unknown as AgentMcpToolConfig[],
)
const pluginMethods = computed(() =>
  config.value.pluginMethods as unknown as AgentPluginMethodConfig[],
)
const skillIds = computed(() =>
  config.value.skills.flatMap((skill) =>
    typeof skill.installId === 'string' ? [skill.installId] : [],
  ),
)

watch(
  () => props.services,
  async (services) => {
    if (!services) return
    resourceLoading.value = true
    try {
      const [models, knowledge, skills] = await Promise.all([
        services.loadModelOptions?.() ?? [],
        services.loadKnowledgeOptions?.() ?? [],
        services.loadSkillOptions?.() ?? [],
      ])
      modelOptions.value = models
      knowledgeOptions.value = knowledge
      skillOptions.value = skills
    } catch (cause) {
      services.notify?.(
        'error',
        cause instanceof Error ? cause.message : '模型节点资源加载失败。',
      )
    } finally {
      resourceLoading.value = false
    }
  },
  { immediate: true },
)

/**
 * 更新单个大模型节点配置字段。
 * @param key 字段键。
 * @param value 新值。
 */
function updateField(key: string, value: unknown) {
  if (props.disabled) return
  const next = {
    ...props.node.config,
    [key]: value,
    stream: true,
  }
  const normalized = normalizeLlmNodeConfig(next)
  emit('update-config', props.node.id, {
    ...next,
    outputFormat: normalized.outputFormat,
    thinkingEnabled: normalized.thinkingEnabled,
    visionEnabled: normalized.visionEnabled,
    knowledgeBaseIds: normalized.knowledgeBaseIds,
    knowledgeTopK: normalized.knowledgeTopK,
    knowledgeScoreThreshold: normalized.knowledgeScoreThreshold,
    knowledgeRetrievalMode: normalized.knowledgeRetrievalMode,
  }, key)
}

/**
 * 同步技能选择并保留已有版本哈希。
 * @param ids 新技能安装 ID。
 */
function updateSkillIds(ids: string[]) {
  const existing = new Map(
    config.value.skills.map((skill) => [
      String(skill.installId ?? ''),
      skill,
    ]),
  )
  updateField(
    'skills',
    ids.map((installId) => existing.get(installId) ?? { installId }),
  )
}

/**
 * 打开保存提示词弹框，空提示词时先给出提示。
 */
function openPromptSave() {
  if (!config.value.systemPrompt.trim()) {
    notifyByLevel('warn', '请先填写系统提示词，再加入提示词库。')
    return
  }
  promptSaveOpen.value = true
}

/**
 * 刷新本地提示词库列表。
 */
function reloadPromptLibrary() {
  promptLibrary.value = listPromptLibrary()
}

/**
 * 应用提示词库中的模板。
 * @param prompt 选中的提示词。
 */
function applyLibraryPrompt(prompt: PromptLibraryItem) {
  updateField('systemPrompt', prompt.content)
  emit('flush')
}

/**
 * 通过当前模型连接优化系统提示词。
 */
async function optimizeSystemPrompt() {
  const prompt = config.value.systemPrompt.trim()
  if (!prompt) {
    notifyByLevel('warn', '请先填写系统提示词，再使用 AI 优化。')
    return
  }
  if (!config.value.modelConnectionId) {
    notifyByLevel('warn', '请先选择模型，再使用 AI 优化。')
    return
  }
  optimizeOriginal.value = config.value.systemPrompt
  optimizeResult.value = ''
  optimizeError.value = ''
  promptOptimizeOpen.value = true
  optimizing.value = true
  try {
    const result = await optimizePrompt({
      connectionId: config.value.modelConnectionId,
      prompt,
      target: 'system',
    })
    optimizeResult.value = result.prompt
  } catch (error) {
    optimizeError.value = error instanceof Error
      ? error.message
      : 'AI 优化失败，请稍后重试。'
    notifyError({
      title: 'AI 优化失败',
      description: optimizeError.value,
    })
  } finally {
    optimizing.value = false
  }
}

/**
 * 用 AI 优化结果替换当前系统提示词。
 */
function applyOptimizedPrompt() {
  updateField('systemPrompt', optimizeResult.value)
  emit('flush')
}

/**
 * 读取字段校验错误。
 * @param field 字段键。
 * @returns 首条错误文本。
 */
function errorFor(field: string) {
  return visibleFieldError(props.errors, field)
}

/**
 * 判断输入参数是否偏离大模型节点默认值。
 * @param key 参数键。
 * @returns 是否已修改。
 */
function isModified(key: string) {
  return isNodeParamModified(props.node.config[key], defaultConfig[key])
}
</script>
