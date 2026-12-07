<template>
  <Drawer v-model:open="open" direction="right" :should-scale-background="false">
    <DrawerContent class="w-[min(620px,100vw)] gap-0 p-0">
      <header class="flex min-h-[72px] shrink-0 items-center justify-between gap-4 border-b border-line px-5">
        <div class="min-w-0">
          <DrawerTitle class="m-0 text-[17px] font-700 text-ink">运行详情</DrawerTitle>
          <DrawerDescription class="mb-0 mt-1 truncate font-mono text-[12px] text-subtle">
            {{ run?.id ?? '-' }}
          </DrawerDescription>
        </div>
        <DrawerClose as-child>
          <Button variant="ghost" size="icon-sm" class="h-8 w-8" title="关闭详情">
            <X :size="16" />
          </Button>
        </DrawerClose>
      </header>

      <div v-if="run" class="min-h-0 flex-1 overflow-y-auto px-5 py-5">
        <section class="grid grid-cols-2 gap-px overflow-hidden border border-line rounded-8px bg-line">
          <div class="flex min-h-[68px] flex-col justify-center gap-1.5 bg-surface px-3.5 py-3">
            <span class="text-[12px] text-subtle">状态</span>
            <StatusBadge :status="run.status" />
          </div>
          <div class="flex min-h-[68px] flex-col justify-center gap-1.5 bg-surface px-3.5 py-3">
            <span class="text-[12px] text-subtle">执行人</span>
            <strong class="truncate text-[13px] font-600 text-ink">{{ actorLabel }}</strong>
          </div>
          <div class="flex min-h-[68px] flex-col justify-center gap-1.5 bg-surface px-3.5 py-3">
            <span class="text-[12px] text-subtle">开始时间</span>
            <strong class="font-mono text-[12px] font-500 text-muted">{{ formatDateTime(run.createdAt) }}</strong>
          </div>
          <div class="flex min-h-[68px] flex-col justify-center gap-1.5 bg-surface px-3.5 py-3">
            <span class="text-[12px] text-subtle">运行时间</span>
            <strong class="text-[12px] font-500 text-muted">{{ durationLabel }}</strong>
          </div>
          <div class="flex min-h-[68px] flex-col justify-center gap-1.5 bg-surface px-3.5 py-3">
            <span class="text-[12px] text-subtle">Token 数</span>
            <strong class="font-mono text-[13px] font-600 text-ink">{{ tokenLabel }}</strong>
          </div>
          <div class="flex min-h-[68px] flex-col justify-center gap-1.5 bg-surface px-3.5 py-3">
            <span class="text-[12px] text-subtle">触发方式</span>
            <strong class="text-[12px] font-500 text-muted">{{ triggerLabel }}</strong>
          </div>
        </section>

        <section
          v-if="failure"
          class="mt-4 rounded-8px border border-[#efbfc1] bg-danger-soft px-3.5 py-3 text-danger"
        >
          <div class="flex min-w-0 items-center gap-2">
            <CircleAlert :size="15" class="shrink-0" />
            <strong class="text-[12px] font-650">失败原因</strong>
            <code class="ml-auto shrink-0 rounded-[4px] bg-white/60 px-1.5 py-0.5 font-mono text-[11px]">
              {{ failure.code }}
            </code>
          </div>
          <p class="mb-0 mt-2 break-words text-[12px] leading-[1.6]">
            {{ failure.message }}
          </p>
          <p v-if="failure.nodeId" class="mb-0 mt-1.5 break-all text-[11px] leading-[1.5] text-[#9c4045]">
            节点：{{ failure.nodeTitle ? `${failure.nodeTitle} · ` : '' }}{{ failure.nodeId }}
          </p>
        </section>

        <section class="mt-4 overflow-hidden border border-line rounded-8px">
          <div class="flex min-h-10 items-center justify-between border-b border-line bg-surface-2 px-3">
            <strong class="text-[12px] font-600 text-muted">输入参数</strong>
            <Button variant="link" size="xs" class="h-7 px-1 text-[12px]" @click="copyPayload(run.input)">
              <Copy :size="12" />
              复制 JSON
            </Button>
          </div>
          <pre class="m-0 max-h-[260px] overflow-auto bg-[var(--code-bg)] p-3 font-mono text-[12px] leading-[1.65] text-[#d8dbe5]">{{ pretty(run.input) }}</pre>
        </section>

        <section class="mt-4 overflow-hidden border border-line rounded-8px">
          <div class="flex min-h-10 items-center justify-between border-b border-line bg-surface-2 px-3">
            <strong class="text-[12px] font-600 text-muted">输出参数</strong>
            <Button v-if="run.output" variant="link" size="xs" class="h-7 px-1 text-[12px]" @click="copyPayload(run.output)">
              <Copy :size="12" />
              复制 JSON
            </Button>
          </div>
          <pre v-if="run.output" class="m-0 max-h-[260px] overflow-auto bg-[var(--code-bg)] p-3 font-mono text-[12px] leading-[1.65] text-[#d8dbe5]">{{ pretty(run.output) }}</pre>
          <div v-else class="flex min-h-[110px] flex-col items-center justify-center gap-2 text-[12px] text-subtle">
            <Clock3 :size="18" />
            <span>该运行尚未产生输出参数。</span>
          </div>
        </section>
      </div>

      <div v-else class="flex min-h-[260px] items-center justify-center text-[12px] text-subtle">
        请选择一条运行日志。
      </div>
    </DrawerContent>
  </Drawer>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import {
  Button,
  Drawer,
  DrawerClose,
  DrawerContent,
  DrawerDescription,
  DrawerTitle,
} from '@ai-reflow/ui'
import { CircleAlert, Clock3, Copy, X } from 'lucide-vue-next'
import StatusBadge from '@/components/StatusBadge.vue'
import { formatDateTime, formatDuration } from '@/shared/format'
import type { RunRecord } from '@/shared/types'
import { runActorLabel, runFailureSummary, runTokenCount } from './utils'

const props = defineProps<{
  run?: RunRecord
  currentUserName?: string
}>()

const open = defineModel<boolean>('open', { default: false })

const actorLabel = computed(() =>
  props.run ? runActorLabel(props.run, props.currentUserName) : '系统',
)
const tokenLabel = computed(() => {
  const count = props.run ? runTokenCount(props.run) : undefined
  return count === undefined ? '-' : count.toLocaleString('zh-CN')
})
const failure = computed(() =>
  props.run ? runFailureSummary(props.run) : undefined,
)
const durationLabel = computed(() => {
  const run = props.run
  if (!run) return '-'
  if (run.status === 'queued') return '排队中'
  if (run.status === 'pending') return '待执行'
  if (run.status === 'running') return '运行中'
  if (run.status === 'waiting') return '等待中'
  return formatDuration(run.durationMs)
})
const triggerLabel = computed(() => {
  const trigger = props.run?.trigger
  if (!trigger) return '-'
  return {
    manual_preview: '草稿预览',
    manual_trial: '手动试运行',
    api: 'API',
    mcp: 'MCP',
    webhook: 'Webhook',
    schedule: '定时',
    event: '事件',
    replay: '重放',
  }[trigger]
})

/**
 * 将参数对象格式化为只读 JSON。
 *
 * @param value 参数值。
 * @returns 两空格缩进 JSON。
 */
function pretty(value: unknown) {
  return JSON.stringify(value ?? {}, null, 2)
}

/**
 * 复制细节参数到系统剪贴板。
 *
 * @param value 参数值。
 */
function copyPayload(value: unknown) {
  void navigator.clipboard?.writeText(pretty(value))
}
</script>
