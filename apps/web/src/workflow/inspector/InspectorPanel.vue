<template>
  <aside class="inspector flex h-full w-full flex-col border-l border-line bg-surface">
    <template v-if="selectedNodes.length > 1">
      <div class="inspector-header flex min-h-78px items-start gap-10px border-b border-line px-15px pb-12px pt-16px">
        <div>
          <span class="text-[12px] text-primary">多选摘要</span>
          <h2 class="mb-0 ml-0 mr-0 mt-4px text-16px">{{ selectedNodes.length }} 个节点</h2>
          <p class="m-0 text-[12px] text-subtle">{{ typeSummary }}</p>
        </div>
      </div>
      <div class="multi-summary p-14px">
        <div
          v-for="node in selectedNodes"
          :key="node.id"
          class="multi-node-row grid items-center gap-7px border-b border-dashed border-line py-8px text-[12px]"
          style="grid-template-columns: 24px minmax(0, 1fr) auto"
        >
          <span class="mini-icon flex h-24px w-24px items-center justify-center rounded-5px bg-surface-3 text-subtle"><NodeGlyph :name="getManifest(node.type)?.icon" :size="14" /></span>
          <span>{{ node.title }}</span>
          <span class="mono text-[12px] text-subtle">{{ node.type }}</span>
        </div>
        <p class="my-13px text-[12px] leading-1.55 text-subtle">多选时不提供批量配置写入，避免覆盖不同节点的模式字段。</p>
        <Button variant="destructive" class="h-32px w-full text-[12px]" @click="$emit('delete-nodes', selectedNodes.map((node) => node.id))">
          <Trash2 :size="14" /> 删除所选节点
        </Button>
      </div>
    </template>

    <template v-else-if="node && manifest">
      <div class="inspector-header flex min-h-78px items-start gap-10px border-b border-line px-15px pb-12px pt-16px">
        <div class="node-header-icon flex h-36px w-36px shrink-0 items-center justify-center rounded-8px" :style="{ color: manifest.color, background: `${manifest.color}14` }">
          <NodeGlyph :name="manifest.icon" :size="19" />
        </div>
        <div class="node-header-copy min-w-0 flex-1">
          <Input
            class="title-input h-24px border-0 bg-transparent p-0 text-15px font-700 text-ink shadow-none focus:(border border-line bg-surface px-6px shadow-none)"
            :model-value="node.title"
            :disabled="disabled"
            @update:model-value="$emit('rename-node', node.id, String($event))"
          />
          <div class="node-header-meta mt-3px flex flex-wrap items-center gap-7px text-[12px] text-subtle">
            <span class="mono">{{ baseManifest?.type ?? node.type }}</span>
            <span class="phase-tag rounded-3px bg-primary-soft px-4px py-1px text-[12px] font-[650] text-primary">{{ manifest.phase }}</span>
            <span>v{{ manifest.version }}</span>
          </div>
        </div>
        <div class="node-header-actions flex shrink-0 items-center gap-2px">
          <Button
            v-if="node.type === 'start'"
            class="run-node-button h-26px gap-4px px-8px text-[12px]"
            title="运行此步骤"
            :disabled="disabled || running"
            @click="$emit('run-node', node.id)"
          >
            <Play :size="12" />
            <span>运行此步骤</span>
          </Button>
          <Button variant="ghost" size="icon-sm" title="关闭" @click="$emit('close')"><X :size="16" /></Button>
        </div>
      </div>

      <div v-if="manifest.discriminator && !isMcpNode" class="mode-row flex items-center gap-8px border-b border-line bg-surface-2 px-15px py-9px">
        <span v-if="node.type !== 'start'" class="font-mono text-[12px] text-subtle">{{ manifest.discriminator.key }}</span>
        <div class="mode-selector flex flex-1 gap-3px border border-line rounded-6px bg-surface p-2px">
          <Button variant="unstyled" type="button"
            v-for="option in manifest.discriminator.options"
            :key="option.value"
            class="h-24px min-w-0 flex-1 overflow-hidden whitespace-nowrap border-0 rounded-4px bg-transparent px-5px text-[12px] text-subtle text-ellipsis"
            :class="modeValue === option.value ? 'bg-primary-soft font-600 text-primary' : ''"
            :disabled="disabled"
            @click="$emit('set-mode', node.id, manifest.discriminator!.key, option.value)"
          >
            {{ option.label }}
          </Button>
        </div>
      </div>

      <div v-if="!isSkillNode" class="inspector-tabs flex h-42px items-end gap-16px border-b border-line px-16px">
        <Button variant="unstyled" type="button"
          v-for="tab in tabs"
          :key="tab.key"
          class="flex h-39px items-center gap-4px border-0 border-b-2 border-transparent bg-transparent px-1px text-[12px] text-subtle"
          :class="activeTab === tab.key ? 'border-b-primary font-600 text-ink' : ''"
          @click="activeTab = tab.key"
        >
          {{ tab.label }}
          <span v-if="tab.count !== undefined" class="inline-flex h-16px min-w-17px items-center justify-center rounded-4px bg-surface-3 text-[12px] text-subtle">{{ tab.count }}</span>
        </Button>
      </div>

      <div v-if="isSkillNode" class="inspector-scroll flex-1 overflow-y-auto">
        <SkillNodePanel
          :node="node"
          :definition="definition"
          :services="services"
          :disabled="disabled"
          :errors="errors"
          @update-config="(nodeId, config, fieldKey) => $emit('update-config', nodeId, config, fieldKey)"
          @flush="$emit('flush')"
        />
      </div>

      <div v-else-if="activeTab === 'config' && isOutputNode" class="inspector-scroll flex-1 overflow-y-auto">
        <OutputNodePanel
          :node="node"
          :definition="definition"
          :disabled="disabled"
          @update-config="(nodeId, config, fieldKey) => $emit('update-config', nodeId, config, fieldKey)"
          @flush="$emit('flush')"
        />
      </div>

      <div v-else-if="activeTab === 'input'" class="inspector-scroll flex-1 overflow-y-auto">
        <section class="config-section border-b border-line">
          <div v-if="node.type !== 'agent'" class="config-heading flex items-center justify-between px-16px pb-2px pt-13px text-[12px] font-600 text-muted">
            <span>{{ isHttpNode ? 'HTTP 请求配置' : isMcpNode ? 'MCP 配置' : isPluginNode ? '插件配置' : node.type === 'start' ? '入口配置' : node.type === 'llm' ? '大模型配置' : node.type === 'image-generation' ? '图像生成配置' : node.type === 'subworkflow' ? '子工作流配置' : '配置输入' }}</span>
            <small class="text-[12px] font-[450] text-subtle">{{ isHttpNode ? '接口与输出映射' : isMcpNode ? '固定 MCP' : isPluginNode ? '已安装方法' : node.type === 'start' ? '触发与请求设置' : node.type === 'llm' ? 'AgentRuntime' : node.type === 'image-generation' ? '模型与生成参数' : node.type === 'subworkflow' ? '工作流调用' : resolvedForm.kind === 'component' ? '自定义表单' : resolvedForm.kind === 'schema' ? 'JSON Schema' : resolvedForm.kind === 'fields' ? 'configFields' : '只读兜底' }}</small>
          </div>
          <AgentNodePanel
            v-if="node.type === 'agent'"
            :node="node"
            :definition="definition"
            :services="services"
            :disabled="disabled"
            :errors="errors"
            @update-config="(nodeId, config, fieldKey) => $emit('update-config', nodeId, config, fieldKey)"
            @flush="$emit('flush')"
          />
          <StartNodePanel
            v-else-if="node.type === 'start'"
            :node="node"
            :disabled="disabled"
            :workflow-id="workflowId"
            @commit="onCommit"
            @flush="$emit('flush')"
            @notify="(level, message) => $emit('notify', level, message)"
          />
          <SubworkflowNodePanel
            v-else-if="node.type === 'subworkflow'"
            :node="node"
            :definition="definition"
            :workflow-options="serviceOptions.workflowId ?? []"
            :services="services"
            :disabled="disabled"
            :errors="errors"
            @update-config="(nodeId, config, fieldKey) => $emit('update-config', nodeId, config, fieldKey)"
            @parameter-count="subworkflowParameterCount = $event"
            @flush="$emit('flush')"
          />
          <HttpRequestNodePanel
            v-else-if="node.type === 'http'"
            :node="node"
            :definition="definition"
            :disabled="disabled"
            @update-config="(nodeId, config, fieldKey) => $emit('update-config', nodeId, config, fieldKey)"
            @flush="$emit('flush')"
          />
          <LlmNodePanel
            v-else-if="node.type === 'llm'"
            :node="node"
            :definition="definition"
            :services="services"
            :disabled="disabled"
            :errors="errors"
            @update-config="(nodeId, config, fieldKey) => $emit('update-config', nodeId, config, fieldKey)"
            @flush="$emit('flush')"
          />
          <ImageGenerationNodePanel
            v-else-if="node.type === 'image-generation'"
            :node="node"
            :definition="definition"
            :services="services"
            :disabled="disabled"
            :errors="errors"
            :node-run="nodeRun"
            @update-config="(nodeId, config, fieldKey) => $emit('update-config', nodeId, config, fieldKey)"
            @flush="$emit('flush')"
          />
          <QuestionClassifierPanel
            v-else-if="node.type === 'question-classifier'"
            :node="node"
            :definition="definition"
            :model-options="serviceOptions.modelConnectionId ?? []"
            :disabled="disabled"
            :errors="errors"
            @update-config="(nodeId, config, fieldKey) => $emit('update-config', nodeId, config, fieldKey)"
            @flush="$emit('flush')"
          />
          <PluginNodePanel
            v-else-if="isPluginNode"
            :node="node"
            :definition="definition"
            :registration="selectedPluginRegistration"
            :groups="pluginMethodGroups"
            :fields="pluginConfigFields"
            :disabled="disabled"
            :errors="errors"
            @select-method="onPluginMethodSelect"
            @update-field="onFieldUpdate"
            @flush="$emit('flush')"
          />
          <SchemaForm
            v-else-if="!isMcpNode"
            :fields="visibleFields"
            :model-value="node.config"
            :manifest="manifest"
            :disabled="disabled"
            :services="services"
            :options="serviceOptions"
            :variable-groups="workflowVariableGroups"
            :errors="errors"
            @update-field="onFieldUpdate"
            @update-mode="onFieldUpdate"
            @flush="$emit('flush')"
            @commit="onCommit"
          />
          <McpNodePanel
            v-else
            :node="node"
            :definition="definition"
            :services="services"
            :disabled="disabled"
            :errors="errors"
            @update-config="(nodeId, config, fieldKey) => $emit('update-config', nodeId, config, fieldKey)"
            @flush="$emit('flush')"
          />
        </section>
      </div>

      <div v-else class="inspector-scroll flex-1 overflow-y-auto">
        <section class="run-tab p-15px">
          <template v-if="nodeRun">
            <div class="run-status-head flex items-center justify-between text-[12px] text-subtle">
              <StatusBadge :status="nodeRun.status" />
              <span>{{ nodeRun.durationMs ? `${nodeRun.durationMs} ms` : '执行中' }}</span>
            </div>
            <div class="run-kv my-12px grid gap-7px rounded-6px bg-surface-2 p-10px text-[12px]" style="grid-template-columns: 90px 1fr">
              <span>attempt</span><strong>{{ nodeRun.attempt ?? 1 }}</strong>
              <span>nodeId</span><strong class="mono">{{ node.id }}</strong>
              <span>manifest</span><strong>v{{ manifest.version }}</strong>
            </div>
            <div v-if="nodeRun.error" class="run-error rounded-6px bg-danger-soft p-10px text-danger">
              <strong class="font-mono text-[12px]">{{ nodeRun.error.code }}</strong>
              <p class="mb-0 ml-0 mr-0 mt-5px text-[12px]">{{ nodeRun.error.message }}</p>
            </div>
            <div class="run-json-block mt-12px">
              <span class="text-[12px] text-subtle">输入</span>
              <pre class="mb-0 ml-0 mr-0 mt-5px max-h-200px overflow-auto rounded-6px bg-surface-3 p-9px font-mono text-[12px] leading-1.55 text-muted">{{ pretty(nodeRun.input ?? runInput) }}</pre>
            </div>
            <div class="run-json-block mt-12px">
              <span class="text-[12px] text-subtle">输出</span>
              <pre class="mb-0 ml-0 mr-0 mt-5px max-h-200px overflow-auto rounded-6px bg-surface-3 p-9px font-mono text-[12px] leading-1.55 text-muted">{{ pretty(nodeRun.output) }}</pre>
            </div>
          </template>
          <div v-else class="no-run-state flex flex-col items-center gap-7px px-16px py-52px text-center text-subtle">
            <PlayCircle :size="22" />
            <strong class="text-[12px] text-muted">暂无节点运行记录</strong>
            <span class="text-[12px]">草稿预览或发布版本试运行后显示。</span>
          </div>
        </section>
      </div>

    </template>

    <template v-else>
      <div class="overview-empty flex flex-col items-center px-24px pb-20px pt-48px text-center">
        <div class="overview-mark flex h-48px w-48px items-center justify-center rounded-8px bg-primary-soft text-primary"><Network :size="24" /></div>
        <h2 class="mb-0 ml-0 mr-0 mt-14px text-14px">工作流概览</h2>
        <p class="m-0 text-[12px] leading-1.6 text-subtle">点击画布中的节点查看配置和运行记录。</p>
      </div>
      <div class="overview-sections mx-15px grid gap-1px overflow-hidden border border-line rounded-7px bg-line" style="grid-template-columns: repeat(3, 1fr)">
        <div class="overview-stat flex min-h-58px flex-col justify-center gap-4px bg-surface-2 p-9px"><span class="text-[12px] text-subtle">节点</span><strong class="text-14px">{{ definition.nodes.length }}</strong></div>
        <div class="overview-stat flex min-h-58px flex-col justify-center gap-4px bg-surface-2 p-9px"><span class="text-[12px] text-subtle">连线</span><strong class="text-14px">{{ definition.edges.length }}</strong></div>
        <div class="overview-stat flex min-h-58px flex-col justify-center gap-4px bg-surface-2 p-9px"><span class="text-[12px] text-subtle">校验</span><strong class="text-14px" :class="validation.valid ? 'text-success' : 'text-danger'">{{ validation.valid ? '通过' : `${validation.errors.length} 项` }}</strong></div>
      </div>
      <div class="overview-note mx-15px my-15px flex items-start gap-7px rounded-6px bg-surface-3 p-9px text-[12px] leading-1.55 text-subtle">
        <Info :size="14" />
        <span>运行态只叠加在节点上，不会写回节点配置。</span>
      </div>
    </template>
  </aside>
