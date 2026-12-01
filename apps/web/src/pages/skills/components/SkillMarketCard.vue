<template>
  <article
    class="flex h-full min-h-[224px] cursor-pointer flex-col overflow-hidden rounded-[8px] border border-line bg-surface transition-colors hover:border-primary/35"
    @click="$emit('detail', entry)"
  >
    <div class="flex items-start gap-3 p-4 pb-3">
      <span
        class="flex h-12 w-12 shrink-0 items-center justify-center rounded-[8px]"
        :style="iconStyle"
      >
        <component :is="typeIcon" :size="22" />
      </span>
      <div class="min-w-0 flex-1">
        <div class="flex min-w-0 items-center gap-1.5">
          <h2 class="m-0 truncate text-[15px] font-700 text-ink">{{ entry.name }}</h2>
          <span
            v-if="entry.visibility !== 'community'"
            class="flex shrink-0 items-center gap-0.5 rounded-[4px] bg-primary-soft px-1.5 py-0.5 text-[10px] text-primary"
          >
            <BadgeCheck :size="11" />
            {{ skillVisibilityLabel(entry.visibility) }}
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
          {{ typeMeta.label }}
        </span>
        <span class="rounded-[4px] border border-line bg-surface px-1.5 py-0.5 text-[11px] text-subtle">
          {{ skillVisibilityLabel(entry.visibility) }}
        </span>
        <span class="rounded-[4px] bg-[var(--surface-3)] px-1.5 py-0.5 font-mono text-[10px] text-subtle">
          v{{ entry.version }}
        </span>
      </div>
    </div>

    <div class="flex items-center justify-between gap-2 border-t border-line px-4 py-2.5">
      <span class="min-w-0 truncate font-mono text-[10px] text-subtle">
        {{ entry.id }}
      </span>
      <span class="flex shrink-0 items-center gap-1 text-[11px] font-600 text-primary">
        查看详情
        <ArrowUpRight :size="12" />
      </span>
    </div>
  </article>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import {
  ArrowUpRight,
  BadgeCheck,
  BrainCircuit,
  Code2,
  Wrench,
} from 'lucide-vue-next'
import type { SkillEntry } from '../types'
import {
  skillTypeMeta,
  skillVisibilityLabel,
} from '../utils'

const props = defineProps<{
  entry: SkillEntry
}>()

defineEmits<{
  detail: [entry: SkillEntry]
}>()

const typeMeta = computed(() => skillTypeMeta(props.entry.type))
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
</script>
