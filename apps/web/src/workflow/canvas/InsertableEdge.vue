<template>
  <g
    class="insertable-edge"
    @pointerenter="showButton"
    @pointerleave="scheduleHide"
  >
    <BaseEdge
      :id="id"
      :path="path"
      :label-x="labelX"
      :label-y="labelY"
      :label="label"
      :marker-end="markerEnd"
      :style="style"
      :label-style="labelStyle"
      :label-show-bg="labelShowBg"
      :label-bg-style="labelBgStyle"
      :label-bg-padding="labelBgPadding"
      :label-bg-border-radius="labelBgBorderRadius"
      :interaction-width="22"
    />
    <EdgeLabelRenderer>
      <button
        v-if="hovered || selected"
        type="button"
        class="edge-insert-button nodrag nopan"
        :style="buttonStyle"
        aria-label="在连线上添加节点"
        title="添加节点"
        @pointerenter="showButton"
        @pointerleave="scheduleHide"
        @pointerdown.stop
        @click.stop="openPicker"
      >
        <Plus :size="13" :stroke-width="2.4" />
      </button>
    </EdgeLabelRenderer>
  </g>
</template>

<script setup lang="ts">
import { computed, onUnmounted, ref } from 'vue'
import { BaseEdge, EdgeLabelRenderer, getBezierPath } from '@xyflow/vue'
import { Plus } from 'lucide-vue-next'

interface PickerAnchor {
  clientX: number
  clientY: number
  flowX: number
  flowY: number
  edgeId: string
}

const props = defineProps<{
  id: string
  sourceX: number
  sourceY: number
  targetX: number
  targetY: number
  sourcePosition?: Parameters<typeof getBezierPath>[0]['sourcePosition']
  targetPosition?: Parameters<typeof getBezierPath>[0]['targetPosition']
  label?: string
  selected?: boolean
  style?: Record<string, string | number>
  labelStyle?: Record<string, string | number>
  labelShowBg?: boolean
  labelBgStyle?: Record<string, string | number>
  labelBgPadding?: [number, number]
  labelBgBorderRadius?: number
  markerEnd?: string
  data?: {
    onInsert?: (anchor: PickerAnchor) => void
  }
}>()

const hovered = ref(false)
let hideTimer: number | undefined

/** 显示连线插入按钮。 */
function showButton() {
  if (hideTimer) window.clearTimeout(hideTimer)
  hideTimer = undefined
  hovered.value = true
}

/** 延迟隐藏按钮，给指针移动到浮层按钮留出时间。 */
function scheduleHide() {
  if (hideTimer) window.clearTimeout(hideTimer)
  hideTimer = window.setTimeout(() => {
    hovered.value = false
    hideTimer = undefined
  }, 180)
}

onUnmounted(() => {
  if (hideTimer) window.clearTimeout(hideTimer)
})

const bezier = computed(() =>
  getBezierPath({
    sourceX: props.sourceX,
    sourceY: props.sourceY,
    sourcePosition: props.sourcePosition,
    targetX: props.targetX,
    targetY: props.targetY,
    targetPosition: props.targetPosition,
  }),
)
const path = computed(() => bezier.value[0])
const labelX = computed(() => bezier.value[1])
const labelY = computed(() => bezier.value[2])

const buttonStyle = computed(() => ({
  transform: `translate(-50%, -50%) translate(${labelX.value}px, ${labelY.value}px) translateX(${props.label ? -26 : 0}px)`,
}))

/**
 * 将连线中点作为节点选择器的锚点。
 * @param event 点击事件。
 */
function openPicker(event: MouseEvent) {
  const rect = (event.currentTarget as HTMLElement).getBoundingClientRect()
  props.data?.onInsert?.({
    clientX: rect.left + rect.width / 2,
    clientY: rect.bottom + 8,
    flowX: labelX.value,
    flowY: labelY.value,
    edgeId: props.id,
  })
}
</script>

<style scoped>
.edge-insert-button {
  position: absolute;
  display: inline-flex;
  width: 22px;
  height: 22px;
  align-items: center;
  justify-content: center;
  border: 1px solid color-mix(in srgb, var(--primary), white 24%);
  border-radius: 999px;
  background: var(--primary);
  color: #fff;
  box-shadow: 0 3px 9px rgba(91, 77, 240, 0.26);
  cursor: pointer;
  pointer-events: all;
  transition: transform 0.14s ease, background-color 0.14s ease;
}

.edge-insert-button:hover {
  background: color-mix(in srgb, var(--primary), black 8%);
}
</style>
