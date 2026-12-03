<template>
  <div
    v-if="items.length"
    class="mb-2 border border-line rounded-[7px] bg-[var(--surface-2)]"
  >
    <Button
      variant="unstyled"
      type="button"
      class="flex w-full items-center gap-1.5 border-0 bg-transparent px-2.5 py-2 text-left text-[12px] text-muted"
      @click="toolsOpen = !toolsOpen"
    >
      <ChevronDown
        :size="13"
        class="transition-transform"
        :class="toolsOpen ? '' : '-rotate-90'"
      />
      <Wrench :size="12" />
      工具步骤
      <span class="rounded-[3px] bg-surface-3 px-1.5 py-px text-[12px] text-subtle">
        {{ items.length }}
      </span>
    </Button>
    <div v-show="toolsOpen" class="border-t border-line px-2.5 py-1.5">
      <div
        v-for="tool in items"
        :key="tool.id"
        class="border-b border-dashed border-line last:border-b-0"
      >
        <Button
          variant="unstyled"
          type="button"
          class="flex min-h-7 w-full items-center gap-2 border-0 bg-transparent px-0 text-left text-[12px]"
          :aria-expanded="expandedTools.has(tool.id)"
          :aria-controls="`tool-detail-${tool.id}`"
          @click="toggleTool(tool.id)"
        >
          <span
            class="h-1.5 w-1.5 shrink-0 rounded-full"
            :class="tool.status === 'running'
              ? 'animate-pulse bg-warning'
              : tool.status === 'succeeded'
                ? 'bg-success'
                : 'bg-danger'"
          />
          <span class="min-w-0 flex-1 truncate font-mono text-muted">{{ tool.name }}</span>
          <span class="max-w-[46%] truncate text-subtle">{{ tool.summary }}</span>
          <ChevronRight
            :size="12"
            class="shrink-0 text-subtle transition-transform"
            :class="expandedTools.has(tool.id) ? 'rotate-90' : ''"
          />
        </Button>
        <div
          v-if="expandedTools.has(tool.id)"
          :id="`tool-detail-${tool.id}`"
          class="space-y-1.5 pb-2 pl-3.5 pr-1"
        >
          <div v-if="tool.detail?.command">
            <p class="mb-0.5 text-[11px] text-subtle">命令</p>
            <pre class="m-0 max-h-32 overflow-auto whitespace-pre-wrap break-words rounded-[4px] bg-[var(--surface-1)] px-2 py-1.5 font-mono text-[11px] leading-[1.5] text-muted">{{ tool.detail.command }}</pre>
          </div>
          <div v-if="tool.detail?.stdin">
            <p class="mb-0.5 text-[11px] text-subtle">标准输入</p>
            <pre class="m-0 max-h-48 overflow-auto whitespace-pre-wrap break-words rounded-[4px] bg-[var(--surface-1)] px-2 py-1.5 font-mono text-[11px] leading-[1.5] text-muted">{{ tool.detail.stdin }}</pre>
          </div>
          <div v-if="tool.detail?.output">
            <p class="mb-0.5 text-[11px] text-subtle">输出</p>
            <pre class="m-0 max-h-60 overflow-auto whitespace-pre-wrap break-words rounded-[4px] bg-[var(--surface-1)] px-2 py-1.5 font-mono text-[11px] leading-[1.5] text-muted">{{ tool.detail.output }}</pre>
          </div>
          <div v-if="tool.detail?.errorMessage">
            <p class="mb-0.5 text-[11px] text-subtle">错误</p>
            <p class="mb-0 break-all text-[11px] text-danger">
              <span v-if="tool.detail.errorCode" class="font-mono">{{ tool.detail.errorCode }}：</span>
              {{ tool.detail.errorMessage }}
            </p>
          </div>
          <div class="flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-subtle">
            <span v-if="tool.detail?.exitCode !== undefined">退出码 {{ tool.detail.exitCode }}</span>
            <span v-if="tool.detail?.durationMs !== undefined">耗时 {{ formatToolDuration(tool.detail.durationMs) }}</span>
            <span v-if="tool.detail?.startedAt">{{ formatToolTime(tool.detail.startedAt) }} 开始</span>
            <span v-if="tool.detail?.finishedAt">{{ formatToolTime(tool.detail.finishedAt) }} 结束</span>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { nextTick, ref } from 'vue'
import { Button } from '@ai-reflow/ui'
import {
  ChevronDown,
  ChevronRight,
  Wrench,
} from 'lucide-vue-next'
import type { ToolTimelineItem } from '../types'

defineProps<{
  items: ToolTimelineItem[]
}>()

const toolsOpen = ref(true)
const expandedTools = ref<Set<string>>(new Set())

async function toggleTool(id: string) {
  const next = new Set(expandedTools.value)
  const opening = !next.has(id)
  if (opening) next.add(id)
  else next.delete(id)
  expandedTools.value = next
  if (opening) {
    await nextTick()
    document
      .getElementById(`tool-detail-${id}`)
      ?.scrollIntoView({ block: 'center' })
  }
}

function formatToolDuration(value: number) {
  if (value < 1000) return `${value} ms`
  return `${(value / 1000).toFixed(1)} s`
}

function formatToolTime(value: string) {
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return value
  return date.toLocaleTimeString('zh-CN', { hour12: false })
}
</script>
