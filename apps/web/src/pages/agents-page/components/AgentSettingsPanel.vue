<template>
  <section class="flex h-full min-h-0 flex-col overflow-hidden bg-surface">
    <header class="flex min-h-[54px] shrink-0 items-center justify-between gap-2 border-b border-line bg-[var(--surface-2)] px-3.5">
      <div class="min-w-0">
        <h2 class="m-0 text-[13px] font-650 text-ink">Agent 配置</h2>
        <p class="mb-0 mt-0.5 truncate text-[12px] text-subtle">
          revision {{ agent?.revision ?? '—' }} · 会话固定创建时快照
        </p>
      </div>
      <Settings2 :size="16" class="shrink-0 text-subtle" />
    </header>

    <nav
      class="grid shrink-0 grid-cols-3 border-b border-line bg-[var(--surface-2)] px-2"
      aria-label="Agent 配置分区"
    >
      <button
        v-for="tab in tabs"
        :key="tab.value"
        type="button"
        class="relative h-9 border-0 bg-transparent text-[12px] transition-colors"
        :class="activeTab === tab.value
          ? 'font-600 text-primary'
          : 'text-subtle hover:text-ink'"
        @click="activeTab = tab.value"
      >
        <span class="inline-flex items-center gap-1">
          {{ tab.label }}
          <span
            v-if="tab.value === 'capabilities' && capabilityCount"
            class="rounded-[3px] bg-primary-soft px-1 text-[12px] text-primary"
          >
            {{ capabilityCount }}
          </span>
        </span>
        <span
          v-if="activeTab === tab.value"
          class="absolute inset-x-2 bottom-0 h-0.5 rounded-t-full bg-primary"
        />
      </button>
    </nav>

    <div class="min-h-0 flex-1 overflow-y-auto">
      <template v-if="activeTab === 'basic'">
        <section class="border-b border-line px-3.5 py-3">
          <div class="mb-2.5 text-[12px] font-600 text-ink">基本信息</div>
          <div class="flex flex-col gap-3">
            <div class="flex flex-col gap-1.5">
              <Label :for="fieldId('profile-name')">名称</Label>
              <Input
                :id="fieldId('profile-name')"
                v-model="name"
                class="h-8 px-2.5 text-[12px]"
                placeholder="例如：售后知识助手"
                :disabled="saving"
              />
            </div>
            <div class="flex flex-col gap-1.5">
              <Label :for="fieldId('profile-description')">说明</Label>
              <Textarea
                :id="fieldId('profile-description')"
                v-model="description"
                class="min-h-[58px] resize-y px-2.5 py-2 text-[12px] leading-[1.6]"
                :disabled="saving"
              />
            </div>
          </div>
        </section>

        <section class="border-b border-line px-3.5 py-3">
          <div class="mb-2.5 text-[12px] font-600 text-ink">模型与提示词</div>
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
                class="min-h-[150px] resize-y px-2.5 py-2 text-[12px] leading-[1.65]"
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

        <section class="px-3.5 py-3">
          <div class="mb-2.5 text-[12px] font-600 text-ink">运行边界</div>
          <div class="grid grid-cols-2 gap-2">
            <div class="flex flex-col gap-1.5">
              <Label :for="fieldId('max-steps')">最大步数</Label>
              <Input
                :id="fieldId('max-steps')"
                v-model.number="maxSteps"
                type="number"
                min="1"
                max="32"
                class="h-8 px-2 font-mono text-[12px]"
                :disabled="saving"
              />
            </div>
            <div class="flex flex-col gap-1.5">
              <Label :for="fieldId('timeout')">超时 ms</Label>
              <Input
                :id="fieldId('timeout')"
                v-model.number="timeoutMs"
                type="number"
                min="1000"
                max="3600000"
                step="1000"
                class="h-8 px-2 font-mono text-[12px]"
                :disabled="saving"
              />
            </div>
            <div class="col-span-2 flex flex-col gap-1.5">
              <Label>记忆模式</Label>
              <Select v-model="memoryMode" :disabled="saving">
                <SelectTrigger class="h-8 px-2 text-[12px]">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="run">按运行（工作流）</SelectItem>
                  <SelectItem value="conversation">按会话</SelectItem>
                  <SelectItem value="none">不保留</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>
        </section>
      </template>

      <template v-else-if="activeTab === 'capabilities'">
        <section class="border-b border-line px-3.5 py-3">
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

        <AgentPluginMethodPicker
          v-model="pluginMethods"
          :disabled="saving"
        />

        <section class="border-b border-line px-3.5 py-3">
          <div class="mb-2.5 flex items-center justify-between gap-2">
            <span class="text-[12px] font-600 text-ink">技能</span>
            <span class="text-[12px] text-subtle">
              {{ selectedSkillIds.length }} / 5
            </span>
          </div>
          <div class="flex flex-col gap-1.5">
            <button
              v-for="skill in skillInstalls"
              :key="skill.installId"
              type="button"
              class="flex items-center gap-2 rounded-[6px] border px-2.5 py-2 text-left transition-colors"
              :class="selectedSkillIds.includes(skill.installId)
                ? 'border-primary/40 bg-primary-soft/40'
                : 'border-line hover:border-border-strong'"
              :disabled="saving || (!selectedSkillIds.includes(skill.installId) && selectedSkillIds.length >= 5)"
              @click="toggleSkill(skill)"
            >
              <span class="flex h-7 w-7 shrink-0 items-center justify-center rounded-[5px] bg-primary-soft text-primary">
                <Sparkles :size="13" />
              </span>
              <span class="min-w-0 flex-1">
                <span class="block truncate text-[12px] font-600 text-ink">{{ skill.name }}</span>
                <span class="mt-0.5 block truncate text-[12px] text-subtle">
                  {{ skill.type }} · v{{ skill.version }} · {{ skill.audit.status }}
                </span>
              </span>
              <Check
                v-if="selectedSkillIds.includes(skill.installId)"
                :size="14"
                class="shrink-0 text-primary"
              />
            </button>
            <div
              v-if="!skillInstalls.length"
              class="flex h-9 items-center justify-center rounded-[6px] border border-dashed border-border-strong text-[12px] text-subtle"
            >
              暂无已安装技能
            </div>
          </div>
        </section>

        <section
          v-if="agent?.config.mcpTools?.length"
          class="px-3.5 py-3"
        >
          <div class="flex items-start gap-2 rounded-[6px] border border-warning/30 bg-warning-soft p-2.5">
            <CircleAlert :size="13" class="mt-0.5 shrink-0 text-warning" />
            <div class="min-w-0 text-[12px] leading-[1.5] text-muted">
              <strong class="block text-warning">历史 MCP 工具</strong>
              当前配置包含 {{ agent.config.mcpTools.length }} 个旧版工具，保存时会原样兼容保留。
            </div>
          </div>
        </section>
      </template>

      <section v-else class="px-3.5 py-3">
        <div class="mb-2.5 flex items-center justify-between gap-2">
          <span class="text-[12px] font-600 text-ink">输出 Schema</span>
          <span class="text-[12px] text-subtle">{{ outputSchemaText.trim() ? 'JSON' : '纯文本' }}</span>
        </div>
        <Textarea
          v-model="outputSchemaText"
          class="min-h-[180px] resize-y px-2.5 py-2 font-mono text-[12px] leading-[1.55]"
          spellcheck="false"
          :disabled="saving"
          placeholder='{ "type": "object", "properties": {} }'
        />
        <p class="mb-0 mt-1.5 text-[12px] leading-[1.5] text-subtle">
          留空表示纯文本输出。
        </p>
      </section>
    </div>

    <footer class="shrink-0 border-t border-line bg-[var(--surface-2)] p-2.5">
      <p
        v-if="validationError || error"
        class="mb-2 mt-0 flex items-start gap-1.5 text-[12px] leading-[1.5] text-danger"
      >
        <CircleAlert :size="13" class="mt-0.5 shrink-0" />
        <span class="min-w-0 flex-1">{{ validationError || error }}</span>
      </p>
      <Button
        class="h-8 w-full text-[12px]"
        :disabled="saving || !agent"
        @click="submit"
      >
        <LoaderCircle v-if="saving" :size="13" class="animate-spin" />
        <Save v-else :size="13" />
        {{ saving ? '保存中' : '保存配置' }}
      </Button>
    </footer>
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
  Check,
  CircleAlert,
  LoaderCircle,
  Save,
  Settings2,
  Sparkles,
} from 'lucide-vue-next'
import type {
  AgentDto,
  AgentMemoryMode,
  AgentPluginMethodConfig,
  AgentSkillConfigDto,
  KnowledgeBaseDto,
  ModelConnectionDto,
  SkillInstallDto,
} from '@/services/reflowApi'
import type { AgentSavedInput } from '../types'
import AgentKnowledgePicker from './AgentKnowledgePicker.vue'
import AgentPluginMethodPicker from './AgentPluginMethodPicker.vue'

