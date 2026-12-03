<template>
  <article
    class="flex h-full min-h-[232px] cursor-pointer flex-col overflow-hidden rounded-[8px] border border-line bg-surface transition-colors hover:border-primary/35"
    @click="$emit('detail', server)"
  >
    <div class="flex items-start gap-3 p-4 pb-3">
      <span
        class="flex h-11 w-11 shrink-0 items-center justify-center rounded-[8px] bg-primary-soft text-[15px] font-700 text-primary"
      >
        {{ initials }}
      </span>
      <div class="min-w-0 flex-1">
        <div class="flex min-w-0 items-center gap-1.5">
          <h2 class="m-0 truncate text-[15px] font-700 text-ink">{{ server.name }}</h2>
          <span
            class="shrink-0 rounded-[4px] px-1.5 py-0.5 text-[10px] font-600"
            :class="status.className"
          >
            {{ status.label }}
          </span>
        </div>
        <p class="mb-0 mt-1 truncate font-mono text-[11px] text-subtle">
          {{ endpointLabel }}
        </p>
      </div>
    </div>

    <div class="flex flex-1 flex-col px-4 pb-3">
      <div class="flex flex-wrap items-center gap-1.5">
        <span class="rounded-[4px] bg-primary-soft px-1.5 py-0.5 text-[10px] text-primary">
          {{ mcpTransportLabel(server.transport) }}
        </span>
        <span class="rounded-[4px] border border-line px-1.5 py-0.5 text-[10px] text-subtle">
          {{ mcpAuthLabel(server.authType) }}
        </span>
        <span class="rounded-[4px] border border-line px-1.5 py-0.5 text-[10px] text-subtle">
          {{ mcpInstallSourceLabel(server.installSource) }}
        </span>
      </div>
      <p class="mb-0 mt-3 line-clamp-2 min-h-[36px] text-[12px] leading-[1.55] text-muted">
        {{ server.description || '远程 MCP 连接，工具清单由初始化结果提供。' }}
      </p>
    </div>

    <div class="flex items-center justify-between gap-2 border-t border-line px-4 py-2.5">
      <div class="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1 text-[10px] text-subtle">
        <span class="flex items-center gap-1">
          <Wrench :size="11" />
          {{ server.tools }} 个工具
        </span>
        <span class="flex items-center gap-1">
          <Clock3 :size="11" />
          {{ formatMcpTime(server.lastSyncAt) }}
        </span>
      </div>

      <div class="flex shrink-0 items-center gap-0.5" @click.stop>
        <Button
          variant="ghost"
          size="xs"
          class="h-7 px-2 text-[11px] text-subtle"
          :title="server.enabled
            ? '停用连接'
            : canEnableMcpConnection(server.provisioningStatus)
              ? '启用连接'
              : '测试通过后才能启用'"
          :disabled="!server.enabled && !canEnableMcpConnection(server.provisioningStatus)"
          @click="$emit('toggle', server)"
        >
          {{ server.enabled ? '禁用' : '启用' }}
        </Button>
        <Button
          variant="ghost"
          size="xs"
          class="h-7 px-2 text-[11px] text-danger hover:bg-danger-soft hover:text-danger"
          @click="$emit('remove', server)"
        >
          删除
        </Button>
        <Button
          variant="ghost"
          size="xs"
          class="h-7 px-2 text-[11px] text-subtle"
          @click="$emit('detail', server)"
        >
          详情
        </Button>
      </div>
    </div>
  </article>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { Button } from '@ai-reflow/ui'
import { Clock3, Wrench } from 'lucide-vue-next'
import type { McpServerDto } from '../types'
import {
  canEnableMcpConnection,
  endpointHost,
  formatMcpTime,
  mcpAuthLabel,
  mcpConnectionStatus,
  mcpInstallSourceLabel,
  mcpTransportLabel,
} from '../utils'

const props = defineProps<{
  server: McpServerDto
}>()

defineEmits<{
  detail: [server: McpServerDto]
  toggle: [server: McpServerDto]
  remove: [server: McpServerDto]
}>()

const initials = computed(() =>
  (props.server.name || 'M')
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part.slice(0, 1).toUpperCase())
    .join('')
    || 'M',
)

const endpointLabel = computed(() =>
  props.server.endpointLabel
  || props.server.host
  || endpointHost(props.server.endpoint),
)

const status = computed(() => mcpConnectionStatus(props.server))
</script>