</template>

<script setup lang="ts">
import { computed, onUnmounted, reactive, ref, watch } from 'vue'
import {
  Info,
  Network,
  Play,
  PlayCircle,
  Trash2,
  X,
} from 'lucide-vue-next'
import {
  Button,
  Input,
} from '@ai-reflow/ui'
import NodeGlyph from '@/components/NodeGlyph.vue'
import StatusBadge from '@/components/StatusBadge.vue'
import { buildWorkflowVariableGroups } from '@/components/variables'
import {
  getNodeRegistration,
  getNodeRegistrations,
  onNodeRegistryChange,
} from '@/shared/registry'
import type {
  DesignerServices,
  NodeRegistration,
  NodeRun,
  SelectOption,
  ValidationResult,
  WorkflowDefinition,
  WorkflowNode,
} from '@/shared/types'
import SchemaForm from '../forms/SchemaForm.vue'
import StartNodePanel from '../forms/StartNodePanel.vue'
import AgentNodePanel from '../forms/AgentNodePanel.vue'
import McpNodePanel from '../forms/McpNodePanel.vue'
import OutputNodePanel from '../forms/OutputNodePanel.vue'
import LlmNodePanel from '../forms/LlmNodePanel.vue'
import ImageGenerationNodePanel from '../forms/ImageGenerationNodePanel.vue'
import QuestionClassifierPanel from '../forms/QuestionClassifierPanel.vue'
import HttpRequestNodePanel from '../forms/HttpRequestNodePanel.vue'
import PluginNodePanel from '../forms/PluginNodePanel.vue'
import SkillNodePanel from '../forms/SkillNodePanel.vue'
import SubworkflowNodePanel from '../forms/SubworkflowNodePanel.vue'
import { fieldsFromJsonSchema } from '../forms/resolveNodeForm'

