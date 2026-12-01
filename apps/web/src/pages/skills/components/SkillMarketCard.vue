<template>
  <article
    class="group flex h-full min-h-[176px] cursor-pointer flex-col overflow-hidden rounded-[8px] border border-line bg-surface p-4 transition-[border-color,box-shadow] hover:border-primary/35 hover:shadow-sm"
    tabindex="0"
    role="button"
    @click="$emit('detail', entry)"
    @keydown.enter="$emit('detail', entry)"
  >
    <div class="flex items-start gap-3">
      <span
        class="flex h-11 w-11 shrink-0 items-center justify-center rounded-[8px]"
        :style="typeStyle"
      >
        <component :is="typeIcon" :size="20" />
      </span>
      <div class="min-w-0 flex-1">
        <div class="flex min-w-0 items-center gap-1.5">
          <h2 class="m-0 truncate text-[14px] font-700 text-ink">
            {{ entry.name }}
          </h2>
          <span
            v-if="entry.official"
            class="flex shrink-0 items-center gap-0.5 rounded-[4px] bg-primary-soft px-1.5 py-0.5 text-[10px] text-primary"
          >
            <BadgeCheck :size="10" />
            官方
          </span>
        </div>
        <div class="mt-1.5 flex min-w-0 items-center gap-1.5">
          <span
            class="shrink-0 rounded-[4px] px-1.5 py-0.5 text-[10px] font-600"
            :class="typeChipClass"
          >
            {{ typeMeta.label }}
          </span>
          <span class="truncate font-mono text-[10px] text-subtle">
            {{ skillSourceLabel(entry.source) }}
          </span>
        </div>
      </div>
    </div>

    <p class="mb-0 mt-3 line-clamp-2 min-h-[38px] text-[12px] leading-[1.6] text-muted">
      {{ entry.summary || '暂无说明' }}
    </p>

    <div class="mt-auto flex items-center justify-between gap-2 pt-3">
      <div class="flex min-w-0 flex-wrap items-center gap-1.5">
        <span
          class="rounded-[4px] px-1.5 py-0.5 text-[10px]"
          :class="skillAuditTone(entry.audit.status)"
        >
          {{ skillAuditLabel(entry.audit.status) }}
        </span>
        <span class="font-mono text-[10px] text-subtle">
          v{{ entry.version }}
        </span>
        <span
          v-if="entry.installed"
          class="rounded-[4px] bg-success-soft px-1.5 py-0.5 text-[10px] text-success"
        >
          已安装
        </span>
      </div>
      <div class="flex shrink-0 items-center gap-1">
        <span class="inline-flex items-center gap-1 text-[11px] tabular-nums text-subtle">
          <Download :size="12" />
          {{ compactNumber(entry.installCount) }}
        </span>
        <Button
          variant="unstyled"
          type="button"
          class="flex h-6 w-6 items-center justify-center rounded-[4px] text-subtle transition-colors hover:bg-danger-soft hover:text-danger"
          title="删除技能"
          aria-label="删除技能"
          @click.stop="$emit('delete', entry)"
          @keydown.stop
        >
          <Trash2 :size="13" />
        </Button>
      </div>
    </div>
  </article>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import {
  BadgeCheck,
  Braces,
  Download,
  Package,
  Sparkles,
  Trash2,
  Wrench,
} from 'lucide-vue-next'
import type { SkillEntry } from '../types'
import { Button } from '@ai-reflow/ui'
import {
  compactNumber,
  skillAuditLabel,
  skillAuditTone,
  skillSourceLabel,
  skillTypeMeta,
} from '../utils'

const props = defineProps<{
  entry: SkillEntry
}>()

defineEmits<{
  detail: [entry: SkillEntry]
  delete: [entry: SkillEntry]
}>()

const typeMeta = computed(() => skillTypeMeta(props.entry.type))
const typeIcon = computed(() => {
  if (typeMeta.value.icon === 'tool') return Wrench
  if (typeMeta.value.icon === 'code') return Braces
  if (typeMeta.value.icon === 'script') return Package
  return Sparkles
})

const typeStyle = computed(() => {
  const palette = {
    prompt: { color: 'var(--primary)', background: 'var(--primary-soft)' },
    tool: { color: 'var(--success)', background: 'var(--success-soft)' },
    code: { color: 'var(--warning)', background: 'var(--warning-soft)' },
    script: { color: 'var(--warning)', background: 'var(--warning-soft)' },
    hybrid: { color: 'var(--warning)', background: 'var(--warning-soft)' },
  }
  return palette[props.entry.type as keyof typeof palette] ?? palette.prompt
})

const typeChipClass = computed(() => {
  if (props.entry.type === 'tool') return 'bg-success-soft text-success'
  if (['code', 'script', 'hybrid'].includes(props.entry.type)) {
    return 'bg-warning-soft text-warning'
  }
  return 'bg-primary-soft text-primary'
})
</script>