type SettingsTab = 'basic' | 'capabilities' | 'output'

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
const activeTab = ref<SettingsTab>('basic')
const name = ref('')
const description = ref('')
const instructions = ref('')
const inputExpression = ref('')
const modelConnectionId = ref('')
const selectedKnowledgeIds = ref<string[]>([])
const retrievalMode = ref<'vector' | 'keyword' | 'hybrid'>('hybrid')
const topK = ref(5)
const scoreThreshold = ref(0.3)
const maxSteps = ref(8)
const timeoutMs = ref(120_000)
const memoryMode = ref<AgentMemoryMode>('run')
const pluginMethods = ref<AgentPluginMethodConfig[]>([])
const selectedSkillIds = ref<string[]>([])
const outputSchemaText = ref('')
const validationError = ref('')

const tabs: Array<{ value: SettingsTab; label: string }> = [
  { value: 'basic', label: '基础' },
  { value: 'capabilities', label: '能力' },
  { value: 'output', label: '输出' },
]

const capabilityCount = computed(
  () =>
    selectedKnowledgeIds.value.length +
    pluginMethods.value.length +
    selectedSkillIds.value.length,
)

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
    activeTab.value = 'basic'
    name.value = agent.name
    description.value = agent.description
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
    maxSteps.value = agent.config.maxSteps
    timeoutMs.value = agent.config.timeoutMs
    memoryMode.value = agent.config.memory.mode
    pluginMethods.value = structuredClone(
      agent.config.pluginMethods ?? [],
    )
    selectedSkillIds.value = (agent.config.skills ?? [])
      .map((skill) => skill.installId)
    outputSchemaText.value = agent.config.outputSchema
      ? JSON.stringify(agent.config.outputSchema, null, 2)
      : ''
    validationError.value = ''
  },
  { immediate: true },
)