const props = defineProps<{
  node?: WorkflowNode | null
  selectedNodes: WorkflowNode[]
  definition: WorkflowDefinition
  disabled: boolean
  services?: DesignerServices
  validation: ValidationResult
  errors: Array<{ field?: string; message: string }>
  nodeRun?: NodeRun
  runInput?: Record<string, unknown>
  workflowId?: string
  running?: boolean
}>()

const emit = defineEmits<{
  'update-config': [nodeId: string, config: Record<string, unknown>, fieldKey: string]
  'rename-node': [nodeId: string, title: string]
  'set-mode': [nodeId: string, key: string, value: string]
  'save-node': [nodeId: string, config: Record<string, unknown>]
  'delete-nodes': [nodeIds: string[]]
  'run-node': [nodeId: string]
  'close': []
  flush: []
  notify: [level: 'info' | 'warn' | 'error', message: string]
}>()

const activeTab = ref<'input' | 'config' | 'run'>('input')
const subworkflowParameterCount = ref(0)
const serviceOptions = reactive<Record<string, SelectOption[]>>({})

watch(
  () => [props.node?.id, props.node?.type],
  () => {
    activeTab.value = props.node?.type === 'output' ? 'config' : 'input'
    subworkflowParameterCount.value = 0
  },
  { immediate: true },
)

