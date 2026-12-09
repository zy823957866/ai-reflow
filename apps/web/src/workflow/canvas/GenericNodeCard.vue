<template>
  <div
    class="relative w-[194px] min-h-[88px] rounded-[8px] border bg-surface px-[11px] pb-[9px] pt-2.5 shadow-[0_1px_3px_rgba(18,20,26,0.06)] transition-[border-color,box-shadow,opacity]"
    :class="nodeCardStateClass(data.runStatus, selected, data.hasError)"
    :style="{ '--node-accent': manifest?.color ?? '#8B93A3' }"
  >
    <Handle
      v-for="input in inputs"
      :id="input.id"
      :key="`input-${input.id}`"
      type="target"
      :position="Position.Left"
      :style="{ top: `${36 + Math.max(0, inputs.indexOf(input)) * 20}px` }"
      class="!h-[9px] !w-[9px] !border-2 !border-surface !bg-[#b4bac6] shadow-[0_0_0_1px_#b4bac6]"
      :class="selected ? '!bg-primary !shadow-[0_0_0_1px_var(--primary)]' : ''"
    />

    <div class="flex items-center gap-2">
      <div class="flex h-[30px] w-[30px] shrink-0 items-center justify-center rounded-[7px]" :style="{ background: `color-mix(in srgb, ${manifest?.color ?? '#8B93A3'}, white 91%)`, color: manifest?.color ?? '#8B93A3' }">
        <NodeGlyph :name="manifest?.icon" :size="16" />
      </div>
      <div class="min-w-0 flex-1">
        <div class="flex items-center gap-[5px]">
          <span class="truncate text-[12px] font-650 leading-[1.35] text-ink">{{ data.node.title }}</span>
          <LoaderCircle v-if="data.runStatus === 'running'" class="shrink-0 animate-spin text-primary" :size="13" />
          <CheckCircle2 v-else-if="data.runStatus === 'succeeded'" class="shrink-0 text-success" :size="13" />
          <XCircle v-else-if="data.runStatus === 'failed'" class="shrink-0 text-danger" :size="13" />
          <CircleAlert v-else-if="data.hasError" class="shrink-0 text-warning" :size="13" />
        </div>
        <div v-if="metaSummary" class="mt-0.75 truncate text-[12px] text-subtle">{{ metaSummary }}</div>
      </div>
      <MoreHorizontal :size="14" class="shrink-0 self-start text-subtle" />
    </div>

    <div class="mt-[7px] truncate text-[12px] leading-[1.35] text-subtle">{{ summary }}</div>

    <div
      v-for="output in outputs"
      :key="`output-label-${output.id}`"
      class="pointer-events-none absolute right-[9px] z-1 max-w-[62px] overflow-hidden truncate font-mono text-[12px] leading-none text-subtle"
      :style="{ top: `${28 + outputs.indexOf(output) * 20}px` }"
    >
      {{ output.id }}
    </div>
    <Handle
      v-for="output in outputs"
      :id="output.id"
      :key="`output-${output.id}`"
      type="source"
      :position="Position.Right"
      title="点击添加下游节点"
      :style="{ top: `${36 + Math.max(0, outputs.indexOf(output)) * 20}px` }"
      class="node-port"
      :class="{ 'node-port-selected': selected }"
      @mousedown.stop
      @touchstart.stop
      @click.stop="onOutputHandleClick($event, output.id)"
    >
      <span class="port-dot" />
      <span class="port-add-indicator" aria-hidden="true">
        <Plus :size="10" :stroke-width="2.5" />
      </span>
    </Handle>

    <div v-if="data.runStatus === 'running'" class="absolute inset-x-2 bottom-[5px] h-0.5 overflow-hidden rounded-full bg-primary-soft">
      <span class="block h-full w-[40%] animate-pulse rounded-full bg-primary" />
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, onUnmounted, ref } from 'vue'
import { Handle, Position } from '@xyflow/vue'
import {
  CheckCircle2,
  CircleAlert,
  LoaderCircle,
  MoreHorizontal,
  Plus,
  XCircle,
} from 'lucide-vue-next'
import NodeGlyph from '@/components/NodeGlyph.vue'
import { getNodeRegistration, onNodeRegistryChange } from '@/shared/registry'
import { normalizeHttpOutputParams } from '@/shared/httpOutputs'
import { getNodeOutputHandles } from '@/shared/nodePorts'
import type { HandleDef, NodeRunStatus, WorkflowNode } from '@/shared/types'

