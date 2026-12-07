<template>
  <section class="flex h-full min-h-0 flex-col overflow-hidden bg-surface">
    <header class="flex min-h-[54px] shrink-0 items-center justify-between gap-2 border-b border-line bg-[var(--surface-2)] px-3.5">
      <div class="min-w-0 flex-1">
        <h2 class="m-0 text-[13px] font-650 text-ink">Agent 配置</h2>
        <p
          v-if="validationError || error"
          class="mb-0 mt-0.5 flex items-center gap-1 truncate text-[12px] text-danger"
        >
          <CircleAlert :size="12" class="shrink-0" />
          <span class="min-w-0 truncate">{{ validationError || error }}</span>
        </p>
        <p v-else class="mb-0 mt-0.5 flex items-center gap-1 text-[12px] text-subtle">
          <span class="min-w-0 truncate">
            revision {{ agent?.revision ?? '—' }} · 会话固定创建时快照
          </span>
          <span v-if="dirty" class="shrink-0 font-600 text-warning">未保存</span>
        </p>
      </div>
      <Button
        size="sm"
        class="h-8 shrink-0 gap-1.5 px-2.5 text-[12px]"
        title="保存配置"
        :disabled="saving || !agent || !dirty"
        @click="submit"
      >
        <LoaderCircle v-if="saving" :size="13" class="animate-spin" />
        <Save v-else :size="13" />
        {{ saving ? '保存中' : dirty ? '保存配置' : '已保存' }}
      </Button>
    </header>

    <nav
      class="grid shrink-0 grid-cols-6 border-b border-line bg-[var(--surface-2)] px-2"
      role="tablist"
      aria-label="Agent 配置分区"
    >
      <Button
        v-for="tab in tabs"
        :key="tab.value"
        variant="unstyled"
        type="button"
        role="tab"
        class="relative h-9 border-0 bg-transparent text-[12px] transition-colors"
        :class="activeTab === tab.value
          ? 'font-600 text-primary'
          : 'text-subtle hover:text-ink'"
        :aria-selected="activeTab === tab.value"
        @click="activeTab = tab.value"
      >
        {{ tab.label }}
        <span
          v-if="activeTab === tab.value"
          class="absolute inset-x-2 bottom-0 h-0.5 rounded-t-full bg-primary"
        />
      </Button>
    </nav>

    <div class="min-h-0 flex-1 overflow-y-auto">
      <template v-if="activeTab === 'model'">
        <section class="config-section px-3.5 py-3">
          <div class="mb-2.5 flex items-center gap-1.5 text-[12px] font-600 text-ink">
            <Cpu :size="13" class="shrink-0 text-subtle" />
            模型与提示词
          </div>
          <div class="flex flex-col gap-3">
            <div class="flex flex-col gap-1.5">
              <Label>模型连接</Label>
              <Select v-model="modelConnectionId" :disabled="saving">
                <SelectTrigger class="h-8 px-2.5 text-[12px]">
                  <SelectValue placeholder="选择模型连接" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem
                    v-for="model in models"
                    :key="model.id"
                    :value="model.id"
                  >
                    {{ model.name }} · {{ model.model }}
                  </SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div class="flex flex-col gap-1.5">
              <div class="flex items-center justify-between gap-2">
                <Label :for="fieldId('instructions')">系统提示词</Label>
                <span class="text-[12px] text-subtle">{{ instructions.length }} 字</span>
              </div>
              <Textarea
                :id="fieldId('instructions')"
                v-model="instructions"
                class="min-h-[220px] resize-y px-2.5 py-2 text-[12px] leading-[1.65]"
                placeholder="规定 Agent 的角色、边界和回答方式。"
                :disabled="saving"
              />
            </div>
            <div class="flex flex-col gap-1.5">
              <Label :for="fieldId('input-expression')">输入表达式</Label>
              <Input
                :id="fieldId('input-expression')"
                v-model="inputExpression"
                class="h-8 px-2.5 font-mono text-[12px]"
                placeholder="{{ $input.question }}"
                :disabled="saving"
              />
            </div>
          </div>
        </section>
      </template>

      <template v-else-if="activeTab === 'knowledge'">
        <section class="config-section px-3.5 py-3">
          <AgentKnowledgePicker
            v-model="selectedKnowledgeIds"
            :knowledge-bases="knowledgeBases"
            :disabled="saving"
          />
          <div class="mt-3 grid grid-cols-2 gap-2">
            <div class="flex flex-col gap-1.5">
              <Label>检索模式</Label>
              <Select v-model="retrievalMode" :disabled="saving">
                <SelectTrigger class="h-8 px-2 text-[12px]">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="hybrid">混合</SelectItem>
                  <SelectItem value="vector">向量</SelectItem>
                  <SelectItem value="keyword">关键词</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div class="flex flex-col gap-1.5">
              <Label :for="fieldId('top-k')">召回数量</Label>
              <Input
                :id="fieldId('top-k')"
                v-model.number="topK"
                type="number"
                min="1"
                max="20"
                class="h-8 px-2 font-mono text-[12px]"
                :disabled="saving"
              />
            </div>
            <div class="col-span-2 flex flex-col gap-1.5">
              <Label :for="fieldId('score-threshold')">最低分数</Label>
              <Input
                :id="fieldId('score-threshold')"
                v-model.number="scoreThreshold"
                type="number"
                min="0"
                max="1"
                step="0.05"
                class="h-8 px-2 font-mono text-[12px]"
                :disabled="saving"
              />
            </div>
          </div>
        </section>
      </template>

      <template v-else-if="activeTab === 'mcp'">
        <section class="config-section px-3.5 py-3">
          <AgentMcpToolPicker
            v-model="mcpTools"
            :disabled="saving"
          />
        </section>
      </template>

      <template v-else-if="activeTab === 'plugins'">
        <section class="config-section px-3.5 py-3">
          <AgentPluginMethodPicker
            v-model="pluginMethods"
            :disabled="saving"
          />
        </section>
      </template>

      <template v-else-if="activeTab === 'skills'">
        <section class="config-section px-3.5 py-3">
          <AgentSkillPicker
            v-model="selectedSkillIds"
            :skill-installs="skillInstalls"
            :disabled="saving"
            :max="5"
          />
        </section>
      </template>

      <template v-else>
        <section class="config-section px-3.5 py-3">
          <SchemaFieldsEditor
            v-model="outputSchema"
            :disabled="saving"
          />
        </section>
      </template>
    </div>
  </section>