watch(
  () => [props.services, props.node?.type],
  async () => {
    if (!props.services || !props.node) return
    const options: Record<string, SelectOption[]> = {}
    if (props.services.loadModelOptions) options.modelConnectionId = await props.services.loadModelOptions()
    if (props.services.loadKnowledgeOptions) options.knowledgeBaseId = await props.services.loadKnowledgeOptions()
    if (props.services.loadMcpServers) options.serverId = await props.services.loadMcpServers()
    if (props.services.loadWorkflowOptions) options.workflowId = await props.services.loadWorkflowOptions()
    if (props.services.loadSkillOptions) options.installId = await props.services.loadSkillOptions()
    Object.assign(serviceOptions, options)
  },
  { immediate: true },
)

const registryRevision = ref(0)
const cleanupRegistry = onNodeRegistryChange(() => {
  registryRevision.value += 1
})
onUnmounted(cleanupRegistry)

const baseManifest = computed(() => {
  void registryRevision.value
  return props.node ? getNodeRegistration(props.node.type)?.manifest : undefined
})
const isPluginNode = computed(() => props.node?.type === 'plugin')
const selectedPluginRegistration = computed<NodeRegistration | undefined>(() => {
  void registryRevision.value
  if (!props.node || props.node.type !== 'plugin') return undefined
  const entryId = typeof props.node.config.entryId === 'string' ? props.node.config.entryId : ''
  const methodId = typeof props.node.config.methodId === 'string' ? props.node.config.methodId : ''
  if (!entryId || !methodId) return undefined
  return getNodeRegistrations().find(
    (registration) =>
      registration.manifest.pluginEntryId === entryId
      && registration.manifest.methodId === methodId,
  )
})
const manifest = computed(() => selectedPluginRegistration.value?.manifest ?? baseManifest.value)
const pluginConfigFields = computed(
  () => selectedPluginRegistration.value?.manifest.configFields ?? [],
)
const pluginMethodGroups = computed(() => {
  void registryRevision.value
  const groups = new Map<string, {
    entryId: string
    name: string
    methods: Array<{ value: string; label: string }>
  }>()
  for (const registration of getNodeRegistrations()) {
    const item = registration.manifest
    if (!item.pluginEntryId || !item.methodId) continue
    const pluginName = item.pluginName || '插件'
    let group = groups.get(item.pluginEntryId)
    if (!group) {
      group = { entryId: item.pluginEntryId, name: pluginName, methods: [] }
      groups.set(item.pluginEntryId, group)
    }
    const [namePrefix, ...rest] = item.displayName.split(' · ')
    group.methods.push({
      value: item.type,
      label: rest.length ? rest.join(' · ') : namePrefix || item.displayName,
    })
  }
  return [...groups.values()]
    .map((group) => ({
      ...group,
      methods: group.methods.sort((left, right) => left.label.localeCompare(right.label, 'zh-CN')),
    }))
    .sort((left, right) => left.name.localeCompare(right.name, 'zh-CN'))
})
const isOutputNode = computed(() => props.node?.type === 'output')
const isSkillNode = computed(() => props.node?.type === 'skill')
const isMcpNode = computed(() =>
  props.node?.type === 'tool'
  && String(props.node.config.kind ?? '') === 'mcp',
)
const isHttpNode = computed(() => props.node?.type === 'http')