/**
 * 切换挂载技能，最多 5 个。
 *
 * @param skill 已安装技能。
 */
function toggleSkill(skill: SkillInstallDto) {
  const index = selectedSkillIds.value.indexOf(skill.installId)
  if (index >= 0) {
    selectedSkillIds.value.splice(index, 1)
    return
  }
  if (selectedSkillIds.value.length >= 5) return
  selectedSkillIds.value.push(skill.installId)
}

/**
 * 校验并提交可序列化 AgentDefinition。
 */
function submit() {
  validationError.value = ''
  if (!props.agent) return
  if (!name.value.trim()) {
    validationError.value = 'Agent 名称不能为空。'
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
  const outputSchema = parseOutputSchema(outputSchemaText.value)
  if (outputSchema === false) return
  const config = {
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
    maxSteps: clamp(maxSteps.value, 1, 32),
    timeoutMs: clamp(timeoutMs.value, 1000, 3_600_000),
    ...(outputSchema ? { outputSchema } : {}),
    memory: { mode: memoryMode.value },
  }
  if (!inputExpression.value.trim()) delete config.inputExpression
  if (!selectedKnowledgeIds.value.length) delete config.knowledge
  if (!outputSchema) delete config.outputSchema
  emit('save', {
    name: name.value.trim(),
    description: description.value.trim(),
    config,
  })
}

/**
 * 解析可选输出 Schema。
 *
 * @param source JSON 文本。
 * @returns JSON 对象、undefined 或解析失败标记。
 */
function parseOutputSchema(
  source: string,
): Record<string, unknown> | undefined | false {
  const trimmed = source.trim()
  if (!trimmed) return undefined
  try {
    const value = JSON.parse(trimmed) as unknown
    if (!value || typeof value !== 'object' || Array.isArray(value)) {
      validationError.value = '输出 Schema 必须为 JSON 对象。'
      return false
    }
    return value as Record<string, unknown>
  } catch {
    validationError.value = '输出 Schema JSON 无法解析。'
    return false
  }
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