</template>

<script setup lang="ts">
import { computed, ref, useId, watch } from 'vue'
import {
  Button,
  Input,
  Label,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Textarea,
} from '@ai-reflow/ui'
import {
  CircleAlert,
  Cpu,
  LoaderCircle,
  Save,
} from 'lucide-vue-next'
import type {
  AgentDefinitionDto,
  AgentDto,
  AgentMcpToolConfig,
  AgentPluginMethodConfig,
  AgentSkillConfigDto,
  KnowledgeBaseDto,
  ModelConnectionDto,
  SkillInstallDto,
} from '@/services/reflowApi'
import type { AgentSavedInput } from '../types'
import { clonePlain } from '@/shared/clone'
import { skillRuntimeAvailability } from '@/pages/skills/runtime'
import { sameAgentConfig } from '../config-draft'
import AgentKnowledgePicker from './AgentKnowledgePicker.vue'
import AgentMcpToolPicker from './AgentMcpToolPicker.vue'
import AgentPluginMethodPicker from './AgentPluginMethodPicker.vue'
import AgentSkillPicker from './AgentSkillPicker.vue'
import SchemaFieldsEditor from '@/components/SchemaFieldsEditor.vue'

type SettingsTab =
  | 'model'
  | 'knowledge'
  | 'mcp'
  | 'plugins'
  | 'skills'
  | 'output'

const props = defineProps<{
  agent?: AgentDto
  models: ModelConnectionDto[]
  knowledgeBases: KnowledgeBaseDto[]
  skillInstalls: SkillInstallDto[]
  saving?: boolean
  error?: string
}>()

const emit = defineEmits<{
  save: [input: AgentSavedInput]
}>()

const settingsId = useId()
const activeTab = ref<SettingsTab>('model')
let loadedAgentId = ''
const instructions = ref('')
const inputExpression = ref('')
const modelConnectionId = ref('')
const selectedKnowledgeIds = ref<string[]>([])
const retrievalMode = ref<'vector' | 'keyword' | 'hybrid'>('hybrid')
const topK = ref(5)
const scoreThreshold = ref(0.3)
const mcpTools = ref<AgentMcpToolConfig[]>([])
const pluginMethods = ref<AgentPluginMethodConfig[]>([])
const selectedSkillIds = ref<string[]>([])
const outputSchema = ref<Record<string, unknown>>()
const validationError = ref('')

const tabs: Array<{ value: SettingsTab; label: string }> = [
  { value: 'model', label: '模型' },
  { value: 'knowledge', label: '知识库' },
  { value: 'mcp', label: 'MCP' },
  { value: 'plugins', label: '插件' },
  { value: 'skills', label: '技能' },
  { value: 'output', label: '输出' },
]

const dirty = computed(() => {
  if (!props.agent) return false
  const draft = buildConfig()
  return Boolean(draft && !sameAgentConfig(draft, props.agent.config))
})

