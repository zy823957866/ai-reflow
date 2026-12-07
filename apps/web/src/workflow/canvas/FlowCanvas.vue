<template>
  <div
    ref="wrapper"
    class="flow-canvas"
    @dragstart.prevent
    @dragover.prevent
    @drop="onDrop"
  >
    <VueFlow
      v-model:nodes="nodes"
      v-model:edges="edges"
      :node-types="nodeTypes"
      :edge-types="edgeTypes"
      :fit-view-on-init="true"
      :only-render-visible-elements="true"
      :min-zoom="0.25"
      :max-zoom="1.8"
      :default-viewport="{ x: 0, y: 0, zoom: 0.86 }"
      :default-edge-options="defaultEdgeOptions"
      :connection-line-style="{ stroke: '#5B4DF0', strokeWidth: 1.6 }"
      :connection-drag-threshold="0"
      :connect-on-click="false"
      :delete-key-code="null"
      class="vue-flow"
      @connect="onConnect"
      @node-click="onNodeClick"
      @pane-click="$emit('pane-click')"
      @node-drag-start="onDragStart"
      @node-drag-stop="onDragStop"
      @selection-change="onSelectionChange"
    >
      <Background :gap="18" :size="1" color="#E3E6EB" />
      <MiniMap
        class="flow-minimap"
        :node-color="minimapColor"
        mask-color="rgba(245, 246, 248, 0.72)"
      />
      <Panel position="top-left" class="canvas-toolbar">
        <Button variant="ghost" size="icon-sm" title="撤销" :disabled="!canUndo" @click="$emit('undo')">
          <Undo2 :size="16" />
        </Button>
        <Button variant="ghost" size="icon-sm" title="重做" :disabled="!canRedo" @click="$emit('redo')">
          <Redo2 :size="16" />
        </Button>
        <span class="toolbar-separator" />
        <Button variant="ghost" size="icon-sm" title="缩小" @click="zoomOut"><Minus :size="15" /></Button>
        <span class="zoom-value">{{ Math.round(viewportZoom * 100) }}%</span>
        <Button variant="ghost" size="icon-sm" title="放大" @click="zoomIn"><Plus :size="15" /></Button>
        <Button variant="ghost" size="icon-sm" title="适应视图" @click="fitView"><Maximize2 :size="15" /></Button>
        <span class="toolbar-separator" />
        <Button variant="outline" class="tool-btn !border-ink !bg-ink !text-white" @click="openPickerFromToolbar($event)"><Plus :size="14" /> 添加节点</Button>
      </Panel>
      <Panel position="bottom-center" class="canvas-help">
        拖动画布平移 · 滚轮缩放 · 从节点端口拖出连线
      </Panel>
    </VueFlow>
  </div>
</template>

<script setup lang="ts">
import { computed, markRaw, onUnmounted, ref, watch } from 'vue'
import {
  Background,
  MiniMap,
  Panel,
  VueFlow,
  type Connection,
  type Edge as FlowEdge,
  type EdgeTypesObject,
  type Node as FlowNode,
  setupVueFlow,
} from '@xyflow/vue'
import {
  Maximize2,
  Minus,
  Plus,
  Redo2,
  Undo2,
} from 'lucide-vue-next'
import { Button } from '@ai-reflow/ui'
import {
  getEdgeRegistration,
  getNodeRegistration,
  getNodeRegistrations,
  onNodeRegistryChange,
} from '@/shared/registry'
import { getNodeOutputHandles } from '@/shared/nodePorts'
import type {
  NodeAddOverrides,
  NodeRunStatus,
  WorkflowDefinition,
  WorkflowEdge,
  WorkflowNode,
} from '@/shared/types'
import GenericNodeCard from './GenericNodeCard.vue'
import InsertableEdge from './InsertableEdge.vue'

interface PickerAnchor {
  clientX: number
  clientY: number
  flowX: number
  flowY: number
  edgeId?: string
  sourceNodeId?: string
  sourceHandle?: string
}

const props = defineProps<{
  definition: WorkflowDefinition
  selectedNodeIds: string[]
  runStatuses?: Record<string, NodeRunStatus>
  validationErrors?: Array<{ nodeId?: string; edgeId?: string }>
  canUndo: boolean
  canRedo: boolean
}>()