const formRegistration = computed(() => {
  if (!props.node) return undefined
  if (props.node.type === 'plugin') return selectedPluginRegistration.value
  return getNodeRegistration(props.node.type)
})
const resolvedForm = computed(() => {
  if (!props.node) return { kind: 'readonly' as const, type: '' }
  const registration = formRegistration.value
  if (!registration) return { kind: 'readonly' as const, type: props.node.type }
  if (registration.form?.kind === 'component') return { kind: 'component' as const, registration }
  if (registration.form?.kind === 'schema') return { kind: 'schema' as const, registration }
  if (registration.manifest.configFields.length) return { kind: 'fields' as const, registration }
  return { kind: 'readonly' as const, type: props.node.type }
})

const visibleFields = computed(() => {
  if (!props.node || !manifest.value) return []
  if (resolvedForm.value.kind === 'schema') {
    const schema = formRegistration.value?.form?.schema ?? {}
    return fieldsFromJsonSchema(schema)
  }
  const discriminator = manifest.value.discriminator
  const mode = discriminator ? String(props.node.config[discriminator.key] ?? '') : ''
  return manifest.value.configFields.filter((field) => {
    if (field.group === '高级设置') return false
    if (
      isMcpNode.value
      && field.key === 'kind'
    ) {
      return false
    }
    return !field.modes?.length || field.modes.includes(mode)
  })
})