/**
 * 生成当前设置面板实例内的稳定字段 ID。
 *
 * @param field 字段名。
 * @returns 供 Label 与控件关联的唯一 ID。
 */
function fieldId(field: string) {
  return `${settingsId}-${field}`
}

watch(
  () => props.agent,
  (agent) => {
    if (!agent) return
    if (loadedAgentId !== agent.id) {
      activeTab.value = 'model'
      loadedAgentId = agent.id
    }
    instructions.value = agent.config.instructions
    inputExpression.value = agent.config.inputExpression ?? ''
    modelConnectionId.value = agent.config.modelConnectionId
    selectedKnowledgeIds.value = [
      ...(agent.config.knowledge?.knowledgeBaseIds ?? []),
    ]
    retrievalMode.value =
      agent.config.knowledge?.retrievalMode ?? 'hybrid'
    topK.value = agent.config.knowledge?.topK ?? 5
    scoreThreshold.value =
      agent.config.knowledge?.scoreThreshold ?? 0.3
    mcpTools.value = clonePlain(agent.config.mcpTools ?? [])
    pluginMethods.value = clonePlain(agent.config.pluginMethods ?? [])
    selectedSkillIds.value = (agent.config.skills ?? [])
      .map((skill) => skill.installId)
    outputSchema.value = agent.config.outputSchema
      ? clonePlain(agent.config.outputSchema)
      : undefined
    validationError.value = ''
  },
  { immediate: true },
)

/**
 * 校验并提交可序列化 AgentDefinition。
 */
function submit() {
  validationError.value = ''
  if (!props.agent) return
  const unavailableSkill = selectedSkillIds.value
    .flatMap((installId) => {
      const skill = props.skillInstalls.find(
        (item) => item.installId === installId,
      )
      if (!skill) {
        return [{
          name: installId,
          reason: '当前安装记录不存在，请刷新后重试。',
        }]
      }
      const availability = skillRuntimeAvailability(skill)
      return availability.available
        ? []
        : [{ name: skill.name, reason: availability.reason }]
    })[0]
  if (unavailableSkill) {
    activeTab.value = 'skills'
    validationError.value =
      `本地技能「${unavailableSkill.name}」不可用：`
      + `${unavailableSkill.reason} `
      + '请先完成本机依赖安装与授权。'
    return
  }
  if (!modelConnectionId.value) {
    validationError.value = '请选择模型连接。'
    return
  }
  if (!instructions.value.trim()) {
    validationError.value = '系统提示词不能为空。'
    return
  }
  const config = buildConfig()
  if (!config) return
  emit('save', {
    name: props.agent.name,
    description: props.agent.description,
    config,
  })
}

/**
 * 把当前表单字段组装成可序列化的 AgentDefinition。
 *
 * @returns 未选择 Agent 时返回 undefined。
 */
function buildConfig(): AgentDefinitionDto | undefined {
  if (!props.agent) return undefined
  const config: AgentDefinitionDto = {
    ...props.agent.config,
    instructions: instructions.value.trim(),
    ...(inputExpression.value.trim()
      ? { inputExpression: inputExpression.value.trim() }
      : {}),
    modelConnectionId: modelConnectionId.value,
    ...(selectedKnowledgeIds.value.length
      ? {
          knowledge: {
            knowledgeBaseIds: [...selectedKnowledgeIds.value],
            topK: clamp(topK.value, 1, 20),
            scoreThreshold: clamp(scoreThreshold.value, 0, 1),
            retrievalMode: retrievalMode.value,
          },
        }
      : {}),
    mcpTools: mcpTools.value,
    pluginMethods: pluginMethods.value,
    skills: selectedSkillIds.value.map((installId) => {
      const install = props.skillInstalls.find(
        (item) => item.installId === installId,
      )
      return {
        installId,
        contentHash: install?.contentHash,
      } satisfies AgentSkillConfigDto
    }),
    maxSteps: 8,
    timeoutMs: 120_000,
    ...(outputSchema.value
      ? { outputSchema: outputSchema.value }
      : {}),
    memory: { mode: 'run' },
  }
  if (!inputExpression.value.trim()) delete config.inputExpression
  if (!selectedKnowledgeIds.value.length) delete config.knowledge
  if (!outputSchema.value) delete config.outputSchema
  return config
}

/**
 * 把数值限制在允许范围内。
 *
 * @param value 原始值。
 * @param min 最小值。
 * @param max 最大值。
 * @returns 夹取后的有限数值。
 */
function clamp(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, Number.isFinite(value) ? value : min))
}
</script>

<style scoped>
.config-section + .config-section {
  border-top: 1px solid var(--border-strong);
}
</style>