const emit = defineEmits<{
  'update:nodes': [nodes: Array<{ id: string; x: number; y: number }>]
  connect: [connection: { source: string; target: string; sourceHandle?: string; targetHandle?: string }]
  'node-select': [node: FlowNode | null]
  'selection-change': [nodes: FlowNode[]]
  'edge-selection-change': [edgeIds: string[]]
  'pane-click': []
  undo: []
  redo: []
  'open-palette': [anchor: PickerAnchor]
  'drop-node': [type: string, x: number, y: number, overrides?: NodeAddOverrides]
}>()

const wrapper = ref<HTMLElement>()
const dragStartPositions = ref(new Map<string, { id: string; x: number; y: number }>())
const {
  fitView: flowFitView,
  zoomIn: flowZoomIn,
  zoomOut: flowZoomOut,
  setCenter: flowSetCenter,
  setNodes: flowSetNodes,
  setEdges: flowSetEdges,
  viewport,
  getInternalNode: flowGetInternalNode,
  updateNode: flowUpdateNode,
  updateNodeData: flowUpdateNodeData,
  resetSelectedElements: flowResetSelectedElements,
} = setupVueFlow()
const viewportZoom = computed(() => viewport.value.zoom)

/** 从注册表构建节点组件映射。 */
function buildNodeTypes() {
  return Object.fromEntries(
    getNodeRegistrations().map((registration) => [
      registration.manifest.type,
      markRaw(registration.component ?? GenericNodeCard),
    ]),
  )
}

const nodeTypes = ref(buildNodeTypes())
const cleanupNodeTypes = onNodeRegistryChange(() => {
  nodeTypes.value = buildNodeTypes()
})
onUnmounted(cleanupNodeTypes)

const edgeTypes = {
  insertable: markRaw(InsertableEdge),
} as unknown as EdgeTypesObject

const defaultEdgeOptions = computed(() => {
  const registration = getEdgeRegistration()
  return {
    type: 'insertable',
    style: registration.style,
    labelStyle: { fill: '#7A8292', fontSize: 12, fontFamily: 'var(--font-mono)' },
    labelBgStyle: { fill: '#FFFFFF', stroke: '#E4E7EC' },
    labelBgPadding: [5, 3] as [number, number],
    labelBgBorderRadius: 4,
    markerEnd: registration.markerEnd ? { type: 'arrowclosed' as const, color: '#B8BFCD' } : undefined,
  }
})

const nodes = ref<FlowNode[]>(buildNodes())
const edges = ref<FlowEdge[]>(buildEdges())

/** 将当前工作流适配到可视区域。 */
function fitView() {
  flowFitView({ padding: 0.22, duration: 280 })
}

/** 放动画布视图。 */
function zoomIn() {
  flowZoomIn({ duration: 160 })
}

/** 缩动画布视图。 */
function zoomOut() {
  flowZoomOut({ duration: 160 })
}

/**
 * 将画布定位到指定节点。
 * @param nodeId 目标节点 ID
 */
function focusNode(nodeId: string) {
  const node = nodes.value.find((item) => String(item.id) === nodeId)
  if (!node) return
  flowSetCenter(node.position.x + 97, node.position.y + 48, { zoom: 1, duration: 260 })
}

/**
 * 将节点平移进当前可视区域，保持用户当前的缩放比例。
 * @param nodeId 目标节点 ID
 */
function revealNode(nodeId: string) {
  requestAnimationFrame(() => {
    const internalNode = flowGetInternalNode(nodeId)
    const definitionNode = props.definition.nodes.find((node) => node.id === nodeId)
    const position = internalNode?.position ?? (
      definitionNode ? { x: definitionNode.x, y: definitionNode.y } : null
    )
    if (!position) return
    const measured = internalNode?.measured
    const width = measured?.width ?? 194
    const height = measured?.height ?? 88
    flowSetCenter(position.x + width / 2, position.y + height / 2, {
      zoom: viewport.value.zoom,
      duration: 240,
    })
  })
}

/**
 * 将单个工作流节点转换为 Vue Flow 节点模型。
 * @param node 工作流节点。
 * @returns Vue Flow 节点。
 */
