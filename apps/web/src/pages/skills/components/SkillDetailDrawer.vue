<template>
  <Dialog :open="open" @update:open="$emit('update:open', $event)">
    <DialogContent
      class="left-auto right-0 top-0 flex h-full max-h-none w-[min(620px,100vw)] translate-0 flex-col gap-0 overflow-hidden rounded-none border-y-0 border-r-0 p-0"
      :show-close="false"
    >
      <header class="flex min-h-[72px] items-center justify-between gap-4 border-b border-line px-5">
        <div class="flex min-w-0 items-center gap-3">
          <span
            class="flex h-10 w-10 shrink-0 items-center justify-center rounded-[8px]"
            :style="iconStyle"
          >
            <component :is="typeIcon" :size="19" />
          </span>
          <div class="min-w-0">
            <DialogTitle class="truncate text-[17px] font-700 text-ink">
              {{ entry?.name }}
            </DialogTitle>
            <DialogDescription class="mt-1 block truncate text-[12px] text-subtle">
              {{ entry?.publisher }} · {{ typeMeta.label }} · v{{ entry?.version }}
            </DialogDescription>
          </div>
        </div>
        <DialogClose as-child>
          <Button variant="ghost" size="icon" title="关闭技能详情" aria-label="关闭技能详情">
            <X :size="16" />
          </Button>
        </DialogClose>
      </header>

      <div v-if="entry" class="flex-1 overflow-y-auto px-5 py-4">
        <div class="flex flex-wrap items-center gap-2">
          <span class="inline-flex items-center gap-1 rounded-[5px] bg-primary-soft px-2 py-1 text-[11px] font-600 text-primary">
            <component :is="typeIcon" :size="12" />
            {{ typeMeta.label }}
          </span>
          <span class="rounded-[5px] bg-[var(--surface-3)] px-2 py-1 text-[11px] text-subtle">
            {{ skillVisibilityLabel(entry.visibility) }}
          </span>
          <span class="rounded-[5px] bg-[var(--surface-3)] px-2 py-1 font-mono text-[11px] text-subtle">
            v{{ entry.version }}
          </span>
        </div>

        <p class="mb-0 mt-4 text-[13px] leading-[1.8] text-muted">
          {{ entry.summary }}
        </p>

        <section class="mt-5 rounded-[7px] border border-line p-4">
          <div class="flex items-start gap-3">
            <span class="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-[6px] bg-primary-soft text-primary">
              <Route :size="14" />
            </span>
            <div class="min-w-0">
              <h3 class="m-0 text-[12px] font-650 text-ink">技能定位</h3>
              <p class="mb-0 mt-1.5 text-[12px] leading-[1.7] text-muted">
                {{ typeMeta.description }}
              </p>
            </div>
          </div>
        </section>

        <section class="mt-5">
          <h3 class="mb-2 text-[12px] font-650 text-ink">目录信息</h3>
          <dl class="m-0 overflow-hidden rounded-[7px] border border-line">
            <div
              v-for="item in detailRows"
              :key="item.label"
              class="grid gap-1 border-b border-line px-3 py-2.5 last:border-b-0 sm:grid-cols-[112px_minmax(0,1fr)]"
            >
              <dt class="m-0 text-[11px] text-subtle">{{ item.label }}</dt>
              <dd class="m-0 min-w-0 break-all font-mono text-[11px] text-ink">
                {{ item.value }}
              </dd>
            </div>
          </dl>
        </section>

        <section class="mt-5">
          <h3 class="mb-2 text-[12px] font-650 text-ink">接入边界</h3>
          <div class="space-y-2">
            <div
              v-for="boundary in boundaries"
              :key="boundary.title"
              class="rounded-[7px] border border-line px-3 py-3"
            >
              <div class="flex items-center gap-2">
                <component :is="boundary.icon" :size="13" class="text-subtle" />
                <strong class="text-[12px] font-600 text-ink">{{ boundary.title }}</strong>
              </div>
              <p class="mb-0 mt-1.5 pl-[21px] text-[11px] leading-[1.65] text-muted">
                {{ boundary.description }}
              </p>
            </div>
          </div>
        </section>
      </div>

      <footer class="flex flex-wrap items-center justify-between gap-2 border-t border-line bg-[var(--surface-2)] px-5 py-3">
        <span class="text-[11px] text-subtle">
          {{ statusLabel }}
        </span>
        <div class="flex items-center gap-2">
          <Button variant="outline" size="sm" class="h-8 text-[12px]" @click="copyId">
            <Copy :size="13" />
            复制标识
          </Button>
          <DialogClose as-child>
            <Button size="sm" class="h-8 text-[12px]">关闭</Button>
          </DialogClose>
        </div>
      </footer>
    </DialogContent>
  </Dialog>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import {
  Button,
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from '@ai-reflow/ui'
import {
  BrainCircuit,
  Code2,
  Copy,
  FileLock2,
  Route,
  ShieldCheck,
  Wrench,
  X,
} from 'lucide-vue-next'
import { notifyError, notifySuccess } from '@/shared/toast'
import type { SkillEntry } from '../types'
import {
  skillTypeMeta,
  skillVisibilityLabel,
} from '../utils'

const props = defineProps<{
  open: boolean
  entry?: SkillEntry
}>()

defineEmits<{
  'update:open': [open: boolean]
}>()

const typeMeta = computed(() => skillTypeMeta(props.entry?.type ?? 'prompt'))
const typeIcon = computed(() => {
  if (typeMeta.value.icon === 'tool') return Wrench
  if (typeMeta.value.icon === 'code') return Code2
  return BrainCircuit
})
const iconStyle = computed(() => {
  const palette = {
    violet: ['var(--primary)', 'var(--primary-soft)'],
    mint: ['var(--success)', 'var(--success-soft)'],
    amber: ['var(--warning)', 'var(--warning-soft)'],
  } as const
  const [color, background] = palette[typeMeta.value.accent]
  return { color, background }
})
const detailRows = computed(() => {
  if (!props.entry) return []
  return [
    { label: '技能标识', value: props.entry.id },
    { label: '发布者', value: props.entry.publisher },
    { label: '版本', value: props.entry.version },
    { label: '来源', value: skillVisibilityLabel(props.entry.visibility) },
    {
      label: '目录状态',
      value: props.entry.status === 'available'
        ? '可用'
        : props.entry.status || '未知',
    },
  ]
})
const boundaries = computed(() => {
  const requirements = props.entry?.type === 'tool'
    ? '调用前需要工作区已接入对应工具，并完成授权与凭据配置。'
    : props.entry?.type === 'code'
      ? '代码能力需要隔离运行环境、资源限额与显式授权后才能执行。'
      : '仅补充任务方法与输出约束，不直接获得外部系统操作权限。'
  return [
    {
      title: '权限来源',
      description: requirements,
      icon: ShieldCheck,
    },
    {
      title: '工具边界',
      description: '技能引用外部能力时，实际可调用范围仍由工作区安装状态与权限决定。',
      icon: Wrench,
    },
    {
      title: '数据边界',
      description: '运行数据、凭据和文件访问由调用方作用域控制，技能目录不会保存业务数据。',
      icon: FileLock2,
    },
  ]
})
const statusLabel = computed(() =>
  props.entry?.status === 'available'
    ? '目录可用 · 尚未绑定到 Agent 或工作流'
    : `状态：${props.entry?.status ?? 'unknown'}`,
)

async function copyId() {
  if (!props.entry) return
  try {
    await navigator.clipboard.writeText(props.entry.id)
    notifySuccess('已复制技能标识', props.entry.id)
  } catch {
    notifyError({
      title: '复制失败',
      description: '浏览器未授予剪贴板权限。',
    })
  }
}
</script>
