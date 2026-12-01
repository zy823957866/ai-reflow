<template>
  <article
    class="group flex h-full min-h-[176px] cursor-pointer flex-col overflow-hidden rounded-[8px] border border-line bg-surface p-4 transition-[border-color,box-shadow,transform] hover:-translate-y-0.5 hover:border-primary/35 hover:shadow-sm"
    tabindex="0"
    role="button"
    @click="$emit('detail', entry)"
    @keydown.enter="$emit('detail', entry)"
  >
    <div class="flex items-start gap-3">
      <span
        class="flex h-11 w-11 shrink-0 items-center justify-center rounded-[8px]"
        :style="iconStyle"
      >
        <component :is="categoryIcon" :size="20" />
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
            :class="categoryChipClass"
          >
            {{ entry.categoryLabel || '其他' }}
          </span>
          <span class="truncate font-mono text-[10px] text-subtle">
            {{ entry.source }}
          </span>
        </div>
      </div>
    </div>

    <p class="mb-0 mt-3 line-clamp-2 min-h-[38px] text-[12px] leading-[1.6] text-muted">
      {{ entry.summary || `来自 ${entry.source} 的网页技能，点击查看详情。` }}
    </p>

    <div class="mt-auto flex items-center justify-between gap-2 pt-3">
      <span class="inline-flex items-center gap-1 text-[10px] text-subtle">
        <Globe :size="11" />
        skills.sh
      </span>
      <span class="inline-flex shrink-0 items-center gap-1 text-[11px] tabular-nums text-subtle">
        <Download :size="12" />
        {{ compactNumber(entry.installs) }}
      </span>
    </div>
  </article>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import {
  BadgeCheck,
  Braces,
  Database,
  Download,
  FlaskConical,
  Globe,
  Megaphone,
  Palette,
  Smartphone,
  Sparkles,
  Workflow,
} from 'lucide-vue-next'
import type { WebSkillDto } from '../api'
import { compactNumber } from '../utils'

const props = defineProps<{
  entry: WebSkillDto
}>()

defineEmits<{
  detail: [entry: WebSkillDto]
}>()

const categoryIcon = computed(() => {
  const icons = {
    design: Palette,
    react: Braces,
    nextjs: Braces,
    mobile: Smartphone,
    'agent-workflows': Workflow,
    databases: Database,
    testing: FlaskConical,
    marketing: Megaphone,
  }
  return icons[props.entry.category as keyof typeof icons] ?? Sparkles
})

const iconStyle = computed(() => {
  const palette = {
    design: { color: 'var(--primary)', background: 'var(--primary-soft)' },
    react: { color: 'var(--info)', background: 'var(--info-soft)' },
    nextjs: { color: 'var(--ink)', background: 'var(--surface-3)' },
    mobile: { color: 'var(--success)', background: 'var(--success-soft)' },
    'agent-workflows': {
      color: 'var(--warning)',
      background: 'var(--warning-soft)',
    },
    databases: { color: 'var(--info)', background: 'var(--info-soft)' },
    testing: { color: 'var(--success)', background: 'var(--success-soft)' },
    marketing: { color: 'var(--danger)', background: 'var(--danger-soft)' },
  }
  return palette[props.entry.category as keyof typeof palette] ?? palette.design
})

const categoryChipClass = computed(() => {
  if (props.entry.category === 'design') return 'bg-primary-soft text-primary'
  if (['react', 'databases'].includes(props.entry.category)) {
    return 'bg-info-soft text-info'
  }
  if (['mobile', 'testing'].includes(props.entry.category)) {
    return 'bg-success-soft text-success'
  }
  if (props.entry.category === 'agent-workflows') {
    return 'bg-warning-soft text-warning'
  }
  if (props.entry.category === 'marketing') {
    return 'bg-danger-soft text-danger'
  }
  return 'bg-[var(--surface-3)] text-subtle'
})
</script>