function createFlowNode(node: WorkflowNode): FlowNode {
  return {
    id: node.id,
    type: node.type,
    position: { x: node.x, y: node.y },
    data: {
      node,
      runStatus: props.runStatuses?.[node.id] ?? 'pending',
      hasError: props.validationErrors?.some((error) => error.nodeId === node.id),
      color: getNodeRegistration(node.type)?.manifest.color ?? '#C6CBD4',
      onAddFromHandle: (payload: {
        clientX: number
        clientY: number
        handleId: string
      }) => {
        const rect = wrapper.value?.getBoundingClientRect()
        if (!rect) return
        const transform = viewport.value
        emit('open-palette', {
          clientX: payload.clientX,
          clientY: payload.clientY,
          flowX: (payload.clientX - rect.left - transform.x) / transform.zoom,
          flowY: (payload.clientY - rect.top - transform.y) / transform.zoom,
          sourceNodeId: node.id,
          sourceHandle: payload.handleId,
        })
      },
    },
    selected: props.selectedNodeIds.includes(node.id),
  }
}

/** 将工作流定义转换为 Vue Flow 节点模型。 */
function buildNodes(): FlowNode[] {
  return props.definition.nodes.map(createFlowNode)
}

/** 将工作流定义转换为 Vue Flow 边模型。 */
function buildEdges(): FlowEdge[] {
  return props.definition.edges.map((edge) => {
    const registration = getEdgeRegistration(edge.type)
    return {
      id: edge.id,
      source: edge.source,
      target: edge.target,
      sourceHandle: edge.sourceHandle,
      targetHandle: edge.targetHandle,
      type: 'insertable',
      label: edge.label,
      animated: registration.animated,
      style: registration.style,
      labelShowBg: true,
      labelStyle: { fill: '#6E7687', fontSize: 12, fontFamily: 'var(--font-mono)' },
      labelBgStyle: { fill: '#FBFAFF', stroke: '#DAD5FF' },
      labelBgPadding: [5, 3],
      labelBgBorderRadius: 4,
      markerEnd: registration.markerEnd ? { type: 'arrowclosed', color: '#8F87D8' } : undefined,
      data: {
        onInsert: (anchor: PickerAnchor) => emit('open-palette', anchor),
      },
    }
  })
}

/** 仅在节点增删时重建节点集合，避免配置输入触发全画布重绘。 */
function syncNodeStructure() {
  const existing = new Map(nodes.value.map((node) => [String(node.id), node]))
  const next = props.definition.nodes.map(
    (node) => existing.get(node.id) ?? createFlowNode(node),
  )
  const changed =
    next.length !== nodes.value.length ||
    next.some((node, index) => node !== nodes.value[index])
  if (changed) flowSetNodes(next)
}

/** 撤销、重做或外部定位后，只更新发生位移的节点。 */
function syncNodePositions() {
  const byId = new Map(nodes.value.map((node) => [String(node.id), node]))
  for (const node of props.definition.nodes) {
    const flowNode = byId.get(node.id)
    if (!flowNode) continue
    if (flowNode.position.x === node.x && flowNode.position.y === node.y) continue
    flowNode.position = { x: node.x, y: node.y }
    flowUpdateNode(node.id, { position: { x: node.x, y: node.y } })
  }
}

/** 同步选中态，不重建节点组件。 */
function syncSelection() {
  const selected = new Set(props.selectedNodeIds)
  for (const node of nodes.value) {
    const nextSelected = selected.has(String(node.id))
    if (node.selected === nextSelected) continue
    node.selected = nextSelected
    flowUpdateNode(String(node.id), { selected: nextSelected })
  }
}

/** 同步运行状态与校验状态到节点数据。 */
function syncNodeDecorations() {
  const byId = new Map(nodes.value.map((node) => [String(node.id), node]))
  for (const node of props.definition.nodes) {
    const runStatus = props.runStatuses?.[node.id] ?? 'pending'
    const hasError = Boolean(
      props.validationErrors?.some((error) => error.nodeId === node.id),
    )
    const flowNode = byId.get(node.id)
    if (flowNode?.data) {
      flowNode.data.runStatus = runStatus
      flowNode.data.hasError = hasError
    }
    flowUpdateNodeData(node.id, { runStatus, hasError })
  }
}

watch(
  () => props.definition,
  () => {
    flowSetNodes(buildNodes())
    flowSetEdges(buildEdges())
  },
)

watch(
  () => props.definition.nodes.map((node) => node.id).join('|'),
  syncNodeStructure,
)

watch(
  () => props.definition.nodes.map((node) => `${node.id}:${node.x}:${node.y}`).join('|'),
  syncNodePositions,
)