const props = defineProps<{
  id?: string
  selected?: boolean
  data: {
    node: WorkflowNode
    runStatus?: NodeRunStatus
    hasError?: boolean
    onAddFromHandle?: (payload: {
      clientX: number
      clientY: number
      handleId: string
    }) => void
  }
}>()

const registryRevision = ref(0)
const cleanupRegistry = onNodeRegistryChange(() => {
  registryRevision.value += 1
})
onUnmounted(cleanupRegistry)

const baseManifest = computed(() => {
  void registryRevision.value
  return getNodeRegistration(props.data.node.type)?.manifest
})
const isPluginNode = computed(() => props.data.node.type === 'plugin')
const pluginMethodManifest = computed(() => {
  void registryRevision.value
  if (!isPluginNode.value) return undefined
  const entryId = String(props.data.node.config.entryId ?? '')
  const methodId = String(props.data.node.config.methodId ?? '')
  if (!entryId || !methodId) return undefined
  return getNodeRegistration(`plugin:${entryId}:${methodId}`)?.manifest
})
const manifest = computed(() => pluginMethodManifest.value ?? baseManifest.value)
const inputs = computed(() => manifest.value?.inputs ?? [])
const outputs = computed<HandleDef[]>(() =>
  manifest.value
    ? getNodeOutputHandles(manifest.value, props.data.node.config)
    : [],
)

const modeSummary = computed(() => {
  const discriminator = manifest.value?.discriminator
  if (!discriminator) return ''
  const value = props.data.node.config[discriminator.key]
  return discriminator.options.find((option) => option.value === value)?.label ?? String(value ?? '')
})

const metaSummary = computed(() => {
  if (isPluginNode.value) {
    return pluginMethodManifest.value?.pluginName || '插件'
  }
  if (manifest.value?.pluginEntryId) return '插件方法'
  return modeSummary.value || manifest.value?.category || ''
})

const summary = computed(() => {
  const node = props.data.node
  const config = node.config
  if (isPluginNode.value) {
    if (!pluginMethodManifest.value) return '在右侧选择插件方法'
    const [pluginName, methodName] = pluginMethodManifest.value.displayName.split(' · ')
    return methodName || pluginName || pluginMethodManifest.value.displayName
  }
  if (node.type === 'llm') {
    return String(config.modelConnectionId ?? '选择模型')
  }
  if (node.type === 'image-generation') {
    const model =
      String(config.model ?? '').trim()
      || String(config.modelConnectionId ?? '').trim()
      || '选择模型'
    const size =
      config.sizeMode === 'custom'
        ? `${config.width ?? 1024}x${config.height ?? 1024}`
        : String(config.aspectRatio ?? '1:1')
    const count = Number.isInteger(config.count) ? Number(config.count) : 1
    return `${model} · ${size} · ${count} 张`
  }
  if (node.type === 'http') {
    const method = String(config.method ?? 'GET').toUpperCase()
    const target = httpRequestTarget(config.url)
    const outputCount = normalizeHttpOutputParams(config.outputs).length
    return [
      method,
      target || '未填写 URL',
      outputCount ? `${outputCount} 个输出` : '',
    ].filter(Boolean).join(' · ')
  }
  if (node.type === 'knowledge') return `TopK ${config.topK ?? 5} · 阈值 ${config.scoreThreshold ?? 0.62}`
  if (node.type === 'tool') {
    if (config.kind === 'mcp') {
      const legacyToolNames = Array.isArray(config.toolNames)
        ? config.toolNames.find((item): item is string => typeof item === 'string')
        : undefined
      const toolName =
        typeof config.toolName === 'string' && config.toolName
          ? config.toolName
          : legacyToolNames
      return `${config.serverId ?? 'MCP'} · ${toolName || '未选择工具'}`
    }
    return String(config.method ?? config.kind ?? 'HTTP')
  }
  if (node.type === 'condition') return '按条件路由分支'
  if (node.type === 'question-classifier') {
    const count = Array.isArray(config.classes) ? config.classes.length : 0
    return `${count} 个类别 · 兜底分支`
  }
  if (node.type === 'human') {
    return config.mode === 'form' ? '表单提交后恢复执行' : '审批通过或驳回后恢复执行'
  }
  if (node.type === 'start') return config.entryMode === 'webhook' ? 'Webhook 入口' : '手动入口'
  if (node.type === 'output') {
    const streaming = config.streaming !== false
    const outputs = config.outputs
    const count =
      outputs && typeof outputs === 'object' && !Array.isArray(outputs)
        ? Object.keys(outputs as Record<string, unknown>).length
        : 0
    return `${streaming ? '流式' : '阻塞'} · ${count} 个参数`
  }
  return manifest.value?.description.slice(0, 24) ?? '未注册节点'
})