const modeValue = computed(() => {
  if (!props.node || !manifest.value?.discriminator) return ''
  return String(props.node.config[manifest.value.discriminator.key] ?? '')
})

const workflowVariableGroups = computed(() =>
  props.node
    ? buildWorkflowVariableGroups(props.definition, props.node.id)
    : [],
)

const agentMemoryMode = computed(() => {
  const memory = props.node?.config.memory
  if (!memory || typeof memory !== 'object' || Array.isArray(memory)) {
    return 'run'
  }
  const mode = (memory as Record<string, unknown>).mode
  return typeof mode === 'string' ? mode : 'run'
})

const agentKnowledgeCount = computed(() => {
  const knowledge = props.node?.config.knowledge
  if (!knowledge || typeof knowledge !== 'object' || Array.isArray(knowledge)) {
    return 0
  }
  const ids = (knowledge as Record<string, unknown>).knowledgeBaseIds
  return Array.isArray(ids) ? ids.length : 0
})

const agentToolCount = computed(() => {
  const tools = props.node?.config.mcpTools
  return Array.isArray(tools) ? tools.length : 0
})

const agentTimeoutLabel = computed(() => {
  const timeout = Number(props.node?.config.timeoutMs ?? 120000)
  if (!Number.isFinite(timeout)) return '120s'
  return timeout >= 1000 && timeout % 1000 === 0
    ? `${timeout / 1000}s`
    : `${timeout}ms`
})

const inputFieldCount = computed(() => {
  if (props.node?.type === 'subworkflow') {
    return subworkflowParameterCount.value
  }
  if (props.node?.type === 'http') {
    return httpRequestInputCount(props.node.config)
  }
  if (props.node?.type === 'agent') {
    return 3
  }
  if (props.node?.type === 'llm') {
    return 3 + (props.node.config.visionEnabled === true ? 1 : 0)
  }
  if (props.node?.type === 'image-generation') {
    const references = Array.isArray(props.node.config.referenceImages)
      ? props.node.config.referenceImages.length
      : 0
    return 3 + references
  }
  if (!props.node || props.node.type !== 'start') {
    return visibleFields.value.length
  }
  const schema = props.node.config.inputSchema
  if (!schema || typeof schema !== 'object' || Array.isArray(schema)) return 0
  const properties = (schema as Record<string, unknown>).properties
  return properties && typeof properties === 'object' && !Array.isArray(properties)
    ? Object.keys(properties).length
    : 0
})

const outputParamCount = computed(() => {
  const outputs = props.node?.config.outputs
  if (!outputs || typeof outputs !== 'object' || Array.isArray(outputs)) return 0
  return Object.keys(outputs as Record<string, unknown>).length
})