watch(
  () =>
    props.definition.edges
      .map(
        (edge) =>
          `${edge.id}:${edge.source}:${edge.target}:${edge.sourceHandle ?? ''}:${edge.targetHandle ?? ''}:${edge.label ?? ''}:${edge.type}`,
      )
      .join('|'),
  () => {
    flowSetEdges(buildEdges())
  },
)

watch(
  () => props.selectedNodeIds.join('|'),
  syncSelection,
)

watch(
  () => JSON.stringify(props.runStatuses ?? {}),
  syncNodeDecorations,
)

watch(
  () => props.validationErrors,
  syncNodeDecorations,
  { deep: true },
)

/**
 * 处理节点点击并抬升选中事件。
 * @param payload Vue Flow 节点事件载荷
 */
function onNodeClick(payload: { node: FlowNode }) {
  emit('node-select', payload.node)
}

/**
 * 将画布多选结果同步给设计器。
 * @param payload Vue Flow 选择事件载荷。
 */
function onSelectionChange(payload: { nodes: FlowNode[]; edges: FlowEdge[] }) {
  emit('selection-change', payload.nodes)
  emit(
    'edge-selection-change',
    payload.edges.map((edge) => String(edge.id)),
  )
}

/**
 * 校验端口后提交连线创建。
 * @param connection Vue Flow 连线结果
 */
function onConnect(connection: Connection) {
  const sourceNode = props.definition.nodes.find((item) => item.id === connection.source)
  const source = getNodeRegistration(sourceNode?.type ?? '')?.manifest
  const target = getNodeRegistration(
    props.definition.nodes.find((item) => item.id === connection.target)?.type ?? '',
  )?.manifest
  if (!source || !sourceNode || !target) return
  if (
    !getNodeOutputHandles(source, sourceNode.config).some(
      (handle) => handle.id === connection.sourceHandle,
    ) ||
    !target.inputs.some((handle) => handle.id === connection.targetHandle)
  ) {
    return
  }
  emit('connect', {
    source: connection.source,
    target: connection.target,
    sourceHandle: connection.sourceHandle ?? undefined,
    targetHandle: connection.targetHandle ?? undefined,
  })
}

/**
 * 记录拖动前的节点位置，供撤销栈生成移动命令。
 * @param payload Vue Flow 节点拖动开始载荷
 */
function onDragStart(payload: { node: FlowNode; nodes: FlowNode[] }) {
  const targets = payload.nodes?.length ? payload.nodes : [payload.node]
  dragStartPositions.value = new Map(
    targets.map((node) => [
      String(node.id),
      { id: String(node.id), x: node.position.x, y: node.position.y },
    ]),
  )
}

/**
 * 提交一次节点移动命令。
 * @param payload Vue Flow 节点拖动结束载荷
 */
function onDragStop(payload: { node: FlowNode; nodes: FlowNode[] }) {
  const targets = payload.nodes?.length ? payload.nodes : [payload.node]
  const before = targets
    .map((node) => dragStartPositions.value.get(String(node.id)))
    .filter(Boolean) as Array<{ id: string; x: number; y: number }>
  const after = targets.map((node) => ({
    id: String(node.id),
    x: node.position.x,
    y: node.position.y,
  }))
  if (before.some((position, index) => position.x !== after[index]?.x || position.y !== after[index]?.y)) {
    emit('update:nodes', after)
  }
}

/**
 * 将外部节点拖入画布并换算为流坐标。
 * @param event 浏览器拖放事件
 */
function onDrop(event: DragEvent) {
  const type = event.dataTransfer?.getData('application/reflow-node')
  if (!type || !wrapper.value) return
  const overrides = readDropOverrides(event)
  const rect = wrapper.value.getBoundingClientRect()
  const transform = viewport.value
  const x = (event.clientX - rect.left - transform.x) / transform.zoom
  const y = (event.clientY - rect.top - transform.y) / transform.zoom
  emit('drop-node', type, x, y, overrides)
}

/**
 * 读取拖拽条目附带的节点标题与默认配置。
 * @param event 浏览器拖放事件。
 * @returns 节点覆盖项；没有或格式错误时返回 undefined。
 */
function readDropOverrides(event: DragEvent): NodeAddOverrides | undefined {
  const raw = event.dataTransfer?.getData('application/reflow-node-options')
  if (!raw) return
  try {
    const parsed = JSON.parse(raw) as NodeAddOverrides
    return parsed && typeof parsed === 'object' ? parsed : undefined
  } catch {
    return
  }
}

/**
 * 返回画布可视区域中心的流坐标。
 * @returns 流坐标。
 */
