<template>
  <article
    class="flex h-full min-h-[238px] cursor-pointer flex-col overflow-hidden rounded-[8px] border border-line bg-surface transition-colors hover:border-primary/35"
    @click="$emit('detail', entry)"
  >
    <div class="flex items-start gap-3 p-4 pb-3">
      <span
        class="flex h-12 w-12 shrink-0 items-center justify-center rounded-[8px]"
        :style="iconStyle"
      >
        <component :is="pluginIcon(entry.icon)" :size="23" />
      </span>
      <div class="min-w-0 flex-1">
        <div class="flex min-w-0 items-center gap-1.5">
          <h2 class="m-0 truncate text-[15px] font-700 text-ink">{{ entry.name }}</h2>
          <span
            v-if="entry.verified"
            class="flex shrink-0 items-center gap-0.5 rounded-[4px] bg-primary-soft px-1.5 py-0.5 text-[10px] text-primary"
          >
            <BadgeCheck :size="11" />
            官方
          </span>
        </div>
        <p class="mb-0 mt-1 truncate text-[11px] text-subtle">{{ entry.publisher }}</p>
      </div>
    </div>

    <div class="flex flex-1 flex-col px-4 pb-3">
      <p class="mb-0 line-clamp-2 min-h-[38px] text-[12px] leading-[1.6] text-muted">
        {{ entry.summary }}
      </p>
      <div class="mt-3 flex flex-wrap items-center gap-1.5">
        <span class="rounded-[4px] bg-primary-soft px-1.5 py-0.5 text-[11px] text-primary">
          {{ pluginCategory(entry) }}
        </span>
        <span class="rounded-[4px] border border-line bg-surface px-1.5 py-0.5 text-[11px] text-subtle">
          {{ pluginKindLabel(entry.kind) }}
        </span>
        <span
          class="rounded-[4px] px-1.5 py-0.5 text-[11px] font-600"
          :class="status.className"
        >
          {{ status.label }}
        </span>
      </div>
    </div>

    <div class="flex items-center justify-between gap-2 border-t border-line px-4 py-2.5">
      <div class="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1 text-[10px] text-subtle">
        <span class="flex items-center gap-1">
          <Layers :size="11" />
          {{ entry.methods.length }} 个方法
        </span>
        <span class="flex items-center gap-1">
          <CalendarDays :size="11" />
          {{ formatPluginDate(entry.updatedAt) }}
        </span>
      </div>

      <div class="flex shrink-0 items-center gap-1" @click.stop>
        <Button
          v-if="!install"
          variant="outline"
          size="xs"
          class="h-7 px-2 text-[11px]"
          :disabled="activating"
          @click="$emit('activate', entry)"
        >
          <LoaderCircle v-if="activating" :size="12" class="animate-spin" />
          <Power v-else :size="12" />
          {{ activating ? '启用中' : '启用' }}
        </Button>
        <Button
          v-else
          variant="outline"
          size="xs"
          class="h-7 px-2 text-[11px]"
          @click="$emit('toggle', install.installId, !install.enabled)"
        >
          <PowerOff v-if="install.enabled" :size="12" />
          <Power v-else :size="12" />
          {{ install.enabled ? '禁用' : '启用' }}
        </Button>
        <Button
          v-if="install"
          variant="ghost"
          size="xs"
          class="h-7 px-2 text-[11px] text-danger hover:bg-danger-soft hover:text-danger"
          @click="$emit('uninstall', install)"
        >
          <Trash2 :size="12" />
          删除
        </Button>
        <Button
          variant="ghost"
          size="icon-sm"
          class="!h-7 !w-7 text-subtle"
          title="查看详情"
          aria-label="查看详情"
          @click="$emit('detail', entry)"
        >
          <ArrowUpRight :size="13" />
        </Button>
      </div>
    </div>
  </article>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { Button } from '@ai-reflow/ui'
import {
  ArrowUpRight,
  BadgeCheck,
  BookOpen,
  CalendarClock,
  CalendarDays,
  Cloud,
  Code2,
  Contact,
  Database,
  File,
  Globe,
  Layers,
  LoaderCircle,
  MessageSquare,
  Plug,
  Power,
  PowerOff,
  Shield,
  Sparkles,
  Ticket,
  Trash2,
} from 'lucide-vue-next'
import type {
  PluginEntry,
  PluginInstall,
} from '../types'
import {
  formatPluginDate,
  pluginCategory,
  pluginEntryStatus,
  pluginKindLabel,
} from '../utils'

const props = defineProps<{
  entry: PluginEntry
  install?: PluginInstall
  activating?: boolean
}>()

defineEmits<{
  activate: [entry: PluginEntry]
  toggle: [installId: string, enabled: boolean]
  detail: [entry: PluginEntry]
  uninstall: [install: PluginInstall]
}>()

const status = computed(() => pluginEntryStatus(props.entry, props.install))
const iconStyle = computed(() => {
  const palette = {
    violet: ['var(--primary)', 'var(--primary-soft)'],
    rose: ['var(--danger)', 'var(--danger-soft)'],
    mint: ['var(--success)', 'var(--success-soft)'],
    amber: ['var(--warning)', 'var(--warning-soft)'],
    sky: ['var(--info)', 'var(--info-soft)'],
  } as const
  const [color, background] =
    palette[props.entry.accent as keyof typeof palette] ?? palette.sky
  return { color, background }
})

/**
 * 按 registry icon 字段返回 Lucide 图标。
 *
 * @param icon registry icon 名称。
 * @returns 图标组件。
 */
function pluginIcon(icon: string) {
  const icons = {
    contact: Contact,
    database: Database,
    globe: Globe,
    sparkles: Sparkles,
    clock: CalendarClock,
    file: File,
    message: MessageSquare,
    ticket: Ticket,
    shield: Shield,
    cloud: Cloud,
    code: Code2,
    book: BookOpen,
    plug: Plug,
  }
  return icons[icon as keyof typeof icons] ?? Plug
}
</script>