const tabs = computed<Array<{ key: 'input' | 'config' | 'run'; label: string; count?: number }>>(() => {
  const items: Array<{ key: 'input' | 'config' | 'run'; label: string; count?: number }> = []
  if (isOutputNode.value) {
    items.push({ key: 'config' as const, label: '配置', count: outputParamCount.value })
  } else {
    items.push({ key: 'input' as const, label: '输入', count: inputFieldCount.value })
  }
  items.push({ key: 'run' as const, label: '运行记录' })
  return items
})

const typeSummary = computed(() => {
  const names = props.selectedNodes.map((node) => getManifest(node.type)?.displayName ?? node.type)
  return `${[...new Set(names)].join(' · ')}`
})

/**
 * 查询节点 Manifest。
 * @param type 节点类型。
 * @returns 节点 Manifest。
 */
function getManifest(type: string) {
  return getNodeRegistration(type)?.manifest
}

/**
 * 将单个字段更新写入节点配置。
 * @param key 字段键。
 * @param value 新值。
 */
function onFieldUpdate(key: string, value: unknown) {
  if (!props.node) return
  const config = { ...props.node.config, [key]: value }
  emit('update-config', props.node.id, config, key)
}

/**
 * 切换插件方法，并按新方法 Schema 重建参数默认值。
 * @param value 节点选择器中的方法节点类型。
 */
function onPluginMethodSelect(value: unknown) {
  if (!props.node || props.node.type !== 'plugin') return
  const registration = getNodeRegistrations().find(
    (item) => item.manifest.type === String(value),
  )
  if (!registration?.manifest.pluginEntryId || !registration.manifest.methodId) return
  const fields = registration.manifest.configFields
  const previousKeys = Array.isArray(props.node.config.argumentKeys)
    ? props.node.config.argumentKeys.filter((key): key is string => typeof key === 'string')
    : []
  const nextKeys = fields.map((field) => field.key)
  const next: Record<string, unknown> = {
    ...props.node.config,
    kind: 'plugin',
    entryId: registration.manifest.pluginEntryId,
    methodId: registration.manifest.methodId,
    argumentKeys: nextKeys,
  }
  for (const key of previousKeys) {
    if (!nextKeys.includes(key)) delete next[key]
  }
  for (const key of nextKeys) delete next[key]
  for (const field of fields) {
    if (field.defaultValue !== undefined) {
      next[field.key] = structuredClone(field.defaultValue)
    }
  }
  if (next.timeoutMs === undefined) next.timeoutMs = 30000
  delete next.arguments
  emit('update-config', props.node.id, next, 'pluginMethod')
  emit('flush')
}

/**
 * 提交节点完整配置快照。
 * @param config 完整配置。
 */
function onCommit(config: Record<string, unknown>) {
  if (!props.node) return
  emit('update-config', props.node.id, config, '')
}

/**
 * 统计 HTTP 请求 URL、方法、Header、Query 与 Body 字段数量。
 *
 * @param config HTTP 节点配置。
 * @returns 输入页签展示数量。
 */
function httpRequestInputCount(config: Record<string, unknown>) {
  const headerCount = countRecordEntries(config.headers)
  const queryCount = countRecordEntries(config.queryParams)
  const bodySchema =
    config.bodySchema && typeof config.bodySchema === 'object'
    && !Array.isArray(config.bodySchema)
      ? config.bodySchema as Record<string, unknown>
      : {}
  const properties =
    bodySchema.properties && typeof bodySchema.properties === 'object'
    && !Array.isArray(bodySchema.properties)
      ? bodySchema.properties as Record<string, unknown>
      : {}
  return 2 + headerCount + queryCount + Object.keys(properties).length
}

/**
 * 统计普通对象字段数量。
 *
 * @param value 待统计值。
 * @returns 字段数量。
 */
function countRecordEntries(value: unknown) {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? Object.keys(value as Record<string, unknown>).length
    : 0
}

/**
 * 安全格式化运行输入输出。
 * @param value 任意运行数据。
 * @returns JSON 或字符串文本。
 */
function pretty(value: unknown) {
  if (value === undefined) return '暂无输出'
  try {
    return JSON.stringify(value, null, 2)
  } catch {
    return String(value)
  }
}
</script>
