<template>
  <article
    class="group flex h-full min-h-[252px] min-w-0 cursor-pointer flex-col overflow-hidden rounded-[8px] border border-line bg-surface transition-colors hover:border-primary/35"
    tabindex="0"
    role="button"
    @click="$emit('detail', entry)"
    @keydown.enter="$emit('detail', entry)"
  >
    <div class="flex min-w-0 items-start gap-3 p-4 pb-3">
      <span class="flex h-11 w-11 shrink-0 items-center justify-center overflow-hidden rounded-[8px] bg-primary-soft text-[16px] font-700 text-primary">
        <img
          v-if="entry.iconUrl"
          :src="entry.iconUrl"
          alt=""
          class="h-full w-full object-cover"
        >
        <span v-else>{{ initials }}</span>
      </span>
      <div class="min-w-0 flex-1">
        <div class="flex min-w-0 items-center gap-1.5">
          <h2 class="m-0 truncate text-[15px] font-700 text-ink">
            {{ entry.title || entry.name }}
          </h2>
          <span
            v-if="entry.publisherVerified"
            class="flex shrink-0 items-center gap-0.5 rounded-[4px] bg-success-soft px-1.5 py-0.5 text-[10px] text-success"
          >
            <BadgeCheck :size="10" />
            已验证
          </span>
        </div>
        <p class="mb-0 mt-1 truncate text-[11px] text-subtle">
          {{ entry.publisher }} · {{ marketSourceLabel(entry.source.kind) }}
        </p>
      </div>
      <span
        class="shrink-0 rounded-[4px] px-1.5 py-0.5 text-[10px] font-600"
        :class="marketRiskClass(entry.riskLevel)"
      >
        {{ marketRiskLabel(entry.riskLevel) }}
      </span>
    </div>

    <div class="flex min-w-0 flex-1 flex-col px-4 pb-3">
      <p class="mb-0 line-clamp-2 min-h-[38px] text-[12px] leading-[1.6] text-muted">
        {{ entry.description || '该条目暂未提供说明。' }}
      </p>
      <div class="mt-3 flex flex-wrap items-center gap-1.5">
        <span
          v-for="category in entry.categories.slice(0, 2)"
          :key="category"
          class="rounded-[4px] bg-primary-soft px-1.5 py-0.5 text-[10px] text-primary"
        >
          {{ category }}
        </span>
        <span
          v-for="transport in entry.transportKinds"
          :key="transport"
          class="rounded-[4px] border border-line px-1.5 py-0.5 text-[10px] text-subtle"
        >
          {{ marketTransportLabel(transport) }}
        </span>
        <span
          v-for="auth in entry.authKinds.slice(0, 1)"
          :key="auth"
          class="rounded-[4px] border border-line px-1.5 py-0.5 text-[10px] text-subtle"
        >
          {{ marketAuthLabel(auth) }}
        </span>
      </div>
    </div>

    <div class="flex min-w-0 items-center justify-between gap-2 border-t border-line px-4 py-2.5">
      <div class="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1 text-[10px] text-subtle">
        <span class="flex items-center gap-1">
          <Wrench :size="11" />
          {{ marketToolLabel(entry) }}
        </span>
        <span class="font-mono">{{ marketVersionLabel(entry.latestVersion) }}</span>
      </div>

      <div class="flex shrink-0 items-center gap-1" @click.stop>
        <span
          v-if="connection"
          class="rounded-[4px] px-1.5 py-0.5 text-[10px]"
          :class="connection.provisioningStatus === 'failed'
            ? 'bg-danger-soft text-danger'
            : 'bg-success-soft text-success'"
        >
          {{ provisioningStatusLabel(connection.provisioningStatus) }}
        </span>
        <Button
          variant="ghost"
          size="xs"
          class="h-7 px-2 text-[11px] text-primary hover:bg-primary-soft hover:text-primary"
          :disabled="!canConnect"
          @click="$emit('detail', entry)"
        >
          <Plug :size="12" />
          {{ canConnect ? (connection ? '查看连接' : '连接') : '本地安装暂不支持' }}
        </Button>
      </div>
    </div>
  </article>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { Button } from '@ai-reflow/ui'
import {
  BadgeCheck,
  Plug,
  Wrench,
} from 'lucide-vue-next'
import type {
  McpMarketEntryDto,
  McpServerDto,
} from '../types'
import {
  marketAuthLabel,
  marketRiskClass,
  marketRiskLabel,
  marketSourceLabel,
  marketToolLabel,
  marketTransportLabel,
  marketVersionLabel,
  provisioningStatusLabel,
} from '../utils'

const props = defineProps<{
  entry: McpMarketEntryDto
  connection?: McpServerDto
}>()

defineEmits<{
  detail: [entry: McpMarketEntryDto]
}>()

const initials = computed(() =>
  (props.entry.title || props.entry.name)
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part.slice(0, 1).toUpperCase())
    .join('')
    || 'M',
)
const canConnect = computed(() =>
  props.entry.transportKinds.length > 0
  || Boolean(props.entry.template?.requiresEndpoint),
)
</script>