function getCenterFlowPosition() {
  const rect = wrapper.value?.getBoundingClientRect()
  if (!rect) return { x: 0, y: 0 }
  const { x, y, zoom } = viewport.value
  return {
    x: (rect.width / 2 - x) / zoom,
    y: (rect.height / 2 - y) / zoom,
  }
}

/**
 * 以工具栏按钮为锚点打开节点选择浮层。
 * @param event 点击事件。
 */
function openPickerFromToolbar(event: MouseEvent) {
  const rect = (event.currentTarget as HTMLElement).getBoundingClientRect()
  const center = getCenterFlowPosition()
  emit('open-palette', {
    clientX: rect.left,
    clientY: rect.bottom + 6,
    flowX: center.x,
    flowY: center.y,
  })
}

/**
 * 返回缩略图节点颜色。
 * @param node Vue Flow 节点
 * @returns 注册表声明的节点颜色
 */
function minimapColor(node: FlowNode) {
  return (node.data?.color as string | undefined) ?? '#C6CBD4'
}

/** 清空画布中的节点与连线选中态。 */
function clearSelection() {
  flowResetSelectedElements()
}

defineExpose({
  fitView,
  zoomIn,
  zoomOut,
  focusNode,
  revealNode,
  getCenterFlowPosition,
  clearSelection,
})
</script>

<style scoped>
.flow-canvas {
  position: relative;
  width: 100%;
  height: 100%;
  overflow: hidden;
  background: var(--canvas);
}

.vue-flow {
  background: var(--canvas);
}

.canvas-toolbar {
  display: flex;
  height: 42px;
  align-items: center;
  gap: 2px;
  margin: 14px !important;
  padding: 0 5px;
  border: 1px solid var(--border);
  border-radius: 8px;
  background: rgba(255, 255, 255, 0.94);
  box-shadow: var(--shadow-sm);
  backdrop-filter: blur(10px);
}

.toolbar-separator {
  width: 1px;
  height: 20px;
  margin: 0 4px;
  background: var(--border);
}

.zoom-value {
  width: 38px;
  color: var(--ink-2);
  font-family: var(--font-mono);
  font-size: 12px;
  text-align: center;
}

.tool-btn {
  display: inline-flex;
  height: 30px;
  align-items: center;
  gap: 5px;
  padding: 0 9px;
  border: 0;
  border-radius: 6px;
  background: var(--ink);
  color: #fff;
  font-size: 12px;
}

.canvas-help {
  margin-bottom: 12px !important;
  padding: 5px 10px;
  border: 1px solid var(--border);
  border-radius: 99px;
  background: rgba(255, 255, 255, 0.88);
  color: var(--ink-3);
  font-size: 12px;
  backdrop-filter: blur(8px);
}

.flow-minimap {
  right: 14px !important;
  bottom: 14px !important;
  width: 126px !important;
  height: 78px !important;
  overflow: hidden;
  border: 1px solid var(--border);
  border-radius: 7px;
  background: rgba(255, 255, 255, 0.9) !important;
  box-shadow: var(--shadow-sm);
}

:deep(.vue-flow__node) {
  font-family: var(--font-sans);
}

:deep(.vue-flow__node-output),
:deep(.vue-flow__node-input),
:deep(.vue-flow__node-default),
:deep(.vue-flow__node-group) {
  width: auto;
  height: auto;
  padding: 0;
  border: 0;
  border-radius: 0;
  background: transparent;
  color: inherit;
  font-size: inherit;
  text-align: left;
}

:deep(.vue-flow__node-output.selectable:hover),
:deep(.vue-flow__node-output.selectable.selected),
:deep(.vue-flow__node-input.selectable:hover),
:deep(.vue-flow__node-input.selectable.selected),
:deep(.vue-flow__node-default.selectable:hover),
:deep(.vue-flow__node-default.selectable.selected),
:deep(.vue-flow__node-group.selectable:hover),
:deep(.vue-flow__node-group.selectable.selected) {
  box-shadow: none;
}

:deep(.vue-flow__edge-path) {
  stroke: #b8bfcd;
  stroke-width: 1.4;
}

:deep(.vue-flow__edge.selected .vue-flow__edge-path) {
  stroke: var(--primary);
  stroke-width: 2;
}

:deep(.vue-flow__edgelabel-renderer) {
  z-index: 1001;
}

:deep(.vue-flow__attribution) {
  display: none;
}
</style>