/**
 * 提取请求 URL 的主机与路径，无法解析时保留原文本。
 *
 * @param value 节点 URL 配置。
 * @returns 卡片摘要文本。
 */
function httpRequestTarget(value: unknown) {
  const raw = typeof value === 'string' ? value.trim() : ''
  if (!raw) return ''
  if (raw.includes('{{')) return raw
  try {
    const url = new URL(raw)
    return `${url.host}${url.pathname === '/' ? '' : url.pathname}`
  } catch {
    return raw.replace(/^https?:\/\//, '').split('?')[0] ?? raw
  }
}

/**
 * 返回节点卡片的边框、阴影和透明度状态。
 * @param status 节点运行状态。
 * @param selected 是否选中。
 * @param hasError 是否存在配置错误。
 * @returns UnoCSS 状态类。
 */
function nodeCardStateClass(status: NodeRunStatus | undefined, selected = false, hasError = false) {
  if (selected) return 'border-primary shadow-[0_0_0_2px_rgba(91,77,240,0.13),0_5px_18px_rgba(91,77,240,0.12)]'
  if (hasError) return 'border-[#f1b95f]'
  if (status === 'running') return 'border-[#aaa2fa]'
  if (status === 'failed') return 'border-[#ef9ca0]'
  if (status === 'succeeded') return 'border-[#99d9c0]'
  if (status === 'skipped') return 'border-line opacity-66'
  return 'border-line'
}

/**
 * 点击输出端口时打开节点选择浮层，并携带端口上下文。
 * @param event 点击事件。
 * @param handleId 输出端口 ID。
 */
function onOutputHandleClick(event: MouseEvent, handleId: string) {
  const rect = (event.currentTarget as HTMLElement).getBoundingClientRect()
  props.data.onAddFromHandle?.({
    clientX: rect.left + rect.width / 2,
    clientY: rect.bottom,
    handleId,
  })
}
</script>

<style scoped>
.node-port {
  display: flex;
  width: 22px;
  height: 22px;
  align-items: center;
  justify-content: center;
  overflow: visible;
  border: 0;
  background: transparent;
  box-shadow: none;
}

.port-dot {
  box-sizing: border-box;
  width: 9px;
  height: 9px;
  border: 2px solid var(--surface);
  border-radius: 999px;
  background: #b4bac6;
  box-shadow: 0 0 0 1px #b4bac6;
  pointer-events: none;
}

.node-port-selected .port-dot {
  background: var(--primary);
  box-shadow: 0 0 0 1px var(--primary);
}

.port-add-indicator {
  position: absolute;
  top: 50%;
  left: 50%;
  z-index: 20;
  display: flex;
  width: 17px;
  height: 17px;
  align-items: center;
  justify-content: center;
  border-radius: 999px;
  background: var(--primary);
  color: #fff;
  box-shadow: 0 2px 7px rgba(91, 77, 240, 0.32);
  opacity: 0;
  pointer-events: none;
  transform: translate(-50%, -50%) scale(0.72);
  transition: opacity 0.12s ease, transform 0.12s ease;
}

.node-port:hover .port-add-indicator {
  opacity: 1;
  transform: translate(-50%, -50%) scale(1);
}
</style>
