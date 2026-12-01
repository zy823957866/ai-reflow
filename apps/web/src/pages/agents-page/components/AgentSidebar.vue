<template>
  <section class="flex h-full min-h-0 flex-col overflow-hidden bg-surface">
    <header class="flex min-h-[54px] shrink-0 items-center gap-2 border-b border-line bg-[var(--surface-2)] px-3">
      <Button
        variant="ghost"
        size="icon-sm"
        class="shrink-0 text-subtle"
        title="返回 Agent 列表"
        @click="$emit('back')"
      >
        <ChevronLeft :size="16" />
      </Button>
      <div class="min-w-0 flex-1">
        <strong class="block text-[13px] font-650 text-ink">Agent</strong>
        <span class="block text-[12px] text-subtle">
          {{ loading ? '正在同步' : `${agents.length} 个` }}
        </span>
      </div>
      <Button
        size="icon-sm"
        class="shrink-0"
        title="新建 Agent"
        @click="$emit('create')"
      >
        <Plus :size="15" />
      </Button>
    </header>

    <div class="border-b border-line p-2">
      <div class="flex h-8 items-center gap-1.5 rounded-[6px] border border-line bg-[var(--surface-2)] px-2">
        <Search :size="12" class="shrink-0 text-subtle" />
        <Input
          v-model="query"
          class="h-full min-w-0 flex-1 border-0 bg-transparent p-0 text-[12px] shadow-none"
          placeholder="搜索 Agent"
          aria-label="搜索 Agent"
        />
      </div>
    </div>

    <div class="min-h-0 flex-1 overflow-y-auto p-1.5">
      <div
        v-if="loading && !agents.length"
        class="flex min-h-[120px] items-center justify-center gap-2 text-[12px] text-subtle"
      >
        <LoaderCircle :size="14" class="animate-spin" />
        正在加载
      </div>

      <Button
        v-for="agent in filteredAgents"
        :key="agent.id"
        variant="unstyled"
        type="button"
        class="agent-sidebar-item relative mb-1 flex w-full min-w-0 items-center gap-2 rounded-[6px] border-0 px-2 py-2.5 text-left transition-colors"
        :class="agent.id === activeAgentId
          ? 'is-active bg-primary-soft text-ink'
          : 'bg-transparent text-muted hover:bg-[var(--surface-2)] hover:text-ink'"
        @click="$emit('select', agent.id)"
      >
        <span
          class="flex h-7 w-7 shrink-0 items-center justify-center rounded-[6px]"
          :class="agent.id === activeAgentId
            ? 'bg-surface text-primary shadow-sm'
            : 'bg-[var(--surface-3)] text-subtle'"
        >
          <Bot :size="14" />
        </span>
        <span class="min-w-0 flex-1">
          <strong class="block truncate text-[12px] font-600">{{ agent.name }}</strong>
          <span class="mt-0.5 block truncate text-[12px] text-subtle">
            {{ agent.description || '未填写说明' }}
          </span>
        </span>
      </Button>

      <div
        v-if="!loading && !filteredAgents.length"
        class="flex min-h-[150px] flex-col items-center justify-center gap-2 px-3 text-center text-[12px] text-subtle"
      >
        <SearchX :size="20" />
        <span>{{ query ? '没有匹配的 Agent' : '还没有 Agent' }}</span>
        <Button
          v-if="query"
          variant="link"
          size="xs"
          class="text-[12px]"
          @click="query = ''"
        >
          清除搜索
        </Button>
      </div>
    </div>

    <footer class="agent-sidebar-footer grid gap-1 border-t border-line p-2">
      <Button
        variant="ghost"
        class="h-8 w-full justify-start gap-2 text-[12px] text-muted"
        @click="$emit('open-settings')"
      >
        <SlidersHorizontal :size="13" />
        Agent 配置
      </Button>
      <Button
        variant="ghost"
        class="h-8 w-full justify-start gap-2 text-[12px] text-muted"
        @click="$emit('open-conversations')"
      >
        <MessageSquare :size="13" />
        会话记录
      </Button>
    </footer>
  </section>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'
import { Button, Input } from '@ai-reflow/ui'
import {
  Bot,
  ChevronLeft,
  LoaderCircle,
  MessageSquare,
  Plus,
  Search,
  SearchX,
  SlidersHorizontal,
} from 'lucide-vue-next'
import type { AgentDto } from '../api'

const props = defineProps<{
  agents: AgentDto[]
  activeAgentId?: string
  loading?: boolean
}>()

defineEmits<{
  select: [agentId: string]
  create: []
  back: []
  'open-settings': []
  'open-conversations': []
}>()

const query = ref('')

const filteredAgents = computed(() => {
  const keyword = query.value.trim().toLowerCase()
  if (!keyword) return props.agents
  return props.agents.filter((agent) =>
    `${agent.name} ${agent.description} ${agent.config.modelConnectionId}`
      .toLowerCase()
      .includes(keyword),
  )
})
</script>

<style scoped>
.agent-sidebar-item.is-active::before {
  position: absolute;
  top: 7px;
  bottom: 7px;
  left: 0;
  width: 2px;
  border-radius: 2px;
  background: var(--primary);
  content: '';
}
</style>
